/**
 * Menús de los tres portales (documento funcional, secciones 4, 5 y 6; T-09 #56).
 *
 * Cada opción declara el permiso de «Enums y catálogos» §4 que la habilita; `filtrarMenu`
 * oculta las que el usuario no tiene. Ocultar una opción es solo comodidad: la API sigue
 * respondiendo 403 o 404 si alguien llega a la ruta sin permiso.
 *
 * Las rutas son las de la web; cada historia crea su pantalla.
 */
import type { NombreIcono } from './iconos.js';

export type Portal = 'trabajador' | 'admin' | 'consola';

/** Claves de permiso de «Enums y catálogos» §4 que usan los menús. */
export type PermisoMenu =
  | 'tablero.ver'
  | 'activacion.ver'
  | 'activacion.aseguradora'
  | 'lead.gestionar'
  | 'usuario.ver'
  | 'curso.gestionar'
  | 'banco.gestionar'
  | 'calificacion.ver'
  | 'ruta.gestionar'
  | 'automatizacion.gestionar'
  | 'plantilla.gestionar'
  | 'certificado.ver'
  | 'reporte.ver'
  | 'encuesta.ver_resultados'
  | 'comunidad.moderar'
  | 'sso.gestionar'
  | 'empresa.configurar'
  | 'empresa.listar'
  | 'integracion.gestionar'
  | 'equipo.gestionar';

/**
 * Grupos del menú del admin (T-92 #470, renovación visual aprobada por NOVIT el 20/12/2026): las
 * mismas opciones, ordenadas por tema. Una opción sin grupo va al final, sin título.
 */
export const gruposMenu = ['Resumen', 'Personas', 'Formación', 'Seguimiento', 'Empresa'] as const;
export type GrupoMenu = (typeof gruposMenu)[number];

export interface OpcionMenu {
  etiqueta: string;
  ruta: string;
  icono: NombreIcono;
  /** Permiso que la habilita. `null`: la ve todo usuario que entra al portal. */
  permiso: PermisoMenu | null;
  /**
   * Etiqueta del menú inferior en el celular (solo portal del trabajador). Las opciones sin ella
   * van en «Más» (T-92 #470).
   */
  etiquetaCorta?: string;
  /** Además del permiso, exige uno de estos roles (T-139 #570). */
  roles?: readonly string[];
  /** Grupo del menú lateral (solo portal del admin, T-92 #470). */
  grupo?: GrupoMenu;
}

/** Portal del trabajador (sección 4). Sus opciones no dependen de una clave de permiso. */
export const menuTrabajador: readonly OpcionMenu[] = [
  { etiqueta: 'Inicio', ruta: '/inicio', icono: 'inicio', permiso: null, etiquetaCorta: 'Inicio' },
  {
    etiqueta: 'Mis cursos',
    ruta: '/mis-cursos',
    icono: 'cursos',
    permiso: null,
    etiquetaCorta: 'Cursos',
  },
  {
    etiqueta: 'Catálogo',
    ruta: '/catalogo',
    icono: 'catalogo',
    permiso: null,
    etiquetaCorta: 'Catálogo',
  },
  { etiqueta: 'Comunidades', ruta: '/comunidades', icono: 'comunidades', permiso: null },
  {
    etiqueta: 'Certificados',
    ruta: '/certificados',
    icono: 'certificados',
    permiso: null,
    etiquetaCorta: 'Certificados',
  },
  { etiqueta: 'Logros', ruta: '/logros', icono: 'logros', permiso: null },
  { etiqueta: 'Rutas', ruta: '/rutas', icono: 'rutas', permiso: null },
  { etiqueta: 'Mi rendimiento', ruta: '/mi-rendimiento', icono: 'rendimiento', permiso: null },
  { etiqueta: 'Perfil', ruta: '/perfil', icono: 'perfil', permiso: null },
];

/**
 * Portal del admin corporativo (sección 5): admin_empresa y supervisor (este último, limitado
 * por sus permisos). «Activación» va justo debajo de Tablero (5.14). Sin «Leads»: los leads son
 * de la aseguradora y se ven en la consola (decisión de NOVIT en #120).
 *
 * T-92 (#470): el menú lateral las muestra agrupadas en Resumen, Personas, Formación, Seguimiento y
 * Empresa (renovación visual aprobada por NOVIT el 20/12/2026); «Mi perfil» va al final, sin grupo.
 */
export const menuAdmin: readonly OpcionMenu[] = [
  {
    etiqueta: 'Tablero',
    ruta: '/admin/tablero',
    icono: 'tablero',
    permiso: 'tablero.ver',
    grupo: 'Resumen',
  },
  {
    etiqueta: 'Activación',
    ruta: '/admin/activacion',
    icono: 'activacion',
    permiso: 'activacion.ver',
    grupo: 'Resumen',
  },
  {
    etiqueta: 'Usuarios',
    ruta: '/admin/usuarios',
    icono: 'comunidades',
    permiso: 'usuario.ver',
    grupo: 'Personas',
  },
  {
    etiqueta: 'Cursos',
    ruta: '/admin/cursos',
    icono: 'cursos',
    permiso: 'curso.gestionar',
    grupo: 'Formación',
  },
  {
    etiqueta: 'Contenido SCORM',
    ruta: '/admin/scorm',
    icono: 'scorm',
    permiso: 'curso.gestionar',
    grupo: 'Formación',
  },
  {
    etiqueta: 'Banco de preguntas',
    ruta: '/admin/banco-de-preguntas',
    icono: 'banco',
    permiso: 'banco.gestionar',
    grupo: 'Formación',
  },
  {
    etiqueta: 'Calificaciones',
    ruta: '/admin/calificaciones',
    icono: 'calificaciones',
    permiso: 'calificacion.ver',
    grupo: 'Formación',
  },
  {
    etiqueta: 'Rutas',
    ruta: '/admin/rutas',
    icono: 'rutasAdmin',
    permiso: 'ruta.gestionar',
    grupo: 'Formación',
  },
  {
    etiqueta: 'Automatizaciones',
    ruta: '/admin/automatizaciones',
    icono: 'automatizaciones',
    permiso: 'automatizacion.gestionar',
    grupo: 'Seguimiento',
  },
  /** «Prácticas» (T-170 #621): el supervisor y el admin de empresa registran y ven los resultados. */
  {
    etiqueta: 'Prácticas',
    ruta: '/admin/practicas',
    icono: 'practicas',
    permiso: 'reporte.ver',
    grupo: 'Seguimiento',
  },
  /** «Repasos» (T-160 #601): el admin de empresa configura; el supervisor ve los resultados. */
  {
    etiqueta: 'Repasos',
    ruta: '/admin/repasos',
    icono: 'repasos',
    permiso: 'reporte.ver',
    grupo: 'Seguimiento',
  },
  /** «Plantillas de correo» (T-135 #562, RN-NOT-08): el admin de empresa activa y ajusta los días. */
  {
    etiqueta: 'Plantillas de correo',
    ruta: '/admin/plantillas-correo',
    icono: 'correo',
    permiso: 'plantilla.gestionar',
    grupo: 'Seguimiento',
  },
  {
    etiqueta: 'Certificados',
    ruta: '/admin/certificados',
    icono: 'certificados',
    permiso: 'certificado.ver',
    // El trabajador también tiene certificado.ver, solo para los suyos: un supervisor que además es
    // trabajador veía aquí una opción que responde 403 (T-139 #570).
    roles: ['admin_empresa'],
    grupo: 'Seguimiento',
  },
  {
    etiqueta: 'Reportes',
    ruta: '/admin/reportes',
    icono: 'reportes',
    permiso: 'reporte.ver',
    grupo: 'Seguimiento',
  },
  {
    etiqueta: 'Encuestas',
    ruta: '/admin/encuestas',
    icono: 'encuestas',
    permiso: 'encuesta.ver_resultados',
    grupo: 'Seguimiento',
  },
  /**
   * «Comunidades» (T-50 #361, P-166 #351 punto 11): el admin de empresa crea, edita, archiva y
   * reactiva comunidades, asigna miembros y moderadores y revisa el contenido reportado; el
   * supervisor ve solo la cola de moderación de las comunidades de sus sedes (P-158 #322).
   */
  {
    etiqueta: 'Comunidades',
    ruta: '/admin/comunidades',
    icono: 'comunidades',
    permiso: 'comunidad.moderar',
    grupo: 'Personas',
  },
  {
    etiqueta: 'Integraciones',
    ruta: '/admin/integraciones',
    icono: 'integracionesAdmin',
    permiso: 'sso.gestionar',
    grupo: 'Empresa',
  },
  {
    etiqueta: 'Personalización',
    ruta: '/admin/personalizacion',
    icono: 'personalizacion',
    permiso: 'empresa.configurar',
    grupo: 'Empresa',
  },
  /** «Mi perfil» (HU-T12 #89, P-135 #256): supervisor y admin de empresa. */
  { etiqueta: 'Mi perfil', ruta: '/admin/perfil', icono: 'perfil', permiso: null },
];

/**
 * Consola del superadmin NOVIT (sección 6). El admin_aseguradora usa la misma consola,
 * limitada a sus empresas. «Tablero» es la primera opción y la pantalla de entrada: el consolidado
 * del alcance (T-69 #410, decisión de NOVIT en #45). «Activación» es la vista por empresa de la
 * sección 6.6.
 *
 * «Catálogo global» (HU-S02, decisión de NOVIT en #120) es solo del superadmin. §4 no tiene una
 * clave propia para el catálogo general; se usa `curso.gestionar`, que en la consola solo tiene
 * el superadmin (el admin_aseguradora no la tiene y el admin_empresa no entra a la consola), y
 * §4 ya reserva al superadmin los bancos del catálogo general (decisión #21).
 */
export const menuConsola: readonly OpcionMenu[] = [
  { etiqueta: 'Tablero', ruta: '/consola/tablero', icono: 'tablero', permiso: 'tablero.ver' },
  { etiqueta: 'Clientes', ruta: '/consola/clientes', icono: 'clientes', permiso: 'empresa.listar' },
  {
    etiqueta: 'Activación',
    ruta: '/consola/activacion',
    icono: 'activacion',
    permiso: 'activacion.aseguradora',
  },
  {
    etiqueta: 'Catálogo global',
    ruta: '/consola/catalogo-global',
    icono: 'catalogo',
    permiso: 'curso.gestionar',
  },
  { etiqueta: 'Leads', ruta: '/consola/leads', icono: 'leads', permiso: 'lead.gestionar' },
  {
    etiqueta: 'Integraciones',
    ruta: '/consola/integraciones',
    icono: 'integraciones',
    permiso: 'integracion.gestionar',
  },
  /** «Prácticas» (T-170 #621): configuración general y resultados. */
  {
    etiqueta: 'Prácticas',
    ruta: '/consola/practicas',
    icono: 'practicas',
    permiso: 'empresa.configurar',
  },
  /** «Repasos» (T-160 #601): configuración general y resultados. */
  {
    etiqueta: 'Repasos',
    ruta: '/consola/repasos',
    icono: 'repasos',
    permiso: 'empresa.configurar',
  },
  /** «Plantillas de correo» (T-135 #562, RN-NOT-08): admin de aseguradora y superadmin. */
  {
    etiqueta: 'Plantillas de correo',
    ruta: '/consola/plantillas-correo',
    icono: 'correo',
    permiso: 'plantilla.gestionar',
  },
  /** «Equipo» (HU-S06 #325, P-157 #321): admin de aseguradora y superadmin. Solo el superadmin. */
  {
    etiqueta: 'Equipo',
    ruta: '/consola/equipo',
    icono: 'comunidades',
    permiso: 'equipo.gestionar',
  },
  /** «Mi perfil» (HU-T12 #89, P-135 #256): admin de aseguradora y superadmin. */
  { etiqueta: 'Mi perfil', ruta: '/consola/perfil', icono: 'perfil', permiso: null },
];

export const menusPorPortal: Readonly<Record<Portal, readonly OpcionMenu[]>> = {
  trabajador: menuTrabajador,
  admin: menuAdmin,
  consola: menuConsola,
};

/** Opciones del portal que el usuario puede ver con los permisos y los roles que trae `GET /me`. */
export function filtrarMenu(
  portal: Portal,
  permisos: Iterable<string>,
  roles?: readonly string[],
): OpcionMenu[] {
  const tiene = new Set(permisos);
  return menusPorPortal[portal].filter(
    (opcion) =>
      (opcion.permiso === null || tiene.has(opcion.permiso)) &&
      (roles === undefined ||
        opcion.roles === undefined ||
        opcion.roles.some((r) => roles.includes(r))),
  );
}

/**
 * Dos roles en una misma cuenta (CP-SEG-22, T-139 #570): `portal` es el de entrada. Quien gestiona
 * una empresa y además es trabajador entra también al portal del trabajador.
 */
export function puedeEntrar(
  usuario: { portal: Portal; roles: readonly string[] },
  portal: Portal,
): boolean {
  return (
    usuario.portal === portal ||
    (portal === 'trabajador' && usuario.portal === 'admin' && usuario.roles.includes('trabajador'))
  );
}

/** Enlace del menú al otro portal de la misma cuenta, o ninguno si solo tiene uno (T-139 #570). */
export function opcionOtroPortal(
  usuario: { portal: Portal; roles: readonly string[] },
  actual: Portal,
): OpcionMenu[] {
  if (usuario.portal !== 'admin' || !puedeEntrar(usuario, 'trabajador')) return [];
  return actual === 'trabajador'
    ? [
        {
          etiqueta: 'Portal de gestión',
          ruta: '/admin/tablero',
          icono: 'tablero',
          permiso: null,
        },
      ]
    : [{ etiqueta: 'Mi capacitación', ruta: '/mis-cursos', icono: 'cursos', permiso: null }];
}

/** Opciones del menú inferior del celular: las que tienen etiqueta corta. */
export function opcionesMenuInferior(opciones: readonly OpcionMenu[]): OpcionMenu[] {
  return opciones.filter((opcion) => opcion.etiquetaCorta !== undefined);
}

/** Opciones de «Más» en el menú inferior del celular: las que no tienen etiqueta corta (T-92 #470). */
export function opcionesMenuMas(opciones: readonly OpcionMenu[]): OpcionMenu[] {
  return opciones.filter((opcion) => opcion.etiquetaCorta === undefined);
}

export interface SeccionMenu {
  /** `null`: opciones sin grupo, al final y sin título. */
  grupo: GrupoMenu | null;
  opciones: OpcionMenu[];
}

/**
 * Secciones del menú lateral en el orden de `gruposMenu` (T-92 #470), sin las vacías (las opciones
 * ya vienen filtradas por permisos). Dentro de cada grupo se conserva el orden del menú. Si
 * ninguna opción tiene grupo (trabajador y consola), devuelve una sola sección sin título.
 */
export function seccionesMenu(opciones: readonly OpcionMenu[]): SeccionMenu[] {
  const secciones: SeccionMenu[] = gruposMenu.map((grupo) => ({
    grupo,
    opciones: opciones.filter((opcion) => opcion.grupo === grupo),
  }));
  secciones.push({
    grupo: null,
    opciones: opciones.filter((opcion) => opcion.grupo === undefined),
  });
  return secciones.filter((seccion) => seccion.opciones.length > 0);
}

/** La opción activa es la de la ruta actual o la de la sección que la contiene. */
export function esRutaActiva(rutaOpcion: string, rutaActual: string): boolean {
  return rutaActual === rutaOpcion || rutaActual.startsWith(`${rutaOpcion}/`);
}
