import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { registrarAuditoria } from '@novit/db';
import {
  EXTENSION_LOGO,
  LIMITES_LOGO,
  leerDimensionesImagen,
  leerPaqueteScorm,
  MENSAJES_SCORM,
  MIMES,
  normalizarRuta,
  RECURSO_TIPO_DE,
  type TipoSubida,
  validarArchivo,
  validarLogoContenido,
  validarLogoDeclarado,
} from '@novit/reglas';
import JSZip from 'jszip';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { encolarTrasConfirmar } from '../../comun/encolar-tras-confirmar.js';
import { conflicto, errorDeRegla, errorValidacion } from '../../comun/errores-negocio.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../../infraestructura/archivos/almacen-archivos.js';
import { CONSUMIDORES_VERCEL } from '../../infraestructura/colas/consumidores-vercel.js';
import {
  type MetadatosTrabajo,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../../infraestructura/colas/servicio-colas.js';
import { noEncontrado } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { empresaDestino, exigirEmpresa } from '../../comun/empresa-destino.js';
import { esClaveLogo, prefijoLogo } from '../../organizacion/logo-empresa.js';
import {
  cursoParaEditar,
  INCLUIR_RECURSO,
  recursoParaEditar,
  type RecursoEnEdicion,
  respuestaRecurso,
} from './apoyo.js';
import {
  claveArchivoPaquete,
  FIRMA_CONTENIDO_SCORM,
  type FirmaContenidoScorm,
  tipoDeArchivo,
} from './contenido-scorm.js';
import type {
  CrearSubtituloDto,
  PedirSubidaDto,
  RecursoRespuesta,
  SubidaRespuesta,
  SubtituloRespuesta,
} from './cursos-gestion.dto.js';
import { SUBIDAS_FIRMADAS, type SubidasFirmadas } from './subidas-firmadas.js';
import { TRANSCODIFICADOR, type Transcodificador } from './transcodificador.js';

/** Temas de cola de los cursos (vercel.json y CONSUMIDORES_VERCEL, #141). */
export const TEMA_SCORM = 'cursos-scorm';
export const TEMA_TRANSCODIFICACION = 'cursos-transcodificacion';

interface CargaScorm {
  paquete_id: string;
}
interface CargaTranscodificacion {
  recurso_id: string;
}

const MB = 1024 * 1024;
/**
 * Protección contra ZIP «bomba» (M1 de #94, T-19 #184). Cada archivo se descomprime por partes y se
 * corta en cuanto pasa de un límite, sin inflarlo entero en memoria:
 * - cantidad de archivos;
 * - bytes de un archivo (el ZIP pesa hasta 500 MB, RN-CUR-06) y del manifiesto;
 * - bytes de todo el paquete: 2 GB, y no más de 100 veces lo que pesa el ZIP (razón de compresión),
 *   con un mínimo de 10 MB para los paquetes pequeños.
 */
export const LIMITES_ZIP_SCORM = {
  archivos: 10_000,
  porArchivo: 500 * MB,
  manifiesto: 5 * MB,
  total: 2 * 1024 * MB,
  razon: 100,
  minimoTotal: 10 * MB,
} as const;

/** Entregas del procesamiento SCORM; en la última, el paquete pasa a «error» (M2 de #94). */
export const ENTREGAS_SCORM =
  CONSUMIDORES_VERCEL.find((c) => c.tema === TEMA_SCORM)?.entregasMaximas ?? 3;

/** El ZIP no se pudo leer o descomprimir: no sirve reintentarlo. */
class ZipDanado extends Error {}

/** `internalStream` de JSZip: existe en su API pública, pero sus tipos no lo declaran. */
type EntradaConFlujo = JSZip.JSZipObject & {
  internalStream(tipo: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>;
};

/**
 * Lee una entrada del ZIP por partes (stream de JSZip). Devuelve `null` si pasa de `maximo` bytes:
 * detiene la descompresión y descarta lo leído. Si el contenido está dañado, rechaza con
 * `ZipDanado`.
 */
function leerEntrada(f: JSZip.JSZipObject, maximo: number): Promise<Buffer | null> {
  return new Promise((resolver, rechazar) => {
    const partes: Uint8Array[] = [];
    let bytes = 0;
    let terminado = false;
    const flujo = (f as EntradaConFlujo).internalStream('uint8array');
    flujo
      .on('data', (parte) => {
        if (terminado) return;
        bytes += parte.length;
        if (bytes > maximo) {
          terminado = true;
          flujo.pause();
          partes.length = 0;
          resolver(null);
          return;
        }
        partes.push(parte);
      })
      .on('error', () => {
        if (terminado) return;
        terminado = true;
        rechazar(new ZipDanado());
      })
      .on('end', () => {
        if (terminado) return;
        terminado = true;
        resolver(Buffer.concat(partes, bytes));
      })
      .resume();
  });
}

/** Propuestos en la pregunta de HU-A03. */
export const MENSAJES_RECURSOS = {
  sinSubir: 'El archivo aún no se subió. Vuelve a intentarlo.',
  noCoincide: 'El contenido del archivo no corresponde a su tipo.',
  scormNoEsZip: 'Elige un paquete SCORM (archivo ZIP).',
  scormDescomprimido: 'El paquete es demasiado grande al descomprimirlo.',
  subtituloDuplicado: 'Ya hay subtítulos en ese idioma para este video.',
  subtituloFormato: 'El archivo de subtítulos debe ser WebVTT (.vtt).',
  subtituloSoloVideo: 'Los subtítulos son solo para videos.',
  scormEncolar: 'No se pudo procesar el paquete. Vuelve a intentarlo.',
} as const;

/** Nombre de archivo apto para una clave del almacenamiento (sin tildes ni espacios). */
function nombreSeguro(nombre: string): string {
  const limpio = nombre
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(-120);
  return limpio === '' ? 'archivo' : limpio;
}

/** Firma de los primeros bytes según el tipo de recurso. */
function coincideFirma(tipo: string, mime: string, b: Buffer): boolean {
  const ascii = (i: number, n: number) => b.subarray(i, i + n).toString('latin1');
  if (tipo === 'pdf' || mime === 'application/pdf') return ascii(0, 5) === '%PDF-';
  if (tipo === 'imagen') {
    if (mime === 'image/gif') return ascii(0, 4) === 'GIF8';
    return leerDimensionesImagen(b) !== null;
  }
  return true;
}

/**
 * Archivos de los cursos (07 §4): subida directa con URL firmada (`POST /recursos/subidas`) y
 * confirmación (`POST /recursos/{id}/confirmar`) con los límites de RN-CUR-06; paquetes SCORM
 * (`POST /scorm`, RN-CUR-10) procesados en cola; subtítulos de los videos (propuesta de P-81, #159)
 * y transcodificación a HLS en cola (RN-CUR-07, pendiente de #161).
 */
@Injectable()
export class RecursosService implements OnModuleInit {
  private readonly logger = new Logger(RecursosService.name);

  constructor(
    private readonly bd: BaseDatos,
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(SUBIDAS_FIRMADAS) private readonly subidas: SubidasFirmadas,
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(TRANSCODIFICADOR) private readonly transcodificador: Transcodificador,
    @Inject(FIRMA_CONTENIDO_SCORM) private readonly firmaScorm: FirmaContenidoScorm,
  ) {}

  onModuleInit(): void {
    this.colas.registrarProcesador<CargaScorm>(TEMA_SCORM, (c, meta) =>
      this.procesarScorm(c.paquete_id, meta),
    );
    this.colas.registrarProcesador<CargaTranscodificacion>(TEMA_TRANSCODIFICACION, (c) =>
      this.transcodificar(c.recurso_id),
    );
  }

  private vista = (p: { id: string; punto_entrada: string }) =>
    this.firmaScorm.url(p.id, p.punto_entrada);

  // ── Subida ────────────────────────────────────────────────────────────────

  /**
   * POST /recursos/subidas (RN-CUR-06, RN-CUR-03): valida el tipo y el tamaño declarados, registra
   * el recurso y firma la subida directa al almacenamiento. 413 si pasa del máximo.
   */
  async pedirSubida(alcance: AlcanceSolicitud, dto: PedirSubidaDto): Promise<SubidaRespuesta> {
    const tipoSubida = dto.tipo;
    if (tipoSubida === 'logo') return this.pedirSubidaLogo(alcance, dto);
    const cursoId = dto.curso_id ?? '';
    const r = validarArchivo({ tipo: tipoSubida, mime: dto.mime, bytes: dto.bytes });
    if (!r.ok) throw errorDeRegla(r.error, 'archivo');
    const mime = dto.mime.trim().toLowerCase();
    return this.bd.conAlcance(alcance, async (tx) => {
      const curso = await cursoParaEditar(tx, alcance, cursoId);
      const clave = `cursos/${curso.id}/${randomUUID()}/${nombreSeguro(dto.nombre)}`;
      const recurso = await tx.recurso.create({
        data: {
          empresa_id: curso.empresa_id,
          tipo: RECURSO_TIPO_DE[tipoSubida],
          s3_key: clave,
          nombre: dto.nombre.trim().slice(0, 200) || 'archivo',
          mime,
          bytes: BigInt(dto.bytes),
        },
        include: INCLUIR_RECURSO,
      });
      return {
        recurso: respuestaRecurso(recurso),
        subida: await this.subidas.firmar(clave, mime, dto.bytes),
      };
    });
  }

  /**
   * POST /recursos/subidas con tipo «logo» (HU-A13 #83, RN-ORG-07, P-117 #216): PNG, JPG o WebP de
   * hasta 1 MB (422). La clave va en la carpeta de logos de la empresa y lleva la extensión del tipo
   * declarado; al confirmar se revisa el tipo real y las dimensiones. El admin_empresa sube el de su
   * empresa; el superadmin indica empresa_id.
   */
  private async pedirSubidaLogo(
    alcance: AlcanceSolicitud,
    dto: PedirSubidaDto,
  ): Promise<SubidaRespuesta> {
    const r = validarLogoDeclarado({ mime: dto.mime, bytes: dto.bytes });
    if (!r.ok) throw errorDeRegla(r.error, 'archivo');
    const mime = r.valor;
    const empresaId = empresaDestino(alcance, dto.empresa_id);
    return this.bd.conAlcance(alcance, async (tx) => {
      await exigirEmpresa(tx, empresaId);
      const clave = `${prefijoLogo(empresaId)}${randomUUID()}.${EXTENSION_LOGO[mime]}`;
      const recurso = await tx.recurso.create({
        data: {
          empresa_id: empresaId,
          tipo: 'imagen',
          s3_key: clave,
          nombre: dto.nombre.trim().slice(0, 200) || 'logo',
          mime,
          bytes: BigInt(dto.bytes),
        },
        include: INCLUIR_RECURSO,
      });
      return {
        recurso: respuestaRecurso(recurso),
        subida: await this.subidas.firmar(clave, mime, dto.bytes),
      };
    });
  }

  /**
   * POST /recursos/{id}/confirmar: revisa lo que llegó al almacenamiento (que exista, su tamaño
   * real y la firma de los primeros bytes en imágenes y PDF). Si no cumple, borra el archivo y el
   * recurso y responde 413 o 422. Los videos pasan a la cola de transcodificación (RN-CUR-07).
   */
  async confirmar(alcance: AlcanceSolicitud, id: string): Promise<RecursoRespuesta> {
    const recurso = await this.bd.conAlcance(alcance, (tx) => recursoParaEditar(tx, alcance, id));
    const bytes = await this.subidas.tamano(recurso.s3_key);
    if (bytes === null) {
      throw errorValidacion([
        { campo: 'archivo', codigo: 'RN-CUR-06', mensaje: MENSAJES_RECURSOS.sinSubir },
      ]);
    }
    if (esClaveLogo(recurso.s3_key)) return this.confirmarLogo(alcance, recurso, bytes);
    const tipo = this.tipoSubida(recurso.tipo, recurso.mime);
    const limite = validarArchivo({ tipo, mime: recurso.mime, bytes });
    let falla = limite.ok ? null : errorDeRegla(limite.error, 'archivo');
    if (falla === null && (recurso.tipo === 'imagen' || recurso.tipo === 'pdf')) {
      const contenido = await this.almacen.leer(recurso.s3_key);
      if (contenido === null || !coincideFirma(recurso.tipo, recurso.mime, contenido)) {
        falla = errorValidacion([
          { campo: 'archivo', codigo: 'RN-CUR-06', mensaje: MENSAJES_RECURSOS.noCoincide },
        ]);
      }
    }
    if (falla !== null) {
      await this.descartar(alcance, recurso.id, recurso.s3_key);
      throw falla;
    }
    const actualizado = await this.bd.conAlcance(alcance, (tx) =>
      tx.recurso.update({
        where: { id },
        data: { bytes: BigInt(bytes) },
        include: INCLUIR_RECURSO,
      }),
    );
    if (recurso.tipo === 'video') {
      // B5 de #94: si no se puede encolar, se deshace la confirmación (el recurso y su archivo, si
      // nada lo usa todavía) para que no quede un video que nunca se transcodifica (#149).
      await encolarTrasConfirmar(
        () =>
          this.colas.encolar(
            TEMA_TRANSCODIFICACION,
            { recurso_id: id } satisfies CargaTranscodificacion,
            { claveIdempotencia: `transcodificar-${id}` },
          ),
        async () => {
          await this.bd.conAlcance(alcance, (tx) => tx.recurso.delete({ where: { id } }));
          await this.almacen.eliminar(recurso.s3_key);
        },
        this.logger,
        `la transcodificación del video ${id}`,
      );
    }
    return respuestaRecurso(actualizado, this.vista);
  }

  /**
   * Confirmación del logo (RN-ORG-07, P-117): tipo real por la cabecera (un SVG o un PDF con nombre
   * .png no pasa), hasta 1 MB y de 64 a 2,000 px por lado. Si no cumple se borra y responde 422.
   */
  private async confirmarLogo(
    alcance: AlcanceSolicitud,
    recurso: RecursoEnEdicion,
    bytes: number,
  ): Promise<RecursoRespuesta> {
    const contenido = bytes > LIMITES_LOGO.bytes ? null : await this.almacen.leer(recurso.s3_key);
    const r =
      contenido === null
        ? validarLogoDeclarado({ mime: recurso.mime, bytes })
        : validarLogoContenido(contenido, recurso.mime);
    if (!r.ok || contenido === null) {
      await this.descartar(alcance, recurso.id, recurso.s3_key);
      throw errorDeRegla(
        r.ok
          ? { regla: 'RN-CUR-06', codigo: 'VALIDACION', mensaje: MENSAJES_RECURSOS.sinSubir }
          : r.error,
        'archivo',
      );
    }
    const actualizado = await this.bd.conAlcance(alcance, (tx) =>
      tx.recurso.update({
        where: { id: recurso.id },
        data: { bytes: BigInt(bytes) },
        include: INCLUIR_RECURSO,
      }),
    );
    return respuestaRecurso(actualizado);
  }

  /** Tipo de subida con el que se mide un recurso ya creado (portada e imagen comparten 5 MB). */
  private tipoSubida(tipo: string, mime: string): TipoSubida {
    if (tipo === 'otro') return MIMES.presentacion.includes(mime) ? 'presentacion' : 'otro';
    return tipo as TipoSubida;
  }

  /** Borra un recurso que no pasó la confirmación, si nada lo usa todavía. */
  private async descartar(alcance: AlcanceSolicitud, id: string, clave: string): Promise<void> {
    await this.almacen.eliminar(clave).catch(() => undefined);
    await this.bd
      .conAlcance(alcance, (tx) => tx.recurso.delete({ where: { id } }))
      .catch(() => undefined);
  }

  /** GET /recursos/{id} (propuesto): estado del archivo y de su paquete SCORM para el editor. */
  async leer(alcance: AlcanceSolicitud, id: string): Promise<RecursoRespuesta> {
    return this.bd.conAlcance(alcance, async (tx) => {
      await recursoParaEditar(tx, alcance, id);
      return respuestaRecurso(
        await tx.recurso.findUniqueOrThrow({ where: { id }, include: INCLUIR_RECURSO }),
        this.vista,
      );
    });
  }

  // ── SCORM (RN-CUR-10) ─────────────────────────────────────────────────────

  /**
   * POST /scorm: registra el ZIP ya subido como paquete en «procesando» y lo procesa en cola. El
   * modelo exige versión y punto de entrada: mientras procesa quedan provisionales y la respuesta
   * los muestra nulos.
   */
  async registrarScorm(alcance: AlcanceSolicitud, recursoId: string): Promise<RecursoRespuesta> {
    const paqueteId = await this.bd.conAlcance(alcance, async (tx) => {
      const r = await recursoParaEditar(tx, alcance, recursoId);
      if (r.tipo !== 'scorm') {
        throw errorValidacion([
          { campo: 'recurso_id', codigo: 'RN-CUR-10', mensaje: MENSAJES_RECURSOS.scormNoEsZip },
        ]);
      }
      if ((await this.subidas.tamano(r.s3_key)) === null) {
        throw errorValidacion([
          { campo: 'recurso_id', codigo: 'RN-CUR-06', mensaje: MENSAJES_RECURSOS.sinSubir },
        ]);
      }
      const p = await tx.paqueteScorm.create({
        data: { recurso_id: r.id, version_scorm: 'v1_2', punto_entrada: '', estado: 'procesando' },
      });
      return p.id;
    });
    await encolarTrasConfirmar(
      () =>
        this.colas.encolar(TEMA_SCORM, { paquete_id: paqueteId } satisfies CargaScorm, {
          claveIdempotencia: paqueteId,
        }),
      () =>
        this.bd
          .conSistema((tx) =>
            tx.paqueteScorm.update({
              where: { id: paqueteId },
              data: { estado: 'error', error: MENSAJES_RECURSOS.scormEncolar },
            }),
          )
          .then(() => undefined),
      this.logger,
      `el paquete SCORM ${paqueteId}`,
    );
    return this.bd.conAlcance(alcance, async (tx) =>
      respuestaRecurso(
        await tx.recurso.findUniqueOrThrow({ where: { id: recursoId }, include: INCLUIR_RECURSO }),
        this.vista,
      ),
    );
  }

  /**
   * Procesa el paquete (cola): lee el ZIP, valida imsmanifest.xml (versión y punto de entrada) y
   * deja los archivos en `scorm/<paquete>/…`. Sin manifiesto, xAPI, ZIP dañado o demasiado grande al
   * descomprimirlo: estado «error» con el motivo (CP-CUR-14). Si falla otra cosa (el almacenamiento,
   * la base), la cola lo reintenta; en la última entrega queda en «error» y no en «procesando» para
   * siempre (M2 de #94). Idempotente: si ya no está «procesando», no hace nada.
   */
  async procesarScorm(
    paqueteId: string,
    meta: Pick<MetadatosTrabajo, 'intento'> = { intento: ENTREGAS_SCORM },
  ): Promise<void> {
    const paquete = await this.bd.conSistema((tx) =>
      tx.paqueteScorm.findUnique({ where: { id: paqueteId }, include: { recurso: true } }),
    );
    if (paquete?.estado !== 'procesando') return;
    let resultado: Awaited<ReturnType<RecursosService['leerZip']>>;
    try {
      resultado = await this.leerZip(paquete.recurso.s3_key, paqueteId);
    } catch (error) {
      this.logger.error(
        `No se pudo procesar el paquete SCORM ${paqueteId} (entrega ${String(meta.intento)} de ${String(ENTREGAS_SCORM)}).`,
        error instanceof Error ? error.stack : String(error),
      );
      if (meta.intento < ENTREGAS_SCORM) throw error;
      resultado = { ok: false, error: MENSAJES_RECURSOS.scormEncolar };
    }
    await this.bd.conSistema((tx) =>
      tx.paqueteScorm.update({
        where: { id: paqueteId },
        data: resultado.ok
          ? {
              estado: 'listo',
              version_scorm: resultado.version === '1.2' ? 'v1_2' : 'v2004',
              punto_entrada: resultado.punto_entrada,
              error: null,
            }
          : { estado: 'error', error: resultado.error },
      }),
    );
  }

  private async leerZip(
    clave: string,
    paqueteId: string,
  ): Promise<
    { ok: true; version: '1.2' | '2004'; punto_entrada: string } | { ok: false; error: string }
  > {
    const contenido = await this.almacen.leer(clave);
    if (contenido === null) return { ok: false, error: MENSAJES_RECURSOS.sinSubir };
    const grande = { ok: false, error: MENSAJES_RECURSOS.scormDescomprimido } as const;
    const danado = { ok: false, error: MENSAJES_SCORM.zipInvalido } as const;
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(contenido);
    } catch {
      return danado;
    }
    const archivos = Object.values(zip.files).filter((f) => !f.dir);
    const L = LIMITES_ZIP_SCORM;
    if (archivos.length > L.archivos) return grande;
    const limiteTotal = Math.min(L.total, Math.max(L.minimoTotal, contenido.length * L.razon));
    try {
      const manifiesto = archivos.find((f) => f.name.toLowerCase() === 'imsmanifest.xml');
      const xml =
        manifiesto === undefined
          ? null
          : await leerEntrada(manifiesto, Math.min(L.manifiesto, limiteTotal));
      if (manifiesto !== undefined && xml === null) return grande;
      const leido = leerPaqueteScorm(
        archivos.map((f) => f.name),
        xml === null ? null : xml.toString('utf8'),
      );
      if (!leido.ok) return { ok: false, error: leido.error.mensaje };
      let total = 0;
      for (const f of archivos) {
        const ruta = normalizarRuta(f.name);
        if (ruta === '') continue;
        const datos = await leerEntrada(f, Math.min(L.porArchivo, limiteTotal - total));
        if (datos === null) return grande;
        total += datos.length;
        await this.almacen.guardar(
          claveArchivoPaquete(paqueteId, ruta),
          datos,
          tipoDeArchivo(ruta),
        );
      }
      return { ok: true, ...leido.valor };
    } catch (error) {
      if (error instanceof ZipDanado) return danado;
      throw error;
    }
  }

  // ── Transcodificación (RN-CUR-07, #161) ───────────────────────────────────

  async transcodificar(recursoId: string): Promise<void> {
    const r = await this.bd.conSistema((tx) => tx.recurso.findUnique({ where: { id: recursoId } }));
    if (r?.tipo !== 'video') return;
    const resultado = await this.transcodificador.transcodificar({
      recurso_id: r.id,
      clave: r.s3_key,
      mime: r.mime,
    });
    this.logger.log(`Video ${r.id}: calidades ${resultado.calidades.join(', ')}.`);
  }

  // ── Subtítulos (propuesta de P-81, #159) ──────────────────────────────────

  /** POST /recursos/{id}/subtitulos: un WebVTT por idioma, con transcripción opcional. */
  async crearSubtitulo(
    alcance: AlcanceSolicitud,
    recursoId: string,
    dto: CrearSubtituloDto,
  ): Promise<SubtituloRespuesta> {
    if (!/^\uFEFF?WEBVTT(?:[ \t][^\r\n]*)?(?:\r?\n|$)/.test(dto.vtt)) {
      throw errorValidacion([
        { campo: 'vtt', codigo: 'RN-CUR-07', mensaje: MENSAJES_RECURSOS.subtituloFormato },
      ]);
    }
    const r = await this.bd.conAlcance(alcance, (tx) => recursoParaEditar(tx, alcance, recursoId));
    if (r.tipo !== 'video') {
      throw errorValidacion([
        { campo: 'recurso_id', codigo: 'P-81', mensaje: MENSAJES_RECURSOS.subtituloSoloVideo },
      ]);
    }
    const clave = `${r.s3_key.replace(/\/[^/]+$/, '')}/subtitulos/${randomUUID()}.vtt`;
    await this.almacen.guardar(clave, Buffer.from(dto.vtt, 'utf8'), 'text/vtt');
    try {
      return await this.bd.conAlcance(alcance, async (tx) => {
        const existe = await tx.subtitulo.count({
          where: { recurso_id: recursoId, idioma: dto.idioma },
        });
        if (existe > 0) throw conflicto(MENSAJES_RECURSOS.subtituloDuplicado);
        const s = await tx.subtitulo.create({
          data: {
            recurso_id: recursoId,
            idioma: dto.idioma,
            vtt_key: clave,
            transcripcion: dto.transcripcion?.trim() || null,
          },
        });
        await registrarAuditoria(tx, {
          usuario_id: alcance.usuario_id,
          empresa_id: r.empresa_id,
          accion: 'subtitulo.crear',
          entidad: 'subtitulo',
          entidad_id: s.id,
          despues: { recurso_id: recursoId, idioma: dto.idioma },
        });
        return { id: s.id, idioma: s.idioma, tiene_transcripcion: s.transcripcion !== null };
      });
    } catch (error) {
      await this.almacen.eliminar(clave).catch(() => undefined);
      throw error;
    }
  }

  /** DELETE /subtitulos/{id}. */
  async eliminarSubtitulo(alcance: AlcanceSolicitud, id: string): Promise<void> {
    const clave = await this.bd.conAlcance(alcance, async (tx) => {
      const s = await tx.subtitulo.findFirst({ where: { id } });
      if (s === null) throw noEncontrado();
      const r = await recursoParaEditar(tx, alcance, s.recurso_id);
      await tx.subtitulo.delete({ where: { id } });
      await registrarAuditoria(tx, {
        usuario_id: alcance.usuario_id,
        empresa_id: r.empresa_id,
        accion: 'subtitulo.eliminar',
        entidad: 'subtitulo',
        entidad_id: id,
        antes: { recurso_id: s.recurso_id, idioma: s.idioma },
      });
      return s.vtt_key;
    });
    await this.almacen.eliminar(clave).catch(() => undefined);
  }
}
