import 'reflect-metadata';
import { randomInt } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@novit/db';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ActivacionAseguradoraService } from '../src/activacion/aseguradora/activacion-aseguradora.service.js';
import { COLUMNAS_INCLUSIONES } from '../src/activacion/aseguradora/cotizacion-inclusiones.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { AppModule } from '../src/app.module.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import {
  claveDeMarca,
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

// HU-S05 (#79): Activación por empresa contra PostgreSQL, con la API como novit_api y la RLS activa.
// Cubre RN-ACT-11 (inclusiones, P-120 #219), RN-ACT-13 (% por empresa), RN-ACT-15 (sin arranque,
// decisión #41), RN-ACT-16 (Reenviar kit) y RN-SEG-08, con los casos CP-ACT-15, CP-ACT-24 y los
// propuestos y aprobados en P-125 (#225) CP-ACT-35, CP-ACT-36 y CP-ACT-37. Lo que la especificación
// no fijaba sigue P-149 (#295). Cada caso crea su aseguradora, empresas, pólizas y trabajadores.

type Servidor = Parameters<typeof request>[0];
interface Cuerpo {
  [k: string]: unknown;
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
interface Empresa {
  empresa_id: string;
  razon_social: string;
  aseguradora: { id: string; nombre: string };
  poliza: { id: string; numero: string; emitida_en: string; dias_desde_emision: number };
  trabajadores_planilla: number;
  activados: number;
  porcentaje: number;
  fuera_de_planilla: number;
  estado: string;
  contacto: { nombre: string; email: string | null; celular: string | null } | null;
  tiene_enlace: boolean;
}
interface Inclusion {
  id: string;
  estado: string;
  empresa_id: string;
  nro_documento: string;
  enviada_en: string | null;
}
interface Resumen {
  fecha_corte: string;
  alcance: string;
  indicadores: Record<string, number>;
  inclusiones: Inclusion[];
  empresas: Empresa[];
}
const c = (r: request.Response): Cuerpo => r.body as Cuerpo;

let app: NestExpressApplication;
let servidor: Servidor;
let bd: PrismaClient;
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();

beforeAll(async () => {
  if (!URL_PRUEBAS) throw new Error('Define DATABASE_URL_PRUEBAS para las pruebas de integración.');
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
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
  await soltarIntegraciones();
});

const esperarCola = () => app.get<ColasMemoria>(SERVICIO_COLAS).esperarVacia();
const letras = (n: number) =>
  Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(0, 24)]).join('');
/** Hoy en Lima, a medianoche UTC (como DATE). */
const hoy = () =>
  new Date(new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10) + 'T00:00:00Z');
const dias = (n: number) => new Date(hoy().getTime() + n * 86_400_000);

const como = (usuario: string) => ({
  get: (ruta: string) => request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario),
  post: (ruta: string, cuerpo: object = {}) =>
    request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario).send(cuerpo),
});

/** Respuesta binaria (el Excel) como Buffer. */
function binario(res: request.Response, fin: (e: Error | null, cuerpo: Buffer) => void): void {
  const partes: Buffer[] = [];
  res.on('data', (p: Buffer) => partes.push(p));
  res.on('end', () => {
    fin(null, Buffer.concat(partes));
  });
}

interface Aseguradora {
  id: string;
  admins: string[];
}

/** Aseguradora con una empresa base (la de crearEmpresa) y sus admin_aseguradora. */
async function aseguradora(admins = 1): Promise<Aseguradora & { empresaBase: string }> {
  const e = await crearEmpresa(bd, `Base ${letras(4)}`);
  const lista: string[] = [];
  for (let i = 0; i < admins; i += 1) {
    const a = await crearCuenta(bd, {
      empresaId: null,
      aseguradoraId: e.aseguradoraId,
      rol: 'admin_aseguradora',
      nombres: `Lucía ${i + 1}`,
    });
    lista.push(a.id);
  }
  return { id: e.aseguradoraId, admins: lista, empresaBase: e.empresaId };
}

interface EmpresaCreada {
  id: string;
  sede: string;
  poliza: string;
  numero: string;
  enlace: string | null;
  admin: string | null;
  razon_social: string;
}

/**
 * Empresa con póliza vigente, `total` trabajadores en planilla y `activos` activados, y su admin.
 * `emitida`: días desde emitida_en (null = no llegó; cuenta vigencia_desde).
 */
async function empresa(
  aseg: string,
  o: {
    nombre?: string;
    total: number;
    activos: number;
    emitida?: number | null;
    vigenciaDesde?: number;
    enlace?: boolean;
    admin?: boolean;
  },
): Promise<EmpresaCreada> {
  const sufijo = letras(6);
  const razon = o.nombre ?? `Empresa ${sufijo} S.A.C.`;
  const emp = await bd.empresa.create({
    data: {
      aseguradora_id: aseg,
      razon_social: razon,
      ruc: `20${String(randomInt(100_000_000, 999_999_999))}`,
      rubro: 'construccion',
      origen: 'emifast',
      estado: 'activa',
    },
  });
  const sede = await bd.sede.create({ data: { empresa_id: emp.id, nombre: 'Obra Lima' } });
  const emitida = o.emitida === undefined ? 30 : o.emitida;
  const poliza = await bd.polizaSctr.create({
    data: {
      empresa_id: emp.id,
      numero: `SCTR-HS-${sufijo}`,
      emitida_en: emitida === null ? null : dias(-emitida),
      vigencia_desde: dias(-(o.vigenciaDesde ?? 30)),
      vigencia_hasta: dias(300),
      estado: 'vigente',
      trabajadores_planilla: o.total,
    },
  });
  let enlace: string | null = null;
  if (o.enlace !== false) {
    const codigo = `HS-${sufijo}`;
    const en = await bd.enlaceActivacion.create({
      data: {
        empresa_id: emp.id,
        poliza_id: poliza.id,
        codigo,
        url: `https://escuela.prueba.pe/a/${codigo}`,
        qr_png_key: `activacion/${codigo}/qr.png`,
        activo: true,
      },
    });
    enlace = en.id;
  }
  for (let i = 0; i < o.total; i += 1) {
    const u = await bd.usuario.create({
      data: {
        empresa_id: emp.id,
        sede_id: sede.id,
        tipo_documento: 'dni',
        nro_documento: dniAleatorio(),
        nombres: 'Trabajador',
        apellido_paterno: `Planilla ${i}`,
        estado: i < o.activos ? 'activo' : 'pre_matriculado',
        origen: 'emifast',
        debe_cambiar_password: false,
      },
    });
    await bd.planillaTrabajador.create({
      data: { poliza_id: poliza.id, usuario_id: u.id, alta_en: dias(-30) },
    });
  }
  let admin: string | null = null;
  if (o.admin !== false) {
    const a = await crearCuenta(bd, { empresaId: emp.id, rol: 'admin_empresa', nombres: 'María' });
    await bd.usuario.update({ where: { id: a.id }, data: { celular: '987654321' } });
    admin = a.id;
  }
  return {
    id: emp.id,
    sede: sede.id,
    poliza: poliza.id,
    numero: poliza.numero,
    enlace,
    admin,
    razon_social: razon,
  };
}

/** Solicitud aprobada fuera de planilla con su inclusión (RN-ACT-10, RN-ACT-11). */
async function inclusion(
  e: EmpresaCreada,
  estado: 'pendiente' | 'enviada_emifast' | 'incluido' | 'descartado' = 'pendiente',
): Promise<{ id: string; dni: string; usuario: string }> {
  if (e.enlace === null) throw new Error('La empresa necesita enlace.');
  const dni = dniAleatorio();
  const u = await bd.usuario.create({
    data: {
      empresa_id: e.id,
      sede_id: e.sede,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: 'Carla',
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      email: `carla.${dni}@andina.pe`,
      estado: 'activo',
      origen: 'solicitud',
      debe_cambiar_password: false,
    },
  });
  const s = await bd.solicitudAcceso.create({
    data: {
      empresa_id: e.id,
      enlace_id: e.enlace,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres: 'Carla',
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      cargo: 'Operaria',
      sede_id: e.sede,
      correo: `carla.${dni}@andina.pe`,
      estado: 'aprobada',
      resuelto_en: new Date(),
      usuario_id: u.id,
      inclusion_sctr: estado,
    },
  });
  return { id: s.id, dni, usuario: u.id };
}

const superadmin = async () =>
  (await crearCuenta(bd, { empresaId: null, rol: 'superadmin', nombres: 'Nora' })).id;

async function resumen(usuario: string, consulta = '', marca?: string): Promise<Resumen> {
  const pedido = como(usuario).get(`/aseguradora/activacion${consulta}`);
  const r = await (marca === undefined ? pedido : pedido.set('X-Marca', marca));
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body as Resumen;
}

describe('GET /aseguradora/activacion (RN-ACT-13, RN-SEG-08)', () => {
  it('indicadores, % por empresa, fuera de planilla, contacto y estado de cada fila (P-149 #295)', async () => {
    const fe = await aseguradora();
    const andina = await empresa(fe.id, { nombre: 'Empresa Andina S.A.C.', total: 10, activos: 6 });
    const nueva = await empresa(fe.id, { total: 4, activos: 0, emitida: 2 });
    const sello = await empresa(fe.id, { total: 5, activos: 5 });
    await bd.selloCumplimiento.create({
      data: {
        empresa_id: sello.id,
        poliza_id: sello.poliza,
        estado: 'otorgado',
        pct_activacion: 100,
        otorgado_en: new Date(),
        ultimo_calculo: new Date(),
      },
    });
    const sinArranque = await empresa(fe.id, { total: 20, activos: 1, emitida: 9 });
    await inclusion(andina, 'pendiente');
    await inclusion(andina, 'enviada_emifast');
    await inclusion(andina, 'incluido');
    await inclusion(andina, 'descartado');

    const r = await resumen(fe.admins[0] as string);
    expect(r.alcance).toBe('aseguradora');
    const fila = (id: string) => r.empresas.find((e) => e.empresa_id === id);
    expect(r.empresas.map((e) => e.empresa_id).sort()).toEqual(
      [andina.id, nueva.id, sello.id, sinArranque.id].sort(),
    );
    expect(fila(andina.id)).toMatchObject({
      razon_social: 'Empresa Andina S.A.C.',
      trabajadores_planilla: 10,
      activados: 6,
      porcentaje: 60,
      fuera_de_planilla: 2,
      estado: 'en_curso',
      tiene_enlace: true,
      contacto: { nombre: 'María Quispe', celular: '987654321' },
    });
    expect(fila(andina.id)?.poliza.dias_desde_emision).toBe(30);
    expect(fila(nueva.id)).toMatchObject({ porcentaje: 0, estado: 'en_curso' });
    expect(fila(sello.id)).toMatchObject({ porcentaje: 100, estado: 'con_sello' });
    expect(fila(sinArranque.id)).toMatchObject({ porcentaje: 5, estado: 'sin_arranque' });
    expect(r.indicadores).toEqual({
      empresas_con_poliza: 4,
      emitidas_semana: 1,
      pre_matriculados: 39,
      activados: 12,
      porcentaje: 31,
      empresas_con_sello: 1,
    });
    // RN-ACT-11: la alerta lista las pendientes y las enviadas; incluidas y descartadas no.
    expect(r.inclusiones.map((i) => i.estado).sort()).toEqual(['enviada_emifast', 'pendiente']);
    expect(r.inclusiones.find((i) => i.estado === 'enviada_emifast')?.enviada_en).not.toBeNull();
    expect(r.inclusiones.find((i) => i.estado === 'pendiente')?.enviada_en).toBeNull();

    // Filtros «Sin arranque» y «Con sello»: los indicadores y la alerta no cambian.
    const sin = await resumen(fe.admins[0] as string, '?estado=sin_arranque');
    expect(sin.empresas.map((e) => e.empresa_id)).toEqual([sinArranque.id]);
    expect(sin.indicadores).toEqual(r.indicadores);
    const conSello = await resumen(fe.admins[0] as string, '?estado=con_sello');
    expect(conSello.empresas.map((e) => e.empresa_id)).toEqual([sello.id]);
    const malo = await como(fe.admins[0] as string).get('/aseguradora/activacion?estado=todas');
    expect(malo.status).toBe(422);
    expect(c(malo).error.codigo).toBe('VALIDACION');
  });

  it('CP-ACT-35: cada aseguradora ve solo sus empresas; el admin_empresa recibe 403; el superadmin ve las dos', async () => {
    const fe = await aseguradora();
    const otra = await aseguradora();
    const andina = await empresa(fe.id, { nombre: 'Empresa Andina S.A.C.', total: 2, activos: 1 });
    const ajena = await empresa(otra.id, { total: 3, activos: 0 });
    const incAjena = await inclusion(ajena, 'pendiente');

    const r = await resumen(fe.admins[0] as string);
    expect(r.empresas.map((e) => e.empresa_id)).toEqual([andina.id]);
    expect(r.inclusiones).toEqual([]);

    // La inclusión de la otra aseguradora: 404 sin revelar que existe (RN-SEG-08, decisión #9).
    const enviar = await como(fe.admins[0] as string).post(
      '/aseguradora/inclusiones/enviar-emifast',
      {
        ids: [incAjena.id],
      },
    );
    expect(enviar.status).toBe(404);
    expect(c(enviar).error.codigo).toBe('NO_ENCONTRADO');
    const descartar = await como(fe.admins[0] as string).post(
      `/aseguradora/inclusiones/${incAjena.id}/descartar`,
      { motivo: 'No renovará con FeSeguros' },
    );
    expect(descartar.status).toBe(404);
    const kit = await como(fe.admins[0] as string).post(`/aseguradora/empresas/${ajena.id}/kit`);
    expect(kit.status).toBe(404);
    expect(
      (await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: incAjena.id } })).inclusion_sctr,
    ).toBe('pendiente');

    // El admin_empresa de Andina no tiene activacion.aseguradora (05 §4).
    for (const ruta of ['/aseguradora/activacion']) {
      const r403 = await como(andina.admin as string).get(ruta);
      expect(r403.status).toBe(403);
      expect(c(r403).error.codigo).toBe('SIN_PERMISO');
    }
    const p403 = await como(andina.admin as string).post(
      '/aseguradora/inclusiones/enviar-emifast',
      {
        ids: [incAjena.id],
      },
    );
    expect(p403.status).toBe(403);

    // El superadmin ve las dos aseguradoras, de una en una (T-173 #626).
    const nora = await superadmin();
    const deFe = await resumen(nora, '', await claveDeMarca(bd, fe.id));
    expect(deFe.empresas.map((e) => e.empresa_id)).toContain(andina.id);
    expect(deFe.empresas.map((e) => e.empresa_id)).not.toContain(ajena.id);
    const sa = await resumen(nora, '', await claveDeMarca(bd, otra.id));
    expect(sa.alcance).toBe('todo');
    const ids = sa.empresas.map((e) => e.empresa_id);
    expect(ids).toContain(ajena.id);
    expect(ids).not.toContain(andina.id);
    expect(sa.inclusiones.map((i) => i.id)).toContain(incAjena.id);
    expect(sa.empresas.find((e) => e.empresa_id === ajena.id)?.aseguradora.id).toBe(otra.id);
  });

  it('sin sesión responde 401', async () => {
    const r = await request(servidor).get('/v1/aseguradora/activacion');
    expect(r.status).toBe(401);
  });
});

describe('Inclusiones SCTR (RN-ACT-11, P-120 #219)', () => {
  it('CP-ACT-36: las 2 pendientes salen en el Excel, pasan a enviada_emifast con la auditoría y siguen fuera del %', async () => {
    const fe = await aseguradora();
    const andina = await empresa(fe.id, { nombre: 'Empresa Andina S.A.C.', total: 10, activos: 3 });
    const a = await inclusion(andina);
    const b = await inclusion(andina);
    const admin = fe.admins[0] as string;
    const antes = (await resumen(admin)).empresas[0];

    const r = await como(admin)
      .post('/aseguradora/inclusiones/enviar-emifast', { ids: [a.id, b.id] })
      .buffer(true)
      .parse(binario);
    expect(r.status).toBe(200);
    expect(r.headers['content-type']).toContain('spreadsheetml');
    expect(r.headers['content-disposition']).toMatch(
      /attachment; filename="inclusiones-emifast-\d{4}-\d{2}-\d{2}\.xlsx"/,
    );
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(r.body as ArrayBuffer);
    const hoja = libro.getWorksheet('Inclusiones SCTR');
    expect(hoja?.getRow(3).values).toEqual([undefined, ...COLUMNAS_INCLUSIONES]);
    const filas = [4, 5].map((n) => hoja?.getRow(n).values as unknown[]);
    const empresaFila = await bd.empresa.findUniqueOrThrow({ where: { id: andina.id } });
    expect(filas.map((f) => f[5]).sort()).toEqual([a.dni, b.dni].sort());
    for (const f of filas) {
      expect(f.slice(1, 5)).toEqual([
        empresaFila.ruc,
        'Empresa Andina S.A.C.',
        andina.numero,
        'DNI',
      ]);
      expect(f.slice(6, 11)).toEqual(['Carla', 'Rojas', 'Vega', 'Operaria', 'Obra Lima']);
      expect(f[11]).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
    }

    const despues = await bd.solicitudAcceso.findMany({ where: { id: { in: [a.id, b.id] } } });
    expect(despues.map((s) => s.inclusion_sctr)).toEqual(['enviada_emifast', 'enviada_emifast']);
    const auditoria = await bd.registroAuditoria.findMany({
      where: { accion: 'inclusion.enviar_emifast', entidad_id: { in: [a.id, b.id] } },
    });
    expect(auditoria).toHaveLength(2);
    for (const x of auditoria) {
      expect(x.usuario_id).toBe(admin);
      expect(x.empresa_id).toBe(andina.id);
      expect(x.antes).toEqual({ inclusion_sctr: 'pendiente' });
      expect(x.despues).toMatchObject({ inclusion_sctr: 'enviada_emifast', modo: 'excel' });
    }
    // RN-ACT-11: siguen sin contar en el % hasta que lleguen en una planilla.
    const ahora = (await resumen(admin)).empresas[0];
    expect(ahora).toMatchObject({
      trabajadores_planilla: antes?.trabajadores_planilla,
      activados: antes?.activados,
      porcentaje: antes?.porcentaje,
      fuera_de_planilla: 2,
    });
    expect((await resumen(admin)).inclusiones.every((i) => i.estado === 'enviada_emifast')).toBe(
      true,
    );
  });

  it('08: una inclusión que ya no está pendiente responde 409 TRANSICION_INVALIDA y no se marca ninguna', async () => {
    const fe = await aseguradora();
    const andina = await empresa(fe.id, { total: 1, activos: 0 });
    const pendiente = await inclusion(andina);
    const enviada = await inclusion(andina, 'enviada_emifast');
    const r = await como(fe.admins[0] as string).post('/aseguradora/inclusiones/enviar-emifast', {
      ids: [pendiente.id, enviada.id],
    });
    expect(r.status).toBe(409);
    expect(c(r).error.codigo).toBe('TRANSICION_INVALIDA');
    expect(c(r).error.mensaje).toBe('Esta inclusión ya no está pendiente. Actualiza la lista.');
    expect(
      (await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: pendiente.id } })).inclusion_sctr,
    ).toBe('pendiente');
    const vacio = await como(fe.admins[0] as string).post(
      '/aseguradora/inclusiones/enviar-emifast',
      {
        ids: [],
      },
    );
    expect(vacio.status).toBe(422);
    expect(c(vacio).error.fields?.[0]?.mensaje).toBe('Elige al menos una inclusión.');
  });

  it('CP-ACT-37: descarta con motivo (auditoría), sale de la alerta y no se descarta dos veces', async () => {
    const fe = await aseguradora();
    const andina = await empresa(fe.id, { total: 1, activos: 0 });
    const enviada = await inclusion(andina, 'enviada_emifast');
    const admin = fe.admins[0] as string;

    const sinMotivo = await como(admin).post(`/aseguradora/inclusiones/${enviada.id}/descartar`, {
      motivo: ' ',
    });
    expect(sinMotivo.status).toBe(422);
    expect(c(sinMotivo).error.fields).toEqual([
      {
        campo: 'motivo',
        codigo: 'RN-ACT-11',
        mensaje: 'Escribe el motivo del descarte (3 a 200 caracteres).',
      },
    ]);

    const r = await como(admin).post(`/aseguradora/inclusiones/${enviada.id}/descartar`, {
      motivo: 'No renovará con FeSeguros',
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toEqual({ id: enviada.id, estado: 'descartado' });
    expect(
      (await bd.solicitudAcceso.findUniqueOrThrow({ where: { id: enviada.id } })).inclusion_sctr,
    ).toBe('descartado');
    const aud = await bd.registroAuditoria.findFirstOrThrow({
      where: { accion: 'inclusion.descartar', entidad_id: enviada.id },
    });
    expect(aud.usuario_id).toBe(admin);
    expect(aud.antes).toEqual({ inclusion_sctr: 'enviada_emifast' });
    expect(aud.despues).toEqual({
      inclusion_sctr: 'descartado',
      motivo: 'No renovará con FeSeguros',
    });
    expect((await resumen(admin)).inclusiones).toEqual([]);
    expect((await resumen(admin)).empresas[0]?.fuera_de_planilla).toBe(0);

    const otraVez = await como(admin).post(`/aseguradora/inclusiones/${enviada.id}/descartar`, {
      motivo: 'No renovará con FeSeguros',
    });
    expect(otraVez.status).toBe(409);
    expect(c(otraVez).error.codigo).toBe('TRANSICION_INVALIDA');
    // Una incluida tampoco se descarta (08).
    const incluida = await inclusion(andina, 'incluido');
    const r409 = await como(admin).post(`/aseguradora/inclusiones/${incluida.id}/descartar`, {
      motivo: 'No renovará con FeSeguros',
    });
    expect(r409.status).toBe(409);
  });

  it('el superadmin también envía y descarta (activacion.aseguradora: todo)', async () => {
    const fe = await aseguradora();
    const andina = await empresa(fe.id, { total: 1, activos: 0 });
    const x = await inclusion(andina);
    const sa = await superadmin();
    const r = await como(sa).post(`/aseguradora/inclusiones/${x.id}/descartar`, {
      motivo: 'Cambio de aseguradora',
    });
    expect(r.status).toBe(200);
  });
});

describe('RN-ACT-15 · sin arranque (decisión #41)', () => {
  const servicio = () => app.get(ActivacionAseguradoraService);

  it('CP-ACT-15 y CP-ACT-24: dos empresas con 10 % a los 7 días avisan a los 2 admin de la aseguradora, una vez por empresa y sin tareas', async () => {
    const fe = await aseguradora(2);
    const conEmision = await empresa(fe.id, { total: 10, activos: 1, emitida: 7 });
    const sinEmision = await empresa(fe.id, {
      total: 10,
      activos: 1,
      emitida: null,
      vigenciaDesde: 7,
    });
    const seisDias = await empresa(fe.id, { total: 10, activos: 0, emitida: 6 });
    const quince = await empresa(fe.id, { total: 20, activos: 3, emitida: 10 });
    const empresas = [conEmision.id, sinEmision.id, seisDias.id, quince.id];

    const primera = await servicio().revisarSinArranque(new Date(), empresas);
    await esperarCola();
    expect(primera).toEqual({ revisadas: 4, sin_arranque: 2, avisos: 4 });

    for (const admin of fe.admins) {
      const envios = await bd.envioMensaje.findMany({
        where: { usuario_id: admin, plantilla: { clave: 'activacion_sin_arranque' } },
        select: { canal: true },
      });
      // Un correo por cada empresa, nunca por WhatsApp (RN-ACT-06).
      expect(envios.map((e) => e.canal)).toEqual(['correo', 'correo']);
      const campana = await bd.notificacion.findMany({
        where: { usuario_id: admin, tipo: 'activacion' },
        orderBy: { titulo: 'asc' },
      });
      expect(campana.map((n) => n.titulo).sort()).toEqual(
        [
          `${conEmision.razon_social} sigue sin arranque: 10 % activado`,
          `${sinEmision.razon_social} sigue sin arranque: 10 % activado`,
        ].sort(),
      );
      expect(campana.every((n) => n.enlace === '/consola/activacion?estado=sin_arranque')).toBe(
        true,
      );
    }

    // P-149: una segunda entrega no repite el aviso de la misma póliza.
    await servicio().revisarSinArranque(new Date(), empresas);
    await esperarCola();
    const contar = async (admin: string) => ({
      envios: await bd.envioMensaje.count({
        where: { usuario_id: admin, plantilla: { clave: 'activacion_sin_arranque' } },
      }),
      campana: await bd.notificacion.count({ where: { usuario_id: admin, tipo: 'activacion' } }),
    });
    for (const admin of fe.admins) expect(await contar(admin)).toEqual({ envios: 2, campana: 2 });

    // Al día siguiente la de 6 días cumple 7 con 0 %: solo se suma su aviso.
    const manana = await servicio().revisarSinArranque(new Date(Date.now() + 86_400_000), empresas);
    await esperarCola();
    expect(manana.sin_arranque).toBe(3);
    for (const admin of fe.admins) expect(await contar(admin)).toEqual({ envios: 3, campana: 3 });

    // Las dos aparecen en el filtro «Sin arranque».
    const r = await resumen(fe.admins[0] as string, '?estado=sin_arranque');
    expect(r.empresas.map((e) => e.empresa_id).sort()).toEqual(
      [conEmision.id, sinEmision.id].sort(),
    );

    // El correo lleva los datos de la empresa y el enlace a la consola.
    const envio = await bd.envioMensaje.findFirstOrThrow({
      where: { usuario_id: fe.admins[0], plantilla: { clave: 'activacion_sin_arranque' } },
      include: { plantilla: true },
    });
    expect(envio.plantilla.asunto).toBe(
      '{{empresa}} sigue sin arranque en la Escuela de Prevención',
    );
  });

  it('una empresa suspendida no avisa', async () => {
    const fe = await aseguradora();
    const e = await empresa(fe.id, { total: 10, activos: 0, emitida: 8 });
    await bd.empresa.update({ where: { id: e.id }, data: { estado: 'suspendida' } });
    const r = await servicio().revisarSinArranque(new Date(), [e.id]);
    expect(r).toEqual({ revisadas: 0, sin_arranque: 0, avisos: 0 });
  });
});

describe('RN-ACT-16 · Reenviar kit (P-149 #295)', () => {
  it('reenvía el Kit por correo al admin con el afiche y el QR; un doble clic no lo duplica', async () => {
    const fe = await aseguradora();
    const andina = await empresa(fe.id, { total: 2, activos: 0 });
    const admin = fe.admins[0] as string;
    const r = await como(admin).post(`/aseguradora/empresas/${andina.id}/kit`);
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    expect(r.body).toEqual({
      destinatarios: 1,
      mensaje: 'Kit de arranque reenviado por correo a María Quispe.',
    });
    await como(admin).post(`/aseguradora/empresas/${andina.id}/kit`).expect(202);
    await esperarCola();
    const envios = await bd.envioMensaje.findMany({
      where: { usuario_id: andina.admin ?? '', plantilla: { clave: 'kit_arranque' } },
    });
    expect(envios.map((e) => e.canal)).toEqual(['correo']);
    expect(
      await bd.registroAuditoria.count({
        where: { accion: 'activacion.reenviar_kit', entidad_id: andina.id },
      }),
    ).toBe(2);
  });

  it('sin enlace o sin admin con correo responde 409 CONFLICTO', async () => {
    const fe = await aseguradora();
    const sinEnlace = await empresa(fe.id, { total: 1, activos: 0, enlace: false });
    const sinAdmin = await empresa(fe.id, { total: 1, activos: 0, admin: false });
    const admin = fe.admins[0] as string;
    const a = await como(admin).post(`/aseguradora/empresas/${sinEnlace.id}/kit`);
    expect(a.status).toBe(409);
    expect(c(a).error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'La empresa aún no tiene enlace de activación.',
    });
    const b = await como(admin).post(`/aseguradora/empresas/${sinAdmin.id}/kit`);
    expect(b.status).toBe(409);
    expect(c(b).error.mensaje).toBe(
      'La empresa no tiene un admin con correo. Nombra uno desde Clientes.',
    );
    expect(
      (await resumen(admin)).empresas.find((e) => e.empresa_id === sinAdmin.id)?.contacto,
    ).toBeNull();
  });
});

describe('OpenAPI', () => {
  it('los 4 endpoints de Activación por empresa están documentados con su token y errores', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    const doc = r.body as {
      paths: Record<
        string,
        Record<string, { security?: unknown[]; responses: Record<string, unknown> }>
      >;
    };
    const rutas: [string, string, string[]][] = [
      ['/v1/aseguradora/activacion', 'get', ['200', '401', '403', '404', '422']],
      [
        '/v1/aseguradora/inclusiones/enviar-emifast',
        'post',
        ['200', '401', '403', '404', '409', '422'],
      ],
      [
        '/v1/aseguradora/inclusiones/{id}/descartar',
        'post',
        ['200', '401', '403', '404', '409', '422'],
      ],
      ['/v1/aseguradora/empresas/{empresa_id}/kit', 'post', ['202', '401', '403', '404', '409']],
    ];
    for (const [ruta, metodo, codigos] of rutas) {
      const op = doc.paths[ruta]?.[metodo];
      expect(op?.security, ruta).toEqual([{ bearer: [] }]);
      expect(Object.keys(op?.responses ?? {}), ruta).toEqual(expect.arrayContaining(codigos));
    }
  });
});
