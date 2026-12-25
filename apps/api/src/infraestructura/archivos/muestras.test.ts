import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlmacenArchivos } from './almacen-archivos.js';
import { ArchivosMuestra, carpetasMuestras, urlWebDeVideo } from './muestras.js';

/** Claves y tipo de las muestras de una carpeta del repositorio. */
const archivos = (carpeta: string, extension: string, tipo: string) =>
  readdirSync(resolve(import.meta.dirname, '../../../../..', carpeta))
    .filter((n) => n.endsWith(extension))
    .map((n) => [`muestra/${n}`, tipo] as const);

/** Almacén en memoria: solo lo que usa ArchivosMuestra. */
function almacenDePrueba(APP_ENTORNO: 'pruebas' | 'produccion' = 'pruebas') {
  const guardados = new Map<string, { bytes: number; tipo: string }>();
  const existe = vi.fn((clave: string) => Promise.resolve(guardados.has(clave)));
  const almacen = {
    existe,
    guardar: (clave: string, contenido: Uint8Array, tipo: string) => {
      guardados.set(clave, { bytes: contenido.byteLength, tipo });
      return Promise.resolve();
    },
  } as unknown as AlmacenArchivos;
  return {
    muestras: new ArchivosMuestra(almacen, { APP_ENTORNO, WEB_ORIGEN: 'https://web.prueba' }),
    guardados,
    existe,
  };
}

describe('Archivos de muestra (T-107 #511, T-112 #519, decisión #24)', () => {
  // El ambiente de pruebas es el despliegue «production» de Vercel (T-123 #538).
  beforeEach(() => vi.stubEnv('VERCEL_ENV', 'production'));
  afterEach(() => vi.unstubAllEnvs());

  it('sube los subtítulos y el PDF la primera vez, con su tipo, y no vuelve a consultar', async () => {
    const { muestras, guardados, existe } = almacenDePrueba();
    const tipos = {
      ...Object.fromEntries(archivos('packages/db/muestras', '.vtt', 'text/vtt')),
      'muestra/documento-muestra.pdf': 'application/pdf',
    };
    for (const [clave, tipo] of Object.entries(tipos)) {
      await muestras.asegurar(clave);
      await muestras.asegurar(clave);
      expect(guardados.get(clave)?.tipo, clave).toBe(tipo);
      expect(guardados.get(clave)?.bytes, clave).toBeGreaterThan(0);
    }
    expect(existe).toHaveBeenCalledTimes(Object.keys(tipos).length);
  });

  it('T-163: entrega el texto de cada subtítulo sin depender del almacenamiento; nunca en producción', async () => {
    const { muestras, existe } = almacenDePrueba();
    const claves = archivos('packages/db/muestras', '.vtt', 'text/vtt').map(([clave]) => clave);
    expect(claves.length).toBeGreaterThanOrEqual(44);
    for (const clave of claves) {
      expect((await muestras.leer(clave))?.toString('utf8'), clave).toMatch(/^WEBVTT[\s\S]+-->/);
      expect(await almacenDePrueba('produccion').muestras.leer(clave)).toBeNull();
    }
    expect(await muestras.leer('empresas/1/video.es.vtt')).toBeNull();
    expect(existe).not.toHaveBeenCalled();
  });

  it('la lección usa el video que publica la web, también en el ambiente de pruebas de Vercel (T-123 #538)', () => {
    const config = { APP_ENTORNO: 'pruebas', WEB_ORIGEN: 'https://web.prueba' } as const;
    const videos = archivos('apps/web/public/videos-muestra', '.mp4', 'video/mp4');
    expect(videos).toHaveLength(44);
    for (const [clave] of videos) {
      expect(urlWebDeVideo(clave, config)).toBe(
        clave.replace('muestra/', 'https://web.prueba/videos-muestra/'),
      );
      expect(urlWebDeVideo(clave, { ...config, APP_ENTORNO: 'produccion' })).toBeNull();
    }
    // Sin archivo en la web: el video vacío de la semilla, los de las empresas y los demás tipos.
    for (const clave of [
      'muestra/video-muestra.mp4',
      'empresas/1/video-sst.mp4',
      'muestra/documento-muestra.pdf',
    ])
      expect(urlWebDeVideo(clave, config)).toBeNull();
  });

  it('una muestra que no existe no interrumpe la lección ni se vuelve a buscar', async () => {
    const { muestras, guardados, existe } = almacenDePrueba();
    await muestras.asegurar('muestra/no-existe.pdf');
    await muestras.asegurar('muestra/no-existe.pdf');
    expect(guardados.size).toBe(0);
    expect(existe).toHaveBeenCalledTimes(1);
  });

  it('en la función de Vercel busca en muestras/, junto a main.js (T-118 #527)', () => {
    expect(carpetasMuestras('/var/task/infraestructura/archivos')).toContain('/var/task/muestras');
    expect(carpetasMuestras('/var/task')).toContain('/var/task/muestras');
  });

  it('no toca los archivos de las empresas ni sube muestras en producción', async () => {
    const pruebas = almacenDePrueba();
    await pruebas.muestras.asegurar('empresas/1/video.mp4');
    expect(pruebas.existe).not.toHaveBeenCalled();
    const produccion = almacenDePrueba('produccion');
    await produccion.muestras.asegurar('muestra/documento-muestra.pdf');
    expect(produccion.existe).not.toHaveBeenCalled();
  });
});
