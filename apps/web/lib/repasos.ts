/**
 * Repaso después de aprobar (T-160 #601; RN-RPS-01 a RN-RPS-07): cliente del trabajador. Los
 * pendientes vienen con GET /me/inicio.
 */
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export interface RepasoPendiente {
  id: string;
  curso: { id: string; titulo: string };
  dia: number;
  preguntas: number;
  respondidas: number;
  vence_en: string;
}

export interface CorreccionRepaso {
  correcta: boolean;
  marcadas: string[];
  correctas: string[];
  explicacion: string | null;
}

export interface PreguntaRepaso {
  pregunta_id: string;
  tipo: 'unica' | 'multiple' | 'verdadero_falso';
  enunciado: string;
  alternativas: { id: string; texto: string }[];
  /** Nulo hasta responderla. */
  correccion: CorreccionRepaso | null;
}

export interface Repaso {
  id: string;
  curso: { id: string; titulo: string };
  dia: number;
  estado: 'pendiente' | 'respondido' | 'no_respondido';
  vence_en: string;
  lecturas: { id: string; titulo: string }[];
  preguntas: PreguntaRepaso[];
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

const de = (id: string) => `/me/repasos/${encodeURIComponent(id)}`;

export async function abrirRepaso(id: string): Promise<Respuesta<Repaso>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(de(id), { metodo: 'GET', token: sesion.token });
}

export async function responderRepaso(
  id: string,
  cuerpo: { pregunta_id: string; alternativas: string[] },
): Promise<Respuesta<Repaso>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi(`${de(id)}/respuestas`, { metodo: 'POST', cuerpo, token: sesion.token });
}

/** «15 de marzo»: el último día para responder, en la hora de Lima. */
export const hastaElDia = (iso: string): string =>
  new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: 'numeric',
    month: 'long',
  }).format(new Date(iso));
