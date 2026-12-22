import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { esProduccion } from '@novit/db';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../infraestructura/archivos/almacen-archivos.js';

/** Prefijo de las claves de muestra de la semilla (RECURSOS_MUESTRA, `muestra/…`). */
export const PREFIJO_MUESTRA = 'muestra/';

/**
 * Dónde buscar las muestras: `packages/db/muestras` del monorepo (igual desde src y desde dist) y
 * `muestras/` junto a main.js en la función de Vercel, que no lleva el monorepo
 * (scripts/empaquetar-vercel.mjs, T-107 #511).
 */
const CARPETAS_MUESTRAS = [
  resolve(import.meta.dirname, '../../../../packages/db/muestras'),
  resolve(import.meta.dirname, '../muestras'),
];

async function leerMuestra(nombre: string): Promise<Buffer> {
  for (const carpeta of CARPETAS_MUESTRAS) {
    try {
      return await readFile(resolve(carpeta, nombre));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  throw new Error(`No se encontró la muestra «${nombre}».`);
}

const TIPOS: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
};

/**
 * Imágenes de muestra de la semilla de la etapa 4 (T-33 #262, corregido en HU-T09 #87): la práctica
 * con foto de la semilla apunta a `muestra/practica-orden-epp.jpg`, que vive en
 * `packages/db/muestras/`. La semilla no escribe en el almacenamiento (corre con la base, sin la
 * API), así que la primera vez que el feed firma esa clave, fuera de producción, la sube desde el
 * repositorio. En producción nunca hay contenido de muestra (decisión #24).
 */
@Injectable()
export class MuestrasComunidad {
  private readonly logger = new Logger('MuestrasComunidad');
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
        await this.almacen.guardar(clave, contenido, tipo);
      }
      this.listas.add(clave);
    } catch (error) {
      this.logger.warn(`No se pudo preparar la imagen de muestra «${clave}».`, error);
    }
  }
}
