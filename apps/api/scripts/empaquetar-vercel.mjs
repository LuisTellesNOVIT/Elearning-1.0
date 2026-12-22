// Arma la salida de la API para Vercel (#55) y la del consumidor de Vercel Queues (#141, #266).
//
// El preset NestJS de Vercel, con un buildCommand propio, publica el contenido del
// outputDirectory tal cual como raíz de la función (/var/task): sin node_modules y sin el
// package.json de apps/api. Además no acepta enlaces simbólicos (los de pnpm quedan rotos).
//
// Este script:
//   1. Hace `pnpm deploy --prod` de la API con node-linker=hoisted: un node_modules plano, sin
//      enlaces, con @novit/db y @novit/reglas copiados.
//   2. Traza con @vercel/nft los archivos que dist/main.js usa al ejecutarse.
//   3. Copia solo esos archivos a `salida-vercel/`, más los estáticos de Swagger UI que la página
//      usa (ARCHIVOS_SWAGGER_UI, T-65 #384) y un package.json con "type": "module".
//   4. Hace lo mismo para el consumidor de cada perfil de PERFILES_COLAS, con un index.js que lo
//      exporta, en `salida-colas/<perfil>/` (outputDirectory del servicio `cola-<perfil>`, #266).
//
// Con `--si-falta` no hace nada si todas las salidas ya existen: lo usan los servicios de colas,
// que Vercel construye en la misma copia del repositorio que la API.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { nodeFileTrace } from '@vercel/nft';

/**
 * Archivos de swagger-ui-dist que usa la documentación de la API (/v1/openapi): los que enlaza la
 * plantilla de @nestjs/swagger (swagger-ui/constants.js), los que carga su require y las licencias
 * del paquete y de lo que trae empaquetado. test/despliegue-vercel.test.ts compara la lista con la
 * plantilla.
 */
const ARCHIVOS_SWAGGER_UI = [
  'package.json',
  'index.js',
  'absolute-path.js',
  'swagger-ui-bundle.js',
  'swagger-ui-bundle.js.LICENSE.txt',
  'swagger-ui-standalone-preset.js',
  'swagger-ui-standalone-preset.js.LICENSE.txt',
  'swagger-ui.css',
  'favicon-16x16.png',
  'favicon-32x32.png',
  'oauth2-redirect.html',
  'oauth2-redirect.js',
  'LICENSE',
  'NOTICE',
];

const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raiz = path.resolve(api, '../..');
const salida = path.join(api, 'salida-vercel');
const temporal = path.join(api, '.despliegue-vercel');

const { PERFILES: perfiles, salidaConsumidor } = await import(
  pathToFileURL(path.join(api, 'dist/infraestructura/colas/consumidores-vercel.js')).href
);

if (process.argv.includes('--si-falta')) {
  const salidas = [
    path.join(salida, 'main.js'),
    ...perfiles.map((perfil) => path.join(api, salidaConsumidor(perfil), 'index.js')),
  ];
  if (salidas.every((archivo) => existsSync(archivo))) {
    console.log('[empaquetar-vercel] Las salidas ya existen: no se vuelven a armar.');
    process.exit(0);
  }
}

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

/**
 * Traza con nft los archivos que usa `entrada` (relativa a la copia desplegada) y los copia a
 * `destinoSalida`: dist/ va a la raíz y node_modules/ queda igual. Devuelve los archivos copiados.
 */
async function empaquetar(entrada, destinoSalida) {
  const { fileList, warnings } = await nodeFileTrace([path.join(temporal, entrada)], {
    base: temporal,
  });
  for (const aviso of warnings) {
    const texto = String(aviso?.message ?? aviso);
    if (texto.includes('Failed to resolve dependency'))
      console.warn(`[empaquetar-vercel] ${texto}`);
  }

  await rm(destinoSalida, { recursive: true, force: true });
  await mkdir(destinoSalida, { recursive: true });

  const archivos = [];
  for (const relativa of [...fileList].sort()) {
    const partes = relativa.split(path.sep);
    let final;
    if (partes[0] === 'dist') final = path.join(destinoSalida, ...partes.slice(1));
    else if (partes[0] === 'node_modules') final = path.join(destinoSalida, relativa);
    else continue;
    const origen = path.join(temporal, relativa);
    const info = await lstat(origen);
    if (info.isSymbolicLink()) {
      throw new Error(`Quedó un enlace simbólico en la salida de Vercel: ${relativa}`);
    }
    if (!info.isFile()) continue;
    await mkdir(path.dirname(final), { recursive: true });
    await cp(origen, final);
    archivos.push(path.relative(destinoSalida, final));
  }
  await writeFile(
    path.join(destinoSalida, 'package.json'),
    `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
  );
  return archivos;
}

// 1. La API (servicio «api»): main.js y lo que usa, más Swagger UI.
const archivosApi = await empaquetar('dist/main.js', salida);
// Swagger UI sirve sus archivos estáticos desde disco; nft no los ve. Solo van los que pide la
// página de @nestjs/swagger: el paquete completo pesa 12 MB, casi todo mapas de fuentes y las
// variantes es-bundle que nadie carga (T-65 #384).
for (const archivo of ARCHIVOS_SWAGGER_UI) {
  const origen = path.join(temporal, 'node_modules/swagger-ui-dist', archivo);
  if (!existsSync(origen)) {
    throw new Error(`Falta swagger-ui-dist/${archivo}: revisa ARCHIVOS_SWAGGER_UI.`);
  }
  await cp(origen, path.join(salida, 'node_modules/swagger-ui-dist', archivo));
}
// La foto de muestra de Comunidades se lee del disco la primera vez que se firma (MuestrasComunidad,
// T-107 #511); nft no la ve y el monorepo no va en la función.
const MUESTRA_COMUNIDAD = 'practica-orden-epp.jpg';
await mkdir(path.join(salida, 'muestras'), { recursive: true });
await cp(
  path.join(raiz, 'packages/db/muestras', MUESTRA_COMUNIDAD),
  path.join(salida, 'muestras', MUESTRA_COMUNIDAD),
);
console.log(`[empaquetar-vercel] ${archivosApi.length} archivos en ${path.relative(raiz, salida)}`);

// 2. Un consumidor de Vercel Queues por perfil de reintento (servicios «cola-<perfil>», #141, T-36
//    #266). Vercel toma el index.js de la raíz de su outputDirectory y solo lo acepta si importa
//    @nestjs/core; main.js no debe estar, porque el builder lo preferiría a index.js. El tema físico
//    de cada mensaje llega en metadata.topicName.
await rm(path.join(api, 'salida-colas'), { recursive: true, force: true });
for (const perfil of perfiles) {
  const entrada = 'dist/index.js';
  await writeFile(
    path.join(temporal, entrada),
    [
      '// Generado por scripts/empaquetar-vercel.mjs: consumidor de Vercel Queues (#141, #266).',
      "import '@nestjs/core';",
      "import { crearConsumidorVercel } from './consumidor-colas.js';",
      '',
      `export default crearConsumidorVercel(${JSON.stringify(perfil)});`,
      '',
    ].join('\n'),
  );
  const destinoConsumidor = path.join(api, salidaConsumidor(perfil));
  const archivos = await empaquetar(entrada, destinoConsumidor);
  if (!archivos.includes('index.js') || archivos.includes('main.js')) {
    throw new Error(`La salida del consumidor «${perfil}» debe tener index.js y no main.js.`);
  }
  console.log(
    `[empaquetar-vercel] ${archivos.length} archivos en ${path.relative(raiz, destinoConsumidor)}`,
  );
}

await rm(temporal, { recursive: true, force: true });
