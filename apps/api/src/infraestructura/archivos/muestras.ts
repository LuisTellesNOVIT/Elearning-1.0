import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { esProduccion } from '@novit/db';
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
 * repositorio. En producción nunca hay contenido de muestra (decisión #24).
 */
@Injectable()
export class ArchivosMuestra {
  private readonly logger = new Logger('ArchivosMuestra');
  private readonly listas = new Set<string>();

  constructor(@Inject(ALMACEN_ARCHIVOS) private readonly almacen: AlmacenArchivos) {}

  async asegurar(clave: string): Promise<void> {
    if (!clave.startsWith(PREFIJO_MUESTRA) || this.listas.has(clave)) return;
    if (esProduccion(process.env)) return;
    try {
      if (!(await this.almacen.existe(clave))) {
        const nombre = basename(clave);
        const tipo = TIPOS[nombre.split('.').pop() ?? ''];
        if (tipo === undefined) return;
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
