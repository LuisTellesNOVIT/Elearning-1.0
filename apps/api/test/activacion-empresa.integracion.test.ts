import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { ACLARACION_SELLO, diaDeLima, MENSAJES_PANEL, SIN_LISTA_FIRMADA } from '@novit/reglas';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ActivacionTareas } from '../src/activacion/empresa/activacion.tarea.js';
import { datosCumplimiento, pdfCumplimiento } from '../src/activacion/empresa/cumplimiento.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { BaseDatos as BaseDatosToken } from '../src/base-datos/base-datos.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { Notificaciones } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import {
  clienteDuenio,
  crearCuenta,
  crearEmpresa,
  dniAleatorio,
  URL_PRUEBAS,
} from './datos-acceso.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  tokenDesdeBase,
} from './utilidades.js';

// HU-A14 (#78): panel de activación del admin de la empresa contra PostgreSQL, con la API conectada
// como novit_api y la RLS activa. Cada caso crea su propia empresa, póliza, enlace y planilla.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let soltar: () => Promise<void> = () => Promise.resolve();

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();
  const config = configuracionDePrueba({ DATABASE_URL: URL_PRUEBAS });
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(config)],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>();
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
}, 900_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

const esperarCola = () => app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
const como = (quien: string) => ({
  get: (ruta: string) => request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien),
  post: (ruta: string, cuerpo: object = {}) =>
    request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien).send(cuerpo),
  delete: (ruta: string) =>
    request(servidor).delete(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, quien),
});
const letras = (n: number) =>
  Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(0, 24)]).join('');
// Día de Lima, como la API (bug #329): en UTC ya es mañana entre las 19:00 y las 24:00 de Lima.
const hoy = () => diaDeLima(new Date());
const dias = (n: number) => new Date(hoy().getTime() + n * 86_400_000);

interface Escenario {
  empresaId: string;
  sedeId: string;
  otraSedeId: string;
  aseguradoraId: string;
  enlaceId: string;
  polizaId: string;
  cursoBaseId: string;
  admin: string;
  adminEmail: string;
}

async function escenario(): Promise<Escenario> {
  const e = await crearEmpresa(bd, `Empresa Andina ${letras(4)} S.A.C.`);
  const otra = await bd.sede.create({
    data: { empresa_id: e.empresaId, nombre: 'Unidad Minera Sur' },
  });
  const poliza = await bd.polizaSctr.create({
    data: {
      empresa_id: e.empresaId,
      numero: `SCTR-PA-${letras(8)}`,
      vigencia_desde: dias(-30),
      vigencia_hasta: dias(300),
      emitida_en: dias(-30),
      estado: 'vigente',
      trabajadores_planilla: 0,
    },
  });
  const codigo = `PA-${letras(8)}`;
  const enlace = await bd.enlaceActivacion.create({
    data: {
      empresa_id: e.empresaId,
      poliza_id: poliza.id,
      codigo,
      url: `https://escuela.prueba.pe/a/${codigo}`,
      qr_png_key: `qr/${codigo}.png`,
      activo: true,
    },
  });
  const categoria = await crearCategoria(bd, 'SST');
  const base = await crearCurso(bd, { categoria, titulo: `Inducción SST ${letras(6)}` });
  await bd.aseguradora.update({ where: { id: e.aseguradoraId }, data: { curso_base_id: base.id } });
  const admin = await crearCuenta(bd, {
    empresaId: e.empresaId,
    rol: 'admin_empresa',
    nombres: 'María',
  });
  return {
    ...e,
    otraSedeId: otra.id,
    enlaceId: enlace.id,
    polizaId: poliza.id,
    cursoBaseId: base.id,
    admin: admin.id,
    adminEmail: admin.email as string,
  };
}

async function trabajador(
  e: Escenario,
  o: {
    estado?: 'pre_matriculado' | 'activo';
    sede?: string;
    planilla?: boolean;
    email?: string;
  } = {},
) {
  const dni = dniAleatorio();
  const u = await bd.usuario.create({
    data: {
      empresa_id: e.empresaId,
      sede_id: o.sede ?? e.sedeId,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: 'Juan Alberto',
      apellido_paterno: 'Quispe',
      apellido_materno: 'Mamani',
      email: o.email ?? null,
      estado: o.estado ?? 'pre_matriculado',
      origen: 'emifast',
      debe_cambiar_password: false,
    },
  });
  if (o.planilla !== false) {
    await bd.planillaTrabajador.create({
      data: { poliza_id: e.polizaId, usuario_id: u.id, alta_en: dias(-30) },
    });
  }
  return { id: u.id, dni };
}

async function solicitud(e: Escenario, o: { sede?: string; creado?: Date; correo?: string } = {}) {
  return bd.solicitudAcceso.create({
    data: {
      empresa_id: e.empresaId,
      enlace_id: e.enlaceId,
      tipo_documento: 'dni',
      nro_documento: dniAleatorio(),
      nombres: 'Elmer',
      apellido_paterno: 'Apaza',
      apellido_materno: 'Cruz',
      cargo: 'Ayudante',
      sede_id: o.sede ?? e.sedeId,
      correo: o.correo ?? `elmer.${letras(6).toLowerCase()}@correo.pe`,
      estado: 'pendiente',
      inclusion_sctr: 'no_aplica',
      creado_en: o.creado ?? new Date(),
    },
  });
}

async function supervisor(e: Escenario, sede: string, aprueba = false) {
  const s = await crearCuenta(bd, {
    empresaId: e.empresaId,
    rol: 'supervisor',
    sedeId: sede,
    nombres: 'Rosa',
  });
  if (aprueba) {
    await bd.usuarioRol.updateMany({
      where: { usuario_id: s.id },
      data: { aprueba_activacion: true },
    });
  }
  return s.id;
}

describe('HU-A14 · panel de activación de la empresa (#78)', () => {
  it('CP-ACT-13 · RN-ACT-12: la charla rechaza a quien no está en la planilla y cuenta al cerrarla', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const fuera = await trabajador(e, { planilla: false });
    const maria = como(e.admin);
    const charla = await maria.post('/charlas', {
      curso_id: e.cursoBaseId,
      sede_id: e.sedeId,
      fecha: new Date().toISOString(),
      duracion_min: 45,
      tipo: 'induccion',
      tema: 'Inducción en Seguridad y Salud en el Trabajo',
      capacitador: 'Rosa Díaz',
    });
    expect(charla.status).toBe(201);
    const id = c(charla).id as string;
    const ok = await maria.post(`/charlas/${id}/asistentes`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    expect(ok.status).toBe(201);
    const rechazo = await maria.post(`/charlas/${id}/asistentes`, {
      tipo_documento: 'dni',
      nro_documento: fuera.dni,
    });
    expect(rechazo.status).toBe(422);
    expect(c(rechazo).error.fields?.[0]?.mensaje).toBe(MENSAJES_PANEL.fueraDePlanilla);
    const repetido = await maria.post(`/charlas/${id}/asistentes`, {
      tipo_documento: 'dni',
      nro_documento: juan.dni,
    });
    expect(repetido.status).toBe(409);
    const cierre = await maria.post(`/charlas/${id}/cerrar`);
    expect(cierre.status).toBe(201);
    expect(c(cierre).porcentaje).toBe(100);
    // Cerrada no admite asistentes (08 · charla) ni se cierra dos veces.
    expect((await maria.post(`/charlas/${id}/cerrar`)).status).toBe(409);
    const lista = await maria.get('/activacion/trabajadores');
    const fila = (c(lista).datos as { usuario_id: string; estado: string }[]).find(
      (t) => t.usuario_id === juan.id,
    );
    expect(fila?.estado).toBe('charla');
    // No emite certificado.
    expect(await bd.certificado.count({ where: { usuario_id: juan.id } })).toBe(0);
  });

  it('CP-ACT-14 · RN-ACT-14: al cruzar el 80 % con una charla el sello se otorga al instante', async () => {
    const e = await escenario();
    for (let i = 0; i < 3; i += 1) await trabajador(e, { estado: 'activo' });
    const pendiente = await trabajador(e);
    await trabajador(e);
    const maria = como(e.admin);
    const antes = c(await maria.get('/activacion/resumen'));
    expect(antes).toMatchObject({ activados: 3, total: 5, porcentaje: 60 });
    expect((antes.sello as { estado: string; faltan: number }).faltan).toBe(1);
    const id = c(
      await maria.post('/charlas', {
        curso_id: e.cursoBaseId,
        fecha: new Date().toISOString(),
        duracion_min: 30,
        tipo: 'capacitacion',
        tema: 'Uso de arnés',
        capacitador: 'Rosa Díaz',
        asistentes: [{ tipo_documento: 'dni', nro_documento: pendiente.dni }],
      }),
    ).id as string;
    const cierre = c(await maria.post(`/charlas/${id}/cerrar`));
    expect(cierre).toMatchObject({ porcentaje: 80, sello: 'otorgado', sello_otorgado_ahora: true });
    const despues = c(await maria.get('/activacion/resumen'));
    expect(despues).toMatchObject({ activados: 4, total: 5, porcentaje: 80 });
    expect((despues.sello as { estado: string }).estado).toBe('otorgado');
  });

  it.each([
    ['19:30', '2026-12-16T00:30:00Z'],
    ['23:59', '2026-12-16T04:59:00Z'],
  ])(
    'CP-ACT-13 · CP-ACT-14 · CP-ACT-34 (bug #329): la charla de las %s de Lima cuenta, otorga el sello y sale en el reporte',
    async (_hora, instante) => {
      vi.useFakeTimers({ now: new Date(instante), toFake: ['Date'] });
      try {
        const e = await escenario();
        for (let i = 0; i < 3; i += 1) await trabajador(e, { estado: 'activo' });
        const juan = await trabajador(e);
        await trabajador(e);
        const maria = como(e.admin);
        const id = c(
          await maria.post('/charlas', {
            curso_id: e.cursoBaseId,
            fecha: new Date().toISOString(),
            duracion_min: 30,
            tipo: 'capacitacion',
            tema: 'Trabajo nocturno seguro',
            capacitador: 'Rosa Díaz',
            asistentes: [{ tipo_documento: 'dni', nro_documento: juan.dni }],
          }),
        ).id as string;
        const cierre = c(await maria.post(`/charlas/${id}/cerrar`));
        expect(cierre).toMatchObject({ porcentaje: 80, sello: 'otorgado' });
        const fila = (
          c(await maria.get('/activacion/trabajadores')).datos as {
            usuario_id: string;
            estado: string;
          }[]
        ).find((t) => t.usuario_id === juan.id);
        expect(fila?.estado).toBe('charla');
        const datos = await app
          .get(BaseDatosToken)
          .conSistema((tx) =>
            datosCumplimiento(tx, { empresaId: e.empresaId, sedes: null }, e.admin, new Date()),
          );
        expect(datos.registros.map((r) => r.tema)).toContain('Trabajo nocturno seguro');
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('CP-ACT-29 · RN-SEG-08: el supervisor ve solo su sede y no desbloquea', async () => {
    const e = await escenario();
    const lima = await trabajador(e);
    const sur = await trabajador(e, { sede: e.otraSedeId });
    await solicitud(e);
    await solicitud(e, { sede: e.otraSedeId });
    const rosa = como(await supervisor(e, e.sedeId));
    const lista = c(await rosa.get('/activacion/trabajadores'));
    expect((lista.datos as { usuario_id: string }[]).map((t) => t.usuario_id)).toEqual([lima.id]);
    expect(c(await rosa.get(`/activacion/trabajadores?sede=${e.otraSedeId}`)).total).toBe(0);
    expect(c(await rosa.get('/activacion/resumen')).total).toBe(1);
    const sols = c(await rosa.get('/activacion/solicitudes'));
    expect((sols.datos as unknown[]).length).toBe(1);
    expect(sols.puede_resolver).toBe(false);
    expect((await rosa.post(`/activacion/trabajadores/${lima.id}/desbloquear`)).status).toBe(403);
    const id = c(
      await rosa.post('/charlas', {
        curso_id: e.cursoBaseId,
        fecha: new Date().toISOString(),
        duracion_min: 30,
        tipo: 'induccion',
        tema: 'Inducción',
        capacitador: 'Rosa Díaz',
      }),
    ).id as string;
    const otra = await rosa.post(`/charlas/${id}/asistentes`, {
      tipo_documento: 'dni',
      nro_documento: sur.dni,
    });
    expect(otra.status).toBe(404);
  });

  it('CP-ACT-38 · RN-ACT-12 · RN-SEG-08 (P-154 #316): el supervisor con dos sedes elige la de la charla; sin ella 422 y con una ajena 404', async () => {
    const e = await escenario();
    const tercera = await bd.sede.create({
      data: { empresa_id: e.empresaId, nombre: 'Almacén Callao' },
    });
    // Dos filas de supervisor en usuario_rol: su alcance es la suma de sus sedes.
    const dosSedes = await supervisor(e, e.sedeId);
    const rolSupervisor = await bd.rol.findUniqueOrThrow({ where: { clave: 'supervisor' } });
    await bd.usuarioRol.create({
      data: { usuario_id: dosSedes, rol_id: rolSupervisor.id, sede_id: e.otraSedeId },
    });
    const unaSede = como(await supervisor(e, e.sedeId));
    const rosa = como(dosSedes);
    const otraEmpresa = await escenario();
    const charla = (sede?: string) => ({
      curso_id: e.cursoBaseId,
      ...(sede === undefined ? {} : { sede_id: sede }),
      fecha: new Date().toISOString(),
      duracion_min: 30,
      tipo: 'induccion',
      tema: 'Inducción',
      capacitador: 'Rosa Díaz',
    });

    // GET /sedes trae solo sus dos sedes: de ahí sale el selector «Sede».
    const sedes = c(await rosa.get('/sedes')) as unknown as { id: string }[];
    expect(sedes.map((s) => s.id).sort()).toEqual([e.sedeId, e.otraSedeId].sort());

    const sinSede = await rosa.post('/charlas', charla());
    expect(sinSede.status).toBe(422);
    expect(c(sinSede).error.codigo).toBe('VALIDACION');
    expect(c(sinSede).error.fields).toEqual([
      expect.objectContaining({ campo: 'sede_id', mensaje: 'Elige la sede de la charla.' }),
    ]);
    const ajena = await rosa.post('/charlas', charla(tercera.id));
    expect(ajena.status).toBe(404);
    expect(c(ajena).error.codigo).toBe('NO_ENCONTRADO');
    expect((await rosa.post('/charlas', charla(otraEmpresa.sedeId))).status).toBe(404);

    // La charla queda en la sede elegida; un trabajador de una sede que no supervisa, 404 (RN-SEG-08).
    const callao = await trabajador(e, { sede: tercera.id });
    const sur = await trabajador(e, { sede: e.otraSedeId });
    const creada = await rosa.post('/charlas', charla(e.otraSedeId));
    expect(creada.status).toBe(201);
    expect(c(creada).sede_id).toBe(e.otraSedeId);
    const id = c(creada).id as string;
    const deSur = await rosa.post(`/charlas/${id}/asistentes`, {
      tipo_documento: 'dni',
      nro_documento: sur.dni,
    });
    expect(deSur.status).toBe(201);
    const deCallao = await rosa.post(`/charlas/${id}/asistentes`, {
      tipo_documento: 'dni',
      nro_documento: callao.dni,
    });
    expect(deCallao.status).toBe(404);

    // Con una sola sede, la API la toma sola (como antes de P-154).
    const propia = await unaSede.post('/charlas', charla());
    expect(propia.status).toBe(201);
    expect(c(propia).sede_id).toBe(e.sedeId);

    // El admin de empresa sigue creando la charla sin sede (toda la empresa) o con una de su empresa.
    const maria = como(e.admin);
    const sinSedeAdmin = await maria.post('/charlas', charla());
    expect(sinSedeAdmin.status).toBe(201);
    expect(c(sinSedeAdmin).sede_id).toBeNull();
    const conSedeAdmin = await maria.post('/charlas', charla(tercera.id));
    expect(conSedeAdmin.status).toBe(201);
    expect(c(conSedeAdmin).sede_id).toBe(tercera.id);
    expect((await maria.post('/charlas', charla(otraEmpresa.sedeId))).status).toBe(404);
  });

  it('CP-ACT-30 · RN-ACT-04: desbloquear devuelve 3 intentos y queda auditado; sin bloqueo, 409', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const a = await bd.activacion.create({
      data: {
        usuario_id: juan.id,
        enlace_id: e.enlaceId,
        canal_origen: 'qr_constancia',
        paso: 'bloqueada',
        intentos_identidad: 3,
        bloqueado_hasta: new Date(Date.now() + 25 * 60_000),
      },
    });
    const maria = como(e.admin);
    expect(c(await maria.get('/activacion/trabajadores')).conteos).toMatchObject({ bloqueado: 1 });
    expect((await maria.post(`/activacion/trabajadores/${juan.id}/desbloquear`)).status).toBe(204);
    const despues = await bd.activacion.findUniqueOrThrow({ where: { id: a.id } });
    expect(despues).toMatchObject({
      paso: 'identidad',
      intentos_identidad: 0,
      bloqueado_hasta: null,
    });
    expect(
      await bd.registroAuditoria.count({
        where: { accion: 'activacion.desbloquear', entidad_id: a.id },
      }),
    ).toBe(1);
    const otra = await maria.post(`/activacion/trabajadores/${juan.id}/desbloquear`);
    expect(otra.status).toBe(409);
    expect(c(otra).error.codigo).toBe('TRANSICION_INVALIDA');
  });

  it('CP-ACT-11 · CP-ACT-16 · RN-ACT-10: aprobar crea al trabajador, su enlace de 7 días y la inclusión pendiente, solo por correo', async () => {
    const e = await escenario();
    await trabajador(e, { estado: 'activo' });
    const s = await solicitud(e);
    const r = await como(e.admin).post(`/activacion/solicitudes/${s.id}/aprobar`);
    expect(r.status).toBe(201);
    expect(c(r)).toMatchObject({ estado: 'aprobada', inclusion_sctr: 'pendiente' });
    const u = await bd.usuario.findUniqueOrThrow({
      where: { id: c(r).usuario_id as string },
      include: { roles: { include: { rol: true } }, activacion: true, matriculas: true },
    });
    expect(u).toMatchObject({ estado: 'pre_matriculado', origen: 'solicitud', email: s.correo });
    expect(u.correo_verificado_en).not.toBeNull();
    expect(u.roles.map((x) => x.rol.clave)).toEqual(['trabajador']);
    expect(u.activacion).toMatchObject({ canal_origen: 'solicitud', paso: 'pin' });
    expect(u.matriculas.map((m) => m.curso_id)).toEqual([e.cursoBaseId]);
    const token = await bd.tokenAcceso.findFirstOrThrow({
      where: { usuario_id: u.id, tipo: 'solicitud_aprobada' },
    });
    expect(token.expira_en.getTime() - token.creado_en.getTime()).toBe(7 * 86_400_000);
    await esperarCola();
    const envios = await bd.envioMensaje.findMany({
      where: { usuario_id: u.id },
      include: { plantilla: { select: { clave: true } } },
    });
    expect(envios.map((x) => x.plantilla.clave)).toContain('solicitud_aprobada');
    expect(envios.every((x) => x.canal === 'correo')).toBe(true);
    // No suma al % hasta ser incluido en la planilla.
    expect(c(await como(e.admin).get('/activacion/resumen'))).toMatchObject({
      total: 1,
      activados: 1,
    });
    // Ya resuelta: 409 TRANSICION_INVALIDA.
    const otra = await como(e.admin).post(`/activacion/solicitudes/${s.id}/aprobar`);
    expect(c(otra).error.codigo).toBe('TRANSICION_INVALIDA');
  });

  it('RN-ACT-10: rechazar avisa a la persona por correo con el motivo', async () => {
    const e = await escenario();
    const s = await solicitud(e);
    const r = await como(e.admin).post(`/activacion/solicitudes/${s.id}/rechazar`, {
      motivo: 'No trabaja en la obra',
    });
    expect(c(r)).toMatchObject({ estado: 'rechazada' });
    await esperarCola();
    const envio = await bd.envioMensaje.findFirst({
      where: { destino: s.correo, plantilla: { clave: 'solicitud_rechazada' } },
    });
    expect(envio?.canal).toBe('correo');
  });

  it('CP-ACT-22: el supervisor sin habilitar recibe 403; habilitado aprueba su sede y la otra responde 404', async () => {
    const e = await escenario();
    const lima = await solicitud(e);
    const sur = await solicitud(e, { sede: e.otraSedeId });
    const sinHabilitar = como(await supervisor(e, e.sedeId));
    expect((await sinHabilitar.post(`/activacion/solicitudes/${lima.id}/aprobar`)).status).toBe(
      403,
    );
    const habilitado = como(await supervisor(e, e.sedeId, true));
    expect(c(await habilitado.get('/activacion/solicitudes')).puede_resolver).toBe(true);
    expect((await habilitado.post(`/activacion/solicitudes/${sur.id}/aprobar`)).status).toBe(404);
    expect((await habilitado.post(`/activacion/solicitudes/${lima.id}/aprobar`)).status).toBe(201);
  });

  it('CP-ACT-31 · RN-ACT-09: un solo recordatorio a las 48 h y a los 7 días vencida (409)', async () => {
    const e = await escenario();
    const reciente = await solicitud(e, { creado: new Date(Date.now() - 50 * 3_600_000) });
    const vieja = await solicitud(e, { creado: new Date(Date.now() - 8 * 86_400_000) });
    const tareas = app.get(ActivacionTareas);
    await tareas.diaria(new Date(), { empresa_ids: [e.empresaId] });
    await tareas.diaria(new Date(), { empresa_ids: [e.empresaId] });
    await esperarCola();
    const recordatorios = await bd.envioMensaje.findMany({
      where: { usuario_id: e.admin, plantilla: { clave: 'solicitud_recordatorio' } },
    });
    expect(recordatorios).toHaveLength(1);
    expect(recordatorios[0]?.canal).toBe('correo');
    expect((await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: vieja.id } })).estado).toBe(
      'vencida',
    );
    expect(
      (await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: reciente.id } })).estado,
    ).toBe('pendiente');
    const r = await como(e.admin).post(`/activacion/solicitudes/${vieja.id}/aprobar`);
    expect(r.status).toBe(409);
    expect(c(r).error.codigo).toBe('TRANSICION_INVALIDA');
  });

  it('RN-ACT-09: aprobar una pendiente de más de 7 días antes del job la vence (409)', async () => {
    const e = await escenario();
    const vieja = await solicitud(e, { creado: new Date(Date.now() - 8 * 86_400_000) });
    const r = await como(e.admin).post(`/activacion/solicitudes/${vieja.id}/aprobar`);
    expect(c(r).error.codigo).toBe('TRANSICION_INVALIDA');
    expect((await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: vieja.id } })).estado).toBe(
      'vencida',
    );
  });

  it('CP-ACT-32 · RN-ACT-14: el sello se pierde al séptimo día bajo el 80 % y vuelve al recuperarse', async () => {
    const e = await escenario();
    for (let i = 0; i < 4; i += 1) await trabajador(e, { estado: 'activo' });
    const nuevo = await trabajador(e);
    await bd.selloCumplimiento.create({
      data: {
        empresa_id: e.empresaId,
        poliza_id: e.polizaId,
        estado: 'otorgado',
        pct_activacion: 80,
        otorgado_en: dias(-20),
        dias_bajo_umbral: 0,
        ultimo_calculo: dias(-1),
        creado_en: dias(-20),
      },
    });
    const tareas = app.get(ActivacionTareas);
    // 4 de 5 = 80 %; con un sexto sin activar, 4 de 6 = 67 %.
    await trabajador(e);
    for (let d = 1; d <= 6; d += 1) {
      await tareas.diaria(new Date(dias(d).getTime() + 7 * 3_600_000), {
        empresa_ids: [e.empresaId],
      });
    }
    const seis = await bd.selloCumplimiento.findFirstOrThrow({
      where: { empresa_id: e.empresaId },
    });
    expect(seis).toMatchObject({ estado: 'otorgado', dias_bajo_umbral: 6 });
    // Una segunda corrida el mismo día no suma otro día.
    await tareas.diaria(new Date(dias(6).getTime() + 8 * 3_600_000), {
      empresa_ids: [e.empresaId],
    });
    expect(
      (await bd.selloCumplimiento.findFirstOrThrow({ where: { empresa_id: e.empresaId } }))
        .dias_bajo_umbral,
    ).toBe(6);
    await tareas.diaria(new Date(dias(7).getTime() + 7 * 3_600_000), {
      empresa_ids: [e.empresaId],
    });
    expect(
      (await bd.selloCumplimiento.findFirstOrThrow({ where: { empresa_id: e.empresaId } })).estado,
    ).toBe('perdido');
    const ahora = new Date(dias(7).getTime() + 9 * 3_600_000);
    const datos = await app
      .get(BaseDatosToken)
      .conSistema((tx) =>
        datosCumplimiento(tx, { empresaId: e.empresaId, sedes: null }, e.admin, ahora),
      );
    expect(datos.sello).toBeNull();
    // Al volver al 80 % vuelve a otorgado.
    await bd.usuario.update({ where: { id: nuevo.id }, data: { estado: 'activo' } });
    await bd.planillaTrabajador.updateMany({
      where: { poliza_id: e.polizaId, usuario: { estado: 'pre_matriculado' } },
      data: { baja_en: dias(0) },
    });
    await tareas.diaria(new Date(dias(8).getTime() + 7 * 3_600_000), {
      empresa_ids: [e.empresaId],
    });
    expect(
      (await bd.selloCumplimiento.findFirstOrThrow({ where: { empresa_id: e.empresaId } })).estado,
    ).toBe('otorgado');
  });

  it('CP-ACT-33 · CP-ACT-16 · RN-ACT-15: el lunes cada admin recibe su avance con el mensaje para reenviar, solo por correo', async () => {
    const e = await escenario();
    for (let i = 0; i < 3; i += 1) await trabajador(e, { estado: 'activo' });
    await trabajador(e);
    const tareas = app.get(ActivacionTareas);
    const espia = vi.spyOn(app.get(Notificaciones), 'enviar');
    const lunes = new Date('2026-12-14T13:00:00Z');
    await tareas.seguimiento(lunes, { empresa_ids: [e.empresaId] });
    const pedido = espia.mock.calls.find((x) => x[0].plantilla === 'activacion_seguimiento')?.[0];
    espia.mockRestore();
    await tareas.seguimiento(lunes, { empresa_ids: [e.empresaId] });
    const envios = await bd.envioMensaje.findMany({
      where: { usuario_id: e.admin, plantilla: { clave: 'activacion_seguimiento' } },
    });
    expect(envios).toHaveLength(1);
    expect(envios[0]?.canal).toBe('correo');
    const variables = pedido?.variables as Record<string, string>;
    expect(pedido?.origen).toBe('aviso');
    expect(variables).toMatchObject({ activados: '3', total: '4', porcentaje: '75', faltan: '1' });
    expect(variables.mensaje).toContain('todavía faltan 1 compañero');
    expect(variables.mensaje?.startsWith('Faltan 1.')).toBe(true);
    expect(await bd.envioMensaje.count({ where: { usuario_id: e.admin, canal: 'whatsapp' } })).toBe(
      0,
    );
  });

  it('CP-ACT-34 · RN-ACT-14: el reporte trae cada charla y marca «Sin lista firmada»', async () => {
    const e = await escenario();
    const a = await trabajador(e, { estado: 'activo' });
    const b = await trabajador(e);
    const maria = como(e.admin);
    const nueva = async (tema: string) =>
      c(
        await maria.post('/charlas', {
          curso_id: e.cursoBaseId,
          fecha: new Date().toISOString(),
          duracion_min: 45,
          tipo: 'capacitacion',
          tema,
          capacitador: 'Carlos Huamán',
          asistentes: [
            { tipo_documento: 'dni', nro_documento: a.dni },
            { tipo_documento: 'dni', nro_documento: b.dni },
          ],
        }),
      ).id as string;
    const conLista = await nueva('Uso de arnés');
    const sinLista = await nueva('Orden y limpieza');
    const pdf = Buffer.from('%PDF-1.4\n%prueba\n');
    const subida = await request(servidor)
      .post(`/v1/charlas/${conLista}/lista-firmada`)
      .set(CABECERA_USUARIO_PRUEBA, e.admin)
      .attach('archivo', pdf, 'lista.pdf');
    expect(subida.status).toBe(201);
    const falsa = await request(servidor)
      .post(`/v1/charlas/${sinLista}/lista-firmada`)
      .set(CABECERA_USUARIO_PRUEBA, e.admin)
      .attach('archivo', Buffer.from('hola'), 'lista.pdf');
    expect(falsa.status).toBe(422);
    await maria.post(`/charlas/${conLista}/cerrar`);
    await maria.post(`/charlas/${sinLista}/cerrar`);
    const datos = await app
      .get(BaseDatosToken)
      .conSistema((tx) =>
        datosCumplimiento(tx, { empresaId: e.empresaId, sedes: null }, e.admin, new Date()),
      );
    const arnes = datos.registros.find((r) => r.tema === 'Uso de arnés');
    expect(arnes).toMatchObject({
      tipo: 'capacitacion',
      horas: '0.75 h',
      capacitador: 'Carlos Huamán',
      lista_firmada: true,
    });
    expect(arnes?.responsable).toContain('María');
    expect(arnes?.asistentes.map((x) => x.documento).sort()).toEqual([a.dni, b.dni].sort());
    expect(datos.registros.find((r) => r.tema === 'Orden y limpieza')?.lista_firmada).toBe(false);
    const { textos } = await pdfCumplimiento(datos);
    expect(textos).toContain(SIN_LISTA_FIRMADA);
    expect(textos.join(' ')).toContain(ACLARACION_SELLO.slice(0, 40));

    const r = await maria.get('/reportes/cumplimiento-sunafil?formato=pdf');
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('application/pdf');
    const x = await maria
      .get('/reportes/cumplimiento-sunafil?formato=xlsx')
      .buffer(true)
      .parse((res, fin) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => {
          fin(null, Buffer.concat(partes));
        });
      });
    expect(x.status).toBe(200);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(new Uint8Array(x.body as Buffer).buffer);
    const filas: string[] = [];
    libro.getWorksheet('Registro')?.eachRow((f) => filas.push(f.getCell(8).text));
    expect(filas).toContain(SIN_LISTA_FIRMADA);
    expect(
      await bd.registroAuditoria.count({
        where: { accion: 'reporte.cumplimiento', entidad_id: e.empresaId },
      }),
    ).toBe(2);
  });

  it('RN-ACT-16: el kit trae el mensaje, el enlace y el QR; el afiche es un PDF', async () => {
    const e = await escenario();
    const maria = como(e.admin);
    const kit = c(await maria.get('/activacion/kit'));
    expect(kit.enlace).toContain('?o=enlace_empresa');
    expect(kit.mensaje).toContain(kit.enlace as string);
    expect(kit.qr_svg).toContain('<svg');
    const afiche = await maria.get('/activacion/kit?formato=afiche');
    expect(afiche.status).toBe(200);
    expect(afiche.headers['content-type']).toContain('application/pdf');
  });

  it('RN-ACT-16 · M6 (P-150): ?formato=qr devuelve el PNG del QR de la constancia SCTR', async () => {
    const e = await escenario();
    const qr = await como(e.admin)
      .get('/activacion/kit?formato=qr')
      .buffer(true)
      .parse((res, fin) => {
        const partes: Buffer[] = [];
        res.on('data', (p: Buffer) => partes.push(p));
        res.on('end', () => {
          fin(null, Buffer.concat(partes));
        });
      });
    expect(qr.status).toBe(200);
    expect(qr.headers['content-type']).toContain('image/png');
    expect((qr.body as Buffer).subarray(1, 4).toString('latin1')).toBe('PNG');
  });

  it('RN-ACT-12 · 08 · M6 (P-150): quitar responde 204; la charla cerrada no se edita (409) y solo la abierta se anula', async () => {
    const e = await escenario();
    const juan = await trabajador(e);
    const pedro = await trabajador(e);
    // CE de la planilla (decisión #39).
    const ce = `00${String(randomInt(1_000_000, 9_999_999))}`;
    const extranjero = await bd.usuario.create({
      data: {
        empresa_id: e.empresaId,
        sede_id: e.sedeId,
        tipo_documento: 'ce',
        nro_documento: ce,
        nombres: 'Luis Alberto',
        apellido_paterno: 'Gómez',
        estado: 'pre_matriculado',
        origen: 'emifast',
        debe_cambiar_password: false,
      },
    });
    await bd.planillaTrabajador.create({
      data: { poliza_id: e.polizaId, usuario_id: extranjero.id, alta_en: dias(-30) },
    });
    const maria = como(e.admin);
    const nueva = async () =>
      c(
        await maria.post('/charlas', {
          curso_id: e.cursoBaseId,
          fecha: new Date().toISOString(),
          duracion_min: 45,
          tipo: 'induccion',
          tema: 'Inducción SST',
          capacitador: 'Rosa Díaz',
        }),
      ).id as string;
    const quitar = (id: string, tipo: string, nro: string) =>
      maria.delete(`/charlas/${id}/asistentes?tipo_documento=${tipo}&nro_documento=${nro}`);
    const agregar = (id: string, tipo: string, nro: string) =>
      maria.post(`/charlas/${id}/asistentes`, { tipo_documento: tipo, nro_documento: nro });
    const transicionInvalida = (r: request.Response) => {
      expect(r.status).toBe(409);
      expect(c(r).error.codigo).toBe('TRANSICION_INVALIDA');
    };

    const id = await nueva();
    expect((await agregar(id, 'dni', juan.dni)).status).toBe(201);
    expect((await agregar(id, 'dni', pedro.dni)).status).toBe(201);
    const conCe = await agregar(id, 'ce', ce);
    expect(conCe.status).toBe(201);
    expect((c(conCe).asistentes as { usuario_id: string }[]).map((a) => a.usuario_id)).toContain(
      extranjero.id,
    );
    const quitado = await quitar(id, 'dni', pedro.dni);
    expect(quitado.status).toBe(204);
    expect(quitado.text).toBe('');
    expect((await quitar(id, 'dni', pedro.dni)).status).toBe(404);
    expect((c(await maria.get(`/charlas/${id}`)).asistentes as unknown[]).length).toBe(2);
    expect((await maria.post(`/charlas/${id}/cerrar`)).status).toBe(201);

    // Cerrada: agregar, quitar, anular y volver a cerrar responden 409 TRANSICION_INVALIDA.
    transicionInvalida(await agregar(id, 'dni', pedro.dni));
    transicionInvalida(await quitar(id, 'dni', juan.dni));
    transicionInvalida(await maria.post(`/charlas/${id}/anular`));
    transicionInvalida(await maria.post(`/charlas/${id}/cerrar`));
    expect((c(await maria.get(`/charlas/${id}`)).asistentes as unknown[]).length).toBe(2);

    // Abierta → anulada, auditado; después nada más.
    const otra = await nueva();
    expect((await agregar(otra, 'dni', pedro.dni)).status).toBe(201);
    const anulada = await maria.post(`/charlas/${otra}/anular`);
    expect(anulada.status).toBe(201);
    expect(c(anulada).estado).toBe('anulada');
    expect(
      await bd.registroAuditoria.count({ where: { accion: 'charla.anular', entidad_id: otra } }),
    ).toBe(1);
    transicionInvalida(await maria.post(`/charlas/${otra}/anular`));
    transicionInvalida(await maria.post(`/charlas/${otra}/cerrar`));
    transicionInvalida(await agregar(otra, 'dni', juan.dni));
    transicionInvalida(
      await request(servidor)
        .post(`/v1/charlas/${otra}/lista-firmada`)
        .set(CABECERA_USUARIO_PRUEBA, e.admin)
        .attach('archivo', Buffer.from('%PDF-1.4\n%prueba\n'), 'lista.pdf'),
    );
    // La anulada no cuenta para la activación de Pedro (RN-ACT-13).
    const fila = (
      c(await maria.get('/activacion/trabajadores')).datos as {
        usuario_id: string;
        estado: string;
      }[]
    ).find((t) => t.usuario_id === pedro.id);
    expect(fila?.estado).toBe('sin_activar');
    // GET /charlas trae las cerradas y anuladas para la pantalla (P-119).
    const todas = c(await maria.get('/charlas')) as unknown as { id: string; estado: string }[];
    expect(
      todas
        .filter((x) => [id, otra].includes(x.id))
        .map((x) => x.estado)
        .sort(),
    ).toEqual(['anulada', 'cerrada']);
    // Otra empresa no anula ni quita (RN-SEG-08).
    const intrusa = como((await escenario()).admin);
    expect((await intrusa.post(`/charlas/${id}/anular`)).status).toBe(404);
    expect(
      (
        await intrusa.delete(
          `/charlas/${id}/asistentes?tipo_documento=dni&nro_documento=${juan.dni}`,
        )
      ).status,
    ).toBe(404);
  });

  it('CP-ACT-33 · RN-ACT-15 · M6 · B3 (P-150): al 100 % el correo del lunes dice «¡Todo tu equipo está activado!» sin «Faltan 0»', async () => {
    const e = await escenario();
    for (let i = 0; i < 2; i += 1) await trabajador(e, { estado: 'activo' });
    const tareas = app.get(ActivacionTareas);
    const espia = vi.spyOn(app.get(Notificaciones), 'enviar');
    await tareas.seguimiento(new Date('2026-12-14T13:00:00Z'), { empresa_ids: [e.empresaId] });
    const pedido = espia.mock.calls.find((x) => x[0].plantilla === 'activacion_seguimiento')?.[0];
    espia.mockRestore();
    const variables = pedido?.variables as Record<string, string>;
    expect(variables).toMatchObject({ activados: '2', total: '2', porcentaje: '100' });
    expect(variables.mensaje).toBe('¡Todo tu equipo está activado!');
    const plantilla = await bd.plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'activacion_seguimiento', canal: 'correo' } },
    });
    expect(plantilla.cuerpo).not.toContain('Faltan');
    const envio = await bd.envioMensaje.findFirst({
      where: { usuario_id: e.admin, plantilla: { clave: 'activacion_seguimiento' } },
    });
    expect(envio?.canal).toBe('correo');
  });

  it('RN-ACT-15: reenviar enlace devuelve el enlace y lo envía por correo; al activo, 409', async () => {
    const e = await escenario();
    const conCorreo = await trabajador(e, { email: `juan.${letras(5).toLowerCase()}@correo.pe` });
    const activo = await trabajador(e, { estado: 'activo' });
    const maria = como(e.admin);
    const r = await maria.post(`/activacion/trabajadores/${conCorreo.id}/reenviar-enlace`);
    expect(r.status).toBe(201);
    expect(c(r).enlace).toContain('?o=enlace_empresa');
    expect(c(r).enviado_a).toMatch(/^ju•••@correo\.pe$/);
    await esperarCola();
    const envio = await bd.envioMensaje.findFirst({
      where: { usuario_id: conCorreo.id, plantilla: { clave: 'activacion_enlace' } },
    });
    expect(envio?.canal).toBe('correo');
    expect((await maria.post(`/activacion/trabajadores/${activo.id}/reenviar-enlace`)).status).toBe(
      409,
    );
  });

  it('RN-SEG-08: otra empresa no ve ni toca la activación ajena; AA y SA eligen la empresa', async () => {
    const e = await escenario();
    const otra = await escenario();
    const juan = await trabajador(e);
    const s = await solicitud(e);
    const intrusa = como(otra.admin);
    expect((await intrusa.get(`/activacion/resumen?empresa_id=${e.empresaId}`)).status).toBe(404);
    expect((await intrusa.post(`/activacion/trabajadores/${juan.id}/reenviar-enlace`)).status).toBe(
      404,
    );
    expect((await intrusa.post(`/activacion/solicitudes/${s.id}/aprobar`)).status).toBe(404);
    expect(
      (await intrusa.get(`/reportes/cumplimiento-sunafil?empresa_id=${e.empresaId}`)).status,
    ).toBe(404);
    const resumenPropio = c(await intrusa.get('/activacion/resumen'));
    expect(resumenPropio.empresa_id).toBe(otra.empresaId);
    const aa = await crearCuenta(bd, {
      empresaId: null,
      aseguradoraId: e.aseguradoraId,
      rol: 'admin_aseguradora',
    });
    const comoAa = como(aa.id);
    const sinEmpresa = await comoAa.get('/activacion/resumen');
    expect(sinEmpresa.status).toBe(422);
    expect(c(sinEmpresa).error.mensaje).toBe(MENSAJES_PANEL.elegirEmpresa);
    expect((await comoAa.get(`/activacion/resumen?empresa_id=${e.empresaId}`)).status).toBe(200);
    expect((await comoAa.get(`/activacion/resumen?empresa_id=${otra.empresaId}`)).status).toBe(404);
    // El trabajador no tiene acceso al panel.
    const t = await crearCuenta(bd, { empresaId: e.empresaId, rol: 'trabajador' });
    expect((await como(t.id).get('/activacion/resumen')).status).toBe(403);
    expect((await como(t.id).post('/charlas', {})).status).toBe(403);
  });
});
