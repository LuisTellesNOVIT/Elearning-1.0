import type { TransaccionPrisma } from '@novit/db';
import {
  calificacionTrabajadorCurso,
  type EstadoCertificado,
  type EstadoIntento,
  type EstadoMatricula,
  esObligatorioPara,
  type OrigenMatricula,
  type ParTrabajadorCurso,
} from '@novit/reglas';

/**
 * Pares trabajador–curso de RN-REP-04 a partir de las matrículas de la base. Lo usan el tablero
 * (GET /tablero, HU-A01 #71) y, después, el reporte de avance (HU-A10 #74): las dos pantallas cuentan
 * con la misma función (CP-REP-03, CP-REP-05).
 */

/** Número de un NUMERIC de Prisma (Decimal) o de un número. */
type Numerico = { toString(): string } | number;
const numero = (v: Numerico): number => (typeof v === 'number' ? v : Number(v.toString()));

/** Matrícula con lo que necesita el cumplimiento: trabajador, curso, certificados e intentos. */
export interface FilaMatriculaCumplimiento {
  id: string;
  empresa_id: string;
  usuario_id: string;
  curso_id: string;
  origen: OrigenMatricula;
  estado: EstadoMatricula;
  nota_minima: Numerico;
  fecha_limite: Date | null;
  creado_en: Date;
  usuario: { estado: string; eliminado_en: Date | null; sede_id: string | null };
  curso: { titulo: string; obligatorio: boolean; alto_riesgo: boolean };
  certificados: {
    id: string;
    matricula_id: string;
    estado: EstadoCertificado;
    emitido_en: Date;
    vence_en: Date;
  }[];
  intentos: {
    estado: EstadoIntento;
    nota: Numerico | null;
    iniciado_en: Date;
    enviado_en: Date | null;
  }[];
}

/** Par de RN-REP-04 con la empresa del trabajador (consolidado del admin de aseguradora, P-99). */
export interface ParConEmpresa extends ParTrabajadorCurso {
  empresa_id: string;
}

/**
 * Usuario activo para RN-REP-04: no dado de baja (`inactivo` o eliminado). Los pre_matriculado,
 * invitado y bloqueado siguen en el universo: son trabajadores de la planilla con cursos asignados
 * (propuesta conservadora de P-127 #228; no inflar el cumplimiento).
 */
export const usuarioActivoParaCumplimiento = (u: {
  estado: string;
  eliminado_en: Date | null;
}): boolean => u.estado !== 'inactivo' && u.eliminado_en === null;

/**
 * Agrupa las matrículas por trabajador y curso y calcula el estado de cada par con
 * `calificacionTrabajadorCurso` (RN-CER-07; P-96 y P-97): la matrícula de recertificación no
 * duplica al trabajador y un certificado revocado se ve «Vencido».
 *
 * Obligatorio (#154): curso.obligatorio y la primera matrícula no cerrada del par la asignó la
 * empresa. La de recertificación es posterior, así que hereda lo que decidió la original.
 */
export function paresDesdeMatriculas(filas: readonly FilaMatriculaCumplimiento[]): ParConEmpresa[] {
  const grupos = new Map<string, FilaMatriculaCumplimiento[]>();
  for (const f of filas) {
    const clave = `${f.usuario_id}|${f.curso_id}`;
    const grupo = grupos.get(clave);
    if (grupo === undefined) grupos.set(clave, [f]);
    else grupo.push(f);
  }

  const pares: ParConEmpresa[] = [];
  for (const grupo of grupos.values()) {
    const primera = grupo[0] as FilaMatriculaCumplimiento;
    const calificacion = calificacionTrabajadorCurso(
      grupo.map((m) => ({
        id: m.id,
        estado: m.estado,
        nota_minima: numero(m.nota_minima),
        creado_en: m.creado_en,
        intentos: m.intentos.map((i) => ({
          estado: i.estado,
          nota: i.nota === null ? null : numero(i.nota),
          iniciado_en: i.iniciado_en,
          enviado_en: i.enviado_en,
        })),
      })),
      grupo.flatMap((m) => m.certificados),
    );
    const abiertas = grupo
      .filter((m) => m.estado !== 'cerrado')
      .sort((a, b) => a.creado_en.getTime() - b.creado_en.getTime());
    const original = abiertas[0];
    const deLaFila = grupo.find((m) => m.id === calificacion?.matricula_id);
    pares.push({
      empresa_id: primera.empresa_id,
      usuario_id: primera.usuario_id,
      sede_id: primera.usuario.sede_id,
      curso_id: primera.curso_id,
      curso_titulo: primera.curso.titulo,
      alto_riesgo: primera.curso.alto_riesgo,
      obligatorio:
        original !== undefined && esObligatorioPara(primera.curso.obligatorio, original.origen),
      usuario_activo: usuarioActivoParaCumplimiento(primera.usuario),
      estado: calificacion?.estado ?? null,
      fecha_limite: deLaFila?.fecha_limite ?? null,
    });
  }
  return pares;
}

/**
 * Lee las matrículas del filtro (ya limitado al alcance por la API y por la RLS) y devuelve sus
 * pares. Trae también las cerradas: así sus certificados no cuentan (P-96, punto 1).
 */
export async function cargarPares(
  tx: TransaccionPrisma,
  filtro: Record<string, unknown>,
): Promise<ParConEmpresa[]> {
  const filas = await tx.matricula.findMany({
    where: filtro,
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      empresa_id: true,
      usuario_id: true,
      curso_id: true,
      origen: true,
      estado: true,
      nota_minima: true,
      fecha_limite: true,
      creado_en: true,
      usuario: { select: { estado: true, eliminado_en: true, sede_id: true } },
      curso: { select: { titulo: true, obligatorio: true, alto_riesgo: true } },
      certificados: {
        select: { id: true, matricula_id: true, estado: true, emitido_en: true, vence_en: true },
      },
      intentos: {
        select: { estado: true, nota: true, iniciado_en: true, enviado_en: true },
      },
    },
  });
  return paresDesdeMatriculas(filas);
}
