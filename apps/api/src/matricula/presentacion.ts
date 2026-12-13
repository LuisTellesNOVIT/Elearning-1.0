import {
  avanceEntero,
  type EstadoIntento,
  type EstadoMatricula,
  esObligatorioPara,
  estadoVisible,
  ETIQUETA_ESTADO_VISIBLE,
  type OrigenMatricula,
} from '@novit/reglas';
import type { MatriculaResumenRespuesta } from './matricula.dto.js';

/** Número de un NUMERIC de Prisma (Decimal) o de un número. */
type Numerico = { toString(): string } | number;
const numero = (v: Numerico): number => (typeof v === 'number' ? v : Number(v.toString()));

/** Fila de la matrícula con lo que necesita el resumen. */
export interface FilaMatricula {
  id: string;
  origen: OrigenMatricula;
  estado: EstadoMatricula;
  avance_pct: Numerico;
  nota_final: Numerico | null;
  nota_minima: Numerico;
  fecha_limite: Date | null;
}

export interface FilaIntento {
  matricula_id: string;
  estado: EstadoIntento;
  nota: Numerico | null;
  iniciado_en: Date;
  enviado_en: Date | null;
}

/** Espera entre intentos por defecto (RN-EVA-05) si el curso aún no tiene evaluación. */
export const ESPERA_HORAS_POR_DEFECTO = 24;

/**
 * Resumen visible de una matrícula propia: avance entero (RN-PRO-03), estado de RN-CER-07 (#29),
 * marca «Obligatorio» (#154) y desde cuándo puede volver a rendir. Null para una matrícula cerrada:
 * no se muestra (decisión #10).
 */
export function resumenMatricula(
  m: FilaMatricula,
  cursoObligatorio: boolean,
  intentos: readonly FilaIntento[],
  esperaHoras: number = ESPERA_HORAS_POR_DEFECTO,
): MatriculaResumenRespuesta | null {
  const visible = estadoVisible(
    { estado: m.estado, nota_minima: numero(m.nota_minima) },
    intentos
      .filter((i) => i.matricula_id === m.id)
      .map((i) => ({
        estado: i.estado,
        nota: i.nota === null ? null : numero(i.nota),
        iniciado_en: i.iniciado_en,
        enviado_en: i.enviado_en,
      })),
    esperaHoras,
  );
  if (visible === null) return null;
  return {
    id: m.id,
    origen: m.origen,
    estado: m.estado,
    estado_visible: { codigo: visible.estado, etiqueta: ETIQUETA_ESTADO_VISIBLE[visible.estado] },
    avance_pct: avanceEntero(numero(m.avance_pct)),
    nota_final: m.nota_final === null ? null : numero(m.nota_final),
    nota_minima: numero(m.nota_minima),
    obligatorio: esObligatorioPara(cursoObligatorio, m.origen),
    fecha_limite: m.fecha_limite === null ? null : m.fecha_limite.toISOString().slice(0, 10),
    puede_rendir_desde: visible.puede_rendir_desde?.toISOString() ?? null,
  };
}
