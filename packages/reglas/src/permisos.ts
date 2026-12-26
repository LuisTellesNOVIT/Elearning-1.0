/**
 * Matriz de permisos por rol (RN-SEG-08, decisión #58). Fuente: `05-enums-y-catalogos.md`,
 * sección 4. La prueba `permisos.test.ts` compara esta tabla con el documento, y la de la base
 * (`esquema.integracion.test.ts`) compara `rol_permiso` con el mismo documento.
 */

/** Roles del sistema (05, sección 1). Sin roles personalizados (decisión #6). */
export const ROLES = [
  'trabajador',
  'supervisor',
  'admin_empresa',
  'admin_aseguradora',
  'superadmin',
] as const;
export type RolSistema = (typeof ROLES)[number];

/**
 * Alcance de datos, de menor a mayor: propio = sus datos · sede = la sede asignada al supervisor ·
 * empresa = su empresa · aseguradora = las empresas de su aseguradora · todo = toda la plataforma.
 */
export const ALCANCES = ['propio', 'sede', 'empresa', 'aseguradora', 'todo'] as const;
export type Alcance = (typeof ALCANCES)[number];

type FilaMatriz = Readonly<Partial<Record<RolSistema, Alcance>>>;

const E: FilaMatriz = { admin_empresa: 'empresa', superadmin: 'todo' };

/** Una fila por clave; un rol ausente es «—» (sin permiso). */
export const MATRIZ_PERMISOS = {
  'usuario.gestionar': E,
  'usuario.importar': E,
  'curso.gestionar': E,
  'curso.publicar': E,
  'banco.gestionar': E,
  'banco.importar': E,
  'evaluacion.configurar': E,
  'evaluacion.intento_extra': E,
  'evaluacion.anular_intento': E,
  'calificacion.ver': {
    supervisor: 'sede',
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'calificacion.exportar': {
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'encuesta.configurar': E,
  /** La aseguradora ve solo promedios, NPS e informe (decisión #58). */
  'encuesta.ver_resultados': {
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  /**
   * Decisión #113 (HU-T09 #87): el trabajador modera con alcance «comunidades que modera»; en el
   * código es «propio» y la API lo limita a las comunidades donde miembro_comunidad.rol = moderador.
   */
  'comunidad.moderar': { trabajador: 'propio', supervisor: 'sede', admin_empresa: 'empresa' },
  'comunidad.gestionar': { admin_empresa: 'empresa' },
  'reporte.ver': {
    supervisor: 'sede',
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'tablero.ver': {
    supervisor: 'sede',
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'reporte.programar': E,
  'lead.gestionar': { admin_aseguradora: 'aseguradora', superadmin: 'todo' },
  'integracion.gestionar': { superadmin: 'todo' },
  'certificado.revocar': { superadmin: 'todo' },
  /** El supervisor, solo si el admin se lo habilita (usuario_rol.aprueba_activacion, RN-ACT-10). */
  'activacion.aprobar': { supervisor: 'sede', admin_empresa: 'empresa' },
  'empresa.listar': { admin_aseguradora: 'aseguradora', superadmin: 'todo' },
  'empresa.crear': { admin_aseguradora: 'aseguradora', superadmin: 'todo' },
  'empresa.ver': { admin_empresa: 'empresa', admin_aseguradora: 'aseguradora', superadmin: 'todo' },
  'empresa.configurar': {
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'empresa.suspender': { superadmin: 'todo' },
  'organizacion.gestionar': E,
  'usuario.ver': {
    supervisor: 'sede',
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'ruta.gestionar': E,
  'matricula.gestionar': E,
  'certificado.ver': { trabajador: 'propio', admin_empresa: 'empresa', superadmin: 'todo' },
  'automatizacion.gestionar': E,
  /** T-135 (#562, RN-NOT-08): plantillas de correo, cada uno en su alcance; el texto, solo NOVIT. */
  'plantilla.gestionar': {
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  /** T-170 (#621, RN-PRA-05): práctica en el puesto. La aseguradora y NOVIT leen el reporte, no registran. */
  'practica.registrar': { supervisor: 'sede', admin_empresa: 'empresa' },
  'reporte.exportar': {
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'activacion.ver': {
    supervisor: 'sede',
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'activacion.desbloquear': E,
  'activacion.reenviar_enlace': { supervisor: 'sede', admin_empresa: 'empresa' },
  'activacion.kit': {
    admin_empresa: 'empresa',
    admin_aseguradora: 'aseguradora',
    superadmin: 'todo',
  },
  'charla.gestionar': { supervisor: 'sede', admin_empresa: 'empresa' },
  'activacion.aseguradora': { admin_aseguradora: 'aseguradora', superadmin: 'todo' },
  'sso.gestionar': E,
  /**
   * «Equipo» de la consola (HU-S06 #325, P-157 #321): crear, desactivar y reinvitar a los
   * admin_aseguradora y superadmin. Solo el superadmin.
   */
  'equipo.gestionar': { superadmin: 'todo' },
} as const satisfies Record<string, FilaMatriz>;

export type ClavePermiso = keyof typeof MATRIZ_PERMISOS;

/** Alcance propio de cada rol, para las funciones sin clave de permiso (05, sección 4). */
export const ALCANCE_DEL_ROL: Readonly<Record<RolSistema, Alcance>> = {
  trabajador: 'propio',
  supervisor: 'sede',
  admin_empresa: 'empresa',
  admin_aseguradora: 'aseguradora',
  superadmin: 'todo',
};

/** Rol asignado a un usuario (tabla usuario_rol). */
export interface RolAsignado {
  clave: RolSistema;
  /** Sede del supervisor (obligatoria para ese rol, decisión #58). Nulo = toda la empresa. */
  sede_id: string | null;
  /** RN-ACT-10: el admin habilitó a este supervisor para aprobar solicitudes de acceso. */
  aprueba_activacion: boolean;
}

const orden = (a: Alcance): number => ALCANCES.indexOf(a);

/** El mayor de dos alcances. */
export function alcanceMayor(a: Alcance, b: Alcance): Alcance {
  return orden(a) >= orden(b) ? a : b;
}

/**
 * Lo que un rol asignado aporta para un permiso, o null si no lo concede. Un supervisor sin sede
 * no tiene alcance (decisión #58: el rol supervisor exige sede): falla cerrado.
 */
export function alcanceDelRolParaPermiso(rol: RolAsignado, permiso: ClavePermiso): Alcance | null {
  const fila: FilaMatriz = MATRIZ_PERMISOS[permiso];
  const alcance = fila[rol.clave] ?? null;
  if (alcance === null) return null;
  if (rol.clave === 'supervisor') {
    if (rol.sede_id === null) return null;
    if (permiso === 'activacion.aprobar' && !rol.aprueba_activacion) return null;
  }
  return alcance;
}

/**
 * RN-SEG-08: alcance con el que un usuario ejerce un permiso. Los permisos de sus roles se suman
 * (decisión #58) y vale el mayor alcance. Null = sin permiso (403 SIN_PERMISO).
 */
export function alcanceParaPermiso(
  roles: readonly RolAsignado[],
  permiso: ClavePermiso,
): Alcance | null {
  let resultado: Alcance | null = null;
  for (const rol of roles) {
    const alcance = alcanceDelRolParaPermiso(rol, permiso);
    if (alcance !== null)
      resultado = resultado === null ? alcance : alcanceMayor(resultado, alcance);
  }
  return resultado;
}

/** Sedes de los roles que conceden el permiso con alcance «sede» (las del supervisor). */
export function sedesParaPermiso(roles: readonly RolAsignado[], permiso: ClavePermiso): string[] {
  const sedes = roles
    .filter((r) => alcanceDelRolParaPermiso(r, permiso) === 'sede' && r.sede_id !== null)
    .map((r) => r.sede_id as string);
  return [...new Set(sedes)].sort();
}

/** Alcance para una función sin clave de permiso permitida a `permitidos` (p. ej. «mis matrículas»). */
export function alcanceParaRoles(
  roles: readonly RolAsignado[],
  permitidos: readonly RolSistema[],
): Alcance | null {
  let resultado: Alcance | null = null;
  for (const rol of roles) {
    if (!permitidos.includes(rol.clave)) continue;
    if (rol.clave === 'supervisor' && rol.sede_id === null) continue;
    const alcance = ALCANCE_DEL_ROL[rol.clave];
    resultado = resultado === null ? alcance : alcanceMayor(resultado, alcance);
  }
  return resultado;
}

export function esClavePermiso(valor: string): valor is ClavePermiso {
  return Object.hasOwn(MATRIZ_PERMISOS, valor);
}
