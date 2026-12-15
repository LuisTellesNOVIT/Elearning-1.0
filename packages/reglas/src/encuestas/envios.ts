/**
 * Envíos de la encuesta (HU-A11 #82; RN-ENC-04, RN-ENC-05, RN-ENC-07, RN-ENC-12 y P-114 #213) y sus
 * estados (08 · envio_encuesta.estado). HU-T07 (#84) usa las mismas transiciones al responder.
 */
import { exito, fallo, type Resultado } from '../resultado.js';
import { type DisparadorEncuesta, MENSAJES_ENCUESTA } from './configuracion.js';

export const ESTADOS_ENVIO_ENCUESTA = [
  'programado',
  'enviado',
  'abierto',
  'respondido',
  'vencido',
] as const;
export type EstadoEnvioEncuesta = (typeof ESTADOS_ENVIO_ENCUESTA)[number];

/** 08: programado → enviado → abierto → respondido; vencido a los días de vigencia (P-114 #213). */
export const TRANSICIONES_ENVIO_ENCUESTA: Readonly<
  Record<EstadoEnvioEncuesta, readonly EstadoEnvioEncuesta[]>
> = {
  programado: ['enviado', 'respondido', 'vencido'],
  enviado: ['abierto', 'respondido', 'vencido'],
  abierto: ['respondido', 'vencido'],
  respondido: [],
  vencido: [],
};

/** Otra transición responde 409 TRANSICION_INVALIDA (08). */
export function transicionEnvioEncuesta(
  de: EstadoEnvioEncuesta,
  a: EstadoEnvioEncuesta,
): Resultado<EstadoEnvioEncuesta> {
  if (TRANSICIONES_ENVIO_ENCUESTA[de].includes(a)) return exito(a);
  return fallo({
    regla: '08',
    codigo: 'TRANSICION_INVALIDA',
    mensaje: MENSAJES_ENCUESTA.transicion,
  });
}

/** Pendiente de respuesta: el trabajador todavía puede responder (P-114 #213). */
export const ENVIO_PENDIENTE: readonly EstadoEnvioEncuesta[] = ['programado', 'enviado', 'abierto'];

/**
 * RN-ENC-04 y RN-ENC-05: el disparador que crea el envío. Llegan los eventos de un mismo momento en
 * orden (al aprobar se emite el certificado en la misma transacción: primero «al aprobar el
 * examen» y luego «al emitir el certificado», CP-ENC-03); el primero que la encuesta tiene activo
 * crea el envío y los siguientes se ignoran. Sin encuesta activa no hay envío (CP-ENC-16).
 */
export function disparadorQueCrea(
  eventos: readonly DisparadorEncuesta[],
  encuesta: { activa: boolean; disparadores: readonly DisparadorEncuesta[] } | null,
  yaTieneEnvio: boolean,
): DisparadorEncuesta | null {
  if (encuesta === null || !encuesta.activa || yaTieneEnvio) return null;
  return eventos.find((e) => encuesta.disparadores.includes(e)) ?? null;
}

const DIA_MS = 86_400_000;

export interface EnvioEnCurso {
  estado: EstadoEnvioEncuesta;
  enviado_en: Date | null;
  recordado_en: Date | null;
  expira_en: Date;
}

/**
 * Lo que toca hacer con un envío en `ahora` (JOB):
 * - `vencer`: pasó su vigencia sin respuesta (08: programado, enviado o abierto → vencido).
 * - `enviar`: sigue programado; sale el correo o el WhatsApp (programado → enviado).
 * - `recordar`: RN-ENC-07, un solo recordatorio a los N días de enviado, si no respondió.
 * - `esperar`: hasta `hasta` (la salida a las 07:00 de RN-NOT-02, el recordatorio o el vencimiento).
 * - `nada`: respondido o vencido.
 * `apertura` da las próximas 07:00 de Lima de un instante nocturno (el mismo instante de día).
 */
export type PasoEnvio =
  { accion: 'vencer' | 'enviar' | 'recordar' | 'nada' } | { accion: 'esperar'; hasta: Date };

export function pasoDelEnvio(
  envio: EnvioEnCurso,
  recordatorioDias: number | null,
  ahora: Date,
  apertura: (instante: Date) => Date,
): PasoEnvio {
  if (!ENVIO_PENDIENTE.includes(envio.estado)) return { accion: 'nada' };
  if (envio.expira_en.getTime() <= ahora.getTime()) return { accion: 'vencer' };
  const abre = apertura(ahora);
  const deNoche = abre.getTime() > ahora.getTime();
  if (envio.estado === 'programado') {
    // Sin canal se queda programado (P-114 #213); quien lo procesa lo reintenta al día siguiente.
    return deNoche ? { accion: 'esperar', hasta: abre } : { accion: 'enviar' };
  }
  if (recordatorioDias === null || envio.recordado_en !== null || envio.enviado_en === null) {
    return { accion: 'esperar', hasta: envio.expira_en };
  }
  const toca = new Date(envio.enviado_en.getTime() + recordatorioDias * DIA_MS);
  if (toca.getTime() >= envio.expira_en.getTime()) {
    return { accion: 'esperar', hasta: envio.expira_en };
  }
  if (toca.getTime() > ahora.getTime()) return { accion: 'esperar', hasta: apertura(toca) };
  return deNoche ? { accion: 'esperar', hasta: abre } : { accion: 'recordar' };
}

/** «Juan Quispe» → «Juan Q.» (RN-ENC-11): los comentarios se muestran con nombre corto. */
export function nombreCorto(nombres: string, apellidoPaterno: string): string {
  const nombre = nombres.trim().split(/\s+/)[0] ?? '';
  const inicial = Array.from(apellidoPaterno.trim())[0];
  return inicial === undefined ? nombre : `${nombre} ${inicial.toUpperCase()}.`;
}
