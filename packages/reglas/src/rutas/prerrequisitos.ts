import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * RN-RUT-04 (P-109, #208): bloqueo por prerrequisito. Lo usan Mis cursos, Mis rutas, el catálogo,
 * la lección, el progreso, los intentos y la autoinscripción (HU-T11, HU-T03, HU-T05).
 *
 * - Se aplica a quien tiene asignada, por cualquier vía, una ruta activa en la que el curso tiene
 *   prerrequisito. Si el curso está en dos rutas con prerrequisitos distintos, se exigen todos; a
 *   quien no tiene ninguna ruta con ese prerrequisito no se le bloquea.
 * - Cuenta como aprobado haber tenido alguna vez una matrícula aprobado o vencido del curso previo:
 *   un certificado vencido no vuelve a bloquear. Al aprobar, el bloqueo se levanta en el momento.
 */

export interface CursoDeRuta {
  curso_id: string;
  orden: number;
  prerrequisito_curso_id: string | null;
}

export interface RutaAsignada {
  estado: 'borrador' | 'activa' | 'archivada';
  cursos: readonly CursoDeRuta[];
}

/**
 * Prerrequisitos que faltan aprobar para abrir `cursoId`, sin repetir y en el orden en que aparecen.
 * Vacío = no está bloqueado. `aprobados`: cursos con alguna matrícula aprobado o vencido.
 */
export function prerrequisitosPendientes(
  cursoId: string,
  rutas: readonly RutaAsignada[],
  aprobados: ReadonlySet<string>,
): string[] {
  const pendientes: string[] = [];
  for (const ruta of rutas) {
    if (ruta.estado !== 'activa') continue;
    for (const c of ruta.cursos) {
      const previo = c.prerrequisito_curso_id;
      if (c.curso_id !== cursoId || previo === null) continue;
      if (!aprobados.has(previo) && !pendientes.includes(previo)) pendientes.push(previo);
    }
  }
  return pendientes;
}

/** RN-RUT-04: 409 CONFLICTO al abrir un curso bloqueado (decisión #168). */
export const mensajePrimeroAprueba = (tituloCursoPrevio: string): string =>
  `Primero aprueba ${tituloCursoPrevio}.`;

/** RN-RUT-04 (P-109, #208): 422 VALIDACION al guardar la ruta. */
export const MENSAJE_PRERREQUISITO_INVALIDO =
  'El prerrequisito debe ser un curso anterior de la ruta.';

/**
 * RN-RUT-04 (P-109, #208): al guardar la ruta, cada prerrequisito es otro curso de la misma ruta con
 * un orden menor (un curso tiene como máximo uno: la columna es única por fila).
 */
export function validarPrerrequisitos(cursos: readonly CursoDeRuta[]): Resultado<true> {
  const orden = new Map(cursos.map((c) => [c.curso_id, c.orden]));
  for (const c of cursos) {
    if (c.prerrequisito_curso_id === null) continue;
    const previo = orden.get(c.prerrequisito_curso_id);
    if (previo === undefined || c.prerrequisito_curso_id === c.curso_id || previo >= c.orden) {
      return fallo({
        regla: 'RN-RUT-04',
        codigo: 'VALIDACION',
        mensaje: MENSAJE_PRERREQUISITO_INVALIDO,
      });
    }
  }
  return exito(true);
}
