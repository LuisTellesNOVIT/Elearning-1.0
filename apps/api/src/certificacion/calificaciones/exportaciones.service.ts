import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { type ContextoRls, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  claveDeEmpresa,
  type EstadoTrabajo,
  exportacionPorCorreo,
  fechaDeLima,
  filtrarCalificaciones,
  type FiltrosCalificaciones,
  generarCsvCalificaciones,
  marcaPorClave,
  textoDeMarca,
  MENSAJES_EXPORTACION,
  ordenarFilas,
  transicionExportacion,
  VIGENCIA_EXPORTACION_HORAS,
} from '@novit/reglas';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { encolarTrasConfirmar } from '../../comun/encolar-tras-confirmar.js';
import { ErrorApi } from '../../comun/error-api.js';
import {
  conflicto,
  errorDeRegla,
  errorValidacion,
  esViolacionUnica,
} from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
  VIGENCIA_URL_SEGUNDOS,
} from '../../infraestructura/archivos/almacen-archivos.js';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../../infraestructura/colas/servicio-colas.js';
import { esDePlataforma, politicaDe, reservadoALaEmpresa } from '../../privacidad/privacidad.js';
import { noEncontrado } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { AvisoExportacion } from './aviso-exportacion.js';
import type {
  ExportacionDto,
  ExportacionRespuesta,
  FiltrosCalificacionesDto,
} from './calificaciones.dto.js';
import {
  CalificacionesService,
  exigirEmpresaEnAlcance,
  exigirSedeEnAlcance,
  filtrosDe,
  TIEMPO_LECTURA_MS,
} from './calificaciones.service.js';
import { generarExcelCalificaciones, TIPO_XLSX } from './excel-calificaciones.js';

/** Tema de la cola que genera el archivo (RN-CER-08, RN-CER-09; JOB). */
export const TEMA_EXPORTACION_CALIFICACIONES = 'calificaciones-exportacion';

/**
 * Entrega en la que un error deja el trabajo «fallida» y se confirma. No pasa del `maxDeliveries`
 * de su perfil en Vercel (consumidores-vercel.ts, T-36 #266): las entregas que sobren solo llegan
 * si esta se cortó antes de terminar. La cola en memoria hace 3 entregas.
 */
export const ENTREGAS_EXPORTACION = 3;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HORA_MS = 3_600_000;
const TIPO_CSV = 'text/csv; charset=utf-8';

type TipoCalificaciones = 'calificaciones_xlsx' | 'calificaciones_csv';

interface CargaExportacion {
  id: string;
}

const SELECCION = {
  id: true,
  empresa_id: true,
  usuario_id: true,
  tipo: true,
  filtros: true,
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
  filtros: unknown;
  estado: EstadoTrabajo;
  archivo_key: string | null;
  filas: number | null;
  expira_en: Date;
  creado_en: Date;
}

/** Filtros guardados en exportacion.filtros (JSONB), solo los de la pantalla. */
function filtrosGuardados(filtros: FiltrosCalificacionesDto | undefined): FiltrosCalificaciones {
  return filtrosDe(filtros ?? {});
}

function filtrosLeidos(valor: unknown): FiltrosCalificaciones {
  if (typeof valor !== 'object' || valor === null) return {};
  const v = valor as Record<string, unknown>;
  const texto = (x: unknown) => (typeof x === 'string' ? x : undefined);
  return filtrosDe({
    q: texto(v.q),
    curso_id: texto(v.curso_id),
    sede_id: texto(v.sede_id),
    estado: texto(v.estado) as FiltrosCalificaciones['estado'],
  });
}

/** Nombre del archivo: calificaciones-<empresa>-<aaaa-mm-dd>.xlsx o -filtradas.csv. */
function nombreArchivo(tipo: string, empresa: string, dia: Date): string {
  const empresaSlug =
    empresa
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'empresa';
  const fecha = dia.toISOString().slice(0, 10);
  return tipo === 'calificaciones_csv'
    ? `calificaciones-filtradas-${empresaSlug}-${fecha}.csv`
    : `calificaciones-${empresaSlug}-${fecha}.xlsx`;
}

const nombreDeClave = (clave: string | null): string | null =>
  clave === null ? null : (clave.split('/').pop() ?? null);

/**
 * Exportaciones de Calificaciones (HU-A06, #72; RN-CER-08, RN-CER-09, RN-SEG-12). POST crea la
 * exportación «pendiente» y la encola; el trabajo la pasa a «procesando», genera el archivo (Excel de
 * todo o CSV de lo filtrado) y la deja «lista» con vencimiento a las 24 horas. Con más de 5,000
 * filas, además avisa por correo (CP-CAL-06). GET /exportaciones/{id} da el estado y la URL firmada
 * de 15 minutos; lo reutiliza HU-A10 (#74).
 */
@Injectable()
export class ExportacionesService implements OnModuleInit {
  private readonly logger = new Logger(ExportacionesService.name);

  constructor(
    private readonly bd: BaseDatos,
    private readonly calificaciones: CalificacionesService,
    private readonly aviso: AvisoExportacion,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaExportacion>(TEMA_EXPORTACION_CALIFICACIONES, (c, meta) =>
      this.procesar(c, meta),
    );
  }

  /** POST /calificaciones/exportaciones (RN-CER-08, RN-CER-09, RN-SEG-12). Responde 202. */
  async crear(
    alcance: AlcanceSolicitud,
    dto: ExportacionDto,
    claveIdempotencia: string | undefined,
    ip: string | null,
  ): Promise<ExportacionRespuesta> {
    if (claveIdempotencia !== undefined && !UUID.test(claveIdempotencia)) {
      throw errorValidacion([
        { campo: 'Idempotency-Key', codigo: 'formato', mensaje: MENSAJES_EXPORTACION.claveFormato },
      ]);
    }
    const empresaId = this.empresaDeLaExportacion(alcance, dto.empresa_id);
    const tipo: TipoCalificaciones = dto.tipo;
    // El Excel siempre trae todo (RN-CER-08): sus filtros se guardan como null («todo», 03 §4.6).
    const filtros = tipo === 'calificaciones_csv' ? filtrosGuardados(dto.filtros) : null;
    const id = claveIdempotencia?.toLowerCase() ?? randomUUID();

    let creada: { exportacion: ExportacionLeida; nueva: boolean };
    try {
      creada = await this.bd.conAlcance(
        alcance,
        async (tx) => {
          if (claveIdempotencia !== undefined) {
            const repetida = await this.leer(tx, id);
            if (repetida !== null) {
              return {
                exportacion: this.porClave(alcance, repetida, tipo, empresaId),
                nueva: false,
              };
            }
          }
          await exigirEmpresaEnAlcance(tx, alcance, empresaId);
          // RN-SEG-15: el archivo es persona por persona; una empresa cliente usa el de Reportes.
          if ((await politicaDe(tx, alcance)).nivel === 'cantidades') throw reservadoALaEmpresa();
          if (filtros?.sede_id !== undefined)
            await exigirSedeEnAlcance(tx, alcance, filtros.sede_id);
          const todas = await this.calificaciones.filas(tx, alcance, empresaId);
          const filas =
            filtros === null ? todas.length : filtrarCalificaciones(todas, filtros).length;
          const exportacion = await tx.exportacion.create({
            data: {
              id,
              empresa_id: empresaId,
              usuario_id: alcance.usuario_id,
              tipo,
              filtros: filtros === null ? undefined : { ...filtros },
              estado: 'pendiente',
              filas,
              expira_en: new Date(Date.now() + VIGENCIA_EXPORTACION_HORAS * HORA_MS),
            },
            select: SELECCION,
          });
          // RN-SEG-12: cada exportación queda auditada.
          await registrarAuditoria(tx, {
            usuario_id: alcance.usuario_id,
            empresa_id: empresaId,
            accion: 'calificacion.exportar',
            entidad: 'exportacion',
            entidad_id: id,
            despues: { tipo, filtros, filas, por_correo: exportacionPorCorreo(filas) },
            ip,
          });
          return { exportacion, nueva: true };
        },
        { timeout: TIEMPO_LECTURA_MS },
      );
    } catch (error) {
      if (claveIdempotencia !== undefined && esViolacionUnica(error)) {
        // Dos pedidos con la misma clave a la vez: responde la que quedó guardada.
        const otra = await this.bd.conAlcance(alcance, (tx) => this.leer(tx, id));
        if (otra !== null) return this.respuesta(this.porClave(alcance, otra, tipo, empresaId));
      }
      throw error;
    }
    // Repetida por Idempotency-Key: no se vuelve a encolar.
    if (!creada.nueva) return this.respuesta(creada.exportacion);
    // #149: se encola ya confirmada. Si encolar falla, se borra la exportación pendiente (#141).
    await encolarTrasConfirmar(
      () =>
        this.colas.encolar(TEMA_EXPORTACION_CALIFICACIONES, { id } satisfies CargaExportacion, {
          claveIdempotencia: id,
        }),
      () =>
        this.bd.conAlcance(alcance, async (tx) => {
          await tx.exportacion.deleteMany({ where: { id, estado: 'pendiente' } });
        }),
      this.logger,
      `la exportación de calificaciones ${id}`,
    );
    return this.respuesta(creada.exportacion);
  }

  /** GET /exportaciones/{id}: estado y URL firmada de 15 minutos. Solo quien la pidió. */
  async obtener(alcance: AlcanceSolicitud, id: string): Promise<ExportacionRespuesta> {
    const exportacion = await this.bd.conAlcance(alcance, async (tx) => {
      const e = await this.leer(tx, id);
      // Otra persona, aunque sea de la misma empresa, no la ve: 404 (decisión #9).
      if (e === null || e.usuario_id !== alcance.usuario_id) throw noEncontrado();
      await exigirEmpresaEnAlcance(tx, alcance, e.empresa_id);
      return e;
    });
    if (exportacion.estado === 'lista' && exportacion.expira_en.getTime() <= Date.now()) {
      throw new ErrorApi('ENLACE_VENCIDO', MENSAJES_EXPORTACION.vencida, HttpStatus.GONE);
    }
    const url =
      exportacion.estado === 'lista' && exportacion.archivo_key !== null
        ? await this.archivos.urlFirmada(exportacion.archivo_key, VIGENCIA_URL_SEGUNDOS)
        : null;
    return this.respuesta(exportacion, url);
  }

  /**
   * Trabajo en cola: pendiente → procesando → lista (08 y el issue #72). Un reintento retoma la que
   * quedó «procesando». En la última entrega fallida queda «fallida».
   */
  async procesar(
    { id }: CargaExportacion,
    meta: Pick<MetadatosTrabajo, 'intento'> = { intento: ENTREGAS_EXPORTACION },
  ): Promise<void> {
    const leida = await this.bd.conSistema((tx) => this.leer(tx, id));
    if (leida === null || leida.estado === 'lista' || leida.estado === 'fallida') return;
    // RN-SEG-15: sin restricción solo si la pidió la administradora o NOVIT.
    const sinRestriccion = await this.bd.conSistema((tx) => esDePlataforma(tx, leida.usuario_id));
    const contexto: ContextoRls = {
      nivel: 'empresa',
      empresaId: leida.empresa_id,
      usuarioId: leida.usuario_id,
    };
    try {
      const actual =
        leida.estado === 'pendiente'
          ? await this.bd.conContexto(contexto, (tx) => this.cambiarEstado(tx, leida, 'procesando'))
          : leida;
      const hoy = fechaDeLima(new Date());
      const datos = await this.bd.conContexto(
        contexto,
        async (tx) => {
          const empresa = await tx.empresa.findUniqueOrThrow({
            where: { id: actual.empresa_id },
            select: {
              razon_social: true,
              nota_minima: true,
              vigencia_certificado_meses: true,
              alerta_vencimiento_dias: true,
              tipo: true,
              aseguradora: { select: { clave: true, tipo: true } },
            },
          });
          // El alcance de la empresa: quien exporta ya pasó por el alcance al pedirla.
          const alcanceEmpresa: AlcanceSolicitud = {
            alcance: 'empresa',
            usuario_id: actual.usuario_id,
            empresa_id: actual.empresa_id,
            aseguradora_id: null,
            sedes: [],
          };
          const todas = await this.calificaciones.filas(
            tx,
            alcanceEmpresa,
            actual.empresa_id,
            hoy,
            undefined,
            sinRestriccion,
          );
          return { empresa, todas };
        },
        { timeout: TIEMPO_LECTURA_MS * 2 },
      );
      const filas = ordenarFilas(
        actual.tipo === 'calificaciones_csv'
          ? filtrarCalificaciones(datos.todas, filtrosLeidos(actual.filtros))
          : datos.todas,
      );
      const nombre = nombreArchivo(actual.tipo, datos.empresa.razon_social, hoy);
      const clave = `exportaciones/${actual.empresa_id}/${actual.id}/${nombre}`;
      const contenido =
        actual.tipo === 'calificaciones_csv'
          ? Buffer.from(
              generarCsvCalificaciones(filas, (c) =>
                textoDeMarca(c, marcaPorClave(claveDeEmpresa(datos.empresa))),
              ),
              'utf8',
            )
          : await generarExcelCalificaciones({
              empresa: datos.empresa.razon_social,
              corte: hoy,
              exportadoEn: new Date(),
              notaMinima: Number(datos.empresa.nota_minima),
              vigenciaMeses: datos.empresa.vigencia_certificado_meses,
              alertaDias: datos.empresa.alerta_vencimiento_dias,
              marca: claveDeEmpresa(datos.empresa),
              filas,
            });
      await this.archivos.guardar(
        clave,
        contenido,
        actual.tipo === 'calificaciones_csv' ? TIPO_CSV : TIPO_XLSX,
      );
      // RN-CER-09: con más de 5,000 filas, el aviso por correo con el enlace de 24 horas.
      if (exportacionPorCorreo(filas.length)) {
        await this.aviso.avisarLista({
          exportacionId: actual.id,
          usuarioId: actual.usuario_id,
          tipo: actual.tipo,
          filas: filas.length,
        });
      }
      await this.bd.conContexto(contexto, (tx) =>
        this.cambiarEstado(tx, actual, 'lista', { archivo_key: clave, filas: filas.length }),
      );
    } catch (error) {
      this.logger.error(
        `La exportación de calificaciones ${id} falló (entrega ${meta.intento}).`,
        error instanceof Error ? error.stack : String(error),
      );
      if (meta.intento < ENTREGAS_EXPORTACION) throw error;
      await this.bd
        .conContexto(contexto, async (tx) => {
          const e = await this.leer(tx, id);
          if (e?.estado === 'procesando') await this.cambiarEstado(tx, e, 'fallida');
        })
        .catch(() => undefined);
    }
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  /**
   * Empresa de la exportación (P-99, #197): el admin de empresa exporta la suya (otra, 404); el admin
   * de aseguradora y el superadmin la indican (sin ella, 422 «Elige la empresa.»).
   */
  private empresaDeLaExportacion(alcance: AlcanceSolicitud, pedida: string | undefined): string {
    if (alcance.alcance === 'empresa' || alcance.alcance === 'sede') {
      if (alcance.empresa_id === null) throw noEncontrado();
      if (pedida !== undefined && pedida.toLowerCase() !== alcance.empresa_id) throw noEncontrado();
      return alcance.empresa_id;
    }
    if (pedida === undefined) {
      throw errorValidacion([
        { campo: 'empresa_id', codigo: 'requerido', mensaje: MENSAJES_EXPORTACION.eligeEmpresa },
      ]);
    }
    return pedida.toLowerCase();
  }

  private leer(tx: TransaccionPrisma, id: string): Promise<ExportacionLeida | null> {
    return tx.exportacion.findFirst({
      where: { id },
      select: SELECCION,
    });
  }

  /** Repetir una Idempotency-Key devuelve la misma exportación; otra, 409 CONFLICTO. */
  private porClave(
    alcance: AlcanceSolicitud,
    e: ExportacionLeida,
    tipo: string,
    empresaId: string,
  ): ExportacionLeida {
    if (e.usuario_id !== alcance.usuario_id || e.tipo !== tipo || e.empresa_id !== empresaId) {
      throw conflicto(MENSAJES_EXPORTACION.claveUsada);
    }
    return e;
  }

  /** Cambia el estado según las transiciones de la exportación; otra, 409 TRANSICION_INVALIDA. */
  private async cambiarEstado(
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
    const actual = await this.leer(tx, e.id);
    if (actual === null) throw noEncontrado();
    return actual;
  }

  private respuesta(e: ExportacionLeida, url: string | null = null): ExportacionRespuesta {
    // RN-CER-09 es de Calificaciones: el PDF y el Excel del reporte de avance (HU-A10) no van por correo.
    const porCorreo =
      e.tipo.startsWith('calificaciones_') && e.filas !== null && exportacionPorCorreo(e.filas);
    return {
      id: e.id,
      tipo: e.tipo,
      estado: e.estado,
      filas: e.filas,
      por_correo: porCorreo,
      mensaje: porCorreo ? MENSAJES_EXPORTACION.porCorreo : null,
      expira_en: e.expira_en.toISOString(),
      archivo: nombreDeClave(e.archivo_key),
      url,
      creado_en: e.creado_en.toISOString(),
    };
  }
}
