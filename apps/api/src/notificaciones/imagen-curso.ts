/**
 * T-135 (#562): foto del curso para el correo. Solo las rutas públicas de la web («/muestra/cursos/»):
 * las portadas subidas viven en el almacén privado y su enlace vence.
 */
export function imagenDeCurso(portada: string | null): { imagen?: string } {
  return portada !== null && /^\/muestra\/cursos\/[\w-]+\.jpg$/.test(portada)
    ? { imagen: portada }
    : {};
}
