import { describe, expect, it } from 'vitest';
import {
  historialDeVersiones,
  inicialesInstructor,
  listaFicha,
  MENSAJES_FICHA,
  normalizarFicha,
  textoOpcional,
} from './index.js';

describe('RN-CUR-11 · Ficha del curso (T-80 #435, CP-CUR-19)', () => {
  it('RN-CUR-11: un texto vacío o con solo espacios es «sin dato»', () => {
    expect(textoOpcional('   ')).toBeNull();
    expect(textoOpcional(null)).toBeNull();
    expect(textoOpcional('  Ing.   Lucía Paredes ')).toBe('Ing. Lucía Paredes');
  });

  it('RN-CUR-11: las listas quitan vacíos y repetidos sin distinguir mayúsculas ni tildes', () => {
    expect(listaFicha(['  Uso del DEA ', '', 'uso del dea', 'Reanimación', 'REANIMACION'])).toEqual(
      ['Uso del DEA', 'Reanimación'],
    );
  });

  it('RN-CUR-11: normaliza solo los campos enviados', () => {
    const r = normalizarFicha({ aprendizajes: [' Evaluar la escena ', ''] });
    expect(r).toEqual({ ok: true, valor: { aprendizajes: ['Evaluar la escena'] } });
  });

  it('RN-CUR-11: hasta 8 puntos de 200 caracteres en «Lo que aprenderás»', () => {
    const nueve = Array.from({ length: 9 }, (_, i) => `Punto ${String(i + 1)}`);
    expect(normalizarFicha({ aprendizajes: nueve })).toMatchObject({
      ok: false,
      campo: 'aprendizajes',
      error: { regla: 'RN-CUR-11', codigo: 'VALIDACION', mensaje: MENSAJES_FICHA.aprendizajes },
    });
    expect(normalizarFicha({ aprendizajes: ['a'.repeat(201)] })).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_FICHA.aprendizaje },
    });
    expect(normalizarFicha({ aprendizajes: nueve.slice(0, 8) }).ok).toBe(true);
  });

  it('RN-CUR-11: hasta 10 habilidades de 40 caracteres', () => {
    const once = Array.from({ length: 11 }, (_, i) => `Habilidad ${String(i + 1)}`);
    expect(normalizarFicha({ habilidades: once })).toMatchObject({
      ok: false,
      campo: 'habilidades',
      error: { mensaje: MENSAJES_FICHA.habilidades },
    });
    expect(normalizarFicha({ habilidades: ['h'.repeat(41)] })).toMatchObject({
      ok: false,
      error: { mensaje: MENSAJES_FICHA.habilidad },
    });
  });

  it('RN-CUR-11: nombre y cargo del instructor de hasta 120 caracteres', () => {
    expect(normalizarFicha({ instructor_nombre: 'n'.repeat(121) })).toMatchObject({
      ok: false,
      campo: 'instructor_nombre',
      error: { mensaje: MENSAJES_FICHA.instructorNombre },
    });
    expect(
      normalizarFicha({ instructor_nombre: 'Rosa Delgado', instructor_cargo: 'c'.repeat(121) }),
    ).toMatchObject({ ok: false, campo: 'instructor_cargo' });
  });

  it('RN-CUR-11: el cargo sin nombre no se admite y borrar el nombre borra el cargo', () => {
    expect(normalizarFicha({ instructor_cargo: 'Especialista SST' })).toMatchObject({
      ok: false,
      campo: 'instructor_nombre',
      error: { mensaje: MENSAJES_FICHA.cargoSinNombre },
    });
    // Con el nombre ya guardado, se edita solo el cargo.
    expect(
      normalizarFicha(
        { instructor_cargo: 'Especialista SST' },
        { instructor_nombre: 'Rosa Delgado' },
      ),
    ).toEqual({ ok: true, valor: { instructor_cargo: 'Especialista SST' } });
    expect(
      normalizarFicha({ instructor_nombre: '' }, { instructor_nombre: 'Rosa Delgado' }),
    ).toEqual({ ok: true, valor: { instructor_nombre: null, instructor_cargo: null } });
  });

  it('iniciales del instructor sin el título («Ing.»)', () => {
    expect(inicialesInstructor('Ing. Lucía Paredes')).toBe('LP');
    expect(inicialesInstructor('Rosa María Delgado Ñahui')).toBe('RÑ');
    expect(inicialesInstructor('Brigada')).toBe('B');
  });
});

describe('Historial de versiones (P-178 #433, punto 12; CP-CUR-20)', () => {
  const creado = new Date('2026-12-01T15:00:00Z');
  const publicado = new Date('2026-12-02T15:00:00Z');

  it('CP-CUR-20: de la más reciente a la primera, con la fecha de cada versión', () => {
    const h = historialDeVersiones({
      versionActual: 3,
      creadoEn: creado,
      primeraPublicacion: publicado,
      cambios: [
        { version: 2, fecha: new Date('2026-12-05T15:00:00Z') },
        { version: 3, fecha: new Date('2026-12-09T15:00:00Z') },
      ],
    });
    expect(h).toEqual([
      { version: 3, fecha: '2026-12-09T15:00:00.000Z', actual: true },
      { version: 2, fecha: '2026-12-05T15:00:00.000Z', actual: false },
      { version: 1, fecha: '2026-12-02T15:00:00.000Z', actual: false },
    ]);
  });

  it('CP-CUR-20: un curso nunca publicado tiene solo la versión 1, con su fecha de creación', () => {
    expect(
      historialDeVersiones({
        versionActual: 1,
        creadoEn: creado,
        primeraPublicacion: null,
        cambios: [],
      }),
    ).toEqual([{ version: 1, fecha: '2026-12-01T15:00:00.000Z', actual: true }]);
  });

  it('CP-CUR-20: una versión cuyo registro ya se depuró (RN-SEG-12) va sin fecha', () => {
    const h = historialDeVersiones({
      versionActual: 2,
      creadoEn: creado,
      primeraPublicacion: publicado,
      cambios: [{ version: 7, fecha: creado }],
    });
    expect(h.map((v) => [v.version, v.fecha])).toEqual([
      [2, null],
      [1, '2026-12-02T15:00:00.000Z'],
    ]);
  });
});
