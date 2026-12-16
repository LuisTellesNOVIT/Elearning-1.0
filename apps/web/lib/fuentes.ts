/**
 * Carga de Roboto en conexiones lentas (bug #400, §11 «Pantallas del trabajador en menos de 3 s en
 * 3G»). Las tres fuentes (67 KB) tienen la prioridad más alta del navegador: en 3G se descargaban
 * antes que el JavaScript y la pantalla tardaba más en responder.
 *
 * En 3G, 2G o con el ahorro de datos, la primera visita muestra la letra de respaldo de la marca
 * (Helvetica Neue o Arial, la misma que ya se veía mientras llegaba Roboto) hasta que la pantalla
 * responde, y recién ahí pide Roboto. Con buena conexión, en navegadores sin Network Information API
 * (Safari, Firefox) y en las visitas siguientes (Roboto ya está en la caché) no cambia nada: Roboto se
 * usa desde el principio.
 */
import { marca } from '@novit/ui';

/** Clase de <html> que activa Roboto. */
export const CLASE_FUENTES = 'fuentes';
/** Marca en localStorage: Roboto ya se descargó en este navegador. */
export const CLAVE_FUENTES = 'novit-fuentes';

/** Familia de la marca sin Roboto (la de respaldo). */
export const FAMILIA_RESPALDO = marca.tipografia.familia.replace(/^'Roboto',\s*/, '');

/** CSS: sin la clase, la variable de la marca usa la familia de respaldo y Roboto no se pide. */
export const CSS_FUENTES = `html:not(.${CLASE_FUENTES}) {\n--fuente-base: ${FAMILIA_RESPALDO};\n}`;

/** Guion en línea del <head>: decide antes de pintar si Roboto se usa desde el principio. */
export const GUION_FUENTES = `(function () {
  var html = document.documentElement;
  var c = navigator.connection;
  var lenta = !!c && (c.saveData === true || /^(slow-2g|2g|3g)$/.test(c.effectiveType || ''));
  var guardadas = false;
  try {
    guardadas = window.localStorage.getItem('${CLAVE_FUENTES}') === '1';
  } catch (e) {}
  if (!lenta || guardadas) html.classList.add('${CLASE_FUENTES}');
})();`;

/** Activa Roboto (después de hidratar) y recuerda que ya está en la caché. */
export function activarFuentes(): void {
  document.documentElement.classList.add(CLASE_FUENTES);
  try {
    window.localStorage.setItem(CLAVE_FUENTES, '1');
  } catch {
    // Sin localStorage (modo privado estricto): la próxima visita lenta vuelve a esperar.
  }
}
