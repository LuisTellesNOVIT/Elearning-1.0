/**
 * Cliente de Automatizaciones (HU-A08, #81): GET · POST · PATCH /automatizaciones y GET /envios
 * (07-api-rest.md §12; P-112 #211 y P-113 #212).
 */
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export type Evento =
  | 'matricula_creada'
  | 'curso_por_vencer'
  | 'certificado_por_vencer'
  | 'inactividad'
  | 'curso_desaprobado';

export interface Mensaje {
  plantilla_id: string;
  clave: string;
  asunto: string;
  cuerpo_correo: string;
  cuerpo_whatsapp: string | null;
  whatsapp_aprobado: boolean;
}

export interface CatalogoEvento {
  evento: Evento;
  etiqueta: string;
  dias_obligatorios: boolean;
  mensajes: Mensaje[];
}

export interface Automatizacion {
  id: string;
  empresa_id: string;
  nombre: string;
  evento: Evento;
  dias: number | null;
  descripcion: string;
  mensaje: Mensaje;
  activa: boolean;
  envios: number;
  ultimo_envio: string | null;
  creado_en: string;
}

export interface ListaAutomatizaciones {
  datos: Automatizacion[];
  catalogo: CatalogoEvento[];
}

export interface DatosAutomatizacion {
  nombre: string;
  evento: Evento;
  dias: number | null;
  plantilla_id: string;
}

export interface Envio {
  id: string;
  creado_en: string;
  actualizado_en: string;
  destinatario: string | null;
  destino: string;
  canal: 'correo' | 'whatsapp';
  plantilla: string;
  estado: string;
  estado_etiqueta: string;
  intentos: number;
  error: string | null;
  automatizacion: { id: string; nombre: string } | null;
}

export interface ListaEnvios {
  datos: Envio[];
  total: number;
  page: number;
  por_pagina: number;
}

export const listarAutomatizaciones = () => pedir<ListaAutomatizaciones>('/automatizaciones');

export const crearAutomatizacion = (datos: DatosAutomatizacion) =>
  pedir<Automatizacion>('/automatizaciones', { method: 'POST', body: JSON.stringify(datos) });

export const actualizarAutomatizacion = (
  id: string,
  cambios: Partial<Omit<DatosAutomatizacion, 'evento'>> & { activa?: boolean },
) =>
  pedir<Automatizacion>(`/automatizaciones/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(cambios),
  });

export function listarEnvios(page: number, automatizacionId: string | null): Promise<ListaEnvios> {
  const q = new URLSearchParams({ page: String(page) });
  if (automatizacionId !== null) q.set('automatizacion_id', automatizacionId);
  return pedir<ListaEnvios>(`/envios?${q.toString()}`);
}

/** «12/01/2027 07:00», en hora de Lima. */
export function fechaHoraLima(iso: string): string {
  return new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(new Date(iso))
    .replace(',', '');
}

/** Vista previa de un mensaje con valores de ejemplo en vez de sus {{variables}}. */
export function vistaPrevia(texto: string, dias: number | null, deSalud = false): string {
  const ejemplo: Record<string, string> = {
    nombre: 'Juan',
    curso: 'Uso correcto de EPP',
    enlace: 'https://escueladeprevencion.pe/cursos/…',
    fecha_limite: '15/01/2027',
    vence_en: '15/01/2027',
    dias: String(dias ?? 0),
    duracion: '26',
    ...(deSalud
      ? {
          nombre: 'Rosa',
          curso: 'Presión alta: mídela y contrólala',
          enlace: 'https://…/cursos/…',
        }
      : {}),
  };
  return texto.replace(/\{\{\s*(\w+)\s*\}\}/g, (todo, v: string) => ejemplo[v] ?? todo);
}
