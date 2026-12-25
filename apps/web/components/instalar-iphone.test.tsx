import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InstalarIphone } from './instalar-iphone';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Version/18.5 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.5 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile Safari/537.36';

const equipo = (userAgent: string, maxTouchPoints: number, instalada = false) => {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints, standalone: instalada });
  vi.stubGlobal('matchMedia', () => ({ matches: instalada }));
  render(<InstalarIphone />);
  return screen.queryByText('Instalar en tu iPhone o iPad') !== null;
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Instalar en iPhone (T-140 #571, CP-PRO-21)', () => {
  it('se muestra en el iPhone, con los pasos', () => {
    expect(equipo(IPHONE, 5)).toBe(true);
    expect(screen.getByText(/Agregar a inicio/)).toBeTruthy();
  });

  it('se muestra en el iPad, que se presenta como una Mac táctil', () => {
    expect(equipo(MAC, 5)).toBe(true);
  });

  it('no se muestra en Mac, en Android ni con la plataforma ya instalada', () => {
    expect(equipo(MAC, 0)).toBe(false);
    expect(equipo(ANDROID, 5)).toBe(false);
    expect(equipo(IPHONE, 5, true)).toBe(false);
  });
});
