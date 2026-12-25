import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { type ConfigRepaso, MENSAJES_REPASO } from '@novit/reglas';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { ErrorApi } from '../src/comun/error-api.js';
import {
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import {
  type MensajeCorreo,
  SERVICIO_CORREO,
} from '../src/infraestructura/correo/servicio-correo.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import { ConfiguracionRepasoService } from '../src/repasos/configuracion-repaso.service.js';
import { CreacionRepasosService } from '../src/repasos/creacion-repasos.service.js';
import { MisRepasosService } from '../src/repasos/mis-repasos.service.js';
import { ResultadosRepasoService } from '../src/repasos/resultados-repaso.service.js';
import type { AlcanceSolicitud } from '../src/seguridad/sesion.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { candadoIntegraciones, configuracionDePrueba, directorioTemporal } from './utilidades.js';

// T-160 (#601): repaso configurable (RN-RPS-01 a RN-RPS-07) contra PostgreSQL real, con la API como
// novit_api. Las corridas son en 2032 y solo de las empresas del escenario.

class ColaManual implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  private readonly procesadores = new Map<string, Procesador<unknown>>();
  private pendientes: { tema: string; carga: unknown }[] = [];

  encolar(tema: string, carga: unknown) {
    this.pendientes.push({ tema, carga: structuredClone(carga) });
    return Promise.resolve({ id: randomUUID() });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  async entregar(): Promise<void> {
    for (let t = this.pendientes.shift(); t !== undefined; t = this.pendientes.shift()) {
      await this.procesadores.get(t.tema)?.(t.carga, { id: 'manual', tema: t.tema, intento: 1 });
    }
  }
}

const lima = (texto: string): Date => new Date(`${texto.replace(' ', 'T')}:00-05:00`);
const dia = (texto: string): Date => new Date(`${texto}T00:00:00Z`);

const GENERAL: ConfigRepaso = {
  activo: true,
  dias: [7, 30, 90],
  preguntas: 3,
  alcance: 'todos',
  curso_ids: [],
  plazo_dias: 7,
  avisar_correo: true,
};

let app: NestExpressApplication;
let bd: PrismaClient;
let cola: ColaManual;
let creacion: CreacionRepasosService;
let mios: MisRepasosService;
let configuracion: ConfiguracionRepasoService;
let resultados: ResultadosRepasoService;
let categoria: string;
let e: Escenario;
let soltar: () => Promise<void> = () => Promise.resolve();
const enviados: MensajeCorreo[] = [];
const reloj = { ahora: () => new Date() };

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  cola = new ColaManual();
  const correo = new CorreoLocal(join(directorioTemporal('repasos'), 'correos'));
  const enviar = correo.enviar.bind(correo);
  correo.enviar = (m) => {
    enviados.push(m);
    return enviar(m);
  };
  const modulo = await Test.createTestingModule({
    imports: [
      AppModule.registrar(
        configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS, WEB_ORIGEN: 'https://web.prueba.pe' }),
      ),
    ],
  })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(correo)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue(reloj)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  await app.init();
  creacion = app.get(CreacionRepasosService);
  mios = app.get(MisRepasosService);
  configuracion = app.get(ConfiguracionRepasoService);
  resultados = app.get(ResultadosRepasoService);
  categoria = await crearCategoria(bd, 'Repasos');
}, 180_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(async () => {
  e = await crearEscenario(bd);
  enviados.length = 0;
});

// ── Ayudas ──────────────────────────────────────────────────────────────────

/** Curso publicado con `cantidad` preguntas de tres alternativas; la A es la correcta. */
async function curso(nombre: string, cantidad = 6, altoRiesgo = false): Promise<string> {
  const titulo = `${nombre} ${e.sufijo}`;
  const c = await crearCurso(bd, { categoria, titulo, evaluacion: {}, modulos: [2] });
  await bd.curso.update({ where: { id: c.id }, data: { alto_riesgo: altoRiesgo } });
  const banco = await bd.bancoPreguntas.findFirstOrThrow({ where: { curso_id: c.id } });
  for (let i = 0; i < cantidad; i += 1) {
    await bd.pregunta.create({
      data: {
        banco_id: banco.id,
        tipo: 'unica',
        dificultad: 'media',
        enunciado: `¿Pregunta ${String(i)} de ${titulo}?`,
        retroalimentacion: `Explicación ${String(i)}.`,
        origen: 'manual',
        alternativas: {
          create: (['A', 'B', 'C'] as const).map((letra) => ({
            letra,
            texto: `Alternativa ${letra}`,
            es_correcta: letra === 'A',
          })),
        },
      },
    });
  }
  return c.id;
}

async function aprobar(
  usuario: string,
  cursoId: string,
  emitido: string,
  estado: 'vigente' | 'revocado' = 'vigente',
  empresa = e.andina,
): Promise<string> {
  const matricula = await crearMatricula(bd, {
    empresa,
    usuario,
    curso: cursoId,
    estado: 'aprobado',
  });
  const codigo = `FS-RP-2032-${Array.from({ length: 8 }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.charAt(randomInt(32))).join('')}`;
  await bd.certificado.create({
    data: {
      empresa_id: empresa,
      matricula_id: matricula,
      usuario_id: usuario,
      curso_id: cursoId,
      codigo,
      nota: 17,
      emitido_en: dia(emitido),
      vence_en: dia(`2033${emitido.slice(4)}`),
      estado,
      pdf_key: `certificados/prueba-repasos/${codigo}.pdf`,
      hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
    },
  });
  return matricula;
}

async function correr(cuando: string) {
  const ahora = lima(cuando);
  reloj.ahora = () => ahora;
  const r = await creacion.correr(ahora, [e.andina, e.arequipa]);
  await cola.entregar();
  return r;
}

const alcance = (d: Partial<AlcanceSolicitud>): AlcanceSolicitud => ({
  alcance: 'empresa',
  usuario_id: e.usuarios.adminAndina,
  empresa_id: e.andina,
  aseguradora_id: null,
  sedes: [],
  ...d,
});
const como = (usuario: string) => alcance({ alcance: 'propio', usuario_id: usuario });
const aseguradora = () =>
  alcance({
    alcance: 'aseguradora',
    usuario_id: e.usuarios.adminFeSeguros,
    empresa_id: null,
    aseguradora_id: e.feseguros,
  });

const repasosDe = (usuario: string) =>
  bd.repaso.findMany({ where: { usuario_id: usuario }, orderBy: { creado_en: 'asc' } });

async function error(p: Promise<unknown>): Promise<ErrorApi> {
  try {
    await p;
  } catch (x) {
    if (x instanceof ErrorApi) return x;
    throw x;
  }
  throw new Error('Se esperaba un error de la API.');
}

// ── Pruebas ─────────────────────────────────────────────────────────────────

describe('RN-RPS-03 y RN-RPS-04 · crear, avisar y cerrar', () => {
  it('a los 7 días crea uno, avisa por correo y campana, y no lo repite', async () => {
    const id = await curso('Trabajos en caliente');
    await aprobar(e.usuarios.rosaLima, id, '2032-03-01');
    expect((await correr('2032-03-07 10:00')).creados).toBe(0);
    expect(await correr('2032-03-08 10:00')).toEqual({
      creados: 1,
      avisados: 1,
      cerrados: 0,
      fallidos: 0,
    });
    expect((await correr('2032-03-08 11:00')).creados).toBe(0);
    expect((await correr('2032-03-09 10:00')).creados).toBe(0);

    const [r] = await repasosDe(e.usuarios.rosaLima);
    expect(r).toMatchObject({ dia: 7, estado: 'pendiente', curso_id: id });
    expect(r?.preguntas).toHaveLength(3);
    expect(r?.vence_en.toISOString()).toBe('2032-03-16T04:59:59.000Z');
    const avisos = await bd.notificacion.findMany({
      where: { usuario_id: e.usuarios.rosaLima, tipo: 'repaso' },
    });
    expect(avisos.map((a) => a.enlace)).toEqual([`/repasos/${r?.id ?? ''}`]);
  });

  it('el correo lleva los datos del repaso; sin correo configurado queda solo la campana', async () => {
    const correo = e.correo('repaso');
    await bd.usuario.update({
      where: { id: e.usuarios.rosaLima },
      data: { email: correo, correo_verificado_en: new Date() },
    });
    const id = await curso('Trabajos en caliente');
    await aprobar(e.usuarios.rosaLima, id, '2032-03-01');
    await correr('2032-03-08 10:00');
    const suyos = enviados.filter((m) => m.para.includes(correo));
    expect(suyos).toHaveLength(1);
    expect(suyos[0]?.asunto).toContain(`Un repaso corto de Trabajos en caliente ${e.sufijo}`);
    expect(suyos[0]?.texto).toContain('Ya pasaron 7 días');
    expect(suyos[0]?.texto).toContain('15/03/2032');

    await configuracion.guardar(alcance({}), { ...GENERAL, avisar_correo: false }, null);
    await correr('2032-03-31 10:00');
    expect(enviados.filter((m) => m.para.includes(correo))).toHaveLength(1);
    expect(
      await bd.notificacion.count({ where: { usuario_id: e.usuarios.rosaLima, tipo: 'repaso' } }),
    ).toBe(2);
  });

  it('de noche no crea; al cumplirse el plazo cierra como no respondido', async () => {
    const id = await curso('Orden y limpieza');
    await aprobar(e.usuarios.rosaLima, id, '2032-03-01');
    expect((await correr('2032-03-08 22:00')).creados).toBe(0);
    expect((await correr('2032-03-09 07:00')).creados).toBe(1);
    // Vence contando desde el día en que se creó.
    expect((await correr('2032-03-16 23:00')).cerrados).toBe(0);
    expect((await correr('2032-03-17 00:15')).cerrados).toBe(1);
    expect((await repasosDe(e.usuarios.rosaLima))[0]?.estado).toBe('no_respondido');
  });

  it('las preguntas no se repiten entre repasos mientras el banco alcance', async () => {
    const id = await curso('Uso de EPP', 6);
    await aprobar(e.usuarios.rosaLima, id, '2032-03-01');
    await correr('2032-03-08 10:00');
    await correr('2032-03-31 10:00');
    const filas = await repasosDe(e.usuarios.rosaLima);
    const ids = filas.flatMap((f) =>
      (f.preguntas as { pregunta_id: string }[]).map((p) => p.pregunta_id),
    );
    expect(filas).toHaveLength(2);
    expect(new Set(ids).size).toBe(6);
  });

  it('no crea si aprobó hace tiempo, si se revocó, sin banco o si volvió a aprobar', async () => {
    const id = await curso('Ergonomía');
    const sinBanco = await curso('Sin preguntas', 0);
    await aprobar(e.usuarios.rosaLima, id, '2032-01-10');
    await aprobar(e.usuarios.elenaCallao, id, '2032-03-01', 'revocado');
    await aprobar(e.usuarios.elenaCallao, sinBanco, '2032-03-01');
    expect((await correr('2032-03-08 10:00')).creados).toBe(0);

    // Vuelve a aprobar: el calendario corre desde la fecha más reciente.
    await bd.matricula.updateMany({
      where: { usuario_id: e.usuarios.rosaLima, curso_id: id },
      data: { estado: 'vencido' },
    });
    await bd.certificado.updateMany({
      where: { usuario_id: e.usuarios.rosaLima, curso_id: id },
      data: { emitido_en: dia('2032-02-10') },
    });
    const nueva = await aprobar(e.usuarios.rosaLima, id, '2032-03-04');
    expect((await correr('2032-03-11 10:00')).creados).toBe(1);
    const filas = await repasosDe(e.usuarios.rosaLima);
    expect(filas.map((f) => [f.matricula_id, f.dia])).toEqual([[nueva, 7]]);
  });
});

describe('RN-RPS-01 y RN-RPS-02 · configuración', () => {
  it('empieza con los valores iniciales; la general la ve la empresa y la suya la reemplaza', async () => {
    const inicial = await configuracion.obtener(alcance({}));
    expect(inicial).toMatchObject({ ...GENERAL, origen: 'inicial', general: false });

    await configuracion.guardar(aseguradora(), { ...GENERAL, dias: [15, 5], preguntas: 1 }, null);
    expect(await configuracion.obtener(alcance({}))).toMatchObject({
      dias: [5, 15],
      preguntas: 1,
      origen: 'aseguradora',
    });

    await configuracion.guardar(alcance({}), { ...GENERAL, preguntas: 5 }, null);
    expect(await configuracion.obtener(alcance({}))).toMatchObject({
      preguntas: 5,
      origen: 'empresa',
    });
    expect(await configuracion.obtener(aseguradora())).toMatchObject({
      preguntas: 1,
      general: true,
      empresas_con_propia: 1,
    });

    expect(await configuracion.usarGeneral(alcance({}), null)).toMatchObject({
      preguntas: 1,
      origen: 'aseguradora',
    });
    const acciones = await bd.registroAuditoria.findMany({
      where: { empresa_id: e.andina, entidad: 'repaso_config' },
      orderBy: { creado_en: 'asc' },
      select: { accion: true },
    });
    expect(acciones.map((a) => a.accion)).toEqual(['repaso.configurar', 'repaso.usar_general']);
  });

  it('rechaza valores fuera de rango y cursos que no son suyos', async () => {
    const e1 = await error(
      configuracion.guardar(alcance({}), { ...GENERAL, dias: [], preguntas: 4 }, null),
    );
    expect(e1.getStatus()).toBe(422);
    expect(e1.campos?.map((f) => f.campo)).toEqual(['dias', 'preguntas']);
    const e2 = await error(
      configuracion.guardar(
        alcance({}),
        { ...GENERAL, alcance: 'elegidos', curso_ids: [randomUUID()] },
        null,
      ),
    );
    expect(e2.campos?.[0]?.mensaje).toBe(MENSAJES_REPASO.cursoAjeno);
  });

  it('el alcance decide qué cursos tienen repaso; desactivado, ninguno', async () => {
    const riesgo = await curso('Trabajos en altura', 6, true);
    const comun = await curso('Ergonomía');
    await aprobar(e.usuarios.rosaLima, riesgo, '2032-03-01');
    await aprobar(e.usuarios.rosaLima, comun, '2032-03-01');
    await configuracion.guardar(alcance({}), { ...GENERAL, activo: false }, null);
    expect((await correr('2032-03-08 10:00')).creados).toBe(0);
    await configuracion.guardar(alcance({}), { ...GENERAL, alcance: 'alto_riesgo' }, null);
    expect((await correr('2032-03-08 11:00')).creados).toBe(1);
    expect((await repasosDe(e.usuarios.rosaLima)).map((r) => r.curso_id)).toEqual([riesgo]);
    await configuracion.guardar(
      alcance({}),
      { ...GENERAL, alcance: 'elegidos', curso_ids: [comun] },
      null,
    );
    expect((await correr('2032-03-08 12:00')).creados).toBe(1);
  });

  it('RLS: una empresa no lee ni cambia la configuración de otra', async () => {
    const ajena = alcance({ usuario_id: e.usuarios.adminArequipa, empresa_id: e.arequipa });
    await configuracion.guardar(alcance({}), { ...GENERAL, preguntas: 5 }, null);
    expect(await configuracion.obtener(ajena)).toMatchObject({ preguntas: 3, origen: 'inicial' });
  });
});

describe('RN-RPS-05 a RN-RPS-07 · responder y resultados', () => {
  it('corrige al momento, queda respondido y no cambia nota, certificado ni puntos', async () => {
    const id = await curso('Trabajos en caliente');
    const { rosaLima, elenaCallao } = e.usuarios;
    await aprobar(rosaLima, id, '2032-03-01');
    await aprobar(elenaCallao, id, '2032-03-01');
    await correr('2032-03-08 10:00');
    const ahora = lima('2032-03-08 12:00');
    const antes = {
      matriculas: await bd.matricula.findMany({ where: { usuario_id: rosaLima } }),
      certificados: await bd.certificado.findMany({ where: { usuario_id: rosaLima } }),
      puntos: await bd.registroPuntos.count({ where: { usuario_id: rosaLima } }),
    };
    const [pendiente] = await mios.pendientes(como(rosaLima), ahora);
    expect(pendiente).toMatchObject({ preguntas: 3, respondidas: 0, dia: 7 });
    const repasoId = pendiente?.id ?? '';
    let r = await mios.abrir(como(rosaLima), repasoId, ahora);
    // Sin responder no viaja la correcta.
    expect(JSON.stringify(r)).not.toContain('Explicación');
    expect(r.preguntas.every((p) => p.correccion === null)).toBe(true);

    for (const [i, p] of r.preguntas.entries()) {
      const buena = p.alternativas.find((a) => a.texto === 'Alternativa A')?.id ?? '';
      const mala = p.alternativas.find((a) => a.texto === 'Alternativa B')?.id ?? '';
      const dto = { pregunta_id: p.pregunta_id, alternativas: [i === 0 ? mala : buena] };
      r = await mios.responder(como(rosaLima), repasoId, dto, ahora);
      expect(r.preguntas[i]?.correccion).toMatchObject({ correcta: i !== 0, correctas: [buena] });
      const otra = await error(mios.responder(como(rosaLima), repasoId, dto, ahora));
      expect(otra.getStatus()).toBe(409);
    }
    expect(r.estado).toBe('respondido');
    expect(await mios.pendientes(como(rosaLima), ahora)).toEqual([]);
    expect({
      matriculas: await bd.matricula.findMany({ where: { usuario_id: rosaLima } }),
      certificados: await bd.certificado.findMany({ where: { usuario_id: rosaLima } }),
      puntos: await bd.registroPuntos.count({ where: { usuario_id: rosaLima } }),
    }).toEqual(antes);

    // De otra persona: 404. Fuera de plazo: 410.
    expect((await error(mios.abrir(como(elenaCallao), repasoId, ahora))).getStatus()).toBe(404);
    const [deElena] = await mios.pendientes(como(elenaCallao), ahora);
    const abierto = await mios.abrir(como(elenaCallao), deElena?.id ?? '', ahora);
    const p = abierto.preguntas[0];
    const tarde = await error(
      mios.responder(
        como(elenaCallao),
        abierto.id,
        { pregunta_id: p?.pregunta_id ?? '', alternativas: [p?.alternativas[0]?.id ?? ''] },
        lima('2032-03-16 00:01'),
      ),
    );
    expect([tarde.getStatus(), tarde.message]).toEqual([410, MENSAJES_REPASO.cerrado]);

    // El supervisor ve solo su sede; la empresa, las dos. creado_en es la hora real de la base.
    const hoy = new Date();
    const supervisor = alcance({
      alcance: 'sede',
      usuario_id: e.usuarios.supervisorLima,
      sedes: [e.sedes.lima],
    });
    const suyo = await resultados.obtener(supervisor, hoy);
    expect(suyo.resumen).toMatchObject({ enviados: 1, respondidos: 1, aciertos_pct: 67 });
    expect(suyo.mas_falladas).toEqual([
      expect.objectContaining({
        curso: `Trabajos en caliente ${e.sufijo}`,
        fallas: 1,
        respuestas: 1,
      }),
    ]);
    expect((await resultados.obtener(alcance({}), hoy)).resumen).toMatchObject({
      enviados: 2,
      respondidos: 1,
      pendientes: 1,
    });
    expect((await resultados.obtener(aseguradora(), hoy)).resumen.enviados).toBe(2);
  });
});
