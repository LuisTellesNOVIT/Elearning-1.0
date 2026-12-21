// Verifica el JavaScript inicial comprimido de las pantallas del trabajador (T-66 #385, §11).
//
// §11 pide que las pantallas del trabajador carguen en menos de 3 s en 3G y que su JavaScript
// inicial pese menos de 250 KB comprimido. «Inicial» es lo que el navegador descarga antes de que
// la pantalla responda: los archivos principales de Next (`rootMainFiles` de build-manifest.json)
// más los de cada segmento de la ruta (layouts y página, `entryJSFiles` del
// page_client-reference-manifest.js de la página). No cuenta lo que se carga después con import()
// (por ejemplo, el visor de PDF), ni los polyfills `nomodule`, que los navegadores modernos no
// descargan.
//
// Cada archivo se comprime con gzip nivel 9 (lo que sirve `next start`; Vercel sirve brotli, que
// pesa menos, así que gzip es la medida conservadora). También se informa el peso en brotli.
//
// Uso: node scripts/verificar-js-inicial.mjs [carpeta .next de la web]   (después de `next build`)
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** Límite de §11 (confirmado en #14), en KB de 1000 bytes. */
export const LIMITE_KB = 250;
const BYTES_POR_KB = 1000;

/**
 * Pantallas del trabajador que mide la CI. La ruta es la carpeta de la página dentro de app/,
 * con sus grupos entre paréntesis, tal como la deja Next en .next/server/app.
 */
export const PANTALLAS_TRABAJADOR = [
  { nombre: 'Activación (enlace o QR de la empresa)', ruta: 'a/[codigo]' },
  { nombre: 'Activación (enlace personal)', ruta: 'a/enlace/[token]' },
  { nombre: 'Ingresar', ruta: '(acceso)/ingresar' },
  { nombre: 'Inicio', ruta: '(portales)/inicio' },
  { nombre: 'Mis cursos', ruta: '(portales)/mis-cursos' },
  { nombre: 'Detalle del curso', ruta: '(portales)/cursos/[id]' },
  { nombre: 'Reproductor', ruta: '(portales)/cursos/[id]/lecciones/[leccionId]' },
  { nombre: 'Evaluación', ruta: '(portales)/cursos/[id]/evaluacion' },
  { nombre: 'Certificados', ruta: '(portales)/certificados' },
  // T-89 (#465): Mi perfil con el resumen y la foto (P-173).
  { nombre: 'Perfil', ruta: '(portales)/perfil' },
];

/** Lee el manifiesto de cliente de una página (un script que llena globalThis.__RSC_MANIFEST). */
export function leerManifiestoCliente(codigo) {
  const contexto = { __RSC_MANIFEST: {} };
  // El archivo es un script generado por el propio build; se evalúa con un globalThis propio.
  new Function('globalThis', 'self', codigo)(contexto, contexto);
  const manifiestos = Object.values(contexto.__RSC_MANIFEST);
  if (manifiestos.length !== 1) {
    throw new Error(`se esperaba un manifiesto de cliente y hay ${manifiestos.length}`);
  }
  return manifiestos[0];
}

/** Archivos JS iniciales de una página: los principales más los de sus segmentos, sin repetir. */
export function archivosIniciales(buildManifest, manifiestoCliente) {
  const archivos = new Set(buildManifest.rootMainFiles ?? []);
  for (const lista of Object.values(manifiestoCliente.entryJSFiles ?? {})) {
    for (const archivo of lista) if (archivo.endsWith('.js')) archivos.add(archivo);
  }
  return [...archivos].sort();
}

/** Bytes de un archivo comprimido con gzip (nivel 9) y con brotli (calidad 11). */
export function pesoComprimido(contenido) {
  return {
    gzip: gzipSync(contenido, { level: 9 }).length,
    brotli: brotliCompressSync(contenido, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length,
  };
}

/**
 * Mide cada pantalla. `leer(rutaRelativa)` devuelve el contenido de un archivo dentro de .next o
 * `undefined` si no existe; así la función se prueba sin un build real.
 */
export function medirPantallas(leer, pantallas = PANTALLAS_TRABAJADOR, limiteKb = LIMITE_KB) {
  const errores = [];
  const mediciones = [];
  const textoBuild = leer('build-manifest.json');
  if (textoBuild === undefined) {
    return {
      mediciones,
      errores: [
        'no existe .next/build-manifest.json. Corre antes `pnpm --filter @novit/web build`.',
      ],
    };
  }
  const buildManifest = JSON.parse(textoBuild.toString());
  const cache = new Map();
  for (const pantalla of pantallas) {
    const rutaManifiesto = `server/app/${pantalla.ruta}/page_client-reference-manifest.js`;
    const codigo = leer(rutaManifiesto);
    if (codigo === undefined) {
      errores.push(`«${pantalla.nombre}»: no existe ${rutaManifiesto}. ¿Cambió la ruta?`);
      continue;
    }
    const archivos = archivosIniciales(buildManifest, leerManifiestoCliente(codigo.toString()));
    let gzip = 0;
    let brotli = 0;
    let crudo = 0;
    for (const archivo of archivos) {
      if (!cache.has(archivo)) {
        const contenido = leer(archivo);
        if (contenido === undefined) {
          errores.push(`«${pantalla.nombre}»: falta ${archivo} en .next.`);
          continue;
        }
        cache.set(archivo, { crudo: contenido.length, ...pesoComprimido(contenido) });
      }
      const peso = cache.get(archivo);
      crudo += peso.crudo;
      gzip += peso.gzip;
      brotli += peso.brotli;
    }
    const medicion = { ...pantalla, archivos: archivos.length, crudo, gzip, brotli };
    mediciones.push(medicion);
    if (gzip / BYTES_POR_KB > limiteKb) {
      errores.push(
        `«${pantalla.nombre}» (${pantalla.ruta}): ${(gzip / BYTES_POR_KB).toFixed(1)} KB de ` +
          `JavaScript inicial con gzip; el límite de §11 es ${limiteKb} KB (T-66 #385). Carga ` +
          'con import() lo que la pantalla no necesita al abrir.',
      );
    }
  }
  return { mediciones, errores };
}

const esPrincipal =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const raizRepo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const carpetaNext = path.resolve(process.argv[2] ?? path.join(raizRepo, 'apps/web/.next'));
  const leer = (relativa) => {
    const ruta = path.join(carpetaNext, relativa);
    return existsSync(ruta) ? readFileSync(ruta) : undefined;
  };
  const { mediciones, errores } = medirPantallas(leer);
  const kb = (bytes) => (bytes / BYTES_POR_KB).toFixed(1).padStart(6);
  console.log(
    '  pantalla                                   archivos  sin comprimir   gzip  brotli',
  );
  for (const m of mediciones) {
    console.log(
      `  ${m.nombre.padEnd(42)} ${String(m.archivos).padStart(8)} ${kb(m.crudo)} KB  ` +
        `${kb(m.gzip)} ${kb(m.brotli)} KB`,
    );
  }
  if (errores.length > 0) {
    for (const error of errores) console.error(`[js-inicial] ${error}`);
    process.exit(1);
  }
  console.log(
    `[js-inicial] Cada pantalla del trabajador carga ${LIMITE_KB} KB o menos de JavaScript ` +
      'inicial con gzip (§11).',
  );
}
