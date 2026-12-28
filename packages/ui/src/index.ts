export {
  aseguradoraFeSeguros,
  combinacionesDeTexto,
  combinacionesNoTextuales,
  contraste,
  logosFeSeguros,
  marca,
  NOMBRE_PORTAL_EMPRESA_MAX,
  inicialesEmpresa,
  nombreVisibleEmpresa,
  variablesCss,
  variablesDeColor,
} from './marca.js';
export type { ColorMarca, EmpresaMarca, Marca, MarcaAseguradora } from './marca.js';

export {
  esRutaActiva,
  filtrarMenu,
  gruposMenu,
  menuAdmin,
  menuConsola,
  menusPorPortal,
  opcionOtroPortal,
  puedeEntrar,
  menuTrabajador,
  opcionesMenuInferior,
  opcionesMenuMas,
  seccionesMenu,
} from './menus.js';
export type { GrupoMenu, OpcionMenu, PermisoMenu, Portal, SeccionMenu } from './menus.js';

export { Icono, nombresIconos } from './iconos.js';
export type { NombreIcono } from './iconos.js';

export {
  Alerta,
  Avatar,
  BarraProgreso,
  Boton,
  CampoSeleccion,
  clasesBoton,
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
  OpcionesBoton,
  TamanoBoton,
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

export {
  Anillo,
  BarraFiltros,
  CabeceraBloque,
  CabeceraDetalle,
  Cargando,
  CuadriculaIndicadores,
  Indicador,
  NavegacionPildoras,
  Paginacion,
  PlantillaPagina,
  Silueta,
  TablaAdaptable,
  Vacio,
  VerMas,
} from './componentes/estructura.js';
export type {
  AnilloProps,
  CabeceraBloqueProps,
  CabeceraDetalleProps,
  CargandoProps,
  IndicadorProps,
  Miga,
  NavegacionPildorasProps,
  PaginacionProps,
  Pildora,
  PlantillaPaginaProps,
  SiluetaProps,
  TablaAdaptableProps,
  VacioProps,
  VerMasProps,
} from './componentes/estructura.js';

export { Ventana } from './componentes/ventana.js';
export type { VentanaProps } from './componentes/ventana.js';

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
