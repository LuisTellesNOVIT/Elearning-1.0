import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ControlVideo, ERROR_RED_VIDEO, ReproductorVideo } from './reproductor-video';

/**
 * CP-PRO-18 (RN-PRO-06, T-68 #402): tras unos 30 s sin señal el navegador deja el video con error de
 * red (MEDIA_ERR_NETWORK) y ya no lo vuelve a pedir. Al volver la conexión se recarga en el mismo
 * segundo. jsdom no reproduce medios: el estado del <video> se simula en cada prueba.
 */

const VIDEO: Parameters<typeof ReproductorVideo>[0]['video'] = {
  url: 'https://archivos.prueba.pe/altura.wav',
  hls: null,
  duracion_seg: 600,
  bytes: 4_800_044,
  subtitulos: [],
};

interface VideoSimulado {
  elemento: HTMLVideoElement;
  load: ReturnType<typeof vi.fn>;
  play: ReturnType<typeof vi.fn>;
  /** Error de red; el navegador además pausa el video. */
  fallar(): void;
  /** La persona le da reproducir o pausa. */
  reproducir(): void;
  pausar(): void;
}

let enLinea = true;

beforeEach(() => {
  enLinea = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => enLinea);
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

function montar(posicionInicial = 360, video = VIDEO): VideoSimulado {
  const { container } = render(
    <ReproductorVideo
      video={video}
      titulo="Línea de vida"
      posicionInicial={posicionInicial}
      completada={false}
      onAvance={() => undefined}
      onTiempo={() => undefined}
      control={createRef<ControlVideo>()}
    />,
  );
  const elemento = container.querySelector('video');
  if (!elemento) throw new Error('No se dibujó el <video>.');
  let tiempo = 0;
  let error: MediaError | null = null;
  let pausado = true;
  const load = vi.fn(() => {
    error = null;
    tiempo = 0;
    pausado = true;
  });
  const play = vi.fn(() => {
    pausado = false;
    return Promise.resolve();
  });
  Object.defineProperties(elemento, {
    currentTime: { get: () => tiempo, set: (t: number) => (tiempo = t), configurable: true },
    duration: { get: () => 600, configurable: true },
    error: { get: () => error, configurable: true },
    paused: { get: () => pausado, configurable: true },
    load: { value: load, configurable: true },
    play: { value: play, configurable: true },
  });
  const evento = (nombre: string) => {
    act(() => {
      elemento.dispatchEvent(new Event(nombre));
    });
  };
  return {
    elemento,
    load,
    play,
    fallar: () => {
      error = { code: ERROR_RED_VIDEO, message: '' } as MediaError;
      pausado = true;
      evento('pause');
      evento('error');
    },
    reproducir: () => {
      pausado = false;
      evento('play');
    },
    pausar: () => {
      pausado = true;
      evento('pause');
    },
  };
}

const cambiarRed = (online: boolean) => {
  act(() => {
    enLinea = online;
    window.dispatchEvent(new Event(online ? 'online' : 'offline'));
  });
};

describe('CP-PRO-18 · el video sigue al volver la conexión (RN-PRO-06)', () => {
  it('con error de red tras un corte, al volver la señal se recarga en el mismo segundo', () => {
    const v = montar();
    v.elemento.currentTime = 421;
    cambiarRed(false);
    v.fallar();
    // Sin señal no se intenta: fallaría igual.
    expect(v.load).not.toHaveBeenCalled();

    cambiarRed(true);
    expect(v.load).toHaveBeenCalledTimes(1);
    act(() => {
      v.elemento.dispatchEvent(new Event('loadedmetadata'));
    });
    expect(v.elemento.currentTime).toBe(421);
  });

  it('si el error llega después de volver la señal, también se recarga', () => {
    const v = montar();
    v.elemento.currentTime = 421;
    cambiarRed(false);
    cambiarRed(true);
    expect(v.load).not.toHaveBeenCalled();
    v.fallar();
    expect(v.load).toHaveBeenCalledTimes(1);
  });

  it('sin un corte de red, un error del video no se recarga una y otra vez', () => {
    const v = montar();
    v.fallar();
    v.fallar();
    expect(v.load).not.toHaveBeenCalled();

    // Tras un corte se recarga una sola vez, aunque el error se repita.
    cambiarRed(false);
    cambiarRed(true);
    v.fallar();
    v.fallar();
    expect(v.load).toHaveBeenCalledTimes(1);
  });

  it('si lo estaba viendo, tras recargar sigue reproduciendo desde el mismo segundo', () => {
    const v = montar();
    cambiarRed(false);
    cambiarRed(true);
    // Vuelve al segundo 60 y le da reproducir: recién ahí aparece el error de red.
    v.elemento.currentTime = 60;
    v.reproducir();
    v.fallar();
    expect(v.load).toHaveBeenCalledTimes(1);
    act(() => {
      v.elemento.dispatchEvent(new Event('loadedmetadata'));
    });
    expect(v.elemento.currentTime).toBe(60);
    expect(v.play).toHaveBeenCalledTimes(1);
  });

  it('si lo había pausado, tras recargar queda pausado', () => {
    const v = montar();
    v.reproducir();
    v.elemento.currentTime = 421;
    v.pausar();
    cambiarRed(false);
    v.fallar();
    cambiarRed(true);
    act(() => {
      v.elemento.dispatchEvent(new Event('loadedmetadata'));
    });
    expect(v.elemento.currentTime).toBe(421);
    expect(v.play).not.toHaveBeenCalled();
  });

  it('al abrir la lección retoma lo guardado, como antes', () => {
    const v = montar(360);
    act(() => {
      v.elemento.dispatchEvent(new Event('loadedmetadata'));
    });
    expect(v.elemento.currentTime).toBe(360);
    expect(v.load).not.toHaveBeenCalled();
  });
});

describe('T-153 · subtítulos sobre el video (CP-PRO-13)', () => {
  const vtt =
    'WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nApaga y bloquea.\n\n00:00:03.000 --> 00:00:05.500\nVerifica.\n';
  const conSubtitulos = {
    ...VIDEO,
    subtitulos: [{ idioma: 'es', etiqueta: 'Español', url: '/x.vtt', vtt, transcripcion: null }],
  };

  it('en español desde el inicio (T-165), cada línea en su momento, sin descargar nada', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const descargas = vi.spyOn(globalThis, 'fetch');
    const v = montar(0, conSubtitulos);
    const ir = (t: number) => {
      act(() => {
        v.elemento.currentTime = t;
        v.elemento.dispatchEvent(new Event('timeupdate'));
      });
    };
    expect(screen.getByRole<HTMLSelectElement>('combobox', { name: 'Subtítulos' }).value).toBe(
      'es',
    );
    await act(async () => Promise.resolve());
    ir(2);
    // Antes de reproducir, la portada queda sin texto encima.
    expect(screen.queryByTestId('subtitulo')).toBeNull();
    v.reproducir();
    expect((await screen.findByTestId('subtitulo')).textContent).toBe('Apaga y bloquea.');
    ir(3);
    expect(screen.getByTestId('subtitulo').textContent).toBe('Verifica.');
    ir(6);
    expect(screen.queryByTestId('subtitulo')).toBeNull();
    expect(descargas.mock.calls.filter(([url]) => url === '/x.vtt')).toHaveLength(0);
    expect(screen.queryByText(/No pudimos cargar los subtítulos/)).toBeNull();
  });

  it('T-163: si el archivo no llega, avisa en vez de no mostrar nada', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }));
    montar(0, {
      ...VIDEO,
      subtitulos: [
        { idioma: 'es', etiqueta: 'Español', url: '/x.vtt', vtt: null, transcripcion: null },
      ],
    });
    expect(await screen.findByText(/No pudimos cargar los subtítulos/)).toBeTruthy();
  });

  it('T-165: quien los desactiva o elige quechua lo conserva en el siguiente video', () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const es = { idioma: 'es', etiqueta: 'Español', url: '/x.vtt', vtt, transcripcion: null };
    const qu = { ...es, idioma: 'qu', etiqueta: 'Quechua' };
    const abrir = (subtitulos: (typeof es)[]) => {
      cleanup();
      montar(0, { ...VIDEO, subtitulos });
      return screen.getByRole<HTMLSelectElement>('combobox', { name: 'Subtítulos' });
    };
    fireEvent.change(abrir([es, qu]), { target: { value: '' } });
    expect(abrir([es]).value).toBe('');
    fireEvent.change(abrir([es, qu]), { target: { value: 'qu' } });
    expect(abrir([es, qu]).value).toBe('qu');
    // Un video sin quechua abre en español; uno sin español, desactivado.
    expect(abrir([es]).value).toBe('es');
    localStorage.clear();
    expect(abrir([qu]).value).toBe('');
  });
});

describe('T-154 · portada del video', () => {
  it('un video de muestra lleva su imagen; el que sube una empresa, su primer cuadro', () => {
    const muestra = montar(0, {
      ...VIDEO,
      url: 'https://web.prueba/videos-muestra/video-loto.mp4',
    });
    expect(muestra.elemento.getAttribute('poster')).toMatch(/videos-muestra\/video-loto\.jpg$/);
    cleanup();
    const propio = montar(0);
    expect(propio.elemento.getAttribute('poster')).toBeNull();
    expect(propio.elemento.getAttribute('src')).toMatch(/#t=0\.1$/);
    // El botón grande dice cuánto dura, reproduce y desaparece al empezar.
    fireEvent.click(screen.getByRole('button', { name: 'Ver el video · 10:00' }));
    expect(propio.play).toHaveBeenCalledTimes(1);
    propio.reproducir();
    expect(screen.queryByRole('button', { name: /Ver el video/ })).toBeNull();
  });

  it('estándar: cada video de NOVIT tiene portada, subtítulos y preguntas', () => {
    const raiz = resolve(import.meta.dirname, '../../../../../../../..');
    const videos = resolve(raiz, 'apps/web/public/videos-muestra');
    const nombres = readdirSync(videos).filter((f) => f.endsWith('.mp4'));
    expect(nombres.length).toBeGreaterThan(0);
    const faltan = nombres.flatMap((f) => {
      const n = f.replace('.mp4', '');
      return [
        resolve(videos, `${n}.jpg`),
        resolve(videos, `${n}.preguntas.json`),
        resolve(raiz, 'packages/db/muestras', `${n}.es.vtt`),
      ].filter((ruta) => !existsSync(ruta));
    });
    expect(faltan).toEqual([]);
  });
});
