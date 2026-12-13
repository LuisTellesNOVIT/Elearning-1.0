import { describe, expect, it } from 'vitest';
import {
  type EstadoScorm,
  segundosDeTiempo,
  SesionScorm,
  tiempo12,
  tiempoIso,
} from './scorm-runtime.js';

const alumno = { id: 'u-1', nombre: 'Quispe, Norma' };

function sesion(version: '1.2' | '2004', inicial: EstadoScorm | null = null) {
  const guardados: EstadoScorm[] = [];
  const s = new SesionScorm(version, inicial, alumno, (e) => guardados.push(e));
  return { s, guardados };
}

describe('RN-CUR-10 · SCORM 1.2 (CP-PRO-10)', () => {
  it('guarda la ubicación y el estado y retoma donde quedó', () => {
    const { s, guardados } = sesion('1.2');
    const api = s.api12();
    expect(api.LMSInitialize?.('')).toBe('true');
    expect(api.LMSGetValue?.('cmi.core.entry')).toBe('ab-initio');
    expect(api.LMSGetValue?.('cmi.core.lesson_status')).toBe('not attempted');
    expect(api.LMSGetValue?.('cmi.core.student_name')).toBe('Quispe, Norma');
    expect(api.LMSSetValue?.('cmi.core.lesson_location', 'pagina-5')).toBe('true');
    expect(api.LMSSetValue?.('cmi.core.lesson_status', 'incomplete')).toBe('true');
    expect(api.LMSSetValue?.('cmi.suspend_data', 'p=5')).toBe('true');
    expect(api.LMSSetValue?.('cmi.core.session_time', '0000:01:30.00')).toBe('true');
    expect(api.LMSFinish?.('')).toBe('true');
    expect(guardados.at(-1)).toEqual({
      lesson_location: 'pagina-5',
      suspend_data: 'p=5',
      completion_status: 'incomplete',
      success_status: null,
      score_raw: null,
      total_time: 'PT1M30S',
    });

    const otra = sesion('1.2', guardados.at(-1) ?? null);
    const api2 = otra.s.api12();
    api2.LMSInitialize?.('');
    expect(api2.LMSGetValue?.('cmi.core.entry')).toBe('resume');
    expect(api2.LMSGetValue?.('cmi.core.lesson_location')).toBe('pagina-5');
    expect(api2.LMSGetValue?.('cmi.suspend_data')).toBe('p=5');
    expect(api2.LMSGetValue?.('cmi.core.total_time')).toBe('0000:01:30.00');
    api2.LMSSetValue?.('cmi.core.lesson_status', 'passed');
    api2.LMSSetValue?.('cmi.core.score.raw', '100');
    api2.LMSSetValue?.('cmi.core.session_time', '0000:00:30');
    expect(api2.LMSCommit?.('')).toBe('true');
    expect(otra.guardados.at(-1)).toMatchObject({
      completion_status: 'passed',
      success_status: 'passed',
      score_raw: 100,
      total_time: 'PT2M',
    });
  });

  it('devuelve los códigos de error de 1.2', () => {
    const { s } = sesion('1.2');
    const api = s.api12();
    expect(api.LMSGetValue?.('cmi.core.lesson_location')).toBe('');
    expect(api.LMSGetLastError?.()).toBe('301');
    api.LMSInitialize?.('');
    expect(api.LMSSetValue?.('cmi.core.student_id', 'x')).toBe('false');
    expect(api.LMSGetLastError?.()).toBe('403');
    expect(api.LMSGetValue?.('cmi.core.session_time')).toBe('');
    expect(api.LMSGetLastError?.()).toBe('404');
    expect(api.LMSSetValue?.('cmi.core.lesson_status', 'terminado')).toBe('false');
    expect(api.LMSGetLastError?.()).toBe('405');
    expect(api.LMSSetValue?.('cmi.objectives.0.id', 'x')).toBe('false');
    expect(api.LMSGetLastError?.()).toBe('401');
    expect(api.LMSGetErrorString?.('401')).toBe('Not implemented error');
    expect(api.LMSInitialize?.('x')).toBe('false');
    expect(api.LMSGetLastError?.()).toBe('201');
  });
});

describe('RN-CUR-10 · SCORM 2004 (CP-PRO-10)', () => {
  it('usa cmi.location y cmi.completion_status; el puntaje es solo un dato', () => {
    const { s, guardados } = sesion('2004');
    const api = s.api2004();
    expect(api.Initialize?.('')).toBe('true');
    expect(api.Initialize?.('')).toBe('false');
    expect(api.GetLastError?.()).toBe('103');
    expect(api.GetValue?.('cmi.completion_status')).toBe('not attempted');
    expect(api.GetValue?.('cmi.learner_id')).toBe('u-1');
    expect(api.SetValue?.('cmi.location', 'modulo-2')).toBe('true');
    expect(api.SetValue?.('cmi.completion_status', 'completed')).toBe('true');
    expect(api.SetValue?.('cmi.success_status', 'passed')).toBe('true');
    expect(api.SetValue?.('cmi.score.raw', '100')).toBe('true');
    expect(api.SetValue?.('cmi.score.scaled', '1')).toBe('true');
    expect(api.SetValue?.('cmi.session_time', 'PT5M')).toBe('true');
    expect(api.SetValue?.('cmi.completion_status', 'listo')).toBe('false');
    expect(api.GetLastError?.()).toBe('406');
    expect(api.Terminate?.('')).toBe('true');
    expect(api.Terminate?.('')).toBe('false');
    expect(api.GetLastError?.()).toBe('113');
    expect(api.SetValue?.('cmi.location', 'x')).toBe('false');
    expect(api.GetLastError?.()).toBe('133');
    expect(guardados).toEqual([
      {
        lesson_location: 'modulo-2',
        suspend_data: null,
        completion_status: 'completed',
        success_status: 'passed',
        score_raw: 100,
        total_time: 'PT5M',
      },
    ]);
  });

  it('cmi.entry es resume si hay datos guardados', () => {
    const { s } = sesion('2004', {
      lesson_location: 'modulo-2',
      suspend_data: null,
      completion_status: 'incomplete',
      success_status: null,
      score_raw: null,
      total_time: 'PT5M',
    });
    const api = s.api2004();
    api.Initialize?.('');
    expect(api.GetValue?.('cmi.entry')).toBe('resume');
    expect(api.GetValue?.('cmi.location')).toBe('modulo-2');
    expect(api.GetValue?.('cmi.total_time')).toBe('PT5M');
    expect(api.GetValue?.('cmi.exit')).toBe('');
    expect(api.GetLastError?.()).toBe('405');
  });
});

describe('tiempos SCORM', () => {
  it('lee CMITimespan (1.2) y duraciones ISO 8601 (2004)', () => {
    expect(segundosDeTiempo('0000:01:30.50')).toBe(90.5);
    expect(segundosDeTiempo('01:00:00')).toBe(3600);
    expect(segundosDeTiempo('PT1H2M3.5S')).toBe(3723.5);
    expect(segundosDeTiempo('P1D')).toBe(86_400);
    expect(segundosDeTiempo('PT')).toBeNull();
    expect(segundosDeTiempo('una hora')).toBeNull();
    expect(segundosDeTiempo(null)).toBeNull();
  });

  it('escribe ISO 8601 y CMITimespan', () => {
    expect(tiempoIso(0)).toBe('PT0S');
    expect(tiempoIso(3723.5)).toBe('PT1H2M3.5S');
    expect(tiempo12(90.5)).toBe('0000:01:30.50');
  });
});
