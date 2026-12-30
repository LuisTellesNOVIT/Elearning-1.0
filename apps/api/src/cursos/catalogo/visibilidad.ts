import type { TransaccionPrisma } from '@novit/db';
import { type Alcance, alcanceParaPermiso, type RolAsignado } from '@novit/reglas';
import { noEncontrado } from '../../seguridad/alcance.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';

/**
 * Qué cursos ve cada usuario (RN-SEG-08, RN-CUR-04, P-87 #168). Lo comparten el detalle del curso
 * (HU-T03 #63, HU-T04 #64) y las reseñas (HU-T04): un curso que no se ve responde 404 en todos.
 */

/** Quien hace la consulta: alcance de la ruta y roles de la sesión. */
export interface Lector {
  alcance: AlcanceSolicitud;
  roles: readonly RolAsignado[];
}

/**
 * RN-SEG-08: cursos que el alcance puede ver: el catálogo general y los propios de su empresa (o de
 * las empresas de su aseguradora). La RLS ya lo aplica en la base; este filtro lo repite en la API.
 */
export function filtroVisibilidad(alcance: AlcanceSolicitud): Record<string, unknown> {
  switch (alcance.alcance) {
    case 'todo':
      return {};
    case 'aseguradora':
      return {
        OR: [
          // La RLS deja solo los generales de su aseguradora, de su tipo o de todas (T-178 #634).
          { empresa_id: null },
          { empresa: { aseguradora_id: alcance.aseguradora_id } },
        ],
      };
    case 'empresa':
    case 'sede':
    case 'propio':
      return { OR: [{ empresa_id: null }, { empresa_id: alcance.empresa_id }] };
  }
}

/** ¿Puede gestionar este curso? (curso.gestionar: el AE solo los propios de su empresa, #21). */
export function gestiona(
  gestion: Alcance | null,
  alcance: AlcanceSolicitud,
  curso: { empresa_id: string | null },
): boolean {
  if (gestion === 'todo') return true;
  return (
    gestion === 'empresa' && curso.empresa_id !== null && curso.empresa_id === alcance.empresa_id
  );
}

export const esTrabajador = (roles: readonly RolAsignado[]): boolean =>
  roles.some((r) => r.clave === 'trabajador');

/** Datos del curso que deciden si se ve. */
export interface CursoVisible {
  id: string;
  empresa_id: string | null;
  estado: string;
}

/**
 * Devuelve el curso si el lector lo ve; si no, 404 NO_ENCONTRADO sin revelar que existe. Un borrador
 * lo ve solo quien lo gestiona; un archivado, quien lo gestiona y el trabajador con una matrícula del
 * curso que no está cerrada (RN-CUR-04, P-87 #168). Un curso eliminado no lo ve nadie.
 */
export async function exigirCursoVisible<T extends CursoVisible>(
  tx: TransaccionPrisma,
  lector: Lector,
  id: string,
  select: Record<string, unknown>,
): Promise<T> {
  const { alcance, roles } = lector;
  const curso = (await tx.curso.findFirst({
    where: { AND: [filtroVisibilidad(alcance), { id, eliminado_en: null }] },
    select: { ...select, id: true, empresa_id: true, estado: true },
  })) as T | null;
  if (curso === null) throw noEncontrado();
  // T-172 (#625): un curso anunciado se ve en el catálogo y en su ficha, pero no se abre.
  if (curso.estado === 'publicado' || curso.estado === 'anunciado') return curso;
  if (gestiona(alcanceParaPermiso(roles, 'curso.gestionar'), alcance, curso)) return curso;
  if (curso.estado === 'archivado' && esTrabajador(roles) && alcance.empresa_id !== null) {
    const matriculas = await tx.matricula.count({
      where: {
        usuario_id: alcance.usuario_id,
        empresa_id: alcance.empresa_id,
        curso_id: curso.id,
        estado: { not: 'cerrado' },
      },
    });
    if (matriculas > 0) return curso;
  }
  throw noEncontrado();
}
