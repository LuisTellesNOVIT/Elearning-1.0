/**
 * Cliente del reproductor de lecciones (HU-T05, #65): GET /lecciones/{id}/reproducir, el avance con
 * PUT /matriculas/{id}/lecciones/{leccionId}/progreso y las notas personales.
 *
 * RN-PRO-06 (propuesta de P-84 #162): si se corta la señal, el avance se guarda en el navegador y se
 * envía al volver la conexión. La API se queda con el valor mayor, así que reenviar no hace daño.
 */
import { type AvanceRecibido, unirAvances } from '@novit/reglas';
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export type TipoLeccion = 'video' | 'pdf' | 'presentacion' | 'texto' | 'scorm' | 'enlace';
export type EstadoProgreso = 'pendiente' | 'en_curso' | 'completada';

export interface ProgresoLeccion {
  estado: EstadoProgreso;
  posicion_seg: number;
  pct_visto: number;
  completada_en: string | null;
  enlace_abierto: boolean;
}

export interface EstadoScorm {
  lesson_location: string | null;
  suspend_data: string | null;
  completion_status: string | null;
  success_status: string | null;
  score_raw: number | null;
  total_time: string | null;
}

export interface Reproducir {
  leccion: {
    id: string;
    titulo: string;
    tipo: TipoLeccion;
    duracion_min: number;
    contenido_texto: string | null;
    url: string | null;
  };
  curso: { id: string; titulo: string };
  matricula_id: string | null;
  progreso: ProgresoLeccion | null;
  video: {
    url: string;
    hls: string | null;
    duracion_seg: number | null;
    subtitulos: { idioma: string; etiqueta: string; url: string; transcripcion: string | null }[];
  } | null;
  archivo: { url: string; nombre: string; mime: string; visible_en_linea: boolean } | null;
  scorm: { version: '1.2' | '2004'; url: string; estado: EstadoScorm | null } | null;
  materiales: { id: string; nombre: string; mime: string; bytes: number; url: string }[];
  anterior_id: string | null;
  siguiente_id: string | null;
  vence_en: string;
}

export interface AvanceEnviado extends AvanceRecibido {
  scorm?: Partial<EstadoScorm>;
}

export interface ProgresoGuardado extends ProgresoLeccion {
  leccion_id: string;
  matricula: { id: string; estado: string; avance_pct: number };
}

export interface Nota {
  id: string;
  leccion_id: string;
  segundo: number | null;
  texto: string;
  creado_en: string;
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

async function conToken<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown } = {},
): Promise<Respuesta<T>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi<T>(ruta, { metodo: 'GET', ...opciones, token: sesion.token });
}

export const reproducir = (leccionId: string) =>
  conToken<Reproducir>(`/lecciones/${encodeURIComponent(leccionId)}/reproducir`);

const rutaProgreso = (matriculaId: string, leccionId: string) =>
  `/matriculas/${encodeURIComponent(matriculaId)}/lecciones/${encodeURIComponent(leccionId)}/progreso`;

export const notasDe = (leccionId: string) =>
  conToken<{ datos: Nota[] }>(`/lecciones/${encodeURIComponent(leccionId)}/notas`);

export const crearNota = (leccionId: string, texto: string, segundo: number | null) =>
  conToken<Nota>(`/lecciones/${encodeURIComponent(leccionId)}/notas`, {
    metodo: 'POST',
    cuerpo: { texto, segundo },
  });

export const borrarNota = (leccionId: string, notaId: string) =>
  conToken<null>(
    `/lecciones/${encodeURIComponent(leccionId)}/notas/${encodeURIComponent(notaId)}`,
    { metodo: 'DELETE' },
  );

// ── Avance pendiente sin conexión (RN-PRO-06) ────────────────────────────────

const CLAVE_PENDIENTES = 'novit-avance-pendiente';

interface Pendiente {
  matricula_id: string;
  leccion_id: string;
  avance: AvanceEnviado;
}

function leerPendientes(): Record<string, Pendiente> {
  try {
    const texto = window.localStorage.getItem(CLAVE_PENDIENTES);
    return texto ? (JSON.parse(texto) as Record<string, Pendiente>) : {};
  } catch {
    return {};
  }
}

function escribirPendientes(p: Record<string, Pendiente>): void {
  try {
    if (Object.keys(p).length === 0) window.localStorage.removeItem(CLAVE_PENDIENTES);
    else window.localStorage.setItem(CLAVE_PENDIENTES, JSON.stringify(p));
  } catch {
    // Sin almacenamiento (modo privado lleno): se reintenta con el siguiente guardado.
  }
}

/** Une el avance con el pendiente de la misma lección: gana el mayor (RN-PRO-06). */
function apartar(matriculaId: string, leccionId: string, avance: AvanceEnviado): void {
  const todos = leerPendientes();
  const clave = `${matriculaId}:${leccionId}`;
  const previo = todos[clave]?.avance;
  const unido: AvanceEnviado = previo ? { ...unirAvances(previo, avance) } : { ...avance };
  // El estado SCORM más reciente reemplaza al anterior (la API conserva lo completado).
  if (avance.scorm || previo?.scorm) unido.scorm = { ...previo?.scorm, ...avance.scorm };
  todos[clave] = { matricula_id: matriculaId, leccion_id: leccionId, avance: unido };
  escribirPendientes(todos);
}

export function hayPendientes(): boolean {
  return Object.keys(leerPendientes()).length > 0;
}

/**
 * Guarda el avance. Sin conexión (o si la API no responde) lo deja pendiente en el navegador y
 * devuelve `null`; un error de la API (404, 409, 422) se devuelve tal cual y no se reintenta.
 */
export async function guardarAvance(
  matriculaId: string,
  leccionId: string,
  avance: AvanceEnviado,
  opciones: { alSalir?: boolean } = {},
): Promise<Respuesta<ProgresoGuardado> | null> {
  const sinRed = typeof navigator !== 'undefined' && !navigator.onLine;
  if (sinRed) {
    apartar(matriculaId, leccionId, avance);
    return null;
  }
  if (opciones.alSalir) {
    // Al salir de la página: keepalive deja terminar la solicitud aunque se cierre la pestaña.
    const sesion = await tokenVigente();
    apartar(matriculaId, leccionId, avance);
    if (!sesion) return null;
    try {
      const r = await fetch(`/v1${rutaProgreso(matriculaId, leccionId)}`, {
        method: 'PUT',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sesion.token}` },
        body: JSON.stringify(avance),
      });
      if (r.status < 500) quitarPendiente(matriculaId, leccionId);
    } catch {
      // Queda pendiente para la próxima vez.
    }
    return null;
  }
  const r = await conToken<ProgresoGuardado>(rutaProgreso(matriculaId, leccionId), {
    metodo: 'PUT',
    cuerpo: avance,
  });
  if (!r.ok && (r.estado === 0 || r.estado >= 500)) {
    apartar(matriculaId, leccionId, avance);
    return null;
  }
  return r;
}

function quitarPendiente(matriculaId: string, leccionId: string): void {
  const todos = leerPendientes();
  const clave = `${matriculaId}:${leccionId}`;
  if (!(clave in todos)) return;
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- clave por matrícula y lección.
  delete todos[clave];
  escribirPendientes(todos);
}

let enviando: Promise<void> | null = null;

/** Envía el avance pendiente (al volver la conexión o al abrir otra lección). */
export function enviarPendientes(): Promise<void> {
  enviando ??= (async () => {
    for (const p of Object.values(leerPendientes())) {
      const r = await conToken<ProgresoGuardado>(rutaProgreso(p.matricula_id, p.leccion_id), {
        metodo: 'PUT',
        cuerpo: p.avance,
      });
      // Sin red o con la API caída se reintenta después; un error de la API ya no tiene arreglo.
      if (r.ok || (r.estado > 0 && r.estado < 500)) quitarPendiente(p.matricula_id, p.leccion_id);
      else break;
    }
  })().finally(() => {
    enviando = null;
  });
  return enviando;
}
