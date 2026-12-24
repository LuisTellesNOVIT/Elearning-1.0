import { act, fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PreguntaVideo } from './preguntas-video';
import { type ControlVideo, ReproductorVideo } from './reproductor-video';

/** T-124: preguntas dentro del video y sus marcas en la línea de tiempo. jsdom no reproduce medios. */

const PREGUNTAS: PreguntaVideo[] = [
  {
    momento: 10,
    pregunta: '¿Primera?',
    opciones: ['A', 'B'],
    correcta: 1,
    bien: 'Eso.',
    mal: 'No.',
  },
  {
    momento: 40,
    pregunta: '¿Segunda?',
    opciones: ['C', 'D'],
    correcta: 0,
    bien: 'Sí.',
    mal: 'No.',
  },
];

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(Response.json(PREGUNTAS))),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function montar(url = 'https://web.prueba/videos-muestra/video-sst.mp4', completada = false) {
  const { container } = render(
    <ReproductorVideo
      video={{ url, hls: null, duracion_seg: 60, bytes: 1, subtitulos: [] }}
      titulo="Peligro"
      posicionInicial={0}
      completada={completada}
      onAvance={() => undefined}
      onTiempo={() => undefined}
      control={createRef<ControlVideo>()}
    />,
  );
  const video = container.querySelector('video');
  if (!video) throw new Error('No se dibujó el <video>.');
  let tiempo = 0;
  let pausado = true;
  const evento = (n: string) => {
    act(() => {
      video.dispatchEvent(new Event(n));
    });
  };
  Object.defineProperties(video, {
    currentTime: { get: () => tiempo, set: (t: number) => (tiempo = t), configurable: true },
    duration: { get: () => 60, configurable: true },
    paused: { get: () => pausado, configurable: true },
    seeking: { get: () => false, configurable: true },
    play: {
      value: () => {
        pausado = false;
        video.dispatchEvent(new Event('play'));
        return Promise.resolve();
      },
    },
    pause: {
      value: () => {
        pausado = true;
        video.dispatchEvent(new Event('pause'));
      },
    },
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
  evento('durationchange');
  return {
    video,
    /** Reproduce segundo a segundo hasta `fin` o hasta que algo lo pause. */
    ver: (fin: number) => {
      act(() => void video.play());
      while (tiempo < fin && !pausado) {
        tiempo += 1;
        evento('timeupdate');
      }
    },
  };
}

describe('T-124 · preguntas dentro del video', () => {
  it('pausa el video en la pregunta y sigue solo después de acertar', async () => {
    const v = await montar();
    expect(v.video.controls).toBe(false);
    v.ver(60);
    expect(v.video.currentTime).toBe(10);
    expect(screen.getByRole('dialog', { name: '¿Primera?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'A' }));
    expect(screen.getByText('✕ Intenta de nuevo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
    // Reproducir con el teclado multimedia no salta la pregunta.
    act(() => void v.video.play());
    expect(v.video.paused).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'B' }));
    expect(screen.getByText('✓ Correcto.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(v.video.paused).toBe(false);
    expect(screen.getByRole('button', { name: 'Pregunta 1, en 0:10, respondida' })).toBeTruthy();
    v.ver(60);
    expect(v.video.currentTime).toBe(40);
  });

  it('RN-PRO-04: la marca no adelanta el video a lo que aún no se vio', async () => {
    const v = await montar();
    fireEvent.click(screen.getByRole('button', { name: 'Pregunta 2, en 0:40' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(v.video.currentTime).toBe(0);
    expect(screen.getByText(/cuando el video llegue/)).toBeTruthy();
  });

  it('con la lección completada, la marca abre su pregunta', async () => {
    const v = await montar(undefined, true);
    fireEvent.click(screen.getByRole('button', { name: 'Pregunta 2, en 0:40' }));
    expect(screen.getByRole('dialog', { name: '¿Segunda?' })).toBeTruthy();
    expect(v.video.currentTime).toBe(40);
  });

  it('un video sin preguntas, o que no las pudo cargar, usa los controles del navegador', async () => {
    const v = await montar('https://archivos.prueba/empresas/1/video.mp4');
    expect(v.video.controls).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockRejectedValueOnce(new Error('sin red'));
    expect((await montar()).video.controls).toBe(true);
  });

  it('cada video de muestra trae tres preguntas válidas y separadas', () => {
    const carpeta = resolve(import.meta.dirname, '../../../../../../public/videos-muestra');
    const archivos = readdirSync(carpeta);
    const videos = archivos.filter((a) => a.endsWith('.mp4'));
    expect(videos).toHaveLength(21);
    for (const video of videos) {
      const lista = JSON.parse(
        readFileSync(resolve(carpeta, video.replace('.mp4', '.preguntas.json')), 'utf8'),
      ) as PreguntaVideo[];
      expect(lista, video).toHaveLength(3);
      lista.forEach((p, i) => {
        expect(p.momento - (lista[i - 1]?.momento ?? 0), video).toBeGreaterThan(4);
        expect(p.momento, video).toBeLessThan(54);
        expect(new Set(p.opciones).size, video).toBe(3);
        expect(p.opciones[p.correcta], video).toBeTruthy();
      });
    }
  });
});
