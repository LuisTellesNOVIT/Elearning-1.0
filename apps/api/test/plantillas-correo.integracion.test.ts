import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { asegurarAutomatizacionesBase, type PrismaClient } from '@novit/db';
import { fechaDeLima } from '@novit/reglas';
import { CATALOGO_CORREOS } from '@novit/reglas';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import { BaseDatos } from '../src/base-datos/base-datos.js';
import { CONFIGURACION, type Configuracion } from '../src/configuracion/configuracion.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { EjecucionAutomatizacionesService } from '../src/notificaciones/automatizaciones/ejecucion-automatizaciones.service.js';
import { Notificaciones } from '../src/notificaciones/notificaciones.service.js';
import {
  momentoDelCorreo,
  momentosDelCorreo,
} from '../src/notificaciones/plantillas/momento-correo.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { claveDeMarca, clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  correoLocalDe,
  tokenDesdeBase,
} from './utilidades.js';

// T-135 (#562): /plantillas-correo (07 §12; RN-NOT-08 a RN-NOT-10; CP-NOT-19 a CP-NOT-25) contra
// PostgreSQL real con la RLS y la API como novit_api. Toma el candado exclusivo de integraciones: el
// modo de pruebas y los ajustes de NOVIT son de toda la plataforma. Los deja como estaban.

type Servidor = Parameters<typeof request>[0];
interface Plantilla {
  clave: string;
  rol: string;
  asunto: string;
  mensaje: string;
  activa: boolean;
  fija: boolean;
  config: { tipo: string; valor?: number } | null;
  original: { asunto: string };
  puede: { editar_texto: boolean; activar: boolean; configurar: boolean };
}

const BUZON = 'pruebas@novit.test';
const DESAPROBADO = 'automatizacion_curso_desaprobado';
const POR_VENCER = 'automatizacion_curso_por_vencer';

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let e: Escenario;
let correo: CorreoLocal;
let config: Configuracion;
let categoria: string;
let previa: { id: string; config: unknown };
let soltar: () => Promise<void> = () => Promise.resolve();

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  previa = await bd.integracion.findFirstOrThrow({
    where: { tipo: 'correo', aseguradora_id: null },
    select: { id: true, config: true },
  });
  e = await crearEscenario(bd);
  categoria = await crearCategoria(bd, 'Plantillas');
  config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    WEB_ORIGEN: 'https://web.prueba.pe',
    CORREO_PRUEBAS: BUZON,
  });
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(config)],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  correo = correoLocalDe(app);
  config = app.get(CONFIGURACION);
}, 900_000);

const reponer = async (): Promise<void> => {
  await bd.integracion.update({
    where: { id: previa.id },
    data: { config: previa.config as never },
  });
  // Solo lo de este escenario y lo de NOVIT, que solo cambia este archivo.
  await bd.plantillaAjuste.deleteMany({
    where: {
      OR: [
        { empresa_id: null, aseguradora_id: null },
        { empresa_id: { in: [e.andina, e.arequipa] } },
        { aseguradora_id: { not: null } },
      ],
    },
  });
};

beforeEach(() => {
  correo.enviados.length = 0;
});
afterEach(reponer);
afterAll(async () => {
  await reponer();
  await app.close();
  await bd.$disconnect();
  await soltar();
});

const pedir = (
  quien: string,
  metodo: 'get' | 'post' | 'patch',
  ruta: string,
  cuerpo?: Record<string, unknown>,
) => {
  const r = request(servidor)
    [metodo](`/v1/plantillas-correo${ruta}`)
    .set(CABECERA_USUARIO_PRUEBA, quien);
  return cuerpo === undefined ? r : r.send(cuerpo);
};
const lista = async (quien: string): Promise<Plantilla[]> => {
  // Solo cuenta para el superadmin (T-173 #626).
  const r = await pedir(quien, 'get', '').set('X-Marca', await claveDeMarca(bd, e.feseguros));
  expect(r.status).toBe(200);
  return (r.body as { plantillas: Plantilla[] }).plantillas;
};
const una = async (quien: string, clave: string): Promise<Plantilla> => {
  const p = (await lista(quien)).find((x) => x.clave === clave);
  if (p === undefined) throw new Error(`Falta ${clave}`);
  return p;
};
const mensajeDe = (r: { body: unknown }): string => JSON.stringify(r.body);

let n = 0;
async function trabajador(empresa = e.andina): Promise<{ id: string; email: string }> {
  n += 1;
  const email = e.correo(`t135.${String(n)}`);
  const u = await bd.usuario.create({
    data: {
      empresa_id: empresa,
      sede_id: empresa === e.andina ? e.sedes.lima : e.sedes.cayma,
      tipo_documento: 'dni',
      nro_documento: String(randomInt(10_000_000, 99_999_999)),
      nombres: 'Juan',
      apellido_paterno: 'Quispe',
      email,
      estado: 'activo',
      origen: 'manual',
      debe_cambiar_password: false,
    },
  });
  const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
  await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
  return { id: u.id, email };
}

const recordar = (id: string) =>
  app.get(Notificaciones).enviar({
    plantilla: 'recordatorio_manual',
    usuario_id: id,
    empresa_id: e.andina,
    origen: 'aviso',
    variables: { nombre: 'Juan', empresa: 'Andina', enlace: 'https://web.prueba.pe/mis-cursos' },
    campana: { tipo: 'recordatorio', titulo: 'Tu empresa te recuerda', enlace: '/mis-cursos' },
  });

/** Espera a que la cola en memoria entregue. */
async function hasta(condicion: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !condicion(); i += 1) await new Promise((r) => setTimeout(r, 50));
}

describe('CP-NOT-19 · cada rol gestiona sus plantillas (RN-NOT-08, RN-SEG-08)', () => {
  it('cada uno ve las suyas; el supervisor y el trabajador, 403; sin sesión, 401', async () => {
    const roles = (ps: Plantilla[]) => [...new Set(ps.map((p) => p.rol))].sort();
    expect(await lista(e.usuarios.superadmin)).toHaveLength(60);
    expect(roles(await lista(e.usuarios.adminFeSeguros))).toEqual(['admin_aseguradora', 'todos']);
    expect(roles(await lista(e.usuarios.adminAndina))).toEqual([
      'admin_empresa',
      'supervisor',
      'todos',
      'trabajador',
    ]);
    for (const u of [e.usuarios.supervisorLima, e.usuarios.rosaLima]) {
      expect((await pedir(u, 'get', '')).status).toBe(403);
    }
    expect((await request(servidor).get('/v1/plantillas-correo')).status).toBe(401);
  });

  it('una fija responde 409; el texto, 403; una ajena, 404', async () => {
    const maria = e.usuarios.adminAndina;
    const fija = await pedir(e.usuarios.superadmin, 'patch', '/recuperacion_password', {
      activa: false,
    });
    expect(fija.status).toBe(409);
    expect(mensajeDe(fija)).toContain('no se puede desactivar');
    expect((await pedir(maria, 'patch', `/${DESAPROBADO}`, { asunto: 'Hola' })).status).toBe(403);
    expect((await pedir(maria, 'patch', '/cartera_resumen', { activa: false })).status).toBe(404);
    expect((await pedir(maria, 'patch', '/no_existe', { activa: false })).status).toBe(404);
    expect((await pedir(maria, 'patch', `/${DESAPROBADO}`, {})).status).toBe(422);
    for (const [m, r, c] of [
      ['post', `/${DESAPROBADO}/restablecer`, undefined],
      ['get', '/historial', undefined],
      ['patch', '/modo-pruebas', { activo: true }],
    ] as const) {
      expect((await pedir(maria, m, r, c)).status, r).toBe(403);
      expect((await pedir(e.usuarios.adminFeSeguros, m, r, c)).status, r).not.toBe(200);
    }
  });

  it('aislamiento: lo que decide Andina no cambia a Arequipa, ni una aseguradora a otra', async () => {
    const r = await pedir(e.usuarios.adminAndina, 'patch', '/curso_aprobado', { activa: false });
    expect(r.status).toBe(200);
    expect((r.body as Plantilla).activa).toBe(false);
    await pedir(e.usuarios.adminAndina, 'patch', `/${DESAPROBADO}`, { activa: false });
    for (const clave of ['curso_aprobado', DESAPROBADO]) {
      expect((await una(e.usuarios.adminAndina, clave)).activa).toBe(false);
      expect((await una(e.usuarios.adminArequipa, clave)).activa).toBe(true);
      expect((await una(e.usuarios.superadmin, clave)).activa).toBe(true);
    }
    await pedir(e.usuarios.adminFeSeguros, 'patch', '/cartera_resumen', { activa: false });
    expect((await una(e.usuarios.adminFeSeguros, 'cartera_resumen')).activa).toBe(false);
    expect((await una(e.usuarios.adminSur, 'cartera_resumen')).activa).toBe(true);
  });

  it('en bloque: apaga las del rol, salvo las fijas; otro rol, 403', async () => {
    const maria = e.usuarios.adminAndina;
    const r = await pedir(maria, 'patch', '', { rol: 'supervisor', activa: false });
    expect(r.status).toBe(200);
    const ps = (r.body as { plantillas: Plantilla[] }).plantillas;
    expect(ps.filter((p) => p.rol === 'supervisor').some((p) => p.activa)).toBe(false);
    expect(ps.filter((p) => p.fija).every((p) => p.activa)).toBe(true);
    expect((await pedir(maria, 'patch', '', { rol: 'superadmin', activa: false })).status).toBe(
      403,
    );
    expect((await pedir(maria, 'patch', '', { rol: 'todos', activa: false })).status).toBe(409);
    expect((await pedir(maria, 'patch', '', { rol: 'x', activa: false })).status).toBe(422);
  });

  it('NOVIT la apaga: la empresa no puede encenderla', async () => {
    await pedir(e.usuarios.superadmin, 'patch', '/curso_aprobado', { activa: false });
    const r = await pedir(e.usuarios.adminAndina, 'patch', '/curso_aprobado', { activa: true });
    expect(r.status).toBe(409);
    expect(mensajeDe(r)).toContain('NOVIT desactivó este correo');
    expect((await una(e.usuarios.adminArequipa, 'curso_aprobado')).activa).toBe(false);
  });
});

describe('CP-NOT-20 · desactivado: sin correo, con campana (RN-NOT-08)', () => {
  it.each(['superadmin', 'adminAndina'] as const)('la apaga %s', async (quien) => {
    await pedir(e.usuarios[quien], 'patch', '/recordatorio_manual', { activa: false });
    const juan = await trabajador();
    const r = await recordar(juan.id);
    expect(JSON.stringify(r)).toContain('plantilla_desactivada');
    expect(await bd.envioMensaje.count({ where: { usuario_id: juan.id } })).toBe(0);
    expect(await bd.notificacion.count({ where: { usuario_id: juan.id } })).toBe(1);
    expect(correo.enviados).toHaveLength(0);
  });

  it('una fija sale aunque quedara una fila apagada', async () => {
    const p = await bd.plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'recuperacion_password', canal: 'correo' } },
    });
    await bd.plantillaAjuste.create({
      data: { plantilla_id: p.id, activa: false, actualizado_por: e.usuarios.superadmin },
    });
    expect((await una(e.usuarios.superadmin, 'recuperacion_password')).activa).toBe(true);
  });
});

describe('CP-NOT-21 · NOVIT edita el texto (RN-NOT-08)', () => {
  it('valida, sale con el texto nuevo, se restablece y queda en el historial', async () => {
    const sa = e.usuarios.superadmin;
    const malo = await pedir(sa, 'patch', '/recordatorio_manual', {
      mensaje: 'Tu {{documento}}',
    });
    expect(malo.status).toBe(422);
    expect(mensajeDe(malo)).toContain('{{documento}} no existe en este correo.');
    const ok = await pedir(sa, 'patch', '/recordatorio_manual', { asunto: ' Retoma  tus cursos ' });
    expect(ok.status).toBe(200);
    expect((ok.body as Plantilla).asunto).toBe('Retoma tus cursos');

    const r = await pedir(sa, 'post', '/recordatorio_manual/restablecer');
    expect(r.status).toBe(200);
    const p = r.body as Plantilla;
    expect(p.asunto).toBe(p.original.asunto);
    const h = await pedir(sa, 'get', '/historial');
    const datos = (h.body as { datos: { accion: string; clave: string; usuario: string }[] }).datos;
    expect(datos.slice(0, 2).map((d) => [d.accion, d.clave])).toEqual([
      ['plantilla_correo.restablecer', 'recordatorio_manual'],
      ['plantilla_correo.editar', 'recordatorio_manual'],
    ]);
    expect(datos[0]?.usuario).toBeTruthy();
    expect(datos.length).toBeLessThanOrEqual(50);
  });
});

describe('CP-NOT-21 · el correo sale con el texto vigente (RN-NOT-08)', () => {
  it('asunto editado por NOVIT y botón a la página pedida', async () => {
    // Restablecer la contraseña no espera a las 07:00 (RN-NOT-02): la prueba vale a cualquier hora.
    await pedir(e.usuarios.superadmin, 'patch', '/recuperacion_password', {
      asunto: 'Crea tu contraseña nueva',
    });
    const juan = await trabajador();
    const enlace = 'https://web.prueba.pe/restablecer?token=abc';
    await app.get(Notificaciones).enviar({
      plantilla: 'recuperacion_password',
      usuario_id: juan.id,
      empresa_id: e.andina,
      origen: 'solicitud',
      variables: { enlace },
    });
    await hasta(() => correo.enviados.length > 0);
    expect(correo.enviados).toHaveLength(1);
    expect(correo.enviados[0]).toMatchObject({ para: [BUZON] });
    expect(correo.enviados[0]?.asunto).toBe('Crea tu contraseña nueva');
    expect(correo.enviados[0]?.texto).toContain(enlace);
    expect(correo.enviados[0]?.html).toContain(`href="${enlace}"`);
  });
});

describe('CP-NOT-22 · momento de envío (RN-NOT-09)', () => {
  it('valida; en una automatización se guarda en la de la empresa', async () => {
    const maria = e.usuarios.adminAndina;
    const poner = (clave: string, c: unknown) =>
      pedir(maria, 'patch', `/${clave}`, { config: c as Record<string, unknown> });
    const r91 = await poner(POR_VENCER, { valor: 91 });
    expect(r91.status).toBe(422);
    expect(mensajeDe(r91)).toContain('Los días van de 1 a 90.');
    const r5 = await poner(POR_VENCER, { valor: 5 });
    expect(r5.status).toBe(200);
    expect((r5.body as Plantilla).config).toMatchObject({ tipo: 'dias', valor: 5 });
    const a = await bd.automatizacion.findMany({
      where: { empresa_id: e.andina, evento: 'curso_por_vencer' },
    });
    expect(a.map((x) => x.dias)).toEqual([5]);
    const hora = await poner('empresa_resumen', { frecuencia: 'semanal', dia: 1, hora: '06:30' });
    expect(hora.status).toBe(422);
    expect(mensajeDe(hora)).toContain('La hora va de 07:00 a 20:00.');
    expect((await poner('recordatorio_manual', { valor: 5 })).status).toBe(422);
  });

  it('momentoDelCorreo y momentosDelCorreo: la empresa, NOVIT y el catálogo', async () => {
    const resumen = (hora: string) => ({ config: { frecuencia: 'semanal', dia: 2, hora } });
    await pedir(e.usuarios.superadmin, 'patch', '/empresa_resumen', resumen('09:00'));
    await pedir(e.usuarios.adminAndina, 'patch', '/empresa_resumen', {
      ...resumen('10:00'),
      activa: false,
    });
    await app.get(BaseDatos).conSistema(async (tx) => {
      const m = await momentosDelCorreo(tx, 'empresa_resumen', [e.andina, e.arequipa]);
      expect(m.get(e.andina)).toMatchObject({ activa: false, config: { hora: '10:00' } });
      expect(m.get(e.arequipa)).toMatchObject({ config: { hora: '09:00' } });
      expect(await momentoDelCorreo(tx, 'empresa_resumen')).toMatchObject({
        config: { hora: '09:00' },
      });
    });
  });
});

describe('CP-NOT-23 · automatizaciones de base sin avisos atrasados (RN-NOT-09)', () => {
  it('crea una por evento, una sola vez, y respeta la que ya había', async () => {
    const { arequipa } = await crearEscenario(bd);
    const plantilla = await bd.plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: DESAPROBADO, canal: 'correo' } },
    });
    await bd.automatizacion.deleteMany({ where: { empresa_id: arequipa } });
    await bd.automatizacion.create({
      data: {
        empresa_id: arequipa,
        nombre: 'La de la empresa',
        evento: 'curso_desaprobado',
        dias: 3,
        plantilla_id: plantilla.id,
        activa: false,
      },
    });
    const correr = () =>
      Promise.all(
        [1, 2].map(() =>
          bd.$transaction((tx) => asegurarAutomatizacionesBase(tx, new Date(), [arequipa])),
        ),
      );
    expect((await correr()).sort()).toEqual([0, 4]);
    const todas = await bd.automatizacion.findMany({ where: { empresa_id: arequipa } });
    expect(todas).toHaveLength(5);
    expect(new Set(todas.map((a) => a.evento)).size).toBe(5);
    expect(todas.find((a) => a.evento === 'curso_desaprobado')).toMatchObject({
      nombre: 'La de la empresa',
      dias: 3,
      activa: false,
    });
  });

  it('no escribe por matrículas de antes; sí por una nueva, una sola vez', async () => {
    const esc = await crearEscenario(bd);
    await bd.automatizacion.deleteMany({ where: { empresa_id: esc.andina } });
    const c = await crearCurso(bd, { categoria, titulo: `Altura ${esc.sufijo}`, modulos: [1] });
    const { rosaLima, elenaCallao } = esc.usuarios;
    const matricula = (usuario: string) =>
      crearMatricula(bd, { empresa: esc.andina, usuario, curso: c.id, estado: 'no_iniciado' });
    await matricula(rosaLima);
    await bd.matricula.updateMany({
      where: { usuario_id: rosaLima, curso_id: c.id },
      data: { creado_en: new Date(Date.now() - 30 * 86_400_000) },
    });
    const ejecucion = app.get(EjecucionAutomatizacionesService);
    const ahora = new Date();
    expect(await ejecucion.barrer(ahora, [esc.andina])).toMatchObject({ pedidos: 0, fallidos: 0 });
    expect(await bd.automatizacion.count({ where: { empresa_id: esc.andina } })).toBe(5);
    await matricula(elenaCallao);
    const manana = new Date(ahora.getTime() + 86_400_000);
    expect(await ejecucion.barrer(manana, [esc.andina])).toMatchObject({ pedidos: 1 });
    expect(await ejecucion.barrer(manana, [esc.andina])).toMatchObject({ pedidos: 0 });
    expect(await bd.notificacion.count({ where: { usuario_id: rosaLima } })).toBe(0);
    expect(await bd.notificacion.count({ where: { usuario_id: elenaCallao } })).toBe(1);
  });
});

describe('CP-NOT-33 · una automatización sin cambios sigue a NOVIT (RN-NOT-09)', () => {
  const CERTIFICADO = 'automatizacion_certificado_por_vencer';
  const deBase = async (empresa: string): Promise<void> => {
    await bd.automatizacion.deleteMany({ where: { empresa_id: empresa } });
    await bd.$transaction((tx) => asegurarAutomatizacionesBase(tx, new Date(), [empresa]));
  };
  const novit = async (clave: string, cuerpo: Record<string, unknown>) => {
    const r = await pedir(e.usuarios.superadmin, 'patch', `/${clave}`, cuerpo);
    expect(r.status, mensajeDe(r)).toBe(200);
  };
  const enLista = async (quien: string, evento: string) => {
    const r = await request(servidor)
      .get('/v1/automatizaciones')
      .set(CABECERA_USUARIO_PRUEBA, quien);
    expect(r.status).toBe(200);
    const datos = (
      r.body as { datos: { id: string; evento: string; dias: number; activa: boolean }[] }
    ).datos;
    const a = datos.find((x) => x.evento === evento);
    if (a === undefined) throw new Error(`Falta ${evento}`);
    return a;
  };

  it('muestra los días y el estado de NOVIT; al cambiarla, pasa a ser de la empresa', async () => {
    await deBase(e.andina);
    await deBase(e.arequipa);
    const { adminAndina, adminArequipa } = e.usuarios;
    await novit(POR_VENCER, { config: { valor: 9 } });
    await novit(CERTIFICADO, { activa: true });
    expect(await una(adminAndina, POR_VENCER)).toMatchObject({
      activa: true,
      config: { valor: 9 },
    });
    expect(await enLista(adminAndina, 'curso_por_vencer')).toMatchObject({ dias: 9, activa: true });
    expect((await una(adminAndina, CERTIFICADO)).activa).toBe(true);
    expect((await enLista(adminAndina, 'certificado_por_vencer')).activa).toBe(true);

    // Andina, en Plantillas; Arequipa, en Automatizaciones.
    await pedir(adminAndina, 'patch', `/${POR_VENCER}`, { config: { valor: 5 } });
    const { id } = await enLista(adminArequipa, 'curso_por_vencer');
    const cambiar = (cuerpo: Record<string, unknown>) =>
      request(servidor)
        .patch(`/v1/automatizaciones/${id}`)
        .set(CABECERA_USUARIO_PRUEBA, adminArequipa)
        .send(cuerpo);
    // Guardar lo mismo que ya rige no la hace suya.
    expect((await cambiar({ dias: 9, activa: true })).status).toBe(200);
    expect((await bd.automatizacion.findUniqueOrThrow({ where: { id } })).de_base).toBe(true);
    expect((await cambiar({ activa: false })).body).toMatchObject({ activa: false, dias: 9 });
    await novit(POR_VENCER, { config: { valor: 20 }, activa: true });
    expect(await una(adminAndina, POR_VENCER)).toMatchObject({
      activa: true,
      config: { valor: 5 },
    });
    expect(await una(adminArequipa, POR_VENCER)).toMatchObject({
      activa: false,
      config: { valor: 9 },
    });
    // Desactivar una que ya estaba apagada también es una decisión de la empresa.
    await novit(CERTIFICADO, { activa: false });
    await pedir(adminAndina, 'patch', `/${CERTIFICADO}`, { activa: false });
    await novit(CERTIFICADO, { activa: true });
    expect((await una(adminAndina, CERTIFICADO)).activa).toBe(false);
    expect((await una(adminArequipa, CERTIFICADO)).activa).toBe(true);
  });

  it('la evaluación usa los días de NOVIT; apagado por NOVIT, queda solo la campana', async () => {
    await deBase(e.andina);
    const c = await crearCurso(bd, { categoria, titulo: `Izaje ${e.sufijo}`, modulos: [1] });
    const ahora = new Date();
    const ejecucion = app.get(EjecucionAutomatizacionesService);
    const vence = async (dias: number): Promise<string> => {
      const { id } = await trabajador();
      const m = await crearMatricula(bd, {
        empresa: e.andina,
        usuario: id,
        curso: c.id,
        estado: 'en_curso',
        origen: 'ruta',
      });
      await bd.matricula.update({
        where: { id: m },
        data: { fecha_limite: new Date(fechaDeLima(ahora).getTime() + dias * 86_400_000) },
      });
      return id;
    };
    const juan = await vence(8);
    await ejecucion.barrer(ahora, [e.andina]);
    expect(await bd.envioMensaje.count({ where: { usuario_id: juan } })).toBe(0);
    await novit(POR_VENCER, { config: { valor: 9 } });
    await ejecucion.barrer(ahora, [e.andina]);
    await ejecucion.barrer(ahora, [e.andina]);
    expect(await bd.envioMensaje.count({ where: { usuario_id: juan } })).toBe(1);

    await novit(POR_VENCER, { activa: false });
    const rosa = await vence(8);
    await ejecucion.barrer(ahora, [e.andina]);
    expect(await bd.envioMensaje.count({ where: { usuario_id: rosa } })).toBe(0);
    expect(await bd.notificacion.count({ where: { usuario_id: rosa } })).toBe(1);
  });

  it('«Curso asignado» solo sale cuando lo matricula la empresa', async () => {
    await deBase(e.arequipa);
    const c = await crearCurso(bd, { categoria, titulo: `Grúas ${e.sufijo}`, modulos: [1] });
    const ejecucion = app.get(EjecucionAutomatizacionesService);
    for (const [origen, sale] of [
      ['admin', 1],
      ['emifast', 1],
      ['autoinscripcion', 0],
      ['recertificacion', 0],
    ] as const) {
      const { id } = await trabajador(e.arequipa);
      const m = await crearMatricula(bd, {
        empresa: e.arequipa,
        usuario: id,
        curso: c.id,
        estado: 'no_iniciado',
        origen,
      });
      await ejecucion.alEvento('matricula_creada', [m]);
      await ejecucion.barrer(new Date(), [e.arequipa]);
      expect(await bd.notificacion.count({ where: { usuario_id: id } }), origen).toBe(sale);
    }
  });
});

describe('CP-NOT-24 · modo de pruebas (RN-NOT-10)', () => {
  it('encendido: solo al buzón que guardó NOVIT; no se apaga sin el dominio verificado', async () => {
    const sa = e.usuarios.superadmin;
    const r = await pedir(sa, 'patch', '/modo-pruebas', {
      activo: true,
      correo: 'Otro@novit.test',
    });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ activo: true, correo: 'otro@novit.test', se_puede_apagar: false });
    const prueba = await pedir(sa, 'post', '/recordatorio_manual/prueba');
    expect(prueba.status).toBe(200);
    expect(prueba.body).toMatchObject({ destino: 'o***@novit.test' });
    expect(correo.enviados.map((m) => m.para)).toEqual([['otro@novit.test']]);
    expect(correo.enviados[0]?.asunto).not.toContain('PRUEBAS');
    expect(correo.enviados[0]?.html).toMatch(/En producción le llega a .\*\*\*@.+\.<\/p><\/body>/);

    const apagar = await pedir(sa, 'patch', '/modo-pruebas', { activo: false });
    expect(apagar.status).toBe(409);
    expect(mensajeDe(apagar)).toContain('el dominio de correo aún no está verificado');
    expect((await pedir(sa, 'patch', '/modo-pruebas', { activo: true, correo: 'x' })).status).toBe(
      422,
    );
    // Los demás ven el buzón enmascarado.
    const maria = await pedir(e.usuarios.adminAndina, 'get', '');
    expect((maria.body as { modo_pruebas: unknown }).modo_pruebas).toEqual({
      activo: true,
      correo: 'o***@novit.test',
      se_puede_apagar: false,
    });
  });

  it('un buzón que no serviría al enviar no se guarda', async () => {
    for (const buzon of ['ñandu@novit.test', 'no-es', `${'a'.repeat(120)}@novit.test`]) {
      const r = await pedir(e.usuarios.superadmin, 'patch', '/modo-pruebas', {
        activo: true,
        correo: buzon,
      });
      expect(r.status, buzon).toBe(422);
      expect(mensajeDe(r)).toContain('Escribe un correo válido.');
    }
  });

  it('con el dominio verificado se apaga y el correo llega a su destinatario', async () => {
    const sa = e.usuarios.superadmin;
    const editable = config as { CORREO_DOMINIO_VERIFICADO?: string };
    editable.CORREO_DOMINIO_VERIFICADO = '1';
    try {
      const r = await pedir(sa, 'patch', '/modo-pruebas', { activo: false });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ activo: false, se_puede_apagar: true });
      const { email } = await bd.usuario.findUniqueOrThrow({ where: { id: sa } });
      await pedir(sa, 'post', '/recordatorio_manual/prueba');
      expect(correo.enviados.map((m) => m.para)).toEqual([[email]]);
      expect(correo.enviados[0]?.html).not.toContain('Correo de prueba');
      const guardada = await bd.integracion.findUniqueOrThrow({ where: { id: previa.id } });
      // Lo demás de la integración sigue igual.
      expect(guardada.config).toMatchObject({
        ...(previa.config as Record<string, unknown>),
        modo_pruebas: false,
      });
    } finally {
      delete editable.CORREO_DOMINIO_VERIFICADO;
    }
    // Sin la variable vuelve a estar encendido, aunque la base diga que no.
    correo.enviados.length = 0;
    await pedir(sa, 'post', '/recordatorio_manual/prueba');
    expect(correo.enviados.map((m) => m.para)).toEqual([[BUZON]]);
  });
});

describe('CP-NOT-25 · «Enviarme una prueba» (RN-NOT-08)', () => {
  it('lleva a la página real sin inventar un curso; con enlace personal lo dice', async () => {
    const sa = e.usuarios.superadmin;
    await pedir(sa, 'post', `/${POR_VENCER}/prueba`);
    await pedir(sa, 'post', '/encuesta_satisfaccion/prueba');
    await hasta(() => correo.enviados.length === 2);
    const [curso, encuesta] = correo.enviados;
    expect(curso?.texto).toMatch(/https:\/\/web\.prueba\.pe\/mis-cursos\n/);
    expect(encuesta?.texto).toContain('Esta es una muestra');
    expect(encuesta?.texto).not.toContain('/e/');
  });

  it('las 57 se pueden probar', async () => {
    for (const p of CATALOGO_CORREOS) {
      const r = await pedir(e.usuarios.superadmin, 'post', `/${p.clave}/prueba`);
      expect(r.status, p.clave).toBe(200);
    }
    expect(correo.enviados).toHaveLength(60);
  });
});
