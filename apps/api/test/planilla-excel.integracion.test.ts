import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import { diaDeLima, rucValido } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import {
  CLIENTE_EMIFAST,
  type ClienteEmifastLocal,
} from '../src/integraciones/emifast/cliente-emifast.js';
import { LotesEmifastService } from '../src/integraciones/emifast/lotes-emifast.service.js';
import type {
  CargaPlanillaRespuesta,
  RevisionPlanillaRespuesta,
} from '../src/integraciones/emifast/planilla-excel.dto.js';
import {
  generarEjemploPlanilla,
  generarPlanilla,
  generarPlantillaPlanilla,
  leerPlanilla,
  MAXIMO_USUARIOS,
  MENSAJES_PLANILLA,
} from '../src/integraciones/emifast/plantilla-planilla.js';
import { crearCategoria, crearCurso } from './cursos-apoyo.js';
import { clienteDuenio, crearCuenta, crearEmpresa, URL_PRUEBAS } from './datos-acceso.js';
import {
  CABECERA_USUARIO_PRUEBA,
  candadoIntegraciones,
  configuracionDePrueba,
  correoLocalDe,
  directorioTemporal,
  tokenDesdeBase,
} from './utilidades.js';

// T-167 (#614) contra PostgreSQL real, con la API como novit_api y la RLS activa: RN-INT-21, el
// cliente y sus usuarios por Excel cuando Emifast no funcione. Cada caso usa su propia aseguradora,
// que nace sin integración Emifast.

type Servidor = Parameters<typeof request>[0];
interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let correo: CorreoLocal;
let soltar: () => Promise<void> = () => Promise.resolve();

const RUTA = '/v1/aseguradora/planilla-excel';

function rucAleatorio(): string {
  for (;;) {
    const ruc = `20${String(randomInt(100_000_000, 999_999_999))}`;
    if (rucValido(ruc)) return ruc;
  }
}
/** DNI sin 4 dígitos seguidos en común con el PIN de prueba 274915 (RN-ACT-07). */
function dni(): string {
  for (;;) {
    const d = String(randomInt(10_000_000, 99_999_999));
    if (!['2749', '7491', '4915'].some((x) => d.includes(x))) return d;
  }
}
const ddmm = (dias: number) => {
  const f = new Date(diaDeLima(new Date()).getTime() + dias * 86_400_000);
  const [a, m, d] = f.toISOString().slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};

const clienteNuevo = (
  extra: Record<string, string> = {},
): Record<string, string> & { ruc: string; poliza: string } => ({
  ruc: rucAleatorio(),
  razon_social: 'Constructora Prueba S.A.C.',
  rubro: 'Construcción',
  poliza: `SCTR-X-${randomUUID().slice(0, 12)}`,
  vigencia_desde: ddmm(-10),
  vigencia_hasta: ddmm(300),
  ...extra,
});
const persona = (extra: object = {}) => ({
  tipo_documento: 'DNI',
  nro_documento: dni(),
  nombres: 'Norma',
  apellido_paterno: 'Quispe',
  ...extra,
});
const libro = (datosCliente: object, usuarios: object[]) =>
  generarPlanilla({ datosCliente, usuarios });

async function aseguradora() {
  const { aseguradoraId } = await crearEmpresa(bd, 'Empresa Semilla S.A.C.');
  const base = await crearCurso(bd, {
    categoria: await crearCategoria(bd, 'SST'),
    titulo: `Inducción SST ${randomUUID().slice(0, 6)}`,
    obligatorio: true,
  });
  await bd.aseguradora.update({ where: { id: aseguradoraId }, data: { curso_base_id: base.id } });
  const admin = await crearCuenta(bd, { empresaId: null, aseguradoraId, rol: 'admin_aseguradora' });
  return { aseguradoraId, cursoBase: base.id, admin: admin.id };
}

function subir(usuario: string, ruta: string, archivo: Buffer, campos: object = {}) {
  let r = request(servidor)
    .post(`${RUTA}${ruta}`)
    .set(CABECERA_USUARIO_PRUEBA, usuario)
    .attach('archivo', archivo, 'planilla.xlsx');
  for (const [k, v] of Object.entries(campos)) r = r.field(k, String(v));
  return r;
}
const revisar = async (usuario: string, archivo: Buffer) =>
  (await subir(usuario, '/revision', archivo).expect(200)).body as RevisionPlanillaRespuesta;

/** Espera el resultado como la pantalla: consulta hasta que la carga termine. */
async function esperar(usuario: string, id: string): Promise<CargaPlanillaRespuesta> {
  for (;;) {
    await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
    const r = await request(servidor)
      .get(`${RUTA}/${id}`)
      .set(CABECERA_USUARIO_PRUEBA, usuario)
      .expect(200);
    const carga = r.body as CargaPlanillaRespuesta;
    if (carga.estado === 'terminada') return carga;
    await new Promise((resolver) => setTimeout(resolver, 200));
  }
}
async function cargar(usuario: string, archivo: Buffer, confirmacion: string = randomUUID()) {
  const r = await subir(usuario, '', archivo, { confirmacion_id: confirmacion }).expect(202);
  return esperar(usuario, (r.body as CargaPlanillaRespuesta).id);
}
const errorDe = (r: request.Response) => (r.body as CuerpoError).error;
const usuarioDe = (empresaId: string, nro: string) =>
  bd.usuario.findFirstOrThrow({
    where: { empresa_id: empresaId, nro_documento: nro },
    include: { roles: { include: { rol: true } }, matriculas: true, planillas: true },
  });

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltar = await candadoIntegraciones(clienteDuenio(), 'compartido');
  bd = clienteDuenio();
  const config = configuracionDePrueba({
    DATABASE_URL: URL_PRUEBAS,
    EMIFAST_DRIVER: 'local',
    EMIFAST_LOCAL_DIRECTORIO: directorioTemporal('emifast'),
  });
  const modulo = await Test.createTestingModule({
    imports: [AppModule.registrar(config)],
  }).compile();
  app = modulo.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  tokenDesdeBase(app, bd);
  configurarAplicacion(app, config);
  await app.init();
  servidor = app.getHttpServer();
  correo = correoLocalDe(app);
}, 900_000);

afterAll(async () => {
  await app.close();
  await bd.$disconnect();
  await soltar();
});

describe('RN-INT-21 · Revisar no guarda ni envía nada', () => {
  it('CP-EMI-22: dice cliente nuevo, póliza, usuarios nuevos y filas con error, sin tocar la base', async () => {
    const a = await aseguradora();
    const cliente = clienteNuevo({
      admin_nro_documento: dni(),
      admin_nombres: 'María',
      admin_apellido_paterno: 'Fuentes',
      admin_correo: `maria.${randomUUID().slice(0, 6)}@example.com`,
    });
    const r = await revisar(
      a.admin,
      await libro(cliente, [
        persona(),
        persona({ correo: `ana.${randomUUID().slice(0, 6)}@example.com` }),
        persona({ nro_documento: '123' }),
      ]),
    );
    expect(r).toMatchObject({
      cliente: {
        ruc: cliente.ruc,
        nuevo: true,
        rubro: 'construccion',
        poliza: { numero: cliente.poliza, nueva: true, vencida: false },
        admin: 'se_invita',
      },
      usuarios: { total: 3, nuevos: 2, actualizados: 0, con_error: 1, invitaciones: 1 },
      errores: [{ fila: 4, nro_documento: '123', mensaje: 'El DNI debe tener 8 dígitos.' }],
      puede_confirmar: true,
      motivo: null,
    });
    expect(await bd.empresa.count({ where: { ruc: cliente.ruc } })).toBe(0);
    expect(await bd.integracion.count({ where: { aseguradora_id: a.aseguradoraId } })).toBe(0);
  });

  it('CP-EMI-25: el ejemplo pasa la revisión sin errores, pero no se puede confirmar', async () => {
    const a = await aseguradora();
    const ejemplo = await generarEjemploPlanilla();
    const r = await revisar(a.admin, ejemplo);
    expect(r).toMatchObject({
      usuarios: { total: 5, nuevos: 5, con_error: 0, con_aviso: 0 },
      errores: [],
      avisos: [],
      puede_confirmar: false,
      motivo: MENSAJES_PLANILLA.ejemplo,
    });
    const c = await subir(a.admin, '', ejemplo, { confirmacion_id: randomUUID() }).expect(422);
    expect(errorDe(c).fields?.[0]?.mensaje).toBe(MENSAJES_PLANILLA.ejemplo);
    expect(await bd.empresa.count({ where: { ruc: r.cliente.ruc } })).toBe(0);
  });

  it('CP-EMI-25: otra plantilla, vacía, con más de 5,000 filas o con el cliente mal: 422 con mensaje claro y nada guardado', async () => {
    const a = await aseguradora();
    const mensaje = async (archivo: Buffer) => {
      for (const ruta of ['/revision', '']) {
        const r = await subir(a.admin, ruta, archivo, { confirmacion_id: randomUUID() });
        expect(r.status).toBe(422);
        if (ruta === '') return errorDe(r).fields?.map((f) => f.mensaje);
      }
      return undefined;
    };
    expect(await mensaje(Buffer.from('no es un Excel'))).toEqual([MENSAJES_PLANILLA.noEsPlantilla]);
    expect(await mensaje(await generarPlantillaPlanilla())).toEqual([MENSAJES_PLANILLA.vacia]);
    const muchos = Array.from({ length: MAXIMO_USUARIOS + 1 }, () => persona());
    expect(await mensaje(await libro(clienteNuevo(), muchos))).toEqual([
      MENSAJES_PLANILLA.demasiados,
    ]);
    expect(
      await mensaje(
        await libro(clienteNuevo({ ruc: '20123', rubro: 'Pesca', vigencia_hasta: 'mañana' }), [
          persona(),
        ]),
      ),
    ).toEqual(['El RUC no es válido.', MENSAJES_PLANILLA.rubro, MENSAJES_PLANILLA.vigencia]);
    expect(
      await mensaje(await libro(clienteNuevo({ admin_nombres: 'María' }), [persona()])),
    ).toEqual(['Admin: escribe sus nombres y su apellido paterno.']);
    expect(await mensaje(await libro(clienteNuevo(), [persona({ nombres: '' })]))).toEqual([
      MENSAJES_PLANILLA.sinFilasValidas,
    ]);
    expect(await bd.integracion.count({ where: { aseguradora_id: a.aseguradoraId } })).toBe(0);
  }, 60_000);
});

describe('RN-INT-21 · Confirmar sigue el camino de Emifast', () => {
  it('CP-EMI-22: crea el cliente con su póliza y enlace, invita al admin y pre-matricula a los usuarios', async () => {
    const a = await aseguradora();
    const correoAdmin = `maria.${randomUUID().slice(0, 6)}@example.com`;
    const cliente = clienteNuevo({
      sedes: 'Planta Lima; Obra Callao',
      admin_tipo_documento: 'DNI',
      admin_nro_documento: dni(),
      admin_nombres: 'María',
      admin_apellido_paterno: 'Fuentes',
      admin_correo: correoAdmin,
    });
    const solo = persona();
    const conTodo = persona({
      correo: `ana.${randomUUID().slice(0, 6)}@example.com`,
      sede: 'Obra Callao',
      puesto: 'Capataz',
      nivel: 'Supervisión',
      fecha_alta: ddmm(-3),
    });
    const mala = persona({ apellido_paterno: '' });
    const r = await cargar(a.admin, await libro(cliente, [solo, conTodo, mala]));
    expect(r).toMatchObject({
      estado: 'terminada',
      cliente_nuevo: true,
      admin_mensaje: null,
      total: 3,
      procesados: 3,
      nuevos: 2,
      actualizados: 0,
      con_error: 1,
    });

    const empresa = await bd.empresa.findUniqueOrThrow({
      where: { ruc: cliente.ruc },
      include: { sedes: true, polizas: true, enlace_activacion: true },
    });
    expect(empresa).toMatchObject({ aseguradora_id: a.aseguradoraId, estado: 'activa' });
    expect(empresa.sedes.map((s) => s.nombre).sort()).toEqual(['Obra Callao', 'Planta Lima']);
    expect(empresa.polizas).toMatchObject([{ numero: cliente.poliza, trabajadores_planilla: 2 }]);
    expect(empresa.enlace_activacion?.activo).toBe(true);

    const u1 = await usuarioDe(empresa.id, solo.nro_documento);
    expect(u1).toMatchObject({ estado: 'pre_matriculado', email: null });
    expect(u1.roles.map((x) => x.rol.clave)).toEqual(['trabajador']);
    expect(u1.matriculas.map((m) => m.curso_id)).toEqual([a.cursoBase]);
    const u2 = await usuarioDe(empresa.id, conTodo.nro_documento);
    expect(u2.estado).toBe('invitado');

    const admin = await bd.usuario.findFirstOrThrow({
      where: { empresa_id: empresa.id, email: correoAdmin },
    });
    const enviados = await bd.envioMensaje.findMany({
      where: { empresa_id: empresa.id },
      include: { plantilla: true },
    });
    const claves = enviados.map((e) => [e.usuario_id, e.plantilla.clave]);
    expect(claves).toHaveLength(3);
    expect(claves).toEqual(
      expect.arrayContaining([
        [admin.id, 'invitacion'],
        [admin.id, 'kit_arranque'],
        [u2.id, 'invitacion'],
      ]),
    );

    // La integración nace apagada y sin credenciales; el Excel no cuenta como sincronización ni avisa a Emifast.
    const i = await bd.integracion.findFirstOrThrow({ where: { aseguradora_id: a.aseguradoraId } });
    expect(i).toMatchObject({ tipo: 'emifast', activa: false, estado: 'desactivada' });
    expect(await bd.sincronizacionEmifast.count({ where: { integracion_id: i.id } })).toBe(0);
    expect(app.get<ClienteEmifastLocal>(CLIENTE_EMIFAST).enviados).toHaveLength(0);

    // RN-SEG-12: quién la subió, sin datos de los trabajadores.
    const auditoria = await bd.registroAuditoria.findMany({
      where: { accion: 'planilla.cargar_excel', empresa_id: empresa.id },
    });
    expect(auditoria).toHaveLength(1);
    expect(auditoria[0]?.usuario_id).toBe(a.admin);
    expect(auditoria[0]?.despues).toEqual({
      archivo: 'planilla.xlsx',
      total_filas: 3,
      con_error: 1,
      cliente_creado: true,
    });

    // El Excel de errores trae el cliente y solo la fila mala: se corrige y se vuelve a subir.
    expect(r.url_errores).toContain('errores.xlsx');
    const excel = await app
      .get<AlmacenArchivos>(ALMACEN_ARCHIVOS)
      .leer(`planillas-excel/${r.id}/errores.xlsx`);
    const lectura = await leerPlanilla(excel as Buffer);
    if (!lectura.ok) throw new Error(lectura.mensaje);
    expect(lectura.planilla.datosCliente.ruc).toBe(cliente.ruc);
    expect(lectura.planilla.usuarios.map((u) => u.nro_documento)).toEqual([mala.nro_documento]);
  }, 60_000);

  it('CP-EMI-23: confirmar dos veces a la vez no duplica; repetir el archivo solo actualiza y nunca da de baja', async () => {
    const a = await aseguradora();
    const cliente = clienteNuevo();
    const [p1, p2] = [persona(), persona()];
    const archivo = await libro(cliente, [p1, p2]);
    const confirmacion = randomUUID();
    const dobles = await Promise.all(
      [1, 2].map(() => subir(a.admin, '', archivo, { confirmacion_id: confirmacion })),
    );
    expect(dobles.map((d) => d.status)).toEqual([202, 202]);
    const ids = dobles.map((d) => (d.body as CargaPlanillaRespuesta).id);
    expect(ids[0]).toBe(ids[1]);
    expect(await esperar(a.admin, ids[0] as string)).toMatchObject({ nuevos: 2, actualizados: 0 });
    const empresa = await bd.empresa.findUniqueOrThrow({ where: { ruc: cliente.ruc } });
    const contar = async () => ({
      usuarios: await bd.usuario.count({ where: { empresa_id: empresa.id } }),
      matriculas: await bd.matricula.count({ where: { usuario: { empresa_id: empresa.id } } }),
      planilla: await bd.planillaTrabajador.count({
        where: { usuario: { empresa_id: empresa.id }, baja_en: null },
      }),
    });
    expect(await contar()).toEqual({ usuarios: 2, matriculas: 2, planilla: 2 });
    expect(await bd.loteEmifast.count({ where: { empresa_id: empresa.id } })).toBe(2);

    // El mismo archivo otro día, y después uno con una sola persona.
    expect(await cargar(a.admin, archivo)).toMatchObject({
      cliente_nuevo: false,
      nuevos: 0,
      actualizados: 2,
    });
    await cargar(a.admin, await libro(cliente, [{ ...p1, nombres: 'Norma Elena' }]));
    expect(await contar()).toEqual({ usuarios: 2, matriculas: 2, planilla: 2 });
    expect((await usuarioDe(empresa.id, p1.nro_documento)).nombres).toBe('Norma Elena');

    // Con el mismo confirmacion_id y otro archivo: 409.
    const otro = await subir(a.admin, '', await libro(cliente, [persona()]), {
      confirmacion_id: confirmacion,
    });
    expect(otro.status).toBe(409);
  }, 60_000);

  it('CP-EMI-23: no reactiva a quien está de baja ni cambia al admin que ya existe', async () => {
    const a = await aseguradora();
    const cliente = clienteNuevo({
      admin_nro_documento: dni(),
      admin_nombres: 'María',
      admin_apellido_paterno: 'Fuentes',
      admin_correo: `maria.${randomUUID().slice(0, 6)}@example.com`,
    });
    const [p1, p2] = [persona(), persona()];
    const { empresa_id } = await cargar(a.admin, await libro(cliente, [p1, p2]));
    const u1 = await usuarioDe(empresa_id, p1.nro_documento);
    await bd.usuario.update({ where: { id: u1.id }, data: { estado: 'inactivo' } });

    const segundo = await libro(
      {
        ...cliente,
        admin_nro_documento: dni(),
        admin_nombres: 'Otra',
        admin_correo: `otra.${randomUUID().slice(0, 6)}@example.com`,
      },
      [p1, p2],
    );
    expect(await revisar(a.admin, segundo)).toMatchObject({
      cliente: { nuevo: false, admin: 'ya_tiene', admin_correo: null, poliza: { nueva: false } },
      usuarios: { nuevos: 0, actualizados: 1, con_error: 1 },
    });
    expect(await cargar(a.admin, segundo)).toMatchObject({ actualizados: 1, con_error: 1 });
    expect((await usuarioDe(empresa_id, p1.nro_documento)).estado).toBe('inactivo');
    const admins = await bd.usuario.findMany({
      where: { empresa_id, roles: { some: { rol: { clave: 'admin_empresa' } } } },
    });
    expect(admins.map((x) => x.email)).toEqual([cliente.admin_correo]);
  }, 60_000);

  it('CP-EMI-22 y CP-EMI-23: con el flujo apagado el Excel carga; al volver Emifast, el mismo trabajador no se duplica', async () => {
    const a = await aseguradora();
    const integracion = await bd.integracion.create({
      data: {
        tipo: 'emifast',
        aseguradora_id: a.aseguradoraId,
        activa: true,
        estado: 'conectada',
        config: {},
        secretos_cifrados: new Uint8Array(0),
        flujos: {
          create: ['emifast.empresas_entrada', 'emifast.trabajadores_entrada'].map((clave) => ({
            clave,
            activo: false,
          })),
        },
      },
    });
    const cliente = clienteNuevo();
    const p1 = persona();
    const carga = await cargar(a.admin, await libro(cliente, [p1, persona({ celular: '123' })]));
    expect(carga).toMatchObject({ nuevos: 2, con_error: 0, con_aviso: 1 });
    // Un aviso del Excel no deja la integración en requiere_revision.
    expect((await bd.integracion.findUniqueOrThrow({ where: { id: integracion.id } })).estado).toBe(
      'conectada',
    );

    await bd.integracionFlujo.updateMany({
      where: { integracion_id: integracion.id },
      data: { activo: true },
    });
    const cuerpo = {
      poliza_numero: cliente.poliza,
      trabajadores: [
        { nro_documento: p1.nro_documento, nombres: 'Norma', apellido_paterno: 'Quispe' },
      ],
    };
    await app.get(LotesEmifastService).recibirTrabajadores(
      {
        integracionId: integracion.id,
        aseguradoraId: a.aseguradoraId,
        idempotencyKey: randomUUID(),
      },
      cliente.ruc,
      Buffer.from(JSON.stringify(cuerpo)),
      cuerpo,
    );
    await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
    const filas = await bd.usuario.findMany({
      where: { empresa_id: carga.empresa_id, nro_documento: p1.nro_documento },
      include: { matriculas: true, planillas: true },
    });
    expect(filas).toHaveLength(1);
    expect(filas[0]?.matriculas).toHaveLength(1);
    expect(filas[0]?.planillas).toHaveLength(1);
  }, 60_000);

  it('RN-INT-18: más de 1,000 usuarios van en varios lotes, uno tras otro, sin repetir puestos', async () => {
    const a = await aseguradora();
    const documentos = new Set<string>();
    while (documentos.size < 1050) documentos.add(dni());
    const r = await cargar(
      a.admin,
      await libro(
        clienteNuevo(),
        [...documentos].map((nro_documento, i) =>
          persona({ nro_documento, puesto: i > 990 ? 'Soldador' : '' }),
        ),
      ),
    );
    expect(r).toMatchObject({ estado: 'terminada', nuevos: 1050, con_error: 0 });
    expect(await bd.puesto.count({ where: { empresa_id: r.empresa_id } })).toBe(1);
    expect(
      await bd.loteEmifast.count({ where: { empresa_id: r.empresa_id, tipo: 'trabajadores' } }),
    ).toBe(2);
  }, 240_000);
});

describe('CP-EMI-24 · RN-SEG-08: quién puede cargar', () => {
  it('CP-EMI-24: admin_empresa, supervisor y trabajador reciben 403 en las tres rutas', async () => {
    const { empresaId, sedeId } = await crearEmpresa(bd);
    const archivo = await libro(clienteNuevo(), [persona()]);
    for (const rol of ['admin_empresa', 'supervisor', 'trabajador'] as const) {
      const { id } = await crearCuenta(bd, { empresaId, rol, sedeId });
      const campos = { confirmacion_id: randomUUID() };
      expect((await subir(id, '/revision', archivo)).status, rol).toBe(403);
      expect((await subir(id, '', archivo, campos)).status, rol).toBe(403);
      const r = await request(servidor)
        .get(`${RUTA}/${randomUUID()}`)
        .set(CABECERA_USUARIO_PRUEBA, id);
      expect(r.status, rol).toBe(403);
    }
    expect((await request(servidor).post(`${RUTA}/revision`)).status).toBe(401);
  });

  it('CP-EMI-24: una aseguradora no carga ni ve lo de otra, aunque indique su id', async () => {
    const [a, b] = [await aseguradora(), await aseguradora()];
    const cliente = clienteNuevo();
    const archivo = await libro(cliente, [persona()]);
    const carga = await cargar(a.admin, archivo);
    const ajena = await subir(b.admin, '/revision', archivo, { aseguradora_id: a.aseguradoraId });
    expect(ajena.status).toBe(409);
    expect((await subir(b.admin, '', archivo, { confirmacion_id: randomUUID() })).status).toBe(409);
    await request(servidor)
      .get(`${RUTA}/${carga.id}`)
      .set(CABECERA_USUARIO_PRUEBA, b.admin)
      .expect(404);
    // La póliza de otra empresa tampoco.
    const r = await subir(
      b.admin,
      '/revision',
      await libro(clienteNuevo({ poliza: cliente.poliza }), [persona()]),
    );
    expect(errorDe(r).mensaje).toBe('Esa póliza SCTR ya es de otra empresa.');
  }, 60_000);

  it('CP-EMI-24: con más de una aseguradora, el superadmin debe elegirla', async () => {
    const a = await aseguradora();
    await aseguradora();
    const sa = await crearCuenta(bd, { empresaId: null, rol: 'superadmin' });
    const cliente = clienteNuevo();
    const archivo = await libro(cliente, [persona()]);
    const sin = await subir(sa.id, '/revision', archivo);
    expect(sin.status).toBe(422);
    expect(errorDe(sin).fields).toMatchObject([
      { campo: 'aseguradora_id', mensaje: 'Elige la aseguradora.' },
    ]);
    const con = await subir(sa.id, '', archivo, {
      aseguradora_id: a.aseguradoraId,
      confirmacion_id: randomUUID(),
    }).expect(202);
    await esperar(sa.id, (con.body as CargaPlanillaRespuesta).id);
    const e = await bd.empresa.findUniqueOrThrow({ where: { ruc: cliente.ruc } });
    expect(e.aseguradora_id).toBe(a.aseguradoraId);
  }, 60_000);
});

describe('CP-EMI-26 · RN-ACT-01 y RN-ACT-13: quien se cargó solo con DNI se activa con el QR', () => {
  it('CP-EMI-26: se activa con el enlace de su empresa y cuenta en el % de activación', async () => {
    const a = await aseguradora();
    const cliente = clienteNuevo();
    const p1 = persona({ apellido_materno: 'Huamán' });
    const { empresa_id } = await cargar(a.admin, await libro(cliente, [p1, persona()]));
    const porcentaje = async () => {
      const r = await request(servidor)
        .get('/v1/aseguradora/activacion')
        .set(CABECERA_USUARIO_PRUEBA, a.admin)
        .expect(200);
      return (
        r.body as { empresas: { empresa_id: string; activados: number; porcentaje: number }[] }
      ).empresas.find((e) => e.empresa_id === empresa_id);
    };
    expect(await porcentaje()).toMatchObject({ activados: 0, porcentaje: 0 });

    const { codigo } = await bd.enlaceActivacion.findUniqueOrThrow({ where: { empresa_id } });
    const agente = request.agent(servidor);
    const base = '/v1/public/activacion';
    const b = await agente
      .post(`${base}/${codigo}/buscar?o=qr_constancia`)
      .send({ tipo_documento: 'dni', nro_documento: p1.nro_documento })
      .expect(200);
    const galletas = `novit_activacion_equipo=equipo${randomUUID().replace(/-/g, '')}`;
    let sesion = '';
    const paso = async (ruta: string, cuerpo: object) => {
      const r = await request(servidor)
        .post(`${base}/${ruta}`)
        .set('Cookie', [galletas, sesion].filter(Boolean).join('; '))
        .send(cuerpo);
      for (const x of ([] as string[]).concat(r.headers['set-cookie'] ?? [])) {
        if (x.startsWith('novit_activacion=')) sesion = x.split(';')[0] ?? '';
      }
      expect(r.status, `${ruta} ${JSON.stringify(r.body)}`).toBeLessThan(300);
      return r;
    };
    expect(b.body).toMatchObject({ resultado: 'encontrado' });
    const desafio = (
      (await paso(`${codigo}/buscar`, { tipo_documento: 'dni', nro_documento: p1.nro_documento }))
        .body as { desafio_id: string }
    ).desafio_id;
    const email = `norma.${randomUUID().slice(0, 6)}@example.com`;
    await paso(`${desafio}/identidad`, { segundo_apellido: 'huaman' });
    await paso(`${desafio}/correo`, { correo: email });
    await app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
    const mensaje = [...correo.enviados].reverse().find((m) => m.para.includes(email));
    const numero = /\b(\d{6})\b/.exec(mensaje?.texto ?? '')?.[1];
    await paso(`${desafio}/codigo`, { codigo: numero });
    await paso(`${desafio}/pin`, { pin: '274915', acepta_privacidad: true });

    expect((await usuarioDe(empresa_id, p1.nro_documento)).estado).toBe('activo');
    expect(await porcentaje()).toMatchObject({ activados: 1, porcentaje: 50 });
  }, 60_000);
});
