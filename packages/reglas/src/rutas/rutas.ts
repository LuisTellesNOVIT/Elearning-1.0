import { fechaDeLima } from '../certificacion/certificado.js';
import { exito, fallo, type Resultado } from '../resultado.js';
import { type CursoDeRuta, validarPrerrequisitos } from './prerrequisitos.js';

/**
 * Editor y asignación de rutas (HU-A07, #80): RN-RUT-01 (de 1 a 30 cursos sin repetir), la máquina
 * de `ruta.estado` (08, P-111 #210) y la fecha límite de RN-RUT-02 (P-110 #209). Los mensajes que la
 * especificación no fija son la propuesta de P-143 (#276).
 */

export type EstadoRuta = 'borrador' | 'activa' | 'archivada';
export type TipoAsignacion = 'puesto' | 'area' | 'sede' | 'usuario';

export const ESTADOS_RUTA: readonly EstadoRuta[] = ['borrador', 'activa', 'archivada'];
export const TIPOS_ASIGNACION: readonly TipoAsignacion[] = ['puesto', 'area', 'sede', 'usuario'];

/** RN-RUT-01: cursos por ruta. */
export const MINIMO_CURSOS_RUTA = 1;
export const MAXIMO_CURSOS_RUTA = 30;

/** P-110 (#209): plazo de la asignación en días (SMALLINT positivo; la base lo exige > 0). */
export const MAXIMO_PLAZO_DIAS = 3650;

export const MENSAJES_RUTA = {
  // RN-RUT-01, propuesta de P-143 (#276).
  sinCursos: 'Agrega al menos un curso a la ruta.',
  maximoCursos: 'Una ruta tiene como máximo 30 cursos.',
  cursoRepetido: 'Un curso no puede repetirse en la ruta.',
  cursoNoPublicado: 'Elige cursos publicados.',
  // RN-RUT-01 y P-111 (#210): 409 CONFLICTO.
  activaAntesDeAsignar: 'Activa la ruta antes de asignarla.',
  // P-143 (#276): 409 CONFLICTO.
  asignacionRepetida: 'La ruta ya está asignada a ese destino.',
  // 08: cualquier transición no listada.
  transicionInvalida: 'La ruta no puede pasar a ese estado.',
} as const;

/**
 * RN-RUT-01 y RN-RUT-04: valida la lista de cursos al crear o editar la ruta, en cualquier estado
 * (P-143 #276). El orden sale de la posición en la lista: el primero es el orden 1.
 */
export function validarCursosRuta(cursos: readonly CursoDeRuta[]): Resultado<true> {
  if (cursos.length < MINIMO_CURSOS_RUTA) {
    return fallo({ regla: 'RN-RUT-01', codigo: 'VALIDACION', mensaje: MENSAJES_RUTA.sinCursos });
  }
  if (cursos.length > MAXIMO_CURSOS_RUTA) {
    return fallo({
      regla: 'RN-RUT-01',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_RUTA.maximoCursos,
    });
  }
  if (new Set(cursos.map((c) => c.curso_id)).size !== cursos.length) {
    return fallo({
      regla: 'RN-RUT-01',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_RUTA.cursoRepetido,
    });
  }
  return validarPrerrequisitos(cursos);
}

/**
 * 08, Ruta (P-111 #210): borrador → activa (con 1 a 30 cursos), activa → archivada y
 * archivada → activa. Cualquier otra responde 409 TRANSICION_INVALIDA; quedarse en el mismo estado
 * no es una transición.
 */
export function transicionRuta(
  actual: EstadoRuta,
  nuevo: EstadoRuta,
  cantidadCursos: number,
): Resultado<EstadoRuta> {
  if (actual === nuevo) return exito(nuevo);
  const permitida =
    (actual === 'borrador' && nuevo === 'activa') ||
    (actual === 'activa' && nuevo === 'archivada') ||
    (actual === 'archivada' && nuevo === 'activa');
  if (!permitida) {
    return fallo({
      regla: 'RN-RUT-01',
      codigo: 'TRANSICION_INVALIDA',
      mensaje: MENSAJES_RUTA.transicionInvalida,
    });
  }
  if (nuevo === 'activa' && cantidadCursos < MINIMO_CURSOS_RUTA) {
    return fallo({ regla: 'RN-RUT-01', codigo: 'VALIDACION', mensaje: MENSAJES_RUTA.sinCursos });
  }
  return exito(nuevo);
}

/** RN-RUT-01 y P-111 (#210): solo una ruta activa se asigna. */
export function validarRutaAsignable(estado: EstadoRuta): Resultado<true> {
  if (estado !== 'activa') {
    return fallo({
      regla: 'RN-RUT-01',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_RUTA.activaAntesDeAsignar,
    });
  }
  return exito(true);
}

const DIA_MS = 86_400_000;

/**
 * RN-RUT-02 (P-110, #209): matricula.fecha_limite = día (en Lima, P-143 #276) en que se crea la
 * matrícula + plazo_dias; sin plazo, nula. CP-RUT-07: 05/01/2027 + 30 = 04/02/2027.
 */
export function fechaLimiteRuta(creadaEn: Date, plazoDias: number | null): Date | null {
  if (plazoDias === null) return null;
  return new Date(fechaDeLima(creadaEn).getTime() + plazoDias * DIA_MS);
}

/**
 * RN-RUT-04 (P-143, #276): texto del candado con uno o varios cursos previos, en el orden de la
 * ruta: «Primero aprueba SST.», «Primero aprueba SST y ALT.», «Primero aprueba A, B y C.».
 */
export function mensajePrimeroApruebaVarios(titulos: readonly string[]): string {
  const lista =
    titulos.length <= 1
      ? (titulos[0] ?? '')
      : `${titulos.slice(0, -1).join(', ')} y ${titulos[titulos.length - 1] ?? ''}`;
  return `Primero aprueba ${lista}.`;
}

/**
 * RN-RUT-02 (P-110, #209): ¿la asignación alcanza a este usuario? Por su puesto, área o sede
 * actuales, o por ser esa persona.
 */
export function asignacionAlcanza(
  asignacion: { tipo: TipoAsignacion; objetivo_id: string },
  usuario: { id: string; puesto_id: string | null; area_id: string | null; sede_id: string | null },
): boolean {
  switch (asignacion.tipo) {
    case 'puesto':
      return usuario.puesto_id === asignacion.objetivo_id;
    case 'area':
      return usuario.area_id === asignacion.objetivo_id;
    case 'sede':
      return usuario.sede_id === asignacion.objetivo_id;
    case 'usuario':
      return usuario.id === asignacion.objetivo_id;
  }
}
