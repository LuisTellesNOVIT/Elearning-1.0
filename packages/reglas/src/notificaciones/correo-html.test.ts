import { describe, expect, it } from 'vitest';
import { CATALOGO_CORREOS, ejemploCorreo, plantillaCorreo } from './catalogo-correos.js';
import { armarCorreo, variablesDeCorreo } from './correo-html.js';

const webOrigen = 'https://portal.test';
const armar = (clave: string, cambios: Partial<Parameters<typeof armarCorreo>[0]> = {}) => {
  const p = plantillaCorreo(clave);
  if (p === undefined) throw new Error(clave);
  return armarCorreo({ ...p, variables: ejemploCorreo(p), webOrigen, ...cambios });
};

describe('Plantillas de correo por rol (RN-NOT-08, T-135)', () => {
  it('son 60, sin repetir, 24 nuevas y 12 fijas', () => {
    expect(new Set(CATALOGO_CORREOS.map((p) => p.clave)).size).toBe(60);
    expect(CATALOGO_CORREOS.filter((p) => p.nueva)).toHaveLength(24);
    expect(CATALOGO_CORREOS.filter((p) => p.fija)).toHaveLength(12);
  });

  it.each(CATALOGO_CORREOS.map((p) => [p.clave, p] as const))('%s se arma completo', (_c, p) => {
    const r = armar(p.clave);
    expect(`${r.asunto}${r.texto}${r.html}`).not.toMatch(/\{\{|undefined|NaN/);
    expect(p.asunto.length).toBeLessThanOrEqual(150);
    expect(p.boton === null).toBe(!r.html.includes('text-decoration:none'));
    if (p.boton !== null) expect(r.texto).toContain('https://ejemplo.test/');
    if (p.diseno === 'codigo') expect(r.html).toContain('482915');
  });

  it('escapa las variables y el texto editado', () => {
    const p = plantillaCorreo('bienvenida');
    const r = armar('bienvenida', {
      mensaje: 'Hola <b>{{empresa}}</b>',
      variables: {
        ...(p ? ejemploCorreo(p) : {}),
        empresa: '<script>x</script>',
        nombre: '"><img>',
      },
    });
    expect(r.html).not.toMatch(/<script>|<b>|"><img>/);
  });

  it('un botón con un enlace que no es web no sale', () => {
    const r = armar('bienvenida', {
      variables: { nombre: 'Ana', empresa: 'E', cantidad: '1', enlace: 'javascript:alert(1)' },
    });
    expect(r.html).not.toContain('href="javascript');
  });

  it('con varios enlaces (cuentas en más de una empresa) lista todos', () => {
    const r = armar('recuperacion_password', {
      variables: { enlace: 'https://a.test/1\nhttps://a.test/2' },
    });
    expect(r.html).toContain('href="https://a.test/1"');
    expect(r.html).toContain('href="https://a.test/2"');
  });

  it('una URL escrita en un dato se lee, pero no es un enlace', () => {
    const contacto = 'Ana https://malo.test/x?a=1&b=2 www.malo.test';
    const p = CATALOGO_CORREOS.find((x) => x.mensaje.includes('{{contacto}}'));
    if (p === undefined) throw new Error('Falta un correo con {{contacto}}.');
    const r = armar(p.clave, {
      variables: { ...ejemploCorreo(p), contacto, nombre: contacto, enlace: 'https://a.test/1' },
    });
    expect(r.html).not.toMatch(/href="[^"]*malo/);
    // Tampoco queda escrita como la reconocería el programa de correo.
    expect(r.html).not.toMatch(/https?:\/\/malo|www\.malo/);
    expect(r.html).toContain('malo');
    expect(r.html).toContain('href="https://a.test/1"');
  });

  it('una URL en el nombre de un curso, una ruta o una persona tampoco se activa en ningún correo', () => {
    const malo = 'Alturas https://malo.test/x www.malo.test';
    const nombres = ['nombre', 'nombre_completo', 'curso', 'cursos', 'ruta', 'empresa', 'poliza'];
    for (const p of CATALOGO_CORREOS) {
      const ejemplo = ejemploCorreo(p);
      const cambios = Object.fromEntries(nombres.filter((n) => n in ejemplo).map((n) => [n, malo]));
      const { html } = armar(p.clave, { variables: { ...ejemplo, ...cambios } });
      expect(html, p.clave).not.toMatch(/https?:\/\/malo|www\.malo/);
    }
  });

  it('falla si falta una variable del texto', () => {
    expect(() => armar('bienvenida', { variables: { nombre: 'Ana' } })).toThrow(
      /Falta la variable/,
    );
    expect(variablesDeCorreo('{{a}} {{b}} {{a}}')).toEqual(['a', 'b']);
  });
});

describe('T-172 (#625): correo con la marca de quien lo recibe', () => {
  const sanna = (clave: string) => armar(clave, { marca: 'sanna' });

  it.each(CATALOGO_CORREOS.map((p) => [p.clave] as const))(
    '%s no menciona a la otra marca',
    (clave) => {
      const p = plantillaCorreo(clave);
      // Los datos de ejemplo hablan de FeSeguros: aquí se mira solo lo que pone la plantilla.
      const variables = Object.fromEntries(
        Object.entries(p ? ejemploCorreo(p) : {}).map(([k, v]) => [
          k,
          /[a-z]{4}/i.test(v) ? 'X' : v,
        ]),
      );
      const r = armar(clave, { marca: 'sanna', variables });
      const visible = r.html.replace(/<[^>]*>/g, ' ');
      for (const t of [r.asunto, r.texto, visible]) {
        expect(t).not.toMatch(/FeSeguros|Prevención|trabajador|empresa|supervisor/i);
      }
      expect(r.html).not.toMatch(/feseguros|#287DA1|#0B2A3A|#1F6283/i);
      expect(r.html).toContain('https://portal.test/sanna/ingresar');
    },
  );

  it('sin marca o con la predeterminada sale el mismo correo de siempre', () => {
    for (const p of CATALOGO_CORREOS) {
      expect(armar(p.clave, { marca: 'feseguros' })).toEqual(armar(p.clave));
      expect(armar(p.clave, { marca: null })).toEqual(armar(p.clave));
    }
    expect(armar('bienvenida').html).not.toContain('/ingresar');
  });

  it('lleva su logo, su portal y su verde', () => {
    const r = sanna('bienvenida');
    expect(r.asunto).toContain('Escuela de Salud');
    expect(r.html).toContain('/marca/sanna-logo-pantalla.png');
    expect(r.html).toContain('#2A7B40');
  });
});
