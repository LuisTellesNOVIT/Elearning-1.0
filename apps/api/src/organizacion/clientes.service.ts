import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  type ContextoRls,
  type InvitacionEmitida,
  registrarAuditoria,
  type TransaccionPrisma,
} from '@novit/db';
import {
  admiteReenvioInvitacion,
  CLIENTES_POR_PAGINA,
  enlaceDelCorreo,
  fechaDeLima,
  indicadoresCumplimiento,
  ingresoReciente,
  MENSAJE_CORREO_DUPLICADO,
  MENSAJE_CORREO_LIMITE,
  MENSAJE_EMPRESA_CON_ADMIN,
  MENSAJE_RUC_DUPLICADO,
  MENSAJE_TRANSICION_EMPRESA,
  normalizarBusqueda,
  polizaVigente,
  porcentajeEntero,
  type Resultado,
  transicionEmpresa,
  validarMotivoSuspension,
  validarRazonSocial,
  validarRubro,
  validarRuc,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { ErrorApi, type ErrorDeCampo } from '../comun/error-api.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { Notificaciones } from '../notificaciones/notificaciones.service.js';
import { cargarCumplimiento, type ParConEmpresa } from '../reportes/pares-cumplimiento.js';
import { TIEMPO_LECTURA_REPORTES_MS } from '../reportes/tablero.service.js';
import { contextoRls, noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { aseguradoraDelAlta } from '../usuarios/equipo.service.js';
import { Invitaciones } from '../usuarios/invitaciones.js';
import { validarAdminInicial } from './admin-inicial.js';
import {
  type AdminInicial,
  asignarAdminInicial,
  type AvisoAdmin,
  type CambiosAdminInicial,
  crearEmpresa,
  type ErrorAdminInicial,
  empresaTieneAdmin,
  type InvitacionAdmin,
  type RubroEmpresa,
} from './alta-empresa.js';
import type {
  AdminNombradoRespuesta,
  ClienteCreadoRespuesta,
  ClienteFilaRespuesta,
  ConsultaClientesDto,
  CrearClienteDto,
  DetalleClienteRespuesta,
  IndicadoresClienteRespuesta,
  ListaClientesRespuesta,
  SuspenderClienteDto,
  SuspensionRespuesta,
} from './clientes.dto.js';

/**
 * Mensajes que la especificación no fija para «Nombrar admin» (pregunta funcional de HU-S01):
 * el documento es de alguien dado de baja en la empresa (RN-USR-06; en esta versión no se reactiva,
 * decisión #136). Sigue la forma del aviso de Emifast.
 */
export const MENSAJE_ADMIN_DE_BAJA = 'Esta persona está dada de baja en la empresa.';
/** Plantilla del aviso a quien ya tenía contraseña y recibe el rol admin_empresa (P-160 #330). */
export const PLANTILLA_ADMIN_NOMBRADO = 'admin_nombrado';

const SELECCION_EMPRESA = {
  id: true,
  tipo: true,
  aseguradora_id: true,
  razon_social: true,
  ruc: true,
  rubro: true,
  origen: true,
  estado: true,
  creado_en: true,
} as const;

interface FilaEmpresa {
  id: string;
  tipo: string;
  aseguradora_id: string;
  razon_social: string;
  ruc: string | null;
  rubro: string | null;
  origen: string;
  estado: string;
  creado_en: Date;
}

interface Uso {
  activos: number;
  recientes: number;
}

/** Lo que quedó guardado al nombrar al admin, para avisarle y, si no se puede, deshacerlo. */
interface AdminGuardado extends CambiosAdminInicial {
  usuarioId: string;
  empresaId: string;
  email: string;
  estado: string;
  invitacion: InvitacionAdmin | null;
  aviso: AvisoAdmin | null;
}

const MENSAJE_POR_ERROR: Readonly<Record<ErrorAdminInicial, { codigo: string; mensaje: string }>> =
  {
    TRABAJADOR_DE_BAJA: { codigo: 'CONFLICTO', mensaje: MENSAJE_ADMIN_DE_BAJA },
    CORREO_DUPLICADO: { codigo: 'CONFLICTO', mensaje: MENSAJE_CORREO_DUPLICADO },
    CORREO_LIMITE: { codigo: 'CORREO_LIMITE', mensaje: MENSAJE_CORREO_LIMITE },
  };

/** Datos del alta ya validados (RN-ORG-01, RN-ORG-08, RN-USR-01 a RN-USR-04). */
export interface AltaEmpresaValidada {
  ruc: string;
  razon_social: string;
  rubro: RubroEmpresa;
  admin: AdminInicial;
  aseguradora_id: string;
}

/**
 * Lo que «Convertir» de leads suma al alta (RN-LEA-04): una comprobación antes de crear, lo que
 * escribe en la misma transacción, lo que agrega a la auditoría de la empresa y cómo deshacerlo.
 */
export interface ExtraAlta {
  antes?: (tx: TransaccionPrisma) => Promise<void>;
  despues?: (tx: TransaccionPrisma, empresaId: string) => Promise<void>;
  deshacer?: (tx: TransaccionPrisma) => Promise<void>;
  auditoria?: Record<string, unknown>;
}

/**
 * RN-ORG-08 (P-136 #257): RUC (RN-ORG-01), razón social, rubro, la aseguradora y el admin inicial.
 * Lanza 422 con todos los campos inválidos a la vez (CP-ORG-10, CP-LEA-09).
 */
export function validarAltaEmpresa(
  dto: { ruc?: unknown; razon_social?: unknown; rubro?: unknown; admin?: unknown },
  aseguradoraId: string | null,
): AltaEmpresaValidada {
  const errores: ErrorDeCampo[] = [];
  const de = <T>(campo: string, r: Resultado<T>): T | null => {
    if (r.ok) return r.valor;
    errores.push({ campo, codigo: r.error.regla, mensaje: r.error.mensaje });
    return null;
  };
  const ruc = de('ruc', validarRuc(dto.ruc));
  const razon = de('razon_social', validarRazonSocial(dto.razon_social));
  const rubro = de('rubro', validarRubro(dto.rubro));
  const admin = validarAdminInicial(dto.admin, 'admin.');
  errores.push(...admin.errores);
  if (aseguradoraId === null) {
    errores.push({
      campo: 'aseguradora_id',
      codigo: 'RN-ORG-08',
      mensaje: 'Elige la aseguradora.',
    });
  }
  if (
    errores.length > 0 ||
    ruc === null ||
    razon === null ||
    rubro === null ||
    admin.datos === null ||
    aseguradoraId === null
  ) {
    throw errorValidacion(errores);
  }
  return { ruc, razon_social: razon, rubro, admin: admin.datos, aseguradora_id: aseguradoraId };
}

/**
 * Consola de clientes (HU-S01 #90; DF §6.1, 07 §2, P-136 #257, P-156 #320, P-160 #330).
 *
 * - GET /empresas: empresas del alcance con indicadores de uso y cumplimiento (RN-REP-04, la misma
 *   función del Tablero), filtros, búsqueda y paginación. AA sus empresas, SA todas (RN-ORG-02).
 * - POST /empresas: alta manual con el admin inicial invitado (RN-ORG-01, RN-ORG-08).
 * - POST /empresas/{id}/suspender: solo SA, con motivo (RN-ORG-03, 08 `empresa.estado`).
 * - POST /empresas/{id}/admin: «Nombrar admin» (P-156, P-160).
 * - El detalle (GET /empresas/{id}) lo arma EmpresasService con `detalle`.
 * Una empresa fuera del alcance responde 404 sin revelar que existe (decisión #9).
 */
@Injectable()
export class ClientesService {
  private readonly registro = new Logger(ClientesService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly invitaciones: Invitaciones,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  // ── GET /empresas ─────────────────────────────────────────────────────────

  async listar(
    alcance: AlcanceSolicitud,
    consulta: ConsultaClientesDto,
    ahora: Date = new Date(),
  ): Promise<ListaClientesRespuesta> {
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        const empresas = await tx.empresa.findMany({
          where: { eliminado_en: null, ...filtroAseguradora(alcance) },
          select: SELECCION_EMPRESA,
        });
        const ids = empresas.map((e) => e.id);
        const uso = await usoPorEmpresa(tx, ids, ahora);
        const pares = await paresPorEmpresa(tx, ids);
        const hoy = fechaDeLima(ahora);

        const totalUso = [...uso.values()].reduce(
          (s, u) => ({ activos: s.activos + u.activos, recientes: s.recientes + u.recientes }),
          { activos: 0, recientes: 0 },
        );
        const consolidado = indicadoresCumplimiento([...pares.values()].flat(), hoy).cumplimiento;

        const q = normalizarBusqueda(consulta.q ?? '');
        const filtradas = empresas
          .filter(
            (e) =>
              (consulta.tipo === undefined || e.tipo === consulta.tipo) &&
              (consulta.estado === undefined || e.estado === consulta.estado) &&
              (consulta.rubro === undefined || e.rubro === consulta.rubro) &&
              (consulta.origen === undefined || e.origen === consulta.origen) &&
              (q === '' ||
                normalizarBusqueda(e.razon_social).includes(q) ||
                (e.ruc ?? '').includes(q)),
          )
          .sort(
            (a, b) =>
              a.razon_social.localeCompare(b.razon_social, 'es', { sensitivity: 'base' }) ||
              (a.ruc ?? '').localeCompare(b.ruc ?? ''),
          );
        const porPagina = consulta.por_pagina ?? CLIENTES_POR_PAGINA;
        const pagina = consulta.page ?? 1;
        const visibles = filtradas.slice((pagina - 1) * porPagina, pagina * porPagina);

        return {
          indicadores: {
            clientes_activos: empresas.filter((e) => e.estado === 'activa').length,
            usuarios_activos: totalUso.activos,
            usuarios_ingreso_30d: totalUso.recientes,
            porcentaje_ingreso_30d: porcentajeEntero(totalUso.recientes, totalUso.activos),
            cumplimiento: consolidado,
          },
          datos: visibles.map((e) =>
            fila(
              e,
              uso.get(e.id),
              indicadoresCumplimiento(pares.get(e.id) ?? [], hoy).cumplimiento.porcentaje,
            ),
          ),
          total: filtradas.length,
          pagina,
          por_pagina: porPagina,
          aseguradoras:
            alcance.alcance === 'todo'
              ? await tx.aseguradora.findMany({
                  where: { estado: 'activa' },
                  select: { id: true, razon_social: true },
                  orderBy: [{ razon_social: 'asc' }, { creado_en: 'asc' }],
                })
              : [],
        };
      },
      { timeout: TIEMPO_LECTURA_REPORTES_MS },
    );
  }

  // ── Detalle (lo agrega GET /empresas/{id}) ───────────────────────────────

  /**
   * P-136: indicadores de la empresa (los mismos de la consola), sus admins con contacto y la póliza
   * vigente; P-156: «Nombrar admin» solo para AA y SA y solo sin admin activo o invitado. La empresa
   * ya se buscó en el alcance.
   */
  async detalle(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    empresa: { id: string; origen: string; creado_en: Date },
    ahora: Date = new Date(),
  ): Promise<DetalleClienteRespuesta> {
    const uso = (await usoPorEmpresa(tx, [empresa.id], ahora)).get(empresa.id);
    const pares = (await paresPorEmpresa(tx, [empresa.id])).get(empresa.id) ?? [];
    const admins = await tx.usuario.findMany({
      where: {
        empresa_id: empresa.id,
        eliminado_en: null,
        estado: { not: 'inactivo' },
        roles: { some: { rol: { clave: 'admin_empresa' } } },
      },
      select: {
        id: true,
        nombres: true,
        apellido_paterno: true,
        apellido_materno: true,
        email: true,
        celular: true,
        estado: true,
        password_hash: true,
      },
      orderBy: [{ apellido_paterno: 'asc' }, { nombres: 'asc' }],
    });
    const polizas = await tx.polizaSctr.findMany({
      where: { empresa_id: empresa.id, estado: { not: 'anulada' } },
      select: {
        id: true,
        numero: true,
        vigencia_desde: true,
        vigencia_hasta: true,
        estado: true,
        trabajadores_planilla: true,
      },
    });
    const hoy = fechaDeLima(ahora);
    const vigente = polizaVigente(polizas, hoy);
    const consola = alcance.alcance === 'todo' || alcance.alcance === 'aseguradora';
    return {
      origen: empresa.origen,
      creado_en: empresa.creado_en.toISOString(),
      indicadores: indicadoresDe(uso, indicadoresCumplimiento(pares, hoy).cumplimiento),
      // P-168 (#368): «Reenviar invitación» y «Copiar enlace» para el invitado y para el admin
      // activo sin contraseña (solo PIN). El hash nunca sale en la respuesta.
      admins: admins.map(({ password_hash, ...a }) => ({
        ...a,
        puede_reenviar_invitacion: admiteReenvioInvitacion({
          estado: a.estado,
          roles: ['admin_empresa'],
          tiene_contrasena: password_hash !== null,
        }),
      })),
      poliza_vigente:
        vigente === null
          ? null
          : {
              numero: vigente.numero,
              vigencia_desde: dia(vigente.vigencia_desde),
              vigencia_hasta: dia(vigente.vigencia_hasta),
              trabajadores_planilla: vigente.trabajadores_planilla,
            },
      puede_nombrar_admin: consola && !(await empresaTieneAdmin(tx, empresa.id, ahora)),
    };
  }

  // ── POST /empresas ────────────────────────────────────────────────────────

  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearClienteDto,
    ip: string | null,
  ): Promise<ClienteCreadoRespuesta> {
    // RN-ORG-08: la del admin_aseguradora; el superadmin, la compañía con la que trabaja (T-173).
    const aseguradoraId =
      alcance.alcance === 'aseguradora'
        ? alcance.aseguradora_id
        : await this.bd.conAlcance(alcance, (tx) =>
            aseguradoraDelAlta(tx, alcance.marca?.id ?? dto.aseguradora_id ?? null),
          );
    const datos = validarAltaEmpresa(dto, aseguradoraId ?? null);
    return this.darDeAlta(alcance, { ...datos, origen: 'manual' }, ip);
  }

  /**
   * Alta de la empresa con su admin inicial invitado, ya validada (RN-ORG-08). La usan POST /empresas
   * (origen = manual) y «Convertir» de leads (origen = lead, RN-LEA-04, P-137 #258), que pasa en
   * `extra` lo que escribe en la misma transacción y cómo deshacerlo si no se puede encolar la
   * invitación (#149).
   */
  async darDeAlta(
    alcance: AlcanceSolicitud,
    datos: AltaEmpresaValidada & { origen: 'manual' | 'lead' },
    ip: string | null,
    extra?: ExtraAlta,
  ): Promise<ClienteCreadoRespuesta> {
    const {
      ruc,
      razon_social: razon,
      rubro,
      admin: datosAdmin,
      aseguradora_id: aseguradoraId,
    } = datos;
    const contexto = contextoRls(alcance);
    const ahora = new Date();

    let guardado: { empresa: FilaEmpresa; admin: AdminGuardado };
    try {
      guardado = await this.bd.conContexto(contexto, async (tx) => {
        await extra?.antes?.(tx);
        // RN-ORG-01: el RUC es único en la plataforma, también entre aseguradoras (CP-ORG-02).
        if (await rucEnUso(tx, contexto, ruc)) throw conflicto(MENSAJE_RUC_DUPLICADO);
        const { id } = await crearEmpresa(tx, {
          aseguradora_id: aseguradoraId,
          ruc,
          razon_social: razon,
          rubro,
          origen: datos.origen,
        });
        const empresa = await tx.empresa.findUniqueOrThrow({
          where: { id },
          select: SELECCION_EMPRESA,
        });
        const a = await this.guardarAdmin(tx, contexto, id, datosAdmin, ahora);
        // La empresa se audita sin empresa_id: si no se puede encolar la invitación, se deshace
        // el alta completa (#149) y la auditoría no puede impedirlo.
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: null,
          accion: 'empresa.crear',
          entidad: 'empresa',
          entidad_id: id,
          despues: {
            ruc,
            razon_social: razon,
            rubro,
            origen: datos.origen,
            estado: 'activa',
            aseguradora_id: aseguradoraId,
            admin_id: a.usuarioId,
            ...(extra?.auditoria ?? {}),
          },
          ip,
        });
        await extra?.despues?.(tx, id);
        return { empresa, admin: a };
      });
    } catch (error) {
      if (esViolacionUnica(error)) throw conflicto(MENSAJE_RUC_DUPLICADO);
      throw error;
    }

    await encolarTrasConfirmar(
      () => this.avisarAdmin(guardado.admin),
      () =>
        this.deshacerAlta(
          contexto,
          alcance.usuario_id,
          guardado.empresa.id,
          guardado.admin.usuarioId,
          ip,
          extra?.deshacer,
        ),
      this.registro,
      `la invitación del admin de la empresa ${guardado.empresa.id}`,
    );
    return {
      empresa: fila(guardado.empresa, { activos: 1, recientes: 0 }, null),
      admin: respuestaAdmin(guardado.admin),
    };
  }

  // ── POST /empresas/{id}/suspender ─────────────────────────────────────────

  async suspender(
    alcance: AlcanceSolicitud,
    id: string,
    dto: SuspenderClienteDto,
    ip: string | null,
  ): Promise<SuspensionRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const empresa = await tx.empresa.findFirst({
        where: { id, eliminado_en: null, ...filtroAseguradora(alcance) },
        select: { id: true, estado: true },
      });
      if (empresa === null) throw noEncontrado();
      let motivo: string | null = null;
      if (dto.accion === 'suspender') {
        const m = validarMotivoSuspension(dto.motivo);
        if (!m.ok) throw errorDeRegla(m.error, 'motivo');
        motivo = m.valor;
      } else if (typeof dto.motivo === 'string' && dto.motivo.trim() !== '') {
        motivo = dto.motivo.trim().slice(0, 300);
      }
      const t = transicionEmpresa(empresa.estado, dto.accion);
      if (!t.ok) throw errorDeRegla(t.error);
      // La transición se escribe solo desde el estado leído: dos pedidos a la vez no pasan juntos.
      const escrito = await tx.empresa.updateMany({
        where: { id, estado: empresa.estado },
        data: { estado: t.valor },
      });
      if (escrito.count === 0) throw errorDeRegla(transicionEmpresaFallida());
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: id,
        accion: dto.accion === 'suspender' ? 'empresa.suspender' : 'empresa.reactivar',
        entidad: 'empresa',
        entidad_id: id,
        antes: { estado: empresa.estado },
        despues: { estado: t.valor, ...(motivo === null ? {} : { motivo }) },
        ip,
      });
      return { id, estado: t.valor };
    });
  }

  // ── POST /empresas/{id}/admin ─────────────────────────────────────────────

  async nombrarAdmin(
    alcance: AlcanceSolicitud,
    id: string,
    cuerpo: unknown,
    ip: string | null,
  ): Promise<AdminNombradoRespuesta> {
    const contexto = contextoRls(alcance);
    // 404 antes que 422: una empresa fuera del alcance no revela nada (decisión #9).
    await this.bd.conContexto(contexto, (tx) => this.exigirEmpresa(tx, alcance, id));
    const v = validarAdminInicial(cuerpo);
    if (v.datos === null) throw errorValidacion(v.errores);
    const datos = v.datos;
    const ahora = new Date();
    const guardado = await this.bd.conContexto(contexto, async (tx) => {
      await this.exigirEmpresa(tx, alcance, id);
      // Pone en fila a dos «Nombrar admin» simultáneos de la misma empresa.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`nombrar-admin:${id}`}))`;
      if (await empresaTieneAdmin(tx, id, ahora)) throw conflicto(MENSAJE_EMPRESA_CON_ADMIN);
      const a = await this.guardarAdmin(tx, contexto, id, datos, ahora);
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: id,
        accion: 'empresa.nombrar_admin',
        entidad: 'usuario',
        entidad_id: a.usuarioId,
        despues: {
          rol: 'admin_empresa',
          estado: a.estado,
          cuenta_existente: !a.creado,
          invitacion: a.invitacion !== null,
        },
        ip,
      });
      return a;
    });
    await encolarTrasConfirmar(
      () => this.avisarAdmin(guardado),
      () => this.deshacerNombramiento(contexto, alcance.usuario_id, guardado, ip),
      this.registro,
      `el correo del admin nombrado ${guardado.usuarioId}`,
    );
    return respuestaAdmin(guardado);
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  private async exigirEmpresa(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<void> {
    const e = await tx.empresa.findFirst({
      where: { id, eliminado_en: null, ...filtroAseguradora(alcance) },
      select: { id: true },
    });
    if (e === null) throw noEncontrado();
  }

  /** RN-ORG-08, P-156, P-160: escribe el admin y traduce sus errores a 409. */
  private async guardarAdmin(
    tx: TransaccionPrisma,
    contexto: ContextoRls,
    empresaId: string,
    datos: AdminInicial,
    ahora: Date,
  ): Promise<AdminGuardado> {
    const r = await asignarAdminInicial(tx, contexto, empresaId, datos, 'manual', ahora);
    if ('error' in r) {
      const e = MENSAJE_POR_ERROR[r.error];
      throw new ErrorApi(e.codigo, e.mensaje, HttpStatus.CONFLICT);
    }
    const u = await tx.usuario.findUniqueOrThrow({
      where: { id: r.usuarioId },
      select: { email: true, estado: true },
    });
    return {
      usuarioId: r.usuarioId,
      empresaId,
      email: u.email ?? datos.email,
      estado: u.estado,
      invitacion: r.invitacion,
      aviso: r.aviso,
      creado: r.creado,
      rolAgregado: r.rolAgregado,
      correoAsignado: r.correoAsignado,
    };
  }

  /** La invitación de 7 días (RN-USR-05) o, si ya tenía contraseña, el aviso (P-160). */
  private async avisarAdmin(a: AdminGuardado): Promise<void> {
    if (a.invitacion !== null) {
      await this.invitaciones.encolar({
        usuarioId: a.invitacion.usuarioId,
        empresaId: a.invitacion.empresaId,
        nombres: a.invitacion.nombres,
        token: a.invitacion.invitacion.token,
        expiraEn: a.invitacion.invitacion.expira_en,
      });
      return;
    }
    if (a.aviso !== null) {
      const empresa = await this.bd.conSistema((tx) =>
        tx.empresa.findUniqueOrThrow({
          where: { id: a.aviso?.empresaId ?? '' },
          select: { razon_social: true },
        }),
      );
      await this.notificaciones.enviar({
        plantilla: PLANTILLA_ADMIN_NOMBRADO,
        usuario_id: a.aviso.usuarioId,
        empresa_id: a.aviso.empresaId,
        origen: 'aviso',
        variables: {
          nombre: a.aviso.nombres,
          empresa: empresa.razon_social,
          enlace: enlaceDelCorreo('admin_nombrado', this.config.WEB_ORIGEN),
        },
      });
    }
  }

  /** Compensación del alta (#149): borra la empresa y su admin, y deja constancia. */
  private async deshacerAlta(
    contexto: ContextoRls,
    actorId: string,
    empresaId: string,
    usuarioId: string,
    ip: string | null,
    antesDeBorrar?: (tx: TransaccionPrisma) => Promise<void>,
  ): Promise<void> {
    await this.bd.conContexto(contexto, async (tx) => {
      await antesDeBorrar?.(tx);
      await tx.tokenAcceso.deleteMany({ where: { usuario_id: usuarioId } });
      await tx.usuarioRol.deleteMany({ where: { usuario_id: usuarioId } });
      await tx.usuario.delete({ where: { id: usuarioId } });
      await tx.automatizacion.deleteMany({ where: { empresa_id: empresaId } });
      await tx.empresa.delete({ where: { id: empresaId } });
      await registrarAuditoria(tx, {
        usuario_id: actorId,
        empresa_id: null,
        accion: 'empresa.crear_deshecho',
        entidad: 'empresa',
        entidad_id: empresaId,
        despues: { motivo: 'No se pudo encolar el correo de invitación.' },
        ip,
      });
    });
  }

  /** Compensación de «Nombrar admin» (#149): deja la cuenta como estaba. */
  private async deshacerNombramiento(
    contexto: ContextoRls,
    actorId: string,
    a: AdminGuardado,
    ip: string | null,
  ): Promise<void> {
    await this.bd.conContexto(contexto, async (tx) => {
      const inv: InvitacionEmitida | undefined = a.invitacion?.invitacion;
      if (inv !== undefined) {
        await tx.tokenAcceso.deleteMany({ where: { id: inv.id } });
        if (inv.anuladas.length > 0) {
          await tx.tokenAcceso.updateMany({
            where: { id: { in: inv.anuladas } },
            data: { anulado_en: null },
          });
        }
      }
      if (a.creado) {
        await tx.tokenAcceso.deleteMany({ where: { usuario_id: a.usuarioId } });
        await tx.usuarioRol.deleteMany({ where: { usuario_id: a.usuarioId } });
        await tx.usuario.delete({ where: { id: a.usuarioId } });
      } else {
        if (a.rolAgregado) {
          await tx.usuarioRol.deleteMany({
            where: { usuario_id: a.usuarioId, rol: { clave: 'admin_empresa' } },
          });
        }
        if (a.correoAsignado) {
          await tx.usuario.update({ where: { id: a.usuarioId }, data: { email: null } });
        }
      }
      await registrarAuditoria(tx, {
        usuario_id: actorId,
        empresa_id: a.empresaId,
        accion: 'empresa.nombrar_admin_deshecho',
        entidad: 'usuario',
        entidad_id: a.usuarioId,
        despues: { motivo: 'No se pudo encolar el correo del admin.' },
        ip,
      });
    });
  }
}

// ── Funciones de apoyo ──────────────────────────────────────────────────────

/** RN-ORG-02: el admin de aseguradora, solo sus empresas (la RLS lo vuelve a limitar). */
function filtroAseguradora(alcance: AlcanceSolicitud): { aseguradora_id?: string } {
  return alcance.alcance === 'aseguradora' ? { aseguradora_id: alcance.aseguradora_id ?? '' } : {};
}

/** RN-ORG-01: el RUC se busca en toda la plataforma, con el contexto del sistema. */
async function rucEnUso(
  tx: TransaccionPrisma,
  contexto: ContextoRls,
  ruc: string,
): Promise<boolean> {
  await aplicarAlcance(tx, CONTEXTO_SISTEMA);
  try {
    return (await tx.empresa.count({ where: { ruc } })) > 0;
  } finally {
    await aplicarAlcance(tx, contexto);
  }
}

/** P-127 y P-136: usuarios no dados de baja y los que ingresaron en los últimos 30 días. */
async function usoPorEmpresa(
  tx: TransaccionPrisma,
  ids: readonly string[],
  ahora: Date,
): Promise<Map<string, Uso>> {
  const uso = new Map<string, Uso>(ids.map((id) => [id, { activos: 0, recientes: 0 }]));
  if (ids.length === 0) return uso;
  const usuarios = await tx.usuario.findMany({
    where: { empresa_id: { in: [...ids] }, eliminado_en: null, estado: { not: 'inactivo' } },
    select: { empresa_id: true, ultimo_acceso: true },
  });
  for (const u of usuarios) {
    const e = u.empresa_id === null ? undefined : uso.get(u.empresa_id);
    if (e === undefined) continue;
    e.activos += 1;
    if (ingresoReciente(u.ultimo_acceso, ahora)) e.recientes += 1;
  }
  return uso;
}

/** RN-REP-04: los pares trabajador–curso de la misma función del Tablero, por empresa. */
async function paresPorEmpresa(
  tx: TransaccionPrisma,
  ids: string[],
): Promise<Map<string, ParConEmpresa[]>> {
  const { pares } = await cargarCumplimiento(tx, {
    empresa: null,
    empresaIds: ids,
    usuarioIds: null,
  });
  const porEmpresa = new Map<string, ParConEmpresa[]>();
  for (const p of pares) {
    const lista = porEmpresa.get(p.empresa_id);
    if (lista === undefined) porEmpresa.set(p.empresa_id, [p]);
    else lista.push(p);
  }
  return porEmpresa;
}

function indicadoresDe(
  uso: Uso | undefined,
  cumplimiento: { asignados: number; cumplen: number; porcentaje: number | null },
): IndicadoresClienteRespuesta {
  const activos = uso?.activos ?? 0;
  const recientes = uso?.recientes ?? 0;
  return {
    usuarios_activos: activos,
    usuarios_ingreso_30d: recientes,
    porcentaje_ingreso_30d: porcentajeEntero(recientes, activos),
    cumplimiento,
  };
}

function fila(
  e: FilaEmpresa,
  uso: Uso | undefined,
  cumplimiento: number | null,
): ClienteFilaRespuesta {
  const activos = uso?.activos ?? 0;
  return {
    id: e.id,
    tipo: e.tipo,
    razon_social: e.razon_social,
    ruc: e.ruc,
    rubro: e.rubro,
    origen: e.origen,
    estado: e.estado,
    usuarios_activos: activos,
    porcentaje_ingreso_30d: porcentajeEntero(uso?.recientes ?? 0, activos),
    porcentaje_cumplimiento: cumplimiento,
    creado_en: e.creado_en.toISOString(),
  };
}

function respuestaAdmin(a: AdminGuardado): AdminNombradoRespuesta {
  return {
    usuario_id: a.usuarioId,
    estado: a.estado,
    email: a.email,
    cuenta_existente: !a.creado,
    invitacion:
      a.invitacion === null
        ? null
        : {
            expira_en: a.invitacion.invitacion.expira_en.toISOString(),
            enviada_por_correo: true,
          },
  };
}

function transicionEmpresaFallida() {
  return {
    regla: '08-maquinas-de-estado',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJE_TRANSICION_EMPRESA,
  };
}

const dia = (d: Date): string => d.toISOString().slice(0, 10);
