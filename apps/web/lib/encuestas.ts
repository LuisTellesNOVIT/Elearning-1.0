/**
 * Cliente de la encuesta del trabajador (HU-T07, #84; 07 §10): por el enlace personal sin sesión
 * (GET · POST /e/{token}, RN-ENC-06) y dentro de la plataforma (GET /me/encuestas/pendientes,
 * GET · POST /me/encuestas/{envio_id}, P-114 #213). Las reglas (RN-ENC-08) las aplica la API.
 */
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export type TipoRespuesta = 'estrellas' | 'caritas' | 'nps';

export interface PreguntaEncuesta {
  id: string;
  texto: string;
  tipo_respuesta: TipoRespuesta;
  categoria: string;
}

export interface EncuestaParaResponder {
  envio_id: string;
  nombre: string;
  curso: { id: string; titulo: string };
  empresa: { razon_social: string; nombre_portal: string | null; logo_url: string | null };
  /** Marca de la empresa (T-172 #625). */
  aseguradora?: { clave: string } | null;
  expira_en: string;
  preguntas: PreguntaEncuesta[];
}

export interface EncuestaRespondida {
  envio_id: string;
  estado: 'respondido';
  canal_respuesta: 'enlace' | 'plataforma';
  respondido_en: string;
  curso: { id: string; titulo: string };
}

export interface EncuestaPendiente {
  envio_id: string;
  curso: { id: string; titulo: string };
  expira_en: string;
  preguntas: number;
}

export interface CuerpoRespuesta {
  respuestas: { pregunta_id: string; valor: number }[];
  comentario: string | null;
}

/** RN-ENC-08: el comentario es opcional, hasta 1,000 caracteres. */
export const COMENTARIO_MAX = 1000;

/** Las 3 caritas de RN-ENC-08 (1 a 3), como en el prototipo. */
export const CARITAS: readonly { valor: number; emoji: string; nombre: string }[] = [
  { valor: 1, emoji: '😞', nombre: 'Mal' },
  { valor: 2, emoji: '😐', nombre: 'Regular' },
  { valor: 3, emoji: '😀', nombre: 'Bien' },
];

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

// ── Por enlace: sin token de sesión (RN-ENC-06) ──────────────────────────────

export function abrirPorEnlace(token: string): Promise<Respuesta<EncuestaParaResponder>> {
  return llamarApi(`/e/${encodeURIComponent(token)}`, { metodo: 'GET' });
}

export function responderPorEnlace(
  token: string,
  cuerpo: CuerpoRespuesta,
): Promise<Respuesta<EncuestaRespondida>> {
  return llamarApi(`/e/${encodeURIComponent(token)}`, { metodo: 'POST', cuerpo });
}

// ── Dentro de la plataforma (P-114) ──────────────────────────────────────────

/** La pide también la precarga de Inicio (T-159 #598). */
export const RUTA_ENCUESTAS_PENDIENTES = '/me/encuestas/pendientes';

export async function encuestasPendientes(): Promise<Respuesta<{ datos: EncuestaPendiente[] }>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(RUTA_ENCUESTAS_PENDIENTES, { metodo: 'GET', token: sesion.token });
}

export async function abrirPropia(envioId: string): Promise<Respuesta<EncuestaParaResponder>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(`/me/encuestas/${encodeURIComponent(envioId)}`, {
    metodo: 'GET',
    token: sesion.token,
  });
}

export async function responderPropia(
  envioId: string,
  cuerpo: CuerpoRespuesta,
): Promise<Respuesta<EncuestaRespondida>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(`/me/encuestas/${encodeURIComponent(envioId)}`, {
    metodo: 'POST',
    cuerpo,
    token: sesion.token,
  });
}

/** «1 pregunta» / «5 preguntas». */
export const preguntasTexto = (n: number): string => (n === 1 ? '1 pregunta' : `${n} preguntas`);
