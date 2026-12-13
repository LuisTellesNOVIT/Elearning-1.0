export {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  ejecutarConAlcance,
  ROL_APP,
  valoresDelContexto,
} from './alcance.js';
export type { ContextoRls, NivelRls, TransaccionPrisma } from './alcance.js';
export { crearClientePrisma, validarUrlBaseDatos } from './conexion.js';
export { PrismaClient } from './generado/client.js';
