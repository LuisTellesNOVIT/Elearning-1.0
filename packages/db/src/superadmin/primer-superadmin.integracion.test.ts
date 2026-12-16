import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { crearClientePrisma, type PrismaClient, type TransaccionPrisma } from '../index.js';
import { hashToken } from '../invitacion.js';
import {
  crearPrimerSuperadminEnTransaccion,
  type DatosPrimerSuperadmin,
  ErrorPrimerSuperadmin,
  MENSAJE_CORREO_EN_USO,
  MENSAJE_DOCUMENTO_EN_USO,
  MENSAJE_REEMITIR_ENLACE_VIGENTE,
  MENSAJE_REEMITIR_HAY_ACTIVO,
  MENSAJE_REEMITIR_SIN_INVITADO,
  MENSAJE_REEMITIR_VARIOS_INVITADOS,
  MENSAJE_YA_HAY_SUPERADMIN,
  reemitirEnlaceSuperadminEnTransaccion,
} from './primer-superadmin.js';

// T-46 (#313): alta del primer superadmin contra PostgreSQL real. Cada caso corre en una transacción
// que se deshace; dentro, los superadmin que la base ya tenga (de otras pruebas) pasan a inactivos
// para simular la base de producción vacía. La activación por POST /auth/activar se prueba en
// apps/api/test/invitacion.integracion.test.ts.

class Deshacer extends Error {}

let cliente: PrismaClient;

beforeAll(() => {
  const url = process.env.DATABASE_URL_PRUEBAS ?? '';
  if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
  cliente = crearClientePrisma(url);
});

afterAll(async () => {
  await cliente.$disconnect();
});

/** Corre `fn` con la base «sin superadmin» y deshace todo al terminar. */
async function enBaseVacia(fn: (tx: TransaccionPrisma) => Promise<void>): Promise<void> {
  try {
    await cliente.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('primer-superadmin'))`;
        await tx.$executeRaw`
          UPDATE usuario SET estado = 'inactivo'
          WHERE estado IN ('activo', 'invitado')
            AND id IN (SELECT ur.usuario_id FROM usuario_rol ur JOIN rol r ON r.id = ur.rol_id
                       WHERE r.clave = 'superadmin')`;
        await fn(tx);
        throw new Deshacer();
      },
      { timeout: 60_000 },
    );
  } catch (e) {
    if (!(e instanceof Deshacer)) throw e;
  }
}

function datos(o: Partial<DatosPrimerSuperadmin> = {}): DatosPrimerSuperadmin {
  const dni = String(40_000_000 + Math.floor(Math.random() * 9_999_999));
  return {
    tipo_documento: 'dni',
    nro_documento: dni,
    nombres: 'Carla',
    apellido_paterno: 'Medina',
    apellido_materno: 'Soto',
    email: `carla.${dni}@novit.pe`,
    web_origen: 'https://novit-learning.vercel.app',
    ...o,
  };
}

async function conteo(tx: TransaccionPrisma) {
  return {
    usuario: await tx.usuario.count(),
    usuario_rol: await tx.usuarioRol.count(),
    token_acceso: await tx.tokenAcceso.count(),
    registro_auditoria: await tx.registroAuditoria.count(),
  };
}

async function rechazo(p: Promise<unknown>): Promise<readonly string[]> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ErrorPrimerSuperadmin);
    return (e as ErrorPrimerSuperadmin).errores;
  }
  throw new Error('Se esperaba que el comando se negara.');
}

describe('T-46 · primer superadmin (#313)', () => {
  it('RN-USR-05: crea el superadmin invitado, sin empresa, con invitación de 7 días y auditoría «comando»', async () => {
    await enBaseVacia(async (tx) => {
      const ahora = new Date('2026-12-15T15:00:00Z');
      const d = datos();
      const r = await crearPrimerSuperadminEnTransaccion(tx, d, ahora);

      expect(r.enlace).toBe(`https://novit-learning.vercel.app/activar/${r.token}`);
      expect(r.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(r.expira_en.toISOString()).toBe('2026-12-22T15:00:00.000Z');

      const u = await tx.usuario.findUniqueOrThrow({
        where: { id: r.usuario_id },
        include: { roles: { include: { rol: true } } },
      });
      expect(u).toMatchObject({
        empresa_id: null,
        aseguradora_id: null,
        tipo_documento: 'dni',
        nro_documento: d.nro_documento,
        nombres: 'Carla',
        apellido_paterno: 'Medina',
        apellido_materno: 'Soto',
        email: d.email,
        estado: 'invitado',
        origen: 'manual',
        password_hash: null,
        debe_cambiar_password: false,
      });
      expect(u.roles.map((x) => x.rol.clave)).toEqual(['superadmin']);

      // Solo se guarda el hash del token (decisión #115), el formato que acepta POST /auth/activar.
      const tokens = await tx.tokenAcceso.findMany({ where: { usuario_id: r.usuario_id } });
      expect(tokens).toHaveLength(1);
      expect(tokens[0]).toMatchObject({
        tipo: 'invitacion',
        empresa_id: null,
        token_hash: hashToken(r.token),
        usado_en: null,
        anulado_en: null,
        emitido_por: null,
      });

      const auditoria = await tx.registroAuditoria.findMany({
        where: { entidad_id: r.usuario_id },
      });
      expect(auditoria).toHaveLength(1);
      expect(auditoria[0]).toMatchObject({
        accion: 'usuario.crear',
        entidad: 'usuario',
        usuario_id: null,
        empresa_id: null,
        despues: {
          estado: 'invitado',
          origen: 'manual',
          roles: [{ clave: 'superadmin' }],
          metodo: 'comando',
        },
      });
      expect(JSON.stringify(auditoria[0])).not.toContain(r.token);
    });
  });

  it('la segunda ejecución se niega: ya hay un superadmin invitado (y también si está activo)', async () => {
    await enBaseVacia(async (tx) => {
      const primero = await crearPrimerSuperadminEnTransaccion(tx, datos());
      const antes = await conteo(tx);
      expect(await rechazo(crearPrimerSuperadminEnTransaccion(tx, datos()))).toEqual([
        MENSAJE_YA_HAY_SUPERADMIN,
      ]);
      await tx.usuario.update({ where: { id: primero.usuario_id }, data: { estado: 'activo' } });
      expect(await rechazo(crearPrimerSuperadminEnTransaccion(tx, datos()))).toEqual([
        MENSAJE_YA_HAY_SUPERADMIN,
      ]);
      expect(await conteo(tx)).toEqual(antes);
    });
  });

  it('un superadmin inactivo o eliminado no impide crear el primero', async () => {
    await enBaseVacia(async (tx) => {
      const viejo = await crearPrimerSuperadminEnTransaccion(tx, datos());
      await tx.usuario.update({ where: { id: viejo.usuario_id }, data: { estado: 'inactivo' } });
      const nuevo = await crearPrimerSuperadminEnTransaccion(tx, datos());
      expect(nuevo.usuario_id).not.toBe(viejo.usuario_id);
    });
  });

  it('RN-USR-01, decisiones #116 y #117: documento o correo en uso se niegan sin escribir nada', async () => {
    await enBaseVacia(async (tx) => {
      // Una admin de aseguradora (sin empresa) ya usa ese DNI y ese correo.
      const d = datos();
      await tx.usuario.create({
        data: {
          tipo_documento: 'dni',
          nro_documento: d.nro_documento,
          nombres: 'Valeria',
          apellido_paterno: 'Ruiz',
          email: d.email,
          debe_cambiar_password: false,
          estado: 'activo',
          origen: 'manual',
        },
      });
      const antes = await conteo(tx);
      expect(await rechazo(crearPrimerSuperadminEnTransaccion(tx, d))).toEqual([
        `--documento: ${MENSAJE_DOCUMENTO_EN_USO}`,
        `--correo: ${MENSAJE_CORREO_EN_USO}`,
      ]);

      // Correo ya presente en 2 cuentas con PIN (sin contraseña): límite de la plataforma.
      const otro = datos();
      for (const n of [1, 2]) {
        await tx.usuario.create({
          data: {
            tipo_documento: 'dni',
            nro_documento: String(Number(otro.nro_documento) + n),
            nombres: 'Luis',
            apellido_paterno: 'Paz',
            email: otro.email,
            pin_hash: 'x',
            debe_cambiar_password: false,
            estado: 'activo',
            origen: 'manual',
          },
        });
      }
      const antesLimite = await conteo(tx);
      expect(await rechazo(crearPrimerSuperadminEnTransaccion(tx, otro))).toEqual([
        '--correo: Este correo ya está en 2 cuentas. Usa otro correo.',
      ]);
      expect(await conteo(tx)).toEqual(antesLimite);
      expect(antesLimite.token_acceso).toBe(antes.token_acceso);
      expect(antesLimite.registro_auditoria).toBe(antes.registro_auditoria);
    });
  });
});

describe('P-171 · crear-superadmin --reemitir (T-67 #387)', () => {
  const T0 = new Date('2026-12-15T15:00:00Z');
  const VENCIDO = new Date('2026-12-23T15:00:00Z'); // 8 días después: el enlace de 7 días venció
  const WEB = 'https://novit-learning.vercel.app';

  it('RN-USR-05: anula el enlace vencido, emite uno de 7 días y audita el reenvío «comando»', async () => {
    await enBaseVacia(async (tx) => {
      const d = datos();
      const primero = await crearPrimerSuperadminEnTransaccion(tx, d, T0);
      const antes = await tx.usuario.findUniqueOrThrow({ where: { id: primero.usuario_id } });

      const r = await reemitirEnlaceSuperadminEnTransaccion(tx, WEB, VENCIDO);

      expect(r.usuario_id).toBe(primero.usuario_id);
      expect(r.token).not.toBe(primero.token);
      expect(r.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(r.enlace).toBe(`${WEB}/activar/${r.token}`);
      expect(r.expira_en.toISOString()).toBe('2026-12-30T15:00:00.000Z');
      expect(r).toMatchObject({
        nombres: 'Carla',
        apellido_paterno: 'Medina',
        nro_documento: d.nro_documento,
        email: d.email,
        anulados: 1,
      });

      // No cambia los datos de la persona.
      expect(await tx.usuario.findUniqueOrThrow({ where: { id: r.usuario_id } })).toEqual(antes);

      const tokens = await tx.tokenAcceso.findMany({ where: { usuario_id: r.usuario_id } });
      expect(tokens).toHaveLength(2);
      const viejo = tokens.find((t) => t.token_hash === hashToken(primero.token));
      const nuevo = tokens.find((t) => t.token_hash === hashToken(r.token));
      expect(viejo?.anulado_en?.toISOString()).toBe(VENCIDO.toISOString());
      expect(nuevo).toMatchObject({
        tipo: 'invitacion',
        empresa_id: null,
        usado_en: null,
        anulado_en: null,
        emitido_por: null,
      });

      const reenvios = await tx.registroAuditoria.findMany({
        where: { entidad_id: r.usuario_id, accion: 'usuario.reenviar_invitacion' },
      });
      expect(reenvios).toHaveLength(1);
      expect(reenvios[0]).toMatchObject({
        entidad: 'usuario',
        usuario_id: null,
        empresa_id: null,
        despues: { canal: 'copiar', expira_en: '2026-12-30T15:00:00.000Z', metodo: 'comando' },
      });
      expect(JSON.stringify(reenvios[0])).not.toContain(r.token);
    });
  });

  it('se niega si el enlace sigue vigente, sin escribir nada', async () => {
    await enBaseVacia(async (tx) => {
      await crearPrimerSuperadminEnTransaccion(tx, datos(), T0);
      const antes = await conteo(tx);
      const unDia = new Date('2026-12-16T15:00:00Z');
      expect(await rechazo(reemitirEnlaceSuperadminEnTransaccion(tx, WEB, unDia))).toEqual([
        MENSAJE_REEMITIR_ENLACE_VIGENTE,
      ]);
      expect(await conteo(tx)).toEqual(antes);
    });
  });

  it('se niega si hay un superadmin activo (que reenvíe desde «Equipo», HU-S06)', async () => {
    await enBaseVacia(async (tx) => {
      const activo = await crearPrimerSuperadminEnTransaccion(tx, datos(), T0);
      // Un segundo superadmin invitado con el enlace vencido, como si lo hubiera creado el activo.
      await tx.usuario.update({ where: { id: activo.usuario_id }, data: { estado: 'inactivo' } });
      await crearPrimerSuperadminEnTransaccion(tx, datos(), T0);
      await tx.usuario.update({ where: { id: activo.usuario_id }, data: { estado: 'activo' } });
      const antes = await conteo(tx);
      expect(await rechazo(reemitirEnlaceSuperadminEnTransaccion(tx, WEB, VENCIDO))).toEqual([
        MENSAJE_REEMITIR_HAY_ACTIVO,
      ]);
      expect(await conteo(tx)).toEqual(antes);
    });
  });

  it('se niega si no hay superadmin invitado o si hay más de uno; un eliminado no cuenta', async () => {
    await enBaseVacia(async (tx) => {
      expect(await rechazo(reemitirEnlaceSuperadminEnTransaccion(tx, WEB, VENCIDO))).toEqual([
        MENSAJE_REEMITIR_SIN_INVITADO,
      ]);

      const uno = await crearPrimerSuperadminEnTransaccion(tx, datos(), T0);
      await tx.usuario.update({ where: { id: uno.usuario_id }, data: { estado: 'inactivo' } });
      const dos = await crearPrimerSuperadminEnTransaccion(tx, datos(), T0);
      await tx.usuario.update({
        where: { id: uno.usuario_id },
        data: { estado: 'invitado', eliminado_en: T0 },
      });
      const r = await reemitirEnlaceSuperadminEnTransaccion(tx, WEB, VENCIDO);
      expect(r.usuario_id).toBe(dos.usuario_id);

      await tx.usuario.update({ where: { id: uno.usuario_id }, data: { eliminado_en: null } });
      const antes = await conteo(tx);
      expect(await rechazo(reemitirEnlaceSuperadminEnTransaccion(tx, WEB, VENCIDO))).toEqual([
        MENSAJE_REEMITIR_VARIOS_INVITADOS,
      ]);
      expect(await conteo(tx)).toEqual(antes);
    });
  });
});
