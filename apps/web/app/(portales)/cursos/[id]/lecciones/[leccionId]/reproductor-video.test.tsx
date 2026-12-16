import { act, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ControlVideo, ERROR_RED_VIDEO, ReproductorVideo } from './reproductor-video';

/**
 * CP-PRO-18 (RN-PRO-06, T-68 #402): tras unos 30 s sin señal el navegador deja el video con error de
 * red (MEDIA_ERR_NETWORK) y ya no lo vuelve a pedir. Al volver la conexión se recarga en el mismo
 * segundo. jsdom no reproduce medios: el estado del <video> se simula en cada prueba.
 */

const VIDEO = {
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
  vi.restoreAllMocks();
});

function montar(posicionInicial = 360): VideoSimulado {
  const { container } = render(
    <ReproductorVideo
      video={VIDEO}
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
