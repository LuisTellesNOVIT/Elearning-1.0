import { describe, expect, it } from 'vitest';
import {
  canalDeOrigen,
  elegirPrimerCurso,
  LIMITES_ACTIVACION,
  MENSAJES_ACTIVACION,
  PASOS_ACTIVACION,
  transicionActivacionValida,
} from '../index.js';

const m = (id: string, curso: string, estado: string, fecha: string | null = null) => ({
  id,
  curso_id: curso,
  estado,
  fecha_limite: fecha === null ? null : new Date(`${fecha}T00:00:00Z`),
});

describe('RN-ACT-08 · canal de origen (P-123 #222)', () => {
  it('CP-ACT-28: o=qr_constancia, afiche y enlace_empresa se guardan; sin o= o con otro valor, directo', () => {
    expect(canalDeOrigen('qr_constancia')).toBe('qr_constancia');
    expect(canalDeOrigen('afiche')).toBe('afiche');
    expect(canalDeOrigen(' ENLACE_EMPRESA ')).toBe('enlace_empresa');
    expect(canalDeOrigen(undefined)).toBe('directo');
    expect(canalDeOrigen('')).toBe('directo');
    expect(canalDeOrigen('solicitud')).toBe('directo');
    expect(canalDeOrigen('<script>')).toBe('directo');
  });
});

describe('RN-ACT-08 · primer curso (P-123 #222)', () => {
  it('CP-ACT-03: el curso base si no está aprobado', () => {
    const base = m('b', 'sst', 'no_iniciado');
    expect(elegirPrimerCurso([m('a', 'alt', 'en_curso', '2026-12-20'), base], 'sst')).toBe(base);
  });

  it('con el curso base aprobado, la abierta con la fecha límite más próxima; sin fecha al final', () => {
    const lista = [
      m('b', 'sst', 'aprobado'),
      m('x', 'x', 'no_iniciado'),
      m('y', 'y', 'en_curso', '2027-01-10'),
      m('z', 'z', 'desaprobado', '2026-12-30'),
      m('v', 'v', 'vencido', '2026-12-15'),
    ];
    expect(elegirPrimerCurso(lista, 'sst')?.id).toBe('z');
    expect(elegirPrimerCurso([m('x', 'x', 'no_iniciado')], null)?.id).toBe('x');
  });

  it('sin matrículas abiertas, Inicio (null)', () => {
    expect(elegirPrimerCurso([m('b', 'sst', 'aprobado'), m('c', 'c', 'cerrado')], 'sst')).toBe(
      null,
    );
    expect(elegirPrimerCurso([], 'sst')).toBe(null);
  });
});

describe('08 · activacion.paso', () => {
  it('solo las transiciones de 08; cualquier otra es TRANSICION_INVALIDA', () => {
    const validas = [
      ['dni', 'identidad'],
      ['identidad', 'correo'],
      ['identidad', 'bloqueada'],
      ['bloqueada', 'identidad'],
      ['correo', 'codigo'],
      ['codigo', 'correo'],
      ['codigo', 'pin'],
      ['pin', 'completada'],
    ];
    for (const de of PASOS_ACTIVACION) {
      for (const a of PASOS_ACTIVACION) {
        const listada = validas.some(([x, y]) => x === de && y === a);
        expect(transicionActivacionValida(de, a), `${de} → ${a}`).toBe(listada);
      }
    }
  });
});

describe('RN-ACT-03 a RN-ACT-10 · límites y mensajes', () => {
  it('los límites y los textos de la especificación', () => {
    expect(LIMITES_ACTIVACION.busquedas).toBe(10);
    expect(LIMITES_ACTIVACION.ventanaBusquedasMs).toBe(600_000);
    expect(LIMITES_ACTIVACION.intentosIdentidad).toBe(3);
    expect(LIMITES_ACTIVACION.bloqueoIdentidadMs).toBe(1_800_000);
    expect(LIMITES_ACTIVACION.vigenciaCodigoMin).toBe(10);
    expect(LIMITES_ACTIVACION.codigosPorHora).toBe(3);
    expect(LIMITES_ACTIVACION.enviosCodigoPorHora).toBe(
      1 + LIMITES_ACTIVACION.reenviosCodigoPorHora,
    );
    expect(LIMITES_ACTIVACION.enlacesPorHora).toBe(3);
    expect(MENSAJES_ACTIVACION.polizaNoVigente).toBe(
      'La póliza de tu empresa no está vigente. Consulta con tu empresa.',
    );
    expect(MENSAJES_ACTIVACION.correoLimite).toBe(
      'Este correo ya activó 2 cuentas. Usa tu propio correo o pide a tu supervisor el modo charla.',
    );
    expect(MENSAJES_ACTIVACION.privacidadObligatoria).toBe(
      'Debes aceptar la política de privacidad para continuar.',
    );
  });
});
