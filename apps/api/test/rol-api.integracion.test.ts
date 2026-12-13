import { Logger } from '@nestjs/common';
import { ROL_API, ROL_APP } from '@novit/db';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import { BaseDatosModule } from '../src/base-datos/base-datos.module.js';
import { configuracionDePrueba } from './utilidades.js';

// #142: la API bajo prueba conecta como novit_api (test/rol-api.global.ts), igual que en producción.

describe('La API conecta con el rol de la aplicación, no como dueña (#142)', () => {
  const url = process.env.DATABASE_URL_PRUEBAS ?? '';
  const base = BaseDatos.desdeConfiguracion(configuracionDePrueba({ DATABASE_URL: url }));

  afterAll(async () => {
    await base.cerrar();
  });

  it('la sesión es novit_api y cada consulta pasa a novit_app', async () => {
    expect(url).not.toBe('');
    const [fila] = await base.conSistema(
      (tx) =>
        tx.$queryRaw<{ sesion: string; actual: string }[]>`
        SELECT session_user::text AS sesion, current_user::text AS actual`,
    );
    expect(fila).toEqual({ sesion: ROL_API, actual: ROL_APP });
  });
});

describe('La API comprueba al arrancar con qué usuario conecta (#149, calidad N2 de #93)', () => {
  const url = process.env.DATABASE_URL_PRUEBAS ?? '';
  const comoApi = BaseDatos.desdeConfiguracion(configuracionDePrueba({ DATABASE_URL: url }));
  // Sin pasar por configuracionDePrueba: conecta con el usuario de DATABASE_URL_PRUEBAS (el dueño).
  const comoDueno = new BaseDatos(url);

  afterAll(async () => {
    await comoApi.cerrar();
    await comoDueno.cerrar();
  });

  it('#149 N2: novit_api no es dueño de las tablas ni salta la RLS, y arranca en producción', async () => {
    const rol = await comoApi.rolDeConexion();
    expect(rol).toEqual({ usuario: ROL_API, dueno: false, saltaRls: false });
    await expect(
      new BaseDatosModule(comoApi, 'produccion').onApplicationBootstrap(),
    ).resolves.toBeUndefined();
  });

  it('#149 N2: con el dueño de las tablas, en producción no arranca y en pruebas solo avisa', async () => {
    const rol = await comoDueno.rolDeConexion();
    expect(rol?.dueno).toBe(true);
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const aviso = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      const fallo = await new BaseDatosModule(comoDueno, 'produccion')
        .onApplicationBootstrap()
        .then(
          () => null,
          (e: unknown) => e as Error,
        );
      expect(fallo?.message).toMatch(/La API no arranca en producción\..*es dueño de las tablas/);
      const { password, host } = new URL(url);
      expect(fallo?.message).not.toContain(host);
      if (password !== '') expect(fallo?.message).not.toContain(password);
      expect(error).toHaveBeenCalledOnce();

      await expect(
        new BaseDatosModule(comoDueno, 'pruebas').onApplicationBootstrap(),
      ).resolves.toBeUndefined();
      expect(aviso).toHaveBeenCalledOnce();
    } finally {
      error.mockRestore();
      aviso.mockRestore();
    }
  });
});
