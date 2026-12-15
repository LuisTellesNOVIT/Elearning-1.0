import 'reflect-metadata';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { fechaLimiteRuta, rucValido } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import {
  type OpcionesEncolado,
  type Procesador,
  SERVICIO_COLAS,
  type ServicioColas,
} from '../src/infraestructura/colas/servicio-colas.js';
import {
  CLIENTE_EMIFAST,
  type ClienteEmifastLocal,
} from '../src/integraciones/emifast/cliente-emifast.js';
import { TEMA_LOTES_EMIFAST } from '../src/integraciones/emifast/lotes-emifast.service.js';
import { SincronizacionEmifastService } from '../src/integraciones/emifast/sincronizacion-emifast.service.js';
import { firmarCuerpo } from '../src/integraciones/emifast/token-emifast.js';
import { guardarSecretos } from '../src/integraciones/secretos-integracion.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import {
  ACCION_MATRICULA_RUTA,
  MatriculaRutasService,
} from '../src/rutas/matricula-rutas.service.js';
import { CIFRADO_SECRETOS, type CifradoSecretos } from '../src/seguridad/cifrado-secretos.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import { clienteDuenio, crearCuenta, crearEmpresa, URL_PRUEBAS } from './datos-acceso.js';
import {
  autorizacion,
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// HU-E01 (#76) contra PostgreSQL real, con la API conectada como novit_api (#142): token
// client_credentials, empresas, planilla, bajas, enlace de activación, cumplimiento, retorno y
// «Sincronizar ahora» (RN-INT-10 a RN-INT-20, RN-ACT-01, RN-ACT-02, RN-ACT-16; CP-EMI-01 a 21 salvo
// 14, CP-ACT-01). Cada prueba usa su propia aseguradora con su integración Emifast.

type Servidor = Parameters<typeof request>[0];

interface Trabajo {
  tema: string;
  carga: unknown;
  opciones: OpcionesEncolado;
}

/** Cola que no entrega sola: la prueba procesa los lotes cuando quiere. */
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

  async procesarLotes(): Promise<void> {
    const trabajos = this.pendientes.filter((t) => t.tema === TEMA_LOTES_EMIFAST);
    this.pendientes = this.pendientes.filter((t) => !trabajos.includes(t));
    for (const t of trabajos) {
      await this.procesadores.get(t.tema)?.(t.carga, { id: 'manual', tema: t.tema, intento: 1 });
    }
  }
}

const CLAVE_CIFRADO = randomBytes(32).toString('base64');
const lima = (fecha: string, hora: string) => new Date(`${fecha}T${hora}:00-05:00`);

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let cola: ColaManual;
let cliente: ClienteEmifastLocal;
let reloj = lima('2026-12-14', '10:00');
let soltar: () => Promise<void> = () => Promise.resolve();

/** RUC válido (RN-ORG-01) que no choca con otras pruebas. */
function rucAleatorio(): string {
  for (;;) {
    const base = `20${String(randomInt(10_000_000, 99_999_999))}`;
    for (let d = 0; d <= 9; d += 1) {
      const ruc = `${base}${String(d)}`;
      if (ruc.length === 11 && rucValido(ruc)) return ruc;
    }
  }
}
const dni = () => String(randomInt(10_000_000, 99_999_999));
const numeroPoliza = () => `SCTR-T-${randomUUID().slice(0, 12)}`;

interface Emifast {
  aseguradoraId: string;
  integracionId: string;
  clientId: string;
  secreto: string;
  token: string;
  categoria: string;
  cursoBase: string;
}

/** Aseguradora nueva con su Emifast conectado (y su curso base), y un token vigente. */
async function prepararEmifast(opciones: { webhook?: string } = {}): Promise<Emifast> {
  const { aseguradoraId, empresaId } = await crearEmpresa(bd, 'Empresa Semilla S.A.C.');
  const categoria = await crearCategoria(bd, 'SST');
  const base = await crearCurso(bd, {
    categoria,
    titulo: `Inducción SST ${randomUUID().slice(0, 6)}`,
    obligatorio: true,
  });
  await bd.aseguradora.update({ where: { id: aseguradoraId }, data: { curso_base_id: base.id } });
  await bd.empresa.update({ where: { id: empresaId }, data: { estado: 'suspendida' } });
  const clientId = `emifast-${randomUUID().slice(0, 8)}`;
  const secreto = randomBytes(24).toString('base64url');
  const integracion = await bd.integracion.create({
    data: {
      tipo: 'emifast',
      aseguradora_id: aseguradoraId,
      activa: true,
      estado: 'conectada',
      config: {
        url_base: 'https://api.emifast.test/v1',
        client_id: clientId,
        webhook_url: opciones.webhook ?? 'https://retorno.emifast.test/novit',
        hora_retorno: '23:59',
      },
      secretos_cifrados: new Uint8Array(0),
    },
  });
  const cifrado = app.get<CifradoSecretos>(CIFRADO_SECRETOS);
  await bd.integracion.update({
    where: { id: integracion.id },
    data: {
      secretos_cifrados: guardarSecretos(
        cifrado,
        integracion.id,
        { valores: { client_secret: secreto }, anteriores: {} },
        reloj,
      ) as Uint8Array<ArrayBuffer>,
    },
  });
  const r = await request(servidor)
    .post('/v1/oauth/token')
    .send({ grant_type: 'client_credentials', client_id: clientId, client_secret: secreto })
    .expect(200);
  return {
    aseguradoraId,
    integracionId: integracion.id,
    clientId,
    secreto,
    token: (r.body as { access_token: string }).access_token,
    categoria,
    cursoBase: base.id,
  };
}

/** Llamada firmada a la API de Emifast. */
function llamar(
  e: Emifast,
  metodo: 'get' | 'put' | 'post',
  ruta: string,
  cuerpo?: object,
  opciones: { clave?: string | null; firma?: string; token?: string } = {},
) {
  const texto = cuerpo === undefined ? '' : JSON.stringify(cuerpo);
  let r = request(servidor)
    [metodo](`/v1/emifast${ruta}`)
    .set('Authorization', `Bearer ${opciones.token ?? e.token}`);
  if (metodo !== 'get') {
    r = r
      .set('Content-Type', 'application/json')
      .set('X-Firma', opciones.firma ?? firmarCuerpo(e.secreto, texto));
    if (opciones.clave !== null) r = r.set('Idempotency-Key', opciones.clave ?? randomUUID());
    return r.send(texto);
  }
  return r;
}

const empresaNueva = (_ruc: string, poliza: string, admin?: object) => ({
  razon_social: 'Empresa Andina S.A.C.',
  rubro: 'mineria',
  emifast_id: `EMP-${randomUUID().slice(0, 6)}`,
  poliza_sctr: { numero: poliza, vigencia_desde: '2026-01-01', vigencia_hasta: '2026-12-31' },
  admin: admin ?? {
    nro_documento: dni(),
    nombres: 'María',
    apellido_paterno: 'Fuentes',
    apellido_materno: 'Ríos',
    email: `maria.${randomUUID().slice(0, 6)}@andina.test`,
  },
  sedes: ['Planta Lima', 'Unidad Minera Sur'],
});

/** Crea la empresa por la API y devuelve su id, su RUC y su póliza. */
async function empresaEmifast(e: Emifast, admin?: object) {
  const ruc = rucAleatorio();
  const poliza = numeroPoliza();
  const r = await llamar(e, 'put', `/empresas/${ruc}`, empresaNueva(ruc, poliza, admin)).expect(
    200,
  );
  return { ruc, poliza, empresaId: (r.body as { empresa_id: string }).empresa_id };
}

const trabajador = (extra: object = {}) => ({
  nro_documento: dni(),
  nombres: 'Norma',
  apellido_paterno: 'Quispe',
  apellido_materno: 'Huamán',
  ...extra,
});

async function enviarPlanilla(e: Emifast, ruc: string, poliza: string, filas: object[]) {
  const r = await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, {
    poliza_numero: poliza,
    trabajadores: filas,
  }).expect(202);
  await cola.procesarLotes();
  return (r.body as { lote_id: string }).lote_id;
}

interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string }[] };
}
const errorDe = (r: request.Response) => (r.body as CuerpoError).error;

const usuarioPorDni = (empresaId: string, nro: string) =>
  bd.usuario.findFirstOrThrow({
    where: { empresa_id: empresaId, nro_documento: nro },
    include: { roles: { include: { rol: true } }, matriculas: { include: { curso: true } } },
  });

const envios = (plantilla: string, usuarioId?: string) =>
  bd.envioMensaje.findMany({
    where: { plantilla: { clave: plantilla }, ...(usuarioId ? { usuario_id: usuarioId } : {}) },
    include: { plantilla: true },
  });

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    SECRETOS_CLAVE_CIFRADO: CLAVE_CIFRADO,
    EMIFAST_DRIVER: 'local',
    EMIFAST_LOCAL_DIRECTORIO: directorioTemporal('emifast'),
  });
  cola = new ColaManual();
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(SERVICIO_COLAS)
    .useValue(cola)
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue({ ahora: () => reloj })
    .compile();
  app = modulo.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  cliente = app.get<ClienteEmifastLocal>(CLIENTE_EMIFAST);
}, 900_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

beforeEach(() => {
  reloj = lima('2026-12-14', '10:00');
  cola.pendientes = [];
  cliente.enviados.length = 0;
});

describe('RN-INT-17 · CP-EMI-18: credenciales y token de Emifast', () => {
  it('CP-EMI-18: secreto incorrecto, client_id inexistente, token vencido y token de superadmin responden 401 sin revelar nada', async () => {
    const e = await prepararEmifast();
    const malo = await request(servidor)
      .post('/v1/oauth/token')
      .send({ grant_type: 'client_credentials', client_id: e.clientId, client_secret: 'otro' })
      .expect(401);
    const inexistente = await request(servidor)
      .post('/v1/oauth/token')
      .send({ grant_type: 'client_credentials', client_id: 'no-existe', client_secret: 'otro' })
      .expect(401);
    expect(errorDe(malo)).toEqual(errorDe(inexistente));
    expect(errorDe(malo).mensaje).toBe('Las credenciales de Emifast no son válidas.');

    // También con Authorization: Basic y cuerpo de formulario.
    const basic = await request(servidor)
      .post('/v1/oauth/token')
      .set('Authorization', `Basic ${Buffer.from(`${e.clientId}:${e.secreto}`).toString('base64')}`)
      .type('form')
      .send({ grant_type: 'client_credentials' })
      .expect(200);
    expect(basic.body).toMatchObject({
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'emifast:write',
    });

    const ruc = rucAleatorio();
    reloj = new Date(reloj.getTime() + 61 * 60_000);
    const vencido = await llamar(e, 'put', `/empresas/${ruc}`, empresaNueva(ruc, numeroPoliza()));
    expect(vencido.status).toBe(401);

    const superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
    const conUsuario = await llamar(
      e,
      'put',
      `/empresas/${ruc}`,
      empresaNueva(ruc, numeroPoliza()),
      {
        token: autorizacion({
          usuario_id: superadmin.id,
          empresa_id: null,
          aseguradora_id: null,
          roles: [{ clave: 'superadmin', sede_id: null, aprueba_activacion: false }],
        }).authorization.slice(7),
      },
    );
    expect(conUsuario.status).toBe(401);
    expect(await bd.empresa.count({ where: { ruc } })).toBe(0);
  });

  it('CP-EMI-05: un cuerpo alterado después de firmar responde 401 y no crea nada', async () => {
    const e = await prepararEmifast();
    const ruc = rucAleatorio();
    const cuerpo = empresaNueva(ruc, numeroPoliza());
    const firma = firmarCuerpo(e.secreto, JSON.stringify({ ...cuerpo, razon_social: 'Otra' }));
    const r = await llamar(e, 'put', `/empresas/${ruc}`, cuerpo, { firma }).expect(401);
    expect(errorDe(r).mensaje).toBe('La firma X-Firma no corresponde al cuerpo enviado.');
    expect(await bd.empresa.count({ where: { ruc } })).toBe(0);
    expect(await bd.loteEmifast.count({ where: { integracion_id: e.integracionId } })).toBe(0);
  });

  it('una integración desactivada corta el acceso con su token vigente', async () => {
    const e = await prepararEmifast();
    await bd.integracion.update({ where: { id: e.integracionId }, data: { activa: false } });
    await llamar(e, 'get', '/lotes/00000000-0000-4000-8000-000000000000').expect(401);
  });

  it('RN-INT-17: los envíos que crean un lote exigen Idempotency-Key', async () => {
    const e = await prepararEmifast();
    const ruc = rucAleatorio();
    await llamar(e, 'put', `/empresas/${ruc}`, empresaNueva(ruc, numeroPoliza()), {
      clave: null,
    }).expect(422);
  });
});

describe('RN-INT-10 · RN-ORG-08 · RN-ACT-16: empresas', () => {
  it('CP-EMI-01 y CP-EMI-20: crea la empresa de origen emifast con su póliza, enlace, admin invitado y Kit de arranque por correo', async () => {
    const e = await prepararEmifast();
    const ruc = rucAleatorio();
    const poliza = numeroPoliza();
    const r = await llamar(e, 'put', `/empresas/${ruc}`, empresaNueva(ruc, poliza)).expect(200);
    expect(r.body).toMatchObject({ creada: true });
    expect((r.body as { admin?: unknown }).admin).toBeUndefined();
    const empresa = await bd.empresa.findUniqueOrThrow({
      where: { ruc },
      include: { sedes: true, polizas: true, enlace_activacion: true },
    });
    expect(empresa).toMatchObject({
      origen: 'emifast',
      estado: 'activa',
      aseguradora_id: e.aseguradoraId,
    });
    expect(empresa.sedes.map((s) => s.nombre).sort()).toEqual(['Planta Lima', 'Unidad Minera Sur']);
    expect(empresa.polizas[0]).toMatchObject({ numero: poliza, estado: 'vigente' });
    expect(empresa.enlace_activacion?.codigo).toMatch(/^ANDINA/);
    const admin = await bd.usuario.findFirstOrThrow({
      where: { empresa_id: empresa.id, roles: { some: { rol: { clave: 'admin_empresa' } } } },
    });
    expect(admin).toMatchObject({ estado: 'invitado', origen: 'emifast', nombres: 'María' });
    expect(await envios('invitacion', admin.id)).toHaveLength(1);
    const kit = await envios('kit_arranque', admin.id);
    expect(kit).toHaveLength(1);
    expect(kit.every((k) => k.canal === 'correo')).toBe(true);

    // Reintento con la misma clave: la misma respuesta, sin duplicar nada (RN-INT-17).
    const clave = randomUUID();
    const cuerpo = { ...empresaNueva(ruc, poliza), razon_social: 'Empresa Andina S.A.C.' };
    const a = await llamar(e, 'put', `/empresas/${ruc}`, cuerpo, { clave }).expect(200);
    const b = await llamar(e, 'put', `/empresas/${ruc}`, cuerpo, { clave }).expect(200);
    expect(a.body).toEqual(b.body);
    expect(a.body).toMatchObject({ creada: false });
    // CP-EMI-20: la empresa con admin conserva su admin; no se crea otro.
    expect(
      await bd.usuario.count({
        where: { empresa_id: empresa.id, roles: { some: { rol: { clave: 'admin_empresa' } } } },
      }),
    ).toBe(1);
    const otra = await llamar(
      e,
      'put',
      `/empresas/${ruc}`,
      { ...cuerpo, rubro: 'industria' },
      { clave },
    );
    expect(otra.status).toBe(409);
    expect(errorDe(otra).mensaje).toBe('Esa Idempotency-Key ya se usó en otro envío.');

    // CP-EMI-20: renovación sin hueco: el enlace no cambia y no se reenvía el Kit.
    const renovada = numeroPoliza();
    await llamar(e, 'put', `/empresas/${ruc}`, {
      ...cuerpo,
      poliza_sctr: { numero: renovada, vigencia_desde: '2027-01-01', vigencia_hasta: '2027-12-31' },
    }).expect(200);
    const despues = await bd.enlaceActivacion.findUniqueOrThrow({
      where: { empresa_id: empresa.id },
      include: { poliza: true },
    });
    expect(despues.codigo).toBe(empresa.enlace_activacion?.codigo);
    expect(despues.poliza.numero).toBe(renovada);
    expect(await envios('kit_arranque', admin.id)).toHaveLength(1);
  });

  it('RN-ORG-01: un RUC inválido responde 422 y uno de otra aseguradora 409', async () => {
    const e = await prepararEmifast();
    const r = await llamar(e, 'put', '/empresas/20512345672', empresaNueva('x', numeroPoliza()));
    expect(r.status).toBe(422);
    const otra = await prepararEmifast();
    const { ruc } = await empresaEmifast(otra);
    const choque = await llamar(e, 'put', `/empresas/${ruc}`, empresaNueva(ruc, numeroPoliza()));
    expect(choque.status).toBe(409);
    expect(errorDe(choque).mensaje).toBe('Ya existe una empresa con ese RUC.');
  });

  it('P-122: sin correo del admin la empresa se crea sin admin, la respuesta lo dice y se avisa a la aseguradora', async () => {
    const e = await prepararEmifast();
    const adminAseguradora = await crearCuenta(bd, {
      empresaId: null,
      aseguradoraId: e.aseguradoraId,
      rol: 'admin_aseguradora',
    });
    const ruc = rucAleatorio();
    const r = await llamar(
      e,
      'put',
      `/empresas/${ruc}`,
      empresaNueva(ruc, numeroPoliza(), {
        nro_documento: dni(),
        nombres: 'María',
        apellido_paterno: 'Fuentes',
      }),
    ).expect(200);
    expect(r.body).toMatchObject({ creada: true, admin: { codigo: 'CORREO_REQUERIDO' } });
    expect(await envios('empresa_sin_admin', adminAseguradora.id)).toHaveLength(1);
  });

  it('RN-ORG-03: no reactiva una empresa suspendida', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    await bd.empresa.update({ where: { id: empresaId }, data: { estado: 'suspendida' } });
    await llamar(e, 'put', `/empresas/${ruc}`, empresaNueva(ruc, poliza)).expect(200);
    expect((await bd.empresa.findUniqueOrThrow({ where: { id: empresaId } })).estado).toBe(
      'suspendida',
    );
  });
});

describe('RN-INT-11 · RN-ACT-01 · RN-INT-19: planilla de trabajadores', () => {
  it('CP-ACT-01 y CP-EMI-02: con DNI y nombres quedan pre_matriculado, en la planilla y matriculados, sin invitación', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const sst = await crearCurso(bd, {
      categoria: e.categoria,
      titulo: `SST ${randomUUID().slice(0, 6)}`,
      codigo: `S${randomUUID()
        .slice(0, 5)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, 'Z')}`,
    });
    const alt = await crearCurso(bd, {
      categoria: e.categoria,
      titulo: `Trabajo en altura ${randomUUID().slice(0, 6)}`,
    });
    const ruta = await crearCurso(bd, {
      categoria: e.categoria,
      titulo: `Riesgo eléctrico ${randomUUID().slice(0, 6)}`,
    });
    const puesto = await bd.puesto.create({
      data: {
        empresa_id: empresaId,
        nombre: 'Electricista',
        nivel: 'operativo',
        alto_riesgo: false,
      },
    });
    const r = await bd.ruta.create({
      data: { empresa_id: empresaId, nombre: 'Electricistas', estado: 'activa' },
    });
    await bd.rutaCurso.create({ data: { ruta_id: r.id, curso_id: ruta.id, orden: 1 } });
    await bd.rutaAsignacion.create({
      data: { ruta_id: r.id, tipo: 'puesto', objetivo_id: puesto.id, plazo_dias: 30 },
    });

    const uno = trabajador({ cursos: [sst.codigo, alt.codigo.toLowerCase()] });
    const dos = trabajador({ nombres: 'Luis', puesto: 'electricista' });
    const loteId = await enviarPlanilla(e, ruc, poliza, [uno, dos]);

    const u1 = await usuarioPorDni(empresaId, uno.nro_documento);
    const u2 = await usuarioPorDni(empresaId, dos.nro_documento);
    for (const u of [u1, u2]) {
      expect(u).toMatchObject({ estado: 'pre_matriculado', origen: 'emifast', email: null });
      expect(u.roles.map((x) => x.rol.clave)).toEqual(['trabajador']);
    }
    expect(u1.matriculas.map((m) => m.curso_id).sort()).toEqual(
      [e.cursoBase, sst.id, alt.id].sort(),
    );
    expect(u2.matriculas.map((m) => m.curso_id).sort()).toEqual([e.cursoBase, ruta.id].sort());
    expect(u2.matriculas.find((m) => m.curso_id === ruta.id)).toMatchObject({ origen: 'ruta' });
    expect(u2.puesto_id).toBe(puesto.id);
    const planilla = await bd.planillaTrabajador.findMany({
      where: { poliza: { numero: poliza } },
    });
    expect(planilla).toHaveLength(2);
    expect(
      (await bd.polizaSctr.findUniqueOrThrow({ where: { numero: poliza } })).trabajadores_planilla,
    ).toBe(2);
    expect(await envios('invitacion', u1.id)).toHaveLength(0);

    const lote = await llamar(e, 'get', `/lotes/${loteId}`).expect(200);
    expect(lote.body).toMatchObject({ estado: 'procesado', recibidos: 2, creados: 2, errores: [] });
    // CP-EMI-07: reenviado con [SST] no se crea otra matrícula.
    await enviarPlanilla(e, ruc, poliza, [uno]);
    expect((await usuarioPorDni(empresaId, uno.nro_documento)).matriculas).toHaveLength(3);
  });

  it('CP-EMI-03 y CP-EMI-17: una fila con DNI inválido o sin apellido no detiene el lote y la integración queda requiere_revision', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const bien = trabajador();
    const sinApellido = { nro_documento: dni(), nombres: 'Pedro' };
    const loteId = await enviarPlanilla(e, ruc, poliza, [
      bien,
      trabajador({ nro_documento: '4282888A' }),
      sinApellido,
    ]);
    const lote = await llamar(e, 'get', `/lotes/${loteId}`).expect(200);
    expect(lote.body).toMatchObject({ estado: 'procesado_con_errores', creados: 1 });
    expect((lote.body as { errores: unknown[] }).errores).toEqual([
      {
        fila: 2,
        nro_documento: '4282888A',
        codigo: 'DOCUMENTO_INVALIDO',
        mensaje: 'El DNI debe tener 8 dígitos.',
      },
      {
        fila: 3,
        nro_documento: sinApellido.nro_documento,
        codigo: 'APELLIDO_REQUERIDO',
        mensaje: 'Falta el apellido paterno.',
      },
    ]);
    expect((await usuarioPorDni(empresaId, bien.nro_documento)).estado).toBe('pre_matriculado');
    const i = await bd.integracion.findUniqueOrThrow({ where: { id: e.integracionId } });
    expect(i.estado).toBe('requiere_revision');
    expect(
      await bd.sincronizacionError.count({
        where: { sincronizacion: { integracion_id: e.integracionId }, resuelto: false },
      }),
    ).toBe(2);
  });

  it('CP-EMI-04: el mismo cuerpo con la misma Idempotency-Key devuelve el mismo lote y no duplica', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const cuerpo = { poliza_numero: poliza, trabajadores: [trabajador()] };
    const clave = randomUUID();
    const a = await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, cuerpo, { clave }).expect(
      202,
    );
    await cola.procesarLotes();
    const b = await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, cuerpo, { clave }).expect(
      202,
    );
    expect(b.body).toEqual(a.body);
    expect(cola.pendientes.filter((t) => t.tema === TEMA_LOTES_EMIFAST)).toHaveLength(0);
    expect(
      await bd.usuario.count({
        where: {
          empresa_id: empresaId,
          origen: 'emifast',
          roles: { none: { rol: { clave: 'admin_empresa' } } },
        },
      }),
    ).toBe(1);
  });

  it('CP-EMI-06, CP-EMI-12 y CP-EMI-16: sin empresa, sin póliza o con más de 1,000 no se crea nada', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const lotes = () =>
      bd.loteEmifast.count({ where: { integracion_id: e.integracionId, tipo: 'trabajadores' } });
    const noExiste = await llamar(e, 'post', '/empresas/20999999990/trabajadores', {
      poliza_numero: poliza,
      trabajadores: [trabajador()],
    }).expect(404);
    expect(errorDe(noExiste).codigo).toBe('EMPRESA_NO_EXISTE');
    const sinPoliza = await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, {
      trabajadores: [trabajador()],
    }).expect(422);
    expect(errorDe(sinPoliza).codigo).toBe('VALIDACION');
    const otraPoliza = await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, {
      poliza_numero: 'SCTR-NO-EXISTE',
      trabajadores: [trabajador()],
    }).expect(404);
    expect(errorDe(otraPoliza).codigo).toBe('POLIZA_NO_EXISTE');
    const mil = Array.from({ length: 1001 }, () => trabajador());
    await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, {
      poliza_numero: poliza,
      trabajadores: mil,
    }).expect(413);
    expect(await lotes()).toBe(0);
    await llamar(e, 'post', `/empresas/${ruc}/trabajadores`, {
      poliza_numero: poliza,
      trabajadores: mil.slice(0, 1000),
    }).expect(202);
    expect(await lotes()).toBe(1);
    expect(
      await bd.usuario.count({
        where: { empresa_id: empresaId, roles: { some: { rol: { clave: 'trabajador' } } } },
      }),
    ).toBe(0);
  });

  it('CP-EMI-15: los puestos nuevos se crean con su nivel o como operativo y las personas quedan trabajador', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const sup = trabajador({ puesto: 'Supervisor SST', nivel: 'supervision' });
    const ayu = trabajador({ puesto: 'Ayudante' });
    await enviarPlanilla(e, ruc, poliza, [sup, ayu]);
    const puestos = await bd.puesto.findMany({
      where: { empresa_id: empresaId },
      orderBy: { nombre: 'asc' },
    });
    expect(puestos.map((p) => [p.nombre, p.nivel])).toEqual([
      ['Ayudante', 'operativo'],
      ['Supervisor SST', 'supervision'],
    ]);
    const u = await usuarioPorDni(empresaId, sup.nro_documento);
    expect(u.roles.map((r) => r.rol.clave)).toEqual(['trabajador']);
  });

  it('RN-INT-11: un trabajador con correo queda invitado y recibe la invitación por correo', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const t = trabajador({
      email: `norma.${randomUUID().slice(0, 6)}@andina.test`,
      celular: '987654321',
    });
    await enviarPlanilla(e, ruc, poliza, [t]);
    const u = await usuarioPorDni(empresaId, t.nro_documento);
    expect(u.estado).toBe('invitado');
    const inv = await envios('invitacion', u.id);
    expect(inv.map((x) => x.canal)).toEqual(['correo']);
  });

  it('RN-ACT-11 (CP-ACT-12): la planilla concilia la inclusión SCTR de una solicitud aprobada', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const enlace = await bd.enlaceActivacion.findUniqueOrThrow({
      where: { empresa_id: empresaId },
    });
    const sede = await bd.sede.create({
      data: { empresa_id: empresaId, nombre: `Planta Callao ${randomUUID().slice(0, 4)}` },
    });
    const t = trabajador();
    const solicitud = await bd.solicitudAcceso.create({
      data: {
        empresa_id: empresaId,
        enlace_id: enlace.id,
        tipo_documento: 'dni',
        nro_documento: t.nro_documento,
        nombres: 'Rosa',
        apellido_paterno: 'Huamán',
        cargo: 'Operaria',
        sede_id: sede.id,
        correo: `rosa.${randomUUID().slice(0, 6)}@andina.test`,
        estado: 'aprobada',
        inclusion_sctr: 'enviada_emifast',
      },
    });
    await enviarPlanilla(e, ruc, poliza, [t]);
    const despues = await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: solicitud.id } });
    expect(despues.inclusion_sctr).toBe('incluido');
  });
});

describe('RN-INT-12: bajas', () => {
  it('CP-EMI-13: un lote nunca da de baja por ausencia; la baja por su endpoint sí', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const cuarenta = Array.from({ length: 40 }, () => trabajador());
    await enviarPlanilla(e, ruc, poliza, cuarenta);
    await enviarPlanilla(e, ruc, poliza, [...cuarenta.slice(0, 10), trabajador()]);
    const contar = async () =>
      (await bd.polizaSctr.findUniqueOrThrow({ where: { numero: poliza } })).trabajadores_planilla;
    expect(await contar()).toBe(41);
    const baja = cuarenta[39] as { nro_documento: string };
    const r = await llamar(e, 'post', `/empresas/${ruc}/bajas`, {
      trabajadores: [{ nro_documento: baja.nro_documento }],
    }).expect(200);
    expect(r.body).toMatchObject({ tipo: 'bajas', estado: 'procesado', actualizados: 1 });
    expect(await contar()).toBe(40);
    // CP-EMI-08: queda inactivo y sus matrículas abiertas se cierran.
    const u = await usuarioPorDni(empresaId, baja.nro_documento);
    expect(u.estado).toBe('inactivo');
    expect(u.matriculas.every((m) => m.estado === 'cerrado')).toBe(true);
  });

  it('CP-EMI-19: la baja del único admin se aplica y avisa a la aseguradora', async () => {
    const e = await prepararEmifast();
    const adminAseguradora = await crearCuenta(bd, {
      empresaId: null,
      aseguradoraId: e.aseguradoraId,
      rol: 'admin_aseguradora',
    });
    const doc = dni();
    const { ruc, poliza, empresaId } = await empresaEmifast(e, {
      nro_documento: doc,
      nombres: 'María',
      apellido_paterno: 'Fuentes',
      email: `maria.${randomUUID().slice(0, 6)}@andina.test`,
    });
    const admin = await usuarioPorDni(empresaId, doc);
    await bd.usuario.update({ where: { id: admin.id }, data: { estado: 'activo' } });
    await enviarPlanilla(e, ruc, poliza, [
      { nro_documento: doc, nombres: 'María', apellido_paterno: 'Fuentes' },
    ]);
    await llamar(e, 'post', `/empresas/${ruc}/bajas`, { trabajadores: [doc] }).expect(200);
    expect((await usuarioPorDni(empresaId, doc)).estado).toBe('inactivo');
    expect(await envios('empresa_sin_admin', adminAseguradora.id)).toHaveLength(1);
  });

  it('RN-INT-15: un documento que no está en la empresa queda como error', async () => {
    const e = await prepararEmifast();
    const { ruc } = await empresaEmifast(e);
    const r = await llamar(e, 'post', `/empresas/${ruc}/bajas`, { trabajadores: [dni()] }).expect(
      200,
    );
    expect(r.body).toMatchObject({ estado: 'procesado_con_errores' });
    expect((r.body as { errores: { codigo: string }[] }).errores[0]?.codigo).toBe(
      'TRABAJADOR_NO_EXISTE',
    );
  });
});

describe('RN-ACT-02 · RN-INT-13: enlace y cumplimiento', () => {
  it('POST /polizas/{numero}/activacion devuelve siempre el mismo enlace con QR', async () => {
    const e = await prepararEmifast();
    const { poliza } = await empresaEmifast(e);
    const a = await llamar(e, 'post', `/polizas/${poliza}/activacion`, {}, { clave: null }).expect(
      200,
    );
    const b = await llamar(e, 'post', `/polizas/${poliza}/activacion`, {}, { clave: null }).expect(
      200,
    );
    expect(a.body).toEqual(b.body);
    const cuerpo = a.body as {
      codigo: string;
      url: string;
      url_corta: string;
      qr_png_base64: string;
      qr_svg: string;
      vigente_hasta: string;
    };
    expect(cuerpo.url).toBe(`https://escuela.fesegurosperu.com/a/${cuerpo.codigo}`);
    expect(cuerpo.url_corta).toBe(`escuela.fesegurosperu.com/${cuerpo.codigo.toLowerCase()}`);
    expect(Buffer.from(cuerpo.qr_png_base64, 'base64').subarray(1, 4).toString()).toBe('PNG');
    expect(cuerpo.qr_svg).toContain('<svg');
    expect(cuerpo.vigente_hasta).toBe('2026-12-31');
    await llamar(e, 'post', '/polizas/SCTR-NO-EXISTE/activacion', {}, { clave: null }).expect(404);
  });

  it('GET /empresas/{ruc}/cumplimiento usa la función del tablero (RN-REP-04)', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza } = await empresaEmifast(e);
    await enviarPlanilla(e, ruc, poliza, [trabajador(), trabajador()]);
    const r = await llamar(e, 'get', `/empresas/${ruc}/cumplimiento`).expect(200);
    expect(r.body).toMatchObject({ ruc, fecha: '2026-12-14' });
    await llamar(e, 'get', '/empresas/20999999990/cumplimiento').expect(404);
  });

  it('CP-EMI-09: el retorno diario envía los certificados pendientes y el cumplimiento, firmados', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const t = trabajador();
    await enviarPlanilla(e, ruc, poliza, [t]);
    const u = await usuarioPorDni(empresaId, t.nro_documento);
    const matricula = u.matriculas.find((m) => m.curso_id === e.cursoBase);
    if (matricula === undefined) throw new Error('Sin matrícula');
    const base = await bd.curso.findUniqueOrThrow({ where: { id: e.cursoBase } });
    const cert = await bd.certificado.create({
      data: {
        codigo: `FS-${base.codigo}-2026-${Array.from({ length: 8 }, () => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.charAt(randomInt(0, 32))).join('')}`,
        usuario_id: u.id,
        empresa_id: empresaId,
        curso_id: matricula.curso_id,
        matricula_id: matricula.id,
        nota: 18,
        emitido_en: reloj,
        vence_en: new Date('2027-12-14T00:00:00Z'),
        estado: 'vigente',
        pdf_key: 'certificados/prueba.pdf',
        hash_verificacion: randomBytes(32).toString('hex'),
      } as never,
    });
    await app.get(SincronizacionEmifastService).retornoDiario(reloj);
    const certificados = cliente.enviados.find((x) => x.evento === 'certificados.emitidos');
    expect(certificados?.cuerpo).toContain(cert.codigo);
    expect(certificados?.firma).toBe(firmarCuerpo(e.secreto, certificados?.cuerpo ?? ''));
    expect(cliente.enviados.some((x) => x.evento === 'cumplimiento.actualizado')).toBe(true);
    expect(
      (await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).emifast_enviado_en,
    ).not.toBeNull();
  });
});

describe('RN-INT-14: «Sincronizar ahora»', () => {
  it('CP-EMI-10: una vez cada 10 minutos; antes responde 429 con Retry-After', async () => {
    const e = await prepararEmifast();
    const superadmin = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
    const admin = await crearCuenta(bd, {
      empresaId: null,
      aseguradoraId: e.aseguradoraId,
      rol: 'admin_aseguradora',
    });
    const sincronizar = (usuarioId: string) =>
      request(servidor)
        .post(`/v1/integraciones/emifast/sincronizar?aseguradora_id=${e.aseguradoraId}`)
        .set(CABECERA_USUARIO_PRUEBA, usuarioId);
    // Un registro con error ya corregido se reprocesa (RN-INT-15): la empresa ya existe.
    const { ruc, poliza } = await empresaEmifast(e);
    await enviarPlanilla(e, ruc, poliza, [trabajador({ nro_documento: '4282888A' })]);
    expect(
      await bd.sincronizacionError.count({
        where: { sincronizacion: { integracion_id: e.integracionId }, resuelto: false },
      }),
    ).toBe(1);

    await sincronizar(admin.id).expect(403);
    const primera = await sincronizar(superadmin.id).expect(200);
    expect(primera.body).toMatchObject({ origen: 'manual', estado: 'lista' });
    reloj = new Date(reloj.getTime() + 9 * 60_000);
    const segunda = await sincronizar(superadmin.id).expect(429);
    expect(errorDe(segunda).codigo).toBe('LIMITE');
    expect(Number(segunda.headers['retry-after'])).toBe(60);
    reloj = new Date(reloj.getTime() + 2 * 60_000);
    await sincronizar(superadmin.id).expect(200);
    const historial = await request(servidor)
      .get(`/v1/integraciones/emifast/sincronizaciones?aseguradora_id=${e.aseguradoraId}`)
      .set(CABECERA_USUARIO_PRUEBA, superadmin.id)
      .expect(200);
    expect(
      (historial.body as { origen: string }[]).filter((h) => h.origen === 'manual'),
    ).toHaveLength(2);
    expect(
      await bd.sincronizacionEmifast.count({
        where: { integracion_id: e.integracionId, origen: 'manual' },
      }),
    ).toBe(2);
  });
});

describe('CP-EMI-21: aislamiento entre aseguradoras', () => {
  it('Emifast de una aseguradora recibe 404 con las empresas de otra y no cambia nada', async () => {
    const primera = await prepararEmifast();
    const segunda = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(segunda);
    const t = trabajador();
    await enviarPlanilla(segunda, ruc, poliza, [t]);
    const antes = await bd.usuario.count({ where: { empresa_id: empresaId } });
    await llamar(primera, 'post', `/empresas/${ruc}/trabajadores`, {
      poliza_numero: poliza,
      trabajadores: [trabajador()],
    }).expect(404);
    await llamar(primera, 'post', `/empresas/${ruc}/bajas`, {
      trabajadores: [t.nro_documento],
    }).expect(404);
    await llamar(primera, 'post', `/polizas/${poliza}/activacion`, {}, { clave: null }).expect(404);
    await llamar(primera, 'get', `/empresas/${ruc}/cumplimiento`).expect(404);
    expect(await bd.usuario.count({ where: { empresa_id: empresaId } })).toBe(antes);
    expect((await usuarioPorDni(empresaId, t.nro_documento)).estado).toBe('pre_matriculado');
    // El lote de una integración no lo ve la otra.
    const lote = await bd.loteEmifast.findFirstOrThrow({
      where: { integracion_id: segunda.integracionId, tipo: 'trabajadores' },
    });
    await llamar(primera, 'get', `/lotes/${lote.id}`).expect(404);
  });
});

describe('T-40 (#290) · RN-RUT-02 · P-110: la planilla de Emifast matricula en las rutas del destino', () => {
  /** Ruta activa (o archivada) con un curso, asignada a un puesto de la empresa. */
  async function rutaDePuesto(
    e: Emifast,
    empresaId: string,
    puesto: string,
    opciones: { estado?: 'activa' | 'archivada'; plazo?: number | null } = {},
  ) {
    const curso = await crearCurso(bd, {
      categoria: e.categoria,
      titulo: `Ruta ${puesto} ${randomUUID().slice(0, 6)}`,
    });
    const p = await bd.puesto.create({
      data: { empresa_id: empresaId, nombre: puesto, nivel: 'operativo', alto_riesgo: false },
    });
    const ruta = await bd.ruta.create({
      data: {
        empresa_id: empresaId,
        nombre: `Ruta ${puesto}`,
        estado: opciones.estado ?? 'activa',
      },
    });
    await bd.rutaCurso.create({ data: { ruta_id: ruta.id, curso_id: curso.id, orden: 1 } });
    const asignacion = await bd.rutaAsignacion.create({
      data: {
        ruta_id: ruta.id,
        tipo: 'puesto',
        objetivo_id: p.id,
        plazo_dias: opciones.plazo === undefined ? 30 : opciones.plazo,
      },
    });
    return { curso: curso.id, puesto: p.id, ruta: ruta.id, asignacion: asignacion.id };
  }

  const auditoriasDe = (asignacionId: string) =>
    bd.registroAuditoria.findMany({
      where: { accion: ACCION_MATRICULA_RUTA, entidad_id: asignacionId },
      orderBy: { creado_en: 'asc' },
    });

  it('RN-RUT-02 · CP-RUT-07: el trabajador nuevo de un puesto con ruta queda matriculado con origen ruta, plazo y auditoría; no en rutas archivadas ni de otra empresa', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const electricista = await rutaDePuesto(e, empresaId, 'Electricista');
    const archivada = await rutaDePuesto(e, empresaId, 'Soldador', { estado: 'archivada' });
    // Aislamiento: otra empresa de la misma aseguradora con un puesto del mismo nombre y su ruta.
    const otra = await empresaEmifast(e);
    const ajena = await rutaDePuesto(e, otra.empresaId, 'Electricista');

    const fila = trabajador({ nombres: 'Rosa', puesto: 'electricista' });
    const soldador = trabajador({ nombres: 'Javier', puesto: 'soldador' });
    const loteId = await enviarPlanilla(e, ruc, poliza, [fila, soldador]);

    const u = await usuarioPorDni(empresaId, fila.nro_documento);
    expect(u.puesto_id).toBe(electricista.puesto);
    const deRuta = u.matriculas.filter((m) => m.origen === 'ruta');
    expect(deRuta.map((m) => m.curso_id)).toEqual([electricista.curso]);
    expect(deRuta[0]?.empresa_id).toBe(empresaId);
    expect(deRuta[0]?.fecha_limite?.toISOString().slice(0, 10)).toBe(
      fechaLimiteRuta(new Date(), 30)?.toISOString().slice(0, 10),
    );
    expect(u.matriculas.map((m) => m.curso_id)).not.toContain(ajena.curso);

    // La ruta archivada no matricula (P-111, #210).
    const s = await usuarioPorDni(empresaId, soldador.nro_documento);
    expect(s.matriculas.map((m) => m.curso_id)).toEqual([e.cursoBase]);
    expect(await auditoriasDe(archivada.asignacion)).toHaveLength(0);

    // La misma auditoría que HU-A07 (#80): GET /rutas/{id}/asignaciones la informa.
    const auditoria = await auditoriasDe(electricista.asignacion);
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]).toMatchObject({ empresa_id: empresaId });
    expect(auditoria[0]?.despues).toMatchObject({
      ruta_id: electricista.ruta,
      evento: 'usuario.creado',
      creadas: 1,
      omitidas: 0,
    });
    expect(await auditoriasDe(ajena.asignacion)).toHaveLength(0);

    // El lote cuenta las matrículas por ruta: curso base ×2 + la ruta.
    const lote = await llamar(e, 'get', `/lotes/${loteId}`).expect(200);
    expect(lote.body).toMatchObject({ estado: 'procesado', creados: 2 });
    const guardado = await bd.loteEmifast.findUniqueOrThrow({ where: { id: loteId } });
    expect(guardado.matriculas).toBe(3);

    // Reenviada igual, no duplica (RN-PRO-01) ni vuelve a correr la ruta.
    await enviarPlanilla(e, ruc, poliza, [fila]);
    const otraVez = await usuarioPorDni(empresaId, fila.nro_documento);
    expect(otraVez.matriculas.filter((m) => m.origen === 'ruta')).toHaveLength(1);
    expect(await auditoriasDe(electricista.asignacion)).toHaveLength(1);
  });

  it('RN-RUT-02 · P-110: si el lote le cambia el puesto, entra a la ruta del puesto nuevo con evento usuario.puesto_cambiado', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    const operario = await rutaDePuesto(e, empresaId, 'Operario de planta', { plazo: null });
    const fila = trabajador({ nombres: 'Carmen' });
    await enviarPlanilla(e, ruc, poliza, [fila]);
    expect(
      (await usuarioPorDni(empresaId, fila.nro_documento)).matriculas.map((m) => m.curso_id),
    ).toEqual([e.cursoBase]);

    await enviarPlanilla(e, ruc, poliza, [{ ...fila, puesto: 'Operario de planta' }]);
    const u = await usuarioPorDni(empresaId, fila.nro_documento);
    expect(u.puesto_id).toBe(operario.puesto);
    const deRuta = u.matriculas.find((m) => m.curso_id === operario.curso);
    expect(deRuta).toMatchObject({ origen: 'ruta', fecha_limite: null });
    const auditoria = await auditoriasDe(operario.asignacion);
    expect(auditoria.map((a) => (a.despues as { evento: string }).evento)).toEqual([
      'usuario.puesto_cambiado',
    ]);
  });

  it('RN-INT-15 · T-40: la matrícula por ruta va en la transacción de la fila: si falla, la fila no deja al trabajador a medias', async () => {
    const e = await prepararEmifast();
    const { ruc, poliza, empresaId } = await empresaEmifast(e);
    await rutaDePuesto(e, empresaId, 'Mecánico');
    const rutas = app.get(MatriculaRutasService);
    const espia = vi
      .spyOn(rutas, 'matricularUsuarioEnTransaccion')
      .mockRejectedValueOnce(new Error('falla simulada de la matrícula por ruta'));
    try {
      const fila = trabajador({ nombres: 'Alberto', puesto: 'Mecánico' });
      const bien = trabajador({ nombres: 'Lucía' });
      const loteId = await enviarPlanilla(e, ruc, poliza, [fila, bien]);
      expect(espia).toHaveBeenCalledTimes(2);
      const lote = await llamar(e, 'get', `/lotes/${loteId}`).expect(200);
      expect(lote.body).toMatchObject({ estado: 'procesado_con_errores', creados: 1 });
      expect(
        (lote.body as { errores: { codigo: string; nro_documento: string }[] }).errores,
      ).toEqual([
        expect.objectContaining({ nro_documento: fila.nro_documento, codigo: 'FILA_INVALIDA' }),
      ]);
      expect(
        await bd.usuario.count({
          where: { empresa_id: empresaId, nro_documento: fila.nro_documento },
        }),
      ).toBe(0);
      expect(
        await bd.usuario.count({
          where: { empresa_id: empresaId, nro_documento: bien.nro_documento },
        }),
      ).toBe(1);
    } finally {
      espia.mockRestore();
    }
  });
});
