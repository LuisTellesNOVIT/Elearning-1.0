/**
 * Cliente del reproductor de lecciones (HU-T05, #65): GET /lecciones/{id}/reproducir, el avance con
 * PUT /matriculas/{id}/lecciones/{leccionId}/progreso y las notas personales.
 *
 * RN-PRO-06 (propuesta de P-84 #162): si se corta la señal, el avance se guarda en el navegador y se
 * envía al volver la conexión. La API se queda con el valor mayor, así que reenviar no hace daño.
 */
import { type AvanceRecibido, textoUltimaSincronizacion, unirAvances } from '@novit/reglas';
import { descartarPrecargas } from './precarga';
import { llamarApi, type Respuesta, sesionSinRed, tokenVigente } from './sesion';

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
    /** RN-PRO-07 (HU-T13): el admin la marcó para ver sin conexión. */
    permite_offline: boolean;
  };
  /** Las copias descargadas antes de T-155 no traen el código. */
  curso: { id: string; codigo?: string; titulo: string };
  matricula_id: string | null;
  progreso: ProgresoLeccion | null;
  video: {
    url: string;
    hls: string | null;
    duracion_seg: number | null;
    bytes: number;
    subtitulos: {
      idioma: string;
      etiqueta: string;
      url: string;
      /** Texto del WebVTT; las copias descargadas antes de T-153 no lo traen. */
      vtt?: string | null;
      transcripcion: string | null;
    }[];
  } | null;
  archivo: {
    url: string;
    nombre: string;
    mime: string;
    visible_en_linea: boolean;
    bytes: number;
  } | null;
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

/** HU-T13 (#86): sin red la sesión no se pudo comprobar; el avance queda pendiente. */
const SIN_RED = {
  ok: false as const,
  estado: 0,
  error: {
    codigo: 'RED',
    mensaje: 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.',
  },
};

async function conToken<T>(
  ruta: string,
  opciones: { metodo?: string; cuerpo?: unknown } = {},
): Promise<Respuesta<T>> {
  const sesion = await tokenVigente();
  if (!sesion) return sesionSinRed() ? SIN_RED : SIN_SESION;
  return llamarApi<T>(ruta, { metodo: 'GET', ...opciones, token: sesion.token });
}

/** Ruta de GET /lecciones/{id}/reproducir (también la usa la precarga de la página, #400). */
export const rutaReproducir = (leccionId: string) =>
  `/lecciones/${encodeURIComponent(leccionId)}/reproducir`;

export const reproducir = (leccionId: string) => conToken<Reproducir>(rutaReproducir(leccionId));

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
  if (r.ok && !hayPendientes()) marcarSincronizacion();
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

// ── Última sincronización (HU-T13 #86, P-118 punto 4) ────────────────────────

export const CLAVE_SINCRONIZACION = 'novit-ultima-sincronizacion';
/** Evento de la ventana que avisa que cambió la última sincronización. */
export const EVENTO_SINCRONIZACION = 'novit-sincronizacion';

export function marcarSincronizacion(fecha: Date = new Date()): void {
  try {
    window.localStorage.setItem(CLAVE_SINCRONIZACION, JSON.stringify(fecha.toISOString()));
    window.dispatchEvent(new Event(EVENTO_SINCRONIZACION));
  } catch {
    // Sin almacenamiento: no se muestra la hora.
  }
}

/** «Última sincronización 9:38», o null si nunca sincronizó en este celular. */
export function ultimaSincronizacion(): string | null {
  try {
    const texto = window.localStorage.getItem(CLAVE_SINCRONIZACION);
    return texto ? textoUltimaSincronizacion(JSON.parse(texto) as string) : null;
  } catch {
    return null;
  }
}

let enviando: Promise<void> | null = null;

/**
 * Envía el avance pendiente (al volver la conexión o al abrir otra lección). Sin red o sin sesión no
 * envía ni borra nada (HU-T13 #86): el avance espera a la próxima conexión.
 */
export function enviarPendientes(): Promise<void> {
  enviando ??= (async () => {
    if (!hayPendientes() || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    // #400: lo precargado al abrir la página es de antes de este avance; se vuelve a pedir.
    descartarPrecargas();
    if ((await tokenVigente()) === null) return;
    for (const p of Object.values(leerPendientes())) {
      const r = await conToken<ProgresoGuardado>(rutaProgreso(p.matricula_id, p.leccion_id), {
        metodo: 'PUT',
        cuerpo: p.avance,
      });
      // Sin red o con la API caída se reintenta después; un error de la API ya no tiene arreglo.
      if (r.ok || (r.estado > 0 && r.estado < 500)) quitarPendiente(p.matricula_id, p.leccion_id);
      else break;
    }
    if (!hayPendientes()) marcarSincronizacion();
  })().finally(() => {
    enviando = null;
  });
  return enviando;
}
