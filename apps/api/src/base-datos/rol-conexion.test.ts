import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BaseDatos } from './base-datos.js';
import { BaseDatosModule } from './base-datos.module.js';
import { decidirRolConexion, type RolConexion } from './rol-conexion.js';

const URL_SECRETA = 'postgresql://neondb_owner:clave-muy-secreta@ep-algo.neon.tech/novit';

const DUENO: RolConexion = { usuario: 'neondb_owner', dueno: true, saltaRls: false };
const BYPASS: RolConexion = { usuario: 'otro', dueno: false, saltaRls: true };
const API: RolConexion = { usuario: 'novit_api', dueno: false, saltaRls: false };

function modulo(
  entorno: 'local' | 'pruebas' | 'produccion',
  rol: () => Promise<RolConexion | null>,
) {
  const rolDeConexion = vi.fn(rol);
  const base = { rolDeConexion } as unknown as BaseDatos;
  return { modulo: new BaseDatosModule(base, entorno), rolDeConexion };
}

describe('Rol de conexión de la API al arrancar (#149, calidad N2 de #93)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('#149 N2: con novit_api arranca en cualquier entorno', () => {
    for (const entorno of ['local', 'pruebas', 'produccion'] as const) {
      expect(decidirRolConexion(API, entorno)).toEqual({ tipo: 'ok' });
    }
  });

  it('#149 N2: en producción, como dueño de las tablas, la API se niega a arrancar', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { modulo: m } = modulo('produccion', () => Promise.resolve(DUENO));
    await expect(m.onApplicationBootstrap()).rejects.toThrow(
      /La API no arranca en producción\. El usuario de la base de datos «neondb_owner» es dueño de las tablas/,
    );
    expect(error).toHaveBeenCalledOnce();
  });

  it('#149 N2: en producción, con BYPASSRLS o superusuario, la API se niega a arrancar', async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { modulo: m } = modulo('produccion', () => Promise.resolve(BYPASS));
    await expect(m.onApplicationBootstrap()).rejects.toThrow(/superusuario o tiene BYPASSRLS/);
  });

  it('#149 N2: en pruebas, como dueño, solo avisa en el log y arranca', async () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { modulo: m } = modulo('pruebas', () => Promise.resolve(DUENO));
    await expect(m.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(aviso).toHaveBeenCalledOnce();
    expect(String(aviso.mock.calls[0]?.[0])).toMatch(/«neondb_owner» es dueño de las tablas/);
  });

  it('#149 N2: en local no consulta la base', async () => {
    const { modulo: m, rolDeConexion } = modulo('local', () => Promise.resolve(DUENO));
    await expect(m.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(rolDeConexion).not.toHaveBeenCalled();
  });

  it('#149 N2: sin DATABASE_URL no hay nada que comprobar', async () => {
    const { modulo: m } = modulo('produccion', () => Promise.resolve(null));
    await expect(m.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it('#149 N2: si no se puede consultar, en producción no arranca y nunca muestra la URL', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { modulo: m } = modulo('produccion', () =>
      Promise.reject(new Error(`No se pudo conectar a ${URL_SECRETA}`)),
    );
    const fallo = await m.onApplicationBootstrap().then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(fallo?.message).toMatch(/La API no arranca en producción/);
    const todo = [fallo?.message, ...error.mock.calls.flat().map(String)].join('\n');
    expect(todo).not.toContain('clave-muy-secreta');
    expect(todo).not.toContain('neon.tech');
  });

  it('#149 N2: si no se puede consultar, en pruebas solo avisa', async () => {
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { modulo: m } = modulo('pruebas', () => Promise.reject(new Error(URL_SECRETA)));
    await expect(m.onApplicationBootstrap()).resolves.toBeUndefined();
    expect(aviso.mock.calls.flat().map(String).join('\n')).not.toContain('clave-muy-secreta');
  });
});
