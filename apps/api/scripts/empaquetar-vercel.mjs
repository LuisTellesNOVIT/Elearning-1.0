// Arma la salida de la API para Vercel (#55) y la del consumidor de Vercel Queues (#141, #266).
//
// El preset NestJS de Vercel, con un buildCommand propio, publica el contenido del
// outputDirectory tal cual como raíz de la función (/var/task): sin node_modules y sin el
// package.json de apps/api. Además no acepta enlaces simbólicos (los de pnpm quedan rotos).
//
// Este script:
//   1. Hace `pnpm deploy --prod` de la API con node-linker=hoisted: un node_modules plano, sin
//      enlaces, con @novit/db y @novit/reglas copiados.
//   2. Une la API y sus paquetes, NestJS incluido, en unos 40 archivos (`unirApi`, T-119 #528). Antes
//      la función abría unos 3 400 al despertar y cada copia que Vercel abre repite ese arranque.
//   3. Los deja en `salida-vercel/` con main.js sin unir, los paquetes con binarios que traza
//      @vercel/nft, los estáticos de Swagger UI que la página usa (ARCHIVOS_SWAGGER_UI, T-65 #384)
//      y un package.json con "type": "module".
//   4. Copia, sin unir, lo que usa el consumidor de cada perfil de PERFILES_COLAS, con un index.js que lo
//      exporta, en `salida-colas/<perfil>/` (outputDirectory del servicio `cola-<perfil>`, #266).
//
// Con `--si-falta` no hace nada si todas las salidas ya existen: lo usan los servicios de colas,
// que Vercel construye en la misma copia del repositorio que la API.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { nodeFileTrace } from '@vercel/nft';
import { rolldown } from 'rolldown';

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
 * Traza la salida como lo hace Vercel, desde la raíz del monorepo, y falla si usa algo de fuera de
 * ella (un enlace de pnpm en apps/api/node_modules): Vercel rechaza esa función (T-113 #521).
 */
async function comprobarSinEnlaces(destinoSalida, entrada) {
  const { fileList } = await nodeFileTrace([path.join(destinoSalida, entrada)], { base: raiz });
  const dentro = path.relative(raiz, destinoSalida) + path.sep;
  const fuera = [...fileList].filter(
    (archivo) => !archivo.startsWith(dentro) && archivo.split(path.sep).includes('node_modules'),
  );
  if (fuera.length > 0) {
    throw new Error(
      `La salida ${dentro} usa archivos de fuera, que Vercel no acepta: ${fuera.slice(0, 5).join(', ')}`,
    );
  }
}

/**
 * Traza con nft los archivos que usan `entradas` (relativas a la copia desplegada) y los copia a
 * `destinoSalida`: dist/ va a la raíz y node_modules/ queda igual. Devuelve los archivos copiados.
 */
async function empaquetar(entradas, destinoSalida) {
  const { fileList, warnings } = await nodeFileTrace(
    entradas.map((entrada) => path.join(temporal, entrada)),
    { base: temporal },
  );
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
    if (partes[0] === 'dist' || partes[0] === 'dist-unido')
      final = path.join(destinoSalida, ...partes.slice(1));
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
  // @nestjs/mapped-types también nombra `class-transformer/storage`, que la 0.5 ya no trae. Vercel
  // vuelve a trazar esta carpeta y, al no hallarlo, sube al node_modules de apps/api y agrega su
  // enlace de pnpm: la función queda con la carpeta y el enlace, y Vercel la rechaza (T-113 #521).
  const transformer = path.join(destinoSalida, 'node_modules/class-transformer');
  if (existsSync(path.join(transformer, 'cjs/storage.js'))) {
    await writeFile(
      path.join(transformer, 'storage.js'),
      "module.exports = require('./cjs/storage.js');\n",
    );
    archivos.push('node_modules/class-transformer/storage.js');
  }
  await writeFile(
    path.join(destinoSalida, 'package.json'),
    `${JSON.stringify({ type: 'module' }, null, 2)}\n`,
  );
  return archivos;
}

/**
 * Quedan fuera de la unión los paquetes que traen binarios o leen archivos de su carpeta, y los
 * opcionales que esta API no instala (NestJS y @vercel/queue los buscan y siguen sin ellos).
 */
const FUERA_DE_LA_UNION = [
  /^@node-rs\//,
  /\.node$/,
  /^swagger-ui-dist/,
  /^pg-native$/,
  /^@fastify\//,
  /^@nestjs\/(microservices|websockets)(\/|$)/,
  // Opcional de @vercel/queue.
  /^@opentelemetry\/api$/,
];

/** Lo que importa main.js de la API, sin la extensión. */
const ENTRADAS_UNION = [
  'app.module',
  'aplicacion',
  'cargar-entorno',
  'configuracion/configuracion',
];

/**
 * Paquetes que main.js importa por su nombre o que NestJS busca por su nombre al arrancar. En
 * `node_modules/` queda, en su lugar, un archivo que lleva a la copia unida: todos comparten una sola
 * copia, que es la que guarda los metadatos de las clases. `require`: NestJS lo pide con require(), y
 * también sus `subrutas` (de ahí PartialType y OmitType copian las transformaciones).
 */
const FACHADAS = [
  { paquete: 'reflect-metadata' },
  { paquete: '@nestjs/common' },
  { paquete: '@nestjs/core' },
  { paquete: 'class-validator', require: true },
  { paquete: 'class-transformer', require: true, subrutas: ['cjs/storage'] },
];

const archivoUnido = (nombre) => `paquetes/${nombre.replace('@', '').replaceAll('/', '-')}`;
const nombresDe = ({ paquete, subrutas = [] }) => [
  paquete,
  ...subrutas.map((s) => `${paquete}/${s}`),
];

/**
 * Une la API y sus paquetes en pocos archivos dentro de `destinoSalida` (T-119 #528). main.js queda
 * igual, sin unir, y sigue importando el paquete @nestjs/core: Vercel reconoce la entrada de NestJS
 * por ese archivo y, unida, la función no arranca con «Invalid export found in module» (comprobado en
 * una copia de Vercel el 22/12/2026). Devuelve cuántos archivos de código escribió.
 */
async function unirApi(destinoSalida) {
  const avisos = [];
  const requerir = createRequire(path.join(temporal, 'dist/main.js'));
  const union = await rolldown({
    input: {
      ...Object.fromEntries(ENTRADAS_UNION.map((n) => [n, path.join(temporal, 'dist', `${n}.js`)])),
      ...Object.fromEntries(
        FACHADAS.flatMap(nombresDe).map((n) => [archivoUnido(n), requerir.resolve(n)]),
      ),
    },
    platform: 'node',
    // dist ya está compilado; el tsconfig de la copia apunta a un archivo que no se copia.
    tsconfig: false,
    external: FUERA_DE_LA_UNION,
    onLog(nivel, aviso) {
      if (aviso.code === 'UNRESOLVED_IMPORT') avisos.push(aviso.message);
      else if (nivel === 'warn') console.warn(`[empaquetar-vercel] ${aviso.message}`);
    },
  });
  const unido = path.join(temporal, 'dist-unido');
  const { output } = await union.write({
    dir: unido,
    format: 'esm',
    entryFileNames: '[name].js',
    chunkFileNames: '[name]-[hash].js',
    // NestJS usa los nombres de las clases para sus módulos y proveedores.
    keepNames: true,
  });
  await union.close();
  if (avisos.length > 0) {
    throw new Error(`La API unida no encuentra paquetes:\n${avisos.join('\n')}`);
  }

  // Los paquetes que quedaron fuera de la unión.
  const externos = await empaquetar(
    output.map((o) => path.join('dist-unido', o.fileName)),
    destinoSalida,
  );
  await cp(path.join(temporal, 'dist/main.js'), path.join(destinoSalida, 'main.js'));
  for (const fachada of FACHADAS) {
    const { paquete } = fachada;
    const carpeta = path.join(destinoSalida, 'node_modules', paquete);
    if (existsSync(carpeta)) throw new Error(`${paquete} quedó dos veces en la salida de la API.`);
    await mkdir(carpeta, { recursive: true });
    const { version } = JSON.parse(
      await readFile(path.join(temporal, 'node_modules', paquete, 'package.json'), 'utf8'),
    );
    const exportaciones = {};
    for (const nombre of nombresDe(fachada)) {
      const archivo = `${path.basename(archivoUnido(nombre))}.js`;
      exportaciones[`.${nombre.slice(paquete.length)}`] = `./${archivo}`;
      const unida = JSON.stringify(
        path.relative(carpeta, path.join(destinoSalida, `${archivoUnido(nombre)}.js`)),
      );
      await writeFile(
        path.join(carpeta, archivo),
        fachada.require
          ? `import paquete from ${unida};\nexport { paquete as 'module.exports' };\n`
          : `export * from ${unida};\n`,
      );
    }
    const manifiesto = { name: paquete, version, type: 'module', exports: exportaciones };
    await writeFile(path.join(carpeta, 'package.json'), `${JSON.stringify(manifiesto, null, 2)}\n`);
  }
  return externos.length + 1 + FACHADAS.length;
}

// 1. La API (servicio «api»): main.js y lo que usa, más Swagger UI.
const archivosApi = await unirApi(salida);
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
// Los archivos de muestra se leen del disco la primera vez que se firman (ArchivosMuestra, T-107 #511 y
// T-112 #519); nft no los ve y el monorepo no va en la función.
await cp(path.join(raiz, 'packages/db/muestras'), path.join(salida, 'muestras'), {
  recursive: true,
});
await comprobarSinEnlaces(salida, 'main.js');
console.log(`[empaquetar-vercel] ${archivosApi} archivos en ${path.relative(raiz, salida)}`);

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
  const archivos = await empaquetar([entrada], destinoConsumidor);
  if (!archivos.includes('index.js') || archivos.includes('main.js')) {
    throw new Error(`La salida del consumidor «${perfil}» debe tener index.js y no main.js.`);
  }
  // Los consumidores solo difieren en el perfil: basta comprobar el primero.
  if (perfil === perfiles[0]) await comprobarSinEnlaces(destinoConsumidor, 'index.js');
  console.log(
    `[empaquetar-vercel] ${archivos.length} archivos en ${path.relative(raiz, destinoConsumidor)}`,
  );
}

await rm(temporal, { recursive: true, force: true });
