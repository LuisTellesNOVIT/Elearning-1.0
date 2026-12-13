import { spawn, type ChildProcess } from 'node:child_process';
import { expect, test } from '@playwright/test';

/**
 * La vitrina de componentes (T-09 #56) no existe en producción, y eso se decide al recibir la
 * petición, no al compilar (hallazgo B1 de calidad): arranca la misma web ya compilada (sin
 * APP_ENTORNO en el build) con APP_ENTORNO=produccion y espera 404 en las tres rutas.
 */
const URL_WEB = new URL(process.env.E2E_URL_WEB ?? 'http://localhost:3000');
const PUERTO_PRODUCCION = Number(process.env.E2E_PUERTO_PRODUCCION ?? Number(URL_WEB.port) + 10);
const URL_PRODUCCION = `http://localhost:${PUERTO_PRODUCCION}`;

let servidor: ChildProcess | undefined;

async function esperarServidor(url: string, limiteMs: number) {
  const fin = Date.now() + limiteMs;
  while (Date.now() < fin) {
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((resolver) => setTimeout(resolver, 500));
    }
  }
  throw new Error(`La web en modo producción no respondió en ${url}`);
}

test.describe('Vitrina con APP_ENTORNO=produccion', () => {
  // Un solo servidor: la prueba corre solo en el proyecto de escritorio.
  const soloEscritorio = 'escritorio';

  test.beforeAll(async ({ browserName: _navegador }, info) => {
    if (info.project.name !== soloEscritorio) return;
    servidor = spawn(
      'pnpm',
      ['--filter', '@novit/web', 'exec', 'next', 'start', '--port', String(PUERTO_PRODUCCION)],
      { env: { ...process.env, APP_ENTORNO: 'produccion' }, stdio: 'ignore', detached: true },
    );
    await esperarServidor(URL_PRODUCCION, 60_000);
  });

  test.afterAll(() => {
    // `detached` crea un grupo de procesos: se detiene pnpm y el next que arrancó.
    if (servidor?.pid) process.kill(-servidor.pid, 'SIGTERM');
  });

  test('B1: /vitrina/* responde 404 aunque el build no tuviera APP_ENTORNO', async ({
    request,
  }, info) => {
    test.skip(info.project.name !== soloEscritorio, 'Solo en el proyecto escritorio');
    for (const portal of ['trabajador', 'admin', 'consola']) {
      const respuesta = await request.get(`${URL_PRODUCCION}/vitrina/${portal}`);
      expect(respuesta.status(), `/vitrina/${portal}`).toBe(404);
    }
    // El resto de la web sí responde.
    expect((await request.get(`${URL_PRODUCCION}/`)).status()).toBe(200);
  });
});
