import { describe, expect, it } from 'vitest';
import {
  canal2faRequerido,
  clasificarIdentificador,
  estaBloqueada,
  LIMITES_ACCESO,
  mensajeCodigoIncorrecto,
  registrarIntentoFallido,
  validarIdentificadorWeb,
  validarPassword,
} from './acceso.js';

describe('Reglas de acceso (HU-T01, #59)', () => {
  it('RN-SEG-01: clasifica correo, DNI de 8 dígitos y otros documentos', () => {
    expect(clasificarIdentificador(' 45392423 ')).toEqual({ tipo: 'dni', valor: '45392423' });
    expect(clasificarIdentificador('M.Fuentes@Andina.pe')).toEqual({
      tipo: 'correo',
      valor: 'm.fuentes@andina.pe',
    });
    expect(clasificarIdentificador('ab1234567')).toEqual({ tipo: 'documento', valor: 'AB1234567' });
    expect(clasificarIdentificador('4539242')).toBeNull();
    // CP-ACT-21 (HU-T14 #77): el CE numérico de 9 dígitos ingresa con su PIN.
    expect(clasificarIdentificador('001234567')).toEqual({ tipo: 'documento', valor: '001234567' });
    expect(clasificarIdentificador('correo@sin-punto')).toBeNull();
    expect(clasificarIdentificador('')).toBeNull();
  });

  it('CP-SEG-02: la web pide un correo válido o un DNI de 8 dígitos', () => {
    const r = validarIdentificadorWeb('4539242');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.mensaje).toBe('Ingresa un correo válido o tu DNI de 8 dígitos.');
    expect(validarIdentificadorWeb('AB123456').ok).toBe(false);
    expect(validarIdentificadorWeb('45392423').ok).toBe(true);
    expect(validarIdentificadorWeb('rosa@andina.pe').ok).toBe(true);
  });

  it('RN-SEG-02: mínimo 8 caracteres, letras y números, distinta del documento', () => {
    const mensaje = 'La contraseña debe tener al menos 8 caracteres, con letras y números.';
    for (const p of ['Corta1', 'solotexto', '12345678', 'a'.repeat(129) + '1']) {
      const r = validarPassword(p);
      expect(r.ok).toBe(false);
      if (!r.ok)
        expect([r.error.regla, r.error.codigo, r.error.mensaje]).toEqual([
          'RN-SEG-02',
          'VALIDACION',
          mensaje,
        ]);
    }
    expect(validarPassword('AB123456', 'ab123456').ok).toBe(false);
    expect(validarPassword('Planta2026', '45392423').ok).toBe(true);
    expect(validarPassword('Señal2026').ok).toBe(true);
  });

  it('RN-SEG-04: el 2FA depende del rol; superadmin con app, admins y supervisor por correo', () => {
    expect(canal2faRequerido(['superadmin'])).toBe('app');
    expect(canal2faRequerido(['admin_aseguradora'])).toBe('correo');
    expect(canal2faRequerido(['trabajador', 'admin_empresa'])).toBe('correo');
    expect(canal2faRequerido(['trabajador', 'supervisor'])).toBe('correo');
    expect(canal2faRequerido(['trabajador'])).toBeNull();
    expect(canal2faRequerido([])).toBeNull();
  });

  it('RN-SEG-03: el 5.º intento fallido bloquea 15 minutos', () => {
    const ahora = new Date('2026-12-12T15:00:00Z');
    expect(registrarIntentoFallido(3, ahora)).toEqual({ intentos: 4, bloqueadoHasta: null });
    const quinto = registrarIntentoFallido(4, ahora);
    expect(quinto.intentos).toBe(5);
    expect(quinto.bloqueadoHasta?.getTime()).toBe(ahora.getTime() + 15 * 60_000);
    expect(estaBloqueada(quinto.bloqueadoHasta, new Date(ahora.getTime() + 14 * 60_000))).toBe(
      true,
    );
    expect(estaBloqueada(quinto.bloqueadoHasta, new Date(ahora.getTime() + 15 * 60_000))).toBe(
      false,
    );
    expect(estaBloqueada(null, ahora)).toBe(false);
  });

  it('RN-SEG-05, RN-SEG-06, RN-SEG-09 y RN-SEG-14: plazos y mensajes', () => {
    expect(LIMITES_ACCESO.codigo2faMs).toBe(5 * 60_000);
    expect(LIMITES_ACCESO.intentosCodigo).toBe(3);
    expect(LIMITES_ACCESO.accesoMs).toBe(15 * 60_000);
    expect(LIMITES_ACCESO.refreshMs).toBe(30 * 24 * 3_600_000);
    expect(LIMITES_ACCESO.recuperacionMs).toBe(3_600_000);
    expect(mensajeCodigoIncorrecto(2)).toBe('Código incorrecto. Te quedan 2 intentos.');
    expect(mensajeCodigoIncorrecto(1)).toBe('Código incorrecto. Te quedan 1 intentos.');
  });
});
