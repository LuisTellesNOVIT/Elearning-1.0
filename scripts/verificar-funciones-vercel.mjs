// Verifica que vercel.json respete dos límites de Vercel (T-36 #266):
//
// 1. Funciones por despliegue en el plan Hobby: 12. Con 13 servicios, desde #241 cada despliegue
//    de producción falló con `exceeded_serverless_functions_per_deployment` («No more than 12
//    Serverless Functions can be added to a Deployment on the Hobby plan»).
// 2. Disparadores por función: 10. Con 11 en una función, la vista previa de #270 falló con
//    «experimentalTriggers should NOT have more than 10 items» (validación del esquema).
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
export const LIMITE_DISPARADORES_POR_FUNCION = 10;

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

/** Disparadores de cada patrón de `functions`, en los servicios y en el nivel superior. */
export function contarDisparadores(config) {
  const funciones = [];
  const agregar = (origen, mapa) => {
    for (const [patron, opciones] of Object.entries(mapa ?? {})) {
      const disparadores = opciones?.experimentalTriggers?.length ?? 0;
      funciones.push({ origen: `${origen} «${patron}»`, disparadores });
    }
  };
  for (const [nombre, servicio] of Object.entries(config.services ?? {})) {
    agregar(`servicio «${nombre}», función`, servicio?.functions);
  }
  agregar('función del nivel superior', config.functions);
  return funciones;
}

/** Errores de la configuración frente a los dos límites; vacío si los respeta. */
export function verificar(config) {
  const errores = [];
  const { total } = contarFunciones(config);
  if (total > LIMITE_FUNCIONES_VERCEL) {
    errores.push(
      `declara ${total} funciones; el plan Hobby de Vercel admite ${LIMITE_FUNCIONES_VERCEL} por ` +
        'despliegue. Agrega el tema nuevo como un disparador más de un servicio de colas.',
    );
  }
  for (const { origen, disparadores } of contarDisparadores(config)) {
    if (disparadores > LIMITE_DISPARADORES_POR_FUNCION) {
      errores.push(
        `${origen} tiene ${disparadores} disparadores; Vercel admite ` +
          `${LIMITE_DISPARADORES_POR_FUNCION} por función. Pasa temas a otro grupo de colas.`,
      );
    }
  }
  return errores;
}

const esPrincipal =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const archivo = path.resolve(process.argv[2] ?? path.join(raiz, 'vercel.json'));
  const config = JSON.parse(readFileSync(archivo, 'utf8'));
  const { total, detalle } = contarFunciones(config);
  for (const { origen, funciones } of detalle) console.log(`  ${origen}: ${funciones}`);
  for (const { origen, disparadores } of contarDisparadores(config)) {
    console.log(`  ${origen}: ${disparadores} disparadores`);
  }
  const errores = verificar(config);
  if (errores.length > 0) {
    for (const error of errores) console.error(`[funciones-vercel] vercel.json ${error}`);
    process.exit(1);
  }
  console.log(
    `[funciones-vercel] ${total} de ${LIMITE_FUNCIONES_VERCEL} funciones como máximo; ` +
      `${LIMITE_DISPARADORES_POR_FUNCION} disparadores por función como máximo.`,
  );
}
