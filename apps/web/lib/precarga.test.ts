/**
 * Bug #400 (§11, pantallas del trabajador en 3G): precarga de la sesión y de los datos iniciales.
 * El guion en línea se ejecuta aquí tal como sale en el HTML.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Espia = ReturnType<typeof vi.fn>;

const json = (estado: number, cuerpo: unknown) =>
  new Response(cuerpo === undefined ? '' : JSON.stringify(cuerpo), { status: estado });

const TOKENS = {
  access_token: 'token-norma',
  token_type: 'Bearer',
  expira_en: 900,
  debe_cambiar_password: false,
  portal: 'trabajador',
};
const PERFIL = { id: 'u1', nombres: 'Norma', portal: 'trabajador' };
const MATRICULAS = { datos: [], total: 0 };

/** API falsa: responde por método y ruta; lo que no está, 404. */
function api(respuestas: Record<string, () => Response>): Espia {
  const espia = vi.fn((entrada: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url;
    const r = respuestas[`${init?.method ?? 'GET'} ${url}`];
    return Promise.resolve(
      r ? r() : json(404, { error: { codigo: 'NO_ENCONTRADO', mensaje: 'x' } }),
    );
  });
  vi.stubGlobal('fetch', espia);
  return espia;
}

const API_NORMAL = {
  'POST /v1/auth/refresh': () => json(200, TOKENS),
  'GET /v1/me': () => json(200, PERFIL),
  'GET /v1/me/matriculas': () => json(200, MATRICULAS),
};

/** Ejecuta un guion en línea tal como lo haría el navegador al leer el HTML. */
function ejecutar(guion: string): void {
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- es el guion del HTML.
  new Function(guion)();
}

/** Carga los módulos de nuevo (estado limpio) y ejecuta el guion en línea como lo haría el HTML. */
async function cargar() {
  vi.resetModules();
  const precarga = await import('./precarga');
  const sesion = await import('./sesion');
  ejecutar(precarga.GUION_PRECARGA);
  const pedir = (rutas: string[], conSesion = true) => {
    ejecutar(precarga.guionPedir(rutas, conSesion));
  };
  return { precarga, sesion, pedir };
}

const llamadas = (espia: Espia) =>
  espia.mock.calls.map(
    ([url, init]) => `${(init as RequestInit | undefined)?.method} ${String(url)}`,
  );

beforeEach(() => {
  delete window.__novitPrecarga;
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('#400 precarga de la sesión y de los datos', () => {
  it('pide el refresh y, con su token, los GET de la pantalla en paralelo', async () => {
    const espia = api(API_NORMAL);
    const { pedir, sesion } = await cargar();
    pedir(['/me', '/me/matriculas']);
    await vi.waitFor(() => {
      expect(espia).toHaveBeenCalledTimes(3);
    });
    expect(llamadas(espia)).toEqual([
      'POST /v1/auth/refresh',
      'GET /v1/me',
      'GET /v1/me/matriculas',
    ]);
    const [, initMe] = espia.mock.calls[1] as [string, RequestInit];
    expect(initMe.credentials).toBe('same-origin');
    expect(initMe.headers).toEqual({ Authorization: 'Bearer token-norma' });

    // La pantalla toma lo precargado: ni el refresh ni los GET se vuelven a pedir.
    const vigente = await sesion.tokenVigente();
    expect(vigente?.token).toBe('token-norma');
    const me = await sesion.llamarApi('/me', { metodo: 'GET', token: 'token-norma' });
    const lista = await sesion.llamarApi('/me/matriculas', { metodo: 'GET', token: 'token-norma' });
    expect(me).toEqual({ ok: true, estado: 200, datos: PERFIL });
    expect(lista).toEqual({ ok: true, estado: 200, datos: MATRICULAS });
    expect(espia).toHaveBeenCalledTimes(3);
  });

  it('cada respuesta precargada se usa una sola vez; la siguiente va a la red', async () => {
    const espia = api(API_NORMAL);
    const { pedir, sesion } = await cargar();
    pedir(['/me']);
    await sesion.tokenVigente();
    await sesion.llamarApi('/me', { metodo: 'GET', token: 'token-norma' });
    expect(espia).toHaveBeenCalledTimes(2);
    await sesion.llamarApi('/me', { metodo: 'GET', token: 'token-norma' });
    expect(espia).toHaveBeenCalledTimes(3);
  });

  it('solo los GET usan la precarga: un POST a la misma ruta va a la red', async () => {
    api({ ...API_NORMAL, 'POST /v1/me/matriculas': () => json(201, { id: 'm1' }) });
    const { pedir, sesion } = await cargar();
    pedir(['/me/matriculas']);
    await sesion.tokenVigente();
    const r = await sesion.llamarApi('/me/matriculas', { token: 'token-norma', cuerpo: {} });
    expect(r).toEqual({ ok: true, estado: 201, datos: { id: 'm1' } });
  });

  it('sin sesión válida (refresh 401) no pide los datos y la pantalla va al login como antes', async () => {
    const espia = api({
      'POST /v1/auth/refresh': () =>
        json(401, { error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' } }),
    });
    const { pedir, sesion } = await cargar();
    pedir(['/me', '/me/matriculas']);
    expect(await sesion.tokenVigente()).toBeNull();
    // Sin Web Locks se reintenta una vez, como lib/sesion.ts (#143, B3); los GET no se piden.
    expect(llamadas(espia)).toEqual(['POST /v1/auth/refresh', 'POST /v1/auth/refresh']);
    expect(sesion.sesionSinRed()).toBe(false);
  });

  it('sin red no pide nada (HU-T13): la pantalla abre lo descargado como antes', async () => {
    const espia = api(API_NORMAL);
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    const { pedir, sesion } = await cargar();
    pedir(['/me']);
    expect(espia).not.toHaveBeenCalled();
    expect(await sesion.tokenVigente()).toBeNull();
    expect(sesion.sesionSinRed()).toBe(true);
    vi.restoreAllMocks();
  });

  it('si la red falla durante el refresh precargado, la sesión queda «sin red» como antes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const { pedir, sesion } = await cargar();
    pedir(['/me']);
    expect(await sesion.tokenVigente()).toBeNull();
    expect(sesion.sesionSinRed()).toBe(true);
  });

  it('CP-PRO-24: con un cierre de sesión pendiente no rota el refresh; lo cierra la pantalla', async () => {
    const espia = api(API_NORMAL);
    const { pedir } = await cargar();
    const { anotarCierrePendiente } = await import('./descargas');
    anotarCierrePendiente();
    pedir(['/me']);
    expect(espia).not.toHaveBeenCalled();
  });

  it('usa el mismo candado entre pestañas que lib/sesion.ts (Web Locks, #143 B3)', async () => {
    const espia = api(API_NORMAL);
    const request = vi.fn((_nombre: string, fn: () => Promise<unknown>) => fn());
    vi.stubGlobal('navigator', { onLine: true, locks: { request } });
    const { pedir, sesion } = await cargar();
    pedir(['/me']);
    await sesion.tokenVigente();
    expect(request).toHaveBeenCalledWith('novit-refresh', expect.any(Function));
    expect(llamadas(espia)[0]).toBe('POST /v1/auth/refresh');
  });

  it('las rutas públicas (activación) se piden sin refresh y sin token', async () => {
    const espia = api({
      'GET /v1/public/activacion/ANDINA?o=qr': () => json(200, { empresa: 'Andina' }),
    });
    const { pedir, sesion, precarga } = await cargar();
    pedir(['/public/activacion/ANDINA?o=qr'], false);
    expect(window.__novitPrecarga?.sesion).toBeNull();
    // Con token no la toma (no es la misma solicitud).
    expect(precarga.tomarPrecarga('/public/activacion/ANDINA?o=qr', 'token-norma')).toBeNull();
    pedir(['/public/activacion/ANDINA?o=qr'], false);
    const r = await sesion.llamarApi('/public/activacion/ANDINA?o=qr', { metodo: 'GET' });
    expect(r).toEqual({ ok: true, estado: 200, datos: { empresa: 'Andina' } });
    expect(llamadas(espia)).toEqual([
      'GET /v1/public/activacion/ANDINA?o=qr',
      'GET /v1/public/activacion/ANDINA?o=qr',
    ]);
    const [, init] = espia.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({});
  });

  it('una respuesta precargada vencida no se usa: se vuelve a pedir', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const espia = api(API_NORMAL);
    const { pedir, sesion, precarga } = await cargar();
    pedir(['/me']);
    await sesion.tokenVigente();
    vi.setSystemTime(Date.now() + precarga.VIGENCIA_PRECARGA_MS + 1);
    await sesion.llamarApi('/me', { metodo: 'GET', token: 'token-norma' });
    expect(llamadas(espia)).toEqual(['POST /v1/auth/refresh', 'GET /v1/me', 'GET /v1/me']);
  });

  it('RN-PRO-06: con avance pendiente se descarta lo precargado y se pide de nuevo', async () => {
    const espia = api(API_NORMAL);
    const { pedir, sesion, precarga } = await cargar();
    pedir(['/me/matriculas']);
    await sesion.tokenVigente();
    precarga.descartarPrecargas();
    await sesion.llamarApi('/me/matriculas', { metodo: 'GET', token: 'token-norma' });
    expect(llamadas(espia)).toEqual([
      'POST /v1/auth/refresh',
      'GET /v1/me/matriculas',
      'GET /v1/me/matriculas',
    ]);
  });

  it('el token de acceso vence contando desde que llegó el refresh precargado', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const espia = api(API_NORMAL);
    const { pedir, sesion } = await cargar();
    pedir(['/me']);
    await vi.waitFor(() => {
      expect(espia).toHaveBeenCalledTimes(2);
    });
    // La pantalla toma la sesión 10 s después: el token vence 10 s antes que si se pidiera ahora.
    vi.setSystemTime(Date.now() + 10_000);
    await sesion.tokenVigente();
    vi.setSystemTime(Date.now() + (TOKENS.expira_en - 30 - 10) * 1000 + 1);
    await sesion.tokenVigente();
    expect(llamadas(espia).filter((l) => l === 'POST /v1/auth/refresh')).toHaveLength(2);
  });

  it('precarga la solicitud que depende de otra (evaluación con el id de la matrícula)', async () => {
    const espia = api({
      ...API_NORMAL,
      'GET /v1/cursos/c1': () => json(200, { id: 'c1', mi_matricula: { id: 'm/1' } }),
      'GET /v1/matriculas/m%2F1/evaluacion': () => json(200, { intentos_usados: 0 }),
    });
    const { sesion, precarga } = await cargar();
    ejecutar(
      precarga.guionPedir(
        [
          {
            ruta: '/cursos/c1',
            siguiente: { campo: 'mi_matricula.id', plantilla: '/matriculas/__valor__/evaluacion' },
          },
        ],
        true,
      ),
    );
    await sesion.tokenVigente();
    const curso = await sesion.llamarApi<{ mi_matricula: { id: string } }>('/cursos/c1', {
      metodo: 'GET',
      token: 'token-norma',
    });
    expect(curso.ok).toBe(true);
    const evaluacion = await sesion.llamarApi('/matriculas/m%2F1/evaluacion', {
      metodo: 'GET',
      token: 'token-norma',
    });
    expect(evaluacion).toEqual({ ok: true, estado: 200, datos: { intentos_usados: 0 } });
    expect(llamadas(espia)).toEqual([
      'POST /v1/auth/refresh',
      'GET /v1/cursos/c1',
      'GET /v1/matriculas/m%2F1/evaluacion',
    ]);
  });

  it('T-86 (#445, P-173): Comunidades precarga las publicaciones de la primera comunidad', async () => {
    const { rutaPublicaciones, RUTA_COMUNIDADES, RUTA_RANKING } = await import('./comunidades');
    const feed = (n: number) => ({ datos: [], total: n });
    const espia = api({
      ...API_NORMAL,
      'GET /v1/comunidades': () => json(200, { datos: [{ id: 'k/1' }, { id: 'k2' }] }),
      'GET /v1/comunidades/ranking': () => json(200, { datos: [] }),
      'GET /v1/comunidades/k%2F1/publicaciones?por_pagina=50': () => json(200, feed(1)),
      'GET /v1/comunidades/k%2F1/publicaciones?por_pagina=50&tipo=evento': () => json(200, feed(2)),
      'GET /v1/comunidades/k%2F1/publicaciones?por_pagina=50&sin_responder=true': () =>
        json(200, feed(3)),
    });
    const { sesion, precarga } = await cargar();
    const filtros = [{}, { tipo: 'evento' as const }, { sin_responder: true }];
    ejecutar(
      precarga.guionPedir(
        [
          {
            ruta: RUTA_COMUNIDADES,
            siguiente: {
              campo: 'datos.0.id',
              plantilla: filtros.map((f) => rutaPublicaciones(precarga.VALOR_PRECARGA, f)),
            },
          },
          RUTA_RANKING,
        ],
        true,
        'comunidad',
      ),
    );
    await sesion.tokenVigente();
    await sesion.llamarApi(RUTA_COMUNIDADES, { metodo: 'GET', token: 'token-norma' });
    // La pantalla pide las mismas rutas (lib/comunidades.ts) y toma lo precargado.
    const respuestas = await Promise.all(
      filtros.map((f) =>
        sesion.llamarApi(rutaPublicaciones('k/1', f), { metodo: 'GET', token: 'token-norma' }),
      ),
    );
    expect(respuestas.map((r) => (r.ok ? (r.datos as { total: number }).total : null))).toEqual([
      1, 2, 3,
    ]);
    await sesion.llamarApi(RUTA_RANKING, { metodo: 'GET', token: 'token-norma' });
    expect(llamadas(espia)).toEqual([
      'POST /v1/auth/refresh',
      'GET /v1/comunidades',
      'GET /v1/comunidades/ranking',
      'GET /v1/comunidades/k%2F1/publicaciones?por_pagina=50',
      'GET /v1/comunidades/k%2F1/publicaciones?por_pagina=50&tipo=evento',
      'GET /v1/comunidades/k%2F1/publicaciones?por_pagina=50&sin_responder=true',
    ]);
  });

  it('T-115 (#523): al ingresar pide a la vez el perfil, Inicio y su columna, sin refresh ni pedidos repetidos', async () => {
    const espia = api({
      ...API_NORMAL,
      'GET /v1/me/inicio': () => json(200, { pendientes: [] }),
      'GET /v1/me/logros': () => json(200, {}),
      'GET /v1/me/rutas': () => json(200, { datos: [], total: 0 }),
      'GET /v1/me/encuestas/pendientes': () => json(200, { datos: [] }),
      'GET /v1/comunidades': () =>
        json(200, {
          datos: [
            { id: 'k1', nombre: 'A', estado: 'activa' },
            { id: 'k2', nombre: 'B', estado: 'activa' },
          ],
        }),
      ...Object.fromEntries(
        ['k1', 'k2'].flatMap((k) =>
          ['por_pagina=3', 'por_pagina=20&tipo=evento'].map((q) => [
            `GET /v1/comunidades/${k}/publicaciones?${q}`,
            () => json(200, { comunidad: { id: k, nombre: k }, datos: [], total: 0 }),
          ]),
        ),
      ),
    });
    const { sesion } = await cargar();
    const { prepararEntrada } = await import('./entrada');
    const inicio = await import('./inicio');
    const { misLogros } = await import('./logros');
    const tokens = { ...TOKENS, token_type: 'Bearer' as const, portal: 'trabajador' as const };
    sesion.guardarTokens(tokens);
    expect(prepararEntrada(tokens)).toBe('/inicio');
    await Promise.resolve();
    // Los seis salen antes de que llegue ninguna respuesta (T-159, #598: la ruta y las encuestas).
    expect(llamadas(espia)).toEqual([
      'GET /v1/me',
      'GET /v1/me/inicio',
      'GET /v1/comunidades',
      'GET /v1/me/logros',
      'GET /v1/me/rutas',
      'GET /v1/me/encuestas/pendientes',
    ]);
    expect((await sesion.llamarApi('/me', { metodo: 'GET', token: 'token-norma' })).ok).toBe(true);
    expect((await inicio.datosInicio()).ok).toBe(true);
    expect((await inicio.datosComunidadesInicio()).ok).toBe(true);
    expect((await misLogros()).ok).toBe(true);
    // La pantalla tomó lo adelantado: 6 pedidos y 2 por cada comunidad, ninguno repetido.
    expect(espia).toHaveBeenCalledTimes(10);
    expect(new Set(llamadas(espia)).size).toBe(10);
  });

  it('T-115 (#523): con la contraseña por cambiar no adelanta datos', async () => {
    const espia = api(API_NORMAL);
    await cargar();
    const { prepararEntrada } = await import('./entrada');
    expect(
      prepararEntrada({
        ...TOKENS,
        token_type: 'Bearer',
        portal: 'trabajador',
        debe_cambiar_password: true,
      }),
    ).toBe('/cambiar-contrasena');
    await Promise.resolve();
    expect(espia).not.toHaveBeenCalled();
  });

  it('T-97 (#482, P-173): una ruta con prioridad baja se pide con priority low; las demás, sin cambio', async () => {
    const { RUTA_COMUNIDADES, RUTA_RANKING } = await import('./comunidades');
    const espia = api({
      ...API_NORMAL,
      'GET /v1/comunidades': () => json(200, { datos: [] }),
      'GET /v1/comunidades/ranking': () => json(200, { datos: [{ puesto: 1 }] }),
    });
    const { sesion, precarga } = await cargar();
    ejecutar(
      precarga.guionPedir([RUTA_COMUNIDADES, { ruta: RUTA_RANKING, prioridad: 'baja' }], true),
    );
    await sesion.tokenVigente();
    // La pantalla toma lo precargado igual que antes.
    const ranking = await sesion.llamarApi(RUTA_RANKING, { metodo: 'GET', token: 'token-norma' });
    expect(ranking.ok && ranking.datos).toEqual({ datos: [{ puesto: 1 }] });
    const prioridad = (url: string) =>
      (espia.mock.calls.find(([u]) => String(u) === url)?.[1] as { priority?: string }).priority;
    expect(prioridad('/v1/comunidades/ranking')).toBe('low');
    expect(prioridad('/v1/comunidades')).toBeUndefined();
    expect(prioridad('/v1/auth/refresh')).toBeUndefined();
    expect(llamadas(espia)).toEqual([
      'POST /v1/auth/refresh',
      'GET /v1/comunidades',
      'GET /v1/comunidades/ranking',
    ]);
  });

  it('T-86 (#445): con el parámetro de la campana (?comunidad=) no precarga nada de esa llamada', async () => {
    const espia = api(API_NORMAL);
    window.history.replaceState(null, '', '/comunidades?comunidad=k2&publicacion=p1');
    try {
      const { precarga } = await cargar();
      ejecutar(precarga.guionPedir(['/me'], true, 'comunidad'));
      await new Promise((listo) => setTimeout(listo, 20));
      expect(espia).not.toHaveBeenCalled();
      expect(window.__novitPrecarga?.rutas['/me']).toBeUndefined();
    } finally {
      window.history.replaceState(null, '', '/');
    }
  });

  it('T-86 (#445): solo acepta un nombre de parámetro simple (no se puede inyectar código)', async () => {
    const { precarga } = await cargar();
    expect(() => precarga.guionPedir(['/me'], true, 'a=/.test(x)||alert(1)||/')).toThrow();
    expect(precarga.guionPedir(['/me'], true, 'comunidad')).toMatch(
      /^if\(!\/\[\?&\]comunidad=\/\.test\(location\.search\)\)\{/,
    );
  });

  it('sin matrícula en la respuesta no pide la solicitud dependiente', async () => {
    const espia = api({
      ...API_NORMAL,
      'GET /v1/cursos/c1': () => json(200, { id: 'c1', mi_matricula: null }),
    });
    const { sesion, precarga } = await cargar();
    ejecutar(
      precarga.guionPedir(
        [
          {
            ruta: '/cursos/c1',
            siguiente: { campo: 'mi_matricula.id', plantilla: '/matriculas/__valor__/evaluacion' },
          },
        ],
        true,
      ),
    );
    await sesion.tokenVigente();
    await sesion.llamarApi('/cursos/c1', { metodo: 'GET', token: 'token-norma' });
    expect(llamadas(espia)).toEqual(['POST /v1/auth/refresh', 'GET /v1/cursos/c1']);
  });

  it('lo precargado con el token de una sesión no se entrega a otra sesión', async () => {
    const espia = api(API_NORMAL);
    const { pedir, sesion } = await cargar();
    pedir(['/me', '/me/matriculas']);
    await sesion.tokenVigente();
    // Otra persona ingresa sin recargar la página: su GET va a la red con su propio token.
    const r = await sesion.llamarApi('/me/matriculas', { metodo: 'GET', token: 'token-de-otra' });
    expect(r.ok).toBe(true);
    expect(llamadas(espia)).toEqual([
      'POST /v1/auth/refresh',
      'GET /v1/me',
      'GET /v1/me/matriculas',
      'GET /v1/me/matriculas',
    ]);
    const [, init] = espia.mock.calls[3] as [string, RequestInit];
    expect(init.headers).toEqual({ Authorization: 'Bearer token-de-otra' });
  });

  it('al cerrar sesión se descarta lo precargado que nadie tomó', async () => {
    api({ ...API_NORMAL, 'POST /v1/auth/logout': () => json(204, undefined) });
    const { pedir, sesion } = await cargar();
    pedir(['/me', '/me/matriculas']);
    await sesion.tokenVigente();
    await sesion.cerrarSesion();
    expect(window.__novitPrecarga?.rutas).toEqual({});
  });

  it('esperarPrecargas termina cuando llegan todas, también la dependiente', async () => {
    let soltar: (r: Response) => void = () => undefined;
    api({
      ...API_NORMAL,
      'GET /v1/cursos/c1': () => json(200, { mi_matricula: { id: 'm1' } }),
      'GET /v1/matriculas/m1/evaluacion': () => json(200, {}),
    });
    const espia = vi.mocked(fetch);
    const original = espia.getMockImplementation();
    espia.mockImplementation((entrada, init) =>
      (typeof entrada === 'string' ? entrada : '').endsWith('/evaluacion')
        ? new Promise<Response>((listo) => {
            soltar = listo;
          })
        : (original as typeof fetch)(entrada, init),
    );
    const { precarga } = await cargar();
    ejecutar(
      precarga.guionPedir(
        [
          {
            ruta: '/cursos/c1',
            siguiente: { campo: 'mi_matricula.id', plantilla: '/matriculas/__valor__/evaluacion' },
          },
        ],
        true,
      ),
    );
    let listo = false;
    const espera = precarga.esperarPrecargas().then(() => {
      listo = true;
    });
    await vi.waitFor(() => {
      expect(llamadas(espia)).toContain('GET /v1/matriculas/m1/evaluacion');
    });
    expect(listo).toBe(false);
    soltar(json(200, {}));
    await espera;
    expect(listo).toBe(true);
  });

  it('esperarPrecargas no espera más que el límite', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    const { pedir, precarga } = await cargar();
    pedir(['/me']);
    const inicio = Date.now();
    await precarga.esperarPrecargas(50);
    expect(Date.now() - inicio).toBeLessThan(1000);
  });

  it('un id de la URL no puede cerrar la etiqueta <script> del guion', async () => {
    const { guionPedir } = await import('./precarga');
    const guion = guionPedir(['/cursos/</script><script>alert(1)</script>'], true);
    expect(guion).not.toContain('<');
    expect(guion).not.toContain('>');
    const espia = api({});
    const { pedir } = await cargar();
    pedir(['//otro-sitio.test/robar', 'sin-barra']);
    expect(espia).not.toHaveBeenCalledWith(
      expect.stringContaining('otro-sitio'),
      expect.anything(),
    );
    await vi.waitFor(() => {
      expect(llamadas(espia)).toEqual(['POST /v1/auth/refresh']);
    });
  });
});

describe('T-89 (#465, P-173): pedir() de Mi perfil también toma lo precargado', () => {
  it('el resumen y las preferencias del trabajador no se piden dos veces', async () => {
    const LOGROS = { puntos: 10 };
    const espia = api({
      ...API_NORMAL,
      'GET /v1/me/logros': () => json(200, LOGROS),
      'GET /v1/me/preferencias': () =>
        json(403, { error: { codigo: 'SIN_PERMISO', mensaje: 'No.' } }),
    });
    const { pedir } = await cargar();
    pedir(['/me/logros', '/me/preferencias']);
    await vi.waitFor(() => {
      expect(espia).toHaveBeenCalledTimes(3);
    });
    const api2 = await import('../app/admin/usuarios/api');
    expect(await api2.pedir('/me/logros')).toEqual(LOGROS);
    await expect(api2.pedir('/me/preferencias')).rejects.toMatchObject({
      estado: 403,
      codigo: 'SIN_PERMISO',
    });
    expect(espia).toHaveBeenCalledTimes(3);
    // La segunda vez va a la red, y un POST nunca usa lo precargado.
    expect(await api2.pedir('/me/logros')).toEqual(LOGROS);
    expect(espia).toHaveBeenCalledTimes(4);
  });
});
