/**
 * Cliente de «Mis rutas» del trabajador (HU-T11, #85): GET /me/rutas, con las rutas activas que tiene
 * asignadas, su avance y sus cursos en orden con el estado visible (RN-CER-07) y el candado de
 * RN-RUT-04.
 */
import type { CodigoEstadoVisible } from './cursos';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface CursoDeMiRuta {
  id: string;
  codigo: string;
  titulo: string;
  duracion_min: number;
  orden: number;
  prerrequisito_curso_id: string | null;
  matricula_id: string | null;
  estado_visible: { codigo: CodigoEstadoVisible; etiqueta: string };
  avance_pct: number;
  fecha_limite: string | null;
  certificado: { id: string; estado: string; vence_en: string } | null;
  bloqueo: { bloqueado: boolean; mensaje: string | null };
}

export interface MiRuta {
  id: string;
  nombre: string;
  descripcion: string | null;
  duracion_min: number;
  cursos_aprobados: number;
  cursos_total: number;
  avance_pct: number;
  cursos: CursoDeMiRuta[];
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

/** Ruta de la API de «Mis rutas»; la pide también la precarga de la página (T-86 #445). */
export const RUTA_MIS_RUTAS = '/me/rutas';

export async function misRutas(): Promise<Respuesta<{ datos: MiRuta[]; total: number }>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(RUTA_MIS_RUTAS, { metodo: 'GET', token: sesion.token });
}

/** P-147 (#293): cuenta en el avance como en la API (Aprobado o Por vencer). */
export const cursoAprobado = (c: Pick<CursoDeMiRuta, 'estado_visible'>): boolean =>
  c.estado_visible.codigo === 'aprobado' || c.estado_visible.codigo === 'por_vencer';

/**
 * Botón de la ruta (prototipo): «Iniciar ruta» con 0 %, «Continuar ruta» en marcha y «Completada ✓»
 * al 100 %. Lleva al primer curso sin aprobar que no tiene candado; si todos los pendientes están
 * bloqueados, a Mis cursos.
 */
export function accionRuta(r: Pick<MiRuta, 'avance_pct' | 'cursos'>): {
  texto: string;
  href: string | null;
} {
  if (r.cursos.length > 0 && r.cursos.every(cursoAprobado)) {
    return { texto: 'Completada ✓', href: null };
  }
  const siguiente = r.cursos.find((c) => !cursoAprobado(c) && !c.bloqueo.bloqueado);
  return {
    texto: r.avance_pct === 0 ? 'Iniciar ruta' : 'Continuar ruta',
    href: siguiente ? `/cursos/${encodeURIComponent(siguiente.id)}` : '/mis-cursos',
  };
}
