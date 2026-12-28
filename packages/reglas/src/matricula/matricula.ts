import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Matrícula: estados, avance, estado visible y autoinscripción (HU-T03, #63). Valores de
 * `05-enums-y-catalogos.md` (matricula_estado, matricula_origen, intento_estado).
 */

export type EstadoMatricula =
  'no_iniciado' | 'en_curso' | 'completado' | 'aprobado' | 'desaprobado' | 'vencido' | 'cerrado';

export type OrigenMatricula = 'ruta' | 'admin' | 'autoinscripcion' | 'emifast' | 'recertificacion';

export type EstadoIntento = 'en_curso' | 'enviado' | 'expirado' | 'anulado';

export type EstadoCurso = 'borrador' | 'anunciado' | 'publicado' | 'archivado';

/**
 * RN-PRO-01 (decisiones #10 y #25): estados de una matrícula «abierta». Como máximo una por
 * trabajador y curso; aprobado, vencido y cerrado quedan fuera del límite. Es el mismo conjunto del
 * índice único parcial matricula_usuario_id_curso_id_abierta_key.
 */
export const ESTADOS_ABIERTOS: readonly EstadoMatricula[] = [
  'no_iniciado',
  'en_curso',
  'completado',
  'desaprobado',
];

export const esMatriculaAbierta = (estado: EstadoMatricula): boolean =>
  ESTADOS_ABIERTOS.includes(estado);

/** RN-PRO-03: avance entero de 0 a 100 a partir del porcentaje guardado (NUMERIC(5,2)). */
export function avanceEntero(porcentaje: number): number {
  if (!Number.isFinite(porcentaje)) return 0;
  return Math.min(100, Math.max(0, Math.round(porcentaje)));
}

/** RN-PRO-03: avance_pct = lecciones completadas / lecciones del curso × 100, redondeado a entero. */
export function avanceDeLecciones(completadas: number, total: number): number {
  if (total <= 0) return 0;
  return avanceEntero((completadas / total) * 100);
}

/**
 * P-178 (#433, punto 5; T-81 #436): «Avance» de una persona en Admin › Usuarios = promedio, en
 * entero, del avance de sus cursos (una vez cada curso). Sin cursos no hay promedio: null, que la
 * pantalla muestra como «—» y no como 0 %.
 */
export function avanceDeUsuario(avances: readonly number[]): number | null {
  if (avances.length === 0) return null;
  return avanceEntero(avances.reduce((suma, a) => suma + a, 0) / avances.length);
}

/**
 * Pregunta #154 (P-76, propuesta conservadora): un curso es obligatorio para el trabajador cuando
 * `curso.obligatorio` y la matrícula la asignó la empresa (no la autoinscripción).
 */
export const esObligatorioPara = (cursoObligatorio: boolean, origen: OrigenMatricula): boolean =>
  cursoObligatorio && origen !== 'autoinscripcion';

/** Estados visibles de RN-CER-07 (decisión #29), los mismos de Calificaciones. */
export type EstadoVisible =
  'aprobado' | 'por_vencer' | 'vencido' | 'desaprobado' | 'en_curso' | 'no_iniciado';

export const ETIQUETA_ESTADO_VISIBLE: Readonly<Record<EstadoVisible, string>> = {
  aprobado: 'Aprobado',
  por_vencer: 'Por vencer',
  vencido: 'Vencido',
  desaprobado: 'Desaprobado',
  en_curso: 'En curso',
  no_iniciado: 'No iniciado',
};

export interface IntentoResumen {
  estado: EstadoIntento;
  nota: number | null;
  iniciado_en: Date;
  enviado_en: Date | null;
}

export interface EstadoVisibleCalculado {
  estado: EstadoVisible;
  /** «Puede volver a rendir el {fecha}» (RN-CER-07, RN-EVA-05); null si no corresponde. */
  puede_rendir_desde: Date | null;
}

/** Consumen intento los enviado y los expirado, no los anulado (RN-EVA-05, decisión #22). */
const consumeIntento = (i: IntentoResumen): boolean =>
  i.estado === 'enviado' || i.estado === 'expirado';

const momentoDe = (i: IntentoResumen): Date => i.enviado_en ?? i.iniciado_en;

/**
 * RN-EVA-05: desde cuándo puede volver a rendir tras un intento desaprobado: el último intento que
 * consumió más la espera (24 h por defecto). Si después hubo un intento anulado, no espera: null.
 * Tampoco espera el intento extra (decisión #22): ya consumió los `intentosMax` y el admin le
 * habilitó uno más (HU-T06, #66).
 */
export function puedeRendirDesde(
  intentos: readonly IntentoResumen[],
  esperaHoras: number,
  intentosMax = 3,
): Date | null {
  if (esperaHoras <= 0) return null;
  const consumidos = intentos.filter(consumeIntento);
  if (consumidos.length === 0 || consumidos.length >= intentosMax) return null;
  const ultimo = Math.max(...consumidos.map((i) => momentoDe(i).getTime()));
  const anuladoDespues = intentos.some(
    (i) => i.estado === 'anulado' && momentoDe(i).getTime() > ultimo,
  );
  if (anuladoDespues) return null;
  return new Date(ultimo + esperaHoras * 3_600_000);
}

/**
 * RN-CER-07 (decisión #29): estado visible de una matrícula en Mis cursos y Calificaciones.
 * - «Desaprobado» también para `completado` con al menos un intento calificado y la mejor nota por
 *   debajo de la mínima; la matrícula no cambia de estado. Agrega desde cuándo puede volver a rendir.
 * - «En curso» para `en_curso` y para `completado` sin intentos calificados.
 * - «Por vencer» depende del certificado (etapa 2): en la etapa 1 `aprobado` se ve «Aprobado»
 *   (pregunta #168, P-87, punto 4).
 * Devuelve null para `cerrado`: no se muestra (decisión #10).
 */
export function estadoVisible(
  matricula: { estado: EstadoMatricula; nota_minima: number },
  intentos: readonly IntentoResumen[] = [],
  esperaHoras = 24,
): EstadoVisibleCalculado | null {
  switch (matricula.estado) {
    case 'cerrado':
      return null;
    case 'no_iniciado':
      return { estado: 'no_iniciado', puede_rendir_desde: null };
    case 'en_curso':
      return { estado: 'en_curso', puede_rendir_desde: null };
    case 'aprobado':
      return { estado: 'aprobado', puede_rendir_desde: null };
    case 'vencido':
      return { estado: 'vencido', puede_rendir_desde: null };
    case 'desaprobado':
      // Agotó los intentos: solo un admin habilita un intento extra (RN-EVA-05).
      return { estado: 'desaprobado', puede_rendir_desde: null };
    case 'completado': {
      const calificados = intentos.filter((i) => consumeIntento(i) && i.nota !== null);
      if (calificados.length === 0) return { estado: 'en_curso', puede_rendir_desde: null };
      const mejor = Math.max(...calificados.map((i) => i.nota as number));
      if (mejor >= matricula.nota_minima) return { estado: 'en_curso', puede_rendir_desde: null };
      return { estado: 'desaprobado', puede_rendir_desde: puedeRendirDesde(intentos, esperaHoras) };
    }
  }
}

/**
 * Búsqueda del catálogo (supuesto 2 de #163): sin mayúsculas ni tildes, con los espacios
 * repetidos reducidos a uno, como la comparación de RN-BAN-05.
 */
export function normalizarBusqueda(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** ¿Alguno de los campos contiene el texto buscado? Una búsqueda vacía coincide con todo. */
export function coincideBusqueda(busqueda: string, ...campos: readonly string[]): boolean {
  const q = normalizarBusqueda(busqueda);
  if (q === '') return true;
  return campos.some((c) => normalizarBusqueda(c).includes(q));
}

/**
 * Mensajes de los 409 de la autoinscripción. La especificación no los fija: propuestos en la
 * pregunta #168 (P-87).
 */
export const MENSAJES_MATRICULA = {
  yaMatriculado: 'Ya estás matriculado en este curso.',
  yaAprobado: 'Ya aprobaste este curso y sigue vigente.',
  obligatorio: 'Este curso es obligatorio: lo asigna tu empresa.',
  archivado: 'Este curso está archivado y no admite matrículas nuevas.',
  /** T-172 (#625): curso anunciado («Próximamente»). */
  anunciado: 'Este curso estará disponible próximamente. Todavía no admite inscripciones.',
} as const;

/** RN-RUT-04 (etapa 3): texto del candado. */
export const mensajePrerrequisito = (tituloPrevio: string): string =>
  `Primero aprueba ${tituloPrevio}.`;

export interface CursoParaMatricula {
  estado: EstadoCurso;
  obligatorio: boolean;
}

/**
 * Matrícula ya existente del trabajador en el curso. `certificado_revocado`: la matrícula aprobado
 * cuyo certificado revocó el superadmin no cuenta como «sigue vigente» para RN-RUT-03 (RN-CER-06,
 * P-97 #195: el admin puede matricularlo otra vez).
 */
export interface MatriculaExistente {
  estado: EstadoMatricula;
  certificado_revocado?: boolean;
}

/**
 * Reglas que comparten la autoinscripción y la matrícula por la empresa: RN-PRO-01 (una abierta por
 * curso; aprobado, vencido y cerrado conviven), RN-RUT-03 (no si ya lo aprobó y sigue vigente, salvo
 * recertificación) y RN-CUR-04 (un curso archivado no admite matrículas nuevas).
 */
export function validarNuevaMatricula(
  curso: CursoParaMatricula,
  existentes: readonly MatriculaExistente[],
  origen: OrigenMatricula,
): Resultado<true> {
  if (existentes.some((m) => esMatriculaAbierta(m.estado))) {
    return fallo({
      regla: 'RN-PRO-01',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA.yaMatriculado,
    });
  }
  if (
    origen !== 'recertificacion' &&
    existentes.some((m) => m.estado === 'aprobado' && m.certificado_revocado !== true)
  ) {
    return fallo({
      regla: 'RN-RUT-03',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA.yaAprobado,
    });
  }
  if (curso.estado !== 'publicado') {
    return fallo({
      regla: 'RN-CUR-04',
      codigo: 'CONFLICTO',
      mensaje:
        curso.estado === 'anunciado' ? MENSAJES_MATRICULA.anunciado : MENSAJES_MATRICULA.archivado,
    });
  }
  return exito(true);
}

/**
 * RN-PRO-10 (decisión #20): autoinscripción en un curso publicado y visible para su empresa que no le
 * sea obligatorio. Con la propuesta de #154, la autoinscripción solo se ofrece si
 * `curso.obligatorio = false`. Los prerrequisitos de RN-RUT-04 llegan con las rutas (etapa 3, #3).
 */
export function validarAutoinscripcion(
  curso: CursoParaMatricula,
  existentes: readonly MatriculaExistente[],
): Resultado<true> {
  const comun = validarNuevaMatricula(curso, existentes, 'autoinscripcion');
  if (!comun.ok) return comun;
  if (curso.obligatorio) {
    return fallo({
      regla: 'RN-PRO-10',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA.obligatorio,
    });
  }
  return exito(true);
}

/** POST /matriculas (propuesta de P-82, #160): hasta 1,000 trabajadores por envío (decisión #104). */
export const MAXIMO_LOTE_MATRICULA = 1000;

/**
 * Mensajes de la matrícula por la empresa (T-26, #233). Los de RN-PRO-01 y RN-RUT-03 de la
 * especificación se escribieron para la autoinscripción (decisión #168, en segunda persona); aquí
 * los lee el admin y hablan del trabajador. Propuestos en la pregunta P-129.
 */
export const MENSAJES_MATRICULA_EMPRESA = {
  yaMatriculado: 'Ya está matriculado en este curso.',
  yaAprobado: 'Ya aprobó este curso y sigue vigente.',
  inactivo: 'Está dado de baja.',
  sinRolTrabajador: 'No tiene el rol de trabajador.',
  archivado: MENSAJES_MATRICULA.archivado,
  anunciado: MENSAJES_MATRICULA.anunciado,
  noPublicado: 'Publica el curso antes de matricular.',
  maximoLote: 'Puedes matricular hasta 1,000 trabajadores por envío.',
  sinTrabajadores: 'Elige al menos un trabajador.',
} as const;

export interface TrabajadorParaMatricula {
  estado: 'pre_matriculado' | 'invitado' | 'activo' | 'bloqueado' | 'inactivo';
  /** Tiene el rol trabajador: quien se capacita lo lleva (05, matriz de permisos). */
  es_trabajador: boolean;
}

/**
 * RN-CUR-04 y propuesta de P-82 (#160): solo un curso publicado admite matrículas de la empresa.
 * Se evalúa una vez por envío, antes de mirar a cada trabajador.
 */
export function validarCursoParaMatricular(curso: { estado: EstadoCurso }): Resultado<true> {
  if (curso.estado === 'archivado') {
    return fallo({
      regla: 'RN-CUR-04',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA_EMPRESA.archivado,
    });
  }
  if (curso.estado !== 'publicado') {
    return fallo({
      regla: 'RN-CUR-04',
      codigo: 'CONFLICTO',
      mensaje:
        curso.estado === 'anunciado'
          ? MENSAJES_MATRICULA_EMPRESA.anunciado
          : MENSAJES_MATRICULA_EMPRESA.noPublicado,
    });
  }
  return exito(true);
}

/**
 * Matrícula de un trabajador por la empresa (origen admin): RN-USR-06 (una baja no se matricula),
 * el rol trabajador, RN-PRO-01 (una abierta por curso) y RN-RUT-03 (no si lo aprobó y sigue
 * vigente). En un lote, el fallo es el motivo de la omisión; con una sola persona, el 409.
 */
export function validarMatriculaPorEmpresa(
  curso: CursoParaMatricula,
  trabajador: TrabajadorParaMatricula,
  existentes: readonly MatriculaExistente[],
): Resultado<true> {
  if (trabajador.estado === 'inactivo') {
    return fallo({
      regla: 'RN-USR-06',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA_EMPRESA.inactivo,
    });
  }
  if (!trabajador.es_trabajador) {
    return fallo({
      regla: 'ROL_TRABAJADOR',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_MATRICULA_EMPRESA.sinRolTrabajador,
    });
  }
  const delCurso = validarCursoParaMatricular(curso);
  if (!delCurso.ok) return delCurso;
  const comun = validarNuevaMatricula(curso, existentes, 'admin');
  if (comun.ok) return comun;
  const mensaje =
    comun.error.regla === 'RN-PRO-01'
      ? MENSAJES_MATRICULA_EMPRESA.yaMatriculado
      : comun.error.regla === 'RN-RUT-03'
        ? MENSAJES_MATRICULA_EMPRESA.yaAprobado
        : comun.error.mensaje;
  return fallo({ ...comun.error, mensaje });
}
