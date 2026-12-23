import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { esProduccion } from '@novit/db';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { ALMACEN_ARCHIVOS, type AlmacenArchivos } from './almacen-archivos.js';

/** Prefijo de las claves de muestra de la semilla (RECURSOS_MUESTRA, `muestra/…`). */
export const PREFIJO_MUESTRA = 'muestra/';

/**
 * Dónde buscar las muestras, desde la carpeta de este archivo: `packages/db/muestras` del monorepo
 * (igual desde src y desde dist) y `muestras/` junto a main.js en la función de Vercel, que no lleva el
 * monorepo (scripts/empaquetar-vercel.mjs, T-107 #511).
 */
export const carpetasMuestras = (desde: string): string[] => [
  resolve(desde, '../../../../../packages/db/muestras'),
  resolve(desde, '../../muestras'),
  // La API unida (T-119 #528) corre toda desde main.js.
  resolve(desde, 'muestras'),
  // Los videos viven en la web y no van en la función (T-121 #532); en el monorepo se leen del disco.
  resolve(desde, '../../../../../apps/web/public/muestra/videos'),
];
const CARPETAS_MUESTRAS = carpetasMuestras(import.meta.dirname);

/**
 * URL de un video de muestra en la web, que ya lo publica: la página del curso lo muestra sin subirlo
 * antes ni firmarlo (T-122 #536). Null para cualquier otro archivo y en producción (decisión #24).
 */
export function urlWebDeVideo(
  clave: string,
  config: Pick<Configuracion, 'WEB_ORIGEN'>,
): string | null {
  if (!/^muestra\/video-[a-z0-9-]+\.mp4$/.test(clave) || esProduccion(process.env)) return null;
  return new URL(`/muestra/videos/${basename(clave)}`, config.WEB_ORIGEN).href;
}

async function leerMuestra(nombre: string): Promise<Buffer | null> {
  for (const carpeta of CARPETAS_MUESTRAS) {
    try {
      return await readFile(resolve(carpeta, nombre));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return null;
}

/** Más que lo que tarda un video de 3 MB y menos que la espera del reproductor. */
const ESPERA_VIDEO_MS = 15_000;

const TIPOS: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  mp4: 'video/mp4',
  vtt: 'text/vtt',
  pdf: 'application/pdf',
};

/**
 * Archivos de muestra de la semilla: la foto de la práctica de Comunidades (T-33 #262, HU-T09 #87) y
 * el video, los subtítulos y el PDF de las lecciones (T-112 #519), que viven en
 * `packages/db/muestras/`. La semilla no escribe en el almacenamiento (corre con la base, sin la
 * API), así que la primera vez que se firma una de esas claves, fuera de producción, se sube desde el
 * repositorio. Los videos se traen de la web (`/muestra/videos/`): dentro de la función pasarían su
 * límite de tamaño y harían más lento el arranque (T-121 #532). En producción nunca hay contenido de muestra (decisión #24).
 */
@Injectable()
export class ArchivosMuestra {
  private readonly logger = new Logger('ArchivosMuestra');
  private readonly listas = new Set<string>();

  constructor(
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: Pick<Configuracion, 'WEB_ORIGEN'>,
  ) {}

  /** Un video de muestra publicado por la web, o null si no existe ahí. */
  private async traerVideo(nombre: string): Promise<Buffer | null> {
    const url = new URL(`/muestra/videos/${encodeURIComponent(nombre)}`, this.config.WEB_ORIGEN);
    const r = await fetch(url, { signal: AbortSignal.timeout(ESPERA_VIDEO_MS) });
    if (r.status === 404) return null;
    // Una página de acceso también responde 200: solo vale si es el video.
    if (!r.ok || !r.headers.get('content-type')?.startsWith('video/')) {
      throw new Error(`La web respondió ${r.status} al pedir ${url.pathname}.`);
    }
    return Buffer.from(await r.arrayBuffer());
  }

  async asegurar(clave: string): Promise<void> {
    if (!clave.startsWith(PREFIJO_MUESTRA) || this.listas.has(clave)) return;
    if (esProduccion(process.env)) return;
    try {
      if (!(await this.almacen.existe(clave))) {
        const nombre = basename(clave);
        const tipo = TIPOS[nombre.split('.').pop() ?? ''];
        if (tipo === undefined) return;
        const contenido =
          (await leerMuestra(nombre)) ??
          (tipo === 'video/mp4' ? await this.traerVideo(nombre) : null);
        if (contenido === null) this.logger.warn(`No existe la muestra «${nombre}».`);
        else await this.almacen.guardar(clave, contenido, tipo);
      }
      this.listas.add(clave);
    } catch (error) {
      this.logger.warn(`No se pudo preparar la muestra «${clave}».`, error);
    }
  }
}
