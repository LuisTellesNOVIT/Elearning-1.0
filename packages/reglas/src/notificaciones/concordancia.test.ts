import { describe, expect, it } from 'vitest';
import { marcaPorClave, textoDeMarca } from '../marcas/index.js';
import { CATALOGO_CORREOS, ejemploCorreo, plantillaCorreo } from './catalogo-correos.js';
import { concordar } from './concordancia.js';
import { armarCorreo } from './correo-html.js';

const CANTIDADES = [
  'cantidad',
  'atrasados',
  'total',
  'al_dia',
  'aprobados',
  'correctos',
  'errores',
  'activados',
  'activos',
  'dias',
  'minutos',
];

const armar = (clave: string, cambios: Record<string, string>) => {
  const p = plantillaCorreo(clave);
  if (p === undefined) throw new Error(clave);
  return armarCorreo({
    ...p,
    variables: { ...ejemploCorreo(p), ...cambios },
    webOrigen: 'https://web.test',
  });
};

describe('concordancia de los correos (T-144 #576)', () => {
  it('con 1, ningún correo del catálogo deja «1» delante de un plural', () => {
    const unos = Object.fromEntries(CANTIDADES.map((c) => [c, '1']));
    for (const p of CATALOGO_CORREOS) {
      const { asunto, texto } = armar(p.clave, unos);
      expect(`${asunto}\n${texto}`, p.clave).not.toMatch(
        /(?<![\d/])1 (cursos|días|minutos|trabajadores|certificados|filas|empresas|pólizas|correos)\b/,
      );
    }
  });

  it('T-177: en SANNA concuerda igual, también con el texto ya dicho con sus palabras', () => {
    const sanna = marcaPorClave('sanna');
    const p = plantillaCorreo('cartera_resumen');
    if (p === undefined) throw new Error('cartera_resumen');
    for (const mensaje of [p.mensaje, textoDeMarca(p.mensaje, sanna)]) {
      const texto = (total: string, atrasados: string) =>
        armarCorreo({
          ...p,
          mensaje,
          marca: 'sanna',
          variables: { ...ejemploCorreo(p), total, atrasados },
          webOrigen: 'https://web.test',
        }).texto;
      expect(texto('3', '2')).toContain('3 planes activos, con');
      expect(texto('3', '2')).toContain('2 planes necesitan seguimiento.');
      expect(texto('1', '1')).toContain('1 plan activo, con');
      expect(texto('1', '1')).toContain('1 plan necesita seguimiento.');
      expect(texto('3', '0')).toContain('Ningún plan necesita seguimiento.');
    }
    const unos = Object.fromEntries(CANTIDADES.map((c) => [c, '1']));
    for (const x of CATALOGO_CORREOS) {
      const { asunto, texto } = armarCorreo({
        ...x,
        asunto: textoDeMarca(x.asunto, sanna),
        mensaje: textoDeMarca(x.mensaje, sanna),
        marca: 'sanna',
        variables: { ...ejemploCorreo(x), ...unos },
        webOrigen: 'https://web.test',
      });
      expect(`${asunto}\n${texto}`, x.clave).not.toMatch(
        /(?<![\d/])1 (cursos|días|minutos|afiliados|certificados|filas|planes|pólizas|correos)\b/,
      );
    }
  });

  it('con cantidades mayores que 1, el texto aprobado no cambia', () => {
    const muchos = Object.fromEntries(CANTIDADES.map((c) => [c, '12']));
    for (const p of CATALOGO_CORREOS) {
      expect(concordar(p.asunto, muchos)).toBe(p.asunto);
      expect(concordar(p.mensaje, muchos)).toBe(p.mensaje);
    }
  });

  it('bienvenida: sin cursos no dice «0 cursos» y con uno va en singular', () => {
    expect(armar('bienvenida', { cantidad: '0' }).texto).toContain(
      'Todavía no tienes cursos asignados.',
    );
    expect(armar('bienvenida', { cantidad: '1' }).texto).toContain('Tienes 1 curso esperándote.');
  });

  it('importación sin errores: no pide descargar el Excel', () => {
    const t = armar('importacion_lista', { correctos: '1', errores: '0' });
    expect(t.asunto).toBe('Tu importación terminó: 1 trabajador cargado');
    expect(t.texto).toContain('Cargamos 1 trabajador y ninguna fila tiene errores.');
    expect(t.texto).not.toContain('Excel');
    expect(armar('importacion_lista', { correctos: '0', errores: '1' }).texto).toContain(
      'No cargamos trabajadores y 1 fila tiene errores.',
    );
  });

  it('resúmenes y rótulos de las cifras', () => {
    const r = armar('supervisor_resumen', {
      al_dia: '1',
      total: '2',
      aprobados: '0',
      atrasados: '1',
    });
    expect(r.texto).toContain('1 de 2 trabajadores de tu equipo está al día.');
    expect(r.texto).toContain('Esta semana no se aprobaron cursos y hay 1 trabajador atrasado.');
    expect(r.html).toMatch(/>1<\/strong><br><span[^>]*>atrasado<\/span>/);
    expect(armar('supervisor_atrasados', { atrasados: '1' }).html).toContain(
      '>trabajador atrasado<',
    );
  });

  it('nunca cambia lo que viene en los datos', () => {
    expect(armar('ruta_asignada', { cantidad: '1', ruta: '{{dias}} días' }).texto).toContain(
      '{{dias}} días',
    );
  });
});
