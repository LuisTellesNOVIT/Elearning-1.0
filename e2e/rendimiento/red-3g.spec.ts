import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, type CDPSession, expect, type Page, test } from '@playwright/test';
import { bd } from '../casos/datos.js';
import { CARPETA_RESULTADOS, mediana, tablaMarkdown } from './comun.js';

/**
 * T-66 (#385, §11): «Pantallas del trabajador en menos de 3 s en 3G».
 *
 * Mide cada pantalla del trabajador contra el build de producción (`next start` y la API compilada),
 * con la red y la CPU limitadas por el protocolo de Chrome (CDP), en 360 × 740 y con la caché vacía
 * (contexto nuevo en cada carga: el peor caso, la primera visita). Usa los datos de la semilla de
 * Empresa Andina: Norma Quispe (45392423) y sus cursos, y el enlace de activación ANDINA.
 *
 * «Lista» es el momento en que la pantalla muestra su contenido y responde: hay un título (h1 o h2)
 * que React ya hidrató (tiene su fibra) y no se ve ningún «Cargando…». Se cuenta desde el inicio de
 * la navegación (performance.now() de la página), así incluye el HTML, el JavaScript, el refresh de
 * la sesión y las llamadas a la API que la pantalla hace al abrir. No espera imágenes ni fuentes;
 * para eso se informa también el LCP.
 *
 * La especificación no fija el perfil de «3G» ni la CPU; se miden los perfiles de Chrome DevTools
 * con y sin CPU de teléfono (ver LEEME.md).
 */

interface PerfilRed {
  clave: string;
  nombre: string;
  /** Bytes por segundo. */
  bajada: number;
  subida: number;
  /** Milisegundos que se suman a cada solicitud. */
  latencia: number;
}

/** Perfiles de Chrome DevTools (NetworkManager): «Slow 4G» (el antiguo «Fast 3G») y «3G». */
const RED_3G_RAPIDO: PerfilRed = {
  clave: '3g-rapido',
  nombre: '3G rápido (1,44 Mbps, 562,5 ms)',
  bajada: (1.6 * 1_000_000 * 0.9) / 8,
  subida: (750 * 1000 * 0.9) / 8,
  latencia: 150 * 3.75,
};
const RED_3G: PerfilRed = {
  clave: '3g',
  nombre: '3G (400 kbps, 2 s)',
  bajada: (500 * 1000 * 0.8) / 8,
  subida: (500 * 1000 * 0.8) / 8,
  latencia: 400 * 5,
};

/** Red y CPU de cada medición. CPU 4 es 4 veces más lenta, como Lighthouse para un teléfono medio. */
interface Variante {
  red: PerfilRed;
  cpu: number;
}
const VARIANTES: Variante[] = [
  { red: RED_3G_RAPIDO, cpu: 1 },
  { red: RED_3G_RAPIDO, cpu: 4 },
  { red: RED_3G, cpu: 4 },
];
const nombreVariante = (v: Variante) => `${v.red.nombre}, CPU ×${v.cpu}`;
/**
 * T-86 (#445): filtros opcionales para medir solo una parte. `E2E_VARIANTES` con claves como
 * `3g-rapido-4,3g-4` (red y CPU) y `E2E_PANTALLAS` con rutas separadas por comas (`/rutas,/logros`).
 */
const claveVariante = (v: Variante) => `${v.red.clave}-${v.cpu}`;
const filtro = (nombre: string) =>
  process.env[nombre]
    ?.split(',')
    .map((v) => v.trim())
    .filter(Boolean);
const VARIANTES_ELEGIDAS = filtro('E2E_VARIANTES');
const PANTALLAS_ELEGIDAS = filtro('E2E_PANTALLAS');
/** T-86 (#445): con E2E_DETALLE=1 se guarda cada solicitud de cada carga (URL, tipo, bytes, tiempos). */
const DETALLE = process.env.E2E_DETALLE === '1';
const REPETICIONES = Number(process.env.E2E_REPETICIONES ?? 3);
const LIMITE_MS = 3000;
const DNI_NORMA = '45392423';
const CLAVE_NORMA = 'Planta2026';
/** Empresa Andina de la semilla (los casos CP crean otras con el mismo DNI). */
const RUC_ANDINA = '20512345671';

interface Pantalla {
  nombre: string;
  ruta: string;
  conSesion: boolean;
}

async function pantallas(): Promise<Pantalla[]> {
  const norma = await bd().usuario.findFirstOrThrow({
    where: { nro_documento: DNI_NORMA, empresa: { ruc: RUC_ANDINA } },
    select: { id: true, empresa_id: true },
  });
  const curso = async (codigo: string) =>
    (
      await bd().curso.findFirstOrThrow({
        where: { codigo, matriculas: { some: { usuario_id: norma.id } } },
        select: { id: true },
      })
    ).id;
  const rcp = await curso('RCP');
  const leccion = async (tipo: 'video' | 'texto') =>
    (
      await bd().leccion.findFirstOrThrow({
        where: { tipo, modulo: { curso_id: rcp } },
        orderBy: [{ modulo: { orden: 'asc' } }, { orden: 'asc' }],
        select: { id: true },
      })
    ).id;
  const enlace = await bd().enlaceActivacion.findFirstOrThrow({
    where: { empresa_id: norma.empresa_id ?? '' },
    select: { codigo: true },
  });
  return [
    { nombre: 'Activación (QR de la empresa)', ruta: `/a/${enlace.codigo}`, conSesion: false },
    { nombre: 'Ingresar', ruta: '/ingresar', conSesion: false },
    { nombre: 'Inicio', ruta: '/inicio', conSesion: true },
    { nombre: 'Mis cursos', ruta: '/mis-cursos', conSesion: true },
    // T-76 (#421): el catálogo con su filtro por duración y orden.
    { nombre: 'Catálogo', ruta: '/catalogo', conSesion: true },
    { nombre: 'Detalle del curso', ruta: `/cursos/${rcp}`, conSesion: true },
    {
      nombre: 'Reproductor (video)',
      ruta: `/cursos/${rcp}/lecciones/${await leccion('video')}`,
      conSesion: true,
    },
    {
      nombre: 'Reproductor (texto)',
      ruta: `/cursos/${rcp}/lecciones/${await leccion('texto')}`,
      conSesion: true,
    },
    { nombre: 'Evaluación', ruta: `/cursos/${await curso('INC')}/evaluacion`, conSesion: true },
    { nombre: 'Certificados', ruta: '/certificados', conSesion: true },
    // T-86 (#445): el resto de pantallas del trabajador (P-173).
    { nombre: 'Mis rutas', ruta: '/rutas', conSesion: true },
    { nombre: 'Logros', ruta: '/logros', conSesion: true },
    { nombre: 'Mi rendimiento', ruta: '/mi-rendimiento', conSesion: true },
    { nombre: 'Perfil', ruta: '/perfil', conSesion: true },
    { nombre: 'Comunidades', ruta: '/comunidades', conSesion: true },
  ];
}

interface Solicitud {
  url: string;
  tipo: string;
  bytes: number;
  /** Milisegundos desde el inicio de la navegación. */
  inicioMs: number;
  finMs: number;
}

interface Carga {
  listaMs: number;
  lcpMs: number | null;
  jsBytes: number;
  totalBytes: number;
  solicitudes: number;
  detalle?: Solicitud[];
}

/** Bytes transferidos por tipo de recurso, según Network.loadingFinished. */
function contarBytes(cdp: CDPSession): () => {
  js: number;
  total: number;
  solicitudes: number;
  detalle: Solicitud[];
} {
  const tipos = new Map<string, string>();
  const pedidas = new Map<string, { url: string; inicio: number }>();
  const detalle: Solicitud[] = [];
  let primera: number | null = null;
  let js = 0;
  let total = 0;
  let solicitudes = 0;
  cdp.on('Network.requestWillBeSent', (e) => {
    primera ??= e.timestamp;
    pedidas.set(e.requestId, { url: e.request.url, inicio: e.timestamp });
  });
  cdp.on('Network.responseReceived', (e) => tipos.set(e.requestId, e.type));
  cdp.on('Network.loadingFinished', (e) => {
    solicitudes += 1;
    total += e.encodedDataLength;
    if (tipos.get(e.requestId) === 'Script') js += e.encodedDataLength;
    const pedida = pedidas.get(e.requestId);
    if (pedida && primera !== null) {
      detalle.push({
        url: pedida.url.replace(/^https?:\/\/[^/]+/, ''),
        tipo: tipos.get(e.requestId) ?? '',
        bytes: e.encodedDataLength,
        inicioMs: Math.round((pedida.inicio - primera) * 1000),
        finMs: Math.round((e.timestamp - primera) * 1000),
      });
    }
  });
  return () => ({ js, total, solicitudes, detalle });
}

/**
 * T-86 (#445): con la CPU limitada, Chromium a veces devuelve vacío el valor de la espera
 * («Unexpected end of JSON input» en jsonValue). Esa carga se repite una vez en un contexto nuevo.
 */
async function cargar(browser: Browser, pantalla: Pantalla, variante: Variante): Promise<Carga> {
  try {
    return await cargarUnaVez(browser, pantalla, variante);
  } catch (e) {
    if (!(e instanceof Error) || !e.message.includes('Unexpected end of JSON input')) throw e;
    return cargarUnaVez(browser, pantalla, variante);
  }
}

async function cargarUnaVez(
  browser: Browser,
  pantalla: Pantalla,
  variante: Variante,
): Promise<Carga> {
  const perfil = variante.red;
  const contexto = await browser.newContext({
    viewport: { width: 360, height: 740 },
    locale: 'es-PE',
    timezoneId: 'America/Lima',
  });
  try {
    const page: Page = await contexto.newPage();
    if (pantalla.conSesion) {
      // El ingreso no se mide: deja la cookie del refresh, como después de /ingresar.
      const login = await page.request.post('/v1/auth/login', {
        data: { identificador: DNI_NORMA, clave: CLAVE_NORMA },
      });
      expect(login.status(), await login.text()).toBe(200);
    }
    const cdp = await contexto.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: perfil.latencia,
      downloadThroughput: perfil.bajada,
      uploadThroughput: perfil.subida,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: variante.cpu });
    const bytes = contarBytes(cdp);
    await page.goto(pantalla.ruta, { waitUntil: 'commit', timeout: 60_000 });
    const lista = await page.waitForFunction(
      () => {
        // El primer sondeo puede llegar antes que el <body>: el <head> trae guiones en línea (#400).
        const cargando = /Cargando/.test(
          document.querySelector<HTMLElement>('body')?.innerText ?? '',
        );
        const titulo = document.querySelector('h1, h2');
        const hidratado =
          titulo !== null && Object.keys(titulo).some((k) => k.startsWith('__reactFiber'));
        return hidratado && !cargando ? performance.now() : false;
      },
      undefined,
      { polling: 50, timeout: 60_000 },
    );
    const listaMs = (await lista.jsonValue()) as number;
    // Sin sesión válida la pantalla llevaría a /ingresar: la medición no valdría.
    if (pantalla.conSesion) expect(new URL(page.url()).pathname).toBe(pantalla.ruta);
    const lcpMs = await page.evaluate(
      () =>
        new Promise<number | null>((resolver) => {
          new PerformanceObserver((lista) => {
            const ultima = lista.getEntries().at(-1);
            resolver(ultima ? ultima.startTime : null);
          }).observe({ type: 'largest-contentful-paint', buffered: true });
          setTimeout(() => {
            resolver(null);
          }, 500);
        }),
    );
    const b = bytes();
    return {
      listaMs,
      lcpMs,
      jsBytes: b.js,
      totalBytes: b.total,
      solicitudes: b.solicitudes,
      ...(DETALLE ? { detalle: b.detalle } : {}),
    };
  } finally {
    await contexto.close();
  }
}

test('§11: pantallas del trabajador en menos de 3 s en 3G (T-66 #385)', async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'La red y la CPU se limitan con CDP, solo en Chromium.');
  test.setTimeout(30 * 60_000);
  const lista = (await pantallas()).filter(
    (p) =>
      !PANTALLAS_ELEGIDAS ||
      PANTALLAS_ELEGIDAS.includes(p.ruta) ||
      PANTALLAS_ELEGIDAS.includes(p.nombre),
  );
  const variantes = VARIANTES.filter(
    (v) => !VARIANTES_ELEGIDAS || VARIANTES_ELEGIDAS.includes(claveVariante(v)),
  );
  const filas: Record<string, string | number>[] = [];
  const resultado: Record<string, unknown>[] = [];
  for (const variante of variantes) {
    for (const pantalla of lista) {
      // Una carga previa sin medir calienta el servidor (compilación JIT, conexiones a la base).
      await cargar(browser, pantalla, { red: RED_3G_RAPIDO, cpu: 1 });
      const cargas: Carga[] = [];
      for (let i = 0; i < REPETICIONES; i++) cargas.push(await cargar(browser, pantalla, variante));
      const listaMs = mediana(cargas.map((c) => c.listaMs));
      const lcp = cargas.map((c) => c.lcpMs).filter((v): v is number => v !== null);
      const fila = {
        perfil: nombreVariante(variante),
        pantalla: pantalla.nombre,
        'lista (s)': (listaMs / 1000).toFixed(2),
        'LCP (s)': lcp.length > 0 ? (mediana(lcp) / 1000).toFixed(2) : '—',
        'JS (KB)': (mediana(cargas.map((c) => c.jsBytes)) / 1000).toFixed(1),
        'total (KB)': (mediana(cargas.map((c) => c.totalBytes)) / 1000).toFixed(1),
        solicitudes: mediana(cargas.map((c) => c.solicitudes)),
        cumple: listaMs < LIMITE_MS ? 'sí' : 'no',
      };
      filas.push(fila);
      resultado.push({
        red: variante.red.clave,
        cpu: variante.cpu,
        pantalla: pantalla.nombre,
        ruta: pantalla.ruta,
        cargas,
      });
      console.log(JSON.stringify(fila));
    }
  }
  mkdirSync(CARPETA_RESULTADOS, { recursive: true });
  writeFileSync(join(CARPETA_RESULTADOS, 'red-3g.json'), JSON.stringify(resultado, null, 2));
  writeFileSync(join(CARPETA_RESULTADOS, 'red-3g.md'), tablaMarkdown(filas));
  console.log(`\n${tablaMarkdown(filas)}`);
});
