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
  | 'certificado.ver'
  | 'reporte.ver'
  | 'encuesta.ver_resultados'
  | 'comunidad.moderar'
  | 'sso.gestionar'
  | 'empresa.configurar'
  | 'empresa.listar'
  | 'integracion.gestionar'
  | 'equipo.gestionar';

export interface OpcionMenu {
  etiqueta: string;
  ruta: string;
  icono: NombreIcono;
  /** Permiso que la habilita. `null`: la ve todo usuario que entra al portal. */
  permiso: PermisoMenu | null;
  /** Etiqueta del menú inferior en el celular (solo portal del trabajador). */
  etiquetaCorta?: string;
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
  { etiqueta: 'Catálogo', ruta: '/catalogo', icono: 'catalogo', permiso: null },
  {
    etiqueta: 'Comunidades',
    ruta: '/comunidades',
    icono: 'comunidades',
    permiso: null,
    etiquetaCorta: 'Comunidad',
  },
  { etiqueta: 'Certificados', ruta: '/certificados', icono: 'certificados', permiso: null },
  { etiqueta: 'Logros', ruta: '/logros', icono: 'logros', permiso: null },
  { etiqueta: 'Rutas', ruta: '/rutas', icono: 'rutas', permiso: null },
  { etiqueta: 'Mi rendimiento', ruta: '/mi-rendimiento', icono: 'rendimiento', permiso: null },
  { etiqueta: 'Perfil', ruta: '/perfil', icono: 'perfil', permiso: null, etiquetaCorta: 'Perfil' },
];

/**
 * Portal del admin corporativo (sección 5): admin_empresa y supervisor (este último, limitado
 * por sus permisos). «Activación» va justo debajo de Tablero (5.14). Sin «Leads»: los leads son
 * de la aseguradora y se ven en la consola (decisión de NOVIT en #120).
 */
export const menuAdmin: readonly OpcionMenu[] = [
  { etiqueta: 'Tablero', ruta: '/admin/tablero', icono: 'tablero', permiso: 'tablero.ver' },
  {
    etiqueta: 'Activación',
    ruta: '/admin/activacion',
    icono: 'activacion',
    permiso: 'activacion.ver',
  },
  { etiqueta: 'Usuarios', ruta: '/admin/usuarios', icono: 'comunidades', permiso: 'usuario.ver' },
  { etiqueta: 'Cursos', ruta: '/admin/cursos', icono: 'cursos', permiso: 'curso.gestionar' },
  {
    etiqueta: 'Contenido SCORM',
    ruta: '/admin/scorm',
    icono: 'scorm',
    permiso: 'curso.gestionar',
  },
  {
    etiqueta: 'Banco de preguntas',
    ruta: '/admin/banco-de-preguntas',
    icono: 'banco',
    permiso: 'banco.gestionar',
  },
  {
    etiqueta: 'Calificaciones',
    ruta: '/admin/calificaciones',
    icono: 'calificaciones',
    permiso: 'calificacion.ver',
  },
  { etiqueta: 'Rutas', ruta: '/admin/rutas', icono: 'rutasAdmin', permiso: 'ruta.gestionar' },
  {
    etiqueta: 'Automatizaciones',
    ruta: '/admin/automatizaciones',
    icono: 'automatizaciones',
    permiso: 'automatizacion.gestionar',
  },
  {
    etiqueta: 'Certificados',
    ruta: '/admin/certificados',
    icono: 'certificados',
    permiso: 'certificado.ver',
  },
  { etiqueta: 'Reportes', ruta: '/admin/reportes', icono: 'reportes', permiso: 'reporte.ver' },
  {
    etiqueta: 'Encuestas',
    ruta: '/admin/encuestas',
    icono: 'encuestas',
    permiso: 'encuesta.ver_resultados',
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
  },
  {
    etiqueta: 'Integraciones',
    ruta: '/admin/integraciones',
    icono: 'integracionesAdmin',
    permiso: 'sso.gestionar',
  },
  {
    etiqueta: 'Personalización',
    ruta: '/admin/personalizacion',
    icono: 'personalizacion',
    permiso: 'empresa.configurar',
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

/** Opciones del portal que el usuario puede ver con los permisos que trae `GET /me`. */
export function filtrarMenu(portal: Portal, permisos: Iterable<string>): OpcionMenu[] {
  const tiene = new Set(permisos);
  return menusPorPortal[portal].filter(
    (opcion) => opcion.permiso === null || tiene.has(opcion.permiso),
  );
}

/** Opciones del menú inferior del celular: las que tienen etiqueta corta. */
export function opcionesMenuInferior(opciones: readonly OpcionMenu[]): OpcionMenu[] {
  return opciones.filter((opcion) => opcion.etiquetaCorta !== undefined);
}

/** La opción activa es la de la ruta actual o la de la sección que la contiene. */
export function esRutaActiva(rutaOpcion: string, rutaActual: string): boolean {
  return rutaActual === rutaOpcion || rutaActual.startsWith(`${rutaOpcion}/`);
}
