/**
 * RN-COM-09 (decisiones #44 y #112, P-132 #253, P-158 #322): miembros de una comunidad. Función pura
 * que usan el alta y la edición de usuarios, la matrícula, la activación y el job diario de
 * sincronización (T-33, #262):
 * - abierta (tipo tema): todos los usuarios activos de la empresa;
 * - sede: todos los usuarios activos con esa sede_id (usuario.sede_id), de cualquier rol;
 * - curso: quienes tienen una matrícula de ese curso que no está cerrada;
 * - cerrada de tema: los asigna el admin; la sincronización no la toca.
 * Solo son miembros los usuarios activo o bloqueado; el admin_empresa no es miembro (administra y
 * publica en todas). Una comunidad archivada no sincroniza (decisión #112).
 */

export type TipoComunidad = 'tema' | 'sede' | 'curso';
export type EstadoComunidad = 'activa' | 'archivada';
export type EstadoUsuarioMiembro =
  'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';

export interface ComunidadParaMiembros {
  tipo: TipoComunidad;
  abierta: boolean;
  estado: EstadoComunidad;
  sede_id: string | null;
  curso_id: string | null;
}

export interface PersonaParaMiembros {
  id: string;
  estado: EstadoUsuarioMiembro;
  sede_id: string | null;
  /** Tiene el rol admin_empresa: no es miembro (RN-COM-09). */
  es_admin_empresa: boolean;
  /** Cursos en los que tiene una matrícula que no está cerrada. */
  cursos: readonly string[];
}

/** Estados de usuario que pueden ser miembros (P-132, #253). */
export const ESTADOS_MIEMBRO: readonly EstadoUsuarioMiembro[] = ['activo', 'bloqueado'];

/** ¿La comunidad sincroniza sola sus miembros? Las cerradas de tema y las archivadas, no. */
export const sincronizaMiembros = (c: ComunidadParaMiembros): boolean =>
  c.estado === 'activa' && (c.tipo !== 'tema' || c.abierta);

/** ¿La persona debe ser miembro de la comunidad? Solo para las que sincronizan. */
export function correspondeMiembro(c: ComunidadParaMiembros, p: PersonaParaMiembros): boolean {
  if (!sincronizaMiembros(c)) return false;
  if (!ESTADOS_MIEMBRO.includes(p.estado) || p.es_admin_empresa) return false;
  switch (c.tipo) {
    case 'tema':
      return true;
    case 'sede':
      return c.sede_id !== null && p.sede_id === c.sede_id;
    case 'curso':
      return c.curso_id !== null && p.cursos.includes(c.curso_id);
  }
}

/**
 * Miembros que debe tener la comunidad, o null si sus miembros los asigna el admin (cerrada de tema) o
 * si está archivada y no se sincroniza.
 */
export function miembrosEsperados(
  c: ComunidadParaMiembros,
  personas: readonly PersonaParaMiembros[],
): string[] | null {
  if (!sincronizaMiembros(c)) return null;
  return personas.filter((p) => correspondeMiembro(c, p)).map((p) => p.id);
}

export interface CambiosMiembros {
  agregar: string[];
  quitar: string[];
}

/**
 * Qué cambiar para pasar de los miembros actuales a los esperados. Los que se quedan conservan su rol
 * (un moderador sigue siéndolo); quien deja de corresponder sale, también si era moderador.
 */
export function cambiosDeMiembros(
  actuales: readonly string[],
  esperados: readonly string[],
): CambiosMiembros {
  const hay = new Set(actuales);
  const debe = new Set(esperados);
  return {
    agregar: [...debe].filter((id) => !hay.has(id)).sort(),
    quitar: [...hay].filter((id) => !debe.has(id)).sort(),
  };
}
