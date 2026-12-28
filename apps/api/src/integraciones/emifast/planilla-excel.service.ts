import { createHash } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ContextoRls } from '@novit/db';
import {
  diaDeLima,
  type ErrorFilaEmifast,
  MAXIMO_LOTE_EMIFAST,
  MENSAJE_CORREO_INVALIDO,
  MENSAJE_RUC_INVALIDO,
  rucValido,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi, type ErrorDeCampo } from '../../comun/error-api.js';
import { conflicto, errorValidacion } from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import {
  idDeClave,
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../../notificaciones/notificaciones.service.js';
import { empresaTieneAdmin } from '../../organizacion/alta-empresa.js';
import { exigirEnAlcance, noEncontrado, sinPermiso } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { aseguradoraDelAlta, MENSAJE_ELIGE_ASEGURADORA } from '../../usuarios/equipo.service.js';
import {
  type CuerpoEmpresa,
  EmpresasEmifastService,
  validarAdminInicial,
  validarCuerpoEmpresa,
} from './empresas-emifast.service.js';
import {
  contextoEmifast,
  IntegracionesEmifast,
  type LlamadaEmifast,
} from './integracion-emifast.js';
import { LotesEmifastService } from './lotes-emifast.service.js';
import type { CargaPlanillaRespuesta, RevisionPlanillaRespuesta } from './planilla-excel.dto.js';
import {
  cuerpoEmpresaDe,
  fechaDePlanilla,
  type FilaObservada,
  type FilaValida,
  filasDePlanilla,
  generarPlanilla,
  leerPlanilla,
  MENSAJES_PLANILLA,
  noSeCargo,
  type PlanillaLeida,
  RUC_EJEMPLO,
} from './plantilla-planilla.js';
import { exigirSeguros } from '../../marcas/solo-seguros.js';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Filas que se muestran en la revisión; todas van en el Excel de errores. */
const MAXIMO_EN_PANTALLA = 100;
const REGLA = 'RN-INT-21';

export type ArchivoSubido = { originalname: string; buffer: Buffer } | undefined;

interface Interpretada {
  planilla: PlanillaLeida;
  ruc: string;
  cuerpo: Record<string, unknown>;
  empresa: CuerpoEmpresa;
  conAdmin: boolean;
  /** Errores del admin inicial: solo importan si la empresa aún no tiene uno. */
  erroresAdmin: ErrorDeCampo[];
  validas: FilaValida[];
  rechazadas: FilaObservada[];
  avisos: FilaObservada[];
  /** Por qué no se puede confirmar, o null. */
  motivo: string | null;
}

/** Datos de la carga confirmada, en el almacenamiento privado (como las importaciones de usuarios). */
interface CargaGuardada {
  id: string;
  aseguradora_id: string;
  integracion_id: string;
  empresa_id: string;
  razon_social: string;
  cliente_nuevo: boolean;
  admin_mensaje: string | null;
  huella: string;
  total: number;
  /** Idempotency-Key de cada lote de trabajadores y la fila del Excel de cada trabajador. */
  lotes: { clave: string; filas: number[] }[];
  rechazadas: FilaObservada[];
}

/** Mensajes sencillos para los campos del cliente (los de RN-INT-10 hablan de la API). */
const MENSAJE_DE_CAMPO: Record<string, string> = {
  rubro: MENSAJES_PLANILLA.rubro,
  'poliza_sctr.vigencia_hasta': MENSAJES_PLANILLA.vigencia,
};

const MENSAJE_ADMIN: Record<string, string> = {
  NOMBRES_INVALIDOS: 'Admin: escribe sus nombres y su apellido paterno.',
  CORREO_REQUERIDO: 'Admin: escribe su correo, porque ahí le llega la invitación.',
  CORREO_INVALIDO: `Admin: ${MENSAJE_CORREO_INVALIDO}`,
  DOCUMENTO_INVALIDO: 'Admin: revisa su tipo y número de documento.',
};

/**
 * Carga por Excel del cliente y sus usuarios cuando Emifast no funcione (T-167 #614, RN-INT-21). El
 * archivo se convierte en los mismos cuerpos que envía Emifast y sigue el mismo camino
 * (EmpresasEmifastService y LotesEmifastService): aquí no hay reglas propias de alta ni de matrícula.
 *
 * - Revisar no guarda ni envía nada: el navegador vuelve a mandar el archivo al confirmar.
 * - Confirmar es idempotente: las claves de los lotes salen del `confirmacion_id` y de quien confirma.
 */
@Injectable()
export class PlanillaExcelService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly integraciones: IntegracionesEmifast,
    private readonly empresas: EmpresasEmifastService,
    private readonly lotes: LotesEmifastService,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  // ── Paso 2: revisar ────────────────────────────────────────────────────────

  async revisar(
    alcance: AlcanceSolicitud,
    archivo: ArchivoSubido,
    aseguradoraPedida: string | undefined,
  ): Promise<RevisionPlanillaRespuesta> {
    const aseguradoraId = await this.aseguradora(alcance, aseguradoraPedida);
    const p = await interpretar(archivo);
    const s = await this.situacion(aseguradoraId, alcance.usuario_id, p);
    const errores = [...p.rechazadas, ...s.deBaja].sort((a, b) => a.fila - b.fila);
    const motivo =
      p.motivo ?? (s.deBaja.length === p.validas.length ? MENSAJES_PLANILLA.sinFilasValidas : null);
    const hoy = diaDeLima(this.reloj.ahora());
    const { poliza } = p.empresa;
    const admin = p.empresa.admin as { email?: string } | undefined;
    return {
      cliente: {
        ruc: p.ruc,
        razon_social: p.empresa.razon_social,
        rubro: p.empresa.rubro,
        nuevo: s.empresaId === null,
        poliza: {
          numero: poliza.numero,
          vigencia_desde: poliza.vigencia_desde.toISOString().slice(0, 10),
          vigencia_hasta: poliza.vigencia_hasta.toISOString().slice(0, 10),
          nueva: s.polizaNueva,
          vencida: poliza.vigencia_hasta.getTime() < hoy.getTime(),
        },
        admin: s.tieneAdmin ? 'ya_tiene' : p.conAdmin ? 'se_invita' : 'sin_admin',
        admin_correo: !s.tieneAdmin && p.conAdmin ? (admin?.email ?? null) : null,
      },
      usuarios: {
        total: p.planilla.usuarios.length,
        nuevos: s.nuevos,
        actualizados: s.actualizados,
        con_error: errores.length,
        con_aviso: p.avisos.length,
        invitaciones: s.invitaciones,
      },
      errores: errores.slice(0, MAXIMO_EN_PANTALLA),
      avisos: p.avisos.slice(0, MAXIMO_EN_PANTALLA),
      puede_confirmar: motivo === null,
      motivo,
    };
  }

  // ── Paso 3: confirmar ──────────────────────────────────────────────────────

  async confirmar(
    alcance: AlcanceSolicitud,
    archivo: ArchivoSubido,
    d: { confirmacion_id: string; aseguradora_id?: string },
    ip: string | null,
  ): Promise<CargaPlanillaRespuesta> {
    const aseguradoraId = await this.aseguradora(alcance, d.aseguradora_id);
    const p = await interpretar(archivo);
    if (p.motivo !== null) {
      throw errorValidacion([{ campo: 'archivo', codigo: REGLA, mensaje: p.motivo }]);
    }
    const contenido = (archivo as { buffer: Buffer }).buffer;
    const huella = createHash('sha256').update(contenido).digest('hex');
    // El id depende de quién confirma: el confirmacion_id de otra persona no abre ni toca su carga.
    const id = idDeClave(
      `planilla-excel:${aseguradoraId}:${alcance.usuario_id}:${d.confirmacion_id}`,
    );
    const previa = await this.leer(id);
    if (previa !== null && previa.huella !== huella) {
      throw conflicto('El archivo cambió después de la revisión. Vuelve a elegirlo y revísalo.');
    }
    // Se comprueba otra vez: pudo cambiar algo desde la revisión.
    if (previa === null) await this.situacion(aseguradoraId, alcance.usuario_id, p);

    const nombre = (archivo as { originalname: string }).originalname.slice(0, 200);
    const llamada = (parte: string): LlamadaEmifast => ({
      integracionId,
      aseguradoraId,
      idempotencyKey: idDeClave(`${id}:${parte}`),
      excel: {
        usuarioId: alcance.usuario_id,
        ip,
        archivo: nombre,
        totalFilas: p.planilla.usuarios.length,
        filasConError: p.rechazadas.length,
      },
    });
    const integracionId = await this.integraciones.asegurar(aseguradoraId);

    // El mismo camino de Emifast: primero el cliente y su póliza…
    const empresa = await this.empresas.upsert(
      llamada('cliente'),
      p.ruc,
      Buffer.from(JSON.stringify(p.cuerpo), 'utf8'),
      p.cuerpo,
    );
    // …y después los usuarios, en lotes de hasta 1,000 (RN-INT-18).
    const tramos: FilaValida[][] = [];
    for (let i = 0; i < p.validas.length; i += MAXIMO_LOTE_EMIFAST) {
      tramos.push(p.validas.slice(i, i + MAXIMO_LOTE_EMIFAST));
    }
    const claveDe = (i: number) => llamada(`usuarios-${String(i + 1)}`);
    const carga: CargaGuardada = {
      id,
      aseguradora_id: aseguradoraId,
      integracion_id: integracionId,
      empresa_id: empresa.empresa_id,
      razon_social: p.empresa.razon_social,
      cliente_nuevo: empresa.creada,
      admin_mensaje: empresa.admin?.mensaje ?? null,
      huella,
      total: p.planilla.usuarios.length,
      lotes: tramos.map((t, i) => ({
        clave: claveDe(i).idempotencyKey as string,
        filas: t.map((f) => f.fila),
      })),
      rechazadas: p.rechazadas,
    };
    await this.archivos.guardar(claveArchivo(id), contenido, XLSX);
    await this.archivos.guardar(
      claveCarga(id),
      Buffer.from(JSON.stringify(carga), 'utf8'),
      'application/json',
    );
    const loteIds: string[] = [];
    for (const [i, tramo] of tramos.entries()) {
      const cuerpo = {
        poliza_numero: p.empresa.poliza.numero,
        trabajadores: tramo.map((f) => f.cuerpo),
      };
      const { lote_id } = await this.lotes.recibirTrabajadores(
        claveDe(i),
        p.ruc,
        Buffer.from(JSON.stringify(cuerpo), 'utf8'),
        cuerpo,
      );
      loteIds.push(lote_id);
    }
    // Si algo falló antes, el botón se vuelve a pulsar y continúa donde quedó.
    await this.lotes.encolarEnCadena(llamada('cola'), loteIds);
    return this.resultado(carga);
  }

  async obtener(alcance: AlcanceSolicitud, id: string): Promise<CargaPlanillaRespuesta> {
    const carga = await this.leer(id);
    if (carga === null) throw noEncontrado();
    exigirEnAlcance(alcance, {
      empresa_id: carga.empresa_id,
      aseguradora_id: carga.aseguradora_id,
    });
    return this.resultado(carga);
  }

  // ── Apoyo ──────────────────────────────────────────────────────────────────

  /** La del admin de aseguradora sale de su sesión; el superadmin la elige si hay más de una. */
  private async aseguradora(
    alcance: AlcanceSolicitud,
    pedida: string | undefined,
  ): Promise<string> {
    if (alcance.alcance === 'aseguradora' && alcance.aseguradora_id !== null) {
      const aseguradoraId = alcance.aseguradora_id;
      await this.bd.conAlcance(alcance, (tx) => exigirSeguros(tx, { aseguradoraId }));
      return aseguradoraId;
    }
    if (alcance.alcance !== 'todo') throw sinPermiso();
    const id = await this.bd.conAlcance(alcance, (tx) =>
      aseguradoraDelAlta(tx, alcance.marca?.id ?? pedida ?? null),
    );
    if (id === undefined) {
      throw errorValidacion([
        { campo: 'aseguradora_id', codigo: REGLA, mensaje: MENSAJE_ELIGE_ASEGURADORA },
      ]);
    }
    await this.bd.conAlcance(alcance, (tx) => exigirSeguros(tx, { aseguradoraId: id }));
    return id;
  }

  /** Qué cambiaría la carga, sin escribir nada. Falla si el cliente no se puede cargar. */
  private async situacion(aseguradoraId: string, usuarioId: string, p: Interpretada) {
    await this.empresas.exigirSinChoques(aseguradoraId, p.ruc, p.empresa.poliza.numero);
    const contexto: ContextoRls = { nivel: 'aseguradora', aseguradoraId, usuarioId };
    return this.bd.conContexto(contexto, async (tx) => {
      const empresa = await tx.empresa.findFirst({
        where: { ruc: p.ruc },
        select: { id: true, eliminado_en: true },
      });
      if (empresa !== null && empresa.eliminado_en !== null) {
        throw errorValidacion([
          { campo: 'ruc', codigo: REGLA, mensaje: 'El cliente con ese RUC está dado de baja.' },
        ]);
      }
      const tieneAdmin =
        empresa !== null && (await empresaTieneAdmin(tx, empresa.id, this.reloj.ahora()));
      if (!tieneAdmin && p.erroresAdmin.length > 0) throw errorValidacion(p.erroresAdmin);
      const poliza = await tx.polizaSctr.count({ where: { numero: p.empresa.poliza.numero } });
      const existentes =
        empresa === null
          ? []
          : await tx.usuario.findMany({
              where: {
                empresa_id: empresa.id,
                nro_documento: { in: p.validas.map((f) => f.nro_documento) },
              },
              select: {
                tipo_documento: true,
                nro_documento: true,
                estado: true,
                eliminado_en: true,
              },
            });
      const porDocumento = new Map(
        existentes.map((u) => [
          `${u.tipo_documento}:${u.nro_documento}`,
          u.estado === 'inactivo' || u.eliminado_en !== null ? 'baja' : 'sigue',
        ]),
      );
      const deBaja: FilaObservada[] = [];
      let nuevos = 0;
      let actualizados = 0;
      let invitaciones = 0;
      for (const f of p.validas) {
        const e = porDocumento.get(`${f.tipo_documento}:${f.nro_documento}`);
        if (e === undefined) {
          nuevos += 1;
          if (f.conCorreo) invitaciones += 1;
        } else if (e === 'sigue') actualizados += 1;
        else {
          deBaja.push({
            fila: f.fila,
            nro_documento: f.nro_documento,
            mensaje: 'La persona está dada de baja. La reactiva el admin de la empresa.',
          });
        }
      }
      return {
        empresaId: empresa?.id ?? null,
        tieneAdmin,
        polizaNueva: poliza === 0,
        nuevos,
        actualizados,
        invitaciones,
        deBaja,
      };
    });
  }

  private async leer(id: string): Promise<CargaGuardada | null> {
    const c = await this.archivos.leer(claveCarga(id));
    return c === null ? null : (JSON.parse(c.toString('utf8')) as CargaGuardada);
  }

  private async resultado(carga: CargaGuardada): Promise<CargaPlanillaRespuesta> {
    const contexto = contextoEmifast({
      integracionId: carga.integracion_id,
      aseguradoraId: carga.aseguradora_id,
    });
    const lotes = await this.bd.conContexto(contexto, (tx) =>
      tx.loteEmifast.findMany({
        where: { idempotency_key: { in: carga.lotes.map((l) => l.clave) } },
        select: {
          idempotency_key: true,
          estado: true,
          recibidos: true,
          creados: true,
          actualizados: true,
          errores: true,
        },
      }),
    );
    const filasDe = new Map(carga.lotes.map((l) => [l.clave, l.filas]));
    let procesados = carga.rechazadas.length;
    let nuevos = 0;
    let actualizados = 0;
    let terminados = 0;
    const errores: FilaObservada[] = [...carga.rechazadas];
    const avisos: FilaObservada[] = [];
    for (const l of lotes) {
      if (l.estado !== 'procesado' && l.estado !== 'procesado_con_errores') continue;
      terminados += 1;
      procesados += l.recibidos;
      nuevos += l.creados;
      actualizados += l.actualizados;
      const filas = filasDe.get(l.idempotency_key) ?? [];
      for (const e of (l.errores ?? []) as unknown as ErrorFilaEmifast[]) {
        (noSeCargo(e.codigo) ? errores : avisos).push({
          fila: filas[e.fila - 1] ?? e.fila,
          nro_documento: e.nro_documento,
          mensaje: e.mensaje,
        });
      }
    }
    const terminada = terminados === carga.lotes.length;
    const observadas = [...errores, ...avisos];
    return {
      id: carga.id,
      estado: terminada ? 'terminada' : 'procesando',
      empresa_id: carga.empresa_id,
      razon_social: carga.razon_social,
      cliente_nuevo: carga.cliente_nuevo,
      admin_mensaje: carga.admin_mensaje,
      total: carga.total,
      procesados,
      nuevos,
      actualizados,
      con_error: new Set(errores.map((e) => e.fila)).size,
      con_aviso: new Set(avisos.map((e) => e.fila)).size,
      url_errores:
        terminada && observadas.length > 0 ? await this.excelDeErrores(carga.id, observadas) : null,
    };
  }

  /**
   * Excel con las filas observadas y su motivo, en la misma plantilla y con la hoja Cliente llena: se
   * corrige y se vuelve a subir tal cual. Se genera una sola vez.
   */
  private async excelDeErrores(id: string, observadas: FilaObservada[]): Promise<string> {
    const clave = claveErrores(id);
    if (!(await this.archivos.existe(clave))) {
      const original = await this.archivos.leer(claveArchivo(id));
      const lectura = original === null ? null : await leerPlanilla(original);
      if (lectura === null || !lectura.ok) {
        throw new ErrorApi(
          'ERROR_INTERNO',
          'No pudimos preparar el Excel de errores.',
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }
      const motivos = new Map<number, string[]>();
      for (const o of observadas) {
        const lista = motivos.get(o.fila) ?? [];
        if (!lista.includes(o.mensaje)) lista.push(o.mensaje);
        motivos.set(o.fila, lista);
      }
      const filas = lectura.planilla.usuarios.filter((u) => motivos.has(u.fila));
      await this.archivos.guardar(
        clave,
        await generarPlanilla({
          datosCliente: lectura.planilla.datosCliente,
          usuarios: filas,
          errores: filas.map((u) => ({
            fila: u.fila,
            motivo: (motivos.get(u.fila) ?? []).join(' '),
          })),
        }),
        XLSX,
      );
    }
    return this.archivos.urlFirmada(clave);
  }
}

const base = (id: string) => `planillas-excel/${id}`;
const claveArchivo = (id: string) => `${base(id)}/archivo.xlsx`;
const claveCarga = (id: string) => `${base(id)}/carga.json`;
const claveErrores = (id: string) => `${base(id)}/errores.xlsx`;

/** Lee y valida el archivo sin tocar la base. Lanza 422 si no sirve o si el cliente tiene errores. */
async function interpretar(archivo: ArchivoSubido): Promise<Interpretada> {
  const rechazo = (mensaje: string) =>
    errorValidacion([{ campo: 'archivo', codigo: REGLA, mensaje }]);
  if (archivo === undefined || !archivo.originalname.toLowerCase().endsWith('.xlsx')) {
    throw rechazo(MENSAJES_PLANILLA.noEsPlantilla);
  }
  const lectura = await leerPlanilla(archivo.buffer);
  if (!lectura.ok) throw rechazo(lectura.mensaje);
  const { planilla } = lectura;
  const { ruc, cuerpo, conAdmin } = cuerpoEmpresaDe(planilla.datosCliente);

  const errores: ErrorDeCampo[] = [];
  if (!rucValido(ruc)) {
    errores.push({ campo: 'ruc', codigo: 'RN-ORG-01', mensaje: MENSAJE_RUC_INVALIDO });
  }
  let empresa: CuerpoEmpresa | null = null;
  try {
    empresa = validarCuerpoEmpresa(cuerpo);
  } catch (e) {
    if (!(e instanceof ErrorApi) || e.campos === undefined) throw e;
    errores.push(
      ...e.campos.map((c) => ({ ...c, mensaje: MENSAJE_DE_CAMPO[c.campo] ?? c.mensaje })),
    );
  }
  const { emitida_en } = planilla.datosCliente;
  if (emitida_en !== '' && fechaDePlanilla(emitida_en) === null) {
    errores.push({
      campo: 'poliza_sctr.emitida_en',
      codigo: REGLA,
      mensaje: `Póliza emitida el: ${MENSAJES_PLANILLA.fecha}`,
    });
  }
  if (errores.length > 0 || empresa === null) throw errorValidacion(errores);

  const admin = conAdmin ? validarAdminInicial(cuerpo.admin) : null;
  const filas = filasDePlanilla(planilla.usuarios);
  return {
    planilla,
    ruc,
    cuerpo,
    empresa,
    conAdmin,
    erroresAdmin:
      admin === null || admin.ok
        ? []
        : [
            {
              campo: 'admin',
              codigo: 'RN-ORG-08',
              mensaje: MENSAJE_ADMIN[admin.codigo] ?? admin.mensaje,
            },
          ],
    ...filas,
    motivo:
      ruc === RUC_EJEMPLO
        ? MENSAJES_PLANILLA.ejemplo
        : filas.validas.length === 0
          ? MENSAJES_PLANILLA.sinFilasValidas
          : null,
  };
}
