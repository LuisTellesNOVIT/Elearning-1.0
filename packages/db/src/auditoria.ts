import { isIP } from 'node:net';
import type { Prisma, PrismaClient } from './generado/client.js';

// Registro de auditoría de acciones sensibles (RN-SEG-12, tabla `registro_auditoria`, issue #53).
//
// - Guarda actor (usuario y empresa), acción, entidad, antes, después e IP.
// - Solo inserción: la base rechaza UPDATE, DELETE y TRUNCATE (migración 20261213020000).
// - Se conservan 2 años (plazo legal confirmado por NOVIT en #102): `depurarRegistroAuditoria`
//   borra los registros más antiguos y la base rechaza borrar uno más reciente.
// - No guarda contraseñas, códigos ni secretos: `antes` y `despues` pasan por
//   `quitarDatosSensibles` y la base rechaza un documento que aún los traiga.

/** Valor con el que se reemplaza un dato sensible en `antes` y `despues`. */
export const VALOR_OMITIDO = '[omitido]';

/** Largos máximos de la tabla en 03-modelo-de-datos.md, sección 4.15. */
export const LARGO_MAXIMO_ACCION = 60;
export const LARGO_MAXIMO_ENTIDAD = 40;

/**
 * Palabras de un nombre de campo que indican un dato sensible. Se comparan con el nombre llevado a
 * snake_case en minúscula y separado en palabras: `password_hash`, `passwordHash`, `x-api-key`.
 *
 * `codigo` y `clave` solos no se omiten: `curso.codigo`, `certificado.codigo`, `rol.clave` y
 * `permiso.clave` son identificadores públicos que sirven en la auditoría. Los códigos secretos se
 * guardan como `codigo_hash`, `otp_hash` o `codigos_recuperacion` y sí se omiten.
 *
 * La función SQL `auditoria_clave_sensible` aplica la misma regla; la prueba de integración
 * comprueba que ambas coinciden.
 */
export const PATRON_CLAVE_SENSIBLE =
  /(^|_)(password|passwd|contrasena|contraseña|pin|token|otp|secret|secreto|secreta|secretos|apikey|authorization|cookie)(_|$)|(^|_)api_key(_|$)|(^|_)codigos?_(recuperacion|verificacion)(_|$)|_hash$/;

/** Lleva un nombre de campo a snake_case en minúscula: `passwordHash` → `password_hash`. */
function normalizarClave(clave: string): string {
  return clave
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/-/g, '_')
    .toLowerCase();
}

/** Indica si un nombre de campo corresponde a una contraseña, un código o un secreto. */
export function esClaveSensible(clave: string): boolean {
  return PATRON_CLAVE_SENSIBLE.test(normalizarClave(clave));
}

/**
 * Copia el documento reemplazando por `VALOR_OMITIDO` el valor de todo campo sensible, en cualquier
 * nivel. Los valores booleanos y nulos se conservan: no pueden contener un secreto y dicen, por
 * ejemplo, si `debe_cambiar_password` cambió. Los `Date` se guardan en ISO 8601.
 */
export function quitarDatosSensibles(valor: unknown): Prisma.InputJsonValue | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'bigint') return valor.toString();
  if (Array.isArray(valor)) return valor.map((v) => quitarDatosSensibles(v));
  if (typeof valor === 'object') {
    const limpio: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [clave, v] of Object.entries(valor)) {
      if (v === undefined) continue;
      const conservar = v === null || typeof v === 'boolean' || !esClaveSensible(clave);
      limpio[clave] = conservar ? quitarDatosSensibles(v) : VALOR_OMITIDO;
    }
    return limpio;
  }
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean') {
    return valor;
  }
  // Funciones y símbolos no son datos de auditoría.
  return null;
}

/**
 * Normaliza la IP de la solicitud para la columna INET. Quita el prefijo IPv4 mapeado en IPv6
 * (`::ffff:203.0.113.7` → `203.0.113.7`) y devuelve null si no es una IP válida.
 */
export function normalizarIp(ip: string | null | undefined): string | null {
  if (ip === null || ip === undefined) return null;
  let limpia = ip.trim();
  const mapeada = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(limpia);
  if (mapeada?.[1] !== undefined) limpia = mapeada[1];
  return isIP(limpia) === 0 ? null : limpia;
}

/** Datos de un registro de auditoría. */
export interface EntradaAuditoria {
  /** Acción en minúscula, p. ej. `login`, `banco.importar`, `integracion.rotar_secreto`. */
  accion: string;
  /** Tabla o recurso afectado, p. ej. `usuario`, `integracion`. */
  entidad: string;
  entidad_id?: string | null;
  /** Usuario que hizo la acción; nulo si no hay sesión (p. ej. un login fallido). */
  usuario_id?: string | null;
  /** Empresa del alcance de la acción; nula para acciones de plataforma. */
  empresa_id?: string | null;
  antes?: unknown;
  despues?: unknown;
  ip?: string | null;
}

/** Lo único que la auditoría necesita del cliente: sirve el cliente o una transacción. */
export interface ClienteAuditoria {
  registroAuditoria: {
    create(args: { data: Prisma.RegistroAuditoriaUncheckedCreateInput }): PromiseLike<unknown>;
  };
}

/** Prepara la fila: valida largos, quita datos sensibles y normaliza la IP. */
export function prepararRegistroAuditoria(
  entrada: EntradaAuditoria,
): Prisma.RegistroAuditoriaUncheckedCreateInput {
  const accion = entrada.accion.trim();
  const entidad = entrada.entidad.trim();
  if (accion === '' || accion.length > LARGO_MAXIMO_ACCION) {
    throw new RangeError(
      `La acción de auditoría debe tener de 1 a ${LARGO_MAXIMO_ACCION} caracteres.`,
    );
  }
  if (entidad === '' || entidad.length > LARGO_MAXIMO_ENTIDAD) {
    throw new RangeError(
      `La entidad de auditoría debe tener de 1 a ${LARGO_MAXIMO_ENTIDAD} caracteres.`,
    );
  }
  const antes = quitarDatosSensibles(entrada.antes);
  const despues = quitarDatosSensibles(entrada.despues);
  return {
    accion,
    entidad,
    entidad_id: entrada.entidad_id ?? null,
    usuario_id: entrada.usuario_id ?? null,
    empresa_id: entrada.empresa_id ?? null,
    // En Prisma, null en un campo Json? se escribe como Prisma.DbNull; undefined deja la columna nula.
    ...(antes === null ? {} : { antes }),
    ...(despues === null ? {} : { despues }),
    ip: normalizarIp(entrada.ip),
  };
}

/**
 * Inserta un registro de auditoría. Para que la acción y su registro se confirmen o se deshagan
 * juntos, pásale la misma transacción en la que se hace el cambio.
 */
export async function registrarAuditoria(
  cliente: ClienteAuditoria,
  entrada: EntradaAuditoria,
): Promise<void> {
  await cliente.registroAuditoria.create({ data: prepararRegistroAuditoria(entrada) });
}

/** Plazo de conservación de la auditoría (RN-SEG-12, confirmado por NOVIT en #102). */
export const PLAZO_CONSERVACION_AUDITORIA_ANOS = 2;

/** Acción con la que queda auditada cada depuración (RN-SEG-12 audita las eliminaciones). */
export const ACCION_DEPURAR_AUDITORIA = 'auditoria.depurar';

/** Lo único que la depuración necesita del cliente. */
export type ClienteDepuracion = Pick<PrismaClient, '$queryRaw'>;

/**
 * Borra los registros de auditoría con más de 2 años y, si borró alguno, deja un registro
 * `auditoria.depurar` con la cantidad. Todo en una sola sentencia: o pasan las dos cosas o
 * ninguna. Usa la hora de la base, la misma con la que el trigger decide qué se puede borrar.
 * Devuelve cuántos registros borró.
 */
export async function depurarRegistroAuditoria(cliente: ClienteDepuracion): Promise<number> {
  const filas = await cliente.$queryRaw<{ eliminados: number }[]>`
    WITH borrados AS (
      DELETE FROM registro_auditoria
      WHERE creado_en < now() - make_interval(years => ${PLAZO_CONSERVACION_AUDITORIA_ANOS}::int)
      RETURNING 1
    ), total AS (
      SELECT count(*)::int AS eliminados FROM borrados
    ), registro AS (
      INSERT INTO registro_auditoria (accion, entidad, despues)
      SELECT ${ACCION_DEPURAR_AUDITORIA}, 'registro_auditoria',
             jsonb_build_object('eliminados', eliminados,
                                'plazo_anos', ${PLAZO_CONSERVACION_AUDITORIA_ANOS}::int)
      FROM total WHERE eliminados > 0
    )
    SELECT eliminados FROM total`;
  return filas[0]?.eliminados ?? 0;
}
