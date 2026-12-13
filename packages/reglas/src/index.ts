export { exito, fallo } from './resultado.js';
export type { ErrorDeRegla, Resultado } from './resultado.js';
export {
  ALCANCE_DEL_ROL,
  ALCANCES,
  alcanceDelRolParaPermiso,
  alcanceMayor,
  alcanceParaPermiso,
  alcanceParaRoles,
  esClavePermiso,
  MATRIZ_PERMISOS,
  ROLES,
  sedesParaPermiso,
} from './permisos.js';
export type { Alcance, ClavePermiso, RolAsignado, RolSistema } from './permisos.js';
export * from './usuarios/index.js';
