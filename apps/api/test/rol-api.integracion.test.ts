import { ROL_API, ROL_APP } from '@novit/db';
import { afterAll, describe, expect, it } from 'vitest';
import { BaseDatos } from '../src/base-datos/base-datos.js';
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
