import { createHash, randomBytes } from 'node:crypto';
import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { MENSAJES_PRIVACIDAD } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import {
  claveDeMarca,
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
  tokenDesdeBase,
} from './utilidades.js';

// T-172 (#625): RN-SEG-15 y RN-ORG-10 en cada salida de la API, contra PostgreSQL y como novit_api.
// CP-SEG-27 a CP-SEG-34.

type Servidor = Parameters<typeof request>[0];
type Grupo = {
  empresa: string;
  sede: string;
  admin: CuentaPrueba;
  supervisor: CuentaPrueba;
  gente: CuentaPrueba[];
  /** Depende de gente[0]. */
  familiar: CuentaPrueba;
  /** Certificados por curso, en el orden de la gente que aprobó. */
  certificados: Record<string, string[]>;
  matriculas: Record<string, string[]>;
  comunidad: string;
};

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let soltar: () => Promise<void> = () => Promise.resolve();
let sensible: CursoCreado;
let comun: CursoCreado;
let deSeguros: CursoCreado;
let administradora: CuentaPrueba;
let superadmin: CuentaPrueba;
let marcaSalud: string;
let plan: Grupo;
let cliente: Grupo;
let seguros: Grupo;
let segurosConFamilia: string;

const FAMILIAR = 'Xiomara';

async function grupo(empresa: string, cursos: CursoCreado[], iafas: boolean): Promise<Grupo> {
  const sede = (await bd.sede.create({ data: { empresa_id: empresa, nombre: 'Sede Lima' } })).id;
  const cuenta = (rol: 'trabajador' | 'supervisor' | 'admin_empresa', nombres = 'Persona') =>
    crearCuenta(bd, {
      empresaId: empresa,
      rol,
      nombres,
      ...(rol === 'admin_empresa' ? {} : { sedeId: sede }),
    });
  const gente: CuentaPrueba[] = [];
  for (let i = 0; i < 12; i += 1) gente.push(await cuenta('trabajador', `Afiliado${String(i)}`));
  const familiar = await cuenta('trabajador', FAMILIAR);
  await bd.usuario.updateMany({
    where: { id: { in: [...gente, familiar].map((u) => u.id) } },
    data: { sede_id: sede },
  });
  if (iafas) {
    await bd.usuario.update({
      where: { id: familiar.id },
      data: { titular_id: gente[0]?.id ?? '', parentesco: 'conyuge' },
    });
  }
  const g: Grupo = {
    empresa,
    sede,
    admin: await cuenta('admin_empresa'),
    supervisor: await cuenta('supervisor'),
    gente,
    familiar,
    certificados: {},
    matriculas: {},
    comunidad: '',
  };
  const encuesta = await bd.encuesta.create({
    data: {
      empresa_id: empresa,
      nombre: 'Encuesta',
      activa: false,
      canales: ['correo'],
      disparadores: ['al_aprobar_examen'],
    },
  });
  const categoria = await bd.categoriaEvaluacion.create({
    data: { empresa_id: empresa, nombre: 'Contenido', orden: 1 },
  });
  const pregunta = await bd.preguntaEncuesta.create({
    data: {
      encuesta_id: encuesta.id,
      categoria_id: categoria.id,
      texto: '¿Te sirvió?',
      tipo_respuesta: 'estrellas',
      orden: 1,
    },
  });
  for (const curso of cursos) {
    const certificados: string[] = [];
    const matriculas: string[] = [];
    for (const [i, u] of [...gente, familiar].entries()) {
      const aprobo = i < 6 || u === familiar;
      const m = await crearMatricula(bd, {
        empresa,
        usuario: u.id,
        curso: curso.id,
        estado: aprobo ? 'aprobado' : i === 7 ? 'desaprobado' : 'en_curso',
        avance: aprobo ? 100 : 40,
        nota_final: aprobo ? 17 : null,
      });
      matriculas.push(m);
      if (!aprobo) continue;
      const codigo = `FS-${curso.codigo}-2026-${randomBytes(4)
        .toString('hex')
        .toUpperCase()
        .replace(/[ILOU]/g, 'A')}`;
      const c = await bd.certificado.create({
        data: {
          empresa_id: empresa,
          matricula_id: m,
          usuario_id: u.id,
          curso_id: curso.id,
          codigo,
          nota: 17,
          emitido_en: new Date(Date.now() - 86_400_000),
          vence_en: new Date(Date.now() + 300 * 86_400_000),
          estado: 'vigente',
          pdf_key: `certificados/prueba/${codigo}.pdf`,
          hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
        },
      });
      certificados.push(c.id);
      const envio = await bd.envioEncuesta.create({
        data: {
          encuesta_id: encuesta.id,
          usuario_id: u.id,
          curso_id: curso.id,
          token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
          disparador: 'al_aprobar_examen',
          estado: 'respondido',
          enviado_en: new Date(),
          expira_en: new Date(Date.now() + 86_400_000),
        },
      });
      await bd.respuestaEncuesta.create({
        data: {
          envio_id: envio.id,
          comentario: `Comentario de ${curso.titulo}`,
          respondido_en: new Date(),
          canal_respuesta: 'enlace',
          items: { create: [{ pregunta_id: pregunta.id, valor: 5 }] },
        },
      });
      await bd.resenaCurso.create({
        data: { curso_id: curso.id, usuario_id: u.id, estrellas: 5, estado: 'publicada' },
      });
    }
    g.certificados[curso.id] = certificados;
    g.matriculas[curso.id] = matriculas;
  }
  const [primero] = cursos;
  const comunidad = await bd.comunidad.create({
    data: {
      empresa_id: empresa,
      nombre: 'Comunidad del curso',
      tipo: 'curso',
      abierta: false,
      curso_id: primero?.id ?? '',
    },
  });
  g.comunidad = comunidad.id;
  const tema = await bd.comunidad.create({
    data: { empresa_id: empresa, nombre: 'Tema', tipo: 'tema', abierta: true },
  });
  for (const c of [comunidad, tema]) {
    await bd.miembroComunidad.createMany({
      data: [...gente, familiar].map((u) => ({ comunidad_id: c.id, usuario_id: u.id })),
      skipDuplicates: true,
    });
    await bd.publicacion.create({
      data: {
        comunidad_id: c.id,
        autor_id: familiar.id,
        tipo: 'practica',
        texto: 'Hola a todos',
        curso_id: primero?.id ?? null,
      },
    });
  }
  return g;
}

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();
  const s = await crearEmpresa(bd);
  const c = await crearEmpresa(bd, 'Textiles del Sur S.A.C.');
  await bd.aseguradora.update({ where: { id: c.aseguradoraId }, data: { tipo: 'iafas' } });
  const p = await bd.empresa.create({
    data: {
      aseguradora_id: c.aseguradoraId,
      tipo: 'plan_salud',
      razon_social: 'Plan de prueba',
      origen: 'manual',
      estado: 'activa',
    },
  });
  await bd.empresa.update({ where: { id: c.empresaId }, data: { plan_id: p.id } });
  const categoria = await crearCategoria(bd, 'Privacidad');
  const sufijo = randomBytes(3).toString('hex');
  const curso = async (titulo: string, marca: string, conSensible: boolean) => {
    const k = await crearCurso(bd, {
      categoria,
      titulo: `${titulo} ${sufijo}`,
      modulos: [1],
      obligatorio: true,
    });
    await bd.curso.update({
      where: { id: k.id },
      data: { aseguradora_id: marca, sensible: conSensible },
    });
    return k;
  };
  sensible = await curso('Reservado', c.aseguradoraId, true);
  comun = await curso('Corriente', c.aseguradoraId, false);
  // Aunque alguien lo marque, en seguros la regla no aplica.
  deSeguros = await curso('Seguro', s.aseguradoraId, true);
  plan = await grupo(p.id, [sensible, comun], true);
  cliente = await grupo(c.empresaId, [sensible, comun], true);
  seguros = await grupo(s.empresaId, [deSeguros], false);
  segurosConFamilia = seguros.familiar.id;
  administradora = await crearCuenta(bd, {
    empresaId: null,
    aseguradoraId: c.aseguradoraId,
    rol: 'admin_aseguradora',
  });
  superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
  marcaSalud = await claveDeMarca(bd, c.aseguradoraId);

  const configuracion = configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS });
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(configuracion)],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, configuracionDePrueba());
  await app.init();
  servidor = app.getHttpServer();
}, 180_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

const como = (u: CuentaPrueba, metodo: 'get' | 'post' | 'patch', ruta: string) =>
  request(servidor)
    [metodo](`/v1${ruta}`)
    .set({
      [CABECERA_USUARIO_PRUEBA]: u.id,
      // El superadmin trabaja con una compañía a la vez (T-173 #626).
      ...(u === superadmin ? { 'X-Marca': marcaSalud } : {}),
    });

/** Todo lo que puede leer un gestor o un asesor y podría asociar una persona con un curso. */
const SALIDAS = (g: Grupo, u: CuentaPrueba, curso: string): string[] => [
  '/calificaciones',
  `/calificaciones?curso_id=${curso}`,
  '/calificaciones/resumen',
  '/tablero',
  '/reportes/avance',
  '/reportes/cursos',
  '/reportes/certificados',
  '/usuarios',
  `/usuarios/${g.gente[0]?.id ?? ''}`,
  '/certificados',
  `/cursos/${curso}/matriculas`,
  `/cursos/${curso}/resenas`,
  '/rutas',
  '/comunidades',
  '/comunidades/ranking',
  '/reportes-contenido',
  '/repasos/resultados',
  '/practicas',
  '/practicas/reporte',
  '/envios',
  ...(u === g.admin ? ['/encuestas/resultados', '/gestion/cursos'] : []),
];

/** Sin la sección con las cantidades por curso, que no tiene personas. */
const sinCifras = (cuerpo: unknown): string =>
  JSON.stringify(cuerpo, (clave, valor: unknown) => (clave === 'privacidad' ? undefined : valor));

/** Rutas que nombran el curso porque es del catálogo, no de una persona. */
const DEL_CATALOGO = /^\/(cursos\/[^/]+\/(matriculas|resenas)|gestion\/cursos)/;

describe('RN-SEG-15: gestor y asesor de un plan de salud', () => {
  it.each(['admin', 'supervisor'] as const)(
    'CP-SEG-27: %s no encuentra el curso sensible en ninguna salida y sí el corriente',
    async (rol) => {
      const u = plan[rol];
      for (const ruta of SALIDAS(plan, u, sensible.id)) {
        const r = await como(u, 'get', ruta);
        const cuerpo = sinCifras(r.body);
        if (r.status === 403 || r.status === 404) {
          expect(cuerpo, ruta).not.toContain(sensible.titulo);
          continue;
        }
        expect(r.status, `${ruta} ${cuerpo}`).toBe(200);
        if (!DEL_CATALOGO.test(ruta)) {
          expect(cuerpo, ruta).not.toContain(sensible.id);
          expect(cuerpo, ruta).not.toContain(sensible.titulo);
        }
      }
      const filas = await como(u, 'get', '/calificaciones').expect(200);
      expect(filas.body.total).toBe(13);
      expect(JSON.stringify(filas.body)).toContain(comun.titulo);
      const matriculados = await como(u, 'get', `/cursos/${sensible.id}/matriculas`);
      // El asesor no abre esta lista en ningún curso.
      expect(matriculados.status).toBe(rol === 'admin' ? 200 : 403);
      expect(JSON.stringify(matriculados.body)).not.toContain('Afiliado0');
      const resenas = await como(u, 'get', `/cursos/${sensible.id}/resenas`).expect(200);
      expect(JSON.stringify(resenas.body)).not.toContain('Afiliado0');
    },
  );

  it.each(['admin', 'supervisor'] as const)(
    'CP-SEG-28: %s ve las cantidades del curso sensible',
    async (rol) => {
      const r = await como(plan[rol], 'get', '/reportes/cursos-privados').expect(200);
      expect(r.body).toMatchObject({
        nivel: 'sensibles',
        mensaje: MENSAJES_PRIVACIDAD.curso,
        cursos: [
          {
            titulo: sensible.titulo,
            personas: { valor: null, texto: MENSAJES_PRIVACIDAD.reservado },
            terminaron: { valor: 7 },
          },
        ],
        familiares: null,
      });
      expect(r.body.cursos).toHaveLength(1);
    },
  );

  it('CP-SEG-29: el certificado, la matrícula y el intento extra de otra persona responden 404', async () => {
    const id = plan.certificados[sensible.id]?.[0] ?? '';
    await como(plan.admin, 'get', `/certificados/${id}/pdf`).expect(404);
    await como(plan.admin, 'post', `/certificados/${id}/reenviar`).send({}).expect(404);
    const m = plan.matriculas[sensible.id]?.[7] ?? '';
    await como(plan.admin, 'post', `/matriculas/${m}/intento-extra`)
      .send({ motivo: 'Tuvo un corte de luz' })
      .expect(404);
    await como(plan.admin, 'get', `/comunidades/${plan.comunidad}/miembros`).expect(404);
    await como(plan.admin, 'get', `/comunidades/${plan.comunidad}/publicaciones`).expect(404);
  });

  it('CP-SEG-30: el afiliado sigue viendo todo lo suyo', async () => {
    const yo = plan.gente[0] as CuentaPrueba;
    const mias = await como(yo, 'get', '/me/matriculas').expect(200);
    expect(JSON.stringify(mias.body)).toContain(sensible.titulo);
    const certs = await como(yo, 'get', '/me/certificados').expect(200);
    expect(JSON.stringify(certs.body)).toContain(sensible.titulo);
  });

  it('CP-SEG-31: la administradora de la marca y NOVIT siguen con el detalle', async () => {
    for (const u of [administradora, superadmin]) {
      const r = await como(u, 'get', `/calificaciones?curso_id=${sensible.id}`).expect(200);
      expect(r.body.total).toBe(26);
      const p = await como(u, 'get', '/reportes/cursos-privados').expect(200);
      expect(p.body).toMatchObject({ nivel: 'detalle', cursos: [] });
      const una = await como(u, 'get', `/reportes/avance?empresa_id=${plan.empresa}`).expect(200);
      expect(una.body).not.toHaveProperty('privacidad');
    }
  });
});

describe('RN-ORG-10: empresa cliente de una IAFAS', () => {
  it.each(['admin', 'supervisor'] as const)(
    'CP-SEG-32: %s no ve cursos, notas ni familiares en ninguna salida',
    async (rol) => {
      const u = cliente[rol];
      for (const ruta of [
        ...SALIDAS(cliente, u, sensible.id),
        ...SALIDAS(cliente, u, comun.id),
      ].filter((r) => r !== '/encuestas/resultados')) {
        const r = await como(u, 'get', ruta);
        const cuerpo = sinCifras(r.body);
        expect([200, 403, 404], `${ruta} ${cuerpo}`).toContain(r.status);
        expect(cuerpo, ruta).not.toContain(FAMILIAR);
        expect(cuerpo, ruta).not.toContain(cliente.familiar.dni);
        if (DEL_CATALOGO.test(ruta)) {
          expect(cuerpo, ruta).not.toContain('Afiliado');
          continue;
        }
        for (const c of [sensible, comun]) {
          expect(cuerpo, ruta).not.toContain(c.id);
          expect(cuerpo, ruta).not.toContain(c.titulo);
        }
      }
      await como(u, 'get', `/usuarios/${cliente.familiar.id}`).expect(404);
      const cert = cliente.certificados[comun.id]?.[0] ?? '';
      expect((await como(u, 'get', `/certificados/${cert}/pdf`)).status).toBeGreaterThan(402);
    },
  );

  it('CP-SEG-33: por persona ve asignados y terminados; por curso, cifras con mínimo de 5', async () => {
    // El curso sensible no entra ni en el total de la persona: no se deduce por resta.
    const perfil = await como(cliente.admin, 'get', `/usuarios/${cliente.gente[0]?.id ?? ''}`);
    expect(perfil.body).toMatchObject({
      matriculas: [],
      cursos_asignados: 1,
      cursos_terminados: 1,
    });
    const avance = await como(cliente.admin, 'get', '/reportes/avance').expect(200);
    expect(avance.body.cursos_criticos).toEqual([]);
    expect(avance.body.indicadores.nota_promedio).toBeNull();
    for (const t of avance.body.trabajadores) {
      expect(t).toMatchObject({ nota_promedio: null, por_vencer: null });
      expect(t.estado.codigo).toBe('sin_detalle');
    }
    const r = await como(cliente.admin, 'get', '/reportes/cursos-privados').expect(200);
    expect(r.body).toMatchObject({
      nivel: 'cantidades',
      mensaje: MENSAJES_PRIVACIDAD.todos,
      familiares: { valor: null, texto: MENSAJES_PRIVACIDAD.pocas },
    });
    // 12 titulares, 6 terminaron: el familiar no se cuenta con ellos.
    for (const c of r.body.cursos) {
      // Los 12 llevan el sensible: decirlo sería decir quiénes.
      const personas = c.curso_id === sensible.id ? null : 12;
      expect(c).toMatchObject({ personas: { valor: personas }, terminaron: { valor: 6 } });
    }
    expect(r.body.cursos).toHaveLength(2);
    await como(cliente.admin, 'post', '/matriculas')
      .send({ curso_id: comun.id, usuario_ids: [cliente.gente[0]?.id] })
      .expect(403);
    await como(cliente.admin, 'post', '/calificaciones/exportaciones')
      .send({ tipo: 'calificaciones_xlsx' })
      .expect(403);
  });

  it('CP-SEG-33: la encuesta da cifras del curso con 5 titulares o más, sin comentarios', async () => {
    const r = await como(cliente.admin, 'get', '/encuestas/resultados').expect(200);
    expect(r.body).toMatchObject({ envios: 6, respondidas: 6, comentarios: null });
    expect(r.body.cursos).toMatchObject([{ titulo: comun.titulo, respuestas: 6 }]);
  });

  it('RN-ORG-10: GET /me dice el tipo de empresa', async () => {
    const r = await como(cliente.admin, 'get', '/me').expect(200);
    expect(r.body.empresa.tipo).toBe('cliente');
  });
});

describe('FeSeguros no cambia', () => {
  it('CP-SEG-34: un gestor de seguros ve cada persona con su curso, su nota y su certificado', async () => {
    const u = seguros.admin;
    const r = await como(u, 'get', '/calificaciones').expect(200);
    expect(r.body.total).toBe(13);
    expect(JSON.stringify(r.body)).toContain(deSeguros.titulo);
    const perfil = await como(u, 'get', `/usuarios/${segurosConFamilia}`).expect(200);
    expect(perfil.body.matriculas).toHaveLength(1);
    expect(perfil.body).not.toHaveProperty('cursos_asignados');
    const avance = await como(u, 'get', '/reportes/avance').expect(200);
    expect(avance.body).not.toHaveProperty('privacidad');
    expect(avance.body.cursos_criticos).toHaveLength(1);
    const certs = await como(u, 'get', '/certificados').expect(200);
    expect(certs.body.total).toBe(7);
    const m = await como(u, 'get', `/cursos/${deSeguros.id}/matriculas`).expect(200);
    expect(JSON.stringify(m.body)).toContain('Afiliado0');
    const p = await como(u, 'get', '/reportes/cursos-privados').expect(200);
    expect(p.body).toMatchObject({ nivel: 'detalle', cursos: [] });
    await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
  });
});
