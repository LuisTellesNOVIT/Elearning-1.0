import { describe, expect, it } from 'vitest';
import { cspContenidoScorm, inyectarEntornoScorm } from './contenido-scorm.js';

// T-19 (#184), hallazgo A1 de #94 (RN-SEG-08): el contenido SCORM se entrega aislado y con el
// entorno SCORM al inicio de cada página.

const SRC = '/v1/scorm-contenido/entorno.js?v=1';
const ETIQUETA = `<script src="${SRC}"></script>`;
const inyectar = (html: string) => inyectarEntornoScorm(Buffer.from(html, 'utf8'), SRC).toString();

describe('T-19 · Contenido SCORM aislado', () => {
  it('A1: la CSP aísla el contenido (sandbox sin allow-same-origin) y lo deja solo dentro de la web', () => {
    const csp = cspContenidoScorm('https://escuela.feseguros.pe');
    expect(csp).toBe(
      "sandbox allow-scripts allow-forms; frame-ancestors 'self' https://escuela.feseguros.pe",
    );
    expect(csp).not.toMatch(/allow-same-origin|allow-top-navigation|allow-popups/);
  });

  it('inyecta el entorno justo después de <head>, antes de cualquier script del paquete', () => {
    expect(
      inyectar(
        '<!DOCTYPE html><html lang="es"><HEAD data-x="1"><script>API.LMSInitialize("")</script>',
      ),
    ).toBe(
      `<!DOCTYPE html><html lang="es"><HEAD data-x="1">${ETIQUETA}<script>API.LMSInitialize("")</script>`,
    );
  });

  it('sin <head>, va tras <html>; sin <html>, tras el doctype; si no, al principio', () => {
    expect(inyectar('<html><body>x</body></html>')).toBe(`<html>${ETIQUETA}<body>x</body></html>`);
    expect(inyectar('<!doctype html>\n<p>x</p>')).toBe(`<!doctype html>${ETIQUETA}\n<p>x</p>`);
    expect(inyectar('<h1>Altura</h1>')).toBe(`${ETIQUETA}<h1>Altura</h1>`);
  });

  it('no se engaña con <head> dentro de un comentario ni con <header>', () => {
    expect(inyectar('<!-- <head> --><html><header>x</header>')).toBe(
      `<!-- <head> --><html>${ETIQUETA}<header>x</header>`,
    );
  });

  it('conserva los bytes de la página (UTF-8 con tildes y eñes, o Latin-1)', () => {
    const utf8 = '<head><title>Señalización y prevención</title>';
    expect(inyectar(utf8)).toBe(`<head>${ETIQUETA}<title>Señalización y prevención</title>`);
    const latin1 = Buffer.from('<head><title>Señal</title>', 'latin1');
    const r = inyectarEntornoScorm(latin1, SRC);
    expect(r.subarray(r.length - latin1.length + 6)).toEqual(latin1.subarray(6));
  });
});
