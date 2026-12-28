import type { TransaccionPrisma } from '@novit/db';
import {
  calificacionTrabajadorCurso,
  type EstadoCertificado,
  type EstadoIntento,
  type EstadoMatricula,
  esObligatorioPara,
  type OrigenMatricula,
  type ParReporteCurso,
} from '@novit/reglas';
import type { AlcanceReporte } from './alcance-reporte.js';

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
  /** Nota final de la matrícula; la del reporte de avance (nota promedio, P-100). */
  nota_final?: Numerico | null;
  usuario: {
    estado: string;
    eliminado_en: Date | null;
    sede_id: string | null;
    area_id?: string | null;
    titular_id?: string | null;
  };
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
export interface ParConEmpresa extends ParReporteCurso {
  empresa_id: string;
  /** Depende de un titular (RN-SEG-15). */
  familiar?: boolean;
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
    const certificados = grupo.flatMap((m) => m.certificados);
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
      certificados,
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
      area_id: primera.usuario.area_id ?? null,
      ...(primera.usuario.titular_id ? { familiar: true } : {}),
      eliminado: primera.usuario.eliminado_en !== null,
      nota_minima: numero((deLaFila ?? primera).nota_minima),
      vence_en: certificados.find((c) => c.id === calificacion?.certificado_id)?.vence_en ?? null,
      nota:
        deLaFila?.nota_final === undefined || deLaFila.nota_final === null
          ? null
          : numero(deLaFila.nota_final),
    });
  }
  return pares;
}

/** Trabajador leído para el reporte de avance (nombre, cargo, sede y área). */
export interface UsuarioCumplimiento {
  id: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  nro_documento: string;
  sede_id: string | null;
  area_id: string | null;
  puesto_id: string | null;
}

export interface DatosCumplimiento {
  pares: ParConEmpresa[];
  usuarios: Map<string, UsuarioCumplimiento>;
  cursos: Map<
    string,
    { id: string; titulo: string; obligatorio: boolean; alto_riesgo: boolean; duracion_min: number }
  >;
  /** Matrículas con certificado (no revocado): horas de capacitación del periodo (P-100). */
  aprobaciones: {
    usuario_id: string;
    curso_id: string;
    emitido_en: Date;
    duracion_min: number;
  }[];
  /** Cursos con al menos una matrícula no cerrada (P-100, «Cursos activos»). */
  cursosActivos: { curso_id: string; obligatorio: boolean }[];
  /** Usuarios que dependen de un titular (RN-SEG-15). */
  familiares: Set<string>;
}

/**
 * Lee lo que necesitan el tablero y el reporte de avance en el alcance (ya resuelto por la API; la
 * RLS lo vuelve a limitar). Sin filtros por relación: matrículas por empresa (y por trabajador para
 * el supervisor), y luego trabajadores, cursos y certificados por su cuenta, unidos en memoria. Así
 * el consolidado del superadmin con decenas de miles de matrículas entra en el tiempo de la
 * transacción (#74; el mismo cambio que hizo #72 en Calificaciones). Trae también las matrículas
 * cerradas: así sus certificados no cuentan (P-96, punto 1).
 */
export async function cargarCumplimiento(
  tx: TransaccionPrisma,
  alcance: AlcanceReporte,
): Promise<DatosCumplimiento> {
  const vacio: DatosCumplimiento = {
    pares: [],
    usuarios: new Map(),
    cursos: new Map(),
    aprobaciones: [],
    cursosActivos: [],
    familiares: new Set(),
  };
  if (alcance.empresaIds.length === 0) return vacio;
  if (alcance.usuarioIds !== null && alcance.usuarioIds.length === 0) return vacio;
  const porEmpresa = { empresa_id: { in: alcance.empresaIds } };
  const porUsuario = alcance.usuarioIds === null ? {} : { usuario_id: { in: alcance.usuarioIds } };
  const matriculas = await tx.matricula.findMany({
    where: { ...porEmpresa, ...porUsuario },
    orderBy: [{ creado_en: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      empresa_id: true,
      usuario_id: true,
      curso_id: true,
      origen: true,
      estado: true,
      nota_minima: true,
      nota_final: true,
      fecha_limite: true,
      creado_en: true,
      // Solo los que cuentan para la calificación (RN-CER-07), como Calificaciones.
      intentos: {
        where: { estado: { in: ['enviado', 'expirado', 'anulado'] } },
        select: { estado: true, nota: true, iniciado_en: true, enviado_en: true },
      },
    },
  });
  if (matriculas.length === 0) return vacio;
  const cursoIds = [...new Set(matriculas.map((m) => m.curso_id))];
  const usuarios = await tx.usuario.findMany({
    where:
      alcance.usuarioIds === null
        ? { empresa_id: { in: alcance.empresaIds } }
        : { id: { in: alcance.usuarioIds } },
    select: {
      id: true,
      estado: true,
      eliminado_en: true,
      sede_id: true,
      area_id: true,
      puesto_id: true,
      nombres: true,
      apellido_paterno: true,
      apellido_materno: true,
      nro_documento: true,
      titular_id: true,
    },
  });
  const cursos = await tx.curso.findMany({
    where: { id: { in: cursoIds } },
    select: { id: true, titulo: true, obligatorio: true, alto_riesgo: true, duracion_min: true },
  });
  const certificados = await tx.certificado.findMany({
    where: { ...porEmpresa, ...porUsuario },
    select: {
      id: true,
      matricula_id: true,
      estado: true,
      emitido_en: true,
      vence_en: true,
    },
  });
  const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
  const cursoPorId = new Map(cursos.map((c) => [c.id, c]));
  const certificadosPorMatricula = new Map<string, (typeof certificados)[number][]>();
  for (const c of certificados) {
    const lista = certificadosPorMatricula.get(c.matricula_id);
    if (lista === undefined) certificadosPorMatricula.set(c.matricula_id, [c]);
    else lista.push(c);
  }

  const filas: FilaMatriculaCumplimiento[] = [];
  const aprobaciones: DatosCumplimiento['aprobaciones'] = [];
  const activos = new Map<string, boolean>();
  for (const m of matriculas) {
    const usuario = usuarioPorId.get(m.usuario_id);
    const curso = cursoPorId.get(m.curso_id);
    // La RLS pudo ocultar el trabajador o el curso: la matrícula no se cuenta.
    if (usuario === undefined || curso === undefined) continue;
    const suyos = certificadosPorMatricula.get(m.id) ?? [];
    filas.push({ ...m, usuario, curso, certificados: suyos });
    if (m.estado !== 'cerrado') activos.set(curso.id, curso.obligatorio);
    for (const c of suyos) {
      if (c.estado === 'revocado') continue;
      aprobaciones.push({
        usuario_id: m.usuario_id,
        curso_id: m.curso_id,
        emitido_en: c.emitido_en,
        duracion_min: curso.duracion_min,
      });
    }
  }
  return {
    pares: paresDesdeMatriculas(filas),
    usuarios: new Map(usuarios.map((u) => [u.id, u])),
    cursos: new Map(cursos.map((c) => [c.id, c])),
    aprobaciones,
    cursosActivos: [...activos.entries()].map(([curso_id, obligatorio]) => ({
      curso_id,
      obligatorio,
    })),
    familiares: new Set(usuarios.filter((u) => u.titular_id !== null).map((u) => u.id)),
  };
}
