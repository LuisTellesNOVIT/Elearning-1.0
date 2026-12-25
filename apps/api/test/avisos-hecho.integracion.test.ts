import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { leerSorteo } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sha256, tokenAleatorio } from '../src/acceso/criptografia.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { VencimientosService } from '../src/certificacion/certificados/vencimientos.service.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { EjecucionAutomatizacionesService } from '../src/notificaciones/automatizaciones/ejecucion-automatizaciones.service.js';
import { AvisosHechoService } from '../src/notificaciones/avisos-hecho/avisos-hecho.service.js';
import {
  AvisosPorHecho,
  TEMA_AVISOS_HECHO,
} from '../src/notificaciones/avisos-hecho/avisos-hecho.tarea.js';
import {
  Notificaciones,
  RELOJ_NOTIFICACIONES,
} from '../src/notificaciones/notificaciones.service.js';
import { MatriculaRutasService } from '../src/rutas/matricula-rutas.service.js';
import { generarLibroUsuarios } from '../src/usuarios/plantilla-usuarios.js';
import { UsuariosService } from '../src/usuarios/usuarios.service.js';
import { crearPregunta, preguntasNumeradas } from './banco-datos.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  correoLocalDe,
  tokenDesdeBase,
} from './utilidades.js';

// T-135 (#562): los avisos por hecho (RN-NOT-08; CP-NOT-26 a CP-NOT-31) contra PostgreSQL real. Cada
// hecho ocurre por su camino real. Reloj a las 10:00 de Lima. Toma el candado exclusivo de
// integraciones porque apaga un flujo del correo de la plataforma, y lo deja como estaba.

type Servidor = Parameters<typeof request>[0];
const WEB = 'https://web.prueba.pe';
const BUZON = 'pruebas@novit.test';

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let e: Escenario;
let correo: CorreoLocal;
let colas: ColasMemoria;
let categoria: string;
let n = 0;
let soltar: () => Promise<void> = () => Promise.resolve();

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  e = await crearEscenario(bd);
  categoria = await crearCategoria(bd, 'Avisos');
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    WEB_ORIGEN: WEB,
    CORREO_PRUEBAS: BUZON,
  });
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue({ ahora: () => new Date('2026-12-28T15:00:00Z') })
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  correo = correoLocalDe(app);
  colas = app.get<ColasMemoria>(SERVICIO_COLAS);
}, 180_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(async () => {
  await colas.esperarVacia();
  correo.enviados.length = 0;
});

const como = (quien: string) => ({
  post: (ruta: string, cuerpo: object = {}) =>
    request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien).send(cuerpo),
  put: (ruta: string, cuerpo: object) =>
    request(servidor).put(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien).send(cuerpo),
  patch: (ruta: string, cuerpo: object) =>
    request(servidor).patch(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien).send(cuerpo),
});
const maria = () => como(e.usuarios.adminAndina);

async function persona(
  d: {
    estado?: 'activo' | 'invitado' | 'pre_matriculado';
    sede?: string;
    rol?: 'trabajador' | 'supervisor' | 'admin_empresa';
    puesto?: string;
    empresa?: string;
  } = {},
): Promise<string> {
  n += 1;
  const sede = d.sede ?? e.sedes.lima;
  const clave = d.rol ?? 'trabajador';
  const u = await bd.usuario.create({
    data: {
      empresa_id: d.empresa ?? e.andina,
      sede_id: sede,
      puesto_id: d.puesto ?? null,
      tipo_documento: 'dni',
      nro_documento: String(randomInt(10_000_000, 99_999_999)),
      nombres: 'Juan',
      apellido_paterno: 'Quispe',
      apellido_materno: 'Mamani',
      email: e.correo(`hecho.${String(n)}`),
      estado: d.estado ?? 'activo',
      origen: 'manual',
      debe_cambiar_password: false,
    },
  });
  const rol = await bd.rol.findUniqueOrThrow({ where: { clave } });
  await bd.usuarioRol.create({
    data: { usuario_id: u.id, rol_id: rol.id, sede_id: clave === 'supervisor' ? sede : null },
  });
  return u.id;
}

const curso = (empresa: string | null = null) => {
  n += 1;
  return crearCurso(bd, {
    categoria,
    titulo: `Curso ${String(n)} ${e.sufijo}`,
    empresa,
    modulos: [1],
  });
};

/** Curso de Andina con evaluación de 5 preguntas y la matrícula del trabajador lista para rendir. */
async function porRendir(usuario: string, cursoDado?: string) {
  const c = cursoDado === undefined ? await curso(e.andina) : { id: cursoDado };
  if ((await bd.evaluacion.count({ where: { curso_id: c.id } })) === 0) {
    const banco = await bd.bancoPreguntas.create({
      data: { empresa_id: e.andina, curso_id: c.id, nombre: 'Banco' },
    });
    for (const p of preguntasNumeradas(20)) await crearPregunta(bd, banco.id, p);
    await bd.evaluacion.create({
      data: {
        curso_id: c.id,
        banco_id: banco.id,
        cantidad_sorteo: 5,
        nota_minima: 14,
        mostrar_respuestas: true,
      },
    });
  }
  const m = await bd.matricula.upsert({
    where: {
      id:
        (await bd.matricula.findFirst({ where: { usuario_id: usuario, curso_id: c.id } }))?.id ??
        '00000000-0000-4000-8000-000000000000',
    },
    create: {
      empresa_id: e.andina,
      usuario_id: usuario,
      curso_id: c.id,
      origen: 'admin',
      estado: 'completado',
      avance_pct: 100,
      nota_minima: 14,
      version_curso: 1,
    },
    update: { estado: 'completado', avance_pct: 100 },
  });
  return { matricula: m.id, curso: c.id, usuario };
}

async function rendir(p: { matricula: string; usuario: string }, bien: boolean): Promise<void> {
  // Sin la espera de 24 horas (RN-EVA-05): los intentos anteriores quedan dos días atrás.
  const antes = new Date(Date.now() - 48 * 3_600_000);
  await bd.intento.updateMany({
    where: { matricula_id: p.matricula },
    data: { iniciado_en: antes, enviado_en: antes, creado_en: antes },
  });
  const r = await como(p.usuario).post(`/matriculas/${p.matricula}/intentos`);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const id = (r.body as { id: string }).id;
  const fila = await bd.intento.findUniqueOrThrow({ where: { id } });
  const respuestas = (leerSorteo(fila.preguntas_sorteadas) ?? []).map((q) => ({
    pregunta_id: q.pregunta_id,
    alternativas: q.alternativas
      .filter((a) => a.es_correcta === bien)
      .slice(0, 1)
      .map((a) => a.id),
  }));
  expect((await como(p.usuario).put(`/intentos/${id}/respuestas`, { respuestas })).status).toBe(
    200,
  );
  expect((await como(p.usuario).post(`/intentos/${id}/enviar`)).status).toBe(200);
  await colas.esperarVacia();
}

async function rutaCon(cursos: string[]): Promise<string> {
  const r = await maria().post('/rutas', {
    nombre: `Inducción ${String(++n)}`,
    cursos: cursos.map((curso_id) => ({ curso_id })),
  });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const id = (r.body as { id: string }).id;
  expect((await maria().patch(`/rutas/${id}`, { estado: 'activa' })).status).toBe(200);
  return id;
}
async function asignar(ruta: string, tipo: string, objetivo_id: string): Promise<string> {
  const r = await maria().post(`/rutas/${ruta}/asignaciones`, { tipo, objetivo_id });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  await colas.esperarVacia();
  return (r.body as { id: string }).id;
}
const puesto = async (): Promise<string> =>
  (
    await bd.puesto.create({
      data: {
        empresa_id: e.andina,
        nombre: `Operario ${String(++n)}`,
        nivel: 'operativo',
        alto_riesgo: false,
      },
    })
  ).id;

/** Claves de los correos pedidos para una persona, en orden. */
const enviosDe = async (usuario: string): Promise<string[]> =>
  (
    await bd.envioMensaje.findMany({
      where: { usuario_id: usuario },
      orderBy: { creado_en: 'asc' },
      select: { estado: true, plantilla: { select: { clave: true } } },
    })
  ).map((x) => {
    expect(x.estado).toBe('enviado');
    return x.plantilla.clave;
  });
const campanasDe = (usuario: string) =>
  bd.notificacion.findMany({
    where: { usuario_id: usuario },
    orderBy: { creado_en: 'asc' },
    select: { titulo: true, enlace: true },
  });
const correoCon = (asunto: string) => {
  const c = correo.enviados.filter((x) => x.asunto.includes(asunto));
  expect(c, correo.enviados.map((x) => x.asunto).join(' | ')).toHaveLength(1);
  expect(c[0]?.para).toEqual([BUZON]);
  // Variables completas: no queda ninguna sin reemplazar.
  expect(`${c[0]?.asunto ?? ''}${c[0]?.texto ?? ''}${c[0]?.html ?? ''}`).not.toMatch(
    /\{\{|undefined/,
  );
  return { texto: c[0]?.texto ?? '', html: c[0]?.html ?? '', de: c[0]?.de ?? '' };
};
const apagar = async (clave: string): Promise<void> => {
  const r = await maria().patch(`/plantillas-correo/${clave}`, { activa: false });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
};
const encender = async (clave: string): Promise<void> => {
  expect((await maria().patch(`/plantillas-correo/${clave}`, { activa: true })).status).toBe(200);
};

describe('CP-NOT-26 · bienvenida al activar la cuenta (RN-NOT-08, RN-ACT-06)', () => {
  async function invitado(): Promise<{ id: string; token: string }> {
    const id = await persona({ estado: 'invitado' });
    const token = tokenAleatorio();
    await bd.tokenAcceso.create({
      data: {
        usuario_id: id,
        empresa_id: e.andina,
        tipo: 'invitacion',
        token_hash: sha256(token),
        expira_en: new Date(Date.now() + 86_400_000),
      },
    });
    return { id, token };
  }
  const activar = async (token: string) => {
    const r = await request(servidor)
      .post('/v1/auth/activar')
      .send({ token, password: 'Segura2027x' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await colas.esperarVacia();
  };

  it('sale una vez, con los cursos que le esperan, y nunca por WhatsApp', async () => {
    const { id, token } = await invitado();
    await bd.usuario.update({
      where: { id },
      data: { acepta_whatsapp: true, celular: '+51987654321' },
    });
    for (const estado of ['no_iniciado', 'en_curso', 'aprobado'] as const) {
      await crearMatricula(bd, {
        empresa: e.andina,
        usuario: id,
        curso: (await curso()).id,
        estado,
      });
    }
    await activar(token);
    expect(await enviosDe(id)).toEqual(['bienvenida']);
    const c = correoCon('¡Bienvenido a la Escuela de Prevención, Juan!');
    expect(c.texto).toContain('Tienes 2 cursos');
    expect(c.texto).toContain(`${WEB}/mis-cursos`);
    expect(await campanasDe(id)).toEqual([
      { titulo: '¡Bienvenido a la Escuela de Prevención, Juan!', enlace: '/mis-cursos' },
    ]);
    await app.get(AvisosHechoService).procesar({ hecho: 'cuenta_activada', usuario_id: id });
    await colas.esperarVacia();
    expect(await enviosDe(id)).toEqual(['bienvenida']);
    expect(await campanasDe(id)).toHaveLength(1);
  });

  it('apagada por la empresa: queda la campana', async () => {
    await apagar('bienvenida');
    const { id, token } = await invitado();
    await activar(token);
    expect(await enviosDe(id)).toEqual([]);
    expect(await campanasDe(id)).toHaveLength(1);
    await encender('bienvenida');
  });

  it('un admin sin el rol trabajador no la recibe', async () => {
    const id = await persona({ rol: 'admin_empresa' });
    await app.get(AvisosPorHecho).cuentaActivada(id);
    await colas.esperarVacia();
    expect(await campanasDe(id)).toEqual([]);
  });
});

describe('CP-NOT-27 · una ruta, un solo correo (RN-RUT-02, RN-NOT-08)', () => {
  const barrer = async () => {
    await app.get(EjecucionAutomatizacionesService).barrer(new Date(), [e.andina]);
    await colas.esperarVacia();
  };

  it('ni en el momento ni en la evaluación de las 07:00 salen correos por curso', async () => {
    const p = await puesto();
    const juan = await persona({ puesto: p });
    const nuevo = await persona({ puesto: p, estado: 'pre_matriculado' });
    const [a, b] = [await curso(), await curso()];
    await barrer();
    const ruta = await rutaCon([a.id, b.id]);
    const asignacion = await asignar(ruta, 'puesto', p);
    expect(await bd.matricula.count({ where: { usuario_id: juan } })).toBe(2);
    expect(await enviosDe(juan)).toEqual(['ruta_asignada']);
    const c = correoCon('Tienes una ruta nueva');
    expect(c.texto).toContain('con 2 cursos en orden');
    expect(c.texto).toContain(`Empieza por ${a.titulo}`);
    expect(c.texto).toContain(`${WEB}/rutas#ruta-${ruta}`);
    expect(c.html).toContain(b.titulo);
    // A quien no activó su cuenta no se le escribe: lo recibirá la bienvenida.
    expect(await enviosDe(nuevo)).toEqual([]);

    await barrer();
    await app
      .get(MatriculaRutasService)
      .procesar({ tipo: 'asignacion', asignacion_id: asignacion });
    await colas.esperarVacia();
    expect(await enviosDe(juan)).toEqual(['ruta_asignada']);
    expect(await campanasDe(juan)).toHaveLength(1);

    // La misma ruta por otra vía no es una ruta nueva para él.
    await asignar(ruta, 'usuario', juan);
    expect(await enviosDe(juan)).toEqual(['ruta_asignada']);

    // Un curso agregado después sí se avisa como curso asignado.
    const c3 = await curso();
    const r = await maria().patch(`/rutas/${ruta}`, {
      cursos: [a.id, b.id, c3.id].map((curso_id) => ({ curso_id })),
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await colas.esperarVacia();
    expect(await enviosDe(juan)).toEqual(['ruta_asignada', 'automatizacion_matricula_creada']);
  });

  it('al cambiar de puesto recibe la ruta del puesto nuevo', async () => {
    const [antes, despues] = [await puesto(), await puesto()];
    const juan = await persona({ puesto: antes });
    await asignar(await rutaCon([(await curso()).id]), 'puesto', despues);
    expect(await enviosDe(juan)).toEqual([]);
    const r = await maria().patch(`/usuarios/${juan}`, { puesto_id: despues });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await colas.esperarVacia();
    expect(await enviosDe(juan)).toEqual(['ruta_asignada']);
  });

  it('apagada, queda la campana y tampoco salen los de cada curso', async () => {
    await apagar('ruta_asignada');
    const p = await puesto();
    const juan = await persona({ puesto: p });
    await asignar(await rutaCon([(await curso()).id]), 'puesto', p);
    await barrer();
    expect(await enviosDe(juan)).toEqual([]);
    expect(await campanasDe(juan)).toHaveLength(1);
    await encender('ruta_asignada');
  });

  it('empresa suspendida: ni correo ni campana (RN-ORG-03)', async () => {
    const juan = await persona();
    const ruta = await rutaCon([(await curso()).id]);
    const asignacion = (
      await bd.rutaAsignacion.create({
        data: { ruta_id: ruta, tipo: 'usuario', objetivo_id: juan },
      })
    ).id;
    await bd.empresa.update({ where: { id: e.andina }, data: { estado: 'suspendida' } });
    try {
      await app
        .get(AvisosHechoService)
        .procesar({ hecho: 'ruta_asignada', asignacion_id: asignacion, usuario_ids: [juan] });
    } finally {
      await bd.empresa.update({ where: { id: e.andina }, data: { estado: 'activa' } });
    }
    expect(await enviosDe(juan)).toEqual([]);
    expect(await campanasDe(juan)).toEqual([]);
  });
});

describe('CP-NOT-28 y CP-NOT-29 · curso aprobado y ruta completada (RN-CER-01)', () => {
  it('un correo por curso, con su certificado; el último completa la ruta', async () => {
    const juan = await persona();
    const [uno, dos] = [await curso(e.andina), await curso(e.andina)];
    const ruta = await rutaCon([uno.id, dos.id]);
    await asignar(ruta, 'usuario', juan);
    correo.enviados.length = 0;

    await rendir(await porRendir(juan, uno.id), true);
    expect(await enviosDe(juan)).toEqual(['ruta_asignada', 'curso_aprobado']);
    const c = correoCon('¡Aprobaste');
    const certificado = await bd.certificado.findFirstOrThrow({ where: { usuario_id: juan } });
    const [anio, mes, dia] = certificado.vence_en.toISOString().slice(0, 10).split('-');
    expect(c.texto).toContain('con nota 20');
    expect(c.texto).toContain(`vale hasta el ${dia ?? ''}/${mes ?? ''}/${anio ?? ''}`);
    expect(c.texto).toContain(`${WEB}/certificados`);
    expect(c.html).toContain('Juan Quispe Mamani');
    // Una sola campana por el hecho: la del certificado, que ya existía.
    expect(
      (await campanasDe(juan)).map((x) => x.titulo).filter((t) => t.includes(uno.titulo)),
    ).toEqual([`Ya tienes tu certificado de ${uno.titulo}`]);

    const ultimo = await porRendir(juan, dos.id);
    await rendir(ultimo, true);
    const esperado = ['ruta_asignada', 'curso_aprobado', 'curso_aprobado', 'ruta_completada'];
    expect((await enviosDe(juan)).sort()).toEqual([...esperado].sort());
    const r = correoCon('¡Completaste la ruta');
    expect(r.texto).toContain('Aprobaste los 2 cursos');
    expect(r.texto).toContain(`${WEB}/logros`);

    await app.get(AvisosPorHecho).cursosAprobados([ultimo.matricula]);
    await colas.esperarVacia();
    expect(await enviosDe(juan)).toHaveLength(4);

    // Recertificar un curso no completa la ruta otra vez, aunque se borre la marca de la primera.
    await bd.envioMensaje.deleteMany({
      where: { usuario_id: juan, plantilla: { clave: 'ruta_completada' } },
    });
    await bd.notificacion.deleteMany({ where: { usuario_id: juan } });
    await bd.matricula.update({ where: { id: ultimo.matricula }, data: { estado: 'vencido' } });
    const otra = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: dos.id,
      estado: 'completado',
      origen: 'recertificacion',
    });
    await bd.matricula.update({ where: { id: otra }, data: { avance_pct: 100 } });
    await rendir({ matricula: otra, usuario: juan }, true);
    expect(await enviosDe(juan)).not.toContain('ruta_completada');
  });

  it('apagados: ningún correo; la campana de la ruta queda', async () => {
    await apagar('curso_aprobado');
    await apagar('ruta_completada');
    const juan = await persona();
    const c = await curso(e.andina);
    const ruta = await rutaCon([c.id]);
    await asignar(ruta, 'usuario', juan);
    await rendir(await porRendir(juan, c.id), true);
    expect(await enviosDe(juan)).toEqual(['ruta_asignada']);
    expect((await campanasDe(juan)).map((x) => x.titulo)).toContainEqual(
      expect.stringContaining('¡Completaste la ruta'),
    );
    await encender('curso_aprobado');
    await encender('ruta_completada');
  });

  it('certificado emitido después: avisa lo aprobado desde que existe el correo, no lo antiguo', async () => {
    const plantilla = await bd.plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'curso_aprobado', canal: 'correo' } },
    });
    const aprobar = async (completado_en: Date) => {
      const juan = await persona({ sede: e.sedes.cayma, empresa: e.arequipa });
      const m = await crearMatricula(bd, {
        empresa: e.arequipa,
        usuario: juan,
        curso: (await curso()).id,
        estado: 'aprobado',
      });
      await bd.matricula.update({
        where: { id: m },
        data: { nota_final: 15.8, avance_pct: 100, completado_en },
      });
      return juan;
    };
    const antiguo = await aprobar(new Date(plantilla.creado_en.getTime() - 86_400_000));
    const reciente = await aprobar(new Date(plantilla.creado_en.getTime() + 1000));
    await app.get(VencimientosService).procesar(new Date(), { empresa_ids: [e.arequipa] });
    await colas.esperarVacia();
    expect(await bd.certificado.count({ where: { usuario_id: { in: [antiguo, reciente] } } })).toBe(
      2,
    );
    expect(await enviosDe(antiguo)).toEqual([]);
    expect(await enviosDe(reciente)).toEqual(['curso_aprobado']);
    expect(correoCon('¡Aprobaste').texto).toContain('con nota 15.8');
  });
});

describe('CP-NOT-30 · sin más intentos: su supervisor y sus admins (RN-EVA-05, RN-SEG-08)', () => {
  it('sale al agotarlos, solo a los suyos; el intento extra agotado es otro aviso', async () => {
    const callao = await persona({ rol: 'supervisor', sede: e.sedes.callao });
    const lima = await persona({ rol: 'supervisor' });
    const admin = await persona({ rol: 'admin_empresa' });
    const juan = await persona();
    const p = await porRendir(juan);
    await rendir(p, false);
    await rendir(p, false);
    expect(await enviosDe(admin)).toEqual([]);
    await rendir(p, false);

    expect(await enviosDe(lima)).toEqual(['supervisor_sin_intentos']);
    expect(await enviosDe(admin)).toEqual(['empresa_sin_intentos']);
    expect(await enviosDe(callao)).toEqual([]);
    expect(await enviosDe(e.usuarios.adminArequipa)).toEqual([]);
    // Al trabajador, el de siempre: su automatización de curso desaprobado.
    expect(await enviosDe(juan)).toEqual(['automatizacion_curso_desaprobado']);
    expect(await campanasDe(lima)).toMatchObject([{ enlace: `/admin/usuarios/${juan}` }]);
    expect(await campanasDe(admin)).toMatchObject([
      { enlace: `/admin/cursos/${p.curso}/matriculados` },
    ]);
    const c = correo.enviados.find((x) => x.texto?.includes(`/admin/usuarios/${juan}`));
    expect(c?.texto).toContain('Juan Quispe Mamani usó todos sus intentos');

    await app.get(AvisosPorHecho).sinIntentos([p.matricula]);
    await colas.esperarVacia();
    expect(await enviosDe(admin)).toHaveLength(1);

    const extra = await maria().post(`/matriculas/${p.matricula}/intento-extra`, {
      motivo: 'Reforzó el tema con su supervisor.',
    });
    expect(extra.status, JSON.stringify(extra.body)).toBeLessThan(300);
    // Con el intento extra ya habilitado, un mensaje atrasado no avisa.
    await app.get(AvisosPorHecho).sinIntentos([p.matricula]);
    await colas.esperarVacia();
    expect(await enviosDe(admin)).toHaveLength(1);
    await rendir(p, false);
    expect(await enviosDe(admin)).toEqual(['empresa_sin_intentos', 'empresa_sin_intentos']);
  }, 60_000);

  it('apagados: quedan las campanas', async () => {
    await apagar('supervisor_sin_intentos');
    await apagar('empresa_sin_intentos');
    const sede = (await bd.sede.create({ data: { empresa_id: e.andina, nombre: 'Planta Ica' } }))
      .id;
    const supervisor = await persona({ rol: 'supervisor', sede });
    const admin = await persona({ rol: 'admin_empresa' });
    const p = await porRendir(await persona({ sede }));
    await bd.matricula.update({ where: { id: p.matricula }, data: { estado: 'desaprobado' } });
    await app.get(AvisosPorHecho).sinIntentos([p.matricula]);
    await colas.esperarVacia();
    for (const id of [supervisor, admin]) {
      expect(await enviosDe(id)).toEqual([]);
      expect(await campanasDe(id)).toHaveLength(1);
    }
    await encender('supervisor_sin_intentos');
    await encender('empresa_sin_intentos');
  });
});

describe('CP-NOT-31 · importación terminada, a quien la subió (RN-USR-07)', () => {
  const importar = async (quien: string): Promise<string> => {
    const base = {
      tipo_documento: 'DNI',
      nombres: 'Rosa',
      apellido_paterno: 'Huamán',
      apellido_materno: 'Quispe',
      celular: '987654321',
      correo: '',
      sede: 'Planta Lima',
      area: '',
      acepta_whatsapp: 'No',
    };
    const nombrePuesto = 'Soldador';
    const fila = (sede: string) => [
      base.tipo_documento,
      String(randomInt(10_000_000, 99_999_999)),
      base.nombres,
      base.apellido_paterno,
      base.apellido_materno,
      base.celular,
      base.correo,
      sede,
      base.area,
      nombrePuesto,
      base.acepta_whatsapp,
    ];
    const r = await request(servidor)
      .post('/v1/usuarios/importaciones')
      .set(CABECERA_USUARIO_PRUEBA, quien)
      .attach(
        'archivo',
        await generarLibroUsuarios([
          fila('Planta Lima'),
          fila('Planta Lima'),
          fila('Planta Marte'),
        ]),
        'usuarios.xlsx',
      );
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    await colas.esperarVacia();
    return (r.body as { id: string }).id;
  };

  it('dice cuántos cargó y cuántos tienen errores; una sola vez y solo a esa persona', async () => {
    const [quien, otro] = [
      await persona({ rol: 'admin_empresa' }),
      await persona({ rol: 'admin_empresa' }),
    ];
    const id = await importar(quien);
    expect(await enviosDe(quien)).toEqual(['importacion_lista']);
    expect(await enviosDe(otro)).toEqual([]);
    const c = correoCon('Tu importación terminó: 2 trabajadores cargados');
    // T-144 (#576): una sola fila, en singular.
    expect(c.texto).toContain('1 fila tiene errores');
    expect(c.texto).toContain(`${WEB}/admin/usuarios`);
    expect(c.de).toContain('Escuela de Prevención <');
    await app.get(AvisosPorHecho).importacionTerminada({
      importacion_id: id,
      usuario_id: quien,
      correctos: 2,
      errores: 1,
    });
    await colas.esperarVacia();
    expect(await enviosDe(quien)).toHaveLength(1);
  });

  it('T-143 (#575): si la carga se detiene, avisa una sola vez a quien la subió', async () => {
    const quien = await persona({ rol: 'admin_empresa' });
    const espia = vi
      .spyOn(app.get(UsuariosService), 'insertarAlta')
      .mockRejectedValue(new Error('caída'));
    let id: string;
    try {
      id = await importar(quien);
    } finally {
      espia.mockRestore();
    }
    expect(await enviosDe(quien)).toEqual(['importacion_fallida']);
    const c = correoCon('No pudimos terminar tu importación de trabajadores');
    expect(c.texto).toContain('algunos trabajadores sí se hayan cargado');
    expect(c.texto).toContain(`${WEB}/admin/usuarios`);
    expect(c.html).toContain('usuarios.xlsx');
    await app.get(AvisosPorHecho).importacionFallida({
      importacion_id: id,
      usuario_id: quien,
      archivo: 'usuarios.xlsx',
    });
    await colas.esperarVacia();
    expect(await enviosDe(quien)).toHaveLength(1);
  });

  it('apagada: queda la campana', async () => {
    await apagar('importacion_lista');
    const quien = await persona({ rol: 'admin_empresa' });
    await importar(quien);
    expect(await enviosDe(quien)).toEqual([]);
    expect(await campanasDe(quien)).toEqual([
      {
        titulo: 'Tu importación terminó: 2 trabajadores cargados',
        enlace: '/admin/usuarios',
      },
    ]);
    await encender('importacion_lista');
  });
});

describe('T-135 · un aviso no hace fallar la acción de la persona', () => {
  it('con la cola caída, avisar no lanza', async () => {
    const original = colas.encolar.bind(colas);
    let pedidos = 0;
    colas.encolar = (tema: string, ...resto: [never, never]) => {
      if (tema !== TEMA_AVISOS_HECHO) return original(tema, ...resto);
      pedidos += 1;
      return Promise.reject(new Error('cola caída'));
    };
    try {
      const juan = await persona();
      await rendir(await porRendir(juan), true);
      expect(await bd.certificado.count({ where: { usuario_id: juan } })).toBe(1);
      expect(pedidos).toBe(1);
    } finally {
      colas.encolar = original;
    }
  });
});

describe('RN-NOT-08 · el interruptor por mensaje no detiene los correos fijos', () => {
  const FIJO = 'activacion_alerta_identidad';
  const COMUN = 'activacion_correo_limite';

  it('una fila apagada de Integraciones no detiene el fijo; sí el que no lo es', async () => {
    const integracion = await bd.integracion.findFirstOrThrow({
      where: { tipo: 'correo', aseguradora_id: null },
    });
    const claves = [FIJO, COMUN].map((c) => `correo.${c}`);
    const previos = await bd.integracionFlujo.findMany({
      where: { integracion_id: integracion.id, clave: { in: claves } },
    });
    const limpiar = () =>
      bd.integracionFlujo.deleteMany({
        where: { integracion_id: integracion.id, clave: { in: claves } },
      });
    await limpiar();
    await bd.integracionFlujo.createMany({
      data: claves.map((clave) => ({ integracion_id: integracion.id, clave, activo: false })),
    });
    const admin = await persona({ rol: 'admin_empresa' });
    try {
      const enviar = (plantilla: string, variables: Record<string, string>) =>
        app.get(Notificaciones).enviar({
          plantilla,
          usuario_id: admin,
          empresa_id: e.andina,
          origen: 'aviso',
          variables: { documento: 'DNI 45678912', enlace: `${WEB}/admin/activacion`, ...variables },
        });
      const fijo = await enviar(FIJO, { empresa: 'Andina', motivo: 'prueba', minutos: '15' });
      expect(fijo.motivo).toBeUndefined();
      expect((await enviar(COMUN, {})).motivo).toBe('correo_desactivado');
      await colas.esperarVacia();
      expect(await enviosDe(admin)).toEqual([FIJO]);

      const r = await request(servidor)
        .get('/v1/integraciones')
        .set(CABECERA_USUARIO_PRUEBA, e.usuarios.superadmin);
      type Fila = {
        tipo: string;
        flujos: { clave: string; activo: boolean; editable: boolean }[];
      };
      const filas = (
        Array.isArray(r.body) ? r.body : (r.body as { datos: Fila[] }).datos
      ) as Fila[];
      const flujos = filas.find((f) => f.tipo === 'correo')?.flujos ?? [];
      expect(flujos.find((f) => f.clave === claves[0])).toMatchObject({
        activo: true,
        editable: false,
      });
      expect(flujos.filter((f) => !f.editable).length).toBeGreaterThanOrEqual(12);
      const cambio = await como(e.usuarios.superadmin).patch('/integraciones/correo', {
        flujos: [{ clave: claves[0], activo: false }],
      });
      expect(cambio.status).toBe(422);
    } finally {
      await limpiar();
      await bd.integracionFlujo.createMany({ data: previos });
    }
  });
});
