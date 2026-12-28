import type { EstadoVisible } from '../matricula/matricula.js';
import type { Alcance } from '../permisos.js';
import { cumpleCurso } from '../reportes/cumplimiento.js';

/**
 * RN-SEG-15 (T-172 #625): lo que ven de los cursos de salud quienes administran un plan o una empresa
 * cliente de una IAFAS.
 *
 * - `detalle`: todo, como en la primera marca. También la administradora de la IAFAS y NOVIT.
 * - `sensibles`: gestor y asesor de un plan. De los cursos sensibles, solo cantidades.
 * - `cantidades`: administrador y supervisor de una empresa cliente (el empleador). De ningún curso se
 *   dice quién lo lleva: por persona, cuántos cursos tiene y cuántos terminó.
 */
export type NivelPrivacidad = 'detalle' | 'sensibles' | 'cantidades';

/** Con menos personas no se da el número. */
export const MINIMO_PERSONAS = 5;

export const MENSAJES_PRIVACIDAD = {
  curso: 'Por privacidad, este curso muestra solo cantidades.',
  todos: 'Por privacidad, los cursos de salud muestran solo cantidades.',
  pocas: 'Menos de 5 personas',
  reservado: 'No se muestra por privacidad',
  noDisponible:
    'Por privacidad, esta información no está disponible para una empresa. Usa Reportes.',
  comunidad: 'Por privacidad, este curso no puede tener una comunidad.',
  matricular: 'Por privacidad, asigna los cursos con una ruta, no persona por persona.',
} as const;

export function nivelPrivacidad(d: {
  alcance: Alcance;
  tipo_aseguradora: 'seguros' | 'iafas';
  tipo_empresa: 'cliente' | 'plan_salud';
}): NivelPrivacidad {
  if (d.tipo_aseguradora !== 'iafas') return 'detalle';
  if (d.alcance !== 'empresa' && d.alcance !== 'sede') return 'detalle';
  return d.tipo_empresa === 'cliente' ? 'cantidades' : 'sensibles';
}

/** Persona y curso, como en RN-REP-04. `estado` nulo: solo tiene matrículas cerradas. */
export interface ParPrivado {
  usuario_id: string;
  curso_id: string;
  estado: EstadoVisible | null;
  usuario_activo: boolean;
  /** Depende de un titular (`usuario.titular_id`). */
  familiar?: boolean;
}

/** Un número que se puede mostrar, o el texto que va en su lugar. */
export interface CifraPrivada {
  valor: number | null;
  texto: string;
}

export interface CifrasCursoPrivado {
  curso_id: string;
  /** Personas con el curso asignado. */
  personas: CifraPrivada;
  /** De ellas, cuántas lo terminaron. */
  terminaron: CifraPrivada;
}

const cifra = (n: number): CifraPrivada => ({ valor: n, texto: String(n) });
const POCAS: CifraPrivada = { valor: null, texto: MENSAJES_PRIVACIDAD.pocas };
const RESERVADO: CifraPrivada = { valor: null, texto: MENSAJES_PRIVACIDAD.reservado };

export const cifraPrivada = (n: number): CifraPrivada => (n < MINIMO_PERSONAS ? POCAS : cifra(n));

interface Conteo {
  personas: Set<string>;
  terminaron: Set<string>;
}

function contarPorCurso(pares: readonly ParPrivado[]): Map<string, Conteo> {
  const cursos = new Map<string, Conteo>();
  for (const p of pares) {
    if (!p.usuario_activo || p.estado === null) continue;
    const c = cursos.get(p.curso_id) ?? { personas: new Set(), terminaron: new Set() };
    c.personas.add(p.usuario_id);
    if (cumpleCurso(p.estado)) c.terminaron.add(p.usuario_id);
    cursos.set(p.curso_id, c);
  }
  return cursos;
}

/** Los familiares de una empresa cliente solo se cuentan: no entran a ninguna lista ni a sus totales. */
export const paresDelNivel = <P extends ParPrivado>(
  pares: readonly P[],
  nivel: NivelPrivacidad,
): P[] => (nivel === 'cantidades' ? pares.filter((p) => p.familiar !== true) : [...pares]);

/**
 * Cursos que no entran a ninguna lista ni total de quien consulta. Los sensibles, siempre: así no se
 * deducen restando. Para una empresa cliente, también los que llevan menos de 5 personas.
 */
export function cursosOcultos(
  pares: readonly ParPrivado[],
  nivel: NivelPrivacidad,
  sensibles: ReadonlySet<string>,
): Set<string> {
  if (nivel === 'detalle') return new Set();
  const ocultos = new Set(sensibles);
  if (nivel === 'sensibles') return ocultos;
  const conteos = contarPorCurso(paresDelNivel(pares, nivel));
  for (const { curso_id } of pares) {
    if ((conteos.get(curso_id)?.personas.size ?? 0) < MINIMO_PERSONAS) ocultos.add(curso_id);
  }
  return ocultos;
}

/**
 * Cifras por curso que sí se muestran: de los sensibles o, en una empresa cliente, de todos. Un grupo
 * de menos de 5 no se cuenta. Tampoco se da cuántos terminaron si los que faltan son menos de 5: la
 * resta los delataría. En una empresa cliente, donde se conoce el total de cursos terminados, si un
 * solo curso quedara sin dato se reserva también el siguiente más pequeño. Del curso sensible tampoco se
 * dice cuántas personas lo llevan si en el grupo faltan menos de 5: se sabría que lo lleva casi cualquiera.
 */
export function cifrasPorCurso(
  pares: readonly ParPrivado[],
  nivel: NivelPrivacidad,
  sensibles: ReadonlySet<string>,
): CifrasCursoPrivado[] {
  if (nivel === 'detalle') return [];
  const conteos = [...contarPorCurso(paresDelNivel(pares, nivel))].filter(
    ([id]) => nivel === 'cantidades' || sensibles.has(id),
  );
  const grupo = new Set(
    paresDelNivel(pares, nivel)
      .filter((p) => p.usuario_activo && p.estado !== null)
      .map((p) => p.usuario_id),
  ).size;
  const filas = conteos.map(([curso_id, c]) => {
    const total = c.personas.size;
    const hechos = c.terminaron.size;
    const terminaron =
      hechos < MINIMO_PERSONAS
        ? POCAS
        : total - hechos < MINIMO_PERSONAS
          ? RESERVADO
          : cifra(hechos);
    const casiTodos = sensibles.has(curso_id) && grupo - total < MINIMO_PERSONAS;
    const personas = casiTodos && total >= MINIMO_PERSONAS ? RESERVADO : cifraPrivada(total);
    return { curso_id, hechos, personas, terminaron };
  });
  if (nivel === 'cantidades') {
    const enTotales = filas.filter((f) => f.personas.valor !== null && !sensibles.has(f.curso_id));
    const conDato = enTotales
      .filter((f) => f.terminaron.valor !== null)
      .sort((a, b) => a.hechos - b.hechos);
    if (enTotales.length - conDato.length === 1 && conDato[0] !== undefined) {
      conDato[0].terminaron = RESERVADO;
    }
  }
  return filas.map(({ curso_id, personas, terminaron }) => ({ curso_id, personas, terminaron }));
}
