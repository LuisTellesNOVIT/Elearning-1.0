import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  type ErrorFila,
  type EstadoImportacion,
  type FilaBanco,
  LIMITES_BANCO,
  MENSAJE_TRANSICION_IMPORTACION,
  MENSAJES_BANCO,
  MOTIVOS_FILA,
  motivoFila,
  transicionImportacion,
  validarFilaBanco,
} from '@novit/reglas';
import { BaseDatos } from '../base-datos/base-datos.js';
import { encolarTrasConfirmar } from '../comun/encolar-tras-confirmar.js';
import { ErrorApi } from '../comun/error-api.js';
import { conflicto, errorDeRegla, esViolacionUnica } from '../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';
import type { MetadatosTrabajo } from '../infraestructura/colas/servicio-colas.js';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { noEncontrado } from '../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { bancoGestionable, contextoDelBanco, exigirBancoGestionable } from './acceso-banco.js';
import type {
  FilaImportacionRespuesta,
  ImportacionBancoRespuesta,
  PoliticaRepetidas,
} from './banco.dto.js';
import { generarExcelErrores, leerPlantillaBanco, TIPO_XLSX } from './plantilla-banco.js';

/** Tema de la cola que valida las filas (RN-BAN-10, JOB). Su consumidor de Vercel: consumidores-vercel.ts. */
export const TEMA_IMPORTACION_BANCO = 'banco-importacion';

/**
 * Entrega en la que un error deja el trabajo «fallida» y se confirma. No pasa del `maxDeliveries`
 * de su perfil en Vercel (consumidores-vercel.ts, T-36 #266): las entregas que sobren solo llegan
 * si esta se cortó antes de terminar. La cola en memoria hace 3 entregas.
 */
export const ENTREGAS_IMPORTACION_BANCO = 3;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MENSAJE_CLAVE_IDEMPOTENCIA = 'La clave de idempotencia debe ser un UUID.';
export const MENSAJE_CLAVE_USADA = 'Esa clave de idempotencia ya se usó en otra importación.';

interface CargaImportacionBanco {
  id: string;
}

interface ArchivoSubido {
  originalname: string;
  buffer: Buffer;
  size?: number;
}

const SELECCION_IMPORTACION = {
  id: true,
  banco_id: true,
  usuario_id: true,
  archivo_key: true,
  estado: true,
  filas_total: true,
  filas_validas: true,
  filas_error: true,
  filas_repetidas: true,
  politica_repetidas: true,
  creado_en: true,
  banco: { select: { id: true, empresa_id: true, curso_id: true, nombre: true } },
} as const;

interface ImportacionLeida {
  id: string;
  banco_id: string;
  usuario_id: string;
  archivo_key: string;
  estado: EstadoImportacion;
  filas_total: number;
  filas_validas: number;
  filas_error: number;
  filas_repetidas: number;
  politica_repetidas: PoliticaRepetidas;
  creado_en: Date;
  banco: { id: string; empresa_id: string | null; curso_id: string; nombre: string };
}

/** Campos que cambian junto con el estado. */
interface CambiosImportacion {
  politica_repetidas?: PoliticaRepetidas;
  filas_total?: number;
  filas_validas?: number;
  filas_error?: number;
  filas_repetidas?: number;
}

/** RN-BAN-08: 422 VALIDACION del archivo con el mensaje de la regla también como mensaje general. */
function errorArchivo(mensaje: string): ErrorApi {
  return new ErrorApi('VALIDACION', mensaje, HttpStatus.UNPROCESSABLE_ENTITY, [
    { campo: 'archivo', codigo: 'RN-BAN-08', mensaje },
  ]);
}

/** Nombre del archivo apto para la clave del almacenamiento; se muestra en la vista previa. */
function nombreSeguro(original: string): string {
  const limpio = original
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+/, '')
    .slice(-120);
  return limpio.toLowerCase().endsWith('.xlsx') ? limpio : 'archivo.xlsx';
}

const claveArchivo = (id: string, nombre: string) => `importaciones-banco/${id}/${nombre}`;
const nombreDeClave = (clave: string) => clave.split('/').pop() ?? 'archivo.xlsx';

function datosDeFila(datos: unknown): FilaBanco {
  const d = (datos ?? {}) as Partial<Record<keyof FilaBanco, unknown>>;
  const texto = (v: unknown) => (typeof v === 'string' ? v : '');
  return {
    tipo: texto(d.tipo),
    dificultad: texto(d.dificultad),
    enunciado: texto(d.enunciado),
    alternativa_a: texto(d.alternativa_a),
    alternativa_b: texto(d.alternativa_b),
    alternativa_c: texto(d.alternativa_c),
    alternativa_d: texto(d.alternativa_d),
    respuesta_correcta: texto(d.respuesta_correcta),
    retroalimentacion: texto(d.retroalimentacion),
  };
}

const erroresDeFila = (errores: unknown): ErrorFila[] =>
  Array.isArray(errores) ? (errores as ErrorFila[]) : [];

/** Claves de comparación de RN-BAN-05 (la función de la base del índice único), en orden. */
async function clavesDeEnunciados(tx: TransaccionPrisma, textos: string[]): Promise<string[]> {
  if (textos.length === 0) return [];
  const filas = await tx.$queryRaw<{ orden: bigint; clave: string }[]>`
    SELECT u.orden, "public"."normalizar_enunciado"(u.texto) AS clave
    FROM unnest(${textos}::text[]) WITH ORDINALITY AS u(texto, orden)
    ORDER BY u.orden`;
  return filas.map((f) => f.clave);
}

/** Preguntas vigentes del banco por clave de enunciado (RN-BAN-05). */
async function preguntasDelBanco(
  tx: TransaccionPrisma,
  bancoId: string,
): Promise<Map<string, string>> {
  const filas = await tx.$queryRaw<{ id: string; clave: string }[]>`
    SELECT p."id"::text AS id, "public"."normalizar_enunciado"(p."enunciado") AS clave
    FROM "pregunta" p WHERE p."banco_id" = ${bancoId}::uuid AND p."eliminado_en" IS NULL`;
  return new Map(filas.map((f) => [f.clave, f.id]));
}

/**
 * Importación del banco desde Excel en dos pasos (HU-A04, #68; RN-BAN-08 a RN-BAN-11; 08: importación
 * de banco). Paso 1: la API valida que sea la plantilla oficial, guarda el archivo y encola la
 * validación por fila (JOB), que deja la vista previa en `importacion_fila` sin crear preguntas.
 * Paso 2: el admin confirma (omitir o reemplazar repetidas) o cancela.
 */
@Injectable()
export class ImportacionesBancoService implements OnModuleInit {
  private readonly logger = new Logger(ImportacionesBancoService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly archivos: AlmacenArchivos,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
  ) {}

  /** En Vercel el consumidor del tema (servicio `cola-banco-importacion`) llama a este procesador. */
  onModuleInit(): void {
    this.colas.registrarProcesador<CargaImportacionBanco>(TEMA_IMPORTACION_BANCO, (carga, meta) =>
      this.procesar(carga, meta),
    );
  }

  /** POST /bancos/{id}/importaciones (RN-BAN-08, RN-BAN-01). Responde la importación «validando». */
  async iniciar(
    alcance: AlcanceSolicitud,
    bancoId: string,
    archivo: ArchivoSubido | undefined,
    claveIdempotencia: string | undefined,
  ): Promise<ImportacionBancoRespuesta> {
    if (claveIdempotencia !== undefined && !UUID.test(claveIdempotencia)) {
      throw new ErrorApi('VALIDACION', 'Hay campos inválidos.', HttpStatus.UNPROCESSABLE_ENTITY, [
        { campo: 'Idempotency-Key', codigo: 'formato', mensaje: MENSAJE_CLAVE_IDEMPOTENCIA },
      ]);
    }
    const id = claveIdempotencia?.toLowerCase() ?? randomUUID();
    const repetida = await this.bd.conAlcance(alcance, async (tx) => {
      await bancoGestionable(tx, alcance, bancoId);
      return claveIdempotencia === undefined ? null : this.leer(tx, id);
    });
    if (repetida !== null) return this.porClave(alcance, repetida, bancoId);

    if (archivo === undefined) throw errorArchivo(MENSAJES_BANCO.noEsPlantilla);
    if ((archivo.size ?? archivo.buffer.length) > LIMITES_BANCO.bytesMaximos) {
      throw errorArchivo(MENSAJES_BANCO.archivoGrande);
    }
    const esXlsx = archivo.originalname.toLowerCase().endsWith('.xlsx');
    const lectura = esXlsx
      ? await leerPlantillaBanco(archivo.buffer)
      : ({ ok: false, motivo: 'no_es_plantilla', mensaje: MENSAJES_BANCO.noEsPlantilla } as const);
    if (!lectura.ok && lectura.motivo !== 'no_es_plantilla') throw errorArchivo(lectura.mensaje);

    const clave = claveArchivo(id, nombreSeguro(archivo.originalname));
    await this.archivos.guardar(clave, archivo.buffer, TIPO_XLSX);
    let creada: ImportacionLeida;
    try {
      creada = await this.bd.conAlcance(alcance, async (tx) => {
        const importacion = await tx.importacionBanco.create({
          data: {
            id,
            banco_id: bancoId,
            usuario_id: alcance.usuario_id,
            archivo_key: clave,
            estado: 'validando',
            filas_total: lectura.ok ? lectura.filas.length : 0,
            politica_repetidas: 'omitir',
          },
          select: SELECCION_IMPORTACION,
        });
        if (lectura.ok) return importacion;
        // CP-BAN-07: el archivo no es la plantilla. Queda registrado en «fallida» (validando → fallida).
        return this.cambiarEstado(tx, importacion, 'fallida');
      });
    } catch (error) {
      await this.borrarArchivo(clave);
      if (claveIdempotencia !== undefined && esViolacionUnica(error)) {
        // Dos subidas con la misma clave a la vez: responde la que quedó guardada.
        const otra = await this.bd.conAlcance(alcance, (tx) => this.leer(tx, id));
        if (otra !== null) return this.porClave(alcance, otra, bancoId);
      }
      throw error;
    }
    if (!lectura.ok) throw errorArchivo(lectura.mensaje);

    // #149: se encola ya confirmada. Si encolar falla, se borra la importación y su archivo (#141).
    await encolarTrasConfirmar(
      () =>
        this.colas.encolar(TEMA_IMPORTACION_BANCO, { id } satisfies CargaImportacionBanco, {
          claveIdempotencia: id,
        }),
      () => this.descartar(alcance, id, clave),
      this.logger,
      `la validación de la importación de banco ${id}`,
    );
    return this.respuesta(creada, []);
  }

  /** GET /importaciones/{id}: vista previa con totales y filas (RN-BAN-09, RN-BAN-10). */
  async obtener(alcance: AlcanceSolicitud, id: string): Promise<ImportacionBancoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const importacion = await this.gestionable(tx, alcance, id);
      return this.respuesta(importacion, await this.filas(tx, id));
    });
  }

  /**
   * POST /importaciones/{id}/confirmar (RN-BAN-09): importa las filas válidas y, según la política,
   * omite o reemplaza las repetidas. Reemplazar deja la original en borrado lógico y crea la nueva,
   * así los intentos rendidos no cambian (RN-BAN-06, P-88 punto 7). Todo en una transacción.
   */
  async confirmar(
    alcance: AlcanceSolicitud,
    id: string,
    politica: PoliticaRepetidas,
    ip: string | null,
  ): Promise<ImportacionBancoRespuesta> {
    return this.bd.conAlcance(
      alcance,
      async (tx) => {
        const importacion = await this.gestionable(tx, alcance, id);
        const lista = await this.cambiarEstado(tx, importacion, 'importada', {
          politica_repetidas: politica,
        });
        const filas = await tx.importacionFila.findMany({
          where: { importacion_id: id, estado: { in: ['valida', 'repetida'] } },
          select: { nro_fila: true, datos: true },
          orderBy: { nro_fila: 'asc' },
        });
        const preguntas = filas.flatMap((f) => {
          const r = validarFilaBanco(datosDeFila(f.datos));
          return r.ok ? [r.pregunta] : [];
        });
        const bancoId = importacion.banco_id;
        const existentes = await preguntasDelBanco(tx, bancoId);
        const claves = await clavesDeEnunciados(
          tx,
          preguntas.map((p) => p.enunciado),
        );
        const reemplazar: string[] = [];
        const nuevas: { id: string; p: (typeof preguntas)[number] }[] = [];
        let omitidas = 0;
        preguntas.forEach((p, i) => {
          const original = existentes.get(claves[i] ?? '');
          if (original !== undefined) {
            if (politica === 'omitir') {
              omitidas += 1;
              return;
            }
            reemplazar.push(original);
          }
          nuevas.push({ id: randomUUID(), p });
        });
        if (reemplazar.length > 0) {
          await tx.pregunta.updateMany({
            where: { id: { in: reemplazar }, banco_id: bancoId, eliminado_en: null },
            data: { eliminado_en: new Date() },
          });
        }
        await tx.pregunta.createMany({
          data: nuevas.map(({ id: preguntaId, p }) => ({
            id: preguntaId,
            banco_id: bancoId,
            tipo: p.tipo,
            dificultad: p.dificultad,
            enunciado: p.enunciado,
            retroalimentacion: p.retroalimentacion,
            origen: 'importacion' as const,
            importacion_id: id,
          })),
        });
        await tx.alternativa.createMany({
          data: nuevas.flatMap(({ id: preguntaId, p }) =>
            p.alternativas.map((a) => ({ pregunta_id: preguntaId, ...a })),
          ),
        });
        const resumen = {
          importadas: nuevas.length,
          reemplazadas: reemplazar.length,
          omitidas,
        };
        // RN-SEG-12: las importaciones quedan auditadas (accion banco.importar, 03 §4.15).
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: importacion.banco.empresa_id,
          accion: 'banco.importar',
          entidad: 'importacion_banco',
          entidad_id: id,
          despues: {
            banco_id: bancoId,
            politica_repetidas: politica,
            filas_total: importacion.filas_total,
            filas_error: importacion.filas_error,
            ...resumen,
          },
          ip,
        });
        const confirmada = this.respuesta(lista, await this.filas(tx, id));
        confirmada.resumen = resumen;
        return confirmada;
      },
      { timeout: 60_000 },
    );
  }

  /** POST /importaciones/{id}/cancelar: lista → cancelada (#159); otra transición, 409. */
  async cancelar(alcance: AlcanceSolicitud, id: string): Promise<ImportacionBancoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      const importacion = await this.gestionable(tx, alcance, id);
      const cancelada = await this.cambiarEstado(tx, importacion, 'cancelada');
      return this.respuesta(cancelada, await this.filas(tx, id));
    });
  }

  /** GET /importaciones/{id}/errores.xlsx: las filas con error y la columna «Error» (RN-BAN-11). */
  async excelErrores(alcance: AlcanceSolicitud, id: string): Promise<Buffer> {
    const filas = await this.bd.conAlcance(alcance, async (tx) => {
      await this.gestionable(tx, alcance, id);
      return tx.importacionFila.findMany({
        where: { importacion_id: id, estado: 'error' },
        select: { datos: true, errores: true },
        orderBy: { nro_fila: 'asc' },
      });
    });
    return generarExcelErrores(
      filas.map((f) => ({
        datos: datosDeFila(f.datos),
        error: motivoFila(erroresDeFila(f.errores)),
      })),
    );
  }

  /**
   * Validación por fila en cola (RN-BAN-10, JOB): guarda cada fila como válida, repetida (el
   * enunciado ya está en el banco, RN-BAN-05) o con error (columna y motivo), y pasa la importación
   * a «lista». Si el archivo ya no se puede leer, a «fallida». Un error inesperado se reintenta; en la
   * última entrega la importación queda «fallida» para que no se quede «validando».
   */
  async procesar(
    { id }: CargaImportacionBanco,
    meta: Pick<MetadatosTrabajo, 'intento'> = { intento: ENTREGAS_IMPORTACION_BANCO },
  ): Promise<void> {
    const importacion = await this.bd.conSistema((tx) => this.leer(tx, id));
    if (importacion?.estado !== 'validando') return;
    const contexto = contextoDelBanco(importacion.banco, importacion.usuario_id);
    try {
      const contenido = await this.archivos.leer(importacion.archivo_key);
      const lectura = contenido === null ? null : await leerPlantillaBanco(contenido);
      if (lectura === null || !lectura.ok) {
        await this.bd.conContexto(contexto, (tx) => this.cambiarEstado(tx, importacion, 'fallida'));
        return;
      }
      await this.bd.conContexto(
        contexto,
        async (tx) => {
          const existentes = await preguntasDelBanco(tx, importacion.banco_id);
          const validaciones = lectura.filas.map((f) => validarFilaBanco(f));
          const claves = await clavesDeEnunciados(
            tx,
            lectura.filas.map((f) => f.enunciado.trim()),
          );
          const primeraFila = new Map<string, number>();
          const filas = lectura.filas.map((f, i) => {
            const v = validaciones[i];
            const clave = claves[i] ?? '';
            const errores: ErrorFila[] = v !== undefined && !v.ok ? [...v.errores] : [];
            let estado: 'valida' | 'repetida' | 'error' = errores.length > 0 ? 'error' : 'valida';
            if (estado === 'valida') {
              const anterior = primeraFila.get(clave);
              if (anterior !== undefined) {
                errores.push({
                  columna: 'C',
                  codigo: 'RN-BAN-10',
                  mensaje: MOTIVOS_FILA.repetidaEnArchivo(anterior),
                });
                estado = 'error';
              } else {
                primeraFila.set(clave, f.fila);
                if (existentes.has(clave)) estado = 'repetida';
              }
            }
            const { fila, ...datos } = f;
            return { nro_fila: fila, datos, estado, errores };
          });
          await tx.importacionFila.deleteMany({ where: { importacion_id: id } });
          await tx.importacionFila.createMany({
            data: filas.map((f) => ({
              importacion_id: id,
              nro_fila: f.nro_fila,
              datos: { ...f.datos },
              estado: f.estado,
              errores:
                f.errores.length > 0
                  ? f.errores.map((e) => ({
                      columna: e.columna,
                      codigo: e.codigo,
                      mensaje: e.mensaje,
                    }))
                  : undefined,
            })),
          });
          await this.cambiarEstado(tx, importacion, 'lista', {
            filas_total: filas.length,
            filas_validas: filas.filter((f) => f.estado === 'valida').length,
            filas_repetidas: filas.filter((f) => f.estado === 'repetida').length,
            filas_error: filas.filter((f) => f.estado === 'error').length,
          });
        },
        { timeout: 60_000 },
      );
    } catch (error) {
      this.logger.error(
        `La validación de la importación de banco ${id} falló (entrega ${meta.intento}).`,
        error instanceof Error ? error.stack : String(error),
      );
      if (meta.intento < ENTREGAS_IMPORTACION_BANCO) throw error;
      await this.bd
        .conContexto(contexto, (tx) => this.cambiarEstado(tx, importacion, 'fallida'))
        .catch(() => undefined);
    }
  }

  // ── Apoyo ────────────────────────────────────────────────────────────────

  private leer(tx: TransaccionPrisma, id: string): Promise<ImportacionLeida | null> {
    return tx.importacionBanco.findFirst({ where: { id }, select: SELECCION_IMPORTACION });
  }

  /** La importación existe, la RLS la deja ver y su banco es gestionable (RN-BAN-01). */
  private async gestionable(
    tx: TransaccionPrisma,
    alcance: AlcanceSolicitud,
    id: string,
  ): Promise<ImportacionLeida> {
    const importacion = await this.leer(tx, id);
    if (importacion === null) throw noEncontrado();
    exigirBancoGestionable(alcance, importacion.banco);
    return importacion;
  }

  /** Repetir una Idempotency-Key devuelve la misma importación (P-88, punto 8). */
  private async porClave(
    alcance: AlcanceSolicitud,
    importacion: ImportacionLeida,
    bancoId: string,
  ): Promise<ImportacionBancoRespuesta> {
    if (importacion.banco_id !== bancoId || importacion.usuario_id !== alcance.usuario_id) {
      throw conflicto(MENSAJE_CLAVE_USADA);
    }
    if (importacion.estado === 'fallida') throw errorArchivo(MENSAJES_BANCO.noEsPlantilla);
    return this.bd.conAlcance(alcance, async (tx) =>
      this.respuesta(importacion, await this.filas(tx, importacion.id)),
    );
  }

  /**
   * Cambia el estado según 08 (si no, 409 TRANSICION_INVALIDA). El `where` con el estado leído
   * bloquea la fila: si otra transacción la cambió antes, también responde 409.
   */
  private async cambiarEstado(
    tx: TransaccionPrisma,
    importacion: ImportacionLeida,
    a: EstadoImportacion,
    datos: CambiosImportacion = {},
  ): Promise<ImportacionLeida> {
    const r = transicionImportacion(importacion.estado, a);
    if (!r.ok) throw errorDeRegla(r.error);
    const { count } = await tx.importacionBanco.updateMany({
      where: { id: importacion.id, estado: importacion.estado },
      data: { ...datos, estado: a },
    });
    if (count === 0) {
      throw errorDeRegla({
        regla: '08',
        codigo: 'TRANSICION_INVALIDA',
        mensaje: MENSAJE_TRANSICION_IMPORTACION,
      });
    }
    const actual = await this.leer(tx, importacion.id);
    if (actual === null) throw noEncontrado();
    return actual;
  }

  private async filas(tx: TransaccionPrisma, id: string): Promise<FilaImportacionRespuesta[]> {
    const filas = await tx.importacionFila.findMany({
      where: { importacion_id: id },
      select: { nro_fila: true, estado: true, datos: true, errores: true },
      orderBy: { nro_fila: 'asc' },
    });
    return filas.map((f) => {
      const datos = datosDeFila(f.datos);
      const errores = erroresDeFila(f.errores);
      return {
        nro_fila: f.nro_fila,
        estado: f.estado,
        enunciado: datos.enunciado,
        tipo: datos.tipo,
        errores,
        motivo: errores.length > 0 ? motivoFila(errores) : null,
      };
    });
  }

  private respuesta(
    i: ImportacionLeida,
    filas: FilaImportacionRespuesta[],
  ): ImportacionBancoRespuesta {
    return {
      id: i.id,
      banco_id: i.banco_id,
      estado: i.estado,
      archivo: nombreDeClave(i.archivo_key),
      filas_total: i.filas_total,
      filas_validas: i.filas_validas,
      filas_error: i.filas_error,
      filas_repetidas: i.filas_repetidas,
      politica_repetidas: i.politica_repetidas,
      mensaje: i.estado === 'fallida' ? MENSAJES_BANCO.noEsPlantilla : null,
      creado_en: i.creado_en.toISOString(),
      filas,
    };
  }

  /** Compensación de `iniciar` si no se pudo encolar: borra la importación y su archivo (#141, #149). */
  private async descartar(alcance: AlcanceSolicitud, id: string, clave: string): Promise<void> {
    await this.bd.conAlcance(alcance, (tx) =>
      tx.importacionBanco.deleteMany({ where: { id, estado: 'validando' } }),
    );
    await this.borrarArchivo(clave);
  }

  private async borrarArchivo(clave: string): Promise<void> {
    try {
      await this.archivos.eliminar(clave);
    } catch (error) {
      this.logger.error(
        `No se pudo borrar el archivo ${clave} de una importación de banco no guardada.`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
