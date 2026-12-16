import { verify } from '@node-rs/argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serializarSemilla } from '../pruebas/semilla.js';
import {
  aplicarAlcance,
  CONTEXTO_SISTEMA,
  crearClientePrisma,
  type PrismaClient,
} from '../index.js';
import { CLAVE_PRUEBAS, EMPRESA } from './datos-etapa-0.js';
import { cargarSemillaEtapa0, type ClienteTransaccion } from './semilla.js';

// Carga real de la semilla de la etapa 0 (#54) en PostgreSQL. Todo corre en una transacción que se
// deshace al final: la base de pruebas queda como estaba y no choca con las demás pruebas.

class Deshacer extends Error {}

const TABLAS = [
  'aseguradora',
  'empresa',
  'sede',
  'area',
  'puesto',
  'usuario',
  'usuario_rol',
] as const;
type Conteo = Record<(typeof TABLAS)[number], number>;

async function contar(tx: ClienteTransaccion): Promise<Conteo> {
  const conteo = {} as Conteo;
  for (const tabla of TABLAS) {
    const [fila] = await tx.$queryRawUnsafe<{ n: number }[]>(
      `SELECT count(*)::int AS n FROM "${tabla}"`,
    );
    conteo[tabla] = fila?.n ?? -1;
  }
  return conteo;
}

describe('Carga de la semilla de la etapa 0 en PostgreSQL (#54)', () => {
  let cliente: PrismaClient;

  beforeAll(() => {
    const url = process.env.DATABASE_URL_PRUEBAS ?? '';
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
    cliente = crearClientePrisma(url);
  });

  afterAll(async () => {
    await cliente.$disconnect();
  });

  it('carga la organización y los usuarios, y una segunda carga no duplica nada', async () => {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          const antes = await contar(tx);
          await cargarSemillaEtapa0(tx);
          const primera = await contar(tx);
          const hashes = await tx.usuario.findMany({
            select: { id: true, password_hash: true },
            orderBy: { id: 'asc' },
          });

          await cargarSemillaEtapa0(tx);
          const segunda = await contar(tx);

          // Idempotente: mismas filas y mismos hashes (la clave no se vuelve a calcular).
          expect(segunda).toEqual(primera);
          const hashesDespues = await tx.usuario.findMany({
            select: { id: true, password_hash: true },
            orderBy: { id: 'asc' },
          });
          expect(hashesDespues.map((u) => [u.id, u.password_hash])).toEqual(
            hashes.map((u) => [u.id, u.password_hash]),
          );

          expect(primera.aseguradora - antes.aseguradora).toBe(1);
          expect(primera.empresa - antes.empresa).toBe(1);

          const empresa = await tx.empresa.findUniqueOrThrow({
            where: { ruc: EMPRESA.ruc },
            include: {
              aseguradora: true,
              sedes: { orderBy: { nombre: 'asc' } },
              puestos: true,
              areas: true,
            },
          });
          expect(empresa).toMatchObject({
            razon_social: 'Empresa Andina S.A.C.',
            rubro: 'mineria',
            origen: 'emifast',
            estado: 'activa',
            nro_poliza_sctr: 'SCTR-2026-004512',
          });
          expect(empresa.aseguradora.razon_social).toBe('FeSeguros S.A.');
          expect(empresa.sedes.map((s) => s.nombre)).toEqual([
            'Administración',
            'Planta Lima',
            'Sede Arequipa',
            'Unidad Minera Sur',
          ]);
          expect(empresa.puestos).toHaveLength(14);
          expect(empresa.areas).toHaveLength(0);

          // 48 trabajadores con solo el rol trabajador, todos de Empresa Andina.
          const trabajadores = await tx.usuario.findMany({
            where: { empresa_id: empresa.id, roles: { some: { rol: { clave: 'trabajador' } } } },
            include: { roles: { include: { rol: true } } },
          });
          expect(trabajadores).toHaveLength(48);
          for (const t of trabajadores) {
            expect(t.roles.map((r) => r.rol.clave)).toEqual(['trabajador']);
            expect(t.estado).toBe('activo');
            expect(t.pin_hash).toBeNull();
          }

          // CP-SEG-01: Norma ingresa con DNI 45392423 y la contraseña de prueba (hash argon2id).
          const norma = await tx.usuario.findFirstOrThrow({
            where: { empresa_id: empresa.id, tipo_documento: 'dni', nro_documento: '45392423' },
            include: { sede: true, puesto: true },
          });
          expect(norma).toMatchObject({
            nombres: 'Norma',
            apellido_paterno: 'Quispe',
            apellido_materno: 'Huamán',
            estado: 'activo',
          });
          expect(norma.sede?.nombre).toBe('Unidad Minera Sur');
          expect(norma.puesto?.nivel).toBe('supervision');
          expect(norma.password_hash).toMatch(/^\$argon2id\$/);
          expect(norma.password_hash).not.toContain(CLAVE_PRUEBAS);
          expect(await verify(norma.password_hash ?? '', CLAVE_PRUEBAS)).toBe(true);
          expect(await verify(norma.password_hash ?? '', 'otra-clave-1')).toBe(false);

          // CP-SEG-10: supervisor con alcance Planta Lima (usuario_rol.sede_id, RN-SEG-08).
          const supervisor = await tx.usuarioRol.findFirstOrThrow({
            where: {
              rol: { clave: 'supervisor' },
              usuario: { empresa_id: empresa.id, nro_documento: '40112233' },
            },
            include: { sede: true },
          });
          expect(supervisor.sede?.nombre).toBe('Planta Lima');
          expect(supervisor.aprueba_activacion).toBe(false);

          // CP-ACT-38 (P-154 #316): Jorge Salazar supervisa Planta Lima y Unidad Minera Sur, con una
          // fila de usuario_rol por sede que la segunda carga no duplica.
          const deJorge = await tx.usuarioRol.findMany({
            where: {
              rol: { clave: 'supervisor' },
              usuario: { empresa_id: empresa.id, nro_documento: '40334455' },
            },
            include: { sede: true },
          });
          expect(deJorge.map((r) => r.sede?.nombre).sort()).toEqual([
            'Planta Lima',
            'Unidad Minera Sur',
          ]);

          // CP-SEG-05 / CP-SEG-09: admin de Empresa Andina dentro de su empresa.
          const admin = await tx.usuarioRol.findFirstOrThrow({
            where: { rol: { clave: 'admin_empresa' }, usuario: { empresa_id: empresa.id } },
            include: { usuario: true },
          });
          expect(admin.usuario.email).toBe('maria.fuentes@andina.test');
          expect(admin.sede_id).toBeNull();

          // Cuentas sin empresa: admin_aseguradora (con su aseguradora) y superadmin (sin ninguna).
          const aseguradora = await tx.usuarioRol.findFirstOrThrow({
            where: { rol: { clave: 'admin_aseguradora' }, usuario: { nro_documento: '70000002' } },
            include: { usuario: true },
          });
          expect(aseguradora.usuario.empresa_id).toBeNull();
          expect(aseguradora.usuario.aseguradora_id).toBe(empresa.aseguradora_id);
          const superadmin = await tx.usuarioRol.findFirstOrThrow({
            where: { rol: { clave: 'superadmin' }, usuario: { nro_documento: '70000003' } },
            include: { usuario: true },
          });
          expect(superadmin.usuario.empresa_id).toBeNull();
          expect(superadmin.usuario.aseguradora_id).toBeNull();

          // Aislamiento: ningún usuario de la semilla apunta a una sede o puesto de otra empresa.
          const cruzados = await tx.$queryRaw<{ n: number }[]>`
            SELECT count(*)::int AS n FROM usuario u
            LEFT JOIN sede s ON s.id = u.sede_id
            LEFT JOIN puesto p ON p.id = u.puesto_id
            WHERE (s.id IS NOT NULL AND s.empresa_id IS DISTINCT FROM u.empresa_id)
               OR (p.id IS NOT NULL AND p.empresa_id IS DISTINCT FROM u.empresa_id)`;
          expect(cruzados[0]?.n).toBe(0);

          // Los DNI que los casos CP necesitan ausentes no se crean (CP-ACT-01, CP-ACT-10, CP-ACT-13).
          const ausentes = await tx.usuario.count({
            where: { nro_documento: { in: ['45781236', '70123456', '11111111'] } },
          });
          expect(ausentes).toBe(0);

          throw new Deshacer();
        },
        { timeout: 120_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }, 180_000);

  it('una segunda carga devuelve a su estado de prueba a un usuario que cambió', async () => {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          await cargarSemillaEtapa0(tx);
          const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
          await tx.usuario.updateMany({
            where: { empresa_id: empresa.id, nro_documento: '45392423' },
            data: { estado: 'bloqueado', intentos_fallidos: 5, password_hash: 'otro' },
          });
          await tx.sede.updateMany({
            where: { empresa_id: empresa.id, nombre: 'Planta Lima' },
            data: { nombre: 'PLANTA LIMA' },
          });

          await cargarSemillaEtapa0(tx);

          const norma = await tx.usuario.findFirstOrThrow({
            where: { empresa_id: empresa.id, nro_documento: '45392423' },
          });
          expect(norma.estado).toBe('activo');
          expect(norma.intentos_fallidos).toBe(0);
          expect(await verify(norma.password_hash ?? '', CLAVE_PRUEBAS)).toBe(true);
          // RN-ORG-04: la sede renombrada en mayúsculas se reconoce y no se duplica.
          expect(await tx.sede.count({ where: { empresa_id: empresa.id } })).toBe(4);

          throw new Deshacer();
        },
        { timeout: 120_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }, 180_000);
  it('RLS (#52): con el contexto de sistema también carga, sin duplicar, y otra empresa no la ve', async () => {
    await expect(
      cliente.$transaction(
        async (tx) => {
          await serializarSemilla(tx);
          // Como dueño de las tablas (así corre `pnpm semilla`) y luego como novit_app con nivel «todo».
          await cargarSemillaEtapa0(tx);
          const comoDueno = await contar(tx);
          await aplicarAlcance(tx, CONTEXTO_SISTEMA);
          await cargarSemillaEtapa0(tx);
          expect(await contar(tx)).toEqual(comoDueno);

          const empresa = await tx.empresa.findUniqueOrThrow({ where: { ruc: EMPRESA.ruc } });
          // CP-SEG-09: con el alcance de otra empresa no se ve ningún usuario de Empresa Andina.
          await aplicarAlcance(tx, {
            nivel: 'empresa',
            empresaId: '00000000-0000-4000-8000-00000000ffff',
          });
          expect(await tx.usuario.count({ where: { empresa_id: empresa.id } })).toBe(0);
          await aplicarAlcance(tx, { nivel: 'empresa', empresaId: empresa.id });
          expect(await tx.usuario.count({ where: { empresa_id: empresa.id } })).toBe(51);

          throw new Deshacer();
        },
        { timeout: 120_000 },
      ),
    ).rejects.toBeInstanceOf(Deshacer);
  }, 180_000);
});
