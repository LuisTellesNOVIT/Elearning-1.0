/**
 * Indicadores de la encuesta de satisfacción (HU-A11, informe de encuesta y el job de reportes):
 * RN-ENC-09 (promedio por categoría sobre 5) y RN-ENC-10 (NPS). GET /encuestas/resultados agrega
 * todas las versiones de la encuesta de la empresa: cada valor usa la categoría de su pregunta
 * (P-115, #214).
 */

export type TipoRespuesta = 'estrellas' | 'caritas' | 'nps';

/** Máximo de cada escala (RN-ENC-08). */
export const MAXIMO_ESCALA: Readonly<Record<TipoRespuesta, number>> = {
  estrellas: 5,
  caritas: 3,
  nps: 10,
};

export interface ValorRespondido {
  pregunta_id: string;
  categoria_id: string;
  tipo_respuesta: TipoRespuesta;
  valor: number;
}

export interface PromedioCategoria {
  categoria_id: string;
  /** Promedio sobre 5, con un decimal. */
  promedio: number;
  /** Preguntas distintas que aportaron valores («(2 preguntas)», CP-ENC-07). */
  preguntas: number;
  /** Valores promediados. */
  respuestas: number;
}

/** Redondeo a un decimal sin errores de coma flotante (4.05 → 4.1). */
const unDecimal = (n: number): number => Math.round((n + Number.EPSILON) * 10) / 10;

/**
 * RN-ENC-09: cada valor se normaliza a 0–1 (estrellas/5, caritas/3, NPS/10), se promedia por
 * categoría y se muestra sobre 5. CP-ENC-07: estrellas 4 y NPS 8 → ((4/5 + 8/10)/2) × 5 = 4.0.
 * Las categorías salen en el orden en que aparecen.
 */
export function promediosPorCategoria(valores: readonly ValorRespondido[]): PromedioCategoria[] {
  const grupos = new Map<string, { suma: number; n: number; preguntas: Set<string> }>();
  for (const v of valores) {
    const g = grupos.get(v.categoria_id) ?? { suma: 0, n: 0, preguntas: new Set<string>() };
    g.suma += v.valor / MAXIMO_ESCALA[v.tipo_respuesta];
    g.n += 1;
    g.preguntas.add(v.pregunta_id);
    grupos.set(v.categoria_id, g);
  }
  return [...grupos].map(([categoria_id, g]) => ({
    categoria_id,
    promedio: unDecimal((g.suma / g.n) * 5),
    preguntas: g.preguntas.size,
    respuestas: g.n,
  }));
}

export interface Nps {
  /** % promotores − % detractores, redondeado a entero; null sin respuestas NPS. */
  nps: number | null;
  promotores: number;
  pasivos: number;
  detractores: number;
  total: number;
}

/**
 * RN-ENC-10: NPS = % promotores (9–10) − % detractores (0–6), solo sobre las respuestas NPS; las
 * de estrellas y caritas no lo cambian. CP-ENC-12: 10, 10, 9, 9, 9, 8, 8, 7, 6, 0 → 50 − 20 = 30.
 */
export function calcularNps(
  valores: readonly Pick<ValorRespondido, 'tipo_respuesta' | 'valor'>[],
): Nps {
  const nps = valores.filter((v) => v.tipo_respuesta === 'nps').map((v) => v.valor);
  const promotores = nps.filter((v) => v >= 9).length;
  const detractores = nps.filter((v) => v <= 6).length;
  const total = nps.length;
  return {
    nps: total === 0 ? null : Math.round(((promotores - detractores) / total) * 100),
    promotores,
    pasivos: total - promotores - detractores,
    detractores,
    total,
  };
}
