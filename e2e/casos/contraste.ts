import type { Locator } from '@playwright/test';

/**
 * Menor relación de contraste (WCAG 2.1) entre el texto visible dentro de `elemento` y el fondo
 * opaco más cercano de cada texto. Sirve para comprobar WCAG 1.4.3 (4.5:1) en estados que axe no
 * siempre recorre, como el ítem activo de una lista (#185, B1).
 */
export function contrasteMinimo(elemento: Locator): Promise<number> {
  return elemento.evaluate((raiz) => {
    const rgb = (color: string): [number, number, number, number] => {
      const n = color.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, n[3] ?? 1];
    };
    const luminancia = ([r, g, b]: [number, number, number, number]) => {
      const canal = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
    };
    const fondoDe = (el: Element | null): [number, number, number, number] => {
      for (let actual = el; actual !== null; actual = actual.parentElement) {
        const fondo = rgb(getComputedStyle(actual).backgroundColor);
        if (fondo[3] === 1) return fondo;
      }
      return [255, 255, 255, 1];
    };
    let minimo = 21;
    const recorrido = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
    for (let nodo = recorrido.nextNode(); nodo !== null; nodo = recorrido.nextNode()) {
      const el = nodo.parentElement;
      if (el === null || (nodo.textContent ?? '').trim() === '') continue;
      const a = luminancia(rgb(getComputedStyle(el).color));
      const b = luminancia(fondoDe(el));
      minimo = Math.min(minimo, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
    }
    return minimo;
  });
}
