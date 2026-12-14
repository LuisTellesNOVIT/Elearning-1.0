// Verifica que vercel.json no declare más funciones de las que admite el plan Hobby de Vercel
// (T-36 #266). Con 13 servicios, desde #241 cada despliegue de producción falló con
// `exceeded_serverless_functions_per_deployment` («No more than 12 Serverless Functions can be
// added to a Deployment on the Hobby plan»).
//
// Cuenta, por servicio, una función o una por patrón de `functions` si declara más de uno; y en el
// nivel superior, una por patrón de `functions`. Cada servicio NestJS publica una sola función (su
// main.js o index.js), y la web de Next.js cuenta como una: con 12 servicios el despliegue de #242
// se publicó y con 13 (#241) no. Varios disparadores en una función no suman funciones.
//
// Uso: node scripts/verificar-funciones-vercel.mjs [ruta de vercel.json]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMITE_FUNCIONES_VERCEL = 12;

/** Funciones que declara una configuración de vercel.json, con el detalle por origen. */
export function contarFunciones(config) {
  const detalle = [];
  for (const [nombre, servicio] of Object.entries(config.services ?? {})) {
    const patrones = Object.keys(servicio?.functions ?? {}).length;
    detalle.push({ origen: `servicio «${nombre}»`, funciones: Math.max(1, patrones) });
  }
  const superiores = Object.keys(config.functions ?? {}).length;
  if (superiores > 0)
    detalle.push({ origen: 'functions del nivel superior', funciones: superiores });
  return { total: detalle.reduce((suma, d) => suma + d.funciones, 0), detalle };
}

const esPrincipal =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const archivo = path.resolve(process.argv[2] ?? path.join(raiz, 'vercel.json'));
  const { total, detalle } = contarFunciones(JSON.parse(readFileSync(archivo, 'utf8')));
  for (const { origen, funciones } of detalle) console.log(`  ${origen}: ${funciones}`);
  if (total > LIMITE_FUNCIONES_VERCEL) {
    console.error(
      `[funciones-vercel] ${path.relative(process.cwd(), archivo) || archivo} declara ${total} funciones; ` +
        `el plan Hobby de Vercel admite ${LIMITE_FUNCIONES_VERCEL} por despliegue. ` +
        'Agrega el tema nuevo como un disparador más del servicio «colas» en lugar de un servicio nuevo.',
    );
    process.exit(1);
  }
  console.log(`[funciones-vercel] ${total} de ${LIMITE_FUNCIONES_VERCEL} funciones como máximo.`);
}
