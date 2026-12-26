import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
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
];
const CARPETAS_MUESTRAS = carpetasMuestras(import.meta.dirname);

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

type EntornoMuestras = Pick<Configuracion, 'APP_ENTORNO' | 'WEB_ORIGEN'>;

/**
 * El contenido de muestra no se entrega en producción (decisión #24). Se decide con APP_ENTORNO y no con
 * VERCEL_ENV: el ambiente de pruebas es el despliegue «production» de Vercel (T-52 #366), y por eso
 * ningún video de muestra se veía ahí (T-123 #538).
 */
const muestrasPermitidas = (config: EntornoMuestras) => config.APP_ENTORNO !== 'produccion';

/**
 * URL de un video de muestra en la web, que ya lo publica (`apps/web/public/videos-muestra/`): en la
 * función de Vercel pasaría su límite de tamaño (T-121 #532). Null para cualquier otro archivo.
 */
export function urlWebDeVideo(clave: string, config: EntornoMuestras): string | null {
  if (!/^muestra\/video-(?!muestra\.)[a-z0-9-]+\.mp4$/.test(clave)) return null;
  if (!muestrasPermitidas(config)) return null;
  return new URL(`/videos-muestra/${basename(clave)}`, config.WEB_ORIGEN).href;
}

const TIPOS: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  vtt: 'text/vtt',
  pdf: 'application/pdf',
};

/**
 * Archivos de muestra de la semilla: la foto de la práctica de Comunidades (T-33 #262, HU-T09 #87) y los
 * subtítulos y el PDF de las lecciones (T-112 #519), que viven en `packages/db/muestras/`. La semilla no
 * escribe en el almacenamiento (corre con la base, sin la API), así que la primera vez que se firma una
 * de esas claves, fuera de producción, se sube desde el repositorio. Los videos no: urlWebDeVideo.
 */
@Injectable()
export class ArchivosMuestra {
  private readonly logger = new Logger('ArchivosMuestra');
  private readonly listas = new Set<string>();

  constructor(
    @Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos,
    @Inject(CONFIGURACION) private readonly config: EntornoMuestras,
  ) {}

  /**
   * Texto de una muestra leído del propio despliegue, sin pasar por el almacenamiento: los subtítulos no
   * dependen de que la copia se haya subido (T-163). Null si no es una muestra o no se permite.
   */
  async leer(clave: string): Promise<Buffer | null> {
    if (!clave.startsWith(PREFIJO_MUESTRA) || !muestrasPermitidas(this.config)) return null;
    return leerMuestra(basename(clave));
  }

  async asegurar(clave: string): Promise<void> {
    if (!clave.startsWith(PREFIJO_MUESTRA) || this.listas.has(clave)) return;
    if (!muestrasPermitidas(this.config)) return;
    const nombre = basename(clave);
    const tipo = TIPOS[nombre.split('.').pop() ?? ''];
    if (tipo === undefined) return;
    try {
      if (!(await this.almacen.existe(clave))) {
        const contenido = await leerMuestra(nombre);
        if (contenido === null) this.logger.warn(`No existe la muestra «${nombre}».`);
        else await this.almacen.guardar(clave, contenido, tipo);
      }
      this.listas.add(clave);
    } catch (error) {
      this.logger.warn(`No se pudo preparar la muestra «${clave}».`, error);
    }
  }
}
