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
  fallar(): void;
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
  const load = vi.fn(() => {
    error = null;
    tiempo = 0;
  });
  Object.defineProperties(elemento, {
    currentTime: { get: () => tiempo, set: (t: number) => (tiempo = t), configurable: true },
    duration: { get: () => 600, configurable: true },
    error: { get: () => error, configurable: true },
    paused: { get: () => true, configurable: true },
    load: { value: load, configurable: true },
  });
  return {
    elemento,
    load,
    fallar: () => {
      error = { code: ERROR_RED_VIDEO, message: '' } as MediaError;
      elemento.dispatchEvent(new Event('error'));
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

  it('al abrir la lección retoma lo guardado, como antes', () => {
    const v = montar(360);
    act(() => {
      v.elemento.dispatchEvent(new Event('loadedmetadata'));
    });
    expect(v.elemento.currentTime).toBe(360);
    expect(v.load).not.toHaveBeenCalled();
  });
});
