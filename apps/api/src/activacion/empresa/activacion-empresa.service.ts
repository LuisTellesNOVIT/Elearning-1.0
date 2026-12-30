import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  activacionBloqueada,
  coincideFiltroEstado,
  enlaceConCanal,
  ESTADOS_TRABAJADOR_ACTIVACION,
  type EstadoTrabajadorActivacion,
  ETIQUETAS_ESTADO_TRABAJADOR,
  faltanParaSello,
  LIMITES_ACTIVACION,
  MENSAJES_ACTIVACION,
  MENSAJES_PANEL,
  mensajeKit,
  mensajeRecordatorio,
  solicitudVencida,
  textoSello,
  transicionSolicitudValida,
  validarMatriculaPorEmpresa,
  venceSolicitud,
} from '@novit/reglas';
import QRCode from 'qrcode';
import { sha256, tokenAleatorio } from '../../acceso/criptografia.js';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi } from '../../comun/error-api.js';
import { conflicto, esViolacionUnica } from '../../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { cursoBaseDe } from '../../integraciones/emifast/planilla-emifast.js';
import { MatriculaService } from '../../matricula/matricula.service.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { contextoRls, exigirEnAlcance, noEncontrado } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { correoEnLimiteEnTransaccion } from '../../usuarios/alta.js';
import { correoEnmascarado, enlaceAprobado } from '../publico/activacion-publico.service.js';
import type {
  CanalRespuesta,
  FiltroSolicitudesDto,
  FiltroTrabajadoresActivacionDto,
  KitRespuesta,
  ListaSolicitudesRespuesta,
  ListaTrabajadoresActivacionRespuesta,
  ReenvioEnlaceRespuesta,
  ResumenActivacionRespuesta,
  SolicitudActivacionRespuesta,
  SolicitudResueltaRespuesta,
} from './activacion-empresa.dto.js';
import {
  type AlcancePanel,
  cargarPlanilla,
  nombreCompleto,
  polizaVigenteDe,
  porcentajeDePlanilla,
  recalcularSello,
  resolverAlcancePanel,
  type SelloCalculado,
  type TrabajadorPanel,
} from './panel-activacion.js';
import { marcaDeEmpresa } from '../../marcas/marca-documento.js';
import { exigirSeguros } from '../../marcas/solo-seguros.js';

const ETIQUETAS_CANAL: Readonly<Record<string, string>> = {
  qr_constancia: 'QR de la constancia SCTR',
  enlace_empresa: 'Enlace compartido por la empresa',
  afiche: 'Afiche en obra',
  directo: 'Enlace directo',
  solicitud: 'Solicitud de acceso aprobada',
  charla: 'Charla con supervisor',
  cuenta_previa: 'Ya tenía cuenta',
};

const transicionInvalida = (mensaje: string): ErrorApi =>
  new ErrorApi('TRANSICION_INVALIDA', mensaje, HttpStatus.CONFLICT);

const limiteEnlaces = (): ErrorApi =>
  new ErrorApi(
    'LIMITE',
    MENSAJES_ACTIVACION.limiteEnlaces,
    HttpStatus.TOO_MANY_REQUESTS,
    undefined,
    {
      'Retry-After': '3600',
    },
  );

const fechaLima = (f: Date): string =>
  f.toLocaleDateString('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** Datos de la empresa para el panel, el kit y los correos. */
export interface EmpresaPanel {
  id: string;
  nombre: string;
  razon_social: string;
  ruc: string;
  aseguradora_id: string;
  curso_base_id: string | null;
  curso_base: string | null;
  enlace: { id: string; codigo: string; url: string; activo: boolean } | null;
}

export async function datosEmpresa(
  tx: TransaccionPrisma,
  empresaId: string,
): Promise<EmpresaPanel> {
  const e = await tx.empresa.findFirst({
    where: { id: empresaId, eliminado_en: null },
    select: {
      id: true,
      razon_social: true,
      nombre_portal: true,
      ruc: true,
      aseguradora_id: true,
      aseguradora: { select: { curso_base: { select: { id: true, titulo: true } } } },
    },
  });
  if (e === null) throw noEncontrado();
  const enlace = await tx.enlaceActivacion.findUnique({
    where: { empresa_id: empresaId },
    select: { id: true, codigo: true, url: true, activo: true },
  });
  return {
    id: e.id,
    nombre: e.nombre_portal?.trim() || e.razon_social,
    razon_social: e.razon_social,
    ruc: e.ruc ?? '',
    aseguradora_id: e.aseguradora_id,
    curso_base_id: e.aseguradora.curso_base?.id ?? null,
    curso_base: e.aseguradora.curso_base?.titulo ?? null,
    enlace,
  };
}

/**
 * Panel «Activación» del admin de la empresa (HU-A14 #78; 07 §14; DF §5.14): resumen con el % y el
 * sello (RN-ACT-13, RN-ACT-14), planilla con «Desbloquear» y «Reenviar enlace» (RN-ACT-04,
 * RN-ACT-15), solicitudes de acceso (RN-ACT-09, RN-ACT-10) y Kit de arranque (RN-ACT-16).
 *
 * El supervisor ve solo su sede (RN-SEG-08) y aprueba solo si el admin lo habilitó (decisión #58).
 * Los correos de la activación salen solo por correo, nunca por WhatsApp (RN-ACT-06, CP-ACT-16).
 */
@Injectable()
export class ActivacionEmpresaService {
  private readonly logger = new Logger('ActivacionEmpresa');

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  // ── Resumen y planilla ─────────────────────────────────────────────────────

  /** Alcance, empresa, póliza y planilla del alcance, leídos con la RLS de quien pide. */
  private async cargar(alcance: AlcanceSolicitud, empresaId: string | undefined, ahora: Date) {
    return this.bd.conAlcance(alcance, async (tx) => {
      const panel = await resolverAlcancePanel(tx, alcance, empresaId);
      const empresa = await datosEmpresa(tx, panel.empresaId);
      const poliza = await polizaVigenteDe(tx, panel.empresaId, ahora);
      const planilla =
        poliza === null
          ? []
          : await cargarPlanilla(tx, {
              empresaId: panel.empresaId,
              polizaId: poliza.id,
              sedes: panel.sedes,
              cursoBaseId: empresa.curso_base_id,
              ahora,
            });
      const pendientes = await tx.solicitudAcceso.findMany({
        where: {
          empresa_id: panel.empresaId,
          estado: 'pendiente',
          ...(panel.sedes === null ? {} : { sede_id: { in: panel.sedes } }),
        },
        select: { creado_en: true },
      });
      return {
        panel,
        empresa,
        poliza,
        planilla,
        solicitudes: pendientes.filter((s) => !solicitudVencida(s.creado_en, ahora)).length,
      };
    });
  }

  /** GET /activacion/resumen (RN-ACT-13, RN-ACT-14, RN-ACT-15). Recalcula el sello al instante. */
  async resumen(
    alcance: AlcanceSolicitud,
    empresaId: string | undefined,
  ): Promise<ResumenActivacionRespuesta> {
    const ahora = new Date();
    const { panel, empresa, poliza, planilla, solicitudes } = await this.cargar(
      alcance,
      empresaId,
      ahora,
    );
    const pct = porcentajeDePlanilla(planilla, ahora);
    const sello = await this.selloAlInstante(panel.empresaId, ahora);
    const enlace =
      empresa.enlace === null ? null : enlaceConCanal(empresa.enlace.url, 'enlace_empresa');
    const pendientes = pct.total - pct.activados;
    const otorgado = sello?.estado === 'otorgado';
    // El sello es de toda la empresa: lo que falta sale del cálculo de la empresa, no de la sede.
    const faltan =
      sello === null
        ? faltanParaSello(pct.activados, pct.total)
        : faltanParaSello(sello.activados, sello.total);
    return {
      empresa_id: empresa.id,
      empresa: empresa.nombre,
      poliza: poliza?.numero ?? null,
      enlace,
      activados: pct.activados,
      total: pct.total,
      porcentaje: pct.porcentaje,
      pendientes,
      sello: {
        estado: sello?.estado ?? 'en_progreso',
        otorgado_en: sello?.otorgado_en?.toISOString() ?? null,
        dias_bajo_umbral: sello?.dias_bajo_umbral ?? 0,
        faltan: otorgado ? 0 : faltan,
        texto: textoSello(otorgado, faltan),
      },
      embudo: {
        planilla: pct.total,
        activados: pct.activados,
        curso_base_aprobado: planilla.filter((t) => t.curso_base_aprobado).length,
        certificados: planilla.filter((t) => t.certificado).length,
      },
      curso_base: empresa.curso_base,
      curso_base_id: empresa.curso_base_id,
      canales: canales(planilla),
      solicitudes_pendientes: solicitudes,
      recordatorio: mensajeRecordatorio(pendientes, enlace ?? ''),
      solo_sedes: panel.sedes !== null,
    };
  }

  /**
   * RN-ACT-14 al instante (CP-ACT-14): al cruzar el 80 % el panel muestra el sello en el momento.
   * Con el contexto del sistema, después de autorizar: el sello es de toda la empresa.
   */
  async selloAlInstante(empresaId: string, ahora = new Date()): Promise<SelloCalculado | null> {
    return this.bd.conSistema((tx) => recalcularSello(tx, empresaId, ahora, { nuevoDia: false }));
  }

  /** GET /activacion/trabajadores: planilla con estado, buscador y filtros (RN-SEG-08). */
  async trabajadores(
    alcance: AlcanceSolicitud,
    f: FiltroTrabajadoresActivacionDto,
  ): Promise<ListaTrabajadoresActivacionRespuesta> {
    const ahora = new Date();
    const { planilla } = await this.cargar(alcance, f.empresa_id, ahora);
    const q = (f.q ?? '').trim().toLowerCase();
    const sede = f.sede?.toLowerCase();
    // RN-SEG-08: una sede fuera del alcance del supervisor no trae a nadie (CP-ACT-29).
    const enAlcance = planilla.filter((t) => sede === undefined || t.sede_id === sede);
    const filtrados = enAlcance.filter(
      (t) =>
        coincideFiltroEstado(t.estado, f.estado) &&
        (f.canal === undefined || canalDe(t) === f.canal) &&
        (q === '' ||
          t.nro_documento.includes(q) ||
          `${t.nombres} ${t.apellido_paterno} ${t.apellido_materno ?? ''}`
            .toLowerCase()
            .normalize('NFD')
            .replace(/\p{M}/gu, '')
            .includes(q.normalize('NFD').replace(/\p{M}/gu, ''))),
    );
    filtrados.sort((a, b) => nombreCompleto(a).localeCompare(nombreCompleto(b), 'es'));
    const page = f.page ?? 1;
    const porPagina = f.por_pagina ?? 50;
    const conteos = Object.fromEntries(ESTADOS_TRABAJADOR_ACTIVACION.map((e) => [e, 0])) as Record<
      EstadoTrabajadorActivacion,
      number
    >;
    for (const t of enAlcance) conteos[t.estado] += 1;
    return {
      datos: filtrados.slice((page - 1) * porPagina, page * porPagina).map((t) => ({
        usuario_id: t.usuario_id,
        nombre: nombreCompleto(t),
        tipo_documento: t.tipo_documento,
        nro_documento: t.nro_documento,
        cargo: t.cargo,
        sede: t.sede,
        estado: t.estado,
        estado_etiqueta: ETIQUETAS_ESTADO_TRABAJADOR[t.estado],
        canal: canalDe(t),
        tiene_correo: t.tiene_correo,
      })),
      total: filtrados.length,
      page,
      por_pagina: porPagina,
      conteos,
    };
  }

  // ── Desbloquear y reenviar el enlace ───────────────────────────────────────

  /**
   * POST /activacion/trabajadores/{usuario_id}/desbloquear (RN-ACT-04; AE y SA): quita el bloqueo de
   * 30 minutos (08: bloqueada → identidad) con 3 intentos nuevos. Queda auditado (CP-ACT-30). Si no
   * está bloqueada responde 409 TRANSICION_INVALIDA.
   */
  async desbloquear(
    alcance: AlcanceSolicitud,
    usuarioId: string,
    ip: string | null,
  ): Promise<void> {
    const ahora = new Date();
    await this.bd.conAlcance(alcance, async (tx) => {
      const u = await tx.usuario.findFirst({
        where: { id: usuarioId, eliminado_en: null },
        select: {
          id: true,
          empresa_id: true,
          sede_id: true,
          empresa: { select: { aseguradora_id: true } },
        },
      });
      exigirEnAlcance(
        alcance,
        u === null ? null : { ...u, aseguradora_id: u.empresa?.aseguradora_id ?? null },
      );
      await tx.$queryRaw`SELECT id FROM activacion WHERE usuario_id = ${usuarioId}::uuid FOR UPDATE`;
      const a = await tx.activacion.findUnique({ where: { usuario_id: usuarioId } });
      if (a === null) throw noEncontrado();
      const bloqueada = a.paso === 'bloqueada' || activacionBloqueada(a, ahora);
      // 08: bloqueada → identidad («Desbloquear»); otra situación no es una transición listada.
      if (!bloqueada || (a.paso !== 'bloqueada' && a.paso === 'completada')) {
        throw transicionInvalida(MENSAJES_PANEL.noBloqueada);
      }
      const despues = await tx.activacion.update({
        where: { id: a.id },
        data: {
          ...(a.paso === 'bloqueada' ? { paso: 'identidad' as const } : {}),
          intentos_identidad: 0,
          bloqueado_hasta: null,
        },
        select: { paso: true, intentos_identidad: true, bloqueado_hasta: true },
      });
      await registrarAuditoria(tx, {
        accion: 'activacion.desbloquear',
        entidad: 'activacion',
        entidad_id: a.id,
        usuario_id: alcance.usuario_id,
        empresa_id: u?.empresa_id ?? null,
        antes: {
          paso: a.paso,
          intentos_identidad: a.intentos_identidad,
          bloqueado_hasta: a.bloqueado_hasta,
        },
        despues,
        ip,
      });
    });
  }

  /**
   * POST /activacion/trabajadores/{usuario_id}/reenviar-enlace (RN-ACT-15; SU y AE): devuelve el enlace
   * de la empresa para copiarlo y, si el trabajador tiene correo, se lo envía. Al aprobado por
   * solicitud le envía un enlace personal nuevo de 7 días y anula el anterior (decisión #111). Solo
   * por correo (RN-ACT-06). Como mucho 3 envíos por hora y trabajador (429 LIMITE).
   */
  async reenviarEnlace(
    alcance: AlcanceSolicitud,
    usuarioId: string,
    ip: string | null,
  ): Promise<ReenvioEnlaceRespuesta> {
    const ahora = new Date();
    const hora = new Date(ahora.getTime() - LIMITES_ACTIVACION.ventanaHoraMs);
    const token = tokenAleatorio();
    const expira = new Date(ahora.getTime() + LIMITES_ACTIVACION.vigenciaEnlaceMs);
    const r = await this.bd.conAlcance(alcance, async (tx) => {
      const u = await tx.usuario.findFirst({
        where: { id: usuarioId, eliminado_en: null },
        select: {
          id: true,
          empresa_id: true,
          sede_id: true,
          estado: true,
          email: true,
          correo_invalido_en: true,
          nombres: true,
        },
      });
      const usuario = exigirEnAlcance(alcance, u);
      if (usuario.empresa_id === null) throw noEncontrado();
      const empresa = await datosEmpresa(tx, usuario.empresa_id);
      if (empresa.enlace === null) throw noEncontrado();
      if (usuario.estado !== 'pre_matriculado' && usuario.estado !== 'invitado') {
        throw conflicto(MENSAJES_PANEL.yaActivado);
      }
      const enlace = enlaceConCanal(empresa.enlace.url, 'enlace_empresa');
      const conCorreo = usuario.email !== null && usuario.correo_invalido_en === null;
      await tx.$queryRaw`SELECT id FROM usuario WHERE id = ${usuario.id}::uuid FOR UPDATE`;
      const a = await tx.activacion.findUnique({
        where: { usuario_id: usuario.id },
        select: { canal_origen: true, paso: true },
      });
      const aprobado = a?.canal_origen === 'solicitud' && a.paso === 'pin';
      let tokenId: string | null = null;
      let anulados: string[] = [];
      if (conCorreo) {
        const recientes = aprobado
          ? await tx.tokenAcceso.count({
              where: {
                usuario_id: usuario.id,
                tipo: 'solicitud_aprobada',
                creado_en: { gt: hora },
                emitido_por: { not: null },
              },
            })
          : await tx.envioMensaje.count({
              where: {
                usuario_id: usuario.id,
                plantilla: { clave: 'activacion_enlace' },
                creado_en: { gt: hora },
              },
            });
        if (recientes >= LIMITES_ACTIVACION.enlacesPorHora) throw limiteEnlaces();
      }
      if (conCorreo && aprobado) {
        const pendientes = await tx.tokenAcceso.findMany({
          where: {
            usuario_id: usuario.id,
            tipo: 'solicitud_aprobada',
            usado_en: null,
            anulado_en: null,
          },
          select: { id: true },
        });
        anulados = pendientes.map((p) => p.id);
        await tx.tokenAcceso.updateMany({
          where: { id: { in: anulados } },
          data: { anulado_en: ahora },
        });
        tokenId = (
          await tx.tokenAcceso.create({
            data: {
              usuario_id: usuario.id,
              empresa_id: usuario.empresa_id,
              tipo: 'solicitud_aprobada',
              token_hash: sha256(token),
              creado_en: ahora,
              expira_en: expira,
              emitido_por: alcance.usuario_id,
            },
            select: { id: true },
          })
        ).id;
      }
      await registrarAuditoria(tx, {
        accion: 'activacion.reenviar_enlace',
        entidad: 'usuario',
        entidad_id: usuario.id,
        usuario_id: alcance.usuario_id,
        empresa_id: usuario.empresa_id,
        despues: { enviado_por_correo: conCorreo, enlace_personal: tokenId !== null },
        ip,
      });
      return {
        usuarioId: usuario.id,
        empresaId: usuario.empresa_id,
        empresa: empresa.nombre,
        nombre: usuario.nombres.split(/\s+/)[0] ?? '',
        email: conCorreo ? usuario.email : null,
        enlace,
        tokenId,
        anulados,
      };
    });
    if (r.email !== null) {
      const empresaId = r.empresaId;
      await this.enviarSeguro(
        () =>
          r.tokenId !== null
            ? this.notificaciones.enviar({
                plantilla: 'solicitud_reenvio_enlace',
                usuario_id: r.usuarioId,
                empresa_id: empresaId,
                origen: 'solicitud',
                audiencia: 'trabajador',
                variables: {
                  nombre: r.nombre,
                  vence_en: fechaLima(expira),
                  enlace: enlaceAprobado(this.config.WEB_ORIGEN, token),
                },
              })
            : this.notificaciones.enviar({
                plantilla: 'activacion_enlace',
                usuario_id: r.usuarioId,
                empresa_id: empresaId,
                origen: 'solicitud',
                audiencia: 'trabajador',
                variables: { nombre: r.nombre, empresa: r.empresa, enlace: r.enlace },
              }),
        'el enlace de activación',
      );
    }
    return { enlace: r.enlace, enviado_a: r.email === null ? null : correoEnmascarado(r.email) };
  }

  // ── Solicitudes de acceso (RN-ACT-09, RN-ACT-10) ───────────────────────────

  /** GET /activacion/solicitudes: por estado; el supervisor, las de su sede (decisión #58). */
  async solicitudes(
    alcance: AlcanceSolicitud,
    f: FiltroSolicitudesDto,
    puedeResolver: boolean,
  ): Promise<ListaSolicitudesRespuesta> {
    const ahora = new Date();
    const filas = await this.bd.conAlcance(alcance, async (tx) => {
      const panel = await resolverAlcancePanel(tx, alcance, f.empresa_id);
      return tx.solicitudAcceso.findMany({
        where: {
          empresa_id: panel.empresaId,
          ...(panel.sedes === null ? {} : { sede_id: { in: panel.sedes } }),
        },
        select: {
          id: true,
          nombres: true,
          apellido_paterno: true,
          apellido_materno: true,
          tipo_documento: true,
          nro_documento: true,
          cargo: true,
          sede_id: true,
          sede: { select: { nombre: true } },
          correo: true,
          estado: true,
          inclusion_sctr: true,
          creado_en: true,
          resuelto_en: true,
          motivo_rechazo: true,
          usuario_id: true,
          usuario: { select: { estado: true } },
        },
        orderBy: { creado_en: 'desc' },
        take: 500,
      });
    });
    const datos: SolicitudActivacionRespuesta[] = filas.map((s) => {
      // RN-ACT-09: la pendiente de más de 7 días ya venció, aunque el job de las 02:00 no haya pasado.
      const estado =
        s.estado === 'pendiente' && solicitudVencida(s.creado_en, ahora) ? 'vencida' : s.estado;
      return {
        id: s.id,
        nombre: [s.nombres, s.apellido_paterno, s.apellido_materno].filter(Boolean).join(' '),
        tipo_documento: s.tipo_documento,
        nro_documento: s.nro_documento,
        cargo: s.cargo,
        sede_id: s.sede_id,
        sede: s.sede.nombre,
        correo: s.correo,
        estado,
        inclusion_sctr: s.inclusion_sctr,
        creado_en: s.creado_en.toISOString(),
        vence_en: venceSolicitud(s.creado_en).toISOString(),
        resuelto_en: s.resuelto_en?.toISOString() ?? null,
        motivo_rechazo: s.motivo_rechazo,
        usuario_id: s.usuario_id,
        puede_reenviar: estado === 'aprobada' && s.usuario?.estado === 'pre_matriculado',
      };
    });
    const orden = (e: string) => (e === 'pendiente' ? 0 : 1);
    datos.sort((a, b) => orden(a.estado) - orden(b.estado));
    return {
      datos: f.estado === undefined ? datos : datos.filter((s) => s.estado === f.estado),
      pendientes: datos.filter((s) => s.estado === 'pendiente').length,
      puede_resolver: puedeResolver,
    };
  }

  /** La solicitud del alcance, bloqueada para resolverla; 404 si no existe o está fuera (CP-ACT-22). */
  private async solicitudParaResolver(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ) {
    await tx.$queryRaw`SELECT id FROM solicitud_acceso WHERE id = ${id}::uuid FOR UPDATE`;
    const s = await tx.solicitudAcceso.findUnique({
      where: { id },
      include: { empresa: { select: { aseguradora_id: true } } },
    });
    return exigirEnAlcance(
      alcance,
      s === null ? null : { ...s, aseguradora_id: s.empresa.aseguradora_id },
    );
  }

  /**
   * RN-ACT-09 y 08: solo una pendiente se resuelve. Si ya venció (7 días) se marca vencida y responde
   * 409 TRANSICION_INVALIDA (CP-ACT-31).
   */
  private async exigirPendiente(
    tx: TransaccionPrisma,
    s: { id: string; estado: 'pendiente' | 'aprobada' | 'rechazada' | 'vencida'; creado_en: Date },
    ahora: Date,
  ): Promise<'vencida' | null> {
    if (!transicionSolicitudValida(s.estado, 'aprobada')) {
      throw transicionInvalida(
        s.estado === 'vencida' ? MENSAJES_PANEL.solicitudVencida : MENSAJES_PANEL.solicitudResuelta,
      );
    }
    if (solicitudVencida(s.creado_en, ahora)) {
      await tx.solicitudAcceso.update({ where: { id: s.id }, data: { estado: 'vencida' } });
      return 'vencida';
    }
    return null;
  }

  /**
   * POST /activacion/solicitudes/{id}/aprobar (RN-ACT-10, decisiones #36, #58 y #111): crea al
   * usuario pre_matriculado (origen solicitud) con el correo verificado y rol trabajador, lo matricula
   * en el curso base, crea su activación en el paso PIN, marca la inclusión SCTR pendiente y le envía
   * por correo su enlace personal de 7 días (CP-ACT-11). Si el correo ya está en 2 cuentas responde
   * 409 CORREO_LIMITE y la solicitud sigue pendiente (P-124 #224).
   */
  async aprobar(
    alcance: AlcanceSolicitud,
    id: string,
    ip: string | null,
  ): Promise<SolicitudResueltaRespuesta> {
    const ahora = new Date();
    const token = tokenAleatorio();
    const expira = new Date(ahora.getTime() + LIMITES_ACTIVACION.vigenciaEnlaceMs);
    let r;
    try {
      r = await this.bd.conAlcance(alcance, async (tx) => {
        const s = await this.solicitudParaResolver(tx, alcance, id);
        if ((await this.exigirPendiente(tx, s, ahora)) === 'vencida')
          return { vencida: true as const };
        const existente = await tx.usuario.findFirst({
          where: {
            empresa_id: s.empresa_id,
            tipo_documento: s.tipo_documento,
            nro_documento: s.nro_documento,
          },
          select: { id: true },
        });
        if (existente !== null) throw conflicto(MENSAJES_PANEL.documentoConCuenta);
        if (await correoEnLimiteEnTransaccion(tx, contextoRls(alcance), s.correo)) {
          throw conflicto(MENSAJES_PANEL.correoLimiteAprobar, 'CORREO_LIMITE');
        }
        const rol = await tx.rol.findUniqueOrThrow({
          where: { clave: 'trabajador' },
          select: { id: true },
        });
        const u = await tx.usuario.create({
          data: {
            empresa_id: s.empresa_id,
            sede_id: s.sede_id,
            tipo_documento: s.tipo_documento,
            nro_documento: s.nro_documento,
            nombres: s.nombres,
            apellido_paterno: s.apellido_paterno,
            apellido_materno: s.apellido_materno,
            email: s.correo,
            correo_verificado_en: ahora,
            debe_cambiar_password: false,
            estado: 'pre_matriculado',
            origen: 'solicitud',
          },
          select: { id: true },
        });
        await tx.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
        // Decisiones #16 y #36: matrícula en el curso base de la aseguradora.
        const curso = await cursoBaseDe(tx, s.empresa.aseguradora_id);
        let matriculado = false;
        if (curso !== null) {
          const regla = validarMatriculaPorEmpresa(
            curso,
            { estado: 'pre_matriculado', es_trabajador: true },
            [],
          );
          if (regla.ok) {
            const creadas = await MatriculaService.crearVariasEnTransaccion(tx, {
              curso,
              trabajadores: [{ usuario_id: u.id, empresa_id: s.empresa_id }],
              origen: 'admin',
            });
            matriculado = creadas.length > 0;
          }
        }
        await tx.activacion.create({
          data: {
            usuario_id: u.id,
            enlace_id: s.enlace_id,
            canal_origen: 'solicitud',
            paso: 'pin',
            correo: s.correo,
          },
        });
        await tx.tokenAcceso.create({
          data: {
            usuario_id: u.id,
            empresa_id: s.empresa_id,
            tipo: 'solicitud_aprobada',
            token_hash: sha256(token),
            creado_en: ahora,
            expira_en: expira,
            emitido_por: alcance.usuario_id,
          },
        });
        const despues = await tx.solicitudAcceso.update({
          where: { id: s.id },
          data: {
            estado: 'aprobada',
            resuelto_por: alcance.usuario_id,
            resuelto_en: ahora,
            usuario_id: u.id,
            inclusion_sctr: 'pendiente',
          },
          select: { id: true, estado: true, usuario_id: true, inclusion_sctr: true },
        });
        await registrarAuditoria(tx, {
          accion: 'activacion.solicitud_aprobar',
          entidad: 'solicitud_acceso',
          entidad_id: s.id,
          usuario_id: alcance.usuario_id,
          empresa_id: s.empresa_id,
          antes: { estado: s.estado, inclusion_sctr: s.inclusion_sctr },
          despues: { ...despues, matricula_curso_base: matriculado },
          ip,
        });
        return {
          vencida: false as const,
          respuesta: despues,
          usuarioId: u.id,
          empresaId: s.empresa_id,
          nombre: s.nombres.split(/\s+/)[0] ?? '',
        };
      });
    } catch (e) {
      if (esViolacionUnica(e)) throw conflicto(MENSAJES_PANEL.documentoConCuenta);
      throw e;
    }
    if (r.vencida) throw transicionInvalida(MENSAJES_PANEL.solicitudVencida);
    // El correo de aprobación es el enlace de activación de la persona: sale también de noche, como
    // la invitación (RN-NOT-02, P-126 #227). Solo por correo (RN-ACT-06, CP-ACT-16).
    await this.enviarSeguro(
      () =>
        this.notificaciones.enviar({
          plantilla: 'solicitud_aprobada',
          usuario_id: r.usuarioId,
          empresa_id: r.empresaId,
          origen: 'solicitud',
          audiencia: 'trabajador',
          variables: {
            nombre: r.nombre,
            vence_en: fechaLima(expira),
            enlace: enlaceAprobado(this.config.WEB_ORIGEN, token),
          },
        }),
      'el correo de aprobación',
    );
    await this.recalcularSinFallar(r.empresaId);
    return {
      id: r.respuesta.id,
      estado: r.respuesta.estado,
      usuario_id: r.respuesta.usuario_id,
      inclusion_sctr: r.respuesta.inclusion_sctr,
    };
  }

  /** POST /activacion/solicitudes/{id}/rechazar (RN-ACT-10): avisa a la persona; motivo opcional. */
  async rechazar(
    alcance: AlcanceSolicitud,
    id: string,
    motivo: string | undefined,
    ip: string | null,
  ): Promise<SolicitudResueltaRespuesta> {
    const ahora = new Date();
    const limpio = motivo?.trim().replace(/\s+/g, ' ') || null;
    const r = await this.bd.conAlcance(alcance, async (tx) => {
      const s = await this.solicitudParaResolver(tx, alcance, id);
      if ((await this.exigirPendiente(tx, s, ahora)) === 'vencida')
        return { vencida: true as const };
      const despues = await tx.solicitudAcceso.update({
        where: { id: s.id },
        data: {
          estado: 'rechazada',
          resuelto_por: alcance.usuario_id,
          resuelto_en: ahora,
          motivo_rechazo: limpio,
        },
        select: { id: true, estado: true, usuario_id: true, inclusion_sctr: true },
      });
      await registrarAuditoria(tx, {
        accion: 'activacion.solicitud_rechazar',
        entidad: 'solicitud_acceso',
        entidad_id: s.id,
        usuario_id: alcance.usuario_id,
        empresa_id: s.empresa_id,
        antes: { estado: s.estado },
        despues: { estado: despues.estado, motivo_rechazo: limpio },
        ip,
      });
      return {
        vencida: false as const,
        respuesta: despues,
        correo: s.correo,
        empresaId: s.empresa_id,
        nombre: s.nombres.split(/\s+/)[0] ?? '',
      };
    });
    if (r.vencida) throw transicionInvalida(MENSAJES_PANEL.solicitudVencida);
    await this.enviarSeguro(
      () =>
        this.notificaciones.enviar({
          plantilla: 'solicitud_rechazada',
          destino: r.correo,
          empresa_id: r.empresaId,
          origen: 'aviso',
          audiencia: 'trabajador',
          variables: { nombre: r.nombre, motivo: limpio ?? 'tu empresa no indicó un motivo' },
        }),
      'el aviso de rechazo',
    );
    return r.respuesta;
  }

  // ── Kit de arranque (RN-ACT-16) ────────────────────────────────────────────

  /** Datos del kit: empresa, enlace con canal, QR y mensaje. 404 si aún no tiene enlace. */
  async datosKit(alcance: AlcanceSolicitud, empresaId: string | undefined) {
    const ahora = new Date();
    const d = await this.bd.conAlcance(alcance, async (tx) => {
      const panel: AlcancePanel = await resolverAlcancePanel(tx, alcance, empresaId);
      await exigirSeguros(tx, { empresas: [panel.empresaId] });
      const empresa = await datosEmpresa(tx, panel.empresaId);
      const poliza = await polizaVigenteDe(tx, panel.empresaId, ahora);
      const trabajadores =
        poliza === null
          ? 0
          : await tx.planillaTrabajador.count({ where: { poliza_id: poliza.id, baja_en: null } });
      const marca = await marcaDeEmpresa(tx, panel.empresaId);
      return { empresa, poliza, trabajadores, marca };
    });
    if (d.empresa.enlace === null) {
      throw new ErrorApi(
        'NO_ENCONTRADO',
        'Tu empresa aún no tiene su enlace de activación: llega con la póliza SCTR.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { ...d, enlace: d.empresa.enlace };
  }

  /** GET /activacion/kit (RN-ACT-16): mensaje para compartir, enlace y QR en SVG. */
  async kit(alcance: AlcanceSolicitud, empresaId: string | undefined): Promise<KitRespuesta> {
    const d = await this.datosKit(alcance, empresaId);
    const enlace = enlaceConCanal(d.enlace.url, 'enlace_empresa');
    return {
      empresa: d.empresa.nombre,
      poliza: d.poliza?.numero ?? null,
      enlace,
      mensaje: mensajeKit({
        empresa: d.empresa.nombre,
        enlace,
        curso: d.empresa.curso_base,
        marca: d.marca,
      }),
      qr_svg: await QRCode.toString(enlaceConCanal(d.enlace.url, 'qr_constancia'), {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'M',
      }),
      trabajadores: d.trabajadores,
    };
  }

  // ── Apoyo ──────────────────────────────────────────────────────────────────

  /** RN-ACT-13: el % se recalcula al guardar una charla o aprobar una solicitud. */
  async recalcularSinFallar(empresaId: string): Promise<SelloCalculado | null> {
    try {
      return await this.selloAlInstante(empresaId);
    } catch (e) {
      this.logger.error('No se pudo recalcular el sello.', e instanceof Error ? e.stack : e);
      return null;
    }
  }

  /** Lo guardado ya quedó: un correo que no se pudo encolar no lo deshace, se registra. */
  private async enviarSeguro(enviar: () => Promise<unknown>, que: string): Promise<void> {
    try {
      await enviar();
    } catch (e) {
      this.logger.error(`No se pudo enviar ${que}.`, e instanceof Error ? e.stack : e);
    }
  }
}

/** Canal de origen del trabajador para el panel. */
function canalDe(t: TrabajadorPanel): string | null {
  if (t.estado === 'charla') return 'charla';
  if (t.usuario_estado !== 'activo' && t.usuario_estado !== 'bloqueado') return null;
  if (t.activacion === null || t.activacion.paso !== 'completada') return 'cuenta_previa';
  return t.activacion.canal_origen;
}

/** «¿Por dónde se activaron?»: activados por canal y registrados en charla. */
function canales(planilla: readonly TrabajadorPanel[]): CanalRespuesta[] {
  const cuenta = new Map<string, number>();
  for (const t of planilla) {
    const c = canalDe(t);
    if (c !== null) cuenta.set(c, (cuenta.get(c) ?? 0) + 1);
  }
  return ['qr_constancia', 'enlace_empresa', 'afiche', 'directo', 'charla', 'cuenta_previa']
    .map((canal) => ({
      canal,
      etiqueta: ETIQUETAS_CANAL[canal] ?? canal,
      cantidad: cuenta.get(canal) ?? 0,
    }))
    .filter(
      (c) =>
        c.cantidad > 0 || ['qr_constancia', 'enlace_empresa', 'afiche', 'charla'].includes(c.canal),
    );
}
