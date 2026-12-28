/**
 * Precarga de la sesión y de los datos iniciales de una pantalla (bug #400, §11 «Pantallas del
 * trabajador en menos de 3 s en 3G»).
 *
 * Antes, la pantalla pedía la sesión y sus datos recién al hidratar, en tres viajes seguidos:
 * POST /auth/refresh → GET /me → GET de los datos. Ahora un guion en línea del HTML los pide mientras
 * el navegador todavía descarga el JavaScript:
 *
 * 1. POST /auth/refresh con la cookie httpOnly, por el mismo candado entre pestañas que usa
 *    `lib/sesion.ts` (Web Locks, #143 B3). Sin red o con un cierre de sesión pendiente (CP-PRO-24)
 *    no se pide nada y la pantalla sigue el camino de siempre.
 * 2. Con el token nuevo, en paralelo, los GET que la pantalla hará al abrir (`/me`, `/me/notificaciones`
 *    y los suyos). Las rutas públicas (activación) se piden sin sesión.
 *
 * Cuando el JavaScript de la pantalla llama a la API, `llamarApi` toma la respuesta precargada en vez
 * de volver a pedirla; cada respuesta se usa una sola vez y vence a los pocos segundos. La seguridad
 * de la sesión no cambia: el refresh sigue en la cookie httpOnly, el token de acceso solo vive en la
 * memoria de la página y la API aplica los mismos permisos y la misma RLS a cada GET.
 */

/** Resultado crudo de una solicitud precargada: estado HTTP (0 sin red) y cuerpo en texto. */
export interface ResultadoPrecarga {
  estado: number;
  texto: string;
  /** Date.now() al recibir la respuesta (el token de acceso vence contando desde ahí). */
  recibida: number;
  /** Token con el que se pidió (null sin sesión): solo la toma quien llama con ese mismo token. */
  token: string | null;
}

/**
 * Ruta que se precarga. `siguiente` son las solicitudes que dependen de su respuesta: cuando llega,
 * se toma el texto de `campo` (con puntos, p. ej. `mi_matricula.id` o `datos.0.id`) y se pide cada
 * `plantilla` con ese valor en lugar de `__valor__` (T-86 #445: varias a la vez, como Comunidades).
 * Con `*` en el camino (`datos.*.id`) se pide para cada elemento, hasta 5 (T-115 #523: Inicio).
 */
export type RutaPrecarga =
  | string
  | {
      ruta: string;
      siguiente?: { campo: string; plantilla: string | string[] };
      /**
       * T-97 (#482): `baja` pide la ruta con prioridad baja (`fetch` con `priority: 'low'`). En 3G,
       * con HTTP/1.1, el navegador abre 6 conexiones por servidor y da cada conexión libre a la
       * solicitud de más prioridad: los GET de prioridad alta se adelantaban al JavaScript de la
       * pantalla, que se pidió antes, y la pantalla hidrataba después de recibir sus datos. Para
       * datos que no hacen falta antes que ese JavaScript (p. ej. el ranking de Comunidades).
       */
      prioridad?: 'baja';
    };

/** Lugar del valor en la `plantilla` de una solicitud que depende de otra. */
export const VALOR_PRECARGA = '__valor__';

interface EntradaPrecarga {
  conSesion: boolean;
  creada: number;
  resultado: Promise<ResultadoPrecarga | null>;
}

/** Lo que el guion en línea deja en `window.__novitPrecarga`. */
interface EstadoPrecarga {
  sesion: Promise<ResultadoPrecarga | null> | null;
  rutas: Record<string, EntradaPrecarga | undefined>;
  /** Todas las solicitudes que pidió el guion, tomadas o no (para `esperarPrecargas`). */
  todas: Promise<unknown>[];
  pedir: (rutas: RutaPrecarga[], conSesion: boolean) => void;
  /** T-115 (#523): pide las rutas con un token ya recibido (recién ingresó), sin refresh. */
  adelantar: (rutas: RutaPrecarga[], token: string) => void;
}

declare global {
  interface Window {
    __novitPrecarga?: EstadoPrecarga;
  }
}

/** Una respuesta precargada se usa solo si la pantalla la pide dentro de este plazo. */
export const VIGENCIA_PRECARGA_MS = 20_000;

/**
 * Guion en línea (ES5, sin dependencias) que define `window.__novitPrecarga`. Se escribe a mano y no
 * se compila: corre antes que el JavaScript de Next. Las claves y la ruta del candado son las mismas
 * de `lib/sesion.ts` y `lib/descargas.ts`; `precarga.test.ts` las comprueba.
 */
export const GUION_PRECARGA = `(function () {
  var w = window;
  if (w.__novitPrecarga) return;
  function pedirApi(metodo, ruta, token, baja) {
    var cabeceras = {};
    if (token) cabeceras.Authorization = 'Bearer ' + token;
    try {
      var compania = w.sessionStorage.getItem('novit-compania');
      if (compania) cabeceras['X-Marca'] = compania;
    } catch (e) {}
    var opciones = { method: metodo, credentials: 'same-origin', headers: cabeceras };
    if (baja) opciones.priority = 'low';
    return fetch('/v1' + ruta, opciones)
      .then(function (r) {
        return r.text().then(function (t) {
          return { estado: r.status, texto: t, recibida: Date.now(), token: token || null };
        });
      })
      .catch(function () {
        return { estado: 0, texto: '', recibida: Date.now(), token: token || null };
      });
  }
  function sinRed() {
    return typeof navigator.onLine === 'boolean' && !navigator.onLine;
  }
  function cierrePendiente() {
    try {
      return w.localStorage.getItem('novit-cierre-pendiente') !== null;
    } catch (e) {
      return false;
    }
  }
  function refresh() {
    var pedir = function () {
      return pedirApi('POST', '/auth/refresh');
    };
    if (navigator.locks) return navigator.locks.request('novit-refresh', pedir);
    return pedir().then(function (r) {
      if (r.estado !== 401) return r;
      return new Promise(function (listo) {
        setTimeout(listo, 300);
      }).then(pedir);
    });
  }
  var refreshIniciado = null;
  var estado = {
    sesion: null,
    rutas: {},
    todas: [],
    pedir: function (rutas, conSesion) {
      if (sinRed()) return;
      if (conSesion && !refreshIniciado) {
        if (cierrePendiente()) return;
        refreshIniciado = refresh();
        estado.sesion = refreshIniciado;
        estado.todas.push(refreshIniciado);
      }
      var token = conSesion
        ? refreshIniciado.then(function (r) {
            if (!r || r.estado < 200 || r.estado > 299) return null;
            try {
              return JSON.parse(r.texto).access_token || null;
            } catch (e) {
              return null;
            }
          })
        : Promise.resolve(null);
      for (var i = 0; i < rutas.length; i++) {
        var entrada = typeof rutas[i] === 'string' ? { ruta: rutas[i] } : rutas[i];
        if (entrada) registrar(entrada, conSesion, token);
      }
    },
    adelantar: function (rutas, token) {
      if (sinRed()) return;
      for (var i = 0; i < rutas.length; i++) {
        var entrada = typeof rutas[i] === 'string' ? { ruta: rutas[i] } : rutas[i];
        // Lo que quedara de otra sesión no sirve: se pide de nuevo con este token.
        estado.rutas[entrada.ruta] = undefined;
        registrar(entrada, true, Promise.resolve(token));
      }
    },
  };
  function rutaValida(ruta) {
    return typeof ruta === 'string' && ruta.charAt(0) === '/' && ruta.charAt(1) !== '/';
  }
  /** Valores de texto de un campo («a.b», o «a.*.b» para los 5 primeros de una lista). */
  function valores(texto, camino) {
    try {
      var actuales = [JSON.parse(texto)];
      camino.split('.').forEach(function (parte) {
        var nuevos = [];
        actuales.forEach(function (v) {
          if (v == null) return;
          if (parte !== '*') nuevos.push(v[parte]);
          else if (Array.isArray(v)) nuevos = nuevos.concat(v.slice(0, 5));
        });
        actuales = nuevos;
      });
      return actuales.filter(function (v) {
        return typeof v === 'string';
      });
    } catch (e) {
      return [];
    }
  }
  function registrar(entrada, conSesion, token) {
    var ruta = entrada.ruta;
    if (!rutaValida(ruta) || estado.rutas[ruta]) return;
    var siguiente = entrada.siguiente;
    var resultado = token.then(function (t) {
      if (conSesion && !t) return null;
      return pedirApi('GET', ruta, t, entrada.prioridad === 'baja').then(function (r) {
        // La solicitud que depende de esta (p. ej. la evaluación necesita el id de la matrícula)
        // queda registrada antes de que la pantalla reciba esta respuesta.
        if (siguiente && r.estado >= 200 && r.estado <= 299) {
          valores(r.texto, siguiente.campo).forEach(function (valor) {
            [].concat(siguiente.plantilla).forEach(function (plantilla) {
              registrar(
                {
                  ruta: String(plantilla).split('__valor__').join(encodeURIComponent(valor)),
                  prioridad: entrada.prioridad,
                },
                conSesion,
                Promise.resolve(t),
              );
            });
          });
        }
        return r;
      });
    });
    estado.todas.push(resultado);
    estado.rutas[ruta] = { conSesion: conSesion, creada: Date.now(), resultado: resultado };
  }
  w.__novitPrecarga = estado;
})();`;

/**
 * Llamada en línea que precarga las rutas de una pantalla. Con `sinParametro`, solo si la URL no trae
 * ese parámetro de consulta (solo letras minúsculas y `_`). El texto va dentro de un <script>: se
 * escapan `<`, `>`, `&` y los separadores de línea de JavaScript para que un id de la URL no pueda
 * cerrar la etiqueta.
 */
export function guionPedir(
  rutas: RutaPrecarga[],
  conSesion: boolean,
  sinParametro?: string,
): string {
  if (sinParametro !== undefined && !/^[a-z_]+$/.test(sinParametro)) {
    throw new Error(`Parámetro de consulta no válido para la precarga: ${sinParametro}`);
  }
  const json = JSON.stringify(rutas)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  const llamada = `window.__novitPrecarga&&window.__novitPrecarga.pedir(${json},${conSesion ? 'true' : 'false'});`;
  // T-86 (#445): solo si la URL no trae ese parámetro (p. ej. Comunidades abierta desde la campana
  // con `?comunidad=`: la pantalla no abre la primera comunidad y lo precargado no le serviría).
  return sinParametro === undefined
    ? llamada
    : `if(!/[?&]${sinParametro}=/.test(location.search)){${llamada}}`;
}

/** T-115 (#523): pide ya las rutas de la pantalla que se va a abrir, con el token recién recibido. */
export function adelantar(rutas: RutaPrecarga[], token: string): void {
  estadoPrecarga()?.adelantar(rutas, token);
}

function estadoPrecarga(): EstadoPrecarga | undefined {
  return typeof window === 'undefined' ? undefined : window.__novitPrecarga;
}

/**
 * Toma el refresh que pidió el guion en línea, si lo pidió y nadie lo tomó. Hay que esperarlo
 * siempre: la cookie del refresh ya rotó y otro refresh en paralelo usaría la anterior.
 */
export function tomarRefreshPrecargado(): Promise<ResultadoPrecarga | null> | null {
  const estado = estadoPrecarga();
  const sesion = estado?.sesion ?? null;
  if (estado && sesion) estado.sesion = null;
  return sesion;
}

/**
 * Toma la respuesta precargada de un GET (una sola vez). null si no hay, ya venció o se pidió con
 * otro token: así nunca se entrega a otra sesión (p. ej. si alguien cierra sesión e ingresa otra
 * persona sin recargar la página).
 */
export function tomarPrecarga(
  ruta: string,
  token: string | undefined,
): Promise<ResultadoPrecarga | null> | null {
  const estado = estadoPrecarga();
  const entrada = estado?.rutas[ruta];
  if (!estado || !entrada) return null;
  estado.rutas[ruta] = undefined;
  if (entrada.conSesion !== Boolean(token)) return null;
  if (Date.now() - entrada.creada > VIGENCIA_PRECARGA_MS) return null;
  return entrada.resultado.then((r) =>
    r && r.token === (token ?? null) && Date.now() - r.recibida <= VIGENCIA_PRECARGA_MS ? r : null,
  );
}

/**
 * Descarta las respuestas precargadas que nadie tomó. Se usa cuando hay avance sin enviar
 * (RN-PRO-06): lo precargado es de antes de enviarlo y la pantalla tiene que pedirlo de nuevo.
 */
export function descartarPrecargas(): void {
  const estado = estadoPrecarga();
  if (estado) estado.rutas = {};
}

/**
 * Espera a que terminen las solicitudes precargadas, también las que dependen de otras, hasta
 * `limiteMs`. Lo usa la carga de Roboto en 3G (lib/fuentes.ts): las fuentes tienen la prioridad más
 * alta del navegador y no deben quitarles la conexión a los datos de la pantalla.
 */
export async function esperarPrecargas(limiteMs = 4000): Promise<void> {
  const estado = estadoPrecarga();
  if (!estado) return;
  const fin = Date.now() + limiteMs;
  let vistas = 0;
  while (estado.todas.length > vistas) {
    const nuevas = estado.todas.slice(vistas);
    vistas = estado.todas.length;
    const resto = fin - Date.now();
    if (resto <= 0) return;
    await Promise.race([
      Promise.allSettled(nuevas),
      new Promise((listo) => setTimeout(listo, resto)),
    ]);
  }
}
