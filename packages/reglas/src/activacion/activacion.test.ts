import { describe, expect, it } from 'vitest';
import {
  apellidoCoincide,
  diaDeLima,
  enmascararNombre,
  esRenovacionContinua,
  estaEnHueco,
  MENSAJE_PIN_TRIVIAL,
  MENSAJE_POLIZA_NO_VIGENTE,
  mensajeApellidoNoCoincide,
  polizaVigente,
  porcentajeActivacion,
  siguienteSello,
  validarPin,
  type AsistenciaCharla,
  type TrabajadorEnPlanilla,
} from '../index.js';

const d = (s: string): Date => new Date(`${s}T00:00:00Z`);

describe('RN-ACT-02 · póliza vigente, renovación continua y hueco (decisión #35)', () => {
  const p2026 = {
    id: 'p2026',
    vigencia_desde: d('2026-01-01'),
    vigencia_hasta: d('2026-12-31'),
    estado: 'vigente' as const,
  };

  it('CP-ACT-18: la póliza que empieza el 01/01/2027 renueva sin hueco la que vence el 31/12/2026', () => {
    const p2027 = {
      id: 'p2027',
      vigencia_desde: d('2027-01-01'),
      vigencia_hasta: d('2027-12-31'),
      estado: 'vigente' as const,
    };
    expect(esRenovacionContinua(p2026, p2027)).toBe(true);
    expect(polizaVigente([p2026, p2027], d('2027-01-02'))?.id).toBe('p2027');
    expect(estaEnHueco([p2026, p2027], d('2027-01-02'))).toBe(false);
  });

  it('CP-ACT-19: hueco del 01 al 09/01/2027, el 10/01 vuelve y con dos vigentes cuenta la más reciente', () => {
    const p10 = {
      id: 'p10',
      vigencia_desde: d('2027-01-10'),
      vigencia_hasta: d('2027-12-31'),
      estado: 'vigente' as const,
    };
    const pFeb = {
      id: 'pFeb',
      vigencia_desde: d('2027-02-01'),
      vigencia_hasta: d('2028-01-31'),
      estado: 'vigente' as const,
    };
    expect(esRenovacionContinua(p2026, p10)).toBe(false);
    expect(polizaVigente([p2026, p10], d('2027-01-05'))).toBeNull();
    expect(estaEnHueco([p2026, p10], d('2027-01-05'))).toBe(true);
    expect(polizaVigente([p2026, p10], d('2027-01-10'))?.id).toBe('p10');
    expect(polizaVigente([p2026, p10, pFeb], d('2027-02-01'))?.id).toBe('pFeb');
    expect(MENSAJE_POLIZA_NO_VIGENTE).toBe(
      'La póliza de tu empresa no está vigente. Consulta con tu empresa.',
    );
  });

  it('RN-ACT-02: los extremos de la vigencia cuentan y una póliza anulada nunca está vigente', () => {
    expect(polizaVigente([p2026], d('2026-01-01'))?.id).toBe('p2026');
    expect(polizaVigente([p2026], d('2026-12-31'))?.id).toBe('p2026');
    expect(polizaVigente([{ ...p2026, estado: 'anulada' }], d('2026-06-01'))).toBeNull();
    expect(esRenovacionContinua(p2026, { vigencia_desde: d('2027-01-02') })).toBe(false);
  });

  it('el día se toma en hora de Lima: las 23:30 del 31/12 en Lima ya son 01/01 en UTC', () => {
    expect(diaDeLima(new Date('2027-01-01T04:30:00Z')).toISOString().slice(0, 10)).toBe(
      '2026-12-31',
    );
    expect(diaDeLima(new Date('2027-01-01T05:00:00Z')).toISOString().slice(0, 10)).toBe(
      '2027-01-01',
    );
  });
});

describe('RN-ACT-13 · % de activación (decisión #34)', () => {
  const hoy = d('2026-12-04');
  const planilla = (activos: number, pendientes: number): TrabajadorEnPlanilla[] => [
    ...Array.from({ length: activos }, (_, i) => ({
      usuario_id: `a${i}`,
      baja_en: null,
      usuario_estado: 'activo' as const,
    })),
    ...Array.from({ length: pendientes }, (_, i) => ({
      usuario_id: `p${i}`,
      baja_en: null,
      usuario_estado: 'pre_matriculado' as const,
    })),
  ];
  const charla = (usuario_id: string, fecha = '2026-11-20'): AsistenciaCharla => ({
    usuario_id,
    charla_estado: 'cerrada',
    // charla.fecha es un instante: la charla de la mañana en Lima.
    fecha: new Date(`${fecha}T10:00:00-05:00`),
  });

  it('CP-ACT-14: 31 de 40 (78 %); al registrar uno más en una charla, 32 de 40 (80 %)', () => {
    const base = { planilla: planilla(28, 12), trabajadoresPlanilla: 40, hoy };
    const antes = porcentajeActivacion({
      ...base,
      asistencias: [charla('p0'), charla('p1'), charla('p2')],
    });
    expect(antes).toEqual({ activados: 31, total: 40, porcentaje: 78 });
    const despues = porcentajeActivacion({
      ...base,
      asistencias: [charla('p0'), charla('p1'), charla('p2'), charla('p3')],
    });
    expect(despues).toEqual({ activados: 32, total: 40, porcentaje: 80 });
  });

  it('RN-ACT-13: no cuenta dos veces al activado que además fue a una charla; bloqueado cuenta', () => {
    const r = porcentajeActivacion({
      planilla: [
        { usuario_id: 'x', baja_en: null, usuario_estado: 'activo' },
        { usuario_id: 'y', baja_en: null, usuario_estado: 'bloqueado' },
        { usuario_id: 'z', baja_en: null, usuario_estado: 'invitado' },
      ],
      asistencias: [charla('x'), charla('x')],
      trabajadoresPlanilla: 3,
      hoy,
    });
    expect(r).toEqual({ activados: 2, total: 3, porcentaje: 67 });
  });

  it('RN-ACT-13: no cuentan las bajas, las charlas abiertas o anuladas, ni las de hace más de 12 meses', () => {
    const r = porcentajeActivacion({
      planilla: [
        { usuario_id: 'baja', baja_en: d('2026-10-01'), usuario_estado: 'activo' },
        { usuario_id: 'abierta', baja_en: null, usuario_estado: 'pre_matriculado' },
        { usuario_id: 'anulada', baja_en: null, usuario_estado: 'pre_matriculado' },
        { usuario_id: 'vieja', baja_en: null, usuario_estado: 'pre_matriculado' },
        { usuario_id: 'justo', baja_en: null, usuario_estado: 'pre_matriculado' },
      ],
      asistencias: [
        { usuario_id: 'abierta', charla_estado: 'abierta', fecha: d('2026-11-01') },
        { usuario_id: 'anulada', charla_estado: 'anulada', fecha: d('2026-11-01') },
        charla('vieja', '2025-12-04'),
        charla('justo', '2025-12-05'),
      ],
      trabajadoresPlanilla: 4,
      hoy,
    });
    expect(r).toEqual({ activados: 1, total: 4, porcentaje: 25 });
  });

  it('RN-ACT-11: el aprobado por solicitud no cuenta hasta estar en la planilla', () => {
    const asistencias = [charla('aprobado')];
    const sinIncluir = porcentajeActivacion({
      planilla: planilla(1, 1),
      asistencias,
      trabajadoresPlanilla: 2,
      hoy,
    });
    expect(sinIncluir.activados).toBe(1);
    const incluido = porcentajeActivacion({
      planilla: [
        ...planilla(1, 1),
        { usuario_id: 'aprobado', baja_en: null, usuario_estado: 'activo' },
      ],
      asistencias,
      trabajadoresPlanilla: 3,
      hoy,
    });
    expect(incluido.activados).toBe(2);
  });

  it.each([
    ['19:30', '2026-12-16T00:30:00Z'],
    ['23:59', '2026-12-16T04:59:00Z'],
  ])(
    'CP-ACT-13 · CP-ACT-14 (bug #329): la charla de hoy a las %s de Lima cuenta aunque en UTC ya sea mañana',
    (_hora, instante) => {
      const ahora = new Date(instante);
      const r = porcentajeActivacion({
        planilla: planilla(0, 1),
        asistencias: [{ usuario_id: 'p0', charla_estado: 'cerrada', fecha: ahora }],
        trabajadoresPlanilla: 1,
        hoy: diaDeLima(ahora),
      });
      expect(r.porcentaje).toBe(100);
    },
  );

  it('RN-ACT-13 (bug #329): la ventana de 12 meses se cuenta por el día de Lima de la charla', () => {
    const hoyLima = d('2026-12-15');
    const cuenta = (fecha: string) =>
      porcentajeActivacion({
        planilla: planilla(0, 1),
        asistencias: [{ usuario_id: 'p0', charla_estado: 'cerrada', fecha: new Date(fecha) }],
        trabajadoresPlanilla: 1,
        hoy: hoyLima,
      }).activados;
    // 15/12/2025 a las 20:00 de Lima (16/12 en UTC): hace 12 meses justos, ya no cuenta.
    expect(cuenta('2025-12-16T01:00:00Z')).toBe(0);
    // 16/12/2025 a las 08:00 de Lima: dentro de los 12 meses.
    expect(cuenta('2025-12-16T13:00:00Z')).toBe(1);
    // 16/12/2026 a las 00:30 de Lima: mañana, todavía no cuenta.
    expect(cuenta('2026-12-16T05:30:00Z')).toBe(0);
  });

  it('RN-ACT-13: sin planilla el porcentaje es 0', () => {
    expect(
      porcentajeActivacion({ planilla: [], asistencias: [], trabajadoresPlanilla: 0, hoy }),
    ).toEqual({
      activados: 0,
      total: 0,
      porcentaje: 0,
    });
  });
});

describe('RN-ACT-14 · sello «Capacitación SST al día»', () => {
  it('CP-ACT-14: con 80 % el sello pasa de en_progreso a otorgado, también en el recálculo del panel', () => {
    expect(
      siguienteSello({ estado: 'en_progreso', dias_bajo_umbral: 3 }, 80, { nuevoDia: false }),
    ).toEqual({
      estado: 'otorgado',
      dias_bajo_umbral: 0,
      transicion: 'otorgado',
    });
    expect(siguienteSello(null, 78)).toEqual({
      estado: 'en_progreso',
      dias_bajo_umbral: 1,
      transicion: null,
    });
  });

  it('RN-ACT-14: se pierde al séptimo día seguido bajo el 80 % y vuelve al llegar otra vez al 80 %', () => {
    let sello = { estado: 'otorgado' as const, dias_bajo_umbral: 0 } as Parameters<
      typeof siguienteSello
    >[0];
    for (let dia = 1; dia <= 6; dia++) {
      const r = siguienteSello(sello, 79);
      expect(r).toMatchObject({ estado: 'otorgado', dias_bajo_umbral: dia, transicion: null });
      sello = r;
    }
    const septimo = siguienteSello(sello, 79);
    expect(septimo).toEqual({ estado: 'perdido', dias_bajo_umbral: 7, transicion: 'perdido' });
    expect(siguienteSello(septimo, 85)).toEqual({
      estado: 'otorgado',
      dias_bajo_umbral: 0,
      transicion: 'otorgado',
    });
  });

  it('RN-ACT-14: un día al 80 % reinicia la cuenta; el recálculo del panel no suma días', () => {
    const r = siguienteSello({ estado: 'otorgado', dias_bajo_umbral: 6 }, 80);
    expect(r).toEqual({ estado: 'otorgado', dias_bajo_umbral: 0, transicion: null });
    expect(
      siguienteSello({ estado: 'otorgado', dias_bajo_umbral: 6 }, 50, { nuevoDia: false }),
    ).toEqual({
      estado: 'otorgado',
      dias_bajo_umbral: 6,
      transicion: null,
    });
  });
});

describe('RN-ACT-03 y RN-ACT-04 · identidad', () => {
  it('CP-ACT-03: antes de verificar solo se ve «JUAN A. Q. M.»', () => {
    expect(enmascararNombre('Juan Alberto', 'Quispe', 'Mamani')).toBe('JUAN A. Q. M.');
    expect(enmascararNombre('  josé  ', 'Ñahui', null)).toBe('JOSÉ Ñ.');
  });

  it('CP-ACT-03: acepta «mámani» sin importar tildes, mayúsculas ni espacios dobles', () => {
    const juan = { apellido_paterno: 'Quispe', apellido_materno: 'Mamani' };
    expect(apellidoCoincide('mámani', juan)).toBe(true);
    expect(apellidoCoincide('  MAMANI ', juan)).toBe(true);
    expect(apellidoCoincide('Quispe', juan)).toBe(false);
    expect(
      apellidoCoincide('de  la Cruz', { apellido_paterno: 'Ríos', apellido_materno: 'De la Cruz' }),
    ).toBe(true);
  });

  it('RN-ACT-04: sin segundo apellido se compara con el primero', () => {
    expect(apellidoCoincide('diaz', { apellido_paterno: 'Díaz', apellido_materno: null })).toBe(
      true,
    );
    expect(apellidoCoincide('diaz', { apellido_paterno: 'Díaz', apellido_materno: '  ' })).toBe(
      true,
    );
    expect(mensajeApellidoNoCoincide(2)).toBe('El apellido no coincide. Te quedan 2 intentos.');
  });
});

describe('RN-ACT-07 · PIN', () => {
  it('CP-ACT-08: rechaza 123456, 111111 y 578123 (4 dígitos seguidos del DNI 45781236)', () => {
    for (const [pin, motivo] of [
      ['123456', 'secuencia'],
      ['111111', 'repetido'],
      ['578123', 'documento'],
    ] as const) {
      const r = validarPin(pin, '45781236');
      expect(r.ok).toBe(false);
      expect(r.motivo).toBe(motivo);
      if (!r.ok)
        expect(r.error).toEqual({
          regla: 'RN-ACT-07',
          codigo: 'VALIDACION',
          mensaje: MENSAJE_PIN_TRIVIAL,
        });
    }
  });

  it('CP-ACT-03: acepta el PIN 274915; rechaza 654321, 012345 y lo que no son 6 dígitos', () => {
    expect(validarPin('274915', '45781236')).toEqual({ ok: true, valor: '274915' });
    for (const pin of ['654321', '012345', '12345', '1234567', '12a456']) {
      expect(validarPin(pin, '45781236').ok).toBe(false);
    }
  });
});
