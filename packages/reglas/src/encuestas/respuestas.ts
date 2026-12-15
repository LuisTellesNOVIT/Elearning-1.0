/**
 * Respuesta de la encuesta del trabajador (HU-T07 #84): por enlace personal (RN-ENC-06) o dentro de
 * la plataforma (P-114 #213), con los rangos de RN-ENC-08. Los mensajes son la propuesta de P-148
 * (#294).
 */
import { ENVIO_PENDIENTE, type EstadoEnvioEncuesta } from './envios.js';
import { MAXIMO_ESCALA, type TipoRespuesta } from './resultados.js';

/** RN-ENC-08: estrellas 1–5, caritas 1–3, NPS 0–10. */
export const RANGO_RESPUESTA: Readonly<Record<TipoRespuesta, { min: number; max: number }>> = {
  estrellas: { min: 1, max: MAXIMO_ESCALA.estrellas },
  caritas: { min: 1, max: MAXIMO_ESCALA.caritas },
  nps: { min: 0, max: MAXIMO_ESCALA.nps },
};

/** RN-ENC-08: el comentario es opcional, hasta 1,000 caracteres. */
export const COMENTARIO_ENCUESTA_MAX = 1000;

export const MENSAJES_RESPUESTA = {
  /** RN-ENC-06 (410), textos de la pantalla. */
  respondida: 'Esta encuesta ya fue respondida.',
  vencida: 'Este enlace venció.',
  /** P-148 (#294): token inexistente, con formato inválido o de otra persona (404). */
  noEncontrada: 'No encontramos esta encuesta. Revisa que el enlace esté completo.',
  /** RN-ENC-08 (422), propuesta de P-148. */
  faltan: 'Responde todas las preguntas.',
  ajena: 'La pregunta no es de esta encuesta.',
  rango: {
    estrellas: 'Elige de 1 a 5 estrellas.',
    caritas: 'Elige una de las 3 caritas.',
    nps: 'Elige un número del 0 al 10.',
  } satisfies Record<TipoRespuesta, string>,
  comentario: 'El comentario puede tener hasta 1,000 caracteres.',
} as const;

export interface PreguntaPorResponder {
  id: string;
  tipo_respuesta: TipoRespuesta;
}

export interface ErrorRespuesta {
  campo: string;
  regla: 'RN-ENC-08';
  mensaje: string;
}

export interface RespuestaValida {
  items: { pregunta_id: string; valor: number }[];
  comentario: string | null;
}

/**
 * RN-ENC-08: todas las preguntas de la encuesta, una vez cada una y en su rango; el comentario,
 * opcional, hasta 1,000 caracteres (contados como PostgreSQL cuenta VARCHAR). Devuelve los errores
 * por campo o la respuesta lista para guardar.
 */
export function validarRespuesta(
  preguntas: readonly PreguntaPorResponder[],
  cuerpo: { respuestas?: unknown; comentario?: unknown },
): { ok: true; valor: RespuestaValida } | { ok: false; errores: ErrorRespuesta[] } {
  const errores: ErrorRespuesta[] = [];
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  const lista = Array.isArray(cuerpo.respuestas) ? (cuerpo.respuestas as unknown[]) : [];
  const vistas = new Map<string, number>();
  lista.forEach((r, i) => {
    const item = (typeof r === 'object' && r !== null ? r : {}) as Record<string, unknown>;
    const id = typeof item.pregunta_id === 'string' ? item.pregunta_id : '';
    const pregunta = porId.get(id);
    if (pregunta === undefined || vistas.has(id)) {
      errores.push({
        campo: `respuestas.${i}.pregunta_id`,
        regla: 'RN-ENC-08',
        mensaje: MENSAJES_RESPUESTA.ajena,
      });
      return;
    }
    const rango = RANGO_RESPUESTA[pregunta.tipo_respuesta];
    const valor = item.valor;
    if (
      typeof valor !== 'number' ||
      !Number.isInteger(valor) ||
      valor < rango.min ||
      valor > rango.max
    ) {
      errores.push({
        campo: `respuestas.${i}.valor`,
        regla: 'RN-ENC-08',
        mensaje: MENSAJES_RESPUESTA.rango[pregunta.tipo_respuesta],
      });
    }
    vistas.set(id, typeof valor === 'number' ? valor : Number.NaN);
  });
  if (preguntas.some((p) => !vistas.has(p.id))) {
    errores.push({ campo: 'respuestas', regla: 'RN-ENC-08', mensaje: MENSAJES_RESPUESTA.faltan });
  }
  let comentario: string | null = null;
  if (cuerpo.comentario !== undefined && cuerpo.comentario !== null) {
    if (typeof cuerpo.comentario !== 'string') {
      errores.push({
        campo: 'comentario',
        regla: 'RN-ENC-08',
        mensaje: MENSAJES_RESPUESTA.comentario,
      });
    } else {
      const limpio = cuerpo.comentario.trim();
      if (Array.from(limpio).length > COMENTARIO_ENCUESTA_MAX) {
        errores.push({
          campo: 'comentario',
          regla: 'RN-ENC-08',
          mensaje: MENSAJES_RESPUESTA.comentario,
        });
      }
      comentario = limpio === '' ? null : limpio;
    }
  }
  if (errores.length > 0) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      items: preguntas.map((p) => ({ pregunta_id: p.id, valor: vistas.get(p.id) as number })),
      comentario,
    },
  };
}

/**
 * RN-ENC-06 y P-114 (#213): ¿se puede responder el envío en `ahora`? `respondida` y `vencida`
 * responden 410 ENLACE_VENCIDO con su mensaje. Un envío pendiente cuyo plazo ya pasó está vencido
 * aunque el JOB todavía no lo haya marcado.
 */
export function estadoParaResponder(
  envio: { estado: EstadoEnvioEncuesta; expira_en: Date },
  ahora: Date,
): 'pendiente' | 'respondida' | 'vencida' | 'por_vencer' {
  if (envio.estado === 'respondido') return 'respondida';
  if (!ENVIO_PENDIENTE.includes(envio.estado)) return 'vencida';
  // Pendiente con el plazo cumplido: quien llama lo marca vencido (08) y responde 410.
  if (envio.expira_en.getTime() <= ahora.getTime()) return 'por_vencer';
  return 'pendiente';
}
