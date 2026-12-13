import {
  esMatriculaAbierta,
  type EstadoMatricula,
  type EstadoVisible,
  estadoVisible,
  type IntentoResumen,
} from '../matricula/matricula.js';
import type { EstadoCertificado } from './certificado.js';

/**
 * RN-CER-07 (decisión #29) con las propuestas de P-96 (#194) y P-97 (#195): una fila por trabajador
 * y curso cuando conviven la matrícula aprobada y la de recertificación, y el certificado revocado.
 * La usan Calificaciones y su Excel (HU-A06), Mis cursos y Mis certificados (HU-T08), el reporte de
 * avance (HU-A10) y los indicadores de cumplimiento (RN-REP-04).
 */

export interface MatriculaDeCalificacion {
  id: string;
  estado: EstadoMatricula;
  nota_minima: number;
  creado_en: Date;
  /** Intentos de la evaluación final (para «Desaprobado» y «Puede volver a rendir el {fecha}»). */
  intentos?: readonly IntentoResumen[];
}

export interface CertificadoDeCalificacion {
  id: string;
  matricula_id: string;
  estado: EstadoCertificado;
  emitido_en: Date;
  vence_en: Date;
}

export interface CalificacionTrabajadorCurso {
  estado: EstadoVisible;
  /** «Puede volver a rendir el {fecha}» (RN-CER-07, RN-EVA-05); null si no corresponde. */
  puede_rendir_desde: Date | null;
  /** Matrícula de la que salen avance, nota final, intentos y fecha de evaluación (P-96, punto 3). */
  matricula_id: string;
  /** Certificado del que salen vence, días para vencer y la columna Certificado; null si no hay. */
  certificado_id: string | null;
  /** El certificado más reciente está revocado: la fila se ve «Vencido» con «Revocado» (P-97). */
  certificado_revocado: boolean;
  /**
   * Otra matrícula abierta del mismo curso (recertificación, o la nueva tras una revocación), para la
   * vista expandida «Recertificación: {estado} · {avance} %» (P-96, punto 4). No va en el Excel.
   */
  recertificacion_matricula_id: string | null;
}

/** Estado visible por estado del certificado más reciente (P-96, punto 2; P-97, punto 2). */
const VISIBLE_POR_CERTIFICADO: Readonly<Record<EstadoCertificado, EstadoVisible>> = {
  vigente: 'aprobado',
  por_vencer: 'por_vencer',
  vencido: 'vencido',
  revocado: 'vencido',
};

/** «Requieren acción» = Vencido + Desaprobado + Por vencer (RN-CER-07). */
export const requiereAccion = (estado: EstadoVisible): boolean =>
  estado === 'vencido' || estado === 'desaprobado' || estado === 'por_vencer';

const masReciente = <T>(lista: readonly T[], clave: (x: T) => number[]): T | undefined =>
  [...lista].sort((a, b) => {
    const [ka, kb] = [clave(a), clave(b)];
    for (let i = 0; i < ka.length; i++) {
      const d = (kb[i] ?? 0) - (ka[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  })[0];

/**
 * Estado y datos de UNA fila de trabajador y curso.
 * 1. No cuentan las matrículas `cerrado` ni los certificados de una matrícula cerrada.
 * 2. Si hay certificados, manda el más reciente (por emitido_en y luego vence_en): vigente →
 *    Aprobado, por_vencer → Por vencer, vencido o revocado → Vencido, aunque exista la matrícula de
 *    recertificación en cualquier estado. Al aprobarla, su certificado nuevo pasa a ser el más reciente.
 * 3. Sin certificado, el estado sale de la matrícula más reciente con RN-CER-07 (#29).
 * Devuelve null si no queda ninguna matrícula ni certificado que mostrar.
 */
export function calificacionTrabajadorCurso(
  matriculas: readonly MatriculaDeCalificacion[],
  certificados: readonly CertificadoDeCalificacion[] = [],
  esperaHoras = 24,
): CalificacionTrabajadorCurso | null {
  const cerradas = new Set(matriculas.filter((m) => m.estado === 'cerrado').map((m) => m.id));
  const activas = matriculas.filter((m) => m.estado !== 'cerrado');
  const validos = certificados.filter((c) => !cerradas.has(c.matricula_id));

  const certificado = masReciente(validos, (c) => [c.emitido_en.getTime(), c.vence_en.getTime()]);
  if (certificado !== undefined) {
    const otra = masReciente(
      activas.filter((m) => m.id !== certificado.matricula_id && esMatriculaAbierta(m.estado)),
      (m) => [m.creado_en.getTime()],
    );
    return {
      estado: VISIBLE_POR_CERTIFICADO[certificado.estado],
      puede_rendir_desde: null,
      matricula_id: certificado.matricula_id,
      certificado_id: certificado.id,
      certificado_revocado: certificado.estado === 'revocado',
      recertificacion_matricula_id: otra?.id ?? null,
    };
  }

  const matricula = masReciente(activas, (m) => [m.creado_en.getTime()]);
  if (matricula === undefined) return null;
  const visible = estadoVisible(matricula, matricula.intentos ?? [], esperaHoras);
  if (visible === null) return null;
  return {
    estado: visible.estado,
    puede_rendir_desde: visible.puede_rendir_desde,
    matricula_id: matricula.id,
    certificado_id: null,
    certificado_revocado: false,
    recertificacion_matricula_id: null,
  };
}
