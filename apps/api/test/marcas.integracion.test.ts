import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { emitirCertificado } from '../src/certificacion/certificados/emision.js';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { MENSAJE_SOLO_SEGUROS } from '../src/marcas/solo-seguros.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  type CuentaPrueba,
  URL_PRUEBAS,
} from './datos-acceso.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  correoLocalDe,
  tokenDesdeBase,
} from './utilidades.js';

// T-172 (#625): dos aseguradoras en la misma base, contra PostgreSQL y con la API como novit_api.
// RN-SEG-01, RN-SEG-08, RN-ORG-02 y RN-CUR-04.

type Servidor = Parameters<typeof request>[0];

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let correo: CorreoLocal;
let soltar: () => Promise<void> = () => Promise.resolve();

let seguros: { aseguradoraId: string; empresaId: string; clave: string };
let salud: { aseguradoraId: string; planId: string; clave: string };
/** Otra del mismo tipo que `seguros`: comparte sus cursos (T-178 #634). */
let eps: { aseguradoraId: string; empresaId: string; clave: string };
let trabajador: CuentaPrueba;
let trabajadorEps: CuentaPrueba;
let adminEps: CuentaPrueba;
let titular: CuentaPrueba;
let conyuge: CuentaPrueba;
let adminSalud: CuentaPrueba;
let gestorPlan: CuentaPrueba;
const cursos = {} as Record<
  'seguros' | 'salud' | 'anunciado' | 'comun' | 'compartido',
  CursoCreado
>;

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();

  const a = await crearEmpresa(bd);
  const claveDe = async (id: string) =>
    (await bd.aseguradora.findUniqueOrThrow({ where: { id } })).clave;
  seguros = { ...a, clave: await claveDe(a.aseguradoraId) };
  const b = await crearEmpresa(bd, 'Cliente sin uso S.A.C.');
  await bd.aseguradora.update({
    where: { id: b.aseguradoraId },
    data: { tipo: 'iafas', nombre_portal: 'Escuela de Salud' },
  });
  const plan = await bd.empresa.create({
    data: {
      aseguradora_id: b.aseguradoraId,
      tipo: 'plan_salud',
      razon_social: 'Plan de prueba',
      origen: 'manual',
      estado: 'activa',
    },
  });
  salud = {
    aseguradoraId: b.aseguradoraId,
    planId: plan.id,
    clave: await claveDe(b.aseguradoraId),
  };

  const c = await crearEmpresa(bd, 'Cliente de la EPS S.A.C.');
  eps = { ...c, clave: await claveDe(c.aseguradoraId) };
  trabajadorEps = await crearCuenta(bd, { empresaId: eps.empresaId, rol: 'trabajador' });
  adminEps = await crearCuenta(bd, {
    empresaId: null,
    aseguradoraId: eps.aseguradoraId,
    rol: 'admin_aseguradora',
  });

  trabajador = await crearCuenta(bd, { empresaId: seguros.empresaId, rol: 'trabajador' });
  titular = await crearCuenta(bd, { empresaId: plan.id, rol: 'trabajador', nombres: 'Elena' });
  conyuge = await crearCuenta(bd, { empresaId: plan.id, rol: 'trabajador', nombres: 'Julio' });
  await bd.usuario.update({
    where: { id: conyuge.id },
    data: { titular_id: titular.id, parentesco: 'conyuge' },
  });
  gestorPlan = await crearCuenta(bd, { empresaId: plan.id, rol: 'admin_empresa' });
  adminSalud = await crearCuenta(bd, {
    empresaId: null,
    aseguradoraId: salud.aseguradoraId,
    rol: 'admin_aseguradora',
  });

  const categoria = await crearCategoria(bd, 'Marcas');
  const curso = async (titulo: string, aseguradora_id: string | null, anunciado = false) => {
    const c = await crearCurso(bd, {
      categoria,
      titulo: `${titulo} ${titular.dni}`,
      modulos: anunciado ? [] : [2],
    });
    await bd.curso.update({
      where: { id: c.id },
      data: { aseguradora_id, ...(anunciado ? { estado: 'anunciado' } : {}) },
    });
    return c;
  };
  cursos.seguros = await curso('Curso de seguros', seguros.aseguradoraId);
  cursos.salud = await curso('Curso de salud', salud.aseguradoraId);
  cursos.anunciado = await curso('Curso anunciado', salud.aseguradoraId, true);
  cursos.comun = await curso('Curso de todas', null);
  cursos.compartido = await curso('Curso compartido', null);
  await bd.curso.update({
    where: { id: cursos.compartido.id },
    data: { aseguradora_tipo: 'seguros' },
  });
  const matricula = (usuario: string, estado: 'aprobado' | 'en_curso') =>
    crearMatricula(bd, { empresa: plan.id, usuario, curso: cursos.salud.id, estado });
  await matricula(conyuge.id, 'aprobado');
  await matricula(titular.id, 'en_curso');

  const modulo = await Test.createTestingModule({
    imports: [
      AppModule.registrar(
        configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS, WEB_ORIGEN: 'https://web.prueba.pe' }),
      ),
    ],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, configuracionDePrueba());
  await app.init();
  servidor = app.getHttpServer();
  correo = correoLocalDe(app);
}, 180_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

const como = (u: CuentaPrueba, metodo: 'get' | 'post', ruta: string) =>
  request(servidor)[metodo](`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, u.id);
const login = (u: CuentaPrueba, marca?: string) =>
  request(servidor)
    .post('/v1/auth/login')
    .send({ identificador: u.dni, clave: u.password, ...(marca === undefined ? {} : { marca }) });

interface CursoLista {
  id: string;
  estado: string;
  puede_inscribirse: boolean;
}

/** Cuáles de los cuatro cursos ve la cuenta en el catálogo. */
async function catalogo(u: CuentaPrueba, filtro = ''): Promise<Record<string, CursoLista>> {
  const r = await como(u, 'get', `/cursos${filtro}`).expect(200);
  const lista = (r.body as { datos: CursoLista[] }).datos;
  return Object.fromEntries(
    Object.entries(cursos).flatMap(([nombre, c]) => {
      const fila = lista.find((x) => x.id === c.id);
      return fila === undefined ? [] : [[nombre, fila]];
    }),
  );
}

describe('Marcas en la página de ingreso (T-172 #625)', () => {
  it('GET /marcas y /marcas/:clave son públicos y no dan datos internos', async () => {
    const lista = await request(servidor).get('/v1/marcas').expect(200);
    expect((lista.body as { clave: string }[]).map((m) => m.clave)).toEqual(
      expect.arrayContaining([seguros.clave, salud.clave]),
    );
    const una = await request(servidor).get(`/v1/marcas/${salud.clave}`).expect(200);
    expect(una.body).toMatchObject({
      clave: salud.clave,
      tipo: 'iafas',
      nombre_portal: 'Escuela de Salud',
    });
    expect(JSON.stringify(una.body)).not.toMatch(/"(ruc|dominio|id)"/);
    await request(servidor).get('/v1/marcas/no-existe').expect(404);
  });

  it('RN-SEG-01: con la marca de la ruta solo entran sus cuentas; la de otra recibe el 401 genérico', async () => {
    await login(titular, salud.clave).expect(200);
    const ajena = await login(titular, seguros.clave).expect(401);
    const inexistente = await request(servidor)
      .post('/v1/auth/login')
      .send({ identificador: '00000001', clave: 'Errada2026', marca: seguros.clave })
      .expect(401);
    expect(ajena.body).toEqual(inexistente.body);
    // Sin marca, como siempre.
    await login(titular).expect(200);
    await login(trabajador).expect(200);
  });

  it('RN-SEG-01 · T-178: dos aseguradoras del mismo tipo comparten cursos, nunca el ingreso', async () => {
    await login(trabajadorEps, eps.clave).expect(200);
    await login(adminEps, eps.clave).expect(200);
    const genericos = [
      await login(trabajadorEps, seguros.clave).expect(401),
      await login(trabajador, eps.clave).expect(401),
      await login(titular, eps.clave).expect(401),
      await login(trabajadorEps, salud.clave).expect(401),
    ].map((r) => r.body as unknown);
    for (const cuerpo of genericos) expect(cuerpo).toEqual(genericos[0]);
  });

  it('la recuperación con marca solo escribe a la cuenta de esa marca y el enlace la conserva', async () => {
    const pedir = async (marca: string) => {
      const r = await request(servidor)
        .post('/v1/auth/recuperar')
        .send({ correo: titular.email, marca });
      expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
      await new Promise((ok) => setTimeout(ok, 500));
      await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
      return correo.enviados.filter((m) => m.para.includes(titular.email ?? ''));
    };
    expect(await pedir(seguros.clave)).toHaveLength(0);
    await pedir(salud.clave);
    // El envío va después de responder: con carga puede tardar más que la espera de arriba.
    await vi.waitFor(
      () => {
        const suyos = correo.enviados.filter((m) => m.para.includes(titular.email ?? ''));
        expect(suyos).toHaveLength(1);
        expect(suyos[0]?.texto).toContain(`&marca=${salud.clave}`);
      },
      { timeout: 10_000, interval: 100 },
    );
  });
});

describe('Cursos por marca y anunciados (T-172 #625)', () => {
  it('RN-SEG-08: cada marca ve sus cursos y los de todas; el de otra responde 404', async () => {
    expect(Object.keys(await catalogo(trabajador)).sort()).toEqual([
      'compartido',
      'comun',
      'seguros',
    ]);
    expect(Object.keys(await catalogo(titular)).sort()).toEqual(['anunciado', 'comun', 'salud']);
    expect(Object.keys(await catalogo(gestorPlan)).sort()).toEqual(['anunciado', 'comun', 'salud']);
    await como(titular, 'get', `/cursos/${cursos.seguros.id}`).expect(404);
    await como(trabajador, 'get', `/cursos/${cursos.salud.id}`).expect(404);
    await como(trabajador, 'get', `/cursos/${cursos.anunciado.id}`).expect(404);
    await como(titular, 'post', '/me/matriculas').send({ curso_id: cursos.seguros.id }).expect(404);
  });

  it('RN-SEG-08 · T-178: un curso compartido por tipo es el mismo en las dos aseguradoras; la IAFAS no lo ve', async () => {
    for (const u of [trabajadorEps, adminEps]) {
      expect(Object.keys(await catalogo(u)).sort()).toEqual(['compartido', 'comun']);
    }
    await como(trabajadorEps, 'get', `/cursos/${cursos.seguros.id}`).expect(404);
    await como(titular, 'get', `/cursos/${cursos.compartido.id}`).expect(404);
    const inscribir = (u: CuentaPrueba) =>
      como(u, 'post', '/me/matriculas').send({ curso_id: cursos.compartido.id });
    await inscribir(trabajador).expect(201);
    await inscribir(trabajadorEps).expect(201);
    await inscribir(titular).expect(404);
  });

  it('RN-CUR-04: un anunciado se ve y tiene ficha, pero no admite inscripción', async () => {
    const { anunciado, comun } = await catalogo(titular);
    expect(anunciado).toMatchObject({ estado: 'anunciado', puede_inscribirse: false });
    expect(comun).toMatchObject({ estado: 'publicado', puede_inscribirse: true });
    expect(Object.keys(await catalogo(titular, '?estado=anunciado'))).toEqual(['anunciado']);
    await como(titular, 'get', '/cursos?estado=borrador').expect(403);

    const ficha = await como(titular, 'get', `/cursos/${cursos.anunciado.id}`).expect(200);
    expect(ficha.body).toMatchObject({
      estado: 'anunciado',
      modulos: [],
      puede_inscribirse: false,
    });

    const r = await como(titular, 'post', '/me/matriculas')
      .send({ curso_id: cursos.anunciado.id })
      .expect(409);
    expect(r.body).toMatchObject({
      error: {
        codigo: 'CONFLICTO',
        mensaje: 'Este curso estará disponible próximamente. Todavía no admite inscripciones.',
      },
    });
    await como(gestorPlan, 'post', '/matriculas')
      .send({ curso_id: cursos.anunciado.id, usuario_ids: [titular.id] })
      .expect(409);
  });
});

describe('Perfil, familia y administración por marca (T-172 #625)', () => {
  it('GET /me: la marca y la familia; el titular ve los avances de todos y el familiar, los suyos', async () => {
    const mio = await como(titular, 'get', '/me').expect(200);
    expect(mio.body).toMatchObject({
      aseguradora: { clave: salud.clave, tipo: 'iafas', nombre_portal: 'Escuela de Salud' },
      familia: { titular: true },
    });
    const { integrantes } = (mio.body as { familia: { integrantes: object[] } }).familia;
    expect(integrantes).toHaveLength(2);
    expect(integrantes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: titular.id, parentesco: null, cursos_en_curso: 1 }),
        expect.objectContaining({ id: conyuge.id, parentesco: 'conyuge', cursos_aprobados: 1 }),
      ]),
    );

    const suyo = await como(conyuge, 'get', '/me').expect(200);
    const { familia } = suyo.body as { familia: { titular: boolean; integrantes: object[] } };
    expect(familia.titular).toBe(false);
    expect(familia.integrantes).toHaveLength(1);
    expect(JSON.stringify(familia)).not.toContain(titular.id);

    const otro = await como(trabajador, 'get', '/me').expect(200);
    expect(otro.body).toMatchObject({ aseguradora: { clave: seguros.clave }, familia: null });
  });

  it('RN-SEG-08: el titular ve cuántos cursos llevan los suyos, nunca cuáles', async () => {
    // Un curso de salud mental, por ejemplo, es un dato sensible de otro adulto.
    const delConyuge = await bd.matricula.findMany({
      where: { usuario_id: conyuge.id },
      include: { curso: { select: { titulo: true } } },
    });
    expect(delConyuge.length).toBeGreaterThan(0);
    const mio = await como(titular, 'get', '/me').expect(200);
    const { integrantes } = (mio.body as { familia: { integrantes: object[] } }).familia;
    for (const i of integrantes) {
      expect(Object.keys(i).sort()).toEqual(
        ['cursos_aprobados', 'cursos_en_curso', 'id', 'nombre', 'parentesco'].sort(),
      );
    }
    for (const m of delConyuge) {
      expect(mio.text).not.toContain(m.curso.titulo);
      expect(mio.text).not.toContain(m.curso_id);
      // Tampoco por otra puerta: ni su ficha, ni sus matrículas, ni sus certificados.
      const rutas = [
        `/usuarios/${conyuge.id}`,
        `/matriculas?usuario_id=${conyuge.id}`,
        `/matriculas/${m.id}`,
        `/calificaciones?usuario_id=${conyuge.id}`,
        `/me/certificados?usuario_id=${conyuge.id}`,
      ];
      for (const ruta of rutas) {
        const r = await como(titular, 'get', ruta);
        if (ruta.startsWith('/me/')) expect(r.status, ruta).toBeLessThan(500);
        else expect([403, 404], `${ruta}: ${String(r.status)}`).toContain(r.status);
        expect(r.text, ruta).not.toContain(m.id);
      }
    }
  });

  it('T-172: cada marca elige entre las categorías que tienen sus cursos', async () => {
    const propia = await crearCategoria(bd, 'Solo salud');
    const c = await crearCurso(bd, {
      categoria: propia,
      titulo: `De salud ${titular.dni}`,
      modulos: [1],
    });
    await bd.curso.update({ where: { id: c.id }, data: { aseguradora_id: salud.aseguradoraId } });
    const deSeguros = await crearCuenta(bd, { empresaId: seguros.empresaId, rol: 'admin_empresa' });
    const ids = async (u: CuentaPrueba) =>
      ((await como(u, 'get', '/gestion/categorias').expect(200)).body as { id: string }[]).map(
        (x) => x.id,
      );
    expect(await ids(gestorPlan)).toContain(propia);
    expect(await ids(deSeguros)).not.toContain(propia);
  });

  it('RN-LOG-05: el nivel más alto se nombra con las palabras de cada marca', async () => {
    const usuarios = [titular.id, trabajador.id];
    await bd.registroPuntos.createMany({
      data: usuarios.map((usuario_id) => ({
        usuario_id,
        puntos: 2600,
        motivo: 'comunidad' as const,
        referencia_id: randomUUID(),
      })),
    });
    const nivelDe = async (u: CuentaPrueba) =>
      ((await como(u, 'get', '/me/logros').expect(200)).body as { nivel: { nombre: string } }).nivel
        .nombre;
    expect(await nivelDe(titular)).toBe('Referente de salud');
    expect(await nivelDe(trabajador)).toBe('Referente SST');
  });

  it('RN-CER-03: el certificado sale con el prefijo de la marca de su plan', async () => {
    class Deshacer extends Error {}
    const codigos: (string | undefined)[] = [];
    const matricula = await bd.matricula.findFirstOrThrow({
      where: { usuario_id: conyuge.id, estado: 'aprobado' },
    });
    // La clave de la marca es única en la base: se pone solo dentro de la transacción.
    await expect(
      bd.$transaction(async (tx) => {
        await tx.matricula.update({ where: { id: matricula.id }, data: { nota_final: 18 } });
        for (const clave of ['sanna', 'feseguros']) {
          await tx.aseguradora.updateMany({ where: { clave }, data: { clave: `otra-${clave}` } });
          await tx.aseguradora.update({ where: { id: salud.aseguradoraId }, data: { clave } });
          const c = await emitirCertificado(tx, matricula.id, { aprobado_en: new Date() });
          codigos.push(c?.codigo);
          await tx.certificado.deleteMany({ where: { matricula_id: matricula.id } });
        }
        throw new Deshacer();
      }),
    ).rejects.toBeInstanceOf(Deshacer);
    expect(codigos[0]).toMatch(/^SN-/);
    expect(codigos[1]).toMatch(/^FS-/);
  });

  it('RN-ORG-02: el administrador de la marca ve sus planes sin RUC y no las empresas de otra', async () => {
    const r = await como(adminSalud, 'get', '/empresas').expect(200);
    const texto = JSON.stringify(r.body);
    expect(texto).toContain(salud.planId);
    expect(texto).not.toContain(seguros.empresaId);
    await como(adminSalud, 'get', `/empresas/${salud.planId}`).expect(200);
    await como(adminSalud, 'get', `/empresas/${seguros.empresaId}`).expect(404);
  });

  it('RN-ACT-16: el kit, el reporte SST y las inclusiones del SCTR no se abren en un plan de salud', async () => {
    const negado = { error: { codigo: 'CONFLICTO', mensaje: MENSAJE_SOLO_SEGUROS } };
    for (const [u, metodo, ruta] of [
      [gestorPlan, 'get', '/activacion/kit'],
      [gestorPlan, 'get', '/activacion/kit?formato=qr'],
      [gestorPlan, 'get', '/reportes/cumplimiento-sunafil?formato=pdf'],
      [gestorPlan, 'get', '/reportes/cumplimiento-sunafil?formato=xlsx'],
      [adminSalud, 'post', `/aseguradora/empresas/${salud.planId}/kit`],
    ] as const) {
      const r = await como(u, metodo, ruta);
      expect(r.status, ruta).toBe(409);
      expect(r.body, ruta).toMatchObject(negado);
    }
    const r = await como(adminSalud, 'post', '/aseguradora/inclusiones/enviar-emifast')
      .send({ ids: [titular.id] })
      .expect(409);
    expect(r.body).toMatchObject(negado);
  });
});
