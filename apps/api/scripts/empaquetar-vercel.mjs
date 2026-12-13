// Arma la salida de la API para Vercel (#55).
//
// El preset NestJS de Vercel, con un buildCommand propio, publica el contenido del
// outputDirectory tal cual como raíz de la función (/var/task): sin node_modules y sin el
// package.json de apps/api. Además no acepta enlaces simbólicos (los de pnpm quedan rotos).
//
// Este script:
//   1. Hace `pnpm deploy --prod` de la API con node-linker=hoisted: un node_modules plano, sin
//      enlaces, con @novit/db y @novit/reglas copiados.
//   2. Traza con @vercel/nft los archivos que dist/main.js usa al ejecutarse.
//   3. Copia solo esos archivos a `salida-vercel/`, más los estáticos de Swagger UI y un
//      package.json con "type": "module".
import { execFileSync } from 'node:child_process';
import { cp, lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeFileTrace } from '@vercel/nft';

const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raiz = path.resolve(api, '../..');
const salida = path.join(api, 'salida-vercel');
const temporal = path.join(api, '.despliegue-vercel');

await rm(temporal, { recursive: true, force: true });
// `pnpm deploy --prod` reescribe el estado de instalación del workspace y luego pnpm pide
// reinstalar en local; se guarda y se restaura.
const estadoWorkspace = path.join(raiz, 'node_modules/.pnpm-workspace-state-v1.json');
const estadoPrevio = await readFile(estadoWorkspace).catch(() => undefined);
execFileSync(
  'pnpm',
  [
    '--filter',
    '@novit/api',
    'deploy',
    '--prod',
    '--legacy',
    '--config.node-linker=hoisted',
    temporal,
  ],
  { cwd: raiz, stdio: 'inherit' },
);
if (estadoPrevio) await writeFile(estadoWorkspace, estadoPrevio);

const { fileList, warnings } = await nodeFileTrace([path.join(temporal, 'dist/main.js')], {
  base: temporal,
});
for (const aviso of warnings) {
  const texto = String(aviso?.message ?? aviso);
  if (texto.includes('Failed to resolve dependency')) console.warn(`[empaquetar-vercel] ${texto}`);
}

/** Ruta dentro de la salida: dist/ va a la raíz y node_modules/ queda igual. */
function destino(relativa) {
  const partes = relativa.split(path.sep);
  if (partes[0] === 'dist') return path.join(salida, ...partes.slice(1));
  if (partes[0] === 'node_modules') return path.join(salida, relativa);
  return undefined;
}

await rm(salida, { recursive: true, force: true });
await mkdir(salida, { recursive: true });

let archivos = 0;
for (const relativa of [...fileList].sort()) {
  const final = destino(relativa);
  if (!final) continue;
  const origen = path.join(temporal, relativa);
  const info = await lstat(origen);
  if (info.isSymbolicLink()) {
    throw new Error(`Quedó un enlace simbólico en la salida de Vercel: ${relativa}`);
  }
  if (!info.isFile()) continue;
  await mkdir(path.dirname(final), { recursive: true });
  await cp(origen, final);
  archivos += 1;
}

// Swagger UI sirve sus archivos estáticos desde disco; nft no los ve.
await cp(
  path.join(temporal, 'node_modules/swagger-ui-dist'),
  path.join(salida, 'node_modules/swagger-ui-dist'),
  { recursive: true },
);
await writeFile(
  path.join(salida, 'package.json'),
  `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
);
await rm(temporal, { recursive: true, force: true });
console.log(`[empaquetar-vercel] ${archivos} archivos en ${path.relative(raiz, salida)}`);
