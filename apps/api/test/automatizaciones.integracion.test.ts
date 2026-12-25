import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { MENSAJES_AUTOMATIZACION } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import {
  type MetadatosTrabajo,
  type OpcionesEncolado,
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { SERVICIO_WHATSAPP } from '../src/infraestructura/whatsapp/servicio-whatsapp.js';
import { WhatsappLocal } from '../src/infraestructura/whatsapp/whatsapp-local.js';
import {
  type CargaAutomatizaciones,
  TEMA_AUTOMATIZACIONES,
} from '../src/notificaciones/automatizaciones/automatizaciones.tarea.js';
import { EjecucionAutomatizacionesService } from '../src/notificaciones/automatizaciones/ejecucion-automatizaciones.service.js';
import { CanalesPlataforma } from '../src/notificaciones/canales-plataforma.js';
import { RELOJ_NOTIFICACIONES, TEMA_ENVIO } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { clienteDuenio, URL_PRUEBAS } from './datos-acceso.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// HU-A08 (#81): automatizaciones de recordatorio (07 §12; P-112 #211 y P-113 #212) contra
// PostgreSQL real con la RLS y la API como novit_api (#142). Casos CP-NOT-10 a CP-NOT-15, con
// RN-NOT-01 (canal por consentimiento), RN-NOT-02 (las automatizaciones esperan a las 07:00),
// RN-ORG-03 (empresa suspendida) y el aislamiento entre empresas (RN-SEG-08). Toma el candado
// exclusivo de integraciones: aprueba la variante de WhatsApp de curso_desaprobado y la deja como
// estaba.

type Servidor = Parameters<typeof request>[0];

interface Trabajo {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
}

/** Cola que no entrega sola: la prueba decide cuándo entrega cada tema. */
class ColaManual implements ServicioColas {
  readonly tareasPeriodicasEnPlataforma = true;
  readonly procesadores = new Map<string, Procesador<unknown>>();
  pendientes: Trabajo[] = [];

  encolar(tema: string, carga: unknown, opciones: OpcionesEncolado = {}) {
    this.pendientes.push({ tema, carga: structuredClone(carga), opciones });
    return Promise.resolve({ id: randomUUID() });
  }

  registrarProcesador<T>(tema: string, procesador: Procesador<T>): void {
    this.procesadores.set(tema, procesador as Procesador<unknown>);
  }

  /** Entrega lo pendiente de un tema; `repetir` lo entrega dos veces (la cola reentrega). */
  async entregar(tema: string, repetir = false): Promise<void> {
    for (;;) {
      const trabajos = this.pendientes.filter((t) => t.tema === tema);
      if (trabajos.length === 0) return;
      this.pendientes = this.pendientes.filter((t) => !trabajos.includes(t));
      for (const t of trabajos) {
        for (let i = 1; i <= (repetir ? 2 : 1); i++) {
          const meta: MetadatosTrabajo = { id: 'manual', tema, intento: i };
          await this.procesadores.get(tema)?.(t.carga, meta);
        }
      }
    }
  }
}

/** WhatsApp con credenciales y activo, sin tocar la fila de integracion. */
const canalesConWhatsapp = {
  correo: () =>
    Promise.resolve({
      activa: true,
      remitenteAdministrador: null,
      remitenteTrabajador: null,
      flujos: new Map<string, boolean>(),
    }),
  whatsapp: () =>
    Promise.resolve({
      integracionId: null,
      activa: true,
      numeroId: '1234567890',
      token: 'EAAprueba0123456789',
      flujos: new Map<string, boolean>(),
    }),
};

const PLANTILLA_WA_DESAPROBADO = {
  clave: 'automatizacion_curso_desaprobado',
  canal: 'whatsapp',
} as const;

/** Catálogo de automatizaciones de la semilla de la etapa 3 (packages/db, datos-etapa-3.ts). */
const CATALOGO_PRUEBA = [
  [
    'automatizacion_matricula_creada',
    'Tienes un curso nuevo: {{curso}}',
    'Tu empresa te matriculó en el curso {{curso}}. Empieza aquí: {{enlace}}',
  ],
  [
    'automatizacion_curso_por_vencer',
    'Tu curso {{curso}} vence pronto',
    'El plazo para terminar el curso {{curso}} vence el {{fecha_limite}}. Continúa aquí: {{enlace}}',
  ],
  [
    'automatizacion_certificado_por_vencer',
    'Tu certificado de {{curso}} vence el {{vence_en}}',
    'Tu certificado de {{curso}} vence el {{vence_en}}. Completa tu recertificación aquí: {{enlace}}',
  ],
  [
    'automatizacion_inactividad',
    'Te esperamos en la Escuela de Prevención',
    'Hace {{dias}} días que no avanzas en {{curso}}. Continúa aquí: {{enlace}}',
  ],
  [
    'automatizacion_curso_desaprobado',
    'Puedes volver a intentar {{curso}}',
    'No aprobaste la evaluación de {{curso}}. Repasa las lecciones y vuelve a intentarlo: {{enlace}}',
  ],
] as const;

/** 10:00 de Lima de hoy (15:00 UTC): de día, para que lo pedido salga en el momento. */
const reloj = { ahora: () => new Date(Date.now()) };

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let cola: ColaManual;
let correo: CorreoLocal;
let whatsapp: WhatsappLocal;
let ejecucion: EjecucionAutomatizacionesService;
let e: Escenario;
let categoria: string;
let rolTrabajador: string;
let plantillas: Record<string, string>;
let soltar: () => Promise<void> = () => Promise.resolve();
let plantillaPrevia: { activa: boolean; meta_template: string | null };

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'exclusivo');
  bd = clienteDuenio();
  // En la CI las pruebas de integración corren antes de la semilla: la prueba asegura los mensajes
  // del catálogo de automatizaciones (los de la semilla de la etapa 3, P-113) sin tocar los que ya
  // existan.
  for (const [clave, asunto, texto] of CATALOGO_PRUEBA) {
    for (const canal of ['correo', 'whatsapp'] as const) {
      await bd.plantillaMensaje.upsert({
        where: { clave_canal: { clave, canal } },
        create: {
          clave,
          canal,
          asunto: canal === 'correo' ? asunto : null,
          cuerpo:
            canal === 'correo'
              ? ['Hola, {{nombre}}.', '', texto].join('\n')
              : `Hola, {{nombre}}. ${texto}`,
          activa: canal === 'correo',
        },
        update: {},
      });
    }
  }
  plantillaPrevia = await bd.plantillaMensaje.findUniqueOrThrow({
    where: { clave_canal: PLANTILLA_WA_DESAPROBADO },
    select: { activa: true, meta_template: true },
  });
  await bd.plantillaMensaje.update({
    where: { clave_canal: PLANTILLA_WA_DESAPROBADO },
    data: { activa: true, meta_template: 'novit_automatizacion_curso_desaprobado' },
  });
  plantillas = Object.fromEntries(
    (
      await bd.plantillaMensaje.findMany({
        where: { clave: { startsWith: 'automatizacion_' }, canal: 'correo' },
        select: { id: true, clave: true },
      })
    ).map((p) => [p.clave, p.id]),
  );
  e = await crearEscenario(bd);
  categoria = await crearCategoria(bd, 'Seguridad');
  rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;

  const dir = directorioTemporal('automatizaciones');
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    WEB_ORIGEN: 'https://web.prueba.pe',
  });
  cola = new ColaManual();
  correo = new CorreoLocal(join(dir, 'correos'));
  whatsapp = new WhatsappLocal(join(dir, 'whatsapp'));
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(SERVICIO_CORREO)
    .useValue(correo)
    .overrideProvider(SERVICIO_WHATSAPP)
    .useValue(whatsapp)
    .overrideProvider(CanalesPlataforma)
    .useValue(canalesConWhatsapp)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue(reloj)
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  ejecucion = app.get(EjecucionAutomatizacionesService);
}, 180_000);

afterAll(async () => {
  await bd.plantillaMensaje.update({
    where: { clave_canal: PLANTILLA_WA_DESAPROBADO },
    data: plantillaPrevia,
  });
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(() => {
  cola.pendientes = [];
  // De día en Lima: 10:00 de hoy.
  const hoy = new Date();
  const lima = new Date(hoy.getTime() - 5 * 3_600_000);
  const a10 = Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate(), 15);
  reloj.ahora = () => new Date(a10);
});

// ── Ayudas ──────────────────────────────────────────────────────────────────

const como = (quien: string | null, metodo: 'get' | 'post' | 'patch', ruta: string) => {
  const r = request(servidor)[metodo](`/v1${ruta}`);
  return quien === null ? r : r.set(CABECERA_USUARIO_PRUEBA, quien);
};

let n = 0;
const curso = async (titulo = 'Uso correcto de EPP') => {
  n += 1;
  return crearCurso(bd, {
    categoria,
    titulo: `${titulo} ${String(n)} ${e.sufijo}`,
    modulos: [1],
  });
};

/** Trabajador de una empresa del escenario, con o sin correo y WhatsApp. */
async function trabajador(
  nombres: string,
  d: {
    empresa?: string;
    email?: boolean;
    whatsapp?: boolean;
    estado?: 'activo' | 'pre_matriculado' | 'inactivo';
  } = {},
): Promise<string> {
  const empresa = d.empresa ?? e.andina;
  const celular = `9${String(randomInt(10_000_000, 99_999_999))}`;
  const u = await bd.usuario.create({
    data: {
      empresa_id: empresa,
      sede_id: empresa === e.andina ? e.sedes.lima : e.sedes.cayma,
      tipo_documento: 'dni',
      nro_documento: String(randomInt(10_000_000, 99_999_999)),
      nombres,
      apellido_paterno: 'Quispe',
      email: d.email === false ? null : e.correo(`${nombres.toLowerCase()}.${String(n)}`),
      celular: d.whatsapp === true ? celular : null,
      acepta_whatsapp: d.whatsapp === true,
      fecha_aceptacion_whatsapp: d.whatsapp === true ? new Date() : null,
      estado: d.estado ?? 'activo',
      origen: 'manual',
      debe_cambiar_password: false,
    },
  });
  await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
  return u.id;
}

/** Automatización creada como dueño, con la fecha de creación que se indique. */
async function automatizacion(d: {
  evento:
    | 'matricula_creada'
    | 'curso_por_vencer'
    | 'certificado_por_vencer'
    | 'inactividad'
    | 'curso_desaprobado';
  dias: number;
  empresa?: string;
  nombre?: string;
  activa?: boolean;
  creada?: Date;
}): Promise<string> {
  return (
    await bd.automatizacion.create({
      data: {
        empresa_id: d.empresa ?? e.andina,
        nombre: d.nombre ?? `Regla ${d.evento}`,
        evento: d.evento,
        dias: d.dias,
        plantilla_id: plantillas[`automatizacion_${d.evento}`] ?? '',
        activa: d.activa ?? true,
        creado_en: d.creada ?? new Date(Date.now() - 30 * 86_400_000),
      },
    })
  ).id;
}

const enviosDe = (automatizacionId: string, usuario?: string) =>
  bd.envioMensaje.findMany({
    where: { automatizacion_id: automatizacionId, ...(usuario ? { usuario_id: usuario } : {}) },
  });

const campanasDe = (usuario: string) =>
  bd.notificacion.count({ where: { usuario_id: usuario, tipo: 'automatizacion' } });

/** Progreso de la primera lección de una matrícula, con la fecha de su último avance. */
async function avance(matricula: string, leccion: string, cuando: Date): Promise<void> {
  await bd.progresoLeccion.create({
    data: {
      matricula_id: matricula,
      leccion_id: leccion,
      estado: 'en_curso',
      pct_visto: 40,
      creado_en: cuando,
      actualizado_en: cuando,
    },
  });
  // @updatedAt pone la hora actual al crear: se fija la del escenario.
  await bd.$executeRaw`UPDATE progreso_leccion SET actualizado_en = ${cuando} WHERE matricula_id = ${matricula}::uuid`;
}

// ── API: roles, validación y aislamiento ────────────────────────────────────

describe('HU-A08 · GET · POST · PATCH /automatizaciones (07 §12)', () => {
  it('CP-NOT-14: sin sesión 401; trabajador, supervisor y admin de aseguradora 403 SIN_PERMISO', async () => {
    expect((await como(null, 'get', '/automatizaciones')).status).toBe(401);
    for (const quien of [
      e.usuarios.rosaLima,
      e.usuarios.supervisorLima,
      e.usuarios.adminFeSeguros,
    ]) {
      const r = await como(quien, 'get', '/automatizaciones');
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
      expect((await como(quien, 'get', '/envios')).status).toBe(403);
    }
  });

  it('P-112: cada empresa empieza sin automatizaciones y el catálogo trae un mensaje por evento con su vista previa', async () => {
    const r = await como(e.usuarios.adminArequipa, 'get', '/automatizaciones');
    expect(r.status).toBe(200);
    expect(r.body.datos).toEqual([]);
    expect(r.body.catalogo.map((c: { evento: string }) => c.evento)).toEqual([
      'matricula_creada',
      'curso_por_vencer',
      'certificado_por_vencer',
      'inactividad',
      'curso_desaprobado',
    ]);
    const inactividad = r.body.catalogo.find((c: { evento: string }) => c.evento === 'inactividad');
    expect(inactividad.dias_obligatorios).toBe(true);
    expect(inactividad.mensajes[0]).toMatchObject({
      clave: 'automatizacion_inactividad',
      asunto: 'Te esperamos en la Escuela de Prevención',
    });
    expect(inactividad.mensajes[0].cuerpo_correo).toContain('{{dias}}');
    expect(inactividad.mensajes[0].cuerpo_whatsapp).toContain('{{dias}}');
  });

  it('CP-NOT-13: inactividad sin días o con 91 días responde 422; con 7 se crea y queda auditada', async () => {
    const base = {
      nombre: 'Te extrañamos',
      evento: 'inactividad',
      plantilla_id: plantillas.automatizacion_inactividad,
    };
    const sinDias = await como(e.usuarios.adminAndina, 'post', '/automatizaciones').send(base);
    expect(sinDias.status).toBe(422);
    expect(sinDias.body.error.codigo).toBe('VALIDACION');
    expect(sinDias.body.error.fields).toEqual([
      expect.objectContaining({ campo: 'dias', mensaje: MENSAJES_AUTOMATIZACION.diasRequeridos }),
    ]);
    const con91 = await como(e.usuarios.adminAndina, 'post', '/automatizaciones').send({
      ...base,
      dias: 91,
    });
    expect(con91.status).toBe(422);
    expect(con91.body.error.fields[0].mensaje).toBe(MENSAJES_AUTOMATIZACION.diasObligatoriosRango);

    const ok = await como(e.usuarios.adminAndina, 'post', '/automatizaciones').send({
      ...base,
      dias: 7,
    });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      empresa_id: e.andina,
      nombre: 'Te extrañamos',
      evento: 'inactividad',
      dias: 7,
      activa: true,
      envios: 0,
      descripcion: 'Cuando el trabajador pasa 7 días sin avanzar en su curso',
    });
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: ok.body.id, accion: 'automatizacion.crear' },
      }),
    ).toBe(1);

    // PATCH: desactivar (no hay DELETE) y días fuera de rango.
    const fuera = await como(
      e.usuarios.adminAndina,
      'patch',
      `/automatizaciones/${ok.body.id}`,
    ).send({
      dias: 0,
    });
    expect(fuera.status).toBe(422);
    const off = await como(e.usuarios.adminAndina, 'patch', `/automatizaciones/${ok.body.id}`).send(
      {
        activa: false,
      },
    );
    expect(off.status).toBe(200);
    expect(off.body.activa).toBe(false);
    expect(
      await bd.registroAuditoria.count({
        where: { entidad_id: ok.body.id, accion: 'automatizacion.desactivar' },
      }),
    ).toBe(1);
    expect(
      (
        await request(servidor)
          .delete(`/v1/automatizaciones/${ok.body.id}`)
          .set(CABECERA_USUARIO_PRUEBA, e.usuarios.adminAndina)
      ).status,
    ).toBe(404);
  });

  it('P-113: el mensaje debe ser del catálogo del evento; matricula_creada sin días vale 0', async () => {
    const otro = await como(e.usuarios.adminAndina, 'post', '/automatizaciones').send({
      nombre: 'Bienvenida',
      evento: 'matricula_creada',
      plantilla_id: plantillas.automatizacion_inactividad,
    });
    expect(otro.status).toBe(422);
    expect(otro.body.error.fields[0]).toMatchObject({
      campo: 'plantilla_id',
      mensaje: MENSAJES_AUTOMATIZACION.mensajeDeOtroEvento,
    });
    const ok = await como(e.usuarios.adminAndina, 'post', '/automatizaciones').send({
      nombre: 'Bienvenida al curso',
      evento: 'matricula_creada',
      plantilla_id: plantillas.automatizacion_matricula_creada,
      activa: false,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.dias).toBe(0);
    // El evento no cambia por PATCH (forbidNonWhitelisted).
    const evento = await como(
      e.usuarios.adminAndina,
      'patch',
      `/automatizaciones/${ok.body.id}`,
    ).send({
      evento: 'inactividad',
    });
    expect(evento.status).toBe(422);
  });

  it('CP-NOT-14: el admin solo ve y cambia lo de su empresa; el superadmin elige la empresa', async () => {
    const ajena = await automatizacion({ evento: 'inactividad', dias: 7, empresa: e.arequipa });
    const lista = await como(e.usuarios.adminAndina, 'get', '/automatizaciones');
    expect(lista.body.datos.map((a: { id: string }) => a.id)).not.toContain(ajena);
    expect(lista.body.datos.every((a: { empresa_id: string }) => a.empresa_id === e.andina)).toBe(
      true,
    );
    const patch = await como(e.usuarios.adminAndina, 'patch', `/automatizaciones/${ajena}`).send({
      activa: false,
    });
    expect(patch.status).toBe(404);
    expect(patch.body.error.codigo).toBe('NO_ENCONTRADO');
    expect((await bd.automatizacion.findUniqueOrThrow({ where: { id: ajena } })).activa).toBe(true);
    // Pedir otra empresa por el filtro también es 404.
    expect(
      (await como(e.usuarios.adminAndina, 'get', `/automatizaciones?empresa_id=${e.arequipa}`))
        .status,
    ).toBe(404);

    // Superadmin: todas, una empresa, y al crear debe elegirla.
    const sa = await como(
      e.usuarios.superadmin,
      'get',
      `/automatizaciones?empresa_id=${e.arequipa}`,
    );
    expect(sa.status).toBe(200);
    expect(sa.body.datos.map((a: { id: string }) => a.id)).toContain(ajena);
    const sinEmpresa = await como(e.usuarios.superadmin, 'post', '/automatizaciones').send({
      nombre: 'Aviso',
      evento: 'curso_desaprobado',
      plantilla_id: plantillas.automatizacion_curso_desaprobado,
    });
    expect(sinEmpresa.status).toBe(422);
    expect(sinEmpresa.body.error.fields[0].mensaje).toBe(MENSAJES_AUTOMATIZACION.eligeEmpresa);
    const conEmpresa = await como(e.usuarios.superadmin, 'post', '/automatizaciones').send({
      nombre: 'Aviso',
      evento: 'curso_desaprobado',
      plantilla_id: plantillas.automatizacion_curso_desaprobado,
      empresa_id: e.arequipa,
      activa: false,
    });
    expect(conEmpresa.status).toBe(201);
    expect(conEmpresa.body.empresa_id).toBe(e.arequipa);
  });

  it('CP-NOT-14: GET /envios solo trae los envíos de la empresa, con el destino enmascarado', async () => {
    const juan = await trabajador('Juan');
    const ajeno = await trabajador('Jose', { empresa: e.arequipa });
    const c = await curso();
    const a = await automatizacion({
      evento: 'matricula_creada',
      dias: 0,
      creada: new Date(Date.now() - 60_000),
    });
    const b = await automatizacion({
      evento: 'matricula_creada',
      dias: 0,
      empresa: e.arequipa,
      creada: new Date(Date.now() - 60_000),
    });
    const m1 = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: juan,
      curso: c.id,
      estado: 'no_iniciado',
    });
    const m2 = await crearMatricula(bd, {
      empresa: e.arequipa,
      usuario: ajeno,
      curso: c.id,
      estado: 'no_iniciado',
    });
    await ejecucion.alEvento('matricula_creada', [m1, m2], reloj.ahora());
    await cola.entregar(TEMA_ENVIO);

    const r = await como(e.usuarios.adminAndina, 'get', `/envios?automatizacion_id=${a}`);
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(1);
    expect(r.body.datos[0]).toMatchObject({
      destinatario: 'Juan Quispe',
      canal: 'correo',
      plantilla: 'automatizacion_matricula_creada',
      estado: 'enviado',
      estado_etiqueta: 'Enviado',
      automatizacion: { id: a, nombre: 'Regla matricula_creada' },
    });
    expect(r.body.datos[0].destino).toMatch(/^ju•••@prueba\.pe$/);
    // Lo de Arequipa no aparece ni pidiéndolo.
    const ajenos = await como(e.usuarios.adminAndina, 'get', `/envios?automatizacion_id=${b}`);
    expect(ajenos.body.total).toBe(0);
    const todos = await como(e.usuarios.adminAndina, 'get', '/envios');
    expect(
      todos.body.datos.some((x: { destinatario: string }) => x.destinatario === 'Jose Quispe'),
    ).toBe(false);
    expect(
      (await como(e.usuarios.adminAndina, 'get', `/envios?empresa_id=${e.arequipa}`)).status,
    ).toBe(404);
    // Las demás pruebas de Andina no deben ver estas reglas.
    await bd.automatizacion.updateMany({ where: { id: { in: [a, b] } }, data: { activa: false } });
  });
});

// ── Ejecución ───────────────────────────────────────────────────────────────

describe('HU-A08 · ejecución de las automatizaciones (P-112 #211)', () => {
  it('CP-NOT-10: POST /matriculas avisa el evento; entregado dos veces sale un solo correo y no al pre_matriculado', async () => {
    const a = await automatizacion({
      evento: 'matricula_creada',
      dias: 0,
      nombre: 'Bienvenida al curso',
      creada: new Date(Date.now() - 60_000),
    });
    const juan = await trabajador('Juan');
    const pre = await trabajador('Pedro', { estado: 'pre_matriculado' });
    const c = await curso();
    const r = await como(e.usuarios.adminAndina, 'post', '/matriculas').send({
      curso_id: c.id,
      usuario_ids: [juan, pre],
    });
    expect(r.status).toBe(201);
    const evento = cola.pendientes.find((t) => t.tema === TEMA_AUTOMATIZACIONES);
    expect((evento?.carga as CargaAutomatizaciones).evento).toBe('matricula_creada');
    await cola.entregar(TEMA_AUTOMATIZACIONES, true);
    await cola.entregar(TEMA_ENVIO);

    const envios = await enviosDe(a, juan);
    expect(envios).toHaveLength(1);
    expect(envios[0]).toMatchObject({ canal: 'correo', estado: 'enviado' });
    expect(await campanasDe(juan)).toBe(1);
    const mensaje = correo.enviados.find((m) => m.para.includes(envios[0]?.destino ?? ''));
    expect(mensaje?.asunto).toBe(`Tienes un curso nuevo: ${c.titulo}`);
    expect(mensaje?.texto).toContain(`https://web.prueba.pe/cursos/${c.id}`);
    // RN-ACT-01, P-112: el pre_matriculado no recibe nada.
    expect(await enviosDe(a, pre)).toHaveLength(0);
    expect(await campanasDe(pre)).toBe(0);
    // El barrido del día siguiente tampoco lo repite.
    await ejecucion.barrer(new Date(Date.now() + 86_400_000), [e.andina]);
    await cola.entregar(TEMA_ENVIO);
    expect(await enviosDe(a, juan)).toHaveLength(1);
  });

  it('T-144 (#576): el barrido no repite los cursos que contó la bienvenida; si no salió, avisa', async () => {
    const empresa = (await crearEscenario(bd)).andina;
    const a = await automatizacion({ evento: 'matricula_creada', dias: 0, empresa });
    const bienvenida = await bd.plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'bienvenida', canal: 'correo' } },
    });
    const [ana, eva, luz] = [
      await trabajador('Ana', { empresa }),
      await trabajador('Eva', { empresa }),
      await trabajador('Luz', { empresa }),
    ];
    const [antes, despues] = [await curso(), await curso()];
    const hace = (horas: number) => new Date(Date.now() - horas * 3_600_000);
    const matricular = (usuario_id: string, curso_id: string, creado_en: Date) =>
      bd.matricula.create({
        data: {
          empresa_id: empresa,
          usuario_id,
          curso_id,
          origen: 'admin',
          estado: 'no_iniciado',
          nota_minima: 14,
          version_curso: 1,
          creado_en,
        },
      });
    for (const u of [ana, eva, luz]) await matricular(u, antes.id, hace(30));
    const saludar = (usuario_id: string, estado: 'enviado' | 'fallido') =>
      bd.envioMensaje.create({
        data: {
          empresa_id: empresa,
          usuario_id,
          plantilla_id: bienvenida.id,
          canal: 'correo',
          destino: 'x@prueba.pe',
          estado,
          creado_en: hace(20),
        },
      });
    await saludar(ana, 'enviado');
    await saludar(eva, 'fallido');
    const nueva = await matricular(ana, despues.id, hace(10));

    await ejecucion.barrer(new Date(), [empresa]);
    // Ana: solo el curso posterior a su bienvenida. Eva (no le llegó) y Luz (sin ella): el suyo.
    expect((await enviosDe(a, ana)).map((x) => x.referencia_id)).toEqual([nueva.id]);
    expect(await enviosDe(a, eva)).toHaveLength(1);
    expect(await enviosDe(a, luz)).toHaveLength(1);
  });

  it('CP-NOT-11: inactividad 7 días: Juan (7) una sola vez aunque el job corra dos días; Rosa (6) nada', async () => {
    const empresa = (await crearEscenario(bd)).andina;
    const a = await automatizacion({
      evento: 'inactividad',
      dias: 7,
      empresa,
      nombre: 'Te extrañamos',
    });
    const juan = await trabajador('Juan', { empresa });
    const rosa = await trabajador('Rosa', { empresa });
    const c = await curso();
    const ahora = new Date('2027-01-20T12:00:00Z'); // 07:00 de Lima
    const creada = new Date('2027-01-02T15:00:00Z');
    const mJuan = await crearMatricula(bd, {
      empresa,
      usuario: juan,
      curso: c.id,
      estado: 'en_curso',
    });
    const mRosa = await crearMatricula(bd, {
      empresa,
      usuario: rosa,
      curso: c.id,
      estado: 'en_curso',
    });
    await bd.matricula.updateMany({
      where: { id: { in: [mJuan, mRosa] } },
      data: { creado_en: creada },
    });
    await avance(mJuan, c.lecciones[0] ?? '', new Date('2027-01-13T15:00:00Z'));
    await avance(mRosa, c.lecciones[0] ?? '', new Date('2027-01-14T15:00:00Z'));

    const primero = await ejecucion.barrer(ahora, [empresa]);
    // Además de la suya, las de base de los otros eventos (RN-NOT-09): no piden nada.
    expect(primero).toMatchObject({ pedidos: 1, fallidos: 0 });
    // El mismo día, otra corrida (la cola reentrega la programación): nada nuevo.
    expect((await ejecucion.barrer(new Date(ahora.getTime() + 60_000), [empresa])).pedidos).toBe(0);
    // Al día siguiente, Rosa ya avanzó: sigue sin cumplir.
    await bd.$executeRaw`UPDATE progreso_leccion SET actualizado_en = ${new Date('2027-01-21T11:00:00Z')} WHERE matricula_id = ${mRosa}::uuid`;
    await ejecucion.barrer(new Date(ahora.getTime() + 86_400_000), [empresa]);
    await cola.entregar(TEMA_ENVIO);
    expect(await enviosDe(a, juan)).toHaveLength(1);
    expect(await campanasDe(juan)).toBe(1);
    expect(await enviosDe(a, rosa)).toHaveLength(0);
    expect(await campanasDe(rosa)).toBe(0);
    const [envio] = await enviosDe(a, juan);
    const mensaje = correo.enviados.find((m) => m.para.includes(envio?.destino ?? ''));
    expect(mensaje?.texto).toContain('Hace 7 días que no avanzas');
  });

  it('CP-NOT-12: curso_por_vencer 3 días: el 12/01/2027 avisa a Juan (en curso) y no a Rosa (aprobado)', async () => {
    const empresa = (await crearEscenario(bd)).andina;
    const a = await automatizacion({ evento: 'curso_por_vencer', dias: 3, empresa });
    const juan = await trabajador('Juan', { empresa });
    const rosa = await trabajador('Rosa', { empresa });
    const c = await curso('Seguridad y Salud en el Trabajo');
    await crearMatricula(bd, {
      empresa,
      usuario: juan,
      curso: c.id,
      estado: 'en_curso',
      fecha_limite: '2027-01-15',
    });
    await crearMatricula(bd, {
      empresa,
      usuario: rosa,
      curso: c.id,
      estado: 'aprobado',
      fecha_limite: '2027-01-15',
    });
    expect((await ejecucion.barrer(new Date('2027-01-11T12:00:00Z'), [empresa])).pedidos).toBe(0);
    expect((await ejecucion.barrer(new Date('2027-01-12T12:00:00Z'), [empresa])).pedidos).toBe(1);
    await cola.entregar(TEMA_ENVIO);
    expect(await enviosDe(a, juan)).toHaveLength(1);
    expect(await enviosDe(a, rosa)).toHaveLength(0);
    const [envio] = await enviosDe(a, juan);
    const mensaje = correo.enviados.find((m) => m.para.includes(envio?.destino ?? ''));
    expect(mensaje?.texto).toContain('vence el 15/01/2027');
  });

  it('CP-NOT-13: la automatización desactivada no envía nada', async () => {
    const empresa = (await crearEscenario(bd)).andina;
    const a = await automatizacion({ evento: 'inactividad', dias: 7, empresa, activa: false });
    const juan = await trabajador('Juan', { empresa });
    const c = await curso();
    const m = await crearMatricula(bd, { empresa, usuario: juan, curso: c.id, estado: 'en_curso' });
    await bd.matricula.update({
      where: { id: m },
      data: { creado_en: new Date('2027-01-01T15:00:00Z') },
    });
    expect(await ejecucion.barrer(new Date('2027-01-20T12:00:00Z'), [empresa])).toMatchObject({
      pedidos: 0,
    });
    expect(await enviosDe(a)).toHaveLength(0);
    expect(await campanasDe(juan)).toBe(0);
  });

  it('CP-NOT-15: desaprobados a las 22:30 esperan a las 07:00; Juan por WhatsApp, Rosa por correo y Pedro solo en la app', async () => {
    const empresa = (await crearEscenario(bd)).andina;
    const a = await automatizacion({ evento: 'curso_desaprobado', dias: 0, empresa });
    const juan = await trabajador('Juan', { empresa, whatsapp: true });
    const rosa = await trabajador('Rosa', { empresa });
    const pedro = await trabajador('Pedro', { empresa, email: false });
    const c = await crearCurso(bd, {
      categoria,
      titulo: `Trabajos en altura ${randomUUID().slice(0, 8)}`,
      evaluacion: {},
    });
    const noche = new Date('2027-01-15T03:30:00Z'); // 22:30 del 14/01 en Lima
    reloj.ahora = () => noche;
    const ids: string[] = [];
    for (const u of [juan, rosa, pedro]) {
      const m = await crearMatricula(bd, {
        empresa,
        usuario: u,
        curso: c.id,
        estado: 'desaprobado',
      });
      await bd.intento.create({
        data: {
          evaluacion_id: c.evaluacion ?? '',
          matricula_id: m,
          nro: 3,
          preguntas_sorteadas: [],
          estado: 'enviado',
          iniciado_en: new Date(noche.getTime() - 20 * 60_000),
          enviado_en: noche,
          nota: 10,
          aprobado: false,
        },
      });
      ids.push(m);
    }
    await ejecucion.alEvento('curso_desaprobado', ids, noche);
    // RN-NOT-02: los envíos se crearon con su canal, pero esperan hasta las 07:00 (8 h 30 min).
    const espera = cola.pendientes.filter((t) => t.tema === TEMA_ENVIO);
    expect(espera).toHaveLength(2);
    expect(espera.every((t) => t.opciones.retrasoSegundos === 8.5 * 3600)).toBe(true);
    const envios = await enviosDe(a);
    expect(envios.map((x) => [x.usuario_id, x.canal, x.estado]).sort()).toEqual(
      [
        [juan, 'whatsapp', 'en_cola'],
        [rosa, 'correo', 'en_cola'],
      ].sort(),
    );
    // Pedro: sin correo ni WhatsApp, solo la campana (RN-NOT-01).
    expect(await enviosDe(a, pedro)).toHaveLength(0);
    expect(await campanasDe(pedro)).toBe(1);

    // 07:00: la cola entrega lo que esperaba.
    reloj.ahora = () => new Date('2027-01-15T12:00:00Z');
    const antesWa = whatsapp.enviados.length;
    await cola.entregar(TEMA_ENVIO);
    const finales = await enviosDe(a);
    expect(finales.every((x) => x.estado === 'enviado')).toBe(true);
    expect(whatsapp.enviados.slice(antesWa).map((m) => m.plantilla)).toEqual([
      'novit_automatizacion_curso_desaprobado',
    ]);
    // El barrido de las 07:00 no repite nada, tampoco la campana de Pedro.
    await ejecucion.barrer(new Date('2027-01-15T12:00:00Z'), [empresa]);
    expect(cola.pendientes.filter((t) => t.tema === TEMA_ENVIO)).toHaveLength(0);
    expect(await campanasDe(pedro)).toBe(1);
  });

  it('P-112: un envío pedido de noche que el proceso perdió sale con el barrido de las 07:00, sin duplicarse', async () => {
    const empresa = (await crearEscenario(bd)).andina;
    const a = await automatizacion({ evento: 'curso_desaprobado', dias: 0, empresa });
    const rosa = await trabajador('Rosa', { empresa });
    const c = await crearCurso(bd, {
      categoria,
      titulo: `Primeros auxilios ${randomUUID().slice(0, 8)}`,
      evaluacion: {},
    });
    const noche = new Date('2027-01-15T03:30:00Z');
    reloj.ahora = () => noche;
    const m = await crearMatricula(bd, {
      empresa,
      usuario: rosa,
      curso: c.id,
      estado: 'desaprobado',
    });
    await bd.intento.create({
      data: {
        evaluacion_id: c.evaluacion ?? '',
        matricula_id: m,
        nro: 3,
        preguntas_sorteadas: [],
        estado: 'enviado',
        iniciado_en: noche,
        enviado_en: noche,
        nota: 8,
        aprobado: false,
      },
    });
    await ejecucion.alEvento('curso_desaprobado', [m], noche);
    cola.pendientes = []; // se perdió el trabajo retrasado
    reloj.ahora = () => new Date('2027-01-15T12:00:00Z');
    await ejecucion.barrer(new Date('2027-01-15T12:00:00Z'), [empresa]);
    await cola.entregar(TEMA_ENVIO);
    const envios = await enviosDe(a, rosa);
    expect(envios).toHaveLength(1);
    expect(envios[0]?.estado).toBe('enviado');
    expect(await campanasDe(rosa)).toBe(1);
  });

  it('RN-ORG-03: una empresa suspendida no recibe nada; certificado_por_vencer avisa una vez por certificado', async () => {
    const esc = await crearEscenario(bd);
    const a = await automatizacion({
      evento: 'certificado_por_vencer',
      dias: 7,
      empresa: esc.andina,
    });
    const juan = await trabajador('Juan', { empresa: esc.andina });
    const c = await curso();
    const m = await crearMatricula(bd, {
      empresa: esc.andina,
      usuario: juan,
      curso: c.id,
      estado: 'aprobado',
    });
    const cert = await bd.certificado.create({
      data: {
        empresa_id: esc.andina,
        matricula_id: m,
        usuario_id: juan,
        curso_id: c.id,
        codigo: `FS-${c.codigo}-2026-${randomUUID()
          .replace(/-/g, '')
          .slice(0, 8)
          .toUpperCase()
          .replace(/[ILOU]/g, 'A')}`,
        nota: 16,
        emitido_en: new Date('2026-02-01T00:00:00Z'),
        vence_en: new Date('2027-02-01T00:00:00Z'),
        estado: 'por_vencer',
        pdf_key: 'certificados/prueba.pdf',
        hash_verificacion: 'a'.repeat(64),
      },
    });
    const ahora = new Date('2027-01-26T12:00:00Z');
    await bd.empresa.update({ where: { id: esc.andina }, data: { estado: 'suspendida' } });
    expect((await ejecucion.barrer(ahora, [esc.andina])).automatizaciones).toBe(0);
    await bd.empresa.update({ where: { id: esc.andina }, data: { estado: 'activa' } });
    await ejecucion.barrer(ahora, [esc.andina]);
    await ejecucion.barrer(new Date(ahora.getTime() + 86_400_000), [esc.andina]);
    await cola.entregar(TEMA_ENVIO);
    const envios = await enviosDe(a, juan);
    expect(envios).toHaveLength(1);
    expect(envios[0]?.referencia_id).toBe(cert.id);
  });
});

describe('OpenAPI (HU-A08 #81)', () => {
  it('las automatizaciones y la bitácora de envíos están en OpenAPI', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const rutas = (r.body as { paths: Record<string, Record<string, unknown>> }).paths;
    expect(Object.keys(rutas['/v1/automatizaciones'] ?? {}).sort()).toEqual(['get', 'post']);
    expect(Object.keys(rutas['/v1/automatizaciones/{id}'] ?? {})).toEqual(['patch']);
    expect(Object.keys(rutas['/v1/envios'] ?? {})).toEqual(['get']);
  });
});
