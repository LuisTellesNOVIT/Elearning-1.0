import type { TransaccionPrisma } from '@novit/db';
import {
  MENSAJE_CELULAR_INVALIDO,
  MENSAJE_CORREO_INVALIDO,
  MENSAJE_DNI_INVALIDO,
  MENSAJE_ULTIMO_SUPERADMIN,
} from '@novit/reglas';
import { describe, expect, it } from 'vitest';
import type { CrearMiembroEquipoDto } from './equipo.dto.js';
import { aseguradoraDelAlta, esDelEquipo, validarAltaEquipo } from './equipo.service.js';
import { exigirOtroSuperadmin } from './superadmins.js';

// HU-S06 (#325, P-157 #321): reglas del alta, del equipo y del último superadmin, sin base.

const dto = (o: Partial<CrearMiembroEquipoDto> = {}): CrearMiembroEquipoDto => ({
  tipo_documento: 'dni',
  nro_documento: '41239876',
  nombres: ' carla ',
  apellido_paterno: 'rojas',
  apellido_materno: '',
  email: 'Carla.Rojas@Example.com',
  celular: '',
  rol: 'admin_aseguradora',
  ...o,
});

describe('validarAltaEquipo (RN-USR-01 a RN-USR-04)', () => {
  it('CP-USR-23: normaliza los datos; apellido materno y celular son opcionales', () => {
    const { datos, errores } = validarAltaEquipo(dto());
    expect(errores).toEqual([]);
    expect(datos).toMatchObject({
      nro_documento: '41239876',
      email: 'carla.rojas@example.com',
      apellido_materno: null,
      celular: null,
      rol: 'admin_aseguradora',
    });
  });

  it('CP-USR-23: sin correo responde VALIDACION en el campo email (la invitación sale por correo)', () => {
    for (const email of [undefined, null, '', '   ']) {
      const { datos, errores } = validarAltaEquipo(dto({ email }));
      expect(datos).toBeNull();
      expect(errores).toEqual([
        { campo: 'email', codigo: 'RN-USR-03', mensaje: MENSAJE_CORREO_INVALIDO },
      ]);
    }
  });

  it('RN-USR-01 y RN-USR-04: devuelve todos los errores por campo a la vez', () => {
    const { errores } = validarAltaEquipo(dto({ nro_documento: '123', celular: '12345' }));
    expect(errores).toEqual([
      { campo: 'nro_documento', codigo: 'RN-USR-01', mensaje: MENSAJE_DNI_INVALIDO },
      { campo: 'celular', codigo: 'RN-USR-04', mensaje: MENSAJE_CELULAR_INVALIDO },
    ]);
  });
});

describe('equipo de la consola (07 §3)', () => {
  const con = (...claves: string[]) => ({ roles: claves.map((clave) => ({ rol: { clave } })) });

  it('solo admin_aseguradora y superadmin son del equipo; los demás responden 404', () => {
    expect(esDelEquipo(con('admin_aseguradora'))).toBe(true);
    expect(esDelEquipo(con('superadmin'))).toBe(true);
    expect(esDelEquipo(con('trabajador', 'supervisor'))).toBe(false);
    expect(esDelEquipo(con('admin_empresa'))).toBe(false);
    expect(esDelEquipo(con())).toBe(false);
  });
});

describe('aseguradoraDelAlta (P-157 #321: sin selector mientras haya una sola)', () => {
  const tx = (activas: string[]) =>
    ({
      aseguradora: {
        findMany: () => Promise.resolve(activas.slice(0, 2).map((id) => ({ id }))),
        findFirst: ({ where }: { where: { id: string } }) =>
          Promise.resolve(activas.includes(where.id) ? { id: where.id } : null),
      },
    }) as unknown as TransaccionPrisma;

  it('con una sola aseguradora activa (FeSeguros) la usa sin pedirla', async () => {
    expect(await aseguradoraDelAlta(tx(['feseguros']), null)).toBe('feseguros');
  });

  it('con más de una, hay que elegirla; la elegida debe estar activa', async () => {
    expect(await aseguradoraDelAlta(tx(['a', 'b']), null)).toBeUndefined();
    expect(await aseguradoraDelAlta(tx(['a', 'b']), 'b')).toBe('b');
    expect(await aseguradoraDelAlta(tx(['a']), 'suspendida')).toBeUndefined();
  });
});

describe('exigirOtroSuperadmin (RN-USR-08, CP-USR-24)', () => {
  const tx = {} as TransaccionPrisma;
  const sa = (estado: string) => ({ id: 'x', estado, roles: [{ rol: { clave: 'superadmin' } }] });

  it('el último superadmin activo no se desactiva: 409 CONFLICTO', async () => {
    await expect(
      exigirOtroSuperadmin(tx, sa('activo'), () => Promise.resolve(0)),
    ).rejects.toMatchObject({ codigo: 'CONFLICTO', message: MENSAJE_ULTIMO_SUPERADMIN });
  });

  it('con otro superadmin activo, o si no es un superadmin activo, pasa sin contar', async () => {
    await expect(exigirOtroSuperadmin(tx, sa('activo'), () => Promise.resolve(1))).resolves.toBe(
      undefined,
    );
    const nuncaCuenta = () => Promise.reject(new Error('no debía contar'));
    await expect(exigirOtroSuperadmin(tx, sa('invitado'), nuncaCuenta)).resolves.toBe(undefined);
    await expect(
      exigirOtroSuperadmin(
        tx,
        { id: 'y', estado: 'activo', roles: [{ rol: { clave: 'admin_aseguradora' } }] },
        nuncaCuenta,
      ),
    ).resolves.toBe(undefined);
  });
});
