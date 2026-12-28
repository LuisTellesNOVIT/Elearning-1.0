/**
 * Cliente de la evaluación final del trabajador (HU-T06, #66; 07 §8): estado de la evaluación de la
 * matrícula, iniciar, retomar, autoguardar y enviar el intento. La calificación y el tiempo los
 * decide la API; la pantalla solo los muestra.
 */
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface EstadoMatriculaEvaluacion {
  id: string;
  estado: string;
  avance_pct: number;
  nota_minima: number;
  nota_final: number | null;
  intentos_usados: number;
  intentos_restantes: number;
  puede_rendir_desde: string | null;
}

export interface EvaluacionDeMatricula {
  matricula: EstadoMatriculaEvaluacion;
  curso: { id: string; titulo: string };
  evaluacion: {
    cantidad_sorteo: number;
    tiempo_limite_min: number | null;
    intentos_max: number;
    espera_horas: number;
    mostrar_respuestas: boolean;
  } | null;
  habilitada: boolean;
  motivo: { regla: string; mensaje: string } | null;
  intento_en_curso: { id: string; nro: number; iniciado_en: string; vence_en: string } | null;
  mejor_nota: number | null;
  aprobado: boolean;
}

export interface PreguntaIntento {
  pregunta_id: string;
  numero: number;
  tipo: 'unica' | 'multiple' | 'verdadero_falso';
  enunciado: string;
  alternativas: { id: string; texto: string; es_correcta?: boolean }[];
  marcadas: string[];
  correcta?: boolean;
  retroalimentacion?: string | null;
}

export interface Intento {
  id: string;
  nro: number;
  estado: 'en_curso' | 'enviado' | 'expirado' | 'anulado';
  iniciado_en: string;
  vence_en: string;
  tiempo_limite_min: number | null;
  enviado_en: string | null;
  curso: { id: string; titulo: string };
  total: number;
  respondidas: number;
  preguntas: PreguntaIntento[];
  resultado: {
    nota: number;
    aprobado: boolean;
    correctas: number;
    total: number;
    nota_minima: number;
    mostrar_respuestas: boolean;
  } | null;
  matricula: EstadoMatriculaEvaluacion;
}

const SIN_SESION: Respuesta<never> = {
  ok: false,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Tu sesión terminó. Vuelve a ingresar.' },
};

async function conToken<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown } = {},
): Promise<Respuesta<T>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi<T>(ruta, { metodo: 'GET', ...opciones, token: sesion.token });
}

const id = encodeURIComponent;

/** Ruta de GET /matriculas/{id}/evaluacion (también la usa la precarga de la página, #400). */
export const rutaEvaluacionDeMatricula = (matriculaId: string) =>
  `/matriculas/${id(matriculaId)}/evaluacion`;

export const evaluacionDeMatricula = (matriculaId: string) =>
  conToken<EvaluacionDeMatricula>(rutaEvaluacionDeMatricula(matriculaId));

export const iniciarIntento = (matriculaId: string) =>
  conToken<Intento>(`/matriculas/${id(matriculaId)}/intentos`, { metodo: 'POST' });

export const verIntento = (intentoId: string) => conToken<Intento>(`/intentos/${id(intentoId)}`);

export const guardarRespuesta = (intentoId: string, preguntaId: string, alternativas: string[]) =>
  conToken<{ intento_id: string; respondidas: number; total: number; vence_en: string }>(
    `/intentos/${id(intentoId)}/respuestas`,
    { metodo: 'PUT', cuerpo: { respuestas: [{ pregunta_id: preguntaId, alternativas }] } },
  );

export const enviarIntento = (intentoId: string) =>
  conToken<Intento>(`/intentos/${id(intentoId)}/enviar`, { metodo: 'POST' });

/** Nota con un decimal, como la guarda la API (RN-EVA-03): «14.0». */
export const formatoNota = (nota: number): string => nota.toFixed(1);

/** Fecha y hora de Lima: «15/12/2026 a las 10:30». */
export function fechaHoraLima(iso: string): string {
  const d = new Date(iso);
  const fecha = new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Lima',
  }).format(d);
  const hora = new Intl.DateTimeFormat('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/Lima',
  }).format(d);
  return `${fecha} a las ${hora}`;
}

/** «12:47» a partir de los milisegundos que quedan. */
export function reloj(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(total / 60);
  const seg = total % 60;
  return `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
}

/**
 * Lo que dice cada pregunta ya calificada. En salud, el verdadero o falso acertado nombra la respuesta:
 * «Quien habla de suicidarse solo quiere llamar la atención · Correcto.» se leería al revés (T-173 #626).
 */
export function textoDeRespuesta(
  p: Pick<PreguntaIntento, 'correcta' | 'tipo' | 'alternativas'>,
  deSalud: boolean,
): string {
  const correctas = p.alternativas.filter((a) => a.es_correcta).map((a) => a.texto);
  if (!p.correcta) return `Respuesta correcta: ${correctas.join(', ')}`;
  return deSalud && p.tipo === 'verdadero_falso'
    ? `Correcto: es ${correctas.join('').toLowerCase()}.`
    : 'Correcto.';
}
