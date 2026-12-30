import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  aplicarAlcance,
  type ContextoRls,
  crearClientePrisma,
  type PrismaClient,
  ROL_APP,
  type TransaccionPrisma as Tx,
} from './index.js';

// T-172 (#625): dos aseguradoras en la misma base (RN-SEG-08, RN-ORG-02). Los datos se crean como dueño y
// se consultan con novit_app en los tres niveles; todo se deshace al terminar.

class Deshacer extends Error {}

const PREFIJO = '00000000-0000-4000-8000-000000172';
const id = (n: number): string => `${PREFIJO}${n.toString().padStart(3, '0')}`;

const SEGUROS = id(1);
const SALUD = id(2);
const CLIENTE = id(10);
const PLAN = id(20);
const OTRO_PLAN = id(21);
const TITULAR = id(30);
const CONYUGE = id(31);
const TRABAJADOR = id(32);
const CATEGORIA = id(40);
const DE_SEGUROS = id(50);
const DE_SALUD = id(51);
const DE_TODAS = id(52);

const enPlan: ContextoRls = { nivel: 'empresa', empresaId: PLAN, usuarioId: TITULAR };
const enCliente: ContextoRls = { nivel: 'empresa', empresaId: CLIENTE, usuarioId: TRABAJADOR };
const enSalud: ContextoRls = { nivel: 'aseguradora', aseguradoraId: SALUD, usuarioId: TITULAR };
const enSeguros: ContextoRls = {
  nivel: 'aseguradora',
  aseguradoraId: SEGUROS,
  usuarioId: TRABAJADOR,
};
const enPlataforma: ContextoRls = { nivel: 'todo', usuarioId: TRABAJADOR };

let cliente: PrismaClient;

beforeAll(() => {
  const url = process.env.DATABASE_URL_PRUEBAS ?? '';
  if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL 18 de prueba.');
  cliente = crearClientePrisma(url);
});
afterAll(async () => {
  await cliente.$disconnect();
});

async function sembrar(tx: Tx): Promise<void> {
  const sql = [
    `INSERT INTO aseguradora (id, clave, tipo, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado) VALUES
      ('${SEGUROS}', 'prueba-seguros', 'seguros', 'Seguros de prueba', '20017200001', 'Portal A', 'a172.test', '/a.png', '#287DA1', 'activa'),
      ('${SALUD}', 'prueba-salud', 'iafas', 'Salud de prueba', '20017200002', 'Portal B', 'b172.test', '/b.png', '#007A41', 'activa')`,
    `INSERT INTO empresa (id, aseguradora_id, tipo, razon_social, ruc, rubro, origen, estado) VALUES
      ('${CLIENTE}', '${SEGUROS}', 'cliente', 'Cliente de prueba', '20017200003', 'mineria', 'manual', 'activa'),
      ('${PLAN}', '${SALUD}', 'plan_salud', 'Plan de prueba', NULL, NULL, 'manual', 'activa'),
      ('${OTRO_PLAN}', '${SALUD}', 'plan_salud', 'Otro plan de prueba', NULL, NULL, 'manual', 'activa')`,
    `INSERT INTO usuario (id, empresa_id, titular_id, parentesco, tipo_documento, nro_documento, nombres, apellido_paterno, estado, origen, debe_cambiar_password) VALUES
      ('${TITULAR}', '${PLAN}', NULL, NULL, 'dni', '17200001', 'Rosa', 'Medina', 'activo', 'manual', false),
      ('${TRABAJADOR}', '${CLIENTE}', NULL, NULL, 'dni', '17200003', 'Juan', 'Pérez', 'activo', 'manual', false)`,
    `INSERT INTO usuario (id, empresa_id, titular_id, parentesco, tipo_documento, nro_documento, nombres, apellido_paterno, estado, origen, debe_cambiar_password) VALUES
      ('${CONYUGE}', '${PLAN}', '${TITULAR}', 'conyuge', 'dni', '17200002', 'Julio', 'Paredes', 'activo', 'manual', false)`,
    `INSERT INTO categoria (id, nombre, orden) VALUES ('${CATEGORIA}', 'Categoría T-172', 90)`,
    ...(
      [
        [DE_SEGUROS, `'${SEGUROS}'`, 'Z172A'],
        [DE_SALUD, `'${SALUD}'`, 'Z172B'],
        [DE_TODAS, 'NULL', 'Z172C'],
      ] as const
    ).flatMap(([curso, marca, codigo], i) => [
      `INSERT INTO curso (id, aseguradora_id, categoria_id, codigo, titulo, descripcion, portada_url, duracion_min, nivel, obligatorio, alto_riesgo, estado)
       VALUES ('${curso}', ${marca}, '${CATEGORIA}', '${codigo}', 'Curso ${codigo}', 'D', '/p.jpg', 30, 'basico', false, false, 'publicado')`,
      `INSERT INTO modulo (id, curso_id, titulo, orden) VALUES ('${id(60 + i)}', '${curso}', 'Módulo', 1)`,
      `INSERT INTO banco_preguntas (id, curso_id, nombre) VALUES ('${id(70 + i)}', '${curso}', 'Banco ${codigo}')`,
    ]),
  ];
  for (const s of sql) await tx.$executeRawUnsafe(s);
}

async function enTransaccion(fn: (tx: Tx) => Promise<void>): Promise<void> {
  const prueba = cliente.$transaction(
    async (tx) => {
      await sembrar(tx);
      await fn(tx);
      throw new Deshacer();
    },
    { timeout: 60_000 },
  );
  await expect(prueba).rejects.toThrow(Deshacer);
}

async function como<T>(tx: Tx, contexto: ContextoRls, fn: () => Promise<T>): Promise<T> {
  await tx.$executeRawUnsafe(`SET LOCAL ROLE ${ROL_APP}`);
  await aplicarAlcance(tx, contexto);
  const r = await fn();
  await tx.$executeRawUnsafe('RESET ROLE');
  return r;
}

const ids = async (tx: Tx, tabla: string): Promise<string[]> =>
  (
    await tx.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id::text FROM ${tabla} WHERE id::text LIKE '${PREFIJO}%' ORDER BY id`,
    )
  ).map((f) => f.id);

async function rechaza(tx: Tx, sql: string, motivo: RegExp): Promise<void> {
  await tx.$executeRawUnsafe('SAVEPOINT s');
  await expect(tx.$executeRawUnsafe(sql), sql).rejects.toThrow(motivo);
  await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT s');
}

describe('Más de una aseguradora en la misma base (T-172 #625)', () => {
  it('RN-SEG-08: cada marca ve su catálogo y el de todas, con sus módulos y bancos, y nunca el de otra', async () => {
    await enTransaccion(async (tx) => {
      for (const [contexto, cursos] of [
        [enPlan, [1, 2]],
        [enSalud, [1, 2]],
        [enCliente, [0, 2]],
        [enSeguros, [0, 2]],
        [enPlataforma, [0, 1, 2]],
      ] as const) {
        await como(tx, contexto, async () => {
          expect(await ids(tx, 'curso')).toEqual(cursos.map((n) => id(50 + n)));
          expect(await ids(tx, 'modulo')).toEqual(cursos.map((n) => id(60 + n)));
          expect(await ids(tx, 'banco_preguntas')).toEqual(cursos.map((n) => id(70 + n)));
        });
      }
    });
  });

  it('RN-ORG-02: el administrador de una marca no ve ni toca empresas ni personas de otra', async () => {
    await enTransaccion(async (tx) => {
      await como(tx, enSalud, async () => {
        expect(await ids(tx, 'empresa')).toEqual([PLAN, OTRO_PLAN]);
        expect(await ids(tx, 'usuario')).toEqual([TITULAR, CONYUGE]);
        expect(
          await tx.$executeRawUnsafe(`UPDATE usuario SET nombres = 'X' WHERE id = '${TRABAJADOR}'`),
        ).toBe(0);
        await rechaza(
          tx,
          `INSERT INTO usuario (empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno, estado, origen, debe_cambiar_password)
           VALUES ('${CLIENTE}', 'dni', '17200009', 'Ana', 'Rojas', 'activo', 'manual', false)`,
          /42501|row-level security/i,
        );
      });
      await como(tx, enSeguros, async () => {
        expect(await ids(tx, 'empresa')).toEqual([CLIENTE]);
        expect(await ids(tx, 'usuario')).toEqual([TRABAJADOR]);
      });
    });
  });

  it('RN-PRO-01: nadie se matricula en un curso de otra marca, tampoco como dueño de las tablas', async () => {
    await enTransaccion(async (tx) => {
      const matricular = (empresa: string, usuario: string, curso: string) =>
        `INSERT INTO matricula (empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
         VALUES ('${empresa}', '${usuario}', '${curso}', 'admin', 'no_iniciado', 14, 1)`;
      await rechaza(tx, matricular(PLAN, TITULAR, DE_SEGUROS), /curso/i);
      await rechaza(tx, matricular(CLIENTE, TRABAJADOR, DE_SALUD), /curso/i);
      await tx.$executeRawUnsafe(matricular(PLAN, TITULAR, DE_TODAS));
      await tx.$executeRawUnsafe(matricular(PLAN, TITULAR, DE_SALUD));
      // Ya en uso por la marca de salud: no se puede reservar para la otra.
      await rechaza(
        tx,
        `UPDATE curso SET aseguradora_id = '${SEGUROS}' WHERE id = '${DE_TODAS}'`,
        /ya lo usa otra aseguradora/,
      );
    });
  });

  it('un curso de una marca o de todas solo lo escribe la plataforma (decisión #21)', async () => {
    await enTransaccion(async (tx) => {
      const editar = (curso: string) =>
        tx.$executeRawUnsafe(`UPDATE curso SET descripcion = 'X' WHERE id = '${curso}'`);
      for (const contexto of [enPlan, enSalud]) {
        await como(tx, contexto, async () => {
          expect(await editar(DE_SALUD)).toBe(0);
          expect(await editar(DE_TODAS)).toBe(0);
        });
      }
      await como(tx, enPlataforma, async () => {
        expect(await editar(DE_SALUD)).toBe(1);
      });
    });
  });

  it('un plan no lleva RUC ni rubro, y una empresa cliente los exige (RN-ORG-01)', async () => {
    await enTransaccion(async (tx) => {
      await rechaza(
        tx,
        `UPDATE empresa SET ruc = NULL WHERE id = '${CLIENTE}'`,
        /empresa_ruc_y_rubro_segun_tipo/,
      );
      await rechaza(
        tx,
        `UPDATE empresa SET ruc = '20017200008' WHERE id = '${PLAN}'`,
        /empresa_ruc_y_rubro_segun_tipo/,
      );
    });
  });

  it('una familia tiene un solo nivel y vive en un solo plan', async () => {
    await enTransaccion(async (tx) => {
      const familiar = (empresa: string, titular: string, parentesco = `'hijo'`) =>
        `INSERT INTO usuario (empresa_id, titular_id, parentesco, tipo_documento, nro_documento, nombres, apellido_paterno, estado, origen, debe_cambiar_password)
         VALUES ('${empresa}', '${titular}', ${parentesco}, 'dni', '17200009', 'Ana', 'Rojas', 'activo', 'manual', false)`;
      await rechaza(tx, familiar(OTRO_PLAN, TITULAR), /titular/i);
      await rechaza(tx, familiar(PLAN, CONYUGE), /titular/i);
      await rechaza(tx, familiar(PLAN, TITULAR, 'NULL'), /usuario_familia_completa/);
      await tx.$executeRawUnsafe(familiar(PLAN, TITULAR));
    });
  });

  it('RN-ORG-10: una empresa cliente contrata un plan de su marca, y nada más', async () => {
    await enTransaccion(async (tx) => {
      const EMPRESA = id(22);
      await tx.$executeRawUnsafe(`INSERT INTO empresa
        (id, aseguradora_id, tipo, razon_social, ruc, rubro, plan_id, origen, estado)
        VALUES ('${EMPRESA}', '${SALUD}', 'cliente', 'Empresa con plan', '20017200004', 'industria', '${PLAN}', 'manual', 'activa')`);
      const pone = (empresa: string, plan: string) =>
        `UPDATE empresa SET plan_id = '${plan}' WHERE id = '${empresa}'`;
      await rechaza(tx, pone(CLIENTE, PLAN), /empresa_plan_id_aseguradora_id_fkey/);
      await rechaza(tx, pone(OTRO_PLAN, PLAN), /empresa_plan_solo_cliente/);
      await rechaza(tx, pone(EMPRESA, EMPRESA), /RN-ORG-10|empresa_plan_solo_cliente/);
      await rechaza(
        tx,
        `UPDATE empresa SET tipo = 'cliente', ruc = '20017200005', rubro = 'otro' WHERE id = '${PLAN}'`,
        /RN-ORG-10/,
      );
      await tx.$executeRawUnsafe(pone(EMPRESA, OTRO_PLAN));
    });
  });

  it('RN-SEG-15: solo un curso reservado a una marca puede ser sensible', async () => {
    await enTransaccion(async (tx) => {
      const marca = (curso: string) => `UPDATE curso SET sensible = true WHERE id = '${curso}'`;
      await rechaza(tx, marca(DE_TODAS), /curso_sensible_de_una_marca/);
      await tx.$executeRawUnsafe(marca(DE_SALUD));
    });
  });

  it('T-178: dos aseguradoras comparten sus cursos por tipo; una IAFAS no los ve y no se mezclan personas', async () => {
    await enTransaccion(async (tx) => {
      const EPS = id(3);
      const CLIENTE_EPS = id(11);
      const EN_EPS = id(33);
      for (const s of [
        `INSERT INTO aseguradora (id, clave, tipo, razon_social, ruc, nombre_portal, dominio, logo_url, color_primario, estado)
         VALUES ('${EPS}', 'prueba-eps', 'seguros', 'EPS de prueba', '20017200006', 'Portal C', 'c172.test', '/c.png', '#002D72', 'activa')`,
        `INSERT INTO empresa (id, aseguradora_id, tipo, razon_social, ruc, rubro, origen, estado)
         VALUES ('${CLIENTE_EPS}', '${EPS}', 'cliente', 'Cliente de la EPS', '20017200007', 'construccion', 'manual', 'activa')`,
        `INSERT INTO usuario (id, empresa_id, tipo_documento, nro_documento, nombres, apellido_paterno, estado, origen, debe_cambiar_password)
         VALUES ('${EN_EPS}', '${CLIENTE_EPS}', 'dni', '17200011', 'Luz', 'Soto', 'activo', 'manual', false)`,
      ])
        await tx.$executeRawUnsafe(s);
      const enEps: ContextoRls = { nivel: 'aseguradora', aseguradoraId: EPS, usuarioId: EN_EPS };
      const enClienteEps: ContextoRls = {
        nivel: 'empresa',
        empresaId: CLIENTE_EPS,
        usuarioId: EN_EPS,
      };
      await como(tx, enEps, async () => {
        expect(await ids(tx, 'curso')).toEqual([DE_TODAS]);
      });

      await tx.$executeRawUnsafe(
        `UPDATE curso SET aseguradora_id = NULL, aseguradora_tipo = 'seguros' WHERE id = '${DE_SEGUROS}'`,
      );
      for (const contexto of [enEps, enClienteEps, enSeguros, enCliente]) {
        await como(tx, contexto, async () => {
          expect(await ids(tx, 'curso')).toEqual([DE_SEGUROS, DE_TODAS]);
          expect(await ids(tx, 'modulo')).toEqual([id(60), id(62)]);
          expect(await ids(tx, 'banco_preguntas')).toEqual([id(70), id(72)]);
        });
      }
      for (const contexto of [enPlan, enSalud]) {
        await como(tx, contexto, async () => {
          expect(await ids(tx, 'curso')).toEqual([DE_SALUD, DE_TODAS]);
          expect(await ids(tx, 'modulo')).toEqual([id(61), id(62)]);
        });
      }
      await como(tx, enEps, async () => {
        expect(await ids(tx, 'empresa')).toEqual([CLIENTE_EPS]);
        expect(await ids(tx, 'usuario')).toEqual([EN_EPS]);
      });
      await como(tx, enSeguros, async () => {
        expect(await ids(tx, 'empresa')).toEqual([CLIENTE]);
        expect(await ids(tx, 'usuario')).toEqual([TRABAJADOR]);
      });

      const matricular = (empresa: string, usuario: string, curso: string) =>
        `INSERT INTO matricula (empresa_id, usuario_id, curso_id, origen, estado, nota_minima, version_curso)
         VALUES ('${empresa}', '${usuario}', '${curso}', 'admin', 'no_iniciado', 14, 1)`;
      await tx.$executeRawUnsafe(matricular(CLIENTE_EPS, EN_EPS, DE_SEGUROS));
      await rechaza(tx, matricular(PLAN, TITULAR, DE_SEGUROS), /curso/i);
      // Compartir por tipo excluye reservar, y no se puede si ya lo usa otro tipo.
      await rechaza(
        tx,
        `UPDATE curso SET aseguradora_tipo = 'iafas' WHERE id = '${DE_SALUD}'`,
        /curso_tipo_solo_compartido/,
      );
      await tx.$executeRawUnsafe(matricular(PLAN, TITULAR, DE_TODAS));
      await rechaza(
        tx,
        `UPDATE curso SET aseguradora_tipo = 'seguros' WHERE id = '${DE_TODAS}'`,
        /ya lo usa otra aseguradora/,
      );
    });
  });
});
