/**
 * Datos y ayudas de los casos de HU-A08 · Automatizaciones (#81): la evaluación de las 07:00 y los
 * eventos corridos a mano con `tarea-automatizaciones` (apps/api), con el momento fijo (`--ahora`)
 * y limitada a la empresa del escenario (`--empresa`), así no toca los datos de los otros escenarios.
 */
import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { bd } from './datos.js';
import { entornoTareas } from './datos-certificados.js';

const TAREA = resolve(import.meta.dirname, '../../apps/api/dist/tarea-automatizaciones.js');
const HORA_MS = 3_600_000;

export interface ResumenAutomatizaciones {
  automatizaciones: number;
  pedidos: number;
  reencolados: number;
  fallidos: number;
}

export type Evento =
  | 'matricula_creada'
  | 'curso_por_vencer'
  | 'certificado_por_vencer'
  | 'inactividad'
  | 'curso_desaprobado';

/**
 * Corre las automatizaciones: sin `evento`, la evaluación diaria de las empresas; con `evento`, la
 * entrega de ese evento para las matrículas (como la entregaría la cola).
 */
export async function correrAutomatizaciones(d: {
  ahora: Date;
  empresas?: string[];
  evento?: { nombre: 'matricula_creada' | 'curso_desaprobado'; matriculas: string[] };
}): Promise<ResumenAutomatizaciones> {
  const argumentos = [
    TAREA,
    `--ahora=${d.ahora.toISOString()}`,
    ...(d.empresas ?? []).map((e) => `--empresa=${e}`),
    ...(d.evento ? [`--evento=${d.evento.nombre}:${d.evento.matriculas.join(',')}`] : []),
  ];
  const { stdout } = await promisify(execFile)(process.execPath, argumentos, {
    cwd: resolve(import.meta.dirname, '../../apps/api'),
    env: entornoTareas(),
    timeout: 90_000,
  });
  const ultima = stdout.trim().split('\n').at(-1) ?? '{}';
  return JSON.parse(ultima) as ResumenAutomatizaciones;
}

/** Hora de Lima (0 a 23) de un momento. */
export function horaLima(momento: Date): number {
  return Number(
    new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(momento),
  );
}

/**
 * Un momento de día en Lima (RN-NOT-02): ahora si son de 07:00 a 20:59; si es de noche, las 07:05
 * siguientes. Así lo que se pide sale en el momento.
 */
export function momentoDeDia(): Date {
  const ahora = new Date();
  const hora = horaLima(ahora);
  if (hora >= 7 && hora < 21) return ahora;
  const lima = new Date(ahora.getTime() - 5 * HORA_MS);
  const dia = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate());
  // 07:05 de Lima = 12:05 UTC; de 21:00 a 23:59 es el día siguiente.
  return new Date(dia + (hora >= 21 ? 24 : 0) * HORA_MS + 12 * HORA_MS + 5 * 60_000);
}

/** Automatización creada como dueño de las tablas, con la fecha de creación indicada. */
export async function crearAutomatizacion(d: {
  empresa: string;
  nombre: string;
  evento: Evento;
  dias: number;
  activa?: boolean;
  creada?: Date;
}): Promise<string> {
  const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
    where: { clave_canal: { clave: `automatizacion_${d.evento}`, canal: 'correo' } },
    select: { id: true },
  });
  return (
    await bd().automatizacion.create({
      data: {
        empresa_id: d.empresa,
        nombre: d.nombre,
        evento: d.evento,
        dias: d.dias,
        plantilla_id: plantilla.id,
        activa: d.activa ?? true,
        creado_en: d.creada ?? new Date(Date.now() - 30 * 24 * HORA_MS),
      },
    })
  ).id;
}

/** Último avance de una matrícula: una lección en curso con esa fecha. */
export async function ultimoAvance(
  matricula: string,
  leccion: string,
  cuando: Date,
): Promise<void> {
  await bd().progresoLeccion.upsert({
    where: { matricula_id_leccion_id: { matricula_id: matricula, leccion_id: leccion } },
    create: {
      matricula_id: matricula,
      leccion_id: leccion,
      estado: 'en_curso',
      pct_visto: 40,
      creado_en: cuando,
    },
    update: {},
  });
  // @updatedAt pone la hora actual al escribir: se fija la del escenario.
  await bd()
    .$executeRaw`UPDATE progreso_leccion SET actualizado_en = ${cuando} WHERE matricula_id = ${matricula}::uuid`;
}

export interface EnvioAutomatizacion {
  canal: string;
  estado: string;
  referencia_id: string | null;
  proveedor_id: string | null;
}

/** Envíos de una automatización a un trabajador, del más antiguo al más reciente. */
export function enviosDe(automatizacion: string, usuario: string): Promise<EnvioAutomatizacion[]> {
  return bd().envioMensaje.findMany({
    where: { automatizacion_id: automatizacion, usuario_id: usuario },
    orderBy: { creado_en: 'asc' },
    select: { canal: true, estado: true, referencia_id: true, proveedor_id: true },
  });
}

/** Notificaciones de la campana que dejó una automatización a un trabajador. */
export async function campanasDe(usuario: string): Promise<number> {
  return bd().notificacion.count({ where: { usuario_id: usuario, tipo: 'automatizacion' } });
}
