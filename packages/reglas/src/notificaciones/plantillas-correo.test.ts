import { describe, expect, it } from 'vitest';
import { CATALOGO_CORREOS, plantillaCorreo, type PlantillaCorreo } from './catalogo-correos.js';
import { enlaceDelCorreo, enlaceEsPersonal, rutaDelCorreo } from './destinos-correo.js';
import {
  armarCorreoDePlantilla,
  armarMuestraCorreo,
  configDelCorreo,
  configParaGuardar,
  correoActivo,
  plantillasVisibles,
  puedeConPlantilla,
  validarConfigCorreo,
  validarTextosCorreo,
} from './plantillas-correo.js';

const p = (clave: string): PlantillaCorreo => {
  const r = plantillaCorreo(clave);
  if (r === undefined) throw new Error(clave);
  return r;
};
const WEB = 'https://portal.test';
const roles = (alcance: 'empresa' | 'aseguradora' | 'todo') =>
  new Set(plantillasVisibles(alcance).map((x) => x.rol));

describe('RN-NOT-08: plantillas por rol', () => {
  it('CP-NOT-19: cada alcance ve las de sus roles y las de todos', () => {
    expect(plantillasVisibles('todo')).toHaveLength(60);
    expect(plantillasVisibles('empresa', 'seguros')).toEqual(plantillasVisibles('empresa'));
    expect(roles('empresa')).toEqual(
      new Set(['trabajador', 'supervisor', 'admin_empresa', 'todos']),
    );
    expect(roles('aseguradora')).toEqual(new Set(['admin_aseguradora', 'todos']));
  });

  it('CP-NOT-19: solo NOVIT edita textos y nadie apaga una fija', () => {
    for (const x of CATALOGO_CORREOS) {
      expect(puedeConPlantilla(x, 'empresa').editar_texto).toBe(false);
      expect(puedeConPlantilla(x, 'todo')).toMatchObject({ editar_texto: true, activar: !x.fija });
    }
    expect(CATALOGO_CORREOS.filter((x) => x.fija)).toHaveLength(12);
    expect(puedeConPlantilla(p('cartera_resumen'), 'empresa').activar).toBe(false);
    expect(puedeConPlantilla(p('activacion_seguimiento'), 'todo').configurar).toBe(false);
  });

  it('CP-NOT-20: estado efectivo: fija, NOVIT, la fila propia y el inicial', () => {
    const [si, no] = [{ activa: true }, { activa: false }];
    const x = p('curso_aprobado');
    expect(correoActivo(x, null, null)).toBe(x.inicia);
    expect(correoActivo(x, null, no)).toBe(false);
    expect(correoActivo(x, no, si)).toBe(false);
    expect(correoActivo(x, si, no)).toBe(false);
    expect(correoActivo(p('recuperacion_password'), no, no)).toBe(true);
  });

  it('CP-NOT-21: valida los textos', () => {
    const x = p('automatizacion_matricula_creada');
    const m = (c: Parameters<typeof validarTextosCorreo>[1], y = x) =>
      validarTextosCorreo(y, c).map((e) => e.mensaje);
    expect(m({ asunto: x.asunto, mensaje: 'Hola {{nombre}}, empieza {{curso}}.' })).toEqual([]);
    expect(m({ asunto: '' })).toEqual(['El asunto lleva de 1 a 150 caracteres.']);
    expect(m({ mensaje: 'x'.repeat(2001) })).toEqual(['El mensaje lleva de 1 a 2000 caracteres.']);
    expect(m({ boton: 'x'.repeat(41) })).toEqual(['El botón lleva de 1 a 40 caracteres.']);
    expect(m({ mensaje: 'Tu DNI es {{documento}}' })).toEqual([
      '{{documento}} no existe en este correo.',
    ]);
    expect(m({ mensaje: 'Hola {{ nombre }}' })[0]).toMatch(/Revisa las llaves/);
    expect(m({ boton: 'Ver' }, p('activacion_codigo'))).toEqual(['Este correo no lleva botón.']);
  });
});

describe('RN-NOT-09: momento de envío', () => {
  const dias = p('automatizacion_inactividad');
  it.each([0, 91, 1.5, '7'])('CP-NOT-22: %s días no se guardan', (valor) => {
    expect(validarConfigCorreo(dias, { valor })).toEqual({
      ok: false,
      mensaje: 'Los días van de 1 a 90.',
    });
  });

  it.each([
    ['06:59', false],
    ['07:00', true],
    ['20:00', true],
    ['20:01', false],
    ['8:00', false],
  ])('CP-NOT-22: hora %s → %s', (hora, ok) => {
    const x = p('empresa_resumen');
    expect(validarConfigCorreo(x, { frecuencia: 'semanal', dia: 1, hora }).ok).toBe(ok);
  });

  it('vale la fila propia, luego la de NOVIT y luego el catálogo; una dañada se salta', () => {
    const fila = (valor: number) => ({ config: { valor } });
    expect(configDelCorreo(dias, fila(5), fila(9))).toMatchObject({ valor: 9 });
    expect(configDelCorreo(dias, fila(5), fila(900))).toMatchObject({ valor: 5 });
    expect(configDelCorreo(dias, null, null)).toEqual(dias.config);
    expect(configDelCorreo(p('bienvenida'), null, null)).toBeNull();
  });

  it('lo que trae el catálogo es válido y se guarda sin perder nada', () => {
    for (const x of CATALOGO_CORREOS) {
      if (x.config === null) continue;
      const r = validarConfigCorreo(x, configParaGuardar(x.config));
      expect(r.ok && configParaGuardar(r.config), x.clave).toEqual(configParaGuardar(x.config));
    }
  });
});

describe('T-135 (#562): armado y enlaces', () => {
  it('un texto editado con una variable que el envío no trae sale con el original', () => {
    const x = p('recordatorio_manual');
    const editado = { asunto: 'Aviso {{curso}}', mensaje: null, boton: null };
    const variables = { nombre: 'Juan', enlace: WEB, pendientes: '2', empresa: 'Andina' };
    const r = armarCorreoDePlantilla(x, editado, { variables, webOrigen: WEB });
    expect(r.asunto).not.toContain('{{');
    expect(r.asunto).not.toContain('Aviso');
  });

  it('enlaceDelCorreo arma la página del asunto y exige sus parámetros', () => {
    expect(enlaceDelCorreo('automatizacion_inactividad', `${WEB}/`, { curso_id: 'a b' })).toBe(
      `${WEB}/cursos/a%20b`,
    );
    expect(() => rutaDelCorreo('automatizacion_inactividad')).toThrow(/Falta «curso_id»/);
    expect(() => rutaDelCorreo('encuesta_satisfaccion')).toThrow(/página fija/);
  });

  it.each(CATALOGO_CORREOS.map((x) => [x.clave, x] as const))('muestra de %s', (clave, x) => {
    const r = armarMuestraCorreo(x, null, WEB);
    expect(`${r.asunto}${r.texto}`).not.toMatch(/\{\{|\{\w+_id\}/);
    expect(r.html).not.toContain('ejemplo.test');
    if (enlaceEsPersonal(clave)) {
      expect(r.texto).toContain('Esta es una muestra');
      expect(r.texto).not.toMatch(/\/e\/|\/activar\//);
    } else if (x.boton !== null) {
      expect(r.texto).toContain(`${WEB}/`);
      expect(r.texto).not.toContain('Esta es una muestra');
    }
  });

  it('encuesta: cada número abre la encuesta, sin elegir respuesta', () => {
    const x = p('encuesta_satisfaccion');
    const variables = {
      ...x.ejemplo,
      vence_en: '31/12/2026',
      nombre: 'Juan',
      curso: 'EPP',
      enlace: `${WEB}/e/abc`,
    };
    const { html } = armarCorreoDePlantilla(x, null, { variables, webOrigen: WEB });
    for (const n of ['1', '2', '3', '4', '5']) {
      expect(html).toMatch(new RegExp(`<a href="${WEB}/e/abc"[^>]*>${n}</a>`));
    }
    // Sin un enlace válido quedan como texto.
    const malo = armarCorreoDePlantilla(x, null, {
      variables: { ...variables, enlace: 'javascript:alert(1)' },
      webOrigen: WEB,
    });
    expect(malo.html).not.toMatch(/>1<\/a>/);
  });

  it.each([
    ['automatizacion_matricula_creada', 'duracion', 'Tu empresa te matriculó en el curso EPP.'],
    ['automatizacion_curso_por_vencer', 'avance', 'Retómalo donde lo dejaste.'],
  ])('%s encolado sin «%s» sale sin esa frase', (clave, falta, queda) => {
    const x = p(clave);
    const variables: Record<string, string> = {
      ...x.ejemplo,
      nombre: 'Ana',
      curso: 'EPP',
      fecha_limite: '31/12/2026',
      enlace: `${WEB}/cursos/1`,
    };
    expect(
      armarCorreoDePlantilla(x, null, {
        variables: { ...variables, [falta]: '25' },
        webOrigen: WEB,
      }).texto,
    ).toContain('25');
    const viejas = Object.fromEntries(Object.entries(variables).filter(([k]) => k !== falta));
    const r = armarCorreoDePlantilla(x, null, { variables: viejas, webOrigen: WEB });
    expect(r.texto).toContain(queda);
    expect(`${r.asunto}${r.texto}${r.html}`).not.toMatch(/\{\{|undefined|Toma |Ya llevas/);
  });
});

describe('T-172 (#625): plantillas de un plan de salud', () => {
  const salud = [
    ...plantillasVisibles('empresa', 'iafas'),
    ...plantillasVisibles('aseguradora', 'iafas'),
  ];

  it('no salen las del SCTR, los leads ni las prácticas en el puesto; las fijas de ingreso, sí', () => {
    const claves = salud.map((x) => x.clave);
    expect(claves.filter((c) => /poliza|lead|activacion|solicitud|practicas|kit/.test(c))).toEqual(
      [],
    );
    expect(claves).toEqual(
      expect.arrayContaining([
        'codigo_2fa',
        'recuperacion_password',
        'pin_recuperacion',
        'curso_aprobado',
      ]),
    );
  });

  it('los ejemplos son de salud y la prueba no nombra el seguro ni a otra empresa', () => {
    for (const x of salud) {
      const { asunto, texto } = armarMuestraCorreo(x, null, WEB, 'sanna');
      expect(`${asunto} ${texto}`, x.clave).not.toMatch(
        /SCTR|Andina|FeSeguros|Prevención|altura|RCP|\bsedes?\b|trabajador|empresa/i,
      );
    }
  });
});
