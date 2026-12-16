/**
 * Datos y ayudas de los casos de HU-T10 · Logros (#88): los jobs de logros corridos a mano con
 * `tarea-logros` (apps/api), con el momento fijo (`--ahora`) y limitados a la empresa del escenario
 * (`--empresa`), así no tocan los datos de otros escenarios. Las semanas y los días son los de Lima
 * (UTC−5), nunca los del reloj UTC (#329, #338).
 */
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { bd } from './datos.js';
import { entornoTareas } from './datos-certificados.js';

const TAREA = resolve(import.meta.dirname, '../../apps/api/dist/tarea-logros.js');
const DIA_MS = 86_400_000;
const LIMA_MS = 5 * 3_600_000;

/** Lunes 00:00 de Lima (05:00 UTC) de la semana de `instante`, desplazado `semanas`. */
export function lunesLima(instante: Date, semanas = 0): Date {
  const local = new Date(instante.getTime() - LIMA_MS);
  const dia = (local.getUTCDay() + 6) % 7; // 0 = lunes
  const lunes = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dia);
  return new Date(lunes + LIMA_MS + semanas * 7 * DIA_MS);
}

/** Las 00:30 de Lima de hoy (o de ayer, si todavía no son las 00:30). */
export function ultimas0030(ahora = new Date()): Date {
  const local = new Date(ahora.getTime() - LIMA_MS);
  const hoy = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const corrida = hoy + LIMA_MS + 30 * 60_000;
  return new Date(corrida <= ahora.getTime() ? corrida : corrida - DIA_MS);
}

/** Corre un proceso de logros (racha, diaria o retroactivo) para las empresas del escenario. */
export async function correrLogros(
  modo: 'racha' | 'diaria' | 'retroactivo',
  empresas: string[],
  ahora: Date,
): Promise<Record<string, unknown>> {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      TAREA,
      `--modo=${modo}`,
      `--ahora=${ahora.toISOString()}`,
      ...empresas.map((e) => `--empresa=${e}`),
    ],
    { cwd: resolve(import.meta.dirname, '../../apps/api'), env: entornoTareas(), timeout: 90_000 },
  );
  return JSON.parse(stdout.trim().split('\n').at(-1) ?? '{}') as Record<string, unknown>;
}

export async function puntosDe(usuario: string): Promise<number> {
  const r = await bd().registroPuntos.aggregate({
    where: { usuario_id: usuario },
    _sum: { puntos: true },
  });
  return r._sum.puntos ?? 0;
}

/** Claves de las insignias de la persona, ordenadas. */
export async function insigniasDe(usuario: string): Promise<string[]> {
  const filas = await bd().insigniaUsuario.findMany({
    where: { usuario_id: usuario },
    select: { insignia: { select: { clave: true } } },
  });
  return filas.map((f) => f.insignia.clave).sort();
}

/** Avisos de la campana de la persona de un tipo (insignia, nivel, certificado…). */
export async function campanaDe(usuario: string, tipo?: string): Promise<string[]> {
  const filas = await bd().notificacion.findMany({
    where: { usuario_id: usuario, ...(tipo === undefined ? {} : { tipo }) },
    orderBy: { creado_en: 'asc' },
    select: { titulo: true },
  });
  return filas.map((f) => f.titulo);
}

/** Puntos sueltos del libro, como si los hubiera ganado antes (sin pasar por los ganchos). */
export async function darPuntos(
  usuario: string,
  motivo: 'leccion' | 'curso_aprobado' | 'comunidad',
  puntos: number,
  veces: number,
  creado_en = new Date(),
): Promise<void> {
  await bd().registroPuntos.createMany({
    data: Array.from({ length: veces }, () => ({
      usuario_id: usuario,
      puntos,
      motivo,
      referencia_id: randomUUID(),
      creado_en,
    })),
  });
}

/** Insignia ya obtenida (sin pasar por los ganchos). */
export async function darInsignia(usuario: string, clave: string): Promise<void> {
  const insignia = await bd().insignia.findUniqueOrThrow({ where: { clave } });
  await bd().insigniaUsuario.create({
    data: { usuario_id: usuario, insignia_id: insignia.id, obtenida_en: new Date() },
  });
}
