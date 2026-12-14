import { describe, expect, it } from 'vitest';
import {
  codigoEnlaceDe,
  codigoEnlaceValido,
  esperaParaSincronizar,
  estadoFinalLote,
  fechaIsoValida,
  rucValido,
  siguienteRetornoDiario,
  siguienteSincronizacion,
  transicionLoteValida,
  urlCortaEnlace,
  urlEnlace,
  validarBajaEmifast,
  validarFilaEmifast,
} from './emifast.js';

describe('RN-ORG-01 · RUC', () => {
  it('acepta el RUC de prueba y el de CP-EMI-06', () => {
    expect(rucValido('20512345671')).toBe(true);
    expect(rucValido('20999999990')).toBe(true);
  });

  it('rechaza un dígito verificador incorrecto, otra longitud o un prefijo que no es 10 ni 20', () => {
    expect(rucValido('20512345672')).toBe(false);
    expect(rucValido('2051234567')).toBe(false);
    expect(rucValido('30512345671')).toBe(false);
    expect(rucValido('2051234567A')).toBe(false);
  });
});

describe('RN-ACT-01 · RN-INT-15 · fila de la planilla', () => {
  const base = { nro_documento: '45392423', nombres: 'Norma', apellido_paterno: 'Quispe' };

  it('CP-ACT-01: DNI y nombres bastan; sin nivel queda operativo (decisión #38)', () => {
    const r = validarFilaEmifast(base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor).toMatchObject({
      tipo_documento: 'dni',
      nro_documento: '45392423',
      nombres: 'Norma',
      apellido_paterno: 'Quispe',
      apellido_materno: null,
      email: null,
      nivel: 'operativo',
      cursos: [],
    });
  });

  it('CP-EMI-04: un DNI de 7 dígitos y una letra es DOCUMENTO_INVALIDO con su mensaje', () => {
    const r = validarFilaEmifast({ ...base, nro_documento: '4282888A' });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.codigo).toBe('DOCUMENTO_INVALIDO');
    expect(r.error.mensaje).toBe('El DNI debe tener 8 dígitos.');
    expect(r.nro_documento).toBe('4282888A');
  });

  it('RN-ACT-01: sin apellido paterno es APELLIDO_REQUERIDO', () => {
    const r = validarFilaEmifast({ nro_documento: '45392423', nombres: 'Norma' });
    expect(r.ok ? null : r.error.codigo).toBe('APELLIDO_REQUERIDO');
  });

  it('una fila que no es objeto es FILA_INVALIDA', () => {
    const r = validarFilaEmifast('45392423');
    expect(r.ok ? null : r.error.codigo).toBe('FILA_INVALIDA');
  });

  it('RN-INT-19: los cursos llegan en mayúscula y sin repetir; el nivel se respeta', () => {
    const r = validarFilaEmifast({ ...base, cursos: ['sst', 'SST', ' alt '], nivel: 'Jefatura' });
    expect(r.ok && r.valor.cursos).toEqual(['SST', 'ALT']);
    expect(r.ok && r.valor.nivel).toBe('jefatura');
  });

  it('una fecha de alta que no es del calendario se ignora', () => {
    expect(fechaIsoValida('2026-02-30')).toBe(false);
    expect(fechaIsoValida('2026-12-01')).toBe(true);
    const r = validarFilaEmifast({ ...base, fecha_alta: '2026-02-30' });
    expect(r.ok && r.valor.fecha_alta).toBeNull();
  });

  it('RN-INT-12: la baja acepta el documento solo o con su tipo', () => {
    expect(validarBajaEmifast('45781236').ok).toBe(true);
    expect(validarBajaEmifast({ tipo_documento: 'dni', nro_documento: '45781236' }).ok).toBe(true);
    expect(validarBajaEmifast({ nro_documento: '123' }).ok).toBe(false);
  });
});

describe('08 · Lote Emifast', () => {
  it('solo las transiciones listadas', () => {
    expect(transicionLoteValida('recibido', 'procesando')).toBe(true);
    expect(transicionLoteValida('procesando', 'procesado_con_errores')).toBe(true);
    expect(transicionLoteValida('procesado', 'procesando')).toBe(false);
    expect(transicionLoteValida('recibido', 'procesado')).toBe(false);
  });

  it('con errores queda procesado_con_errores', () => {
    expect(estadoFinalLote(0)).toBe('procesado');
    expect(estadoFinalLote(1)).toBe('procesado_con_errores');
  });
});

describe('RN-INT-14 · sincronización', () => {
  it('CP-EMI-10: dentro de 10 minutos devuelve los segundos que faltan', () => {
    const ultima = new Date('2026-12-14T15:00:00Z');
    expect(esperaParaSincronizar(null, ultima)).toBe(0);
    expect(esperaParaSincronizar(ultima, new Date('2026-12-14T15:04:00Z'))).toBe(360);
    expect(esperaParaSincronizar(ultima, new Date('2026-12-14T15:10:00Z'))).toBe(0);
  });

  it('CP-EMI-11: cada 6 horas a las 00, 06, 12 y 18 de Lima', () => {
    expect(siguienteSincronizacion(new Date('2026-12-14T05:00:00Z')).toISOString()).toBe(
      '2026-12-14T11:00:00.000Z',
    );
    expect(siguienteSincronizacion(new Date('2026-12-14T23:30:00Z')).toISOString()).toBe(
      '2026-12-15T05:00:00.000Z',
    );
    expect(siguienteSincronizacion(new Date('2026-12-14T01:00:00Z')).toISOString()).toBe(
      '2026-12-14T05:00:00.000Z',
    );
  });

  it('RN-INT-13: el retorno diario es a las 23:59 de Lima', () => {
    expect(siguienteRetornoDiario(new Date('2026-12-14T15:00:00Z')).toISOString()).toBe(
      '2026-12-15T04:59:00.000Z',
    );
    expect(siguienteRetornoDiario(new Date('2026-12-14T04:00:00Z')).toISOString()).toBe(
      '2026-12-14T04:59:00.000Z',
    );
  });
});

describe('RN-ACT-02 · enlace de activación', () => {
  it('la primera palabra significativa de la razón social', () => {
    expect(codigoEnlaceDe('Empresa Andina S.A.C.')).toBe('ANDINA');
    expect(codigoEnlaceDe('Minera Ñuñoa S.A.')).toBe('MINERA');
    expect(codigoEnlaceDe('Constructora Los Álamos E.I.R.L.')).toBe('CONSTRUCTORA');
    expect(codigoEnlaceDe('Grupo Mesa SAC')).toBe('MESA');
  });

  it('código A-Z0-9-, de 3 a 20 caracteres', () => {
    expect(codigoEnlaceValido('ANDINA-2')).toBe(true);
    expect(codigoEnlaceValido('AN')).toBe(false);
    expect(codigoEnlaceValido('andina')).toBe(false);
  });

  it('URL y URL corta de la constancia', () => {
    expect(urlEnlace('ANDINA')).toBe('https://escuela.fesegurosperu.com/a/ANDINA');
    expect(urlCortaEnlace('ANDINA')).toBe('escuela.fesegurosperu.com/andina');
  });
});
