// Arma la salida de la API para Vercel (#55).
//
// El preset NestJS de Vercel, con un buildCommand propio, publica el contenido del
// outputDirectory tal cual como raíz de la función (/var/task): sin node_modules y sin el
// package.json de apps/api. Este script traza con @vercel/nft los archivos que dist/main.js
// usa al ejecutarse y los copia a `salida-vercel/` con esta forma:
//
//   salida-vercel/main.js, ...        ← apps/api/dist
//   salida-vercel/package.json        ← { "type": "module" }
//   salida-vercel/node_modules/...    ← node_modules de apps/api y de la raíz (.pnpm)
//   salida-vercel/packages/...        ← paquetes del workspace (@novit/db, @novit/reglas)
//
// Los enlaces simbólicos de pnpm se recrean con rutas relativas dentro de la salida.
import { cp, lstat, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nodeFileTrace } from '@vercel/nft';

const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raiz = path.resolve(api, '../..');
const salida = path.join(api, 'salida-vercel');
const entrada = path.join(api, 'dist/main.js');

/**
 * Paquetes del workspace (packages/*) → dónde quedan en la salida. Vercel no acepta enlaces a
 * carpetas fuera de node_modules, así que cada paquete se copia en el lugar de su enlace
 * (p. ej. packages/db → node_modules/@novit/db).
 */
const paquetesWorkspace = new Map();

/** Ruta dentro de la salida para una ruta relativa a la raíz del repositorio. */
function destino(relativa) {
  if (relativa.startsWith('..')) throw new Error(`Archivo fuera del repositorio: ${relativa}`);
  for (const [paquete, lugar] of paquetesWorkspace) {
    if (relativa === paquete) return lugar;
    if (relativa.startsWith(paquete + path.sep)) {
      return path.join(lugar, relativa.slice(paquete.length + 1));
    }
  }
  const partes = relativa.split(path.sep);
  if (partes[0] === 'apps' && partes[1] === 'api' && partes[2] === 'dist') {
    return path.join(salida, ...partes.slice(3));
  }
  if (partes[0] === 'apps' && partes[1] === 'api' && partes[2] === 'node_modules') {
    return path.join(salida, 'node_modules', ...partes.slice(3));
  }
  return path.join(salida, relativa);
}

const { fileList, warnings } = await nodeFileTrace([entrada], { base: raiz });
for (const aviso of warnings) {
  const texto = String(aviso?.message ?? aviso);
  if (texto.includes('Failed to resolve dependency')) console.warn(`[empaquetar-vercel] ${texto}`);
}

// Swagger UI sirve sus archivos estáticos desde disco; nft no los ve.
const requerir = createRequire(path.join(api, 'package.json'));
const swaggerUi = await realpath(
  path.dirname(
    createRequire(requerir.resolve('@nestjs/swagger')).resolve('swagger-ui-dist/package.json'),
  ),
);

await rm(salida, { recursive: true, force: true });
await mkdir(salida, { recursive: true });

const lista = [...fileList].sort();
for (const relativa of lista) {
  const origen = path.join(raiz, relativa);
  if (!(await lstat(origen)).isSymbolicLink()) continue;
  const real = path.relative(raiz, await realpath(origen));
  if (real.split(path.sep)[0] === 'packages' && !paquetesWorkspace.has(real)) {
    paquetesWorkspace.set(real, destino(relativa));
  }
}

let archivos = 0;
for (const relativa of lista) {
  // El package.json de apps/api se reemplaza abajo; vercel.json no es parte de la función.
  if (relativa === path.join('apps', 'api', 'package.json') || relativa === 'vercel.json') continue;
  const origen = path.join(raiz, relativa);
  const final = destino(relativa);
  const info = await lstat(origen);
  await mkdir(path.dirname(final), { recursive: true });
  if (info.isSymbolicLink()) {
    const real = path.relative(raiz, await realpath(origen));
    // El enlace que ocupa el lugar del paquete del workspace no se crea: ahí van sus archivos.
    if (destino(real) === final) continue;
    await rm(final, { recursive: true, force: true });
    await symlink(path.relative(path.dirname(final), destino(real)), final);
  } else if (info.isFile()) {
    await cp(origen, final);
    archivos += 1;
  }
}
await cp(swaggerUi, destino(path.relative(raiz, swaggerUi)), { recursive: true });
await writeFile(
  path.join(salida, 'package.json'),
  `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
);
console.log(`[empaquetar-vercel] ${archivos} archivos en ${path.relative(raiz, salida)}`);
