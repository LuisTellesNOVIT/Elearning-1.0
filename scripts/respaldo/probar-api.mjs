// Arranca la API compilada contra una base restaurada y comprueba que responde con sus datos
// (T-62 #381, criterio 1: «la API arranca contra ella y los datos coinciden»).
//
// Uso: PROBAR_API_DATABASE_URL=… node scripts/respaldo/probar-api.mjs
//   Opcionales: PROBAR_API_PUERTO (4100), PROBAR_API_IDENTIFICADOR y PROBAR_API_CLAVE (una cuenta
//   que exista en la copia: con ellas el login debe responder 200; en la CI, una de la semilla).
//
// Requiere `pnpm --filter @novit/api build`. La API corre en modo local, con colas, archivos y
// correo locales en una carpeta temporal, y desde esa carpeta: no lee ningún .env.

import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';

const RAIZ = resolve(import.meta.dirname, '../..');
const MAIN = join(RAIZ, 'apps/api/dist/main.js');

function fallar(mensaje) {
  const prefijo = process.env.GITHUB_ACTIONS ? '::error::' : 'ERROR: ';
  process.stderr.write(`${prefijo}${mensaje}\n`);
  process.exitCode = 1;
}

async function login(url, identificador, clave) {
  const respuesta = await fetch(`${url}/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identificador, clave }),
  });
  return { estado: respuesta.status, cuerpo: await respuesta.json().catch(() => null) };
}

async function principal() {
  const baseDatos = process.env.PROBAR_API_DATABASE_URL;
  if (!baseDatos) return fallar('Falta PROBAR_API_DATABASE_URL: la URL de la base restaurada.');
  const puerto = process.env.PROBAR_API_PUERTO ?? '4100';
  const url = `http://localhost:${puerto}`;
  const carpeta = await mkdtemp(join(tmpdir(), 'novit-probar-api-'));
  const inicio = Date.now();
  let salida = '';
  const api = spawn(process.execPath, [MAIN], {
    cwd: carpeta,
    env: {
      PATH: process.env.PATH,
      TZ: 'UTC',
      APP_ENTORNO: 'local',
      API_PUERTO: puerto,
      DATABASE_URL: baseDatos,
      COLAS_DRIVER: 'local',
      ARCHIVOS_DRIVER: 'local',
      ARCHIVOS_LOCAL_DIRECTORIO: join(carpeta, 'archivos'),
      CORREO_DRIVER: 'local',
      CORREO_LOCAL_DIRECTORIO: join(carpeta, 'correos'),
      WHATSAPP_DRIVER: 'local',
      WHATSAPP_LOCAL_DIRECTORIO: join(carpeta, 'whatsapp'),
      EMIFAST_DRIVER: 'local',
      EMIFAST_LOCAL_DIRECTORIO: join(carpeta, 'emifast'),
      DNS_DRIVER: 'local',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  api.stdout.on('data', (d) => (salida += d));
  api.stderr.on('data', (d) => (salida += d));
  try {
    let arriba = false;
    for (let i = 0; i < 120 && api.exitCode === null; i++) {
      try {
        const r = await fetch(`${url}/v1/salud`);
        if (r.ok) {
          arriba = true;
          break;
        }
      } catch {
        // Todavía no escucha.
      }
      await esperar(500);
    }
    if (!arriba) {
      process.stderr.write(salida.slice(-4000));
      return fallar('La API no arrancó contra la base restaurada.');
    }
    console.log(
      `==> La API arrancó contra la base restaurada en ${((Date.now() - inicio) / 1000).toFixed(1)} s`,
    );

    // Una cuenta que no existe: 401 prueba que la API consultó la base restaurada sin errores (un
    // problema de conexión o de esquema respondería 500).
    const ajena = await login(url, '99999999', 'Clave-que-no-existe-2026');
    if (ajena.estado !== 401) {
      process.stderr.write(salida.slice(-4000));
      return fallar(
        `El login de una cuenta inexistente respondió ${ajena.estado}; se esperaba 401.`,
      );
    }
    console.log('==> Login de una cuenta inexistente: 401, la API consulta la base restaurada');

    const identificador = process.env.PROBAR_API_IDENTIFICADOR;
    const clave = process.env.PROBAR_API_CLAVE;
    if (identificador && clave) {
      const propia = await login(url, identificador, clave);
      if (propia.estado !== 200) {
        return fallar(
          `El login de la cuenta de la copia respondió ${propia.estado}; se esperaba 200.`,
        );
      }
      const errada = await login(url, identificador, `${clave}-errada`);
      if (errada.estado !== 401) {
        return fallar(`El login con clave errada respondió ${errada.estado}; se esperaba 401.`);
      }
      console.log('==> Login de una cuenta de la copia: 200 con su clave y 401 con otra');
    }
  } finally {
    api.kill('SIGTERM');
    await rm(carpeta, { recursive: true, force: true });
  }
}

await principal();
