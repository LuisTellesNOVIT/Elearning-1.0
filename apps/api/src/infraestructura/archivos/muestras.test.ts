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
function almacenDePrueba() {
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
    muestras: new ArchivosMuestra(almacen, { WEB_ORIGEN: 'https://web.prueba' }),
    guardados,
    existe,
  };
}

describe('Archivos de muestra (T-107 #511, T-112 #519, decisión #24)', () => {
  beforeEach(() =>
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('', { status: 404 }))),
    ),
  );
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sube el video, los subtítulos y el PDF la primera vez, con su tipo, y no vuelve a consultar', async () => {
    vi.stubEnv('APP_ENTORNO', 'pruebas');
    const { muestras, guardados, existe } = almacenDePrueba();
    const tipos = {
      ...Object.fromEntries(archivos('apps/web/public/muestra/videos', '.mp4', 'video/mp4')),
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
    expect(fetch).not.toHaveBeenCalled();
  });

  it('en Vercel trae el video de la web y, si la web falla, lo intenta de nuevo (T-121 #532)', async () => {
    vi.stubEnv('APP_ENTORNO', 'pruebas');
    const { muestras, guardados } = almacenDePrueba();
    const clave = 'muestra/video-solo-web.mp4';
    const responder = (cuerpo: string, status: number, tipo: string) =>
      vi
        .mocked(fetch)
        .mockResolvedValueOnce(new Response(cuerpo, { status, headers: { 'content-type': tipo } }));
    responder('error', 503, 'text/plain');
    await muestras.asegurar(clave);
    responder('<html>', 200, 'text/html');
    await muestras.asegurar(clave);
    expect(guardados.size).toBe(0);
    responder('video', 200, 'video/mp4');
    await muestras.asegurar(clave);
    expect(guardados.get(clave)).toEqual({ bytes: 5, tipo: 'video/mp4' });
    expect(fetch).toHaveBeenLastCalledWith(
      new URL('https://web.prueba/muestra/videos/video-solo-web.mp4'),
      expect.anything(),
    );
  });

  it('la presentación del curso usa el video de la web, salvo en producción (T-122 #536, RN-CUR-11)', () => {
    const config = { WEB_ORIGEN: 'https://web.prueba' };
    vi.stubEnv('APP_ENTORNO', 'pruebas');
    expect(urlWebDeVideo('muestra/video-sst.mp4', config)).toBe(
      'https://web.prueba/muestra/videos/video-sst.mp4',
    );
    expect(urlWebDeVideo('empresas/1/video-sst.mp4', config)).toBeNull();
    expect(urlWebDeVideo('muestra/documento-muestra.pdf', config)).toBeNull();
    vi.stubEnv('APP_ENTORNO', 'produccion');
    expect(urlWebDeVideo('muestra/video-sst.mp4', config)).toBeNull();
  });

  it('una muestra que no existe no interrumpe la lección ni se vuelve a buscar', async () => {
    vi.stubEnv('APP_ENTORNO', 'pruebas');
    const { muestras, guardados, existe } = almacenDePrueba();
    await muestras.asegurar('muestra/no-existe.mp4');
    await muestras.asegurar('muestra/no-existe.mp4');
    expect(guardados.size).toBe(0);
    expect(existe).toHaveBeenCalledTimes(1);
  });

  it('en la función de Vercel busca en muestras/, junto a main.js (T-118 #527)', () => {
    expect(carpetasMuestras('/var/task/infraestructura/archivos')).toContain('/var/task/muestras');
    expect(carpetasMuestras('/var/task')).toContain('/var/task/muestras');
  });

  it('no toca los archivos de las empresas ni sube muestras en producción', async () => {
    const { muestras, existe } = almacenDePrueba();
    vi.stubEnv('APP_ENTORNO', 'pruebas');
    await muestras.asegurar('empresas/1/video.mp4');
    vi.stubEnv('APP_ENTORNO', 'produccion');
    await muestras.asegurar('muestra/video-rcp-animado.mp4');
    expect(existe).not.toHaveBeenCalled();
  });
});
