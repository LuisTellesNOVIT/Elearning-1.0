import type { TipoLeccion } from '../cursos-gestion/leccion.js';
import type { EstadoMatricula } from '../matricula/matricula.js';
import type { EstadoProgreso } from '../resena/resena.js';
import { exito, fallo, type Resultado } from '../resultado.js';

/**
 * Reproductor de lecciones (HU-T05, #65): completado por tipo (RN-PRO-02), avance que nunca
 * retrocede (RN-PRO-06), no adelantar el video la primera vez (RN-PRO-04), notas personales
 * (RN-PRO-08) y transiciones de la matrícula de `08-maquinas-de-estado.md`.
 */

/** RN-PRO-02: un video se completa al ver el 90 %. */
export const UMBRAL_VIDEO_PCT = 90;

/** RN-PRO-04: velocidades de 0.75× a 2×. */
export const VELOCIDADES = [0.75, 1, 1.25, 1.5, 2] as const;
export const VELOCIDAD_MINIMA = 0.75;
export const VELOCIDAD_MAXIMA = 2;

/** RN-PRO-06: el reproductor guarda el avance cada 10 segundos y al salir. */
export const INTERVALO_GUARDADO_MS = 10_000;

/** RN-PRO-04: deja la velocidad dentro de 0.75× a 2×. */
export function velocidadPermitida(velocidad: number): number {
  if (!Number.isFinite(velocidad)) return 1;
  return Math.min(VELOCIDAD_MAXIMA, Math.max(VELOCIDAD_MINIMA, velocidad));
}

/**
 * RN-PRO-04: hasta dónde puede ir el trabajador en el video. La primera vez, hasta el punto máximo
 * visto (sí puede retroceder); con la lección completada, a cualquier punto.
 */
export function posicionPermitida(
  destino: number,
  maximoVisto: number,
  completada: boolean,
): number {
  if (!Number.isFinite(destino) || destino < 0) return 0;
  if (completada) return destino;
  return Math.min(destino, Math.max(0, maximoVisto));
}

/**
 * Margen para la reproducción normal: entre dos eventos `timeupdate` el video avanza unos 250 ms
 * (hasta 0.5 s a 2×). Un salto mayor que esto es un adelanto con la barra (RN-PRO-04).
 */
export const MARGEN_AVANCE_SEG = 1.5;

/** % visto (dos decimales) a partir del segundo máximo visto y la duración. */
export function porcentajeVisto(maximoVisto: number, duracion: number): number {
  if (!Number.isFinite(duracion) || duracion <= 0) return 0;
  const pct = (Math.max(0, maximoVisto) / duracion) * 100;
  return Math.min(100, Math.round(pct * 100) / 100);
}

/** Progreso guardado de una lección (03 §4.4 progreso_leccion). */
export interface ProgresoGuardado {
  estado: EstadoProgreso;
  posicion_seg: number;
  pct_visto: number;
  completada_en: Date | null;
}

/** Lo que envía el reproductor con PUT /matriculas/{id}/lecciones/{leccionId}/progreso. */
export interface AvanceRecibido {
  /** Video: último segundo alcanzado (se guarda el mayor). */
  posicion_seg?: number;
  /** Video: % visto (se guarda el mayor). */
  pct_visto?: number;
  /** PDF, presentación y texto: llegó a la última página, diapositiva o al final del texto. */
  al_final?: boolean;
  /** Enlace: lo abrió. */
  enlace_abierto?: boolean;
  /** Enlace: pulsó «Marcar como completada». */
  marcar_completada?: boolean;
}

/** Propuestos en la pregunta de HU-T05 (P-92): la especificación no fija estos textos. */
export const MENSAJES_PROGRESO = {
  enlaceSinAbrir: 'Abre el enlace antes de marcar la lección como completada.',
  soloEnlace: '«Marcar como completada» es solo para lecciones de enlace.',
  notaVacia: 'Escribe tu nota.',
  notaLarga: 'La nota admite hasta 1,000 caracteres.',
  segundoInvalido: 'El minuto de la nota no es válido.',
} as const;

/** RN-PRO-02 (SCORM): estados de `cmi.completion_status` (2004) o `cmi.core.lesson_status` (1.2) que completan la lección. */
const SCORM_COMPLETO = new Set(['completed', 'passed']);

/**
 * RN-PRO-02: ¿el estado del paquete completa la lección? En SCORM 2004 cuenta
 * `cmi.completion_status = completed`; en 1.2, `cmi.core.lesson_status` completed o passed. Un
 * `failed` (1.2) no completa: el puntaje no cuenta (RN-CUR-10) y se puede repetir el paquete
 * (propuesta conservadora de P-92).
 */
export function scormCompleta(estado: string | null | undefined): boolean {
  return estado !== null && estado !== undefined && SCORM_COMPLETO.has(estado.trim().toLowerCase());
}

/**
 * RN-PRO-02 y RN-PRO-06: une lo guardado con lo recibido. Gana el valor mayor (un guardado tardío o
 * repetido no baja nada) y una lección completada no vuelve atrás. En el enlace, `completada_en`
 * registra cuándo lo abrió (03 §4.4) y la lección se completa al pulsar «Marcar como completada»
 * después de abrirlo (decisión #18).
 */
export function fusionarProgreso(
  tipo: TipoLeccion,
  previo: ProgresoGuardado | null,
  recibido: AvanceRecibido,
  ahora: Date,
  scormCompletado = false,
): Resultado<ProgresoGuardado> {
  const base: ProgresoGuardado = previo ?? {
    estado: 'pendiente',
    posicion_seg: 0,
    pct_visto: 0,
    completada_en: null,
  };
  if (recibido.marcar_completada === true && tipo !== 'enlace') {
    return fallo({
      regla: 'RN-PRO-02',
      codigo: 'CONFLICTO',
      mensaje: MENSAJES_PROGRESO.soloEnlace,
    });
  }
  const yaCompletada = base.estado === 'completada';
  let posicion = base.posicion_seg;
  let pct = base.pct_visto;
  let completadaEn = base.completada_en;
  let completa = yaCompletada;

  switch (tipo) {
    case 'video': {
      posicion = Math.max(posicion, Math.floor(recibido.posicion_seg ?? 0));
      pct = Math.max(pct, acotarPct(recibido.pct_visto ?? 0));
      if (pct >= UMBRAL_VIDEO_PCT) completa = true;
      break;
    }
    case 'pdf':
    case 'presentacion':
    case 'texto': {
      if (recibido.al_final === true) {
        pct = 100;
        completa = true;
      }
      break;
    }
    case 'enlace': {
      if (recibido.enlace_abierto === true && completadaEn === null) {
        // 03 §4.4: en el enlace, completada_en registra cuándo lo abrió.
        completadaEn = ahora;
        pct = 100;
      }
      if (recibido.marcar_completada === true && !yaCompletada) {
        if (completadaEn === null) {
          return fallo({
            regla: 'RN-PRO-02',
            codigo: 'CONFLICTO',
            mensaje: MENSAJES_PROGRESO.enlaceSinAbrir,
          });
        }
        completa = true;
      }
      break;
    }
    case 'scorm': {
      if (scormCompletado) {
        pct = 100;
        completa = true;
      }
      break;
    }
  }

  if (completa && !yaCompletada && tipo !== 'enlace') completadaEn = ahora;
  return exito({
    estado: completa ? 'completada' : 'en_curso',
    posicion_seg: posicion,
    pct_visto: pct,
    completada_en: completadaEn,
  });
}

function acotarPct(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.min(100, Math.max(0, Math.round(pct * 100) / 100));
}

/** ¿Cambió algo entre lo guardado y lo nuevo? (guardado idempotente, RN-PRO-06). */
export function progresoCambio(previo: ProgresoGuardado | null, nuevo: ProgresoGuardado): boolean {
  if (previo === null) return true;
  return (
    previo.estado !== nuevo.estado ||
    previo.posicion_seg !== nuevo.posicion_seg ||
    previo.pct_visto !== nuevo.pct_visto ||
    (previo.completada_en?.getTime() ?? null) !== (nuevo.completada_en?.getTime() ?? null)
  );
}

// ── Matrícula (08-maquinas-de-estado.md) ─────────────────────────────────────

/** Transiciones de `matricula.estado` (08). */
export const TRANSICIONES_MATRICULA: Readonly<Record<EstadoMatricula, readonly EstadoMatricula[]>> =
  {
    no_iniciado: ['en_curso', 'cerrado'],
    en_curso: ['completado', 'cerrado'],
    completado: ['aprobado', 'desaprobado', 'cerrado'],
    aprobado: ['vencido'],
    desaprobado: ['completado', 'cerrado'],
    vencido: [],
    cerrado: [],
  };

export const MENSAJE_TRANSICION_MATRICULA = 'La matrícula no puede pasar a ese estado.';

/** 08 · Una transición no listada responde 409 TRANSICION_INVALIDA. */
export function transicionMatricula(
  de: EstadoMatricula,
  a: EstadoMatricula,
): Resultado<EstadoMatricula> {
  if (TRANSICIONES_MATRICULA[de].includes(a)) return exito(a);
  return fallo({
    regla: '08',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJE_TRANSICION_MATRICULA,
  });
}

/**
 * Estado de la matrícula después de guardar avance: `no_iniciado → en_curso` al abrir la primera
 * lección y `en_curso → completado` con avance 100 % (08). Los demás estados no cambian por avance.
 */
export function estadoTrasAvance(
  actual: EstadoMatricula,
  avancePct: number,
): readonly EstadoMatricula[] {
  const pasos: EstadoMatricula[] = [];
  let estado = actual;
  if (estado === 'no_iniciado') {
    pasos.push('en_curso');
    estado = 'en_curso';
  }
  if (estado === 'en_curso' && avancePct >= 100) pasos.push('completado');
  return pasos;
}

// ── Notas personales (RN-PRO-08) ─────────────────────────────────────────────

export const NOTA_MAXIMO = 1000;

export interface DatosNota {
  texto: string;
  segundo: number | null;
}

/** RN-PRO-08 (422): la nota tiene texto de hasta 1,000 caracteres; el segundo es opcional. */
export function validarNota(
  texto: string | null | undefined,
  segundo: number | null | undefined,
): Resultado<DatosNota> {
  const limpio = (texto ?? '').trim();
  if (limpio === '') {
    return fallo({
      regla: 'RN-PRO-08',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_PROGRESO.notaVacia,
    });
  }
  // Caracteres, no unidades UTF-16: «ñ», tildes y emojis valen uno, como VARCHAR(1000).
  if (Array.from(limpio).length > NOTA_MAXIMO) {
    return fallo({
      regla: 'RN-PRO-08',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_PROGRESO.notaLarga,
    });
  }
  if (
    segundo !== null &&
    segundo !== undefined &&
    (!Number.isInteger(segundo) || segundo < 0 || segundo > 2_147_483_647)
  ) {
    return fallo({
      regla: 'RN-PRO-08',
      codigo: 'VALIDACION',
      mensaje: MENSAJES_PROGRESO.segundoInvalido,
    });
  }
  return exito({ texto: limpio, segundo: segundo ?? null });
}

/** «mm:ss» (o «h:mm:ss») de un segundo del video. */
export function reloj(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// ── Avance pendiente sin conexión (RN-PRO-06, propuesta de P-84 #162) ────────

/**
 * Une dos avances pendientes de enviar de la misma lección: gana el mayor y nunca se pierde una
 * marca (abrió el enlace, llegó al final).
 */
export function unirAvances(a: AvanceRecibido, b: AvanceRecibido): AvanceRecibido {
  const mayor = (x?: number, y?: number) =>
    x === undefined ? y : y === undefined ? x : Math.max(x, y);
  const alguna = (x?: boolean, y?: boolean) => (x === true || y === true ? true : undefined);
  const r: AvanceRecibido = {};
  const posicion = mayor(a.posicion_seg, b.posicion_seg);
  const pct = mayor(a.pct_visto, b.pct_visto);
  if (posicion !== undefined) r.posicion_seg = posicion;
  if (pct !== undefined) r.pct_visto = pct;
  const alFinal = alguna(a.al_final, b.al_final);
  const abierto = alguna(a.enlace_abierto, b.enlace_abierto);
  const marcar = alguna(a.marcar_completada, b.marcar_completada);
  if (alFinal) r.al_final = true;
  if (abierto) r.enlace_abierto = true;
  if (marcar) r.marcar_completada = true;
  return r;
}
