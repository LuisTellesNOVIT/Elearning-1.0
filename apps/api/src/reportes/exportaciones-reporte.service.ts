import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type ContextoRls, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type EstadoTrabajo,
  MENSAJES_EXPORTACION,
  MENSAJES_REPORTE,
  transicionExportacion,
  VIGENCIA_EXPORTACION_HORAS,
} from '@novit/reglas';
import { marcaDeEmpresa } from '../marcas/marca-documento.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { exigirEmpresaEnAlcance } from '../certificacion/calificaciones/calificaciones.service.js';
import type { ExportacionRespuesta } from '../certificacion/calificaciones/calificaciones.dto.js';
import { TIPO_XLSX } from '../certificacion/calificaciones/excel-calificaciones.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { errorDeRegla, errorValidacion } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../infraestructura/colas/servicio-colas.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { generarExcelReporteAvance } from './excel-reporte-avance.js';
import { generarPdfReporteAvance, TIPO_PDF } from './pdf-reporte-avance.js';
import type { ReporteAvanceRespuesta } from './reporte-avance.dto.js';
import { ReporteAvanceService } from './reporte-avance.service.js';

/**
 * Tema de la cola de los trabajos del reporte de avance (RN-REP-03, RN-REP-02; JOB): el PDF y el
 * Excel pedidos por la API, las ejecuciones de los envíos programados y el barrido diario de las
 * programaciones vencidas (reportes-programados.tarea.ts). Un solo tema y un solo consumidor en
 * Vercel para los tres (#94 B3: cada consumidor es un servicio más).
 */
export const TEMA_REPORTES = 'reportes-avance';

/**
 * Entrega en la que un error deja el trabajo «fallida» y se confirma. No pasa del `maxDeliveries`
 * de su perfil en Vercel (consumidores-vercel.ts, T-36 #266). La cola en memoria hace 3 entregas.
 */
export const ENTREGAS_REPORTES = 3;

export type TipoExportacionReporte = 'reporte_avance_pdf' | 'reporte_avance_xlsx';

const HORA_MS = 3_600_000;

const SELECCION = {
  id: true,
  empresa_id: true,
  usuario_id: true,
  tipo: true,
  estado: true,
  archivo_key: true,
  filas: true,
  expira_en: true,
  creado_en: true,
} as const;

interface ExportacionLeida {
  id: string;
  empresa_id: string;
  usuario_id: string;
  tipo: string;
  estado: EstadoTrabajo;
  archivo_key: string | null;
  filas: number | null;
  expira_en: Date;
  creado_en: Date;
}

/** «Empresa Andina S.A.C.» → «empresa-andina-s-a-c». */
export function slugEmpresa(razon: string): string {
  return (
    razon
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'empresa'
  );
}

/** reporte-avance-<empresa>-<aaaa-mm-dd>.pdf o .xlsx */
export const nombreArchivoReporte = (
  formato: 'pdf' | 'xlsx',
  razon: string,
  fechaCorte: string,
): string => `reporte-avance-${slugEmpresa(razon)}-${fechaCorte}.${formato}`;

/** Genera el archivo del reporte en el formato pedido. */
export async function archivoReporte(
  formato: 'pdf' | 'xlsx',
  reporte: ReporteAvanceRespuesta,
  /** `aseguradora.clave` (T-172 #625). */
  marca: string | null,
): Promise<{ contenido: Buffer; tipo: string; nombre: string }> {
  const nombre = nombreArchivoReporte(
    formato,
    reporte.empresa?.razon_social ?? 'empresa',
    reporte.fecha_corte,
  );
  if (formato === 'pdf') {
    return {
      contenido: (await generarPdfReporteAvance(reporte, marca)).contenido,
      tipo: TIPO_PDF,
      nombre,
    };
  }
  return { contenido: await generarExcelReporteAvance(reporte, marca), tipo: TIPO_XLSX, nombre };
}

/**
 * PDF y Excel del reporte de avance en el servidor (P-101 #199; RN-REP-01, RN-REP-03, RN-SEG-12):
 * POST /reportes/avance/pdf y /excel crean la exportación «pendiente», la auditan y la encolan; el
 * trabajo genera el archivo y la deja «lista» con vencimiento a las 24 horas. Se consulta con
 * GET /exportaciones/{id} (HU-A06), que solo la muestra a quien la pidió (P-128).
 */
@Injectable()
export class ExportacionesReporteService {
  private readonly logger = new Logger(ExportacionesReporteService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly reporte: ReporteAvanceService,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
  ) {}

  /** POST /reportes/avance/pdf y /excel. Responde 202. */
  async crear(
    alcance: AlcanceSolicitud,
    tipo: TipoExportacionReporte,
    empresaPedida: string | undefined,
    ip: string | null,
  ): Promise<ExportacionRespuesta> {
    const empresaId = empresaDeLaExportacion(alcance, empresaPedida);
    const id = randomUUID();
    const exportacion = await this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresaEnAlcance(tx, alcance, empresaId);
      const creada = await tx.exportacion.create({
        data: {
          id,
          empresa_id: empresaId,
          usuario_id: alcance.usuario_id,
          tipo,
          estado: 'pendiente',
          expira_en: new Date(Date.now() + VIGENCIA_EXPORTACION_HORAS * HORA_MS),
        },
        select: SELECCION,
      });
      // RN-SEG-12: cada exportación queda auditada.
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: empresaId,
        accion: 'reporte.exportar',
        entidad: 'exportacion',
        entidad_id: id,
        despues: { tipo },
        ip,
      });
      return creada;
    });
    // #149: se encola ya confirmada. Si encolar falla, se borra la exportación pendiente (#141).
    await encolarTrasConfirmar(
      () => this.colas.encolar(TEMA_REPORTES, { exportacion_id: id }, { claveIdempotencia: id }),
      () =>
        this.bd.conAlcance(alcance, async (tx) => {
          await tx.exportacion.deleteMany({ where: { id, estado: 'pendiente' } });
        }),
      this.logger,
      `la exportación del reporte de avance ${id}`,
    );
    return respuestaExportacion(exportacion);
  }

  /**
   * Trabajo en cola: pendiente → procesando → lista. Un reintento retoma la que quedó «procesando»;
   * en la última entrega fallida queda «fallida».
   */
  async procesar(
    id: string,
    meta: Pick<MetadatosTrabajo, 'intento'> = { intento: ENTREGAS_REPORTES },
  ): Promise<void> {
    const leida = await this.bd.conSistema((tx) => leer(tx, id));
    if (leida === null || leida.estado === 'lista' || leida.estado === 'fallida') return;
    if (leida.tipo !== 'reporte_avance_pdf' && leida.tipo !== 'reporte_avance_xlsx') return;
    const contexto: ContextoRls = {
      nivel: 'empresa',
      empresaId: leida.empresa_id,
      usuarioId: leida.usuario_id,
    };
    try {
      const actual =
        leida.estado === 'pendiente'
          ? await this.bd.conContexto(contexto, (tx) => cambiarEstado(tx, leida, 'procesando'))
          : leida;
      const reporte = await this.reporte.deEmpresa(
        actual.empresa_id,
        actual.usuario_id,
        new Date(),
      );
      const archivo = await archivoReporte(
        actual.tipo === 'reporte_avance_pdf' ? 'pdf' : 'xlsx',
        reporte,
        await this.bd.conContexto(contexto, (tx) => marcaDeEmpresa(tx, actual.empresa_id)),
      );
      const clave = `exportaciones/${actual.empresa_id}/${actual.id}/${archivo.nombre}`;
      await this.archivos.guardar(clave, archivo.contenido, archivo.tipo);
      await this.bd.conContexto(contexto, (tx) =>
        cambiarEstado(tx, actual, 'lista', {
          archivo_key: clave,
          filas: reporte.trabajadores.length,
        }),
      );
    } catch (error) {
      this.logger.error(
        `La exportación del reporte de avance ${id} falló (entrega ${meta.intento}).`,
        error instanceof Error ? error.stack : String(error),
      );
      if (meta.intento < ENTREGAS_REPORTES) throw error;
      await this.bd
        .conContexto(contexto, async (tx) => {
          const e = await leer(tx, id);
          if (e?.estado === 'procesando') await cambiarEstado(tx, e, 'fallida');
        })
        .catch(() => undefined);
    }
  }
}

/**
 * Empresa de la exportación (P-99, #197): el admin de empresa exporta la suya (otra, 404); el admin
 * de aseguradora y el superadmin la indican (sin ella, 422 «Elige la empresa.»).
 */
export function empresaDeLaExportacion(
  alcance: AlcanceSolicitud,
  pedida: string | undefined,
): string {
  if (alcance.alcance === 'empresa' || alcance.alcance === 'sede') {
    if (alcance.empresa_id === null) throw noEncontrado();
    if (pedida !== undefined && pedida.toLowerCase() !== alcance.empresa_id) throw noEncontrado();
    return alcance.empresa_id;
  }
  if (pedida === undefined) {
    throw errorValidacion([
      { campo: 'empresa_id', codigo: 'requerido', mensaje: MENSAJES_REPORTE.eligeEmpresa },
    ]);
  }
  return pedida.toLowerCase();
}

function leer(tx: TransaccionPrisma, id: string): Promise<ExportacionLeida | null> {
  return tx.exportacion.findFirst({ where: { id }, select: SELECCION });
}

async function cambiarEstado(
  tx: TransaccionPrisma,
  e: ExportacionLeida,
  a: EstadoTrabajo,
  datos: { archivo_key?: string; filas?: number } = {},
): Promise<ExportacionLeida> {
  const r = transicionExportacion(e.estado, a);
  if (!r.ok) throw errorDeRegla(r.error);
  const { count } = await tx.exportacion.updateMany({
    where: { id: e.id, estado: e.estado },
    data: { ...datos, estado: a },
  });
  if (count === 0) {
    throw errorDeRegla({
      regla: '08',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJES_EXPORTACION.transicion,
    });
  }
  const actual = await leer(tx, e.id);
  if (actual === null) throw noEncontrado();
  return actual;
}

function respuestaExportacion(e: ExportacionLeida): ExportacionRespuesta {
  return {
    id: e.id,
    tipo: e.tipo,
    estado: e.estado,
    filas: e.filas,
    por_correo: false,
    mensaje: null,
    expira_en: e.expira_en.toISOString(),
    archivo: e.archivo_key === null ? null : (e.archivo_key.split('/').pop() ?? null),
    url: null,
    creado_en: e.creado_en.toISOString(),
  };
}
