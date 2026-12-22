/**
 * Filtro por duración y orden del catálogo (T-76 #421; prototipo `is.catalogo`). Se aplican en la
 * pantalla sobre los cursos que ya entrega GET /cursos (`duracion_min` y `obligatorio`), sin pedir
 * nada nuevo a la API.
 *
 * Rangos del prototipo: «Menos de 2 h» (< 120 min), «2 a 4 h» (120 a 240 min, ambos incluidos) y
 * «Más de 4 h» (> 240 min). «Relevancia» conserva el orden de la API; «Nombre A-Z» ordena por
 * título en español; «Obligatorios primero» sube los obligatorios y respeta el orden de la API en
 * cada grupo.
 */

export type FiltroDuracion = '' | 'menos-2h' | '2-4h' | 'mas-4h';
export type OrdenCatalogo = 'relevancia' | 'nombre' | 'obligatorios';

export const OPCIONES_DURACION: readonly { valor: FiltroDuracion; texto: string }[] = [
  { valor: '', texto: 'Duración' },
  { valor: 'menos-2h', texto: 'Menos de 2 h' },
  { valor: '2-4h', texto: '2 a 4 h' },
  { valor: 'mas-4h', texto: 'Más de 4 h' },
];

export const OPCIONES_ORDEN: readonly { valor: OrdenCatalogo; texto: string }[] = [
  { valor: 'relevancia', texto: 'Relevancia' },
  { valor: 'nombre', texto: 'Nombre A-Z' },
  { valor: 'obligatorios', texto: 'Obligatorios primero' },
];

interface CursoOrdenable {
  titulo: string;
  duracion_min: number;
  obligatorio: boolean;
}

export function cumpleDuracion(minutos: number, filtro: FiltroDuracion): boolean {
  switch (filtro) {
    case 'menos-2h':
      return minutos < 120;
    case '2-4h':
      return minutos >= 120 && minutos <= 240;
    case 'mas-4h':
      return minutos > 240;
    default:
      return true;
  }
}

const comparadorTitulo = new Intl.Collator('es-PE', { sensitivity: 'base', numeric: true });

/** Devuelve una lista nueva: no cambia la que llega. */
export function filtrarYOrdenar<T extends CursoOrdenable>(
  cursos: readonly T[],
  duracion: FiltroDuracion,
  orden: OrdenCatalogo,
): T[] {
  const filtrados = cursos.filter((c) => cumpleDuracion(c.duracion_min, duracion));
  if (orden === 'nombre') {
    return filtrados.sort((a, b) => comparadorTitulo.compare(a.titulo, b.titulo));
  }
  if (orden === 'obligatorios') {
    // Array.prototype.sort es estable: cada grupo conserva el orden de la API.
    return filtrados.sort((a, b) => Number(b.obligatorio) - Number(a.obligatorio));
  }
  return filtrados;
}
