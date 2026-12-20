import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { avancePorRuta, type RutaParaAvance } from '../src/rutas/avance-rutas.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-82 (#437; P-178 #433, punto 3; P-181 #449): avance_pct de GET /rutas, el promedio del avance de
// «Mis rutas» (P-147 #293) de los trabajadores activos asignados. Contra PostgreSQL real, con la RLS
// de #52 y la API como novit_api (#142). Cubre CP-RUT-14 y RN-SEG-08.

type Servidor = Parameters<typeof request>[0];
type EstadoUsuario = 'activo' | 'inactivo' | 'pre_matriculado' | 'invitado' | 'bloqueado';

const url = process.env.DATABASE_URL_PRUEBAS ?? '';

describe('T-82 · Avance por ruta en la lista del admin (#437)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let rolTrabajador: string;
  let n = 0;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Seguridad');
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    const config = configuracionDePrueba({ DATABASE_URL: url });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const pedir = (ruta: string, quien: string) =>
    request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien);

  /** avance_pct de cada ruta que lista GET /rutas, por id. */
  const avances = async (quien = e.usuarios.adminAndina) => {
    const r = await pedir('/rutas', quien);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const datos = r.body.datos as { id: string; avance_pct: number | null }[];
    return new Map(datos.map((d) => [d.id, d.avance_pct]));
  };

  const enMisRutas = async (quien: string, ruta: string): Promise<number | undefined> => {
    const r = await pedir('/me/rutas', quien);
    expect(r.status).toBe(200);
    return (r.body.datos as { id: string; avance_pct: number }[]).find((d) => d.id === ruta)
      ?.avance_pct;
  };

  const curso = (): Promise<CursoCreado> =>
    crearCurso(bd, { categoria, titulo: `Curso ${String(++n)} ${e.sufijo}` });

  const puesto = async (empresa = e.andina): Promise<string> =>
    (
      await bd.puesto.create({
        data: {
          empresa_id: empresa,
          nombre: `Puesto ${String(++n)}`,
          nivel: 'operativo',
          alto_riesgo: true,
        },
      })
    ).id;

  const trabajador = async (d: {
    puesto: string;
    empresa?: string;
    estado?: EstadoUsuario;
    rol?: boolean;
    sede?: string;
    area?: string;
  }): Promise<string> => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: d.empresa ?? e.andina,
        sede_id: d.sede ?? null,
        area_id: d.area ?? null,
        puesto_id: d.puesto,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres: `Trabajador ${String(++n)}`,
        apellido_paterno: 'Quispe',
        apellido_materno: e.sufijo,
        celular: `+519${String(randomInt(10_000_000, 99_999_999))}`,
        estado: d.estado ?? 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    if (d.rol !== false) {
      await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    }
    return u.id;
  };

  const ruta = async (
    cursos: CursoCreado[],
    destinos: { tipo: 'puesto' | 'area' | 'sede' | 'usuario'; objetivo_id: string }[],
    d: { empresa?: string; estado?: 'borrador' | 'activa' | 'archivada' } = {},
  ): Promise<string> =>
    (
      await bd.ruta.create({
        data: {
          empresa_id: d.empresa ?? e.andina,
          nombre: `Ruta ${String(++n)}`,
          estado: d.estado ?? 'activa',
          cursos: { create: cursos.map((c, i) => ({ curso_id: c.id, orden: i + 1 })) },
          asignaciones: { create: destinos },
        },
      })
    ).id;

  const matricular = (
    usuario: string,
    c: CursoCreado,
    estado: Parameters<typeof crearMatricula>[1]['estado'],
    origen: 'ruta' | 'recertificacion' = 'ruta',
  ) => crearMatricula(bd, { empresa: e.andina, usuario, curso: c.id, estado, origen });

  const certificar = async (
    matricula_id: string,
    estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado',
  ) => {
    const m = await bd.matricula.findUniqueOrThrow({
      where: { id: matricula_id },
      include: { curso: { select: { codigo: true } } },
    });
    const sufijo = randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    const codigo = `FS-${m.curso.codigo}-2026-${sufijo}`;
    await bd.certificado.create({
      data: {
        empresa_id: m.empresa_id,
        matricula_id,
        usuario_id: m.usuario_id,
        curso_id: m.curso_id,
        codigo,
        nota: 16,
        emitido_en: new Date('2026-02-01T00:00:00Z'),
        vence_en: new Date('2027-02-01T00:00:00Z'),
        estado,
        pdf_key: `certificados/prueba/${codigo}.pdf`,
        hash_verificacion: 'a'.repeat(64),
      },
    });
  };

  it('CP-RUT-14: es el promedio de lo que ve cada trabajador activo en «Mis rutas»; quien está asignado dos veces cuenta una', async () => {
    const p = await puesto();
    const [sst, alt, loto] = [await curso(), await curso(), await curso()];
    const juan = await trabajador({ puesto: p });
    const rosa = await trabajador({ puesto: p });
    const pedro = await trabajador({ puesto: p });
    const elena = await trabajador({ puesto: p });
    const id = await ruta(
      [sst, alt, loto],
      [
        { tipo: 'puesto', objetivo_id: p },
        { tipo: 'usuario', objetivo_id: juan },
      ],
    );
    // Juan 100 %: aprobado, por vencer (con su recertificación abierta) y vigente.
    await matricular(juan, sst, 'aprobado');
    await certificar(await matricular(juan, alt, 'aprobado'), 'por_vencer');
    await matricular(juan, alt, 'no_iniciado', 'recertificacion');
    await certificar(await matricular(juan, loto, 'aprobado'), 'vigente');
    // Rosa 33 %: un vencido y un revocado no cuentan.
    await matricular(rosa, sst, 'aprobado');
    await certificar(await matricular(rosa, alt, 'vencido'), 'vencido');
    await certificar(await matricular(rosa, loto, 'aprobado'), 'revocado');
    // Pedro 33 %: completado no cuenta y una matrícula cerrada no se ve, aunque tenga certificado.
    await certificar(await matricular(pedro, alt, 'cerrado'), 'vigente');
    await matricular(pedro, sst, 'completado');
    await matricular(pedro, loto, 'aprobado');
    // Elena 0 %: sin matrículas.

    const vistos: (number | undefined)[] = [];
    for (const u of [juan, rosa, pedro, elena]) vistos.push(await enMisRutas(u, id));
    expect(vistos).toEqual([100, 33, 33, 0]);
    expect((await avances()).get(id)).toBe(42); // (100 + 33 + 33 + 0) ÷ 4 = 41.5
  });

  it('CP-RUT-14: no cuentan inactivos, bloqueados, invitados, pre-matriculados, eliminados ni quien no es trabajador (P-181 #449)', async () => {
    const p = await puesto();
    const c = await curso();
    const id = await ruta([c], [{ tipo: 'puesto', objetivo_id: p }]);
    for (const estado of ['inactivo', 'bloqueado', 'invitado', 'pre_matriculado'] as const) {
      await matricular(await trabajador({ puesto: p, estado }), c, 'aprobado');
    }
    await matricular(await trabajador({ puesto: p, rol: false }), c, 'aprobado');
    const eliminado = await trabajador({ puesto: p });
    await matricular(eliminado, c, 'aprobado');
    await bd.usuario.update({ where: { id: eliminado }, data: { eliminado_en: new Date() } });
    expect((await avances()).get(id)).toBeNull();

    await trabajador({ puesto: p });
    expect((await avances()).get(id)).toBe(0);
  });

  it('CP-RUT-14: sin promedio en borrador, archivada o sin asignar; alcanza por área y por sede', async () => {
    const p = await puesto();
    const c = await curso();
    const area = (
      await bd.area.create({ data: { empresa_id: e.andina, nombre: `Área ${String(++n)}` } })
    ).id;
    const sede = (
      await bd.sede.create({ data: { empresa_id: e.andina, nombre: `Sede ${String(++n)}` } })
    ).id;
    const destino = [{ tipo: 'area' as const, objetivo_id: area }];
    await matricular(await trabajador({ puesto: p, area }), c, 'aprobado');
    const deSede = await trabajador({ puesto: p, sede });
    const borrador = await ruta([c], destino, { estado: 'borrador' });
    const archivada = await ruta([c], destino, { estado: 'archivada' });
    const sinAsignar = await ruta([c], []);
    const porArea = await ruta([c], destino);
    const porSede = await ruta([c], [{ tipo: 'sede', objetivo_id: sede }]);

    const mapa = await avances();
    expect([borrador, archivada, sinAsignar].map((r) => mapa.get(r))).toEqual([null, null, null]);
    expect(mapa.get(porArea)).toBe(100);
    expect(await enMisRutas(deSede, porSede)).toBe(0);
    expect(mapa.get(porSede)).toBe(0);
  });

  it('P-147 (#293): un curso eliminado no cuenta en el avance', async () => {
    const p = await puesto();
    const [c, quitado] = [await curso(), await curso()];
    const u = await trabajador({ puesto: p });
    const id = await ruta([c, quitado], [{ tipo: 'puesto', objetivo_id: p }]);
    await matricular(u, c, 'aprobado');
    expect((await avances()).get(id)).toBe(50);
    await bd.curso.update({ where: { id: quitado.id }, data: { eliminado_en: new Date() } });
    expect(await enMisRutas(u, id)).toBe(100);
    expect((await avances()).get(id)).toBe(100);
  });

  it('RN-SEG-08: con el mismo curso general, cada empresa ve solo su avance; el superadmin, el de las dos', async () => {
    const general = await curso();
    const pAndina = await puesto();
    const pArequipa = await puesto(e.arequipa);
    await matricular(await trabajador({ puesto: pAndina }), general, 'aprobado');
    await trabajador({ puesto: pArequipa, empresa: e.arequipa });
    const deAndina = await ruta([general], [{ tipo: 'puesto', objetivo_id: pAndina }]);
    const deArequipa = await ruta([general], [{ tipo: 'puesto', objetivo_id: pArequipa }], {
      empresa: e.arequipa,
    });

    const andina = await avances();
    expect(andina.get(deAndina)).toBe(100);
    expect(andina.has(deArequipa)).toBe(false);
    const arequipa = await avances(e.usuarios.adminArequipa);
    expect(arequipa.get(deArequipa)).toBe(0);
    expect(arequipa.has(deAndina)).toBe(false);
    const todas = await avances(e.usuarios.superadmin);
    expect([todas.get(deAndina), todas.get(deArequipa)]).toEqual([100, 0]);
    expect((await pedir('/rutas', e.usuarios.supervisorLima)).status).toBe(403);
    expect((await pedir('/rutas', e.usuarios.rosaLima)).status).toBe(403);
  });

  it('T-82: cuatro consultas, con una ruta o con ocho (sin N+1)', async () => {
    const rutas: RutaParaAvance[] = [];
    for (let i = 0; i < 8; i++) {
      const p = await puesto();
      const c = await curso();
      for (let j = 0; j < 3; j++) await matricular(await trabajador({ puesto: p }), c, 'aprobado');
      const id = await ruta([c], [{ tipo: 'puesto', objetivo_id: p }]);
      rutas.push({ id, empresa_id: e.andina, curso_ids: [c.id] });
    }
    const contar = async (lista: RutaParaAvance[]) => {
      let consultas = 0;
      const contador = bd.$extends({
        query: {
          $allModels: {
            $allOperations: ({ args, query }) => {
              consultas += 1;
              return query(args);
            },
          },
        },
      });
      const r = await avancePorRuta(
        contador as unknown as Parameters<typeof avancePorRuta>[0],
        lista,
      );
      expect([...r.values()]).toEqual(lista.map(() => 100));
      return consultas;
    };
    expect(await contar(rutas.slice(0, 1))).toBe(4);
    expect(await contar(rutas)).toBe(4);
  });
});
