import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AlmacenArchivos } from './almacen-archivos.js';
import { ArchivosMuestra, carpetasMuestras } from './muestras.js';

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
  return { muestras: new ArchivosMuestra(almacen), guardados, existe };
}

describe('Archivos de muestra (T-107 #511, T-112 #519, decisión #24)', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('sube el video, los subtítulos y el PDF la primera vez, con su tipo, y no vuelve a consultar', async () => {
    vi.stubEnv('APP_ENTORNO', 'pruebas');
    const { muestras, guardados, existe } = almacenDePrueba();
    const tipos = {
      'muestra/video-rcp-animado.mp4': 'video/mp4',
      'muestra/video-rcp-animado.es.vtt': 'text/vtt',
      'muestra/documento-muestra.pdf': 'application/pdf',
    };
    for (const [clave, tipo] of Object.entries(tipos)) {
      await muestras.asegurar(clave);
      await muestras.asegurar(clave);
      expect(guardados.get(clave)?.tipo, clave).toBe(tipo);
      expect(guardados.get(clave)?.bytes, clave).toBeGreaterThan(0);
    }
    expect(existe).toHaveBeenCalledTimes(3);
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
