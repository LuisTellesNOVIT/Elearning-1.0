import { describe, expect, it } from 'vitest';
import { concordar } from '../notificaciones/concordancia.js';
import { CURSOS_CON_LISTA, listaPractica, LISTAS_PRACTICA } from './listas.js';
import {
  cifrasPractica,
  CONFIG_PRACTICA_INICIAL,
  type ConfigConActivaciones,
  configPracticaVigente,
  cursoConPractica,
  leerPasos,
  MENSAJES_PRACTICA,
  motivoNoRegistra,
  nuevasActivaciones,
  type PasoMarcado,
  pasoMasReforzado,
  resultadoPractica,
  situacionPractica,
  type UltimaPractica,
  validarConfigPractica,
  validarPasos,
} from './practicas.js';

// T-170 (#621): RN-PRA-01 a RN-PRA-10, sin base ni red.

const dia = (t: string) => new Date(`${t}T00:00:00Z`);
const iso = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
const inicial = (o: Partial<ConfigConActivaciones> = {}): ConfigConActivaciones => ({
  ...CONFIG_PRACTICA_INICIAL,
  cursos: ['LOTO'],
  activaciones: { LOTO: '2027-01-01' },
  ...o,
});
const marcar = (...mal: string[]): PasoMarcado[] =>
  (listaPractica('LOTO')?.pasos ?? []).map((p) => ({ id: p.id, bien: !mal.includes(p.id) }));
const pasos = (...mal: string[]) => {
  const r = validarPasos('LOTO', marcar(...mal));
  if (!r.ok) throw new Error(r.error.mensaje);
  return r.valor;
};

describe('Lista de pasos (RN-PRA-03)', () => {
  it('LOTO tiene seis pasos y los cuatro últimos son críticos', () => {
    expect(listaPractica('LOTO')?.pasos.map((p) => [p.titulo, p.critico])).toEqual([
      ['Se prepara', false],
      ['Apaga', false],
      ['Aísla', true],
      ['Bloquea y etiqueta', true],
      ['Libera', true],
      ['Verifica', true],
    ]);
    expect(listaPractica('SST')).toBeUndefined();
    expect(listaPractica('toString')).toBeUndefined();
  });

  it('en cada lista los identificadores no se repiten', () => {
    for (const { pasos: lista } of Object.values(LISTAS_PRACTICA)) {
      expect(new Set(lista.map((p) => p.id)).size).toBe(lista.length);
    }
    expect(CURSOS_CON_LISTA).toEqual(['LOTO']);
  });
});

describe('Configuración (RN-PRA-01 y RN-PRA-02)', () => {
  it('manda la de la empresa, después la general y al final la inicial', () => {
    const general = inicial({ plazo_dias: 60 });
    const propia = inicial({ plazo_dias: 7 });
    const desde = dia('2026-12-01');
    expect(configPracticaVigente(propia, general, desde).plazo_dias).toBe(7);
    expect(configPracticaVigente(null, general, desde).plazo_dias).toBe(60);
    expect(configPracticaVigente(null, null, desde)).toEqual({
      ...CONFIG_PRACTICA_INICIAL,
      cursos: ['LOTO'],
      activaciones: { LOTO: '2026-12-01' },
    });
  });

  it('solo acepta los valores aprobados', () => {
    const r = validarConfigPractica({
      ...CONFIG_PRACTICA_INICIAL,
      cursos: [],
      plazo_dias: 20,
      repeticion_dias: 5,
    });
    expect(r).toEqual({
      ok: false,
      errores: [
        { campo: 'cursos', mensaje: MENSAJES_PRACTICA.cursos },
        { campo: 'plazo_dias', mensaje: MENSAJES_PRACTICA.plazo },
        { campo: 'repeticion_dias', mensaje: MENSAJES_PRACTICA.repeticion },
      ],
    });
    expect(validarConfigPractica({ ...CONFIG_PRACTICA_INICIAL, cursos: ['SST'] })).toMatchObject({
      ok: false,
      errores: [{ mensaje: MENSAJES_PRACTICA.cursoSinLista }],
    });
    expect(
      validarConfigPractica({ ...CONFIG_PRACTICA_INICIAL, cursos: ['LOTO', 'LOTO'] }),
    ).toMatchObject({ ok: true, valor: { cursos: ['LOTO'] } });
  });

  it('apagada o sin el curso, no hay práctica', () => {
    expect(cursoConPractica(inicial(), 'LOTO')).toBe(true);
    expect(cursoConPractica(inicial({ activa: false }), 'LOTO')).toBe(false);
    expect(cursoConPractica(inicial({ cursos: [] }), 'LOTO')).toBe(false);
  });

  it('RN-PRA-04: un cambio conserva la fecha del curso; volver a activarlo empieza hoy', () => {
    const hoy = dia('2027-03-10');
    expect(nuevasActivaciones(inicial(), inicial({ plazo_dias: 7 }), hoy)).toEqual({
      LOTO: '2027-01-01',
    });
    expect(nuevasActivaciones(inicial({ activa: false }), inicial(), hoy)).toEqual({
      LOTO: '2027-03-10',
    });
    expect(nuevasActivaciones(inicial(), inicial({ activa: false }), hoy)).toEqual({});
  });
});

describe('Estado (RN-PRA-04 y RN-PRA-07)', () => {
  const ver = (
    hoy: string,
    ultima: Partial<UltimaPractica> | null = null,
    emitido = '2027-02-01',
  ) => {
    const s = situacionPractica({
      certificado: { emitido_en: dia(emitido) },
      activada: '2027-01-01',
      plazo_dias: 30,
      hoy: dia(hoy),
      ultima:
        ultima === null
          ? null
          : {
              resultado: 'demostrada',
              registrada: dia('2027-02-10'),
              vigente_hasta: null,
              proxima_en: null,
              certificado_revocado: false,
              ...ultima,
            },
    });
    return [s.estado, iso(s.hasta), s.fuera_de_plazo];
  };

  it('sin registro queda pendiente, 30 días desde que aprobó', () => {
    expect(ver('2027-02-01')).toEqual(['pendiente', '2027-03-03', false]);
    expect(ver('2027-03-03')).toEqual(['pendiente', '2027-03-03', false]);
    expect(ver('2027-03-04')).toEqual(['pendiente', '2027-03-03', true]);
  });

  it('quien aprobó antes de que se activara la práctica cuenta desde la activación', () => {
    expect(ver('2027-01-05', null, '2026-06-01')).toEqual(['pendiente', '2027-01-31', false]);
  });

  it('demostrada vale hasta su último día y después vuelve a pendiente con otro plazo', () => {
    const u = { vigente_hasta: dia('2027-08-10') };
    expect(ver('2027-08-10', u)).toEqual(['demostrada', null, false]);
    expect(ver('2027-08-11', u)).toEqual(['pendiente', '2027-09-09', false]);
  });

  it('por reforzar espera la próxima fecha y pasada queda fuera de plazo', () => {
    const u = { resultado: 'por_reforzar', proxima_en: dia('2027-02-17') } as const;
    expect(ver('2027-02-17', u)).toEqual(['por_reforzar', '2027-02-17', false]);
    expect(ver('2027-02-18', u)).toEqual(['por_reforzar', '2027-02-17', true]);
    // Volvió a aprobar: empieza de nuevo.
    expect(ver('2027-05-02', u, '2027-05-01')).toEqual(['pendiente', '2027-05-31', false]);
  });

  it('el registro de un certificado revocado no cuenta', () => {
    const u = { vigente_hasta: dia('2028-02-01'), certificado_revocado: true };
    expect(ver('2027-02-12', u)).toEqual(['pendiente', '2027-03-03', false]);
  });
});

describe('Registro (RN-PRA-05 a RN-PRA-08)', () => {
  it('pide todos los pasos, una vez cada uno', () => {
    expect(pasos()).toHaveLength(6);
    const casos: PasoMarcado[][] = [
      [],
      marcar().slice(1),
      [...marcar().slice(1), { id: 'otro', bien: true }],
      [...marcar(), { id: 'apaga', bien: false }],
      [...marcar().slice(1), { id: 'apaga', bien: false }],
    ];
    for (const c of casos) {
      expect(validarPasos('LOTO', c)).toMatchObject({
        ok: false,
        error: { regla: 'RN-PRA-06', mensaje: MENSAJES_PRACTICA.faltanPasos },
      });
    }
    expect(validarPasos('SST', []).ok).toBe(false);
  });

  it('todos bien es «Demostrada» y vence con el certificado o a los 6 meses', () => {
    const hoy = dia('2027-08-31');
    const con = (vigencia: 'certificado' | 'seis_meses', vence: string) =>
      iso(
        resultadoPractica(pasos(), { vigencia, repeticion_dias: 7 }, hoy, dia(vence)).vigente_hasta,
      );
    expect(con('certificado', '2028-08-01')).toBe('2028-08-01');
    expect(con('seis_meses', '2028-08-01')).toBe('2028-02-29');
    // Nunca más que el certificado.
    expect(con('seis_meses', '2027-10-01')).toBe('2027-10-01');
  });

  it('un solo paso «A reforzar» la deja «Por reforzar» a los días configurados', () => {
    const r = resultadoPractica(
      pasos('apaga'),
      { vigencia: 'certificado', repeticion_dias: 15 },
      dia('2027-02-20'),
      dia('2028-01-01'),
    );
    expect([r.resultado, iso(r.proxima_en), r.vigente_hasta]).toEqual([
      'por_reforzar',
      '2027-03-07',
      null,
    ]);
  });

  it('nadie registra la suya; la de un supervisor, solo el admin', () => {
    const pedro = { id: 'pedro', admin: false, sedes: ['lima'] };
    const maria = { id: 'maria', admin: true, sedes: [] };
    const rosa = { id: 'rosa', sede_id: 'lima', supervisor: false };
    const elena = { id: 'elena', sede_id: 'callao', supervisor: false };
    const jefe = { id: 'jefe', sede_id: 'lima', supervisor: true };
    const ambos = 'supervisor_y_admin' as const;
    expect(motivoNoRegistra(pedro, rosa, ambos)).toBeNull();
    expect(motivoNoRegistra(maria, rosa, ambos)).toBeNull();
    expect(motivoNoRegistra(pedro, elena, ambos)).toBe(MENSAJES_PRACTICA.soloSupervisor);
    expect(motivoNoRegistra(pedro, jefe, ambos)).toBe(MENSAJES_PRACTICA.deSupervisor);
    expect(motivoNoRegistra(maria, jefe, ambos)).toBeNull();
    for (const q of [pedro, maria])
      expect(motivoNoRegistra(q, { id: q.id, sede_id: 'lima', supervisor: false }, ambos)).toBe(
        MENSAJES_PRACTICA.propia,
      );
    // «Solo supervisor»: el admin conserva la de los supervisores.
    expect(motivoNoRegistra(maria, rosa, 'supervisor')).toBe(MENSAJES_PRACTICA.soloSupervisor);
    expect(motivoNoRegistra(maria, jefe, 'supervisor')).toBeNull();
    expect(motivoNoRegistra({ ...maria, sedes: ['lima'] }, rosa, 'supervisor')).toBeNull();
  });

  it('lee la copia guardada e ignora lo que no tenga su forma', () => {
    expect(leerPasos(JSON.parse(JSON.stringify(pasos('libera'))))).toEqual(pasos('libera'));
    expect(leerPasos([null, 3, { id: 'x' }])).toEqual([]);
    expect(leerPasos('x')).toEqual([]);
  });
});

describe('Reporte (RN-PRA-09)', () => {
  it('cuenta por estado y da el porcentaje demostrado', () => {
    const s = (estado: 'pendiente' | 'demostrada' | 'por_reforzar', fuera = false) => ({
      estado,
      fuera_de_plazo: fuera,
    });
    expect(cifrasPractica([s('demostrada'), s('pendiente', true), s('por_reforzar')])).toEqual({
      total: 3,
      demostradas: 1,
      por_reforzar: 1,
      pendientes: 1,
      fuera_de_plazo: 1,
      demostrada_pct: 33,
    });
    expect(cifrasPractica([]).demostrada_pct).toBeNull();
  });

  it('el paso que más se refuerza, sobre las prácticas por reforzar', () => {
    expect(pasoMasReforzado([pasos(), pasos('libera', 'aisla'), pasos('libera')])).toMatchObject({
      id: 'libera',
      veces: 2,
      de: 2,
    });
    expect(pasoMasReforzado([pasos()])).toBeNull();
  });
});

it('RN-NOT-08: los avisos dicen «1 práctica», no «1 prácticas»', () => {
  expect(
    concordar('Tienes {{cantidad}} prácticas en el puesto por registrar', { cantidad: '1' }),
  ).toBe('Tienes {{cantidad}} práctica en el puesto por registrar');
});
