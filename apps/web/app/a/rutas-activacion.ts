/**
 * Rutas de la API que la activación pide al abrir (HU-T14 #77). Las usan la pantalla y la precarga
 * de la página (bug #400): tienen que ser idénticas para que la pantalla tome la respuesta precargada.
 */
export function rutaEnlaceEmpresa(codigo: string, origen?: string): string {
  const consulta = origen ? `?o=${encodeURIComponent(origen)}` : '';
  return `/public/activacion/${encodeURIComponent(codigo)}${consulta}`;
}

export function rutaEnlacePersonal(token: string): string {
  return `/public/activacion/enlace/${encodeURIComponent(token)}`;
}
