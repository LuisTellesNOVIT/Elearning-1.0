export {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  ejecutarConAlcance,
  ROL_API,
  ROL_APP,
  valoresDelContexto,
} from './alcance.js';
export type { ContextoRls, NivelRls, TransaccionPrisma } from './alcance.js';
export { asegurarAutomatizacionesBase, type EventoBase } from './automatizaciones-base.js';
export { crearClientePrisma, validarUrlBaseDatos } from './conexion.js';
export {
  ContenidoMuestraNoPermitido,
  contenidoMuestraPermitido,
  esProduccion,
  MARCA_MUESTRA,
  MENSAJE_CONTENIDO_MUESTRA,
  textosDeMuestra,
  verificarPublicacionSinMuestra,
} from './contenido-muestra.js';
export {
  ACCION_DEPURAR_AUDITORIA,
  type ClienteAuditoria,
  type ClienteDepuracion,
  depurarRegistroAuditoria,
  type EntradaAuditoria,
  esClaveSensible,
  LARGO_MAXIMO_ACCION,
  LARGO_MAXIMO_ENTIDAD,
  normalizarIp,
  PLAZO_CONSERVACION_AUDITORIA_ANOS,
  PATRON_CLAVE_SENSIBLE,
  prepararRegistroAuditoria,
  quitarDatosSensibles,
  registrarAuditoria,
  VALOR_OMITIDO,
} from './auditoria.js';
export { PrismaClient } from './generado/client.js';
export { JSON_NULO } from './json-nulo.js';
export {
  emitirInvitacion,
  enlaceInvitacion,
  hashToken,
  type InvitacionEmitida,
} from './invitacion.js';
export {
  crearPrimerSuperadmin,
  crearPrimerSuperadminEnTransaccion,
  type DatosPrimerSuperadmin,
  type EnlaceReemitido,
  ErrorPrimerSuperadmin,
  insertarEnlaceReemitido,
  insertarSuperadminInvitado,
  reemitirEnlaceSuperadmin,
  reemitirEnlaceSuperadminEnTransaccion,
  type SuperadminInvitado,
  validarDatosPrimerSuperadmin,
} from './superadmin/primer-superadmin.js';
export {
  rangoTrabajadoresBase,
  rangoTrabajadoresPrisma,
  type RangoTrabajadoresBase,
} from './leads.js';
