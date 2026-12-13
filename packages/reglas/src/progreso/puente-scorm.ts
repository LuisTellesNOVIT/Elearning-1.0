import type { VersionScorm } from '../cursos-gestion/scorm.js';
import {
  type Alumno,
  type EstadoScorm,
  fuenteSesionScorm,
  segundosDeTiempo,
} from './scorm-runtime.js';

/**
 * Puente entre el contenido SCORM aislado y el reproductor (T-19 #184, hallazgo A1 de #94,
 * RN-SEG-08, RN-CUR-10).
 *
 * El paquete lo escribe quien sube el curso, así que no puede correr en el origen de la plataforma:
 * se entrega con la cabecera CSP `sandbox` (sin `allow-same-origin`) y el reproductor lo carga en un
 * `<iframe sandbox>` equivalente. Corre en un origen opaco: no ve las cookies, ni la ventana del
 * reproductor, ni puede llamar a `/v1` con la sesión de quien lo abre.
 *
 * Como el paquete ya no alcanza `window.parent.API`, la API inyecta en cada página HTML del paquete
 * un entorno (`codigoEntornoScorm`) que instala `API` (1.2) o `API_1484_11` (2004) en la propia
 * ventana del contenido. La API de SCORM es síncrona: el estado inicial llega en el fragmento de la
 * URL del marco (`#novit-scorm=…`, que no sale del navegador; Chrome borra `window.name` al cargar
 * el contenido aislado). El entorno lo lee y lo quita antes de que corra el paquete. Cada cambio,
 * Commit y cierre se avisa al reproductor con
 * `postMessage`; el reproductor valida quién lo envía y el formato (`validarMensajeScorm`) y es el
 * único que guarda el progreso con la sesión del trabajador.
 */

/** Permisos del contenido aislado: sin `allow-same-origin`, `allow-popups` ni `allow-top-navigation`. */
export const SANDBOX_CONTENIDO_SCORM = 'allow-scripts allow-forms';

/** Marca de los mensajes del entorno al reproductor. */
export const CANAL_SCORM = 'novit-scorm';

const PREFIJO_FRAGMENTO = '#novit-scorm=';

/** Lo que el reproductor pasa al entorno en el fragmento de la URL del marco. */
export interface ConfigMarcoScorm {
  version: VersionScorm;
  estado: EstadoScorm | null;
  alumno: Alumno;
  /** Origen del reproductor: el único destino de los mensajes. */
  origen: string;
}

export type TipoMensajeScorm = 'cambio' | 'guardar';

/**
 * Mensaje del entorno al reproductor. «cambio»: el estado cambió (el reproductor lo guarda al
 * salir); «guardar»: Commit o cierre (lo guarda enseguida).
 */
export interface MensajeScorm {
  canal: typeof CANAL_SCORM;
  tipo: TipoMensajeScorm;
  estado: EstadoScorm;
}

/** URL del contenido con la configuración del entorno en el fragmento. */
export function urlMarcoScorm(url: string, config: ConfigMarcoScorm): string {
  return url.replace(/#.*$/, '') + PREFIJO_FRAGMENTO + encodeURIComponent(JSON.stringify(config));
}

// ── Validación de los mensajes (el reproductor no confía en el contenido) ────

/** Los mismos valores y límites que acepta `PUT …/progreso` (ScormProgresoDto). */
const COMPLETION = [
  'completed',
  'incomplete',
  'not attempted',
  'unknown',
  'passed',
  'failed',
  'browsed',
];
const SUCCESS = ['passed', 'failed', 'unknown'];
const CLAVES_ESTADO = [
  'lesson_location',
  'suspend_data',
  'completion_status',
  'success_status',
  'score_raw',
  'total_time',
] as const;

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const mismasClaves = (o: Record<string, unknown>, claves: readonly string[]) => {
  const propias = Object.keys(o);
  return propias.length === claves.length && claves.every((c) => Object.hasOwn(o, c));
};

const textoHasta = (v: unknown, maximo: number) =>
  v === null || (typeof v === 'string' && v.length <= maximo);

const unoDe = (v: unknown, valores: readonly string[]) =>
  v === null || (typeof v === 'string' && valores.includes(v));

function estadoValido(v: unknown): v is EstadoScorm {
  if (!esObjeto(v) || !mismasClaves(v, CLAVES_ESTADO)) return false;
  const p = v.score_raw;
  return (
    textoHasta(v.lesson_location, 1000) &&
    textoHasta(v.suspend_data, 64_000) &&
    unoDe(v.completion_status, COMPLETION) &&
    unoDe(v.success_status, SUCCESS) &&
    (p === null || (typeof p === 'number' && Number.isFinite(p) && Math.abs(p) <= 99_999.99)) &&
    (v.total_time === null ||
      (typeof v.total_time === 'string' &&
        v.total_time.length <= 30 &&
        segundosDeTiempo(v.total_time) !== null))
  );
}

/**
 * Valida un mensaje recibido del contenido: exactamente `{ canal, tipo, estado }` con los tipos y
 * límites del modelo. Cualquier otra cosa se descarta (`null`).
 */
export function validarMensajeScorm(dato: unknown): MensajeScorm | null {
  if (!esObjeto(dato) || !mismasClaves(dato, ['canal', 'tipo', 'estado'])) return null;
  if (dato.canal !== CANAL_SCORM) return null;
  if (dato.tipo !== 'cambio' && dato.tipo !== 'guardar') return null;
  if (!estadoValido(dato.estado)) return null;
  const e = dato.estado;
  return {
    canal: CANAL_SCORM,
    tipo: dato.tipo,
    estado: {
      lesson_location: e.lesson_location,
      suspend_data: e.suspend_data,
      completion_status: e.completion_status,
      success_status: e.success_status,
      score_raw: e.score_raw,
      total_time: e.total_time,
    },
  };
}

// ── Entorno que se inyecta en el contenido ───────────────────────────────────

interface VentanaContenido {
  location: { hash: string; replace(url: string): void };
  parent: { postMessage(mensaje: unknown, origen: string): void } | null;
  API?: unknown;
  API_1484_11?: unknown;
  addEventListener(evento: string, fn: () => void): void;
}

interface SesionEntorno {
  readonly datos: EstadoScorm;
  readonly iniciada: boolean;
  api12(): Record<string, (...args: string[]) => string>;
  api2004(): Record<string, (...args: string[]) => string>;
}

type ConstructorSesion = new (
  version: VersionScorm,
  inicial: EstadoScorm | null,
  alumno: Alumno,
  alGuardar: (estado: EstadoScorm) => void,
) => SesionEntorno;

/**
 * Instala la API en la ventana del contenido. Se serializa con `toString()` dentro de
 * `codigoEntornoScorm`: no puede usar nada de fuera de su cuerpo salvo sus parámetros.
 * Solo actúa en el marco que abrió el reproductor (el que lleva la configuración en el fragmento).
 * Si el paquete pasa a otra de sus páginas, esa página ya no la lleva: el paquete debe ser de una
 * sola página, como lo genera la mayoría de las herramientas de autor.
 */
function instalarEntornoScorm(
  ventana: VentanaContenido,
  Sesion: ConstructorSesion,
  prefijo: string,
  canal: string,
): void {
  const fragmento = ventana.location.hash;
  if (typeof fragmento !== 'string' || !fragmento.startsWith(prefijo)) return;
  // Se quita antes de que corra el paquete (algunos usan el fragmento para su navegación).
  try {
    ventana.location.replace('#');
  } catch {
    // Si no se puede, el paquete lo verá; no impide la ejecución.
  }
  const padre = ventana.parent;
  if (padre === null || (padre as unknown) === ventana) return;
  let leido: unknown;
  try {
    leido = JSON.parse(decodeURIComponent(fragmento.slice(prefijo.length)));
  } catch {
    return;
  }
  if (typeof leido !== 'object' || leido === null) return;
  const crudo = leido as Partial<Record<keyof ConfigMarcoScorm, unknown>>;
  if (
    (crudo.version !== '1.2' && crudo.version !== '2004') ||
    typeof crudo.origen !== 'string' ||
    typeof crudo.alumno !== 'object' ||
    crudo.alumno === null
  ) {
    return;
  }
  const config = crudo as ConfigMarcoScorm;
  const avisar = (tipo: string, estado: EstadoScorm) => {
    try {
      padre.postMessage({ canal, tipo, estado }, config.origen);
    } catch {
      // Sin reproductor (página suelta): no hay a quién avisar.
    }
  };
  const sesion = new Sesion(config.version, config.estado, config.alumno, (estado) => {
    avisar('guardar', estado);
  });
  const cambio = () => {
    avisar('cambio', sesion.datos);
  };
  const api = config.version === '1.2' ? sesion.api12() : sesion.api2004();
  const conAviso = (fn: ((...args: string[]) => string) | undefined) =>
    function (...args: string[]): string {
      const r = fn === undefined ? 'false' : fn(...args);
      if (r === 'true') cambio();
      return r;
    };
  for (const clave of ['LMSInitialize', 'LMSSetValue', 'Initialize', 'SetValue']) {
    if (clave in api) api[clave] = conAviso(api[clave]);
  }
  if (config.version === '1.2') ventana.API = api;
  else ventana.API_1484_11 = api;
  ventana.addEventListener('pagehide', () => {
    if (sesion.iniciada) cambio();
  });
}

/**
 * Script clásico (no módulo: debe correr antes que los scripts del paquete) que la API inyecta al
 * inicio de cada página HTML del paquete.
 */
export function codigoEntornoScorm(): string {
  return [
    '/* NOVIT Learning · entorno SCORM del contenido aislado (T-19 #184). */',
    '(function () {',
    "'use strict';",
    fuenteSesionScorm(),
    `(${instalarEntornoScorm.toString()})(window, SesionScorm, ${JSON.stringify(PREFIJO_FRAGMENTO)}, ${JSON.stringify(CANAL_SCORM)});`,
    '})();',
    '',
  ].join('\n');
}
