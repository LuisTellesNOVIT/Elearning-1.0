export { crearClientePrisma, validarUrlBaseDatos } from './conexion.js';
export {
  type ClienteAuditoria,
  type EntradaAuditoria,
  esClaveSensible,
  LARGO_MAXIMO_ACCION,
  LARGO_MAXIMO_ENTIDAD,
  normalizarIp,
  PATRON_CLAVE_SENSIBLE,
  prepararRegistroAuditoria,
  quitarDatosSensibles,
  registrarAuditoria,
  VALOR_OMITIDO,
} from './auditoria.js';
export { PrismaClient } from './generado/client.js';
