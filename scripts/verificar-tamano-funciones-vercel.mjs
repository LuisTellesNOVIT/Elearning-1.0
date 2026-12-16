// Verifica el tamaño de las funciones que publica vercel.json (T-65 #384).
//
// El plan Hobby de Vercel admite 10 GB de «Functions Storage» por proyecto, la suma de las funciones
// de todos los despliegues que siguen guardados. Con 9,4 GB ocupados un despliegue más podía fallar,
// incluido el del ambiente de calidad. Cada despliegue de main guarda la web y cuatro funciones de
// NestJS: la API (`salida-vercel`) y un consumidor por perfil de colas (`salida-colas/<perfil>`),
// que arma apps/api/scripts/empaquetar-vercel.mjs.
//
// Por cada servicio de vercel.json con `outputDirectory` mide la carpeta ya armada (bytes reales de
// sus archivos) y falla si:
//   - la carpeta no existe (corre antes `pnpm --filter @novit/api run empaquetar:vercel`);
//   - supera LIMITE_FUNCION_MB, el tamaño acordado por función;
//   - trae mapas de fuentes (*.map), que la función no usa.
// La web (Next.js) no se mide aquí: la arma el builder de Vercel y no deja carpeta en el repositorio.
//
// Uso: node scripts/verificar-tamano-funciones-vercel.mjs [ruta de vercel.json]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Tamaño máximo de una función, en MB (10^6 bytes). Medido en #384: API 28,5 y cada cola 26,3. */
export const LIMITE_FUNCION_MB = 32;
const BYTES_POR_MB = 1_000_000;

/** Archivos y bytes de una carpeta, con la lista de mapas de fuentes que contiene. */
export function medirCarpeta(carpeta) {
  let archivos = 0;
  let bytes = 0;
  const mapas = [];
  const recorrer = (actual) => {
    for (const entrada of readdirSync(actual, { withFileTypes: true })) {
      const ruta = path.join(actual, entrada.name);
      if (entrada.isDirectory()) recorrer(ruta);
      else if (entrada.isFile()) {
        archivos += 1;
        bytes += statSync(ruta).size;
        if (entrada.name.endsWith('.map')) mapas.push(path.relative(carpeta, ruta));
      }
    }
  };
  recorrer(carpeta);
  return { archivos, bytes, mapas };
}

/** Mide cada servicio con outputDirectory. `raiz` es la carpeta de vercel.json. */
export function verificarTamanos(config, raiz) {
  const mediciones = [];
  const errores = [];
  for (const [nombre, servicio] of Object.entries(config.services ?? {})) {
    if (!servicio?.outputDirectory) continue;
    const carpeta = path.join(raiz, servicio.root ?? '', servicio.outputDirectory);
    const relativa = path.relative(raiz, carpeta);
    if (!existsSync(carpeta)) {
      errores.push(
        `servicio «${nombre}»: no existe ${relativa}. Corre antes ` +
          '`pnpm --filter @novit/api run empaquetar:vercel`.',
      );
      continue;
    }
    const medida = medirCarpeta(carpeta);
    const mb = medida.bytes / BYTES_POR_MB;
    mediciones.push({ servicio: nombre, carpeta: relativa, ...medida, mb });
    if (mb > LIMITE_FUNCION_MB) {
      errores.push(
        `servicio «${nombre}»: ${relativa} pesa ${mb.toFixed(1)} MB; el límite acordado es ` +
          `${LIMITE_FUNCION_MB} MB por función (T-65 #384). Revisa qué dependencia nueva traza ` +
          'empaquetar-vercel.mjs antes de subir el límite.',
      );
    }
    if (medida.mapas.length > 0) {
      errores.push(
        `servicio «${nombre}»: ${relativa} trae ${medida.mapas.length} mapas de fuentes ` +
          `(${medida.mapas.slice(0, 3).join(', ')}…); la función no los usa.`,
      );
    }
  }
  return { mediciones, errores };
}

const esPrincipal =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const raizRepo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const archivo = path.resolve(process.argv[2] ?? path.join(raizRepo, 'vercel.json'));
  const config = JSON.parse(readFileSync(archivo, 'utf8'));
  const { mediciones, errores } = verificarTamanos(config, path.dirname(archivo));
  let total = 0;
  for (const { servicio, carpeta, archivos, mb } of mediciones) {
    total += mb;
    console.log(
      `  servicio «${servicio}» (${carpeta}): ${mb.toFixed(1)} MB en ${archivos} archivos`,
    );
  }
  console.log(`  total por despliegue, sin la web: ${total.toFixed(1)} MB`);
  if (errores.length > 0) {
    for (const error of errores) console.error(`[tamano-funciones-vercel] ${error}`);
    process.exit(1);
  }
  console.log(`[tamano-funciones-vercel] Cada función pesa ${LIMITE_FUNCION_MB} MB como máximo.`);
}
