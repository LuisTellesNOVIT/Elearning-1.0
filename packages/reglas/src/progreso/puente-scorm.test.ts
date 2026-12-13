import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  CANAL_SCORM,
  codigoEntornoScorm,
  type ConfigMarcoScorm,
  urlMarcoScorm,
  validarMensajeScorm,
} from './puente-scorm.js';
import { type EstadoScorm, fuenteSesionScorm, SesionScorm } from './scorm-runtime.js';

// T-19 (#184), hallazgo A1 de #94: el entorno SCORM que se inyecta en el contenido aislado y la
// validación de sus mensajes en el reproductor (RN-SEG-08, RN-CUR-10, CP-PRO-08 a 10).

const alumno = { id: 'u-1', nombre: 'Quispe, Norma' };
const ORIGEN = 'https://escuela.feseguros.pe';

interface Mensaje {
  mensaje: unknown;
  origen: string;
}

const URL_CONTENIDO = '/v1/scorm-contenido/p/1/f/index.html';
const marco = (c: ConfigMarcoScorm) => urlMarcoScorm(URL_CONTENIDO, c);

/** Ventana del contenido simulada, con el entorno evaluado como lo haría el navegador. */
function contenido(url: string, conPadre = true) {
  const enviados: Mensaje[] = [];
  const oyentes: Record<string, (() => void)[]> = {};
  const location = {
    hash: /#.*$/.exec(url)?.[0] ?? '',
    replace(destino: string) {
      location.hash = destino === '#' ? '' : destino;
    },
  };
  const ventana: Record<string, unknown> = {
    location,
    addEventListener: (evento: string, fn: () => void) => {
      (oyentes[evento] ??= []).push(fn);
    },
  };
  ventana.window = ventana;
  ventana.parent = conPadre
    ? {
        postMessage: (mensaje: unknown, origen: string) => {
          // Lo que cruza postMessage es una copia estructurada.
          enviados.push({ mensaje: structuredClone(mensaje), origen });
        },
      }
    : ventana;
  runInNewContext(codigoEntornoScorm(), ventana);
  return {
    ventana,
    enviados,
    disparar: (evento: string) => {
      for (const fn of oyentes[evento] ?? []) fn();
    },
    api: (clave: 'API' | 'API_1484_11') =>
      ventana[clave] as Record<string, (...a: string[]) => string> | undefined,
  };
}

const config = (version: '1.2' | '2004', estado: EstadoScorm | null = null): ConfigMarcoScorm => ({
  version,
  estado,
  alumno,
  origen: ORIGEN,
});

describe('T-19 · Entorno SCORM inyectado en el contenido aislado', () => {
  it('la SesionScorm serializada se comporta igual que la original (1.2 y 2004)', () => {
    const Serializada = runInNewContext(
      `${fuenteSesionScorm()}\nSesionScorm`,
      {},
    ) as typeof SesionScorm;
    const pasos12: [string, ...string[]][] = [
      ['LMSGetValue', 'cmi.core.lesson_location'],
      ['LMSInitialize', ''],
      ['LMSInitialize', ''],
      ['LMSGetLastError'],
      ['LMSGetValue', 'cmi.core.entry'],
      ['LMSGetValue', 'cmi.core.student_name'],
      ['LMSSetValue', 'cmi.core.lesson_location', 'p-3'],
      ['LMSSetValue', 'cmi.core.lesson_status', 'not attempted'],
      ['LMSGetLastError'],
      ['LMSSetValue', 'cmi.core.score.raw', '87.5'],
      ['LMSSetValue', 'cmi.core.session_time', '0000:02:10.50'],
      ['LMSGetValue', 'cmi.core.session_time'],
      ['LMSGetDiagnostic', ''],
      ['LMSSetValue', 'cmi.suspend_data', 'x'.repeat(4097)],
      ['LMSSetValue', 'cmi.core.lesson_status', 'passed'],
      ['LMSCommit', ''],
      ['LMSFinish', ''],
      ['LMSGetValue', 'cmi.core.lesson_status'],
    ];
    const pasos2004: [string, ...string[]][] = [
      ['Initialize', ''],
      ['GetValue', 'cmi._version'],
      ['SetValue', 'cmi.location', 'diapositiva-7'],
      ['SetValue', 'cmi.completion_status', 'incomplete'],
      ['SetValue', 'cmi.success_status', 'aprobado'],
      ['GetLastError'],
      ['GetErrorString', '406'],
      ['SetValue', 'cmi.score.scaled', '0.8'],
      ['SetValue', 'cmi.session_time', 'PT1H2M3.5S'],
      ['SetValue', 'cmi.exit', 'suspend'],
      ['GetValue', 'cmi.total_time'],
      ['Commit', ''],
      ['Terminate', ''],
      ['GetValue', 'cmi.location'],
    ];
    const inicial: EstadoScorm = {
      lesson_location: 'p-1',
      suspend_data: 'a=1',
      completion_status: 'incomplete',
      success_status: null,
      score_raw: null,
      total_time: 'PT10M',
    };
    for (const [version, pasos] of [
      ['1.2', pasos12],
      ['2004', pasos2004],
    ] as const) {
      for (const estado of [null, inicial]) {
        const correr = (Clase: typeof SesionScorm) => {
          const guardados: EstadoScorm[] = [];
          const s = new Clase(version, estado, alumno, (e) => guardados.push(e));
          const api = version === '1.2' ? s.api12() : s.api2004();
          const salidas = pasos.map(([fn, ...args]) => api[fn]?.(...args));
          return { salidas, guardados, datos: s.datos, iniciada: s.iniciada };
        };
        expect(JSON.stringify(correr(Serializada))).toBe(JSON.stringify(correr(SesionScorm)));
      }
    }
  });

  it('CP-PRO-08 y 10: instala window.API (1.2) en el marco del reproductor y avisa cada cambio y Commit', () => {
    const c = contenido(marco(config('1.2')));
    expect(c.api('API_1484_11')).toBeUndefined();
    const api = c.api('API');
    expect(api?.LMSInitialize?.('')).toBe('true');
    expect(api?.LMSGetValue?.('cmi.core.student_name')).toBe('Quispe, Norma');
    expect(api?.LMSSetValue?.('cmi.core.lesson_location', 'mitad')).toBe('true');
    expect(api?.LMSSetValue?.('cmi.core.lesson_location', 'x'.repeat(256))).toBe('false');
    expect(api?.LMSCommit?.('')).toBe('true');
    expect(c.enviados.map((e) => (e.mensaje as { tipo: string }).tipo)).toEqual([
      'cambio',
      'cambio',
      'guardar',
    ]);
    expect(c.enviados.every((e) => e.origen === ORIGEN)).toBe(true);
    const ultimo = validarMensajeScorm(c.enviados.at(-1)?.mensaje);
    expect(ultimo).toMatchObject({
      canal: CANAL_SCORM,
      tipo: 'guardar',
      estado: { lesson_location: 'mitad', completion_status: 'not attempted' },
    });
  });

  it('CP-PRO-09: retoma con el estado que llega en el fragmento y lo quita antes de que corra el paquete', () => {
    const guardado: EstadoScorm = {
      lesson_location: 'mitad',
      suspend_data: 'pantalla=5',
      completion_status: 'incomplete',
      success_status: null,
      score_raw: null,
      total_time: 'PT1M',
    };
    const c = contenido(marco(config('2004', guardado)));
    const api = c.api('API_1484_11');
    expect(c.api('API')).toBeUndefined();
    expect(api?.Initialize?.('')).toBe('true');
    expect(api?.GetValue?.('cmi.entry')).toBe('resume');
    expect(api?.GetValue?.('cmi.location')).toBe('mitad');
    expect(api?.GetValue?.('cmi.suspend_data')).toBe('pantalla=5');
    expect((c.ventana.location as { hash: string }).hash).toBe('');
  });

  it('al salir de la página avisa el último estado si el paquete se inició', () => {
    const sinIniciar = contenido(marco(config('1.2')));
    sinIniciar.disparar('pagehide');
    expect(sinIniciar.enviados).toEqual([]);
    const c = contenido(marco(config('1.2')));
    c.api('API')?.LMSInitialize?.('');
    c.api('API')?.LMSSetValue?.('cmi.core.session_time', '0000:00:30.00');
    c.disparar('pagehide');
    expect(validarMensajeScorm(c.enviados.at(-1)?.mensaje)?.estado.total_time).toBe('PT30S');
  });

  it('no instala nada en una página suelta, en un marco ajeno ni con una configuración dañada', () => {
    expect(contenido(URL_CONTENIDO).api('API')).toBeUndefined();
    expect(contenido(`${URL_CONTENIDO}#/leccion/2`).api('API')).toBeUndefined();
    expect(contenido(`${URL_CONTENIDO}#novit-scorm={no es json`).api('API')).toBeUndefined();
    expect(contenido(`${URL_CONTENIDO}#novit-scorm=%E0%A4%A`).api('API')).toBeUndefined();
    expect(contenido(`${URL_CONTENIDO}#novit-scorm=null`).api('API')).toBeUndefined();
    expect(
      contenido(marco({ ...config('1.2'), version: '3' as '1.2' })).api('API'),
    ).toBeUndefined();
    expect(contenido(marco(config('1.2')), false).api('API')).toBeUndefined();
  });

  it('el código es un script clásico que no exporta nada ni toca el ámbito global salvo la API', () => {
    const codigo = codigoEntornoScorm();
    expect(codigo).not.toMatch(/\bexport\b|\bimport\b/);
    const c = contenido(marco(config('1.2')));
    expect(Object.keys(c.ventana).sort()).toEqual(
      ['API', 'addEventListener', 'location', 'parent', 'window'].sort(),
    );
  });
});

describe('T-19 · El reproductor valida cada mensaje del contenido', () => {
  const estado: EstadoScorm = {
    lesson_location: 'mitad',
    suspend_data: null,
    completion_status: 'completed',
    success_status: 'passed',
    score_raw: 100,
    total_time: 'PT2M',
  };
  const valido = { canal: CANAL_SCORM, tipo: 'guardar', estado };

  it('acepta solo { canal, tipo, estado } con los valores y límites del modelo', () => {
    expect(validarMensajeScorm(valido)).toEqual(valido);
    expect(validarMensajeScorm({ ...valido, tipo: 'cambio' })?.tipo).toBe('cambio');
    const malos: unknown[] = [
      null,
      'guardar',
      [],
      { ...valido, canal: 'otro' },
      { ...valido, tipo: 'token' },
      { ...valido, extra: 1 },
      { canal: CANAL_SCORM, tipo: 'guardar' },
      { ...valido, estado: { ...estado, token: 'x' } },
      { ...valido, estado: { ...estado, completion_status: 'aprobado' } },
      { ...valido, estado: { ...estado, success_status: 'completed' } },
      { ...valido, estado: { ...estado, lesson_location: 'x'.repeat(1001) } },
      { ...valido, estado: { ...estado, suspend_data: 'x'.repeat(64_001) } },
      { ...valido, estado: { ...estado, score_raw: '100' } },
      { ...valido, estado: { ...estado, score_raw: Number.POSITIVE_INFINITY } },
      { ...valido, estado: { ...estado, score_raw: 100_000 } },
      { ...valido, estado: { ...estado, total_time: 'mucho' } },
      { ...valido, estado: { ...estado, total_time: 3 } },
    ];
    for (const m of malos) expect(validarMensajeScorm(m), JSON.stringify(m)).toBeNull();
  });
});
