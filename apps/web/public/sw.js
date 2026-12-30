/**
 * Service worker de la PWA (HU-T13 #86, RN-PRO-07; propuesta aprobada de P-118 #217).
 *
 * Solo guarda lo que hace falta para abrir sin señal las pantallas de los cursos descargados:
 * - `/_next/static/*`: archivos con hash; se guardan la primera vez que se piden (caché primero).
 * - Páginas: las guarda la web al descargar un curso (lib/descargas.ts) en CACHE_PAGINAS. Con red se
 *   piden siempre a la red y se actualiza la copia; sin red se responde con la copia, o con
 *   /sin-conexion.html si esa página no se descargó.
 * - La API (`/v1/*`) nunca se guarda aquí: los archivos de las lecciones los baja la web con las URL
 *   firmadas y los guarda en su propio caché, que se borra al cerrar sesión (CP-PRO-24).
 */
const CACHE_ESTATICOS = 'novit-estaticos-v1';
const CACHE_PAGINAS = 'novit-paginas';
const PAGINA_SIN_CONEXION = '/sin-conexion.html';
const PUBLICOS = [
  '/sin-conexion.html',
  '/iconos/icono-192.png',
  // El logo que muestran las pantallas (bug #400: copia para pantalla del original de la marca).
  '/marca/feseguros-logo-pantalla.png',
  // T-173 (#626): sin señal, cada marca ve su logo.
  '/marca/sanna-logo.svg',
  '/marca/sanna-logo-blanco.svg',
  '/marca/grandia-logo.png',
  '/marca/grandia-logo-blanco.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches
      .open(CACHE_ESTATICOS)
      .then((cache) => cache.addAll(PUBLICOS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches
      .keys()
      .then((nombres) =>
        Promise.all(
          nombres
            .filter((n) => n.startsWith('novit-estaticos-') && n !== CACHE_ESTATICOS)
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** Caché primero: los archivos de `/_next/static` no cambian (llevan hash en el nombre). */
async function estatico(solicitud) {
  const cache = await caches.open(CACHE_ESTATICOS);
  const guardada = await cache.match(solicitud);
  if (guardada) return guardada;
  const respuesta = await fetch(solicitud);
  if (respuesta.ok) await cache.put(solicitud, respuesta.clone());
  return respuesta;
}

/** Red primero; sin red, la copia guardada (el logo, los íconos y las portadas de muestra). */
async function publico(solicitud) {
  try {
    const respuesta = await fetch(solicitud);
    if (respuesta.ok) {
      const cache = await caches.open(CACHE_ESTATICOS);
      await cache.put(solicitud, respuesta.clone());
    }
    return respuesta;
  } catch (error) {
    const guardada = await caches.match(solicitud, { ignoreSearch: true });
    if (guardada) return guardada;
    throw error;
  }
}

/** Páginas: red primero y, sin red, la copia de esa ruta o el aviso de que no se descargó. */
async function pagina(solicitud) {
  const url = new URL(solicitud.url);
  const clave = url.origin + url.pathname;
  try {
    const respuesta = await fetch(solicitud);
    if (respuesta.ok) {
      const cache = await caches.open(CACHE_PAGINAS);
      // Solo se actualizan las páginas que la web guardó al descargar un curso.
      if (await cache.match(clave)) await cache.put(clave, respuesta.clone());
    }
    return respuesta;
  } catch {
    const cache = await caches.open(CACHE_PAGINAS);
    const guardada = await cache.match(clave);
    if (guardada) return guardada;
    const aviso = await caches.match(PAGINA_SIN_CONEXION);
    return aviso ?? Response.error();
  }
}

self.addEventListener('fetch', (evento) => {
  const solicitud = evento.request;
  if (solicitud.method !== 'GET') return;
  const url = new URL(solicitud.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/v1/')) return;
  if (url.pathname.startsWith('/_next/static/')) {
    evento.respondWith(estatico(solicitud));
    return;
  }
  if (solicitud.mode === 'navigate') {
    evento.respondWith(pagina(solicitud));
    return;
  }
  if (
    url.pathname.startsWith('/marca/') ||
    url.pathname.startsWith('/iconos/') ||
    url.pathname.startsWith('/muestra/')
  ) {
    evento.respondWith(publico(solicitud));
  }
});
