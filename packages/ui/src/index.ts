export {
  aseguradoraFeSeguros,
  combinacionesDeTexto,
  combinacionesNoTextuales,
  contraste,
  logosFeSeguros,
  marca,
  NOMBRE_PORTAL_EMPRESA_MAX,
  nombreVisibleEmpresa,
  variablesCss,
} from './marca.js';
export type { ColorMarca, EmpresaMarca, Marca, MarcaAseguradora } from './marca.js';

export {
  esRutaActiva,
  filtrarMenu,
  menuAdmin,
  menuConsola,
  menusPorPortal,
  menuTrabajador,
  opcionesMenuInferior,
} from './menus.js';
export type { OpcionMenu, PermisoMenu, Portal } from './menus.js';

export { Icono, nombresIconos } from './iconos.js';
export type { NombreIcono } from './iconos.js';

export {
  Alerta,
  Avatar,
  BarraProgreso,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Casilla,
  EnlaceSaltar,
  Etiqueta,
  iniciales,
  Tarjeta,
} from './componentes/basicos.js';
export type {
  AlertaProps,
  BarraProgresoProps,
  BotonProps,
  CampoSeleccionProps,
  CampoTextoProps,
  CasillaProps,
  EtiquetaProps,
  OpcionSeleccion,
  TarjetaProps,
  Tono,
  VarianteBoton,
} from './componentes/basicos.js';

export { LogoAseguradora, MarcaPortal, PieOperador } from './componentes/marca-portal.js';
export type { LogoAseguradoraProps, MarcaPortalProps } from './componentes/marca-portal.js';

export { Pestanas } from './componentes/pestanas.js';
export type { Pestana, PestanasProps } from './componentes/pestanas.js';

export {
  CLAVE_MENU_PLEGADO,
  MarcoPortal,
  MenuLateral,
  RUTA_PERFIL,
} from './componentes/marco-portal.js';
export { MenuUsuario } from './componentes/menu-usuario.js';
export type { MenuUsuarioProps } from './componentes/menu-usuario.js';
export type {
  ComponenteEnlace,
  MarcoPortalProps,
  MenuLateralProps,
  PropsEnlace,
  UsuarioMarco,
} from './componentes/marco-portal.js';

export { CampanaNotificaciones, etiquetaDeTipo, haceCuanto } from './componentes/campana.js';
export type { CampanaNotificacionesProps, NotificacionCampana } from './componentes/campana.js';
