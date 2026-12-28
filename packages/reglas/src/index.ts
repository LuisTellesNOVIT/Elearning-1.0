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
export {
  canal2faRequerido,
  clasificarIdentificador,
  estaBloqueada,
  LIMITES_ACCESO,
  mensajeCodigoIncorrecto,
  MENSAJES_ACCESO,
  registrarIntentoFallido,
  validarIdentificadorWeb,
  validarPassword,
} from './acceso.js';
export type { Canal2fa, Identificador } from './acceso.js';
export * from './usuarios/index.js';
export * from './banco/banco.js';
export * from './matricula/index.js';
export * from './resena/index.js';
export * from './cursos-gestion/index.js';
export * from './evaluacion/evaluacion.js';
export * from './evaluacion/intento.js';
export * from './progreso/index.js';
export * from './certificacion/index.js';
export * from './reportes/index.js';
export * from './privacidad/index.js';
export * from './integraciones/integraciones.js';
export * from './integraciones/emifast.js';
export * from './activacion/index.js';
export * from './encuestas/index.js';
export * from './rutas/index.js';
export * from './notificaciones/index.js';
export * from './empresa/personalizacion.js';
export * from './empresa/consola.js';
export * from './logros/index.js';
export * from './comunidades/index.js';
export * from './leads/index.js';
export * from './repasos/repasos.js';
export * from './practicas/listas.js';
export * from './practicas/practicas.js';
export * from './marcas/index.js';
