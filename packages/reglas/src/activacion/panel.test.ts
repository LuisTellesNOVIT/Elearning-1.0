import { describe, expect, it } from 'vitest';
import {
  coincideFiltroEstado,
  enlaceConCanal,
  estadoTrabajadorActivacion,
  faltanParaSello,
  horasDeCharla,
  lunesDeLima,
  MENSAJES_PANEL,
  mensajeKit,
  mensajeRecordatorio,
  mensajeSeguimiento,
  limiteListaFirmada,
  siguienteCorridaActivacion,
  siguienteSeguimiento,
  solicitudVencida,
  textoSello,
  tocaRecordatorioSolicitud,
  transicionCharlaValida,
  transicionSolicitudValida,
} from '../index.js';

const ahora = new Date('2026-12-14T15:00:00Z');
const hace = (horas: number) => new Date(ahora.getTime() - horas * 3_600_000);

describe('HU-A14 · estado del trabajador en el panel (RN-ACT-13, RN-ACT-04)', () => {
  const base = {
    usuario_estado: 'pre_matriculado' as const,
    activacion: null,
    charlas: [],
    curso_base_aprobado: false,
  };

  it('sin activar, bloqueado por 3 apellidos (RN-ACT-04) y libre al pasar los 30 minutos', () => {
    expect(estadoTrabajadorActivacion(base, ahora)).toBe('sin_activar');
    const bloqueada = { paso: 'bloqueada', bloqueado_hasta: new Date(ahora.getTime() + 60_000) };
    expect(estadoTrabajadorActivacion({ ...base, activacion: bloqueada }, ahora)).toBe('bloqueado');
    const vencida = { paso: 'bloqueada', bloqueado_hasta: hace(1) };
    expect(estadoTrabajadorActivacion({ ...base, activacion: vencida }, ahora)).toBe('sin_activar');
  });

  it('CP-ACT-13: registrado en una charla cerrada de los últimos 12 meses cuenta como charla', () => {
    expect(estadoTrabajadorActivacion({ ...base, charlas: [hace(24)] }, ahora)).toBe('charla');
    const vieja = new Date('2025-11-01T00:00:00Z');
    expect(estadoTrabajadorActivacion({ ...base, charlas: [vieja] }, ahora)).toBe('sin_activar');
  });

  it.each([
    ['19:30', '2026-12-16T00:30:00Z'],
    ['23:59', '2026-12-16T04:59:00Z'],
  ])(
    'CP-ACT-13 (bug #329): la charla cerrada hoy a las %s de Lima ya cuenta como charla',
    (_hora, instante) => {
      const noche = new Date(instante);
      const charla = new Date(noche.getTime() - 10 * 60_000);
      expect(estadoTrabajadorActivacion({ ...base, charlas: [charla] }, noche)).toBe('charla');
    },
  );

  it('CP-ACT-13 (bug #329): una charla de mañana en Lima todavía no cuenta', () => {
    // 15/12 a las 19:30 de Lima (16/12 en UTC); la charla es el 16/12 a las 00:30 de Lima.
    const tarde = new Date('2026-12-16T00:30:00Z');
    const manana = new Date('2026-12-16T05:30:00Z');
    expect(estadoTrabajadorActivacion({ ...base, charlas: [manana] }, tarde)).toBe('sin_activar');
  });

  it('activado: en curso hasta aprobar el curso base', () => {
    expect(estadoTrabajadorActivacion({ ...base, usuario_estado: 'activo' }, ahora)).toBe(
      'en_curso',
    );
    expect(
      estadoTrabajadorActivacion(
        { ...base, usuario_estado: 'activo', curso_base_aprobado: true },
        ahora,
      ),
    ).toBe('aprobado');
  });

  it('el filtro «sin activar» incluye a los bloqueados (prototipo)', () => {
    expect(coincideFiltroEstado('bloqueado', 'sin_activar')).toBe(true);
    expect(coincideFiltroEstado('charla', 'sin_activar')).toBe(false);
    expect(coincideFiltroEstado('charla', undefined)).toBe(true);
  });
});

describe('RN-ACT-09 · plazos de la solicitud de acceso (CP-ACT-31)', () => {
  it('recordatorio desde las 48 horas y vencida a los 7 días', () => {
    expect(tocaRecordatorioSolicitud(hace(47), ahora)).toBe(false);
    expect(tocaRecordatorioSolicitud(hace(48), ahora)).toBe(true);
    expect(solicitudVencida(hace(167), ahora)).toBe(false);
    expect(solicitudVencida(hace(168), ahora)).toBe(true);
    expect(tocaRecordatorioSolicitud(hace(168), ahora)).toBe(false);
  });

  it('08 · solicitud_acceso: solo pendiente → aprobada | rechazada | vencida', () => {
    expect(transicionSolicitudValida('pendiente', 'aprobada')).toBe(true);
    expect(transicionSolicitudValida('pendiente', 'vencida')).toBe(true);
    expect(transicionSolicitudValida('vencida', 'aprobada')).toBe(false);
    expect(transicionSolicitudValida('aprobada', 'rechazada')).toBe(false);
  });
});

describe('RN-ACT-12 · charla', () => {
  it('08 · charla: abierta → cerrada | anulada; nada sale de cerrada ni de anulada', () => {
    expect(transicionCharlaValida('abierta', 'cerrada')).toBe(true);
    expect(transicionCharlaValida('abierta', 'anulada')).toBe(true);
    expect(transicionCharlaValida('cerrada', 'anulada')).toBe(false);
    expect(transicionCharlaValida('anulada', 'cerrada')).toBe(false);
  });

  it('las horas salen de duracion_min y el mensaje fuera de planilla es el de 06', () => {
    expect(horasDeCharla(45)).toBe('0.75 h');
    expect(horasDeCharla(120)).toBe('2 h');
    expect(MENSAJES_PANEL.fueraDePlanilla).toBe(
      'No está en tu planilla SCTR. Pídele que solicite acceso desde el QR.',
    );
  });
});

describe('RN-ACT-14 · sello y RN-ACT-15/16 · mensajes', () => {
  it('CP-ACT-14: con 31 de 40 falta 1 para el 80 %; con 32, ninguno', () => {
    expect(faltanParaSello(31, 40)).toBe(1);
    expect(faltanParaSello(32, 40)).toBe(0);
    expect(faltanParaSello(32, 42)).toBe(2);
    expect(textoSello(false, 1)).toBe('Te falta 1 trabajador para el sello');
    expect(textoSello(true, 0)).toBe('¡Obtuviste el sello «Capacitación SST al día»!');
  });

  it('CP-ACT-33: el recordatorio para reenviar y el kit llevan el enlace de la empresa', () => {
    const enlace = enlaceConCanal('https://escuela.fesegurosperu.com/a/ANDINA', 'enlace_empresa');
    expect(enlace).toBe('https://escuela.fesegurosperu.com/a/ANDINA?o=enlace_empresa');
    expect(mensajeRecordatorio(9, enlace)).toBe(
      `Equipo, todavía faltan 9 compañeros por activar su capacitación SST. Entra a ${enlace} con tu DNI. ¡Toma 1 minuto!`,
    );
    const kit = mensajeKit({ empresa: 'Empresa Andina', enlace, curso: 'Inducción SST' });
    expect(kit).toContain('¡Atención equipo de Empresa Andina!');
    expect(kit).toContain(enlace);
  });

  it('RN-ACT-15 · CP-ACT-33 (B3 de #96): el correo del lunes al 100 % no dice «Faltan 0»', () => {
    const enlace = 'https://escuela.fesegurosperu.com/a/ANDINA?o=enlace_empresa';
    expect(mensajeSeguimiento(0, enlace)).toBe('¡Todo tu equipo está activado!');
    const conPendientes = mensajeSeguimiento(9, enlace);
    expect(
      conPendientes.startsWith('Faltan 9.\n\nMensaje listo para reenviar a los que faltan:\n'),
    ).toBe(true);
    expect(conPendientes).toContain(mensajeRecordatorio(9, enlace));
  });

  it('RN-ACT-12 (P-150 #303): la lista firmada admite 10 MB, y 4,5 MB en Vercel hasta #98', () => {
    expect(limiteListaFirmada(false)).toEqual({
      bytes: 10 * 1024 * 1024,
      mensaje: 'El archivo supera el máximo de 10 MB.',
    });
    expect(limiteListaFirmada(true)).toEqual({
      bytes: 4_500_000,
      mensaje: 'El archivo supera el máximo de 4,5 MB.',
    });
  });
});

describe('programación de los jobs de activación (RN-ACT-13, RN-ACT-15)', () => {
  it('RN-ACT-13: la corrida diaria es a las 02:00 de Lima', () => {
    expect(siguienteCorridaActivacion(new Date('2026-12-14T06:59:00Z')).toISOString()).toBe(
      '2026-12-14T07:00:00.000Z',
    );
    expect(siguienteCorridaActivacion(new Date('2026-12-14T07:00:00Z')).toISOString()).toBe(
      '2026-12-15T07:00:00.000Z',
    );
  });

  it('RN-ACT-15: el seguimiento es los lunes a las 08:00 de Lima', () => {
    // 2026-12-14 es lunes.
    expect(siguienteSeguimiento(new Date('2026-12-14T12:00:00Z')).toISOString()).toBe(
      '2026-12-14T13:00:00.000Z',
    );
    expect(siguienteSeguimiento(new Date('2026-12-14T13:00:00Z')).toISOString()).toBe(
      '2026-12-21T13:00:00.000Z',
    );
    expect(siguienteSeguimiento(new Date('2026-12-17T10:00:00Z')).toISOString()).toBe(
      '2026-12-21T13:00:00.000Z',
    );
    expect(lunesDeLima(new Date('2026-12-14T03:00:00Z'))).toBe('2026-12-07');
    expect(lunesDeLima(new Date('2026-12-16T15:00:00Z'))).toBe('2026-12-14');
  });
});
