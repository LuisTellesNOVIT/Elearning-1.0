import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { resolve } from 'node:path';
import { ROL_API } from '../alcance.js';
import { validarUrlBaseDatos } from '../conexion.js';

/**
 * Migraciones en cada despliegue de Vercel (#55).
 *
 * - Solo corre en un build de Vercel (`VERCEL_ENV` = production o preview). En local y en la CI
 *   no hace nada: ahí se usa `pnpm --filter @novit/db migrate:deploy`.
 * - Usa la conexión directa de la rama de Neon del despliegue: `DATABASE_URL_UNPOOLED` (la pone
 *   la integración de Neon) o, si no existe, `DATABASE_URL`. Nunca una URL con «-pooler».
 * - Nunca migra con el rol de la API (`novit_api`, #142): las migraciones las corre el dueño de las
 *   tablas. Si `DATABASE_URL` ya es la de la API, falta `DATABASE_URL_UNPOOLED` con la del dueño.
 * - En una vista previa se niega a migrar la rama principal de Neon (`BASE_DATOS_HOST_PRINCIPAL`):
 *   cada PR debe tener su propia rama. En producción exige esa rama.
 * - Solo ejecuta `prisma migrate deploy`. Nunca carga la semilla.
 */

export const COMANDO_MIGRACION = ['exec', 'prisma', 'migrate', 'deploy'] as const;

export type PlanMigracion =
  | { accion: 'omitir'; motivo: string }
  | {
      accion: 'aplicar';
      ambiente: 'production' | 'preview';
      origen: 'DATABASE_URL_UNPOOLED' | 'DATABASE_URL';
      url: string;
      host: string;
    };

export class ErrorMigracion extends Error {
  override readonly name = 'ErrorMigracion';
}

function texto(valor: string | undefined): string | undefined {
  const limpio = valor?.trim();
  return limpio === undefined || limpio === '' ? undefined : limpio;
}

/** Host sin el sufijo «-pooler» de Neon, para comparar la conexión directa con la agrupada. */
export function hostBase(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/-pooler(?=\.)/, '');
}

export function planificarMigracion(entorno: NodeJS.ProcessEnv): PlanMigracion {
  const ambiente = texto(entorno.VERCEL_ENV);
  if (ambiente !== 'production' && ambiente !== 'preview') {
    return {
      accion: 'omitir',
      motivo:
        `No es un despliegue de Vercel (VERCEL_ENV=${ambiente ?? 'sin definir'}): no se migra. ` +
        'Para migrar a mano usa pnpm --filter @novit/db migrate:deploy.',
    };
  }

  const directa = texto(entorno.DATABASE_URL_UNPOOLED);
  const origen = directa ? 'DATABASE_URL_UNPOOLED' : 'DATABASE_URL';
  const url = directa ?? texto(entorno.DATABASE_URL);
  if (url === undefined) {
    throw new ErrorMigracion(
      'Falta DATABASE_URL_UNPOOLED (o DATABASE_URL). Instala la integración de Neon en el ' +
        'proyecto de Vercel o define la URL directa de la rama.',
    );
  }
  let host: string;
  let usuario: string;
  try {
    const analizada = new URL(validarUrlBaseDatos(url));
    host = analizada.hostname.toLowerCase();
    usuario = decodeURIComponent(analizada.username).toLowerCase();
  } catch (error) {
    // El mensaje de validarUrlBaseDatos habla de DATABASE_URL y nunca incluye la URL.
    throw new ErrorMigracion(`${origen}: ${(error as Error).message}`);
  }
  if (usuario === ROL_API) {
    throw new ErrorMigracion(
      `${origen} usa el rol de la API (${ROL_API}), que no es dueño de las tablas y no puede ` +
        'migrar. Define DATABASE_URL_UNPOOLED con la URL directa del dueño de la rama (#142).',
    );
  }
  if (host.includes('-pooler.')) {
    throw new ErrorMigracion(
      `${origen} usa el pooler de Neon (${host}). Las migraciones necesitan la conexión directa: ` +
        'define DATABASE_URL_UNPOOLED con la URL sin «-pooler».',
    );
  }

  const principal = texto(entorno.BASE_DATOS_HOST_PRINCIPAL);
  if (principal === undefined) {
    throw new ErrorMigracion(
      'Falta BASE_DATOS_HOST_PRINCIPAL: el host de la rama principal de Neon, para no migrar ' +
        'por error la base del ambiente de pruebas desde un PR.',
    );
  }
  const esPrincipal = hostBase(host) === hostBase(principal);
  if (ambiente === 'preview' && esPrincipal) {
    throw new ErrorMigracion(
      'Esta vista previa apunta a la rama principal de Neon. Activa en la integración de Neon ' +
        'una rama por cada vista previa; no se migra la base compartida desde un PR.',
    );
  }
  if (ambiente === 'production' && !esPrincipal) {
    throw new ErrorMigracion(
      `El despliegue de producción apunta a ${host}, que no es la rama principal ` +
        `(BASE_DATOS_HOST_PRINCIPAL=${principal}). Revisa las variables del proyecto.`,
    );
  }

  return { accion: 'aplicar', ambiente, origen, url, host };
}

type Ejecutor = (
  comando: string,
  argumentos: readonly string[],
  opciones: { cwd: string; env: NodeJS.ProcessEnv; stdio: 'inherit' },
) => Pick<SpawnSyncReturns<Buffer>, 'status' | 'error'>;

const ejecutorPorDefecto: Ejecutor = (comando, argumentos, opciones) =>
  spawnSync(comando, argumentos, opciones);

/** Carpeta de @novit/db (vale desde src/despliegue y desde dist/despliegue). */
export const CARPETA_PAQUETE = resolve(import.meta.dirname, '../..');

/**
 * Ejecuta el plan. Devuelve el código de salida del proceso. Registra el host, nunca la URL
 * (lleva la clave).
 */
export function migrarDespliegue(
  entorno: NodeJS.ProcessEnv = process.env,
  ejecutar: Ejecutor = ejecutorPorDefecto,
  registrar: (mensaje: string) => void = console.log,
): number {
  let plan: PlanMigracion;
  try {
    plan = planificarMigracion(entorno);
  } catch (error) {
    if (!(error instanceof ErrorMigracion)) throw error;
    registrar(`[migraciones] ${error.message}`);
    return 1;
  }
  if (plan.accion === 'omitir') {
    registrar(`[migraciones] ${plan.motivo}`);
    return 0;
  }
  registrar(
    `[migraciones] Vercel ${plan.ambiente}: prisma migrate deploy en ${plan.host} ` +
      `(${plan.origen}). Sin semilla.`,
  );
  const resultado = ejecutar('pnpm', COMANDO_MIGRACION, {
    cwd: CARPETA_PAQUETE,
    env: { ...entorno, DATABASE_URL: plan.url },
    stdio: 'inherit',
  });
  if (resultado.error) {
    registrar(`[migraciones] No se pudo ejecutar prisma: ${resultado.error.message}`);
    return 1;
  }
  return resultado.status ?? 1;
}
