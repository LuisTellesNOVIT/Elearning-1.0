import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  aplicarAlcance,
  asegurarAutomatizacionesBase,
  type ContextoRls,
  CONTEXTO_SISTEMA,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  codigoEnlaceDe,
  codigoEnlaceValido,
  diaDeLima,
  esRenovacionContinua,
  esTipoDocumento,
  fechaDeLima,
  fechaIsoValida,
  indicadoresCumplimiento,
  MENSAJE_CORREO_LIMITE,
  MENSAJE_RUC_DUPLICADO,
  MENSAJES_EMIFAST,
  normalizarApellido,
  normalizarCorreo,
  normalizarDocumento,
  normalizarNombreEstructura,
  normalizarNombres,
  type TipoDocumento,
  transicionLoteValida,
  urlCortaEnlace,
  urlEnlace,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { type ErrorDeCampo, ErrorApi } from '../../comun/error-api.js';
import { conflicto, errorValidacion, esViolacionUnica } from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../../notificaciones/notificaciones.service.js';
import { cargarCumplimiento } from '../../reportes/pares-cumplimiento.js';
import { asignarAdminInicial, empresaTieneAdmin } from '../../organizacion/alta-empresa.js';
import { AvisosEmifast, type InvitacionPendiente } from './avisos-emifast.js';
import { claveAfiche, claveQr, guardarQrYAfiche, qrPng, qrSvg } from './enlace-emifast.js';
import { contextoEmifast, type LlamadaEmifast } from './integracion-emifast.js';
import {
  clavePayload,
  errorEmpresaNoExiste,
  errorPolizaNoExiste,
  exigirRuc,
  LotesEmifastService,
} from './lotes-emifast.service.js';
import { celularDeEmifast } from './planilla-emifast.js';
import { exigirSeguros } from '../../marcas/solo-seguros.js';

const RUBROS = ['mineria', 'construccion', 'industria', 'servicios', 'otro'] as const;
type Rubro = (typeof RUBROS)[number];

/** Resultado del admin inicial en la respuesta del PUT (RN-INT-10, P-122 #221). */
export interface AdminRespuesta {
  codigo: string;
  mensaje: string;
}

export interface EmpresaEmifastRespuesta {
  empresa_id: string;
  creada: boolean;
  admin?: AdminRespuesta;
}

export interface ActivacionEmifastRespuesta {
  codigo: string;
  url: string;
  url_corta: string;
  qr_png_base64: string;
  qr_svg: string;
  vigente_hasta: string;
}

export interface CumplimientoEmifastRespuesta {
  ruc: string;
  empresa_id: string;
  razon_social: string;
  /** Fecha de corte en Lima (AAAA-MM-DD). */
  fecha: string;
  cumplimiento_pct: number | null;
  asignados: number;
  cumplen: number;
  trabajadores: number;
  trabajadores_al_dia: number;
  certificados_por_vencer: number;
  certificados_vencidos: number;
}

/** Correos pendientes del PUT, guardados en el lote para el reintento. */
interface AvisosEmpresa {
  invitacion: string | null;
  kit: boolean;
  sin_admin: string | null;
}

export interface CuerpoEmpresa {
  razon_social: string;
  rubro: Rubro;
  emifast_id: string | null;
  poliza: {
    numero: string;
    vigencia_desde: Date;
    vigencia_hasta: Date;
    emitida_en: Date | null;
    emifast_id: string | null;
  };
  admin: unknown;
  sedes: string[];
}

const dia = (f: Date): string => f.toISOString().slice(0, 10);
const fechaDe = (v: unknown): Date | null =>
  typeof v === 'string' && fechaIsoValida(v) ? new Date(`${v}T00:00:00Z`) : null;
const textoOpcional = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.trim().length <= max ? v.trim() : null;

const MENSAJES_ADMIN = {
  sinCorreo: 'El admin no trae correo: la empresa se creó sin admin.',
  correoInvalido: 'El correo del admin no es válido: la empresa se creó sin admin.',
  correoLimite: `${MENSAJE_CORREO_LIMITE} La empresa se creó sin admin.`,
  correoDuplicado:
    'El correo del admin ya es de otra persona de la empresa: la empresa se creó sin admin.',
  documento: 'Falta el documento del admin o no es válido: la empresa se creó sin admin.',
  nombres: 'Faltan los nombres o el apellido paterno del admin: la empresa se creó sin admin.',
  deBaja: 'El admin está dado de baja en la empresa: la empresa quedó sin admin.',
} as const;

export function validarCuerpoEmpresa(cuerpo: unknown): CuerpoEmpresa {
  const c = (typeof cuerpo === 'object' && cuerpo !== null ? cuerpo : {}) as Record<
    string,
    unknown
  >;
  const errores: ErrorDeCampo[] = [];
  const razon = textoOpcional(c.razon_social, 150);
  if (razon === null || razon.length < 2) {
    errores.push({
      campo: 'razon_social',
      codigo: 'RN-INT-10',
      mensaje: 'Indica la razón social (hasta 150 caracteres).',
    });
  }
  const rubro = typeof c.rubro === 'string' ? c.rubro.trim().toLowerCase() : '';
  if (!(RUBROS as readonly string[]).includes(rubro)) {
    errores.push({
      campo: 'rubro',
      codigo: 'RN-INT-10',
      mensaje: 'El rubro es mineria, construccion, industria, servicios u otro.',
    });
  }
  const p = (
    typeof c.poliza_sctr === 'object' && c.poliza_sctr !== null ? c.poliza_sctr : {}
  ) as Record<string, unknown>;
  const numero = textoOpcional(p.numero, 30);
  const desde = fechaDe(p.vigencia_desde);
  const hasta = fechaDe(p.vigencia_hasta);
  if (numero === null) {
    errores.push({
      campo: 'poliza_sctr.numero',
      codigo: 'RN-INT-10',
      mensaje: 'Indica el número de la póliza SCTR.',
    });
  }
  if (desde === null || hasta === null || hasta.getTime() < desde.getTime()) {
    errores.push({
      campo: 'poliza_sctr.vigencia_hasta',
      codigo: 'RN-INT-10',
      mensaje: MENSAJES_EMIFAST.vigenciaInvalida,
    });
  }
  const sedes = Array.isArray(c.sedes)
    ? c.sedes.flatMap((s) => {
        if (typeof s !== 'string') return [];
        const r = normalizarNombreEstructura(s);
        return r.ok ? [r.valor] : [];
      })
    : [];
  if (errores.length > 0) throw errorValidacion(errores);
  return {
    razon_social: razon as string,
    rubro: rubro as Rubro,
    emifast_id: textoOpcional(c.emifast_id, 40),
    poliza: {
      numero: numero as string,
      vigencia_desde: desde as Date,
      vigencia_hasta: hasta as Date,
      emitida_en: fechaDe(p.emitida_en),
      emifast_id: textoOpcional(p.emifast_id, 40),
    },
    admin: c.admin,
    sedes: [...new Map(sedes.map((s) => [s.toLowerCase(), s])).values()],
  };
}

type CodigoAdmin =
  'NOMBRES_INVALIDOS' | 'CORREO_REQUERIDO' | 'CORREO_INVALIDO' | 'DOCUMENTO_INVALIDO';

interface AdminValido {
  tipo_documento: TipoDocumento;
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string;
  celular: string | null;
}

/** Datos del admin inicial (RN-ORG-08). Los usan el PUT de Emifast y la revisión del Excel. */
export function validarAdminInicial(
  entrada: unknown,
): { ok: true; valor: AdminValido } | { ok: false; codigo: CodigoAdmin; mensaje: string } {
  const a = (typeof entrada === 'object' && entrada !== null ? entrada : {}) as Record<
    string,
    unknown
  >;
  const fallo = (codigo: CodigoAdmin, mensaje: string) => ({ ok: false as const, codigo, mensaje });
  const nombres = typeof a.nombres === 'string' ? normalizarNombres(a.nombres) : null;
  const paterno =
    typeof a.apellido_paterno === 'string' ? normalizarApellido(a.apellido_paterno) : null;
  const materno =
    typeof a.apellido_materno === 'string' && a.apellido_materno.trim() !== ''
      ? normalizarApellido(a.apellido_materno)
      : null;
  if (
    nombres === null ||
    !nombres.ok ||
    paterno === null ||
    !paterno.ok ||
    (materno !== null && !materno.ok)
  ) {
    return fallo('NOMBRES_INVALIDOS', MENSAJES_ADMIN.nombres);
  }
  if (typeof a.email !== 'string' || a.email.trim() === '') {
    return fallo('CORREO_REQUERIDO', MENSAJES_ADMIN.sinCorreo);
  }
  const correo = normalizarCorreo(a.email);
  if (!correo.ok) return fallo('CORREO_INVALIDO', MENSAJES_ADMIN.correoInvalido);
  const tipoTexto = typeof a.tipo_documento === 'string' ? a.tipo_documento.toLowerCase() : 'dni';
  const tipo: TipoDocumento = esTipoDocumento(tipoTexto) ? tipoTexto : 'dni';
  const nro =
    esTipoDocumento(tipoTexto) &&
    (typeof a.nro_documento === 'string' || typeof a.nro_documento === 'number')
      ? normalizarDocumento(tipo, String(a.nro_documento))
      : null;
  if (nro === null || !nro.ok) return fallo('DOCUMENTO_INVALIDO', MENSAJES_ADMIN.documento);
  return {
    ok: true,
    valor: {
      tipo_documento: tipo,
      nro_documento: nro.valor,
      nombres: nombres.valor,
      apellido_paterno: paterno.valor,
      apellido_materno: materno?.valor ?? null,
      email: correo.valor,
      celular: typeof a.celular === 'string' ? celularDeEmifast(a.celular) : null,
    },
  };
}

/**
 * Empresas, enlace de activación y cumplimiento de la API de Emifast (RN-INT-10, RN-ORG-01,
 * RN-ORG-08, RN-ACT-02, RN-ACT-16, RN-INT-13; P-122 #221).
 */
@Injectable()
export class EmpresasEmifastService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly lotes: LotesEmifastService,
    private readonly avisos: AvisosEmifast,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  // ── PUT /emifast/empresas/{ruc} ─────────────────────────────────────────────

  async upsert(
    llamada: LlamadaEmifast,
    ruc: string,
    cuerpoCrudo: Buffer,
    cuerpo: unknown,
  ): Promise<EmpresaEmifastRespuesta> {
    await this.lotes.exigirFlujo(llamada, 'emifast.empresas_entrada');
    exigirRuc(ruc);
    const d = validarCuerpoEmpresa(cuerpo);
    const contexto = contextoEmifast(llamada);

    const repetido = await this.lotes.loteRepetido(llamada, 'empresa', cuerpoCrudo, null);
    if (repetido !== null) return this.terminar(llamada, repetido.id);

    await this.exigirSinChoques(llamada.aseguradoraId, ruc, d.poliza.numero);

    const loteId = randomUUID();
    const payloadKey = clavePayload(llamada.integracionId, loteId);
    await this.almacen.guardar(payloadKey, cuerpoCrudo, 'application/json');
    const ahora = this.reloj.ahora();
    let invitacion: InvitacionPendiente | null;
    try {
      invitacion = await this.bd.conContexto(
        contexto,
        async (tx) => {
          await tx.loteEmifast.create({
            data: {
              id: loteId,
              integracion_id: llamada.integracionId,
              idempotency_key: llamada.idempotencyKey ?? randomUUID(),
              tipo: 'empresa',
              estado: 'procesando',
              recibidos: 1,
              payload_key: payloadKey,
            },
          });
          return this.aplicarEmpresa(tx, contexto, llamada, loteId, ruc, d, ahora);
        },
        { timeout: 60_000 },
      );
    } catch (e) {
      await this.almacen.eliminar(payloadKey);
      if (!esViolacionUnica(e)) throw e;
      // Dos envíos simultáneos con la misma clave (RN-INT-17): vale el primero.
      const otro = await this.lotes.loteRepetido(llamada, 'empresa', cuerpoCrudo, null);
      if (otro === null) throw e;
      return this.terminar(llamada, otro.id);
    }
    return this.terminar(llamada, loteId, invitacion);
  }

  /**
   * El RUC, la póliza y el emifast_id son únicos en toda la plataforma: los de otra aseguradora no se
   * ven con la RLS de esta integración y se comprueban con el contexto del sistema.
   */
  async exigirSinChoques(aseguradoraId: string, ruc: string, polizaNumero: string): Promise<void> {
    await this.bd.conSistema((tx) => exigirSeguros(tx, { aseguradoraId }));
    await this.bd.conSistema(async (tx) => {
      const otra = await tx.empresa.findUnique({
        where: { ruc },
        select: { aseguradora_id: true },
      });
      if (otra !== null && otra.aseguradora_id !== aseguradoraId) {
        throw conflicto(MENSAJE_RUC_DUPLICADO);
      }
      const poliza = await tx.polizaSctr.findUnique({
        where: { numero: polizaNumero },
        select: { empresa: { select: { ruc: true } } },
      });
      if (poliza !== null && poliza.empresa.ruc !== ruc) {
        throw conflicto('Esa póliza SCTR ya es de otra empresa.');
      }
    });
  }

  /** La transacción del PUT. Devuelve la invitación del admin creado, si hubo. */
  private async aplicarEmpresa(
    tx: TransaccionPrisma,
    contexto: ContextoRls,
    llamada: LlamadaEmifast,
    loteId: string,
    ruc: string,
    d: CuerpoEmpresa,
    ahora: Date,
  ): Promise<InvitacionPendiente | null> {
    const existente = await tx.empresa.findFirst({
      where: { ruc },
      select: { id: true, emifast_id: true, eliminado_en: true },
    });
    if (existente?.eliminado_en != null) throw errorEmpresaNoExiste();
    const emifastIdLibre =
      d.emifast_id !== null &&
      (await sinUso(tx, contexto, () =>
        tx.empresa.count({ where: { emifast_id: d.emifast_id, ruc: { not: ruc } } }),
      ));
    let empresaId: string;
    if (existente === null) {
      const creada = await tx.empresa.create({
        data: {
          aseguradora_id: llamada.aseguradoraId,
          razon_social: d.razon_social,
          ruc,
          rubro: d.rubro,
          nro_poliza_sctr: d.poliza.numero,
          origen: 'emifast',
          emifast_id: emifastIdLibre ? d.emifast_id : null,
          estado: 'activa',
        },
        select: { id: true },
      });
      empresaId = creada.id;
      // T-135 (#562): cada empresa empieza con las automatizaciones del catálogo.
      await asegurarAutomatizacionesBase(tx, new Date(), [creada.id]);
    } else {
      // RN-INT-10: se actualizan razón social, rubro y póliza; el estado no cambia (RN-ORG-03).
      await tx.empresa.update({
        where: { id: existente.id },
        data: {
          razon_social: d.razon_social,
          rubro: d.rubro,
          nro_poliza_sctr: d.poliza.numero,
          ...(existente.emifast_id === null && emifastIdLibre ? { emifast_id: d.emifast_id } : {}),
        },
      });
      empresaId = existente.id;
    }

    // Sedes nuevas (las que ya existen no cambian).
    for (const nombre of d.sedes) {
      const hay = await tx.sede.count({
        where: {
          empresa_id: empresaId,
          eliminado_en: null,
          nombre: { equals: nombre, mode: 'insensitive' },
        },
      });
      if (hay === 0) await tx.sede.create({ data: { empresa_id: empresaId, nombre } });
    }

    // Póliza (RN-ACT-02, decisión #35) y enlace permanente de la empresa.
    const hoy = diaDeLima(ahora);
    const anteriores = await tx.polizaSctr.findMany({
      where: {
        empresa_id: empresaId,
        numero: { not: d.poliza.numero },
        estado: { not: 'anulada' },
      },
      select: { id: true, vigencia_desde: true, vigencia_hasta: true },
      orderBy: { vigencia_hasta: 'desc' },
    });
    const previa = await tx.polizaSctr.findUnique({
      where: { numero: d.poliza.numero },
      select: { id: true },
    });
    const estadoPoliza = d.poliza.vigencia_hasta.getTime() < hoy.getTime() ? 'vencida' : 'vigente';
    const poliza = await tx.polizaSctr.upsert({
      where: { numero: d.poliza.numero },
      create: {
        empresa_id: empresaId,
        numero: d.poliza.numero,
        emifast_id:
          d.poliza.emifast_id !== null &&
          (await sinUso(tx, contexto, () =>
            tx.polizaSctr.count({ where: { emifast_id: d.poliza.emifast_id } }),
          ))
            ? d.poliza.emifast_id
            : null,
        emitida_en: d.poliza.emitida_en,
        vigencia_desde: d.poliza.vigencia_desde,
        vigencia_hasta: d.poliza.vigencia_hasta,
        estado: estadoPoliza,
        trabajadores_planilla: 0,
      },
      update: {
        vigencia_desde: d.poliza.vigencia_desde,
        vigencia_hasta: d.poliza.vigencia_hasta,
        ...(d.poliza.emitida_en !== null ? { emitida_en: d.poliza.emitida_en } : {}),
      },
      select: { id: true, vigencia_desde: true },
    });
    const empresa = await tx.empresa.findUniqueOrThrow({
      where: { id: empresaId },
      select: { razon_social: true, ruc: true, aseguradora: { select: { clave: true } } },
    });
    const enlace = await tx.enlaceActivacion.findUnique({
      where: { empresa_id: empresaId },
      select: { id: true, poliza: { select: { vigencia_desde: true } } },
    });
    let kit = false;
    if (enlace === null) {
      // Primera póliza: se crea el enlace y sale el Kit de arranque (RN-ACT-16).
      const codigo = await codigoLibre(tx, contexto, empresa.razon_social);
      const marca = empresa.aseguradora.clave;
      const url = urlEnlace(codigo, marca);
      const qr = await guardarQrYAfiche(this.almacen, {
        codigo,
        url,
        razonSocial: empresa.razon_social,
        marca,
      });
      await tx.enlaceActivacion.create({
        data: {
          empresa_id: empresaId,
          poliza_id: poliza.id,
          codigo,
          url,
          qr_png_key: qr,
          activo: true,
        },
      });
      kit = true;
    } else if (previa === null) {
      // Póliza nueva: el enlace sigue siendo el mismo (decisión #35). Tras un hueco el enlace vuelve
      // a activar cuentas y se reenvía el Kit; en una renovación continua, no (CP-EMI-20).
      const ultima = anteriores[0];
      const continua = ultima === undefined ? false : esRenovacionContinua(ultima, d.poliza);
      kit = !continua;
      const masReciente =
        d.poliza.vigencia_desde.getTime() >= enlace.poliza.vigencia_desde.getTime();
      await tx.enlaceActivacion.update({
        where: { id: enlace.id },
        data: { activo: true, ...(masReciente ? { poliza_id: poliza.id } : {}) },
      });
    }

    // Admin inicial (RN-ORG-08, P-122 #221): se ignora si ya hay un admin activo o invitado.
    let admin: AdminRespuesta | undefined;
    let invitacion: InvitacionPendiente | null = null;
    if (!(await empresaTieneAdmin(tx, empresaId, ahora))) {
      const r = await this.crearAdmin(tx, contexto, empresaId, d.admin, ahora);
      if ('error' in r) admin = r.error;
      else {
        invitacion = r.invitacion;
        // El Kit también sale al admin que llega a una empresa que ya tenía el enlace.
        if (enlace !== null) kit = true;
      }
    }

    const respuesta: EmpresaEmifastRespuesta = {
      empresa_id: empresaId,
      creada: existente === null,
      ...(admin !== undefined ? { admin } : {}),
    };
    const avisos: AvisosEmpresa = {
      invitacion: invitacion?.usuarioId ?? null,
      kit,
      sin_admin: admin?.mensaje ?? null,
    };
    if (llamada.excel === undefined) {
      await tx.sincronizacionEmifast.create({
        data: {
          integracion_id: llamada.integracionId,
          origen: 'webhook',
          estado: 'lista',
          empresas: 1,
          inicio: ahora,
          fin: this.reloj.ahora(),
        },
      });
    } else {
      // RN-INT-21 y RN-SEG-12: quién cargó el Excel, una sola vez aunque se repita la confirmación.
      await registrarAuditoria(tx, {
        usuario_id: llamada.excel.usuarioId,
        empresa_id: empresaId,
        accion: 'planilla.cargar_excel',
        entidad: 'lote_emifast',
        entidad_id: loteId,
        despues: {
          archivo: llamada.excel.archivo,
          total_filas: llamada.excel.totalFilas,
          con_error: llamada.excel.filasConError,
          cliente_creado: existente === null,
        },
        ip: llamada.excel.ip,
      });
    }
    await tx.loteEmifast.update({
      where: { id: loteId },
      data: {
        empresa_id: empresaId,
        poliza_id: poliza.id,
        creados: existente === null ? 1 : 0,
        actualizados: existente === null ? 0 : 1,
        errores: { respuesta, avisos } as never,
      },
    });
    return invitacion;
  }

  /** Admin inicial invitado (RN-ORG-08, RN-USR-05). Sin correo o con CORREO_LIMITE, sin admin. */
  private async crearAdmin(
    tx: TransaccionPrisma,
    contexto: ContextoRls,
    empresaId: string,
    entrada: unknown,
    ahora: Date,
  ): Promise<{ invitacion: InvitacionPendiente | null } | { error: AdminRespuesta }> {
    const fallo = (codigo: string, mensaje: string) => ({ error: { codigo, mensaje } });
    const v = validarAdminInicial(entrada);
    if (!v.ok) return fallo(v.codigo, v.mensaje);

    // RN-ORG-08 (T-33 #262): la escritura es la misma del alta manual, de «Convertir» y de «Nombrar
    // admin» (organizacion/alta-empresa.ts).
    const r = await asignarAdminInicial(tx, contexto, empresaId, v.valor, 'emifast', ahora);
    if ('error' in r) {
      const mensaje = {
        TRABAJADOR_DE_BAJA: MENSAJES_ADMIN.deBaja,
        CORREO_DUPLICADO: MENSAJES_ADMIN.correoDuplicado,
        CORREO_LIMITE: MENSAJES_ADMIN.correoLimite,
      }[r.error];
      return fallo(r.error, mensaje);
    }
    return r;
  }

  /**
   * Envía los correos del PUT (invitación, Kit, aviso sin admin) y cierra el lote. En un reintento
   * con la misma Idempotency-Key, envía lo que faltó y devuelve la misma respuesta (RN-INT-17).
   */
  private async terminar(
    llamada: LlamadaEmifast,
    loteId: string,
    invitacion: InvitacionPendiente | null = null,
  ): Promise<EmpresaEmifastRespuesta> {
    const contexto = contextoEmifast(llamada);
    const lote = await this.bd.conContexto(contexto, (tx) =>
      tx.loteEmifast.findUniqueOrThrow({
        where: { id: loteId },
        select: { estado: true, empresa_id: true, errores: true },
      }),
    );
    const guardado = (lote.errores ?? {}) as {
      respuesta?: EmpresaEmifastRespuesta;
      avisos?: AvisosEmpresa;
    };
    const respuesta = guardado.respuesta;
    if (respuesta === undefined || lote.empresa_id === null) {
      throw new ErrorApi(
        'ERROR_INTERNO',
        'El lote de la empresa quedó incompleto.',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
    if (lote.estado !== 'procesando') return respuesta;
    const avisos = guardado.avisos ?? { invitacion: null, kit: false, sin_admin: null };
    const empresa = await this.bd.conContexto(contexto, (tx) =>
      tx.empresa.findUniqueOrThrow({
        where: { id: respuesta.empresa_id },
        select: {
          id: true,
          razon_social: true,
          ruc: true,
          aseguradora: { select: { clave: true } },
          enlace_activacion: { select: { codigo: true, url: true } },
        },
      }),
    );
    if (avisos.invitacion !== null) {
      const u = await this.bd.conContexto(contexto, (tx) =>
        tx.usuario.findUnique({
          where: { id: avisos.invitacion ?? '' },
          select: { nombres: true },
        }),
      );
      await this.avisos.invitacion(
        contexto,
        `emifast-lote:${loteId}:invitacion:${avisos.invitacion}`,
        invitacion ?? {
          usuarioId: avisos.invitacion,
          empresaId: empresa.id,
          nombres: u?.nombres ?? '',
          invitacion: null,
        },
      );
    }
    if (avisos.kit && empresa.enlace_activacion !== null) {
      const { codigo, url } = empresa.enlace_activacion;
      await this.asegurarArchivos(
        codigo,
        url,
        empresa.razon_social,
        empresa.aseguradora.clave,
      );
      await this.avisos.kitArranque({
        clave: `emifast-lote:${loteId}:kit`,
        empresaId: empresa.id,
        razonSocial: empresa.razon_social,
        url,
        adjuntos: [
          {
            nombre: 'Afiche de activación.pdf',
            clave_archivo: claveAfiche(codigo),
            tipo_contenido: 'application/pdf',
          },
          {
            nombre: `QR ${codigo}.png`,
            clave_archivo: claveQr(codigo),
            tipo_contenido: 'image/png',
          },
        ],
      });
    }
    if (avisos.sin_admin !== null) {
      await this.avisos.empresaSinAdmin({
        clave: `emifast-lote:${loteId}:sin-admin`,
        aseguradoraId: llamada.aseguradoraId,
        empresaId: empresa.id,
        razonSocial: empresa.razon_social,
        ruc: empresa.ruc ?? '',
        motivo: `${llamada.excel === undefined ? 'Emifast envió la empresa' : 'La empresa se cargó por Excel'} sin un admin que se pueda invitar. ${avisos.sin_admin}`,
      });
    }
    await this.bd.conContexto(contexto, async (tx) => {
      if (transicionLoteValida('procesando', 'procesado')) {
        await tx.loteEmifast.updateMany({
          where: { id: loteId, estado: 'procesando' },
          data: { estado: 'procesado' },
        });
      }
    });
    return respuesta;
  }

  /** El QR y el afiche del enlace existen en el almacenamiento (los regenera si faltan). */
  private async asegurarArchivos(
    codigo: string,
    url: string,
    razonSocial: string,
    marca: string,
  ): Promise<Buffer> {
    const png = await this.almacen.leer(claveQr(codigo));
    if (png !== null && (await this.almacen.existe(claveAfiche(codigo)))) return png;
    await guardarQrYAfiche(this.almacen, { codigo, url, razonSocial, marca });
    return (await this.almacen.leer(claveQr(codigo))) ?? (await qrPng(url));
  }

  // ── POST /emifast/polizas/{numero}/activacion (RN-ACT-02) ──────────────────

  async activacion(llamada: LlamadaEmifast, numero: string): Promise<ActivacionEmifastRespuesta> {
    const contexto = contextoEmifast(llamada);
    const r = await this.bd.conContexto(contexto, async (tx) => {
      const poliza = await tx.polizaSctr.findFirst({
        where: { numero, empresa: { eliminado_en: null } },
        select: {
          id: true,
          vigencia_hasta: true,
          empresa: {
            select: {
              id: true,
              razon_social: true,
              aseguradora: { select: { clave: true } },
              enlace_activacion: { select: { codigo: true, url: true } },
            },
          },
        },
      });
      if (poliza === null) throw errorPolizaNoExiste();
      let enlace = poliza.empresa.enlace_activacion;
      if (enlace === null) {
        const codigo = await codigoLibre(tx, contexto, poliza.empresa.razon_social);
        const marca = poliza.empresa.aseguradora.clave;
        const url = urlEnlace(codigo, marca);
        const qr = await guardarQrYAfiche(this.almacen, {
          codigo,
          url,
          razonSocial: poliza.empresa.razon_social,
          marca,
        });
        await tx.enlaceActivacion.create({
          data: {
            empresa_id: poliza.empresa.id,
            poliza_id: poliza.id,
            codigo,
            url,
            qr_png_key: qr,
            activo: true,
          },
        });
        enlace = { codigo, url };
      }
      return { poliza, enlace };
    });
    // Idempotente (decisión #35): siempre el mismo enlace de la empresa.
    const png = await this.asegurarArchivos(
      r.enlace.codigo,
      r.enlace.url,
      r.poliza.empresa.razon_social,
      r.poliza.empresa.aseguradora.clave,
    );
    return {
      codigo: r.enlace.codigo,
      url: r.enlace.url,
      url_corta: urlCortaEnlace(r.enlace.codigo, r.poliza.empresa.aseguradora.clave),
      qr_png_base64: png.toString('base64'),
      qr_svg: await qrSvg(r.enlace.url),
      vigente_hasta: dia(r.poliza.vigencia_hasta),
    };
  }

  // ── GET /emifast/empresas/{ruc}/cumplimiento (RN-INT-13, RN-REP-04) ─────────

  async cumplimiento(llamada: LlamadaEmifast, ruc: string): Promise<CumplimientoEmifastRespuesta> {
    exigirRuc(ruc);
    const r = await this.cumplimientoDe(contextoEmifast(llamada), { ruc }, this.reloj.ahora());
    if (r === null) throw errorEmpresaNoExiste();
    return r;
  }

  /** La misma función del tablero (RN-REP-04): el % que recibe Emifast es el del tablero. */
  async cumplimientoDe(
    contexto: ContextoRls,
    donde: { ruc: string } | { id: string },
    ahora: Date,
  ): Promise<CumplimientoEmifastRespuesta | null> {
    return this.bd.conContexto(
      contexto,
      async (tx) => {
        const fila = await tx.empresa.findFirst({
          where: { ...donde, eliminado_en: null },
          select: { id: true, razon_social: true, ruc: true },
        });
        if (fila === null) return null;
        const empresa = { ...fila, ruc: fila.ruc ?? '' };
        const { pares } = await cargarCumplimiento(tx, {
          empresa,
          empresaIds: [empresa.id],
          usuarioIds: null,
        });
        const hoy = fechaDeLima(ahora);
        const i = indicadoresCumplimiento(pares, hoy);
        return {
          ruc: empresa.ruc,
          empresa_id: empresa.id,
          razon_social: empresa.razon_social,
          fecha: dia(hoy),
          cumplimiento_pct: i.cumplimiento.porcentaje,
          asignados: i.cumplimiento.asignados,
          cumplen: i.cumplimiento.cumplen,
          trabajadores: i.trabajadores.trabajadores,
          trabajadores_al_dia: i.trabajadores.al_dia,
          certificados_por_vencer: i.vencimientos.por_vencer,
          certificados_vencidos: i.vencimientos.vencidos,
        };
      },
      { timeout: 60_000 },
    );
  }
}

/** ¿El valor no lo usa nadie en la plataforma? Se cuenta con el contexto del sistema. */
async function sinUso(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  contar: () => Promise<number>,
): Promise<boolean> {
  await aplicarAlcance(tx, CONTEXTO_SISTEMA);
  try {
    return (await contar()) === 0;
  } finally {
    await aplicarAlcance(tx, contexto);
  }
}

/** Código del enlace (RN-ACT-02) único en la plataforma: «ANDINA», «ANDINA-2»… */
async function codigoLibre(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  razonSocial: string,
): Promise<string> {
  const base = codigoEnlaceDe(razonSocial).padEnd(3, 'X');
  for (let n = 1; n < 1000; n += 1) {
    const codigo = n === 1 ? base : `${base.slice(0, 20 - String(n).length - 1)}-${String(n)}`;
    if (!codigoEnlaceValido(codigo)) continue;
    if (await sinUso(tx, contexto, () => tx.enlaceActivacion.count({ where: { codigo } }))) {
      return codigo;
    }
  }
  return `E-${randomUUID().slice(0, 8).toUpperCase()}`;
}
