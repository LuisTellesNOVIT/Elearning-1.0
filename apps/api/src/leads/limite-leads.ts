import { HttpStatus } from '@nestjs/common';
import { registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import { LIMITE_LEADS_POR_IP, MENSAJE_LIMITE_LEADS } from '@novit/reglas';
import { ErrorApi } from '../comun/error-api.js';

/**
 * Límite de RN-LEA-01 y CP-LEA-08 (#358): como máximo 5 leads creados por IP y aseguradora en la
 * última hora, también con envíos simultáneos y con varias instancias de la API.
 *
 * Cada lead creado deja un registro en registro_auditoria (acción `lead.recibir`, con la IP y el lead),
 * en la misma transacción que lo inserta: solo cuentan los leads creados (P-167) y la cuenta está en
 * la base, no en la memoria de una instancia. Para que dos envíos a la vez no pasen juntos, la
 * transacción toma primero un bloqueo asesor por IP y aseguradora (pg_advisory_xact_lock), cuenta y
 * solo entonces inserta; el bloqueo se suelta al confirmar o deshacer. Las horas las pone la base
 * (registro_auditoria_fecha_servidor), así que todas las instancias usan el mismo reloj.
 */
export const ACCION_LEAD_RECIBIDO = 'lead.recibir';

export type TurnoLeads = { admitida: true } | { admitida: false; esperaSegundos: number };

/**
 * Decide con la cuenta de la ventana: admite si hay menos de 5; si no, los segundos hasta que el
 * más antiguo de la ventana cumpla una hora (Retry-After, al menos 1).
 */
export function turnoLeads(creados: number, primero: Date | null, ahora: Date): TurnoLeads {
  if (creados < LIMITE_LEADS_POR_IP.maximo || primero === null) return { admitida: true };
  const libre = primero.getTime() + LIMITE_LEADS_POR_IP.ventanaMs;
  return {
    admitida: false,
    esperaSegundos: Math.max(1, Math.ceil((libre - ahora.getTime()) / 1000)),
  };
}

/** 429 LIMITE con Retry-After (RN-LEA-01, CP-LEA-08). */
export function errorLimiteLeads(esperaSegundos: number): ErrorApi {
  return new ErrorApi('LIMITE', MENSAJE_LIMITE_LEADS, HttpStatus.TOO_MANY_REQUESTS, undefined, {
    'Retry-After': String(esperaSegundos),
  });
}

/** Leads creados desde la IP para la aseguradora en la última hora, con la hora de la base. */
export async function consultarCupoLeads(
  tx: TransaccionPrisma,
  ip: string | null,
  aseguradoraId: string,
): Promise<TurnoLeads> {
  const segundos = LIMITE_LEADS_POR_IP.ventanaMs / 1000;
  const [fila] = await tx.$queryRaw<{ creados: number; primero: Date | null; ahora: Date }[]>`
    SELECT count(*)::int AS creados, min(ra.creado_en) AS primero, clock_timestamp() AS ahora
    FROM registro_auditoria ra
    JOIN lead l ON l.id = ra.entidad_id
    WHERE ra.accion = ${ACCION_LEAD_RECIBIDO} AND ra.entidad = 'lead'
      AND ra.ip IS NOT DISTINCT FROM ${ip}::inet
      AND l.aseguradora_id = ${aseguradoraId}::uuid
      AND ra.creado_en > clock_timestamp() - make_interval(secs => ${segundos})`;
  return turnoLeads(fila?.creados ?? 0, fila?.primero ?? null, fila?.ahora ?? new Date());
}

/**
 * Reserva el cupo dentro de la transacción que crea el lead: bloqueo asesor por IP y aseguradora y
 * cuenta. Sin cupo lanza 429 y la transacción se deshace sin crear nada.
 */
export async function reservarCupoLeads(
  tx: TransaccionPrisma,
  ip: string | null,
  aseguradoraId: string,
): Promise<void> {
  const clave = `${ACCION_LEAD_RECIBIDO}|${ip ?? 'desconocida'}|${aseguradoraId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${clave}, 0))`;
  const turno = await consultarCupoLeads(tx, ip, aseguradoraId);
  if (!turno.admitida) throw errorLimiteLeads(turno.esperaSegundos);
}

/** Deja el lead creado en la cuenta del límite (misma transacción que lo inserta). */
export async function registrarLeadRecibido(
  tx: TransaccionPrisma,
  leadId: string,
  ip: string | null,
): Promise<void> {
  await registrarAuditoria(tx, {
    accion: ACCION_LEAD_RECIBIDO,
    entidad: 'lead',
    entidad_id: leadId,
    ip,
  });
}
