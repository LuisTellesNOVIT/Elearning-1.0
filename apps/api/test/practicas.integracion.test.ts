import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import {
  type ConfigPractica,
  fechaDeLima,
  isoDia,
  listaPractica,
  masDias,
  MENSAJES_PRACTICA,
} from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type {
  ConfigPracticaRespuesta,
  ListaPracticasRespuesta,
  MiPractica,
  PracticaParaRegistrar,
  PracticaRegistrada,
  ReportePracticasRespuesta,
} from '../src/practicas/practicas.dto.js';
import { crearMatricula, cursoLoto } from './cursos-apoyo.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// T-170 (#621): práctica en el puesto (RN-PRA-01 a RN-PRA-10) por HTTP contra PostgreSQL real, con la API
// como novit_api. Cada prueba usa su propio escenario; las fechas son relativas a hoy.

const HOY = fechaDeLima(new Date());
const enDias = (n: number): string => isoDia(masDias(HOY, n));

const INICIAL: ConfigPractica = {
  activa: true,
  cursos: ['LOTO'],
  plazo_dias: 30,
  quien_registra: 'supervisor_y_admin',
  repeticion_dias: 7,
  vigencia: 'certificado',
  avisar_correo: true,
};

let app: NestExpressApplication;
let bd: PrismaClient;
let loto: { id: string; leccion: string };
let e: Escenario;

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  bd = clienteDuenio();
  loto = await cursoLoto(bd);
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS }))],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS }));
  await app.init();
}, 180_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
});

beforeEach(async () => {
  e = await crearEscenario(bd);
});

// ── Ayudas ──────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- quien llama dice qué espera
async function pedir<T>(
  usuario: string,
  metodo: 'get' | 'post' | 'put' | 'delete',
  ruta: string,
  cuerpo?: object,
): Promise<{ status: number; body: T; mensaje: string }> {
  const r = await request(app.getHttpServer())
    [metodo](`/v1${ruta}`)
    .set(CABECERA_USUARIO_PRUEBA, usuario)
    .send(cuerpo);
  return { status: r.status, body: r.body as T, mensaje: JSON.stringify(r.body) };
}

/** Aprobó hace `hace` días; el certificado vence en `vence` días. */
async function aprobar(usuario: string, hace = 0, vence = 365 - hace, empresa = e.andina) {
  const matricula = await crearMatricula(bd, {
    empresa,
    usuario,
    curso: loto.id,
    estado: 'aprobado',
    avance: 100,
    nota_final: 17,
  });
  const codigo = `FS-PP-2032-${Array.from({ length: 8 }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.charAt(randomInt(32))).join('')}`;
  const c = await bd.certificado.create({
    data: {
      empresa_id: empresa,
      matricula_id: matricula,
      usuario_id: usuario,
      curso_id: loto.id,
      codigo,
      nota: 17,
      emitido_en: masDias(HOY, -hace),
      vence_en: masDias(HOY, vence),
      estado: 'vigente',
      pdf_key: `certificados/prueba-practicas/${codigo}.pdf`,
      hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
    },
  });
  return { matricula, certificado: c.id };
}

/** La práctica tiene un año activa para la aseguradora: el plazo cuenta desde el certificado. */
const activadaHaceUnAnio = () =>
  bd.practicaConfig.create({
    data: { ...INICIAL, aseguradora_id: e.feseguros, activaciones: { LOTO: enDias(-365) } },
  });

const cuerpo = (usuario: string, mal: string[] = [], extra: object = {}) => ({
  usuario_id: usuario,
  curso: 'LOTO',
  clave: randomUUID(),
  pasos: (listaPractica('LOTO')?.pasos ?? []).map((p) => ({ id: p.id, bien: !mal.includes(p.id) })),
  ...extra,
});
const registrar = (quien: string, c: object) =>
  pedir<PracticaRegistrada>(quien, 'post', '/practicas', c);
const lista = async (quien: string, q = '') =>
  (await pedir<ListaPracticasRespuesta>(quien, 'get', `/practicas${q}`)).body;
const mias = async (quien: string) =>
  (await pedir<{ datos: MiPractica[] }>(quien, 'get', '/me/practicas')).body.datos;
const reporte = async (quien: string) =>
  (await pedir<ReportePracticasRespuesta>(quien, 'get', '/practicas/reporte')).body;
const suyas = (usuario: string) => bd.practica.findMany({ where: { usuario_id: usuario } });

/** Un segundo registro directo en la base, con las fechas que pida la prueba. */
async function registroAntiguo(
  usuario: string,
  c: { matricula: string; certificado: string },
  d: { hace: number; vigente_hasta?: number; proxima_en?: number },
) {
  await bd.practica.create({
    data: {
      empresa_id: e.andina,
      usuario_id: usuario,
      curso_id: loto.id,
      matricula_id: c.matricula,
      certificado_id: c.certificado,
      registrado_por: e.usuarios.supervisorLima,
      clave: randomUUID(),
      resultado: d.proxima_en === undefined ? 'demostrada' : 'por_reforzar',
      pasos: (listaPractica('LOTO')?.pasos ?? []).map((p) => ({ ...p, bien: true })),
      vigente_hasta: d.vigente_hasta === undefined ? null : masDias(HOY, d.vigente_hasta),
      proxima_en: d.proxima_en === undefined ? null : masDias(HOY, d.proxima_en),
      creado_en: new Date(Date.now() - d.hace * 86_400_000),
    },
  });
}

// ── Pruebas ─────────────────────────────────────────────────────────────────

describe('RN-PRA-04 · quién la tiene pendiente y hasta cuándo', () => {
  it('CP-PRA-04: al aprobar queda pendiente 30 días y no bloquea nada', async () => {
    await activadaHaceUnAnio();
    await aprobar(e.usuarios.rosaLima, 5);
    expect(await mias(e.usuarios.rosaLima)).toMatchObject([
      {
        estado: 'pendiente',
        hasta: enDias(25),
        fuera_de_plazo: false,
        registra: 'supervisor',
        leccion_id: loto.leccion,
      },
    ]);
    const inicio = await pedir<{ practicas: MiPractica[] }>(
      e.usuarios.rosaLima,
      'get',
      '/me/inicio',
    );
    expect(inicio.body.practicas).toEqual(await mias(e.usuarios.rosaLima));
    expect((await lista(e.usuarios.supervisorLima)).datos).toMatchObject([
      { nombre: 'Rosa Quispe', puesto: 'Soldador', estado: 'pendiente', no_registra: null },
    ]);
  });

  it('CP-PRA-04: pasado el plazo sigue pendiente, «Fuera de plazo»; sin certificado vigente no está', async () => {
    await activadaHaceUnAnio();
    await aprobar(e.usuarios.rosaLima, 31);
    await aprobar(e.usuarios.elenaCallao, 400, -1);
    const l = await lista(e.usuarios.adminAndina);
    expect(l.datos).toMatchObject([
      { nombre: 'Rosa Quispe', estado: 'pendiente', hasta: enDias(-1), fuera_de_plazo: true },
    ]);
    expect(await mias(e.usuarios.elenaCallao)).toEqual([]);
  });

  it('CP-PRA-04: quien aprobó antes de activarla cuenta desde la activación', async () => {
    // Aseguradora sin fila: valores iniciales desde que se creó (hoy).
    await aprobar(e.usuarios.rosaLima, 200);
    expect(await mias(e.usuarios.rosaLima)).toMatchObject([
      { hasta: enDias(30), fuera_de_plazo: false },
    ]);
  });

  it('CP-PRA-05: al vencer la demostrada vuelve a pendiente; revocado el certificado, no cuenta', async () => {
    await activadaHaceUnAnio();
    const c = await aprobar(e.usuarios.rosaLima, 200);
    await registroAntiguo(e.usuarios.rosaLima, c, { hace: 190, vigente_hasta: 0 });
    expect(await mias(e.usuarios.rosaLima)).toMatchObject([
      { estado: 'demostrada', vigente_hasta: enDias(0) },
    ]);
    await bd.practica.deleteMany({ where: { usuario_id: e.usuarios.rosaLima } });
    await registroAntiguo(e.usuarios.rosaLima, c, { hace: 190, vigente_hasta: -1 });
    expect(await mias(e.usuarios.rosaLima)).toMatchObject([
      { estado: 'pendiente', hasta: enDias(29), registrado_en: null },
    ]);

    await bd.practica.deleteMany({ where: { usuario_id: e.usuarios.rosaLima } });
    await registroAntiguo(e.usuarios.rosaLima, c, { hace: 1, vigente_hasta: 100 });
    await bd.certificado.update({ where: { id: c.certificado }, data: { estado: 'revocado' } });
    expect(await mias(e.usuarios.rosaLima)).toEqual([]);
  });
});

describe('RN-PRA-06 a RN-PRA-08 y RN-PRA-10 · registrar', () => {
  it('CP-PRA-01: seis pasos bien es «Demostrada» y no toca nota, certificado, matrícula ni puntos', async () => {
    const c = await aprobar(e.usuarios.rosaLima);
    const foto = async () => ({
      matricula: await bd.matricula.findUniqueOrThrow({ where: { id: c.matricula } }),
      certificado: await bd.certificado.findUniqueOrThrow({ where: { id: c.certificado } }),
      puntos: await bd.registroPuntos.count({ where: { usuario_id: e.usuarios.rosaLima } }),
      intentos: await bd.intento.count({ where: { matricula_id: c.matricula } }),
    });
    const antes = await foto();
    const r = await registrar(e.usuarios.supervisorLima, cuerpo(e.usuarios.rosaLima));
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      nombre: 'Rosa Quispe',
      resultado: 'demostrada',
      pasos: 6,
      reforzar: [],
      vigente_hasta: enDias(365),
      proxima_en: null,
    });
    expect(await foto()).toEqual(antes);
    expect(await mias(e.usuarios.rosaLima)).toMatchObject([
      { estado: 'demostrada', registrado_por: 'Pedro Salazar', nota: null },
    ]);
    expect(
      await bd.registroAuditoria.count({
        where: { accion: 'practica.registrar', entidad_id: r.body.id },
      }),
    ).toBe(1);
  });

  it('CP-PRA-02: un paso «A reforzar» la deja por reforzar, con nota, a los 7 días', async () => {
    await aprobar(e.usuarios.rosaLima);
    const r = await registrar(
      e.usuarios.supervisorLima,
      cuerpo(e.usuarios.rosaLima, ['libera'], { nota: ' Descarga la presión. ' }),
    );
    expect(r.body).toMatchObject({
      resultado: 'por_reforzar',
      reforzar: ['Libera'],
      proxima_en: enDias(7),
      vigente_hasta: null,
    });
    const [m] = await mias(e.usuarios.rosaLima);
    expect(m).toMatchObject({
      estado: 'por_reforzar',
      hasta: enDias(7),
      nota: 'Descarga la presión.',
    });
    expect(m?.pasos.filter((p) => p.reforzar).map((p) => p.titulo)).toEqual(['Libera']);

    // Repetir o corregir es otro registro: el anterior queda.
    const otra = await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.rosaLima));
    expect(otra.body.resultado).toBe('demostrada');
    expect(await suyas(e.usuarios.rosaLima)).toHaveLength(2);
    const abierta = await pedir<PracticaParaRegistrar>(
      e.usuarios.supervisorLima,
      'get',
      `/practicas/${e.usuarios.rosaLima}/LOTO`,
    );
    expect(abierta.body).toMatchObject({
      estado: 'demostrada',
      ultima: { resultado: 'demostrada', registrado_por: 'María Fuentes' },
    });
    expect(abierta.body.pasos).toHaveLength(6);
  });

  it('CP-PRA-03: sin todos los pasos responde 422 y no guarda', async () => {
    await aprobar(e.usuarios.rosaLima);
    const c = cuerpo(e.usuarios.rosaLima);
    const r = await registrar(e.usuarios.supervisorLima, { ...c, pasos: c.pasos.slice(1) });
    expect(r.status).toBe(422);
    expect(r.mensaje).toContain(MENSAJES_PRACTICA.faltanPasos);
    const larga = await registrar(e.usuarios.supervisorLima, { ...c, nota: 'x'.repeat(201) });
    expect(larga.status).toBe(422);
    expect(larga.mensaje).toContain(MENSAJES_PRACTICA.nota);
    expect(await suyas(e.usuarios.rosaLima)).toHaveLength(0);
  });

  it('CP-PRA-03: doble clic o reintento guarda una sola; la misma clave con otros datos, 409', async () => {
    await aprobar(e.usuarios.rosaLima);
    const c = cuerpo(e.usuarios.rosaLima);
    const [a, b] = await Promise.all([
      registrar(e.usuarios.supervisorLima, c),
      registrar(e.usuarios.supervisorLima, c),
    ]);
    const tercera = await registrar(e.usuarios.supervisorLima, c);
    expect([a.status, b.status, tercera.status]).toEqual([201, 201, 201]);
    expect(new Set([a.body.id, b.body.id, tercera.body.id]).size).toBe(1);
    expect(await suyas(e.usuarios.rosaLima)).toHaveLength(1);
    const distinta = await registrar(e.usuarios.supervisorLima, {
      ...cuerpo(e.usuarios.rosaLima, ['aisla']),
      clave: c.clave,
    });
    expect(distinta.status).toBe(409);
    expect(distinta.mensaje).toContain(MENSAJES_PRACTICA.claveUsada);
  });

  it('sin certificado vigente responde 409', async () => {
    const r = await registrar(e.usuarios.supervisorLima, cuerpo(e.usuarios.rosaLima));
    expect(r.status).toBe(409);
    expect(r.mensaje).toContain(MENSAJES_PRACTICA.noDisponible);
  });
});

describe('RN-PRA-05 · quién registra', () => {
  it('CP-PRA-07: el supervisor solo ve y registra sus sedes; otra empresa no existe para él', async () => {
    await aprobar(e.usuarios.rosaLima);
    await aprobar(e.usuarios.elenaCallao);
    await aprobar(e.usuarios.joseArequipa, 0, 365, e.arequipa);
    expect((await lista(e.usuarios.supervisorLima)).datos.map((d) => d.nombre)).toEqual([
      'Rosa Quispe',
    ]);
    for (const [quien, a] of [
      [e.usuarios.supervisorLima, e.usuarios.elenaCallao],
      [e.usuarios.supervisorLima, e.usuarios.joseArequipa],
      [e.usuarios.adminAndina, e.usuarios.joseArequipa],
    ] as const) {
      expect((await registrar(quien, cuerpo(a))).status).toBe(404);
      expect((await pedir(quien, 'get', `/practicas/${a}/LOTO`)).status).toBe(404);
      expect(await suyas(a)).toHaveLength(0);
    }
    expect((await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.elenaCallao))).status).toBe(
      201,
    );
  });

  it('CP-PRA-06: nadie registra la suya; la de un supervisor, solo el admin de empresa', async () => {
    await aprobar(e.usuarios.supervisorLima);
    await aprobar(e.usuarios.adminAndina);
    for (const quien of [e.usuarios.supervisorLima, e.usuarios.adminAndina]) {
      const r = await registrar(quien, cuerpo(quien));
      expect(r.status).toBe(403);
      expect(r.mensaje).toContain(MENSAJES_PRACTICA.propia);
    }
    expect(await mias(e.usuarios.supervisorLima)).toMatchObject([{ registra: 'admin' }]);
    expect(
      (await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.supervisorLima))).status,
    ).toBe(201);

    // Otro supervisor de la misma sede tampoco.
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'supervisor' } });
    await bd.usuarioRol.create({
      data: { usuario_id: e.usuarios.elenaCallao, rol_id: rol.id, sede_id: e.sedes.lima },
    });
    const r = await registrar(e.usuarios.elenaCallao, cuerpo(e.usuarios.supervisorLima));
    expect(r.status).toBe(403);
    expect(r.mensaje).toContain(MENSAJES_PRACTICA.deSupervisor);
  });

  it('CP-PRA-07: el trabajador, la aseguradora y NOVIT no registran ni ven la lista', async () => {
    await aprobar(e.usuarios.rosaLima);
    for (const quien of [
      e.usuarios.elenaCallao,
      e.usuarios.adminFeSeguros,
      e.usuarios.superadmin,
    ]) {
      expect((await registrar(quien, cuerpo(e.usuarios.rosaLima))).status).toBe(403);
      expect((await pedir(quien, 'get', '/practicas')).status).toBe(403);
    }
    expect((await pedir(e.usuarios.rosaLima, 'get', '/practicas/reporte')).status).toBe(403);
    expect(await suyas(e.usuarios.rosaLima)).toHaveLength(0);
  });

  it('CP-PRA-09: con «Solo supervisor» el admin no registra, salvo la de los supervisores', async () => {
    await aprobar(e.usuarios.rosaLima);
    await aprobar(e.usuarios.supervisorLima);
    await pedir(e.usuarios.adminAndina, 'put', '/practicas/configuracion', {
      ...INICIAL,
      quien_registra: 'supervisor',
    });
    const r = await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.rosaLima));
    expect(r.status).toBe(403);
    expect(r.mensaje).toContain(MENSAJES_PRACTICA.soloSupervisor);
    expect(
      (await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.supervisorLima))).status,
    ).toBe(201);
    expect((await registrar(e.usuarios.supervisorLima, cuerpo(e.usuarios.rosaLima))).status).toBe(
      201,
    );
  });
});

describe('RN-PRA-01 y RN-PRA-02 · configuración', () => {
  const ruta = '/practicas/configuracion';

  it('CP-PRA-08: la general rige; la de la empresa la reemplaza hasta que vuelve a la general', async () => {
    await aprobar(e.usuarios.rosaLima);
    await aprobar(e.usuarios.joseArequipa, 0, 365, e.arequipa);
    const inicial = await pedir<ConfigPracticaRespuesta>(e.usuarios.adminAndina, 'get', ruta);
    expect(inicial.body).toMatchObject({ ...INICIAL, origen: 'inicial', general: false });
    expect(inicial.body.cursos_disponibles).toMatchObject([{ codigo: 'LOTO', pasos: 6 }]);

    const general = await pedir(e.usuarios.adminFeSeguros, 'put', ruta, {
      ...INICIAL,
      plazo_dias: 60,
    });
    expect(general.status).toBe(200);
    expect((await mias(e.usuarios.rosaLima))[0]?.hasta).toBe(enDias(60));

    await pedir(e.usuarios.adminAndina, 'put', ruta, { ...INICIAL, activa: false });
    expect(await mias(e.usuarios.rosaLima)).toEqual([]);
    expect(await lista(e.usuarios.supervisorLima)).toMatchObject({ activa: false, total: 0 });
    expect((await mias(e.usuarios.joseArequipa))[0]?.hasta).toBe(enDias(60));
    expect((await pedir(e.usuarios.adminFeSeguros, 'get', ruta)).body).toMatchObject({
      general: true,
      empresas_con_propia: 1,
    });

    const vuelta = await pedir(e.usuarios.adminAndina, 'delete', ruta);
    expect(vuelta.body).toMatchObject({ origen: 'aseguradora', plazo_dias: 60 });
    expect(await mias(e.usuarios.rosaLima)).toHaveLength(1);
    expect(
      await bd.registroAuditoria.count({
        where: { empresa_id: e.andina, accion: { startsWith: 'practica.' } },
      }),
    ).toBe(2);
  });

  it('CP-PRA-09: valores fuera de lista, 422; supervisor y trabajador, 403', async () => {
    const malo = await pedir(e.usuarios.adminAndina, 'put', ruta, { ...INICIAL, plazo_dias: 20 });
    expect(malo.status).toBe(422);
    expect(malo.mensaje).toContain(MENSAJES_PRACTICA.plazo);
    const curso = await pedir(e.usuarios.adminAndina, 'put', ruta, { ...INICIAL, cursos: ['SST'] });
    expect(curso.mensaje).toContain(MENSAJES_PRACTICA.cursoSinLista);
    for (const quien of [e.usuarios.supervisorLima, e.usuarios.rosaLima]) {
      expect((await pedir(quien, 'put', ruta, INICIAL)).status).toBe(403);
    }
    expect((await pedir(e.usuarios.adminFeSeguros, 'delete', ruta)).status).toBe(403);
  });

  it('CP-PRA-05: repetición y vigencia valen para los registros nuevos; los anteriores no cambian', async () => {
    await aprobar(e.usuarios.rosaLima);
    await aprobar(e.usuarios.elenaCallao);
    await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.rosaLima));
    await pedir(e.usuarios.adminAndina, 'put', ruta, {
      ...INICIAL,
      vigencia: 'seis_meses',
      repeticion_dias: 3,
    });
    expect((await mias(e.usuarios.rosaLima))[0]?.vigente_hasta).toBe(enDias(365));
    const r = await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.elenaCallao));
    const hasta = r.body.vigente_hasta ?? '';
    expect(hasta > enDias(175) && hasta < enDias(190)).toBe(true);
    const mal = await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.elenaCallao, ['apaga']));
    expect(mal.body.proxima_en).toBe(enDias(3));
  });
});

describe('RN-PRA-09 · reporte', () => {
  it('CP-PRA-10: por sede, con el paso que más se refuerza; el supervisor, solo las suyas', async () => {
    for (const u of [e.usuarios.rosaLima, e.usuarios.elenaCallao, e.usuarios.supervisorLima]) {
      await aprobar(u);
    }
    await aprobar(e.usuarios.joseArequipa, 0, 365, e.arequipa);
    await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.rosaLima));
    await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.elenaCallao, ['libera', 'apaga']));
    await registrar(e.usuarios.adminAndina, cuerpo(e.usuarios.elenaCallao, ['libera']));

    const [empresa] = (await reporte(e.usuarios.adminAndina)).cursos;
    expect(empresa).toMatchObject({
      total: 3,
      demostradas: 1,
      por_reforzar: 1,
      pendientes: 1,
      demostrada_pct: 33,
      mas_reforzado: { id: 'libera', veces: 2, de: 2 },
    });
    expect(empresa?.sedes.map((s) => [s.sede, s.total, s.demostradas])).toEqual([
      ['Planta Callao', 1, 0],
      ['Planta Lima', 2, 1],
    ]);

    const [sede] = (await reporte(e.usuarios.supervisorLima)).cursos;
    expect(sede?.sedes.map((s) => s.sede)).toEqual(['Planta Lima']);
    expect(sede?.mas_reforzado).toBeNull();

    const general = await reporte(e.usuarios.adminFeSeguros);
    expect(general.varias_empresas).toBe(true);
    expect(general.cursos[0]?.sedes.map((s) => s.sede)).toContain('Obra Cayma');
    expect(JSON.stringify(general)).not.toContain('Quispe');
    expect((await reporte(e.usuarios.adminSur)).cursos).toEqual([]);
  });
});
