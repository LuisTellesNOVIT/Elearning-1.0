import { describe, expect, it } from 'vitest';
import {
  diasDeLima,
  diasNormalizados,
  enmascararDestino,
  esDelCatalogo,
  eventoDeClave,
  MENSAJES_AUTOMATIZACION,
  seDispara,
  textoCuando,
  validarAutomatizacion,
} from './automatizaciones.js';

/** 07:00 de Lima (12:00 UTC) de un día. */
const a07 = (dia: string) => new Date(`${dia}T12:00:00Z`);
const fecha = (dia: string) => new Date(`${dia}T00:00:00Z`);
const CREADA = new Date('2026-12-01T15:00:00Z');

describe('HU-A08 · validación del editor (P-112 #211, CP-NOT-13)', () => {
  it('CP-NOT-13: inactividad sin días o con 91 días no se guarda', () => {
    expect(
      validarAutomatizacion({ nombre: 'Te extrañamos', evento: 'inactividad', dias: null }),
    ).toEqual([{ campo: 'dias', mensaje: MENSAJES_AUTOMATIZACION.diasRequeridos }]);
    expect(
      validarAutomatizacion({ nombre: 'Te extrañamos', evento: 'inactividad', dias: 91 }),
    ).toEqual([{ campo: 'dias', mensaje: MENSAJES_AUTOMATIZACION.diasObligatoriosRango }]);
    expect(
      validarAutomatizacion({ nombre: 'Te extrañamos', evento: 'inactividad', dias: 0 }),
    ).toHaveLength(1);
    expect(
      validarAutomatizacion({ nombre: 'Te extrañamos', evento: 'inactividad', dias: 90 }),
    ).toEqual([]);
  });

  it('P-112: curso_por_vencer y certificado_por_vencer exigen de 1 a 90 días', () => {
    for (const evento of ['curso_por_vencer', 'certificado_por_vencer'] as const) {
      expect(validarAutomatizacion({ nombre: 'Aviso', evento, dias: undefined })).toHaveLength(1);
      expect(validarAutomatizacion({ nombre: 'Aviso', evento, dias: 1 })).toEqual([]);
    }
  });

  it('P-112: matricula_creada y curso_desaprobado admiten de 0 a 90 y sin días valen 0', () => {
    for (const evento of ['matricula_creada', 'curso_desaprobado'] as const) {
      expect(validarAutomatizacion({ nombre: 'Aviso', evento, dias: null })).toEqual([]);
      expect(validarAutomatizacion({ nombre: 'Aviso', evento, dias: 0 })).toEqual([]);
      expect(validarAutomatizacion({ nombre: 'Aviso', evento, dias: 91 })).toEqual([
        { campo: 'dias', mensaje: MENSAJES_AUTOMATIZACION.diasRango },
      ]);
      expect(validarAutomatizacion({ nombre: 'Aviso', evento, dias: 1.5 })).toHaveLength(1);
      expect(diasNormalizados(evento, undefined)).toBe(0);
    }
    expect(diasNormalizados('inactividad', undefined)).toBeNull();
  });

  it('el nombre es obligatorio y tiene hasta 100 caracteres', () => {
    expect(validarAutomatizacion({ nombre: '  ', evento: 'matricula_creada', dias: 0 })).toEqual([
      { campo: 'nombre', mensaje: MENSAJES_AUTOMATIZACION.nombreRequerido },
    ]);
    expect(
      validarAutomatizacion({ nombre: 'a'.repeat(101), evento: 'matricula_creada', dias: 0 }),
    ).toEqual([{ campo: 'nombre', mensaje: MENSAJES_AUTOMATIZACION.nombreLargo }]);
  });
});

describe('P-113 (#212): catálogo de mensajes por evento', () => {
  it('cada evento tiene sus claves automatizacion_<evento>', () => {
    expect(esDelCatalogo('automatizacion_inactividad', 'inactividad')).toBe(true);
    expect(esDelCatalogo('automatizacion_inactividad_corto', 'inactividad')).toBe(true);
    expect(esDelCatalogo('automatizacion_inactividad', 'curso_desaprobado')).toBe(false);
    expect(esDelCatalogo('certificado_por_vencer', 'certificado_por_vencer')).toBe(false);
    expect(eventoDeClave('automatizacion_curso_por_vencer')).toBe('curso_por_vencer');
    expect(eventoDeClave('reporte_programado')).toBeNull();
  });
});

describe('P-112 (#211): cuándo se dispara cada evento', () => {
  it('días calendario de Lima: las 23:00 de Lima son el mismo día aunque en UTC ya sea el siguiente', () => {
    expect(diasDeLima(new Date('2027-01-05T04:00:00Z'), a07('2027-01-05'))).toBe(1);
    expect(diasDeLima(new Date('2027-01-05T05:00:00Z'), a07('2027-01-05'))).toBe(0);
  });

  it('CP-NOT-10: matricula_creada con 0 días se dispara al crearla, si sigue sin terminar', () => {
    const creado_en = new Date('2026-12-14T15:00:00Z');
    const ahora = new Date('2026-12-14T15:00:05Z');
    expect(
      seDispara('matricula_creada', 0, { estado: 'no_iniciado', creado_en }, CREADA, ahora),
    ).toBe(true);
    expect(seDispara('matricula_creada', 0, { estado: 'aprobado', creado_en }, CREADA, ahora)).toBe(
      false,
    );
    // Con 2 días, recién dos días calendario después.
    expect(
      seDispara(
        'matricula_creada',
        2,
        { estado: 'en_curso', creado_en },
        CREADA,
        a07('2026-12-15'),
      ),
    ).toBe(false);
    expect(
      seDispara(
        'matricula_creada',
        2,
        { estado: 'en_curso', creado_en },
        CREADA,
        a07('2026-12-16'),
      ),
    ).toBe(true);
  });

  it('P-112: una automatización nueva no le da la bienvenida a matrículas anteriores', () => {
    const creado_en = new Date('2026-11-20T15:00:00Z');
    expect(
      seDispara(
        'matricula_creada',
        0,
        { estado: 'no_iniciado', creado_en },
        CREADA,
        a07('2026-12-14'),
      ),
    ).toBe(false);
  });

  it('RN-NOT-09: una automatización de base no escribe por lo que pasó antes de ponerla en marcha', () => {
    const vigente = new Date('2026-12-24T15:00:00Z');
    const vieja = new Date('2026-12-20T15:00:00Z');
    const nueva = new Date('2026-12-25T15:00:00Z');
    const en = (dia: string, creado_en: Date) =>
      seDispara(
        'matricula_creada',
        0,
        { estado: 'no_iniciado', creado_en },
        CREADA,
        a07(dia),
        vigente,
      );
    expect(en('2026-12-26', vieja)).toBe(false);
    expect(en('2026-12-26', nueva)).toBe(true);
    // Inactividad: quien ya llevaba más de 7 días al ponerla en marcha no recibe el aviso.
    const inactivo = (desde: Date, dia: string) =>
      seDispara(
        'inactividad',
        7,
        { estado: 'en_curso', creado_en: desde, ultimo_avance: desde },
        CREADA,
        a07(dia),
        vigente,
      );
    expect(inactivo(new Date('2026-10-01T15:00:00Z'), '2026-12-25')).toBe(false);
    expect(inactivo(vieja, '2026-12-27')).toBe(true);
  });

  it('CP-NOT-11: inactividad con 7 días: el último avance hace 7 días sí, hace 6 no', () => {
    const ahora = a07('2027-01-20');
    const juan = {
      estado: 'en_curso',
      creado_en: fecha('2027-01-01'),
      ultimo_avance: new Date('2027-01-13T22:00:00Z'),
    };
    const rosa = {
      estado: 'en_curso',
      creado_en: fecha('2027-01-01'),
      ultimo_avance: new Date('2027-01-14T15:00:00Z'),
    };
    expect(seDispara('inactividad', 7, juan, CREADA, ahora)).toBe(true);
    expect(seDispara('inactividad', 7, rosa, CREADA, ahora)).toBe(false);
    // Sin avance cuenta desde la creación; terminada no cuenta.
    expect(
      seDispara(
        'inactividad',
        7,
        { estado: 'no_iniciado', creado_en: new Date('2027-01-13T15:00:00Z'), ultimo_avance: null },
        CREADA,
        ahora,
      ),
    ).toBe(true);
    expect(seDispara('inactividad', 7, { ...juan, estado: 'completado' }, CREADA, ahora)).toBe(
      false,
    );
  });

  it('CP-NOT-12: curso_por_vencer con 3 días: el 12/01/2027 para la fecha límite 15/01/2027, si no está aprobado', () => {
    const fecha_limite = fecha('2027-01-15');
    expect(
      seDispara(
        'curso_por_vencer',
        3,
        { estado: 'en_curso', fecha_limite },
        CREADA,
        a07('2027-01-11'),
      ),
    ).toBe(false);
    expect(
      seDispara(
        'curso_por_vencer',
        3,
        { estado: 'en_curso', fecha_limite },
        CREADA,
        a07('2027-01-12'),
      ),
    ).toBe(true);
    expect(
      seDispara(
        'curso_por_vencer',
        3,
        { estado: 'en_curso', fecha_limite },
        CREADA,
        a07('2027-01-15'),
      ),
    ).toBe(true);
    expect(
      seDispara(
        'curso_por_vencer',
        3,
        { estado: 'en_curso', fecha_limite },
        CREADA,
        a07('2027-01-16'),
      ),
    ).toBe(false);
    expect(
      seDispara(
        'curso_por_vencer',
        3,
        { estado: 'aprobado', fecha_limite },
        CREADA,
        a07('2027-01-12'),
      ),
    ).toBe(false);
    expect(
      seDispara(
        'curso_por_vencer',
        3,
        { estado: 'en_curso', fecha_limite: null },
        CREADA,
        a07('2027-01-12'),
      ),
    ).toBe(false);
  });

  it('P-112: certificado_por_vencer, salvo revocado, vencido o renovado', () => {
    const vence_en = fecha('2027-02-01');
    const hoy = a07('2027-01-25');
    expect(
      seDispara('certificado_por_vencer', 7, { estado: 'por_vencer', vence_en }, CREADA, hoy),
    ).toBe(true);
    expect(
      seDispara('certificado_por_vencer', 7, { estado: 'vigente', vence_en }, CREADA, hoy),
    ).toBe(true);
    expect(
      seDispara('certificado_por_vencer', 6, { estado: 'vigente', vence_en }, CREADA, hoy),
    ).toBe(false);
    expect(
      seDispara('certificado_por_vencer', 7, { estado: 'revocado', vence_en }, CREADA, hoy),
    ).toBe(false);
    expect(
      seDispara(
        'certificado_por_vencer',
        7,
        { estado: 'por_vencer', vence_en, renovado: true },
        CREADA,
        hoy,
      ),
    ).toBe(false);
  });

  it('CP-NOT-15: curso_desaprobado con 0 días en el momento; con días, después', () => {
    const desaprobado_en = new Date('2026-12-15T03:30:00Z'); // 22:30 del 14/12 en Lima
    expect(
      seDispara(
        'curso_desaprobado',
        0,
        { estado: 'desaprobado', desaprobado_en },
        CREADA,
        desaprobado_en,
      ),
    ).toBe(true);
    expect(
      seDispara(
        'curso_desaprobado',
        1,
        { estado: 'desaprobado', desaprobado_en },
        CREADA,
        a07('2026-12-15'),
      ),
    ).toBe(true);
    expect(
      seDispara(
        'curso_desaprobado',
        2,
        { estado: 'desaprobado', desaprobado_en },
        CREADA,
        a07('2026-12-15'),
      ),
    ).toBe(false);
    // Volvió a completado con el intento extra: ya no.
    expect(
      seDispara(
        'curso_desaprobado',
        0,
        { estado: 'completado', desaprobado_en },
        CREADA,
        a07('2026-12-15'),
      ),
    ).toBe(false);
    // Desaprobó antes de que existiera la automatización.
    expect(
      seDispara(
        'curso_desaprobado',
        0,
        { estado: 'desaprobado', desaprobado_en: new Date('2026-11-01T15:00:00Z') },
        CREADA,
        a07('2026-12-15'),
      ),
    ).toBe(false);
  });
});

describe('textos de la pantalla y de la bitácora', () => {
  it('«Cuando …» según el evento y los días', () => {
    expect(textoCuando('matricula_creada', 0)).toBe('se crea una matrícula');
    expect(textoCuando('inactividad', 7)).toBe('el trabajador pasa 7 días sin avanzar en su curso');
    expect(textoCuando('curso_por_vencer', 1)).toBe('falta 1 día para la fecha límite del curso');
  });

  it('GET /envios enmascara el correo y el celular', () => {
    expect(enmascararDestino('correo', 'juan.quispe@andina.pe')).toBe('ju•••@andina.pe');
    expect(enmascararDestino('whatsapp', '987654321')).toBe('+51 987 *** 321');
  });
});
