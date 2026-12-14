// Verifica que vercel.json respete dos límites de Vercel (T-36 #266):
//
// 1. Funciones por despliegue en el plan Hobby: 12. Con 13 servicios, desde #241 cada despliegue
//    de producción falló con `exceeded_serverless_functions_per_deployment` («No more than 12
//    Serverless Functions can be added to a Deployment on the Hobby plan»).
// 2. Disparadores por función: uno solo de tipo `queue/v2beta` (la vista previa de #270 falló con
//    «experimentalTriggers can only have one item for queue/v2beta») y 10 en total (el esquema
//    rechazó 11 con «experimentalTriggers should NOT have more than 10 items»). Un disparador cubre
//    varios temas con un comodín (`r60-*`).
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
export const LIMITE_DISPARADORES_COLA_POR_FUNCION = 1;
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
      const lista = opciones?.experimentalTriggers ?? [];
      const deCola = lista.filter((d) => d?.type === 'queue/v2beta').length;
      funciones.push({ origen: `${origen} «${patron}»`, disparadores: lista.length, deCola });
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
        'despliegue. Un tema nuevo va en uno de los perfiles de colas (consumidores-vercel.ts).',
    );
  }
  for (const { origen, disparadores, deCola } of contarDisparadores(config)) {
    if (deCola > LIMITE_DISPARADORES_COLA_POR_FUNCION) {
      errores.push(
        `${origen} tiene ${deCola} disparadores queue/v2beta; Vercel admite ` +
          `${LIMITE_DISPARADORES_COLA_POR_FUNCION} por función. Usa un tema comodín del perfil ` +
          '(<perfil>-*) en lugar de un disparador por tema.',
      );
    }
    if (disparadores > LIMITE_DISPARADORES_POR_FUNCION) {
      errores.push(
        `${origen} tiene ${disparadores} disparadores; Vercel admite ` +
          `${LIMITE_DISPARADORES_POR_FUNCION} por función.`,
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
  for (const { origen, disparadores, deCola } of contarDisparadores(config)) {
    console.log(`  ${origen}: ${disparadores} disparadores (${deCola} queue/v2beta)`);
  }
  const errores = verificar(config);
  if (errores.length > 0) {
    for (const error of errores) console.error(`[funciones-vercel] vercel.json ${error}`);
    process.exit(1);
  }
  console.log(
    `[funciones-vercel] ${total} de ${LIMITE_FUNCIONES_VERCEL} funciones como máximo; ` +
      `${LIMITE_DISPARADORES_COLA_POR_FUNCION} disparador queue/v2beta por función como máximo.`,
  );
}
