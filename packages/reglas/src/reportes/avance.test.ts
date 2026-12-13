import { describe, expect, it } from 'vitest';
import type { EstadoVisible } from '../matricula/matricula.js';
import {
  detallePorTrabajador,
  fechaReporte,
  indicadoresAvance,
  MENSAJES_REPORTE,
  type ParReporte,
  periodoReporte,
  porGrupo,
  proximaEjecucion,
  textoAvance,
  textoNota,
  type TrabajadorDelReporte,
  validarDestinatarios,
} from './avance.js';
import { indicadoresCumplimiento } from './cumplimiento.js';

const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const HOY = dia('2026-12-04');

const par = (
  usuario: string,
  estado: EstadoVisible | null,
  extra: Partial<ParReporte> = {},
): ParReporte => ({
  usuario_id: usuario,
  sede_id: 'lima',
  area_id: 'operaciones',
  curso_id: 'SST',
  alto_riesgo: false,
  obligatorio: true,
  usuario_activo: true,
  estado,
  fecha_limite: null,
  nota: null,
  eliminado: false,
  ...extra,
});

const trabajador = (id: string): TrabajadorDelReporte => ({
  usuario_id: id,
  nombre: `Trabajador ${id}`,
  nro_documento: '40000000',
  cargo: 'Operario de planta',
  sede: 'Planta Lima',
  area: 'Operaciones',
});

describe('RN-REP-02 · programación del reporte de avance (P-102 #200)', () => {
  it('CP-REP-01: el sábado 12/12/2026 el semanal va el lunes 14/12 y el mensual el 01/01/2027, a las 08:00 de Lima', () => {
    // 10:00 de Lima del sábado.
    const sabado = new Date('2026-12-12T15:00:00Z');
    expect(proximaEjecucion('semanal', sabado).toISOString()).toBe('2026-12-14T13:00:00.000Z');
    expect(proximaEjecucion('mensual', sabado).toISOString()).toBe('2027-01-01T13:00:00.000Z');
  });

  it('CP-REP-01: siempre después de ahora (el mismo lunes o el mismo día 1 a las 08:00 pasa al siguiente)', () => {
    const lunes = new Date('2026-12-14T13:00:00Z');
    expect(proximaEjecucion('semanal', lunes).toISOString()).toBe('2026-12-21T13:00:00.000Z');
    // Lunes a las 07:59 de Lima: todavía hoy.
    expect(proximaEjecucion('semanal', new Date('2026-12-14T12:59:00Z')).toISOString()).toBe(
      '2026-12-14T13:00:00.000Z',
    );
    expect(proximaEjecucion('mensual', new Date('2027-01-01T13:00:00Z')).toISOString()).toBe(
      '2027-02-01T13:00:00.000Z',
    );
    // 31/12 a las 23:30 de Lima ya es 01/01 en UTC: el día de Lima manda.
    expect(proximaEjecucion('mensual', new Date('2027-01-01T04:30:00Z')).toISOString()).toBe(
      '2027-01-01T13:00:00.000Z',
    );
  });

  it('CP-REP-02: sin destinatarios, con 11 o con «maria@» responde con los mensajes de P-102', () => {
    expect(validarDestinatarios('correo', [])).toEqual({
      ok: false,
      errores: [{ indice: null, mensaje: 'Agrega al menos un destinatario.' }],
    });
    const once = Array.from({ length: 11 }, (_, i) => `persona${i}@andina.pe`);
    expect(validarDestinatarios('correo', once)).toEqual({
      ok: false,
      errores: [{ indice: null, mensaje: 'Puedes agregar hasta 10 destinatarios.' }],
    });
    expect(validarDestinatarios('correo', ['maria@'])).toEqual({
      ok: false,
      errores: [{ indice: 0, mensaje: 'maria@ no es un correo válido.' }],
    });
  });

  it('RN-REP-02: correos de cualquier dominio, en minúscula y sin repetir; 10 es el máximo', () => {
    const diez = Array.from({ length: 10 }, (_, i) => `Persona${i}@Gmail.com`);
    const r = validarDestinatarios('correo', [...diez, ' persona0@gmail.com ']);
    // 11 escritos, pero uno repetido: se guardan 10.
    expect(r.ok).toBe(false);
    expect(validarDestinatarios('correo', diez)).toEqual({
      ok: true,
      valores: diez.map((d) => d.toLowerCase()),
    });
    expect(validarDestinatarios('correo', ['a@x.pe', 'A@X.PE'])).toEqual({
      ok: true,
      valores: ['a@x.pe'],
    });
  });

  it('RN-REP-02: los celulares de WhatsApp se guardan como +519XXXXXXXX; otro valor no aceptó WhatsApp', () => {
    expect(validarDestinatarios('whatsapp', ['987654321', '+51 912 345 678'])).toEqual({
      ok: true,
      valores: ['+51987654321', '+51912345678'],
    });
    expect(validarDestinatarios('whatsapp', ['12345'])).toEqual({
      ok: false,
      errores: [{ indice: 0, mensaje: MENSAJES_REPORTE.sinWhatsapp('12345') }],
    });
  });
});

describe('RN-REP-04 · periodo del reporte (P-100 #198)', () => {
  it('a pedido va del primer día del mes a la fecha de corte, en hora de Lima', () => {
    expect(periodoReporte(new Date('2026-07-24T15:00:00Z'))).toEqual({
      desde: '2026-07-01',
      hasta: '2026-07-24',
    });
    // 01/08 a las 03:00 UTC aún es 31/07 en Lima.
    expect(periodoReporte(new Date('2026-08-01T03:00:00Z'))).toEqual({
      desde: '2026-07-01',
      hasta: '2026-07-31',
    });
  });

  it('el envío semanal cubre los 7 días anteriores y el mensual el mes anterior', () => {
    const lunes = new Date('2026-12-14T13:00:00Z');
    expect(periodoReporte(lunes, 'semanal')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
    const primero = new Date('2027-01-01T13:00:00Z');
    expect(periodoReporte(primero, 'mensual')).toEqual({
      desde: '2026-12-01',
      hasta: '2026-12-31',
    });
  });
});

describe('RN-REP-04 · indicadores del reporte de avance (P-100 #198, CP-REP-08)', () => {
  const pares: ParReporte[] = [
    // a: al día, 2 de 2, nota 16 y 18.
    par('a', 'aprobado', { nota: 16 }),
    par('a', 'por_vencer', { curso_id: 'EPP', nota: 18 }),
    // b: Vencido en SST, aprobado en EPP.
    par('b', 'vencido', { nota: 15, sede_id: 'arequipa', area_id: null }),
    par('b', 'aprobado', { curso_id: 'EPP', nota: 17, sede_id: 'arequipa', area_id: null }),
    // c: Atrasado (desaprobado) y sin nota en EPP.
    par('c', 'desaprobado', { nota: 10 }),
    par('c', 'en_curso', { curso_id: 'EPP' }),
    // d: no obligatorio (no está en el universo) y con nota.
    par('d', 'aprobado', { obligatorio: false, nota: 20 }),
    // e: inactivo (no cuenta en el cumplimiento, sí en Calificaciones).
    par('e', 'aprobado', { usuario_activo: false, nota: 14 }),
    // f: eliminado (ni cumplimiento ni Calificaciones).
    par('f', 'aprobado', { usuario_activo: false, eliminado: true, nota: 5 }),
  ];

  it('las cifras de cumplimiento son las del Tablero', () => {
    const r = indicadoresAvance({
      pares,
      hoy: HOY,
      periodo: { desde: '2026-12-01', hasta: '2026-12-04' },
      aprobaciones: [],
      cursosActivos: [],
    });
    const tablero = indicadoresCumplimiento(pares, HOY);
    expect(r.cumplimiento).toEqual(tablero.cumplimiento);
    expect(r.cumplimiento).toEqual({ asignados: 6, cumplen: 3, porcentaje: 50 });
    expect(r.trabajadores).toEqual(tablero.trabajadores);
    expect(r.trabajadores).toEqual({ trabajadores: 3, al_dia: 1 });
    expect(r.vencimientos).toEqual(tablero.vencimientos);
    expect(r.con_cursos_vencidos).toBe(1);
    // Vigentes: a (2), b (EPP) y d; no los inactivos ni los eliminados.
    expect(r.certificados_vigentes).toBe(4);
  });

  it('nota promedio igual al «Promedio general» de Calificaciones: sin eliminados ni filas sin nota', () => {
    const r = indicadoresAvance({
      pares,
      hoy: HOY,
      periodo: { desde: '2026-12-01', hasta: '2026-12-04' },
      aprobaciones: [],
      cursosActivos: [],
    });
    // (16 + 18 + 15 + 17 + 10 + 20 + 14) / 7 = 15.71 → 15.7
    expect(r.nota_promedio).toBe(15.7);
  });

  it('horas del periodo en horas con un decimal y por trabajador; cursos activos con sus obligatorios', () => {
    const r = indicadoresAvance({
      pares,
      hoy: HOY,
      periodo: { desde: '2026-12-01', hasta: '2026-12-04' },
      aprobaciones: [
        { usuario_id: 'a', emitido_en: dia('2026-12-01'), duracion_min: 90 },
        { usuario_id: 'b', emitido_en: dia('2026-12-04'), duracion_min: 45 },
        // Fuera del periodo.
        { usuario_id: 'a', emitido_en: dia('2026-11-30'), duracion_min: 600 },
        // De un eliminado.
        { usuario_id: 'f', emitido_en: dia('2026-12-02'), duracion_min: 600 },
      ],
      cursosActivos: [
        { curso_id: 'SST', obligatorio: true },
        { curso_id: 'EPP', obligatorio: true },
        { curso_id: 'RCP', obligatorio: false },
      ],
    });
    expect(r.horas).toEqual({ total: 2.3, por_trabajador: 0.8 });
    expect(r.cursos_activos).toEqual({ total: 3, obligatorios: 2 });
  });

  it('detalle por trabajador: de menor a mayor cumplimiento, con avance, por vencer, nota y estado', () => {
    const datos = new Map(['a', 'b', 'c', 'd', 'e'].map((id) => [id, trabajador(id)]));
    const filas = detallePorTrabajador(pares, datos, HOY);
    expect(
      filas.map((f) => [f.usuario_id, textoAvance(f.avance), f.por_vencer, f.nota_promedio]),
    ).toEqual([
      ['c', '0/2 · 0 %', 0, 10],
      ['b', '1/2 · 50 %', 0, 16],
      ['a', '2/2 · 100 %', 1, 17],
    ]);
    expect(filas.map((f) => f.estado)).toEqual(['atrasado', 'vencido', 'al_dia']);
  });

  it('una fecha límite vencida sin aprobar deja al trabajador «Atrasado»', () => {
    const filas = detallePorTrabajador(
      [par('g', 'en_curso', { fecha_limite: dia('2026-12-03') })],
      new Map([['g', trabajador('g')]]),
      HOY,
    );
    expect(filas[0]?.estado).toBe('atrasado');
  });

  it('cumplimiento por área y por sede con trabajadores, vencidos y nota promedio', () => {
    expect(porGrupo(pares, 'area_id')).toEqual([
      {
        id: 'operaciones',
        asignados: 4,
        cumplen: 2,
        porcentaje: 50,
        trabajadores: 2,
        vencidos: 0,
        // a (16, 18), c (10), d (20) y e (14): el promedio de Calificaciones del área.
        nota_promedio: 15.6,
      },
      {
        id: null,
        asignados: 2,
        cumplen: 1,
        porcentaje: 50,
        trabajadores: 1,
        vencidos: 1,
        nota_promedio: 16,
      },
    ]);
  });

  it('textos del formato', () => {
    expect(fechaReporte('2026-07-01')).toBe('01 jul 2026');
    expect(textoNota(15.75)).toBe('15.8/20');
    expect(textoNota(null)).toBe('—');
    expect(MENSAJES_REPORTE.muestra(1240)).toBe(
      'Muestra de 10 de 1,240 trabajadores. El detalle completo va en el Excel.',
    );
  });
});
