/**
 * Cliente de Inicio del trabajador (HU-T02, #62): GET /me/inicio con los cursos obligatorios
 * pendientes (#154) y «Continúa donde lo dejaste» (#155).
 */
import {
  type Comunidad,
  misComunidades,
  type Publicacion,
  publicaciones,
  RUTA_COMUNIDADES,
  rutaPublicaciones,
} from './comunidades';
import type { MiMatricula } from './cursos';
import { RUTA_ENCUESTAS_PENDIENTES } from './encuestas';
import { type InsigniaLogros, type Logros, RUTA_MIS_LOGROS } from './logros';
import { type RutaPrecarga, VALOR_PRECARGA } from './precarga';
import type { MiPractica } from './practicas';
import type { RepasoPendiente } from './repasos';
import { cursoAprobado, type MiRuta, RUTA_MIS_RUTAS } from './rutas';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface LeccionParaReanudar {
  id: string;
  titulo: string;
  tipo: string;
  duracion_min: number;
  modulo: { titulo: string; orden: number };
}

/** «Certificados por vencer» (#155; P-103 #201, punto 7; HU-T08 #70). */
export interface CertificadoPorVencer {
  id: string;
  codigo: string;
  curso: { id: string; titulo: string };
  vence_en: string;
  recertificacion_matricula_id: string | null;
}

/** Curso por terminar en la ventana de «Cómo estoy» (T-168 #615). */
export interface CursoPorTerminar {
  curso_id: string;
  titulo: string;
  avance_pct: number;
  fecha_limite: string | null;
}

export interface DatosInicio {
  pendientes: MiMatricula[];
  continuar: {
    matricula: MiMatricula;
    leccion: LeccionParaReanudar | null;
    /** T-159 (#598): lo que lleva hecho del curso. */
    resumen: { lecciones: number; completadas: number; minutos_faltan: number };
    actividad_en: string;
  } | null;
  certificados_por_vencer: CertificadoPorVencer[];
  /** «Cómo estoy» (T-159 #598). */
  situacion: {
    por_terminar: CursoPorTerminar[];
    certificados_vigentes: number;
    proximo_vencimiento: string | null;
  };
  /** T-160 (#601): repasos por responder. */
  repasos: RepasoPendiente[];
  /** T-170 (#621): prácticas en el puesto. */
  practicas: MiPractica[];
}

/**
 * Lo guardado con una pantalla anterior no trae `situacion` (T-159), `repasos` (T-160) ni `practicas` (T-170), o trae los
 * cursos por terminar como texto (antes de T-168): no sirve.
 */
export const esInicioVigente = (d: unknown): d is DatosInicio =>
  typeof d === 'object' &&
  d !== null &&
  'situacion' in d &&
  'repasos' in d &&
  'practicas' in d &&
  (d as DatosInicio).situacion.por_terminar.every((c) => typeof c === 'object');

export const RUTA_INICIO = '/me/inicio';

export async function datosInicio(): Promise<Respuesta<DatosInicio>> {
  const sesion = await tokenVigente();
  if (!sesion) {
    return {
      ok: false,
      estado: 401,
      error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
    };
  }
  return llamarApi<DatosInicio>(RUTA_INICIO, { metodo: 'GET', token: sesion.token });
}

// ── T-73 (#418): novedades y eventos de sus comunidades y bloque de logros (DF §4.2, #155) ──
// Sin endpoint nuevo: GET /comunidades, GET /comunidades/{id}/publicaciones y GET /me/logros. Lo que
// la especificación no fija (cuántas, qué evento, qué insignias) sigue la propuesta de P-175 (#425).

/** Publicaciones recientes que muestra Inicio (P-175, punto 1). */
export const NOVEDADES_INICIO = 3;
/** Insignias recientes del bloque de logros (P-175, punto 3). */
export const INSIGNIAS_INICIO = 3;
const FILTRO_NOVEDADES = { por_pagina: NOVEDADES_INICIO } as const;
const FILTRO_EVENTOS = { tipo: 'evento', por_pagina: 20 } as const;

/**
 * Lo que la columna de Inicio pide después de lo principal (T-115 #523): se adelanta con prioridad
 * baja para que esté listo cuando la columna aparece, sin quitarle la conexión a lo principal.
 */
export const RUTAS_COLUMNA_INICIO: RutaPrecarga[] = [
  {
    ruta: RUTA_COMUNIDADES,
    prioridad: 'baja',
    siguiente: {
      campo: 'datos.*.id',
      plantilla: [
        rutaPublicaciones(VALOR_PRECARGA, FILTRO_NOVEDADES),
        rutaPublicaciones(VALOR_PRECARGA, FILTRO_EVENTOS),
      ],
    },
  },
  { ruta: RUTA_MIS_LOGROS, prioridad: 'baja' },
  { ruta: RUTA_MIS_RUTAS, prioridad: 'baja' },
  { ruta: RUTA_ENCUESTAS_PENDIENTES, prioridad: 'baja' },
];

/** Largo del extracto de cada novedad. */
export const LARGO_EXTRACTO = 120;

export interface Novedad {
  publicacion: Publicacion;
  comunidad: Pick<Comunidad, 'id' | 'nombre'>;
}

const porFechaDesc = (a: Novedad, b: Novedad) =>
  b.publicacion.creado_en.localeCompare(a.publicacion.creado_en) ||
  b.publicacion.id.localeCompare(a.publicacion.id);

/**
 * Las publicaciones más recientes de todas sus comunidades, sin lo oculto por moderación (que solo ve
 * su autor, RN-COM-07) y sin repetir.
 */
export function novedadesRecientes(
  feeds: { comunidad: Pick<Comunidad, 'id' | 'nombre'>; datos: Publicacion[] }[],
  cuantas = NOVEDADES_INICIO,
): Novedad[] {
  const vistas = new Set<string>();
  const todas: Novedad[] = [];
  for (const f of feeds) {
    for (const p of f.datos) {
      if (p.estado !== 'publicada' || vistas.has(p.id)) continue;
      vistas.add(p.id);
      todas.push({ publicacion: p, comunidad: f.comunidad });
    }
  }
  return todas.sort(porFechaDesc).slice(0, cuantas);
}

/** El evento publicado que todavía no pasó con la fecha más cercana (P-175, punto 2). */
export function proximoEvento(
  feeds: { comunidad: Pick<Comunidad, 'id' | 'nombre'>; datos: Publicacion[] }[],
  ahora = new Date(),
): Novedad | null {
  let elegido: Novedad | null = null;
  for (const f of feeds) {
    for (const p of f.datos) {
      if (p.tipo !== 'evento' || !p.evento || p.estado !== 'publicada') continue;
      if (p.evento.pasado || new Date(p.evento.fecha).getTime() <= ahora.getTime()) continue;
      if (elegido === null || p.evento.fecha < (elegido.publicacion.evento?.fecha ?? '')) {
        elegido = { publicacion: p, comunidad: f.comunidad };
      }
    }
  }
  return elegido;
}

/** Las insignias obtenidas más recientes (P-175, punto 3). */
export function insigniasRecientes(
  insignias: InsigniaLogros[],
  cuantas = INSIGNIAS_INICIO,
): InsigniaLogros[] {
  return insignias
    .filter((i) => i.obtenida)
    .sort((a, b) => (b.obtenida_en ?? '').localeCompare(a.obtenida_en ?? ''))
    .slice(0, cuantas);
}

/** «Rosa Delgado publicó en» o «preguntó en» (prototipo `is.inicio`). */
export const verboNovedad = (p: Pick<Publicacion, 'tipo'>): string =>
  p.tipo === 'pregunta' ? 'preguntó en' : 'publicó en';

/** El texto recortado a 120 caracteres, en una línea. */
export function extracto(texto: string, largo = LARGO_EXTRACTO): string {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  return limpio.length <= largo ? limpio : `${limpio.slice(0, largo - 1).trimEnd()}…`;
}

/** «Jueves 23 de julio · 10:00», en hora de Lima (prototipo `is.inicio`). */
export function fechaProximoEvento(fechaHora: string): string {
  const fecha = new Date(fechaHora);
  const dia = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(fecha);
  const hora = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fecha);
  const limpio = dia.replace(',', '');
  return `${limpio.charAt(0).toUpperCase()}${limpio.slice(1)} · ${hora}`;
}

/**
 * Novedades y próximo evento de sus comunidades: una lista de comunidades y, por cada una, sus
 * publicaciones recientes y sus eventos. Se pide después de mostrar lo principal de Inicio (§11,
 * P-173): no lo retrasa.
 */
export async function datosComunidadesInicio(
  ahora = new Date(),
): Promise<Respuesta<{ comunidades: number; novedades: Novedad[]; evento: Novedad | null }>> {
  const lista = await misComunidades();
  if (!lista.ok) return lista;
  const comunidades = lista.datos.datos.filter((c) => c.estado === 'activa');
  const feeds = await Promise.all(
    comunidades.flatMap((c) => [
      publicaciones(c.id, FILTRO_NOVEDADES),
      publicaciones(c.id, FILTRO_EVENTOS),
    ]),
  );
  for (const r of feeds) if (!r.ok) return r;
  const ok = feeds.flatMap((r) =>
    r.ok
      ? [
          {
            comunidad: { id: r.datos.comunidad.id, nombre: r.datos.comunidad.nombre },
            datos: r.datos.datos,
          },
        ]
      : [],
  );
  return {
    ok: true,
    estado: 200,
    datos: {
      comunidades: comunidades.length,
      novedades: novedadesRecientes(ok.filter((_, i) => i % 2 === 0)),
      evento: proximoEvento(
        ok.filter((_, i) => i % 2 === 1),
        ahora,
      ),
    },
  };
}

// ── T-159 (#598): mi ruta y mi racha ─────────────────────────────────────────

/** La ruta que muestra Inicio: la que tiene más avance entre las que le faltan; si no, la primera. */
export function rutaDeInicio(rutas: readonly MiRuta[]): MiRuta | null {
  const conCursos = rutas.filter((r) => r.cursos.length > 0);
  const faltan = conCursos.filter((r) => !r.cursos.every(cursoAprobado));
  return [...faltan].sort((a, b) => b.avance_pct - a.avance_pct)[0] ?? conCursos[0] ?? null;
}

const SEMANA_MS = 7 * 24 * 3_600_000;
/** Semanas que se dibujan, contando la actual. */
const SEMANAS_VISIBLES = 4;

/**
 * Las semanas de la racha (RN-LOG-04), de la más antigua a la actual, con su lunes en hora de Lima.
 * Solo las que se conocen: las de la racha y la semana en curso.
 */
export function semanasDeRacha(
  {
    racha_semanas: racha,
    semana_activa: activa = false,
  }: Pick<Logros, 'racha_semanas' | 'semana_activa'>,
  ahora = new Date(),
): { lunes: string; hecha: boolean }[] {
  const lima = new Date(ahora.getTime() - 5 * 3_600_000);
  const lunes = lima.getTime() - ((lima.getUTCDay() + 6) % 7) * (SEMANA_MS / 7);
  const cuantas = Math.min(activa ? Math.max(racha, 1) : racha + 1, SEMANAS_VISIBLES);
  const dia = new Intl.DateTimeFormat('es-PE', { timeZone: 'UTC', day: 'numeric', month: 'short' });
  return Array.from({ length: cuantas }, (_, i) => cuantas - 1 - i).map((atras) => ({
    lunes: dia.format(new Date(lunes - atras * SEMANA_MS)).replace('.', ''),
    hecha: atras > 0 || activa,
  }));
}

/** Qué hacer esta semana para no perder la racha. */
export function consejoDeRacha({
  racha_semanas: racha,
  semana_activa: activa = false,
}: Pick<Logros, 'racha_semanas' | 'semana_activa'>): string {
  if (activa) return `Esta semana ya cumpliste. La próxima llegas a ${String(racha + 1)} semanas.`;
  if (racha === 0) return 'Termina una lección esta semana y empieza tu racha.';
  return `Termina una lección hasta el domingo y llegas a ${String(racha + 1)} semanas.`;
}
