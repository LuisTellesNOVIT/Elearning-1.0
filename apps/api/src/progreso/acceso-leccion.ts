import type { TransaccionPrisma } from '@novit/db';
import { esMatriculaAbierta, type EstadoMatricula } from '@novit/reglas';
import { esTrabajador, exigirCursoVisible, type Lector } from '../cursos/catalogo/visibilidad.js';
import { exigirSinPrerrequisitos } from '../rutas/prerrequisitos.js';
import { noEncontrado } from '../seguridad/alcance.js';

/**
 * Quién abre una lección (RN-SEG-08, HU-T05 #65). El trabajador solo abre las lecciones de un curso
 * en el que tiene una matrícula que no está cerrada (CP-PRO-20, propuesto); el supervisor, el admin
 * de la empresa y el superadmin pueden mirarla sin matrícula si ven el curso (07 §4: TR SU AE SA),
 * pero no guardan avance. Lo demás responde 404 NO_ENCONTRADO sin revelar que existe.
 * Con un prerrequisito de ruta pendiente, el trabajador recibe 409 «Primero aprueba X.» (RN-RUT-04,
 * P-109 #208).
 */

/** Roles de `GET /lecciones/{id}/reproducir` que miran la lección sin matrícula. */
const ROLES_VISTA_PREVIA = new Set(['supervisor', 'admin_empresa', 'superadmin']);

export interface MatriculaDeLeccion {
  id: string;
  estado: EstadoMatricula;
  curso_id: string;
}

export interface LeccionAbierta {
  leccion: { id: string; curso_id: string };
  curso: { id: string; codigo: string; titulo: string };
  matricula: MatriculaDeLeccion | null;
}

/**
 * Matrícula propia del trabajador en el curso: la abierta (RN-PRO-01) o, si no hay, la más reciente
 * que no está cerrada (aprobado o vencido: repasa las lecciones). Una cerrada no abre nada.
 */
export async function matriculaPropia(
  tx: TransaccionPrisma,
  lector: Lector,
  cursoId: string,
): Promise<MatriculaDeLeccion | null> {
  const { alcance, roles } = lector;
  if (!esTrabajador(roles) || alcance.empresa_id === null) return null;
  const filas = await tx.matricula.findMany({
    where: {
      usuario_id: alcance.usuario_id,
      empresa_id: alcance.empresa_id,
      curso_id: cursoId,
      estado: { not: 'cerrado' },
    },
    orderBy: { creado_en: 'desc' },
    select: { id: true, estado: true, curso_id: true },
  });
  return filas.find((m) => esMatriculaAbierta(m.estado)) ?? filas[0] ?? null;
}

/**
 * La lección, su curso y la matrícula con la que la abre el usuario. Sin matrícula, solo pasa quien
 * puede mirarla sin estar matriculado (`vistaPrevia`); si no, 404 (RN-SEG-08).
 */
export async function abrirLeccion(
  tx: TransaccionPrisma,
  lector: Lector,
  leccionId: string,
  opciones: { vistaPrevia: boolean; tras_reinicio: boolean },
): Promise<LeccionAbierta> {
  const fila = await tx.leccion.findFirst({
    where: { id: leccionId },
    select: { id: true, modulo: { select: { curso_id: true } } },
  });
  if (fila === null) throw noEncontrado();
  const curso = await exigirCursoVisible<{
    id: string;
    empresa_id: string | null;
    estado: string;
    codigo: string;
    titulo: string;
  }>(tx, lector, fila.modulo.curso_id, { codigo: true, titulo: true });
  const matricula = await matriculaPropia(tx, lector, curso.id);
  if (matricula === null) {
    const previa =
      opciones.vistaPrevia && lector.roles.some((r) => ROLES_VISTA_PREVIA.has(r.clave));
    if (!previa) throw noEncontrado();
  } else {
    await exigirSinPrerrequisitos(tx, lector.alcance.usuario_id, curso.id, opciones);
  }
  return {
    leccion: { id: fila.id, curso_id: curso.id },
    curso: { id: curso.id, codigo: curso.codigo, titulo: curso.titulo },
    matricula,
  };
}
