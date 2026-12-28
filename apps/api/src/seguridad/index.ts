export {
  contextoRls,
  estaEnAlcance,
  exigirEnAlcance,
  filtroDeAlcance,
  noEncontrado,
  sinPermiso,
} from './alcance.js';
export type { FiltroAlcance, RegistroConAlcance } from './alcance.js';
export {
  AlcanceActual,
  PermiteCambioPendiente,
  Publico,
  RequierePermiso,
  RequiereRol,
  SinMarca,
  SoloMarca,
} from './decoradores.js';
export { GuardAlcance } from './guard-alcance.js';
export type { AlcanceSolicitud, SesionUsuario, SolicitudConSesion } from './sesion.js';
