/**
 * Cliente de Logros y Mi rendimiento del trabajador (HU-T10, #88): GET /me/logros (RN-LOG-01 a
 * RN-LOG-08, P-133 #254) y GET /me/rendimiento (P-134 #255). Solo datos propios.
 */
import type { CodigoEstadoVisible } from './cursos';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface NivelLogros {
  numero: number;
  nombre: string;
  desde: number;
}

export interface InsigniaLogros {
  clave: string;
  nombre: string;
  descripcion: string;
  obtenida: boolean;
  obtenida_en: string | null;
}

export interface MovimientoPuntos {
  id: string;
  motivo: 'leccion' | 'curso_aprobado' | 'racha' | 'comunidad';
  puntos: number;
  descripcion: string;
  creado_en: string;
}

export interface Logros {
  puntos: number;
  nivel: NivelLogros;
  siguiente_nivel: NivelLogros | null;
  faltan: number | null;
  racha_semanas: number;
  /** La semana en curso ya cuenta (T-159 #598). */
  semana_activa?: boolean;
  insignias: InsigniaLogros[];
  insignias_obtenidas: number;
  insignias_total: number;
  movimientos: MovimientoPuntos[];
}

export interface Rendimiento {
  anio: number;
  avance_general: number | null;
  promedio_notas: number | null;
  evaluaciones_del_anio: number;
  horas_anio: number;
  certificados: { vigentes: number; por_vencer: number };
  evolucion: { curso: string; nota: number; nota_minima: number; fecha: string }[];
  nota_minima: number | null;
  notas_por_curso: {
    curso: { id: string; titulo: string };
    estado: { codigo: CodigoEstadoVisible; etiqueta: string };
    nota_final: number | null;
    intentos_usados: number;
    fecha: string | null;
  }[];
  horas_por_mes: { mes: string; etiqueta: string; horas: number }[];
  /** Los datos que suman cada indicador (se abren al tocarlo). */
  sustento: {
    avance: { curso: string; completadas: number; lecciones: number }[];
    notas: { curso: string; nota: number; nota_minima: number; fecha: string }[];
    horas: { curso: string; lecciones: number; minutos: number }[];
    certificados: {
      curso: string;
      codigo: string;
      estado: 'vigente' | 'por_vencer';
      vence_en: string;
    }[];
  };
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

/** Rutas de la API de Logros y Mi rendimiento; las pide también la precarga (T-86 #445). */
export const RUTA_MIS_LOGROS = '/me/logros';
export const RUTA_MI_RENDIMIENTO = '/me/rendimiento';

export async function misLogros(): Promise<Respuesta<Logros>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(RUTA_MIS_LOGROS, { metodo: 'GET', token: sesion.token });
}

export async function miRendimiento(): Promise<Respuesta<Rendimiento>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(RUTA_MI_RENDIMIENTO, { metodo: 'GET', token: sesion.token });
}

/** Ícono de cada insignia por su clave (RN-LOG-06: el ícono se elige en la web). */
export const ICONO_INSIGNIA: Readonly<Record<string, string>> = {
  primer_certificado: '🎓',
  racha_6_semanas: '🔥',
  maratonista: '📚',
  a_la_primera: '⚡',
  puntaje_perfecto: '🎯',
  mentor: '👥',
  ruta_completa: '🏅',
  colaborador_destacado: '⭐',
  al_dia: '🛡️',
};

/** «1,250»: miles con coma, como el resto del portal (es-PE). */
export const miles = (n: number): string => new Intl.NumberFormat('es-PE').format(n);

/** Una nota o un promedio con un decimal: «16.4». */
export const conDecimal = (n: number): string =>
  new Intl.NumberFormat('es-PE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

/** «hace un momento», «hoy 09:14», «ayer» o «12/12/2026», en hora de Lima. */
export function cuandoFue(fechaHora: string, ahora = new Date()): string {
  const fecha = new Date(fechaHora);
  const dia = (d: Date) =>
    new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(d);
  const hora = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(fecha);
  if (dia(fecha) === dia(ahora)) return `hoy ${hora}`;
  if (dia(fecha) === dia(new Date(ahora.getTime() - 86_400_000))) return 'ayer';
  return dia(fecha);
}
