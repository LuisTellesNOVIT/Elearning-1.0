import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BaseDatos } from '../base-datos/base-datos.js';
import { cargarConfiguracion } from '../configuracion/configuracion.js';
import type { MensajeCorreo, ServicioCorreo } from '../infraestructura/correo/servicio-correo.js';
import {
  type Alerta,
  fechaLima,
  MAXIMO_ALERTAS_POR_HORA,
  ServicioAlertas,
  VENTANA_ALERTA_MS,
} from './alertas.service.js';

/** Base que no responde: las alertas se deciden con la memoria de la instancia. */
const sinBase = {
  conSistema: () => Promise.reject(new Error('sin base')),
} as unknown as BaseDatos;

function armar(alertasCorreo = 'ltelles@novit.test, soporte@novit.test') {
  const enviados: MensajeCorreo[] = [];
  const correo: ServicioCorreo = {
    enviar: (m) => {
      enviados.push(m);
      return Promise.resolve({ id: String(enviados.length) });
    },
  };
  const config = cargarConfiguracion({ APP_ENTORNO: 'local', ALERTAS_CORREO: alertasCorreo });
  const alertas = new ServicioAlertas(config, correo, sinBase);
  let ahora = Date.parse('2026-12-16T15:00:00Z');
  alertas.ahora = () => ahora;
  return { alertas, enviados, avanzar: (ms: number) => (ahora += ms) };
}

const alerta = (clave = 'emifast_revision:abc'): Alerta => ({
  tipo: 'emifast_revision',
  clave,
  titulo: 'La integración de Emifast pasó a requiere_revision',
  detalle: { Integración: 'abc', Lote: undefined },
});

describe('ServicioAlertas (T-61 #380)', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('envía a todos los destinatarios de ALERTAS_CORREO, con fecha de Lima y sin campos vacíos', async () => {
    const { alertas, enviados } = armar();
    await expect(alertas.avisar(alerta())).resolves.toBe('enviada');
    expect(enviados).toHaveLength(1);
    expect(enviados[0]?.para).toEqual(['ltelles@novit.test', 'soporte@novit.test']);
    expect(enviados[0]?.asunto).toBe(
      '[NOVIT Learning · local] La integración de Emifast pasó a requiere_revision',
    );
    expect(enviados[0]?.texto).toContain('Fecha: 16/12/2026, 10:00:00 (hora de Lima)');
    expect(enviados[0]?.texto).toContain('Integración: abc');
    expect(enviados[0]?.texto).not.toContain('Lote');
  });

  it('agrupa la misma clave durante 30 minutos y cuenta las omitidas', async () => {
    const { alertas, enviados, avanzar } = armar();
    await alertas.avisar(alerta());
    avanzar(VENTANA_ALERTA_MS - 1);
    await expect(alertas.avisar(alerta())).resolves.toBe('agrupada');
    await expect(alertas.avisar(alerta())).resolves.toBe('agrupada');
    expect(enviados).toHaveLength(1);
    avanzar(2);
    await expect(alertas.avisar(alerta())).resolves.toBe('enviada');
    expect(enviados[1]?.texto).toContain('Además hubo 2 alertas iguales');
  });

  it(`no envía más de ${MAXIMO_ALERTAS_POR_HORA} correos por hora entre todas las claves`, async () => {
    const { alertas, enviados, avanzar } = armar();
    for (let i = 0; i < MAXIMO_ALERTAS_POR_HORA + 5; i++) await alertas.avisar(alerta(`c${i}`));
    expect(enviados).toHaveLength(MAXIMO_ALERTAS_POR_HORA);
    avanzar(60 * 60_000);
    await expect(alertas.avisar(alerta('c-nueva'))).resolves.toBe('enviada');
  });

  it('sin ALERTAS_CORREO la alerta solo queda en el log', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { alertas, enviados } = armar('');
    await expect(alertas.avisar(alerta())).resolves.toBe('sin_destinatario');
    expect(enviados).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Alerta emifast_revision'));
  });

  it('si el proveedor de correo falla no lanza', async () => {
    const config = cargarConfiguracion({ APP_ENTORNO: 'local', ALERTAS_CORREO: 'a@novit.test' });
    const correo: ServicioCorreo = { enviar: () => Promise.reject(new Error('caído')) };
    const alertas = new ServicioAlertas(config, correo, sinBase);
    await expect(alertas.avisar(alerta())).resolves.toBe('fallida');
  });

  it('ALERTAS_CORREO rechaza un correo inválido al arrancar', () => {
    expect(() =>
      cargarConfiguracion({
        APP_ENTORNO: 'local',
        ALERTAS_CORREO: 'ltelles@novit.test, no-es-correo',
      }),
    ).toThrow(/ALERTAS_CORREO/);
  });

  it('fechaLima usa la hora de Lima (UTC-5)', () => {
    expect(fechaLima(new Date('2026-12-17T03:30:00Z'))).toBe('16/12/2026, 22:30:00');
  });
});
