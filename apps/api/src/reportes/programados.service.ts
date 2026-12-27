import { Inject, Injectable, Logger } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  celularWhatsapp,
  enlaceDelCorreo,
  type EstadoTrabajo,
  fechaDeLima,
  MENSAJES_REPORTE,
  proximaEjecucion,
  textoPeriodo,
  transicionExportacion,
  validarDestinatarios,
} from '@novit/reglas';
import { marcaDeEmpresa } from '../marcas/marca-documento.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { exigirEmpresaEnAlcance } from '../certificacion/calificaciones/calificaciones.service.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { conflicto, errorValidacion } from '../comun/errores-negocio.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import { type AdjuntoEnvio, Notificaciones } from '../notificaciones/notificaciones.service.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  archivoReporte,
  empresaDeLaExportacion,
  ENTREGAS_REPORTES,
  TEMA_REPORTES,
} from './exportaciones-reporte.service.js';
import type {
  CrearProgramadoDto,
  ListaProgramadosRespuesta,
  ProgramadoRespuesta,
} from './reporte-avance.dto.js';
import { ReporteAvanceService } from './reporte-avance.service.js';

/** Plantillas de la semilla (03 §4.10) del envío programado. */
export const PLANTILLA_REPORTE_PROGRAMADO = 'reporte_programado';

/** Ruta de la web con el reporte, para el enlace del mensaje. */
export const RUTA_REPORTES = '/admin/reportes';

const SELECCION = {
  id: true,
  empresa_id: true,
  tipo: true,
  frecuencia: true,
  formato: true,
  canal: true,
  destinatarios: true,
  proxima_ejecucion: true,
  creado_en: true,
} as const;

interface ProgramadoLeido {
  id: string;
  empresa_id: string;
  tipo: 'avance' | 'encuesta' | 'calificaciones';
  frecuencia: 'semanal' | 'mensual';
  formato: 'pdf' | 'excel' | 'pdf_excel';
  canal: 'correo' | 'whatsapp';
  destinatarios: string[];
  proxima_ejecucion: Date;
  creado_en: Date;
}

export interface ResumenBarrido {
  ejecuciones: string[];
  omitidas: number;
  /**
   * Programaciones que no se pudieron encolar (M2 de #95): se deshizo su ejecución y su próxima
   * fecha, así que el barrido siguiente las retoma.
   */
  sin_encolar: number;
}

/** Archivo de una corrida, con su formato para la clave de idempotencia de WhatsApp. */
interface ArchivoCorrida extends AdjuntoEnvio {
  formato: 'pdf' | 'xlsx';
}

/**
 * Envíos programados del reporte de avance (RN-REP-02; P-102 #200): GET · POST · DELETE
 * /reportes/programados y su ejecución.
 *
 * - Solo el tipo avance, un canal por programación: de 1 a 10 correos, o de 1 a 10 celulares de
 *   usuarios activos de la empresa que aceptaron WhatsApp, con la integración conectada (409 si no).
 * - La primera ejecución es el próximo lunes o el próximo día 1 a las 08:00 de Lima. No hay PATCH.
 * - El barrido diario de las 08:00 (reportes-programados.tarea.ts) crea una ejecucion_reporte por
 *   cada programación vencida y adelanta su próxima ejecución; cada ejecución genera el PDF o el
 *   Excel con el periodo del envío y lo manda por el servicio de notificaciones (T-24).
 * - Una empresa suspendida no ejecuta: la corrida queda «fallida» con «Empresa suspendida»
 *   (RN-ORG-03, decisión #146).
 * - T-28 (#243, hallazgos de #95): por WhatsApp el archivo sale como documento de la plantilla (A1);
 *   cada destinatario recibe la corrida una sola vez aunque la ejecución se reintente (M1); el
 *   barrido encola tras confirmar, compensa si la cola falla y sigue con las demás (M2, #149).
 */
@Injectable()
export class ProgramadosService {
  private readonly logger = new Logger(ProgramadosService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly reporte: ReporteAvanceService,
    private readonly notificaciones: Notificaciones,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
  ) {}

  /** GET /reportes/programados: las de su empresa (AE) o todas o una empresa (SA). */
  listar(alcance: AlcanceSolicitud, empresaPedida?: string): Promise<ListaProgramadosRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      let empresaId: string | undefined;
      if (alcance.alcance === 'empresa' || alcance.alcance === 'sede') {
        empresaId = empresaDeLaExportacion(alcance, empresaPedida);
      } else if (empresaPedida !== undefined) {
        empresaId = (await exigirEmpresaEnAlcance(tx, alcance, empresaPedida.toLowerCase())).id;
      }
      const programados = await tx.reporteProgramado.findMany({
        where: empresaId === undefined ? {} : { empresa_id: empresaId },
        orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
        select: SELECCION,
      });
      const ultimas = await tx.ejecucionReporte.findMany({
        where: { reporte_id: { in: programados.map((p) => p.id) } },
        orderBy: { creado_en: 'desc' },
        select: { reporte_id: true, estado: true, creado_en: true },
      });
      const ultimaPor = new Map<string, (typeof ultimas)[number]>();
      for (const u of ultimas) if (!ultimaPor.has(u.reporte_id)) ultimaPor.set(u.reporte_id, u);
      return {
        datos: programados.map((p) => respuesta(p, ultimaPor.get(p.id) ?? null)),
      };
    });
  }

  /** POST /reportes/programados (RN-REP-02, RN-NOT-04, RN-NOT-05). */
  async crear(
    alcance: AlcanceSolicitud,
    dto: CrearProgramadoDto,
    ip: string | null,
    ahora: Date = new Date(),
  ): Promise<ProgramadoRespuesta> {
    const empresaId = empresaDeLaExportacion(alcance, dto.empresa_id);
    if (dto.tipo !== 'avance') {
      throw errorValidacion([
        { campo: 'tipo', codigo: 'RN-REP-02', mensaje: MENSAJES_REPORTE.soloAvance },
      ]);
    }
    const validos = validarDestinatarios(dto.canal, dto.destinatarios);
    if (!validos.ok) {
      throw errorValidacion(
        validos.errores.map((e) => ({
          campo: e.indice === null ? 'destinatarios' : `destinatarios[${e.indice}]`,
          codigo: 'RN-REP-02',
          mensaje: e.mensaje,
        })),
      );
    }
    if (dto.canal === 'whatsapp' && !(await this.whatsappConectado())) {
      throw conflicto(MENSAJES_REPORTE.whatsappInactivo);
    }
    const creado = await this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      if (dto.canal === 'whatsapp') await exigirAceptaronWhatsapp(tx, empresaId, dto.destinatarios);
      const programado = await tx.reporteProgramado.create({
        data: {
          empresa_id: empresaId,
          tipo: 'avance',
          frecuencia: dto.frecuencia,
          formato: dto.formato,
          canal: dto.canal,
          destinatarios: validos.valores,
          proxima_ejecucion: proximaEjecucion(dto.frecuencia, ahora),
        },
        select: SELECCION,
      });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'reporte.programar',
        entidad: 'reporte_programado',
        entidad_id: programado.id,
        despues: {
          tipo: programado.tipo,
          frecuencia: programado.frecuencia,
          formato: programado.formato,
          canal: programado.canal,
          destinatarios: programado.destinatarios.length,
        },
        ip,
      });
      return programado;
    });
    return respuesta(creado, null);
  }

  /** DELETE /reportes/programados/{id}: sin PATCH, se elimina y se crea otra (P-102). */
  async eliminar(alcance: AlcanceSolicitud, id: string, ip: string | null): Promise<void> {
    await this.bd.conAlcance(alcance, async (tx) => {
      const p = await tx.reporteProgramado.findFirst({ where: { id }, select: SELECCION });
      if (p === null) throw noEncontrado();
      await exigirEmpresaEnAlcance(tx, alcance, p.empresa_id);
      // La programación no tiene borrado lógico (03 §4.11): su historia queda en la auditoría.
      await tx.ejecucionReporte.deleteMany({ where: { reporte_id: id } });
      await tx.reporteProgramado.delete({ where: { id } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: p.empresa_id,
        accion: 'reporte.programar',
        entidad: 'reporte_programado',
        entidad_id: id,
        antes: {
          tipo: p.tipo,
          frecuencia: p.frecuencia,
          formato: p.formato,
          canal: p.canal,
          destinatarios: p.destinatarios.length,
        },
        ip,
      });
    });
  }

  /**
   * Barrido de las programaciones vencidas (lo dispara la tarea diaria de las 08:00 de Lima). Por
   * cada una crea su ejecucion_reporte y adelanta proxima_ejecucion en la misma transacción, con la
   * próxima vencida como condición: dos barridos a la vez no ejecutan dos veces. Encola cada
   * ejecución ya confirmada (#149); si la cola falla, borra la ejecución y devuelve la próxima fecha a
   * la que tenía, para que el barrido siguiente la retome, y sigue con las demás (M2 de #95).
   * `empresas` limita el barrido (pruebas y `tarea:reportes`).
   */
  async barrer(ahora: Date = new Date(), empresas?: readonly string[]): Promise<ResumenBarrido> {
    const limite = limiteDelBarrido(ahora);
    const vencidas = await this.bd.conSistema((tx) =>
      tx.reporteProgramado.findMany({
        where: {
          proxima_ejecucion: { lte: limite },
          ...(empresas === undefined ? {} : { empresa_id: { in: [...empresas] } }),
        },
        orderBy: { proxima_ejecucion: 'asc' },
        select: { ...SELECCION, empresa: { select: { estado: true, eliminado_en: true } } },
      }),
    );
    const ejecuciones: string[] = [];
    let omitidas = 0;
    let sinEncolar = 0;
    for (const p of vencidas) {
      const activa = p.empresa.estado === 'activa' && p.empresa.eliminado_en === null;
      const siguiente = proximaEjecucion(p.frecuencia, limite);
      try {
        const creada = await this.bd.conSistema(async (tx) => {
          const { count } = await tx.reporteProgramado.updateMany({
            where: { id: p.id, proxima_ejecucion: p.proxima_ejecucion },
            data: { proxima_ejecucion: siguiente },
          });
          if (count === 0) return null;
          return tx.ejecucionReporte.create({
            data: activa
              ? { reporte_id: p.id, estado: 'pendiente' }
              : {
                  reporte_id: p.id,
                  estado: 'fallida',
                  error:
                    p.empresa.eliminado_en === null
                      ? MENSAJES_REPORTE.empresaSuspendida
                      : 'Empresa dada de baja',
                },
            select: { id: true },
          });
        });
        if (creada === null) continue;
        if (!activa) {
          omitidas += 1;
          continue;
        }
        await encolarTrasConfirmar(
          () =>
            this.colas.encolar(
              TEMA_REPORTES,
              { ejecucion_id: creada.id },
              { claveIdempotencia: `ejecucion:${creada.id}` },
            ),
          () =>
            this.bd.conSistema(async (tx) => {
              await tx.ejecucionReporte.deleteMany({
                where: { id: creada.id, estado: 'pendiente' },
              });
              await tx.reporteProgramado.updateMany({
                where: { id: p.id, proxima_ejecucion: siguiente },
                data: { proxima_ejecucion: p.proxima_ejecucion },
              });
            }),
          this.logger,
          `la ejecución ${creada.id} del reporte programado ${p.id}`,
        );
        ejecuciones.push(creada.id);
      } catch (error) {
        // Una programación que falla no corta el barrido de las demás (M2 de #95).
        sinEncolar += 1;
        this.logger.error(
          `No se pudo encolar el reporte programado ${p.id}; el barrido siguiente lo retoma.`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
    return { ejecuciones, omitidas, sin_encolar: sinEncolar };
  }

  /** Genera el archivo de una ejecución y lo envía (pendiente → procesando → lista | fallida). */
  async ejecutar(
    id: string,
    meta: Pick<MetadatosTrabajo, 'intento'> = { intento: ENTREGAS_REPORTES },
    ahora: Date = new Date(),
  ): Promise<void> {
    const leida = await this.bd.conSistema((tx) =>
      tx.ejecucionReporte.findFirst({
        where: { id },
        select: {
          id: true,
          estado: true,
          reporte: {
            select: {
              ...SELECCION,
              empresa: { select: { estado: true, eliminado_en: true, razon_social: true } },
            },
          },
        },
      }),
    );
    if (leida === null || leida.estado === 'lista' || leida.estado === 'fallida') return;
    const p = leida.reporte;
    try {
      if (leida.estado === 'pendiente') await this.cambiarEstado(id, 'pendiente', 'procesando');
      if (p.empresa.estado !== 'activa' || p.empresa.eliminado_en !== null) {
        await this.cambiarEstado(id, 'procesando', 'fallida', {
          error: MENSAJES_REPORTE.empresaSuspendida,
        });
        return;
      }
      const reporte = await this.reporte.deEmpresa(p.empresa_id, null, ahora, p.frecuencia);
      const formatos: ('pdf' | 'xlsx')[] =
        p.formato === 'pdf' ? ['pdf'] : p.formato === 'excel' ? ['xlsx'] : ['pdf', 'xlsx'];
      const marca = await this.bd.conSistema((tx) => marcaDeEmpresa(tx, p.empresa_id));
      const adjuntos: ArchivoCorrida[] = [];
      for (const f of formatos) {
        const archivo = await archivoReporte(f, reporte, marca);
        const clave = `reportes-programados/${p.empresa_id}/${id}/${archivo.nombre}`;
        await this.archivos.guardar(clave, archivo.contenido, archivo.tipo);
        adjuntos.push({
          formato: f,
          nombre: archivo.nombre,
          clave_archivo: clave,
          tipo_contenido: archivo.tipo,
        });
      }
      // El enlace queda solo en el correo (su plantilla lo usa); el WhatsApp lleva el archivo (A1).
      const variables = {
        empresa: p.empresa.razon_social,
        periodo: textoPeriodo(reporte.periodo),
        enlace: enlaceDelCorreo('reporte_programado', this.config.WEB_ORIGEN),
      };
      if (p.canal === 'correo') {
        await enviarATodos(p.destinatarios, (destino) =>
          this.notificaciones.enviar({
            plantilla: PLANTILLA_REPORTE_PROGRAMADO,
            destino,
            empresa_id: p.empresa_id,
            origen: 'aviso',
            audiencia: 'administracion',
            variables,
            adjuntos: adjuntos.map(sinFormato),
            // M1 de #95: un envío por ejecución y destinatario, aunque la cola reintente.
            clave_idempotencia: `reporte:${id}:${destino}`,
          }),
        );
      } else {
        await this.enviarPorWhatsapp(id, p.empresa_id, p.destinatarios, variables, adjuntos);
      }
      // archivo_key: el primero de la corrida (el PDF si lleva los dos; los dos en la misma carpeta).
      await this.cambiarEstado(id, 'procesando', 'lista', {
        archivo_key: adjuntos[0]?.clave_archivo ?? null,
      });
    } catch (error) {
      this.logger.error(
        `La ejecución ${id} del reporte programado ${p.id} falló (entrega ${meta.intento}).`,
        error instanceof Error ? error.stack : String(error),
      );
      if (meta.intento < ENTREGAS_REPORTES) throw error;
      await this.cambiarEstado(id, 'procesando', 'fallida', {
        error:
          error instanceof Error ? error.message.slice(0, 500) : 'Error al generar el reporte.',
      }).catch(() => undefined);
    }
  }

  /**
   * Envío por WhatsApp (HU-S04 #75, RN-REP-02). Los destinatarios son celulares de usuarios de la
   * empresa que aceptaron WhatsApp: se envía a cada usuario con el servicio de notificaciones, que
   * decide el canal (RN-NOT-01). Por WhatsApp, cada archivo sale como documento de la plantilla
   * aprobada `reporte_programado_whatsapp` (RN-NOT-04, A1 de #95): Meta admite un documento por
   * mensaje, así que con PDF y Excel salen dos mensajes. Si WhatsApp no puede salir, va por correo
   * con el archivo adjunto y, si no, queda solo la notificación en la app (P-105). Un celular que
   * retiró el consentimiento después se omite (RN-NOT-05). La campana va una vez por corrida.
   */
  private async enviarPorWhatsapp(
    ejecucionId: string,
    empresaId: string,
    celulares: readonly string[],
    variables: Record<string, string>,
    adjuntos: readonly ArchivoCorrida[],
  ): Promise<void> {
    const usuarios = await this.bd.conSistema((tx) =>
      tx.usuario.findMany({
        where: {
          empresa_id: empresaId,
          celular: { in: [...celulares] },
          acepta_whatsapp: true,
          eliminado_en: null,
          estado: { not: 'inactivo' },
        },
        select: { id: true },
      }),
    );
    const pedidos = usuarios.flatMap((u) => adjuntos.map((a, i) => ({ u, a, primero: i === 0 })));
    await enviarATodos(pedidos, ({ u, a, primero }) =>
      this.notificaciones.enviar({
        plantilla: PLANTILLA_REPORTE_PROGRAMADO,
        usuario_id: u.id,
        empresa_id: empresaId,
        origen: 'aviso',
        audiencia: 'administracion',
        variables,
        adjuntos: [sinFormato(a)],
        documento_whatsapp: true,
        // M1 de #95: un envío por ejecución, destinatario y archivo.
        clave_idempotencia: `reporte:${ejecucionId}:${u.id}:${a.formato}`,
        ...(primero
          ? {
              campana: {
                tipo: 'reporte',
                titulo: 'Reporte de avance programado',
                enlace: RUTA_REPORTES,
              },
            }
          : {}),
      }),
    );
  }

  private async whatsappConectado(): Promise<boolean> {
    const integracion = await this.bd.conSistema((tx) =>
      tx.integracion.findFirst({
        where: { tipo: 'whatsapp', aseguradora_id: null },
        select: { activa: true, estado: true },
      }),
    );
    return integracion?.activa === true && integracion.estado === 'conectada';
  }

  private async cambiarEstado(
    id: string,
    de: EstadoTrabajo,
    a: EstadoTrabajo,
    datos: { archivo_key?: string | null; error?: string } = {},
  ): Promise<void> {
    const r = transicionExportacion(de, a);
    if (!r.ok) throw new Error(r.error.mensaje);
    await this.bd.conSistema(async (tx) => {
      const { count } = await tx.ejecucionReporte.updateMany({
        where: { id, estado: de },
        data: { ...datos, estado: a },
      });
      if (count === 0) throw new Error(MENSAJES_EXPORTACION_TRANSICION);
    });
  }
}

const MENSAJES_EXPORTACION_TRANSICION = 'La ejecución no puede pasar a ese estado.';

function sinFormato({ formato: _formato, ...adjunto }: ArchivoCorrida): AdjuntoEnvio {
  return adjunto;
}

/**
 * Pide el envío a cada destinatario aunque alguno falle, y relanza el primer error al final para que
 * la cola reintente la ejecución: con la clave de idempotencia, el reintento no repite los que ya
 * salieron (M1 de #95).
 */
async function enviarATodos<T>(
  destinos: readonly T[],
  enviar: (destino: T) => Promise<unknown>,
): Promise<void> {
  let primerError: Error | null = null;
  for (const d of destinos) {
    try {
      await enviar(d);
    } catch (error) {
      primerError ??= error instanceof Error ? error : new Error(String(error));
    }
  }
  if (primerError !== null) throw primerError;
}

/**
 * Hasta dónde barre: ahora. Si la programación de la plataforma se adelanta unos minutos (después de
 * las 07:00 de Lima), incluye las de las 08:00 de hoy para no correrlas un día tarde.
 */
export function limiteDelBarrido(ahora: Date): Date {
  const hoy = fechaDeLima(ahora).getTime();
  const sieteLima = hoy + 12 * 3_600_000;
  const ochoLima = hoy + 13 * 3_600_000;
  return ahora.getTime() >= sieteLima && ahora.getTime() < ochoLima ? new Date(ochoLima) : ahora;
}

/** RN-NOT-05 · Cada celular es de un usuario activo de la empresa que aceptó WhatsApp (422). */
async function exigirAceptaronWhatsapp(
  tx: TransaccionPrisma,
  empresaId: string,
  destinatarios: readonly string[],
): Promise<void> {
  const celulares = destinatarios.map((d) => ({ escrito: d.trim(), celular: celularWhatsapp(d) }));
  const aceptan = await tx.usuario.findMany({
    where: {
      empresa_id: empresaId,
      celular: { in: celulares.flatMap((c) => (c.celular === null ? [] : [c.celular])) },
      acepta_whatsapp: true,
      eliminado_en: null,
      estado: { not: 'inactivo' },
    },
    select: { celular: true },
  });
  const validos = new Set(aceptan.map((u) => u.celular));
  const errores = celulares.flatMap((c, indice) =>
    c.escrito !== '' && (c.celular === null || !validos.has(c.celular))
      ? [
          {
            campo: `destinatarios[${indice}]`,
            codigo: 'RN-NOT-05',
            mensaje: MENSAJES_REPORTE.sinWhatsapp(c.escrito),
          },
        ]
      : [],
  );
  if (errores.length > 0) throw errorValidacion(errores);
}

function respuesta(
  p: ProgramadoLeido,
  ultima: { estado: EstadoTrabajo; creado_en: Date } | null,
): ProgramadoRespuesta {
  return {
    id: p.id,
    empresa_id: p.empresa_id,
    tipo: p.tipo,
    frecuencia: p.frecuencia,
    formato: p.formato,
    canal: p.canal,
    destinatarios: p.destinatarios,
    proxima_ejecucion: p.proxima_ejecucion.toISOString(),
    ultima_ejecucion: ultima?.creado_en.toISOString() ?? null,
    ultimo_estado: ultima?.estado ?? null,
    creado_en: p.creado_en.toISOString(),
  };
}
