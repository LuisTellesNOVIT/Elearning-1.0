/**
 * Entrada al portal sin esperas (T-115 #523). Después de ingresar, la página no se recarga y el guion
 * de precarga (#400) no corre: GET /me, GET /me/inicio, GET /comunidades y sus publicaciones iban en
 * fila, a medio segundo cada uno. Aquí se piden a la vez, apenas llega el token.
 */
import { RUTA_INICIO, RUTAS_COLUMNA_INICIO } from './inicio';
import { adelantar } from './precarga';
import { destinoDe, type Tokens } from './sesion';
import { tomarDestino } from './volver';

/**
 * Pide los datos de la pantalla de entrada y devuelve su ruta: la que la persona abrió antes de
 * ingresar (T-136) o la de su portal.
 */
export function prepararEntrada(tokens: Tokens): string {
  // Con cambio de contraseña pendiente, la página pedida espera hasta después del cambio.
  if (tokens.debe_cambiar_password) return destinoDe(tokens);
  const pedida = tomarDestino(tokens.portal);
  const destino = pedida ?? destinoDe(tokens);
  adelantar(
    destino === '/inicio' ? ['/me', RUTA_INICIO, ...RUTAS_COLUMNA_INICIO] : ['/me'],
    tokens.access_token,
  );
  return destino;
}

/**
 * Despierta la API mientras la persona escribe su clave: en Vercel una función sin uso tarda en
 * arrancar y, al hacerlo, también abre la base de datos. La respuesta no importa.
 */
export function despertarApi(): void {
  void fetch('/v1/salud', { priority: 'low' }).catch(() => undefined);
}
