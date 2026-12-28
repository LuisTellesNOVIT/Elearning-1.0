/**
 * Compañía con la que trabaja el superadmin de NOVIT (T-173 #626). Ve todas las aseguradoras, pero de
 * una en una: lo que lee y lo que crea es siempre de la elegida, y la API lo garantiza con la cabecera
 * `X-Marca`. La elección dura lo que la sesión de la pestaña y va en la dirección (`?marca=sanna`).
 * Los demás roles no tienen compañía elegida: la suya sale de su cuenta.
 */
export const CLAVE_COMPANIA = 'novit-compania';
export const CABECERA_MARCA = 'X-Marca';

const VALIDA = /^[a-z0-9-]{1,30}$/;

export function companiaElegida(): string | null {
  try {
    const clave = window.sessionStorage.getItem(CLAVE_COMPANIA);
    return clave !== null && VALIDA.test(clave) ? clave : null;
  } catch {
    return null;
  }
}

export function recordarCompania(clave: string): void {
  try {
    window.sessionStorage.setItem(CLAVE_COMPANIA, clave);
  } catch {
    // Sin almacenamiento no se recuerda: la consola vuelve a preguntar.
  }
}

/** Al cerrar sesión: quien ingrese después elige la suya. */
export function olvidarCompania(): void {
  try {
    window.sessionStorage.removeItem(CLAVE_COMPANIA);
  } catch {
    // Nada que olvidar.
  }
}

/** Cabecera de las llamadas a la API; vacía si no hay compañía elegida. */
export function cabeceraCompania(): Record<string, string> {
  const clave = typeof window === 'undefined' ? null : companiaElegida();
  return clave === null ? {} : { [CABECERA_MARCA]: clave };
}

/** Id del registro que abre una ruta de la consola, o null. */
export function registroDeRuta(ruta: string): string | null {
  return (
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(ruta)?.[0].toLowerCase() ??
    null
  );
}

/** Lista a la que se vuelve al cambiar de compañía: el registro abierto es de la anterior. */
export function rutaSinRegistro(ruta: string): string {
  if (registroDeRuta(ruta) === null) return ruta;
  return `/${ruta.split('/').slice(1, 3).join('/')}`;
}

/** Misma dirección con la compañía puesta, para compartirla. */
export function conCompania(url: string, clave: string): string {
  const u = new URL(url);
  u.searchParams.set('marca', clave);
  return `${u.pathname}${u.search}${u.hash}`;
}
