import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { COLUMNAS_CALIFICACIONES, diasParaVencer, fechaDeLima } from '@novit/reglas';
import ExcelJS from 'exceljs';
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
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  candadoIntegraciones,
  CABECERA_USUARIO_PRUEBA,
  configuracionDePrueba,
  tokenDesdeBase,
  correoLocalDe,
} from './utilidades.js';
import { clienteDuenio } from './datos-acceso.js';

// El correo de la plataforma es una fila única y otro archivo la cambia (CP-NOT-24): se toma el turno
// compartido para que sus correos no se desvíen mientras corren estas pruebas.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

// HU-A06 · Calificaciones (#72) contra PostgreSQL real, con la RLS (#52) y la API conectada como
// novit_api (#142). RN-CER-07, RN-CER-08, RN-CER-09, RN-SEG-08 y RN-SEG-12. Casos CP-CAL-01 a 07,
// la parte «Requieren acción» de CP-EVA-05 y CP-CER-02, y CP-CAL-08, CP-CAL-09 y CP-CAL-10
// (aprobados en P-108, #206).

type Servidor = Parameters<typeof request>[0];

const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const HORA = 3_600_000;
const DIA = 24 * HORA;
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const hoyIso = () => fechaDeLima(new Date()).toISOString().slice(0, 10);
const masDias = (n: number) =>
  new Date(fechaDeLima(new Date()).getTime() + n * DIA).toISOString().slice(0, 10);

interface Fila {
  matricula_id: string;
  usuario: { id: string; nombre: string; nro_documento: string; sede: { id: string } | null };
  empresa: { id: string };
  curso: { id: string; titulo: string };
  avance_pct: number;
  nota_final: number | null;
  nota_minima: number;
  intentos: number;
  estado: { codigo: string; etiqueta: string };
  requiere_accion: boolean;
  texto_puede_rendir: string | null;
  fecha_evaluacion: string | null;
  vence_en: string | null;
  dias_para_vencer: number | null;
  certificado: { codigo: string; revocado: boolean } | null;
  recertificacion: { estado: { codigo: string }; avance_pct: number } | null;
}

interface Trabajador {
  usuario: { id: string; nombre: string };
  estado: { codigo: string };
  requiere_accion: boolean;
  cursos: Fila[];
}

interface Exportacion {
  id: string;
  estado: string;
  filas: number;
  por_correo: boolean;
  mensaje: string | null;
  url: string | null;
  archivo: string | null;
  expira_en: string;
}

interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}

describe('HU-A06 · Calificaciones (#72)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let colas: ColasMemoria;
  let correo: CorreoLocal;
  let archivos: AlmacenArchivos;
  let rolTrabajador: string;
  let alt: CursoCreado;
  let sst: CursoCreado;
  let rcp: CursoCreado;
  /** Curso del catálogo general, para las otras empresas. */
  let general: CursoCreado;
  const t = {} as Record<
    | 'desaprobadoConIntentos'
    | 'matRosa'
    | 'sinIntentos'
    | 'tresIntentos'
    | 'vencido'
    | 'porVencer'
    | 'matDavid'
    | 'recertDavid'
    | 'revocado'
    | 'noIniciado',
    string
  >;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    const categoria = await crearCategoria(bd, 'Seguridad');
    alt = await crearCurso(bd, {
      categoria,
      empresa: e.andina,
      titulo: `Trabajos en altura ${e.sufijo}`,
      obligatorio: true,
      evaluacion: { nota_minima: 14, espera_horas: 24 },
    });
    sst = await crearCurso(bd, {
      categoria,
      empresa: e.andina,
      titulo: `Seguridad y Salud en el Trabajo ${e.sufijo}`,
      obligatorio: true,
      evaluacion: {},
    });
    rcp = await crearCurso(bd, {
      categoria,
      empresa: e.andina,
      titulo: `Primeros auxilios y RCP ${e.sufijo}`,
      evaluacion: { nota_minima: 16 },
    });
    general = await crearCurso(bd, { categoria, titulo: `Uso correcto de EPP ${e.sufijo}` });
    await prepararDatos();

    const config = configuracionDePrueba({
      DATABASE_URL: url,
      WEB_ORIGEN: 'https://web.prueba.pe',
    });
    // RN-NOT-02: el aviso de la exportación grande (CP-CAL-06) sale de día; el reloj fija las 10:00
    // de Lima para que la prueba no dependa de la hora en que corre.
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    })
      .overrideProvider(RELOJ_NOTIFICACIONES)
      .useValue({ ahora: () => new Date(`${hoyIso()}T15:00:00Z`) })
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
    colas = app.get(SERVICIO_COLAS);
    correo = correoLocalDe(app);
    archivos = app.get(ALMACEN_ARCHIVOS);
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  // ── Datos ─────────────────────────────────────────────────────────────────

  async function trabajador(
    nombres: string,
    paterno: string,
    sede: string,
    empresa = e.andina,
  ): Promise<string> {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: sede,
        puesto_id: empresa === e.andina ? e.puestos.soldador : null,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: paterno,
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  }

  async function matricula(d: {
    usuario: string;
    curso: CursoCreado;
    estado:
      | 'no_iniciado'
      | 'en_curso'
      | 'completado'
      | 'aprobado'
      | 'desaprobado'
      | 'vencido'
      | 'cerrado';
    avance?: number;
    nota?: number | null;
    nota_minima?: number;
    intentos?: number;
    origen?: 'admin' | 'recertificacion' | 'autoinscripcion';
    empresa?: string;
    creado?: Date;
  }): Promise<string> {
    return (
      await bd.matricula.create({
        data: {
          empresa_id: d.empresa ?? e.andina,
          usuario_id: d.usuario,
          curso_id: d.curso.id,
          origen: d.origen ?? 'admin',
          estado: d.estado,
          avance_pct: d.avance ?? 0,
          nota_minima: d.nota_minima ?? 14,
          version_curso: 1,
          nota_final: d.nota ?? null,
          intentos_usados: d.intentos ?? 0,
          creado_en: d.creado ?? new Date(),
        },
      })
    ).id;
  }

  async function intento(
    matriculaId: string,
    curso: CursoCreado,
    nro: number,
    nota: number,
    hace: number,
  ) {
    const enviado = new Date(Date.now() - hace);
    await bd.intento.create({
      data: {
        evaluacion_id: curso.evaluacion as string,
        matricula_id: matriculaId,
        nro,
        preguntas_sorteadas: [],
        estado: 'enviado',
        iniciado_en: new Date(enviado.getTime() - 20 * 60_000),
        enviado_en: enviado,
        nota,
        aprobado: nota >= 14,
      },
    });
  }

  async function certificado(d: {
    matricula: string;
    usuario: string;
    curso: CursoCreado;
    nota: number;
    emitido: string;
    vence: string;
    estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado';
  }): Promise<string> {
    const codigo = `FS-${d.curso.codigo}-${d.emitido.slice(0, 4)}-${randomUUID()
      .replace(/[^0-9A-F]/gi, '')
      .toUpperCase()
      .replace(/[ILOU]/g, '0')
      .slice(0, 8)}`;
    return (
      await bd.certificado.create({
        data: {
          empresa_id: e.andina,
          matricula_id: d.matricula,
          usuario_id: d.usuario,
          curso_id: d.curso.id,
          codigo,
          nota: d.nota,
          emitido_en: dia(d.emitido),
          vence_en: dia(d.vence),
          estado: d.estado,
          pdf_key: `certificados/prueba/${codigo}.pdf`,
          hash_verificacion: 'a'.repeat(64),
        },
      })
    ).id;
  }

  async function prepararDatos(): Promise<void> {
    // CP-CAL-07: avance 100 %, un intento con 12.0 y 2 disponibles; y otro con avance 100 % sin intentos.
    t.desaprobadoConIntentos = e.usuarios.rosaLima;
    t.matRosa = await matricula({
      usuario: t.desaprobadoConIntentos,
      curso: alt,
      estado: 'completado',
      avance: 100,
      nota: 12,
      intentos: 1,
    });
    await intento(t.matRosa, alt, 1, 12, 2 * HORA);
    t.sinIntentos = await trabajador('Óscar', 'Benites', e.sedes.lima);
    await matricula({ usuario: t.sinIntentos, curso: alt, estado: 'completado', avance: 100 });

    // CP-EVA-05: tres intentos desaprobados (la matrícula quedó desaprobado).
    t.tresIntentos = await trabajador('Walter', 'Quispe', e.sedes.lima);
    const m3 = await matricula({
      usuario: t.tresIntentos,
      curso: alt,
      estado: 'desaprobado',
      avance: 100,
      nota: 12,
      intentos: 3,
    });
    for (const [k, nota] of [10, 11, 12].entries())
      await intento(m3, alt, k + 1, nota, (80 - k * 26) * HORA);

    // CP-CER-02: certificado vencido (vence_en = ayer) con su recertificación sin iniciar.
    t.vencido = e.usuarios.elenaCallao;
    const mv = await matricula({
      usuario: t.vencido,
      curso: alt,
      estado: 'aprobado',
      avance: 100,
      nota: 16,
      intentos: 1,
      creado: new Date(Date.now() - 400 * DIA),
    });
    await certificado({
      matricula: mv,
      usuario: t.vencido,
      curso: alt,
      nota: 16,
      emitido: '2025-12-01',
      vence: masDias(-1),
      estado: 'vencido',
    });
    await matricula({
      usuario: t.vencido,
      curso: alt,
      estado: 'no_iniciado',
      origen: 'recertificacion',
    });

    // CP-CAL-09: RCP por vencer (15.0, 1 intento) y su recertificación en_curso al 40 %.
    t.porVencer = await trabajador('David', 'Pari', e.sedes.lima);
    t.matDavid = await matricula({
      usuario: t.porVencer,
      curso: rcp,
      estado: 'aprobado',
      avance: 100,
      nota: 15,
      nota_minima: 14,
      intentos: 1,
      creado: new Date(Date.now() - 360 * DIA),
    });
    await certificado({
      matricula: t.matDavid,
      usuario: t.porVencer,
      curso: rcp,
      nota: 15,
      emitido: '2025-12-20',
      vence: masDias(10),
      estado: 'por_vencer',
    });
    t.recertDavid = await matricula({
      usuario: t.porVencer,
      curso: rcp,
      estado: 'en_curso',
      avance: 40,
      origen: 'recertificacion',
    });
    // El mismo trabajador, aprobado vigente en SST.
    const msst = await matricula({
      usuario: t.porVencer,
      curso: sst,
      estado: 'aprobado',
      avance: 100,
      nota: 18,
      intentos: 2,
    });
    await certificado({
      matricula: msst,
      usuario: t.porVencer,
      curso: sst,
      nota: 18,
      emitido: '2026-10-01',
      vence: '2027-10-01',
      estado: 'vigente',
    });

    // P-97: certificado revocado → «Vencido» con «Revocado».
    t.revocado = await trabajador('Norma', 'Huamán', e.sedes.lima);
    const mr = await matricula({
      usuario: t.revocado,
      curso: sst,
      estado: 'aprobado',
      avance: 100,
      nota: 17,
      intentos: 1,
    });
    await certificado({
      matricula: mr,
      usuario: t.revocado,
      curso: sst,
      nota: 17,
      emitido: '2026-09-01',
      vence: '2027-09-01',
      estado: 'revocado',
    });

    // No iniciado, y una matrícula cerrada que no cuenta.
    t.noIniciado = await trabajador('Ana', 'Zapata', e.sedes.callao);
    await matricula({ usuario: t.noIniciado, curso: sst, estado: 'no_iniciado' });
    await matricula({ usuario: t.noIniciado, curso: rcp, estado: 'cerrado', avance: 30 });

    // Aislamiento: Constructora Arequipa.
    await matricula({
      usuario: e.usuarios.joseArequipa,
      curso: general,
      estado: 'en_curso',
      avance: 50,
      empresa: e.arequipa,
    });
  }

  // ── Apoyo ─────────────────────────────────────────────────────────────────

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object, clave?: string) => {
        const r = s(request(servidor).post(`/v1${ruta}`));
        if (clave !== undefined) r.set('Idempotency-Key', clave);
        return r.send(cuerpo);
      },
    };
  };
  const admin = () => como(e.usuarios.adminAndina);
  const error = (r: request.Response) => (r.body as CuerpoError).error;

  async function detalle(usuario: string, query = ''): Promise<Fila[]> {
    const filas: Fila[] = [];
    for (let page = 1; ; page++) {
      const r = await como(usuario).get(`/calificaciones?vista=detalle&page=${page}${query}`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const cuerpo = r.body as { datos: Fila[]; total: number; por_pagina: number };
      filas.push(...cuerpo.datos);
      if (page * cuerpo.por_pagina >= cuerpo.total) return filas;
    }
  }
  const de = (filas: Fila[], usuario: string, curso: CursoCreado) =>
    filas.filter((f) => f.usuario.id === usuario && f.curso.id === curso.id);

  async function exportarYProcesar(
    usuario: string,
    cuerpo: object,
  ): Promise<{ exportacion: Exportacion; contenido: Buffer }> {
    const r = await como(usuario).post('/calificaciones/exportaciones', cuerpo, randomUUID());
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    const creada = r.body as Exportacion;
    await colas.esperarVacia();
    const g = await como(usuario).get(`/exportaciones/${creada.id}`);
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    const exportacion = g.body as Exportacion;
    expect(exportacion.estado).toBe('lista');
    expect(exportacion.url).toEqual(expect.any(String));
    const clave = new URL(exportacion.url as string).searchParams.get('clave') as string;
    const contenido = await archivos.leer(clave);
    expect(contenido).not.toBeNull();
    return { exportacion, contenido: contenido as Buffer };
  }

  async function leerExcel(contenido: Buffer): Promise<ExcelJS.Worksheet> {
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(new Uint8Array(contenido).buffer);
    const hoja = libro.getWorksheet('Calificaciones');
    if (hoja === undefined) throw new Error('Falta la hoja Calificaciones.');
    return hoja;
  }

  // ── RN-CER-07 · estados ───────────────────────────────────────────────────

  it('CP-CAL-07: «Desaprobado» con «Puede volver a rendir el {fecha}» y «En curso» sin intentos', async () => {
    const filas = await detalle(e.usuarios.adminAndina, `&curso_id=${alt.id}`);
    const [rosa] = de(filas, t.desaprobadoConIntentos, alt);
    expect(rosa?.estado.codigo).toBe('desaprobado');
    expect(rosa?.requiere_accion).toBe(true);
    expect(rosa?.texto_puede_rendir).toMatch(/^Puede volver a rendir el \d{2}\/\d{2}\/\d{4}$/);
    const [oscar] = de(filas, t.sinIntentos, alt);
    expect(oscar?.estado.codigo).toBe('en_curso');
    expect(oscar?.requiere_accion).toBe(false);
    const requieren = await detalle(e.usuarios.adminAndina, '&estado=requieren_accion');
    expect(de(requieren, t.desaprobadoConIntentos, alt)).toHaveLength(1);
    expect(de(requieren, t.sinIntentos, alt)).toHaveLength(0);
    // La matrícula sigue en completado.
    const m = await bd.matricula.findUniqueOrThrow({ where: { id: t.matRosa } });
    expect(m.estado).toBe('completado');
  });

  it('CP-EVA-05: el admin ve al trabajador con tres intentos desaprobados en «Requieren acción»', async () => {
    const r = await admin().get('/calificaciones?estado=requieren_accion');
    expect(r.status).toBe(200);
    const trabajadores = (r.body as { datos: Trabajador[] }).datos;
    const walter = trabajadores.find((x) => x.usuario.id === t.tresIntentos);
    expect(walter?.estado.codigo).toBe('desaprobado');
    expect(walter?.requiere_accion).toBe(true);
    const [fila] = de(await detalle(e.usuarios.adminAndina), t.tresIntentos, alt);
    expect(fila?.intentos).toBe(3);
    // Agotó los intentos: no hay «Puede volver a rendir».
    expect(fila?.texto_puede_rendir).toBeNull();
  });

  it('CP-CER-02: el certificado vencido aparece en «Requieren acción»', async () => {
    const filas = await detalle(e.usuarios.adminAndina, '&estado=requieren_accion');
    const [elena] = de(filas, t.vencido, alt);
    expect(elena?.estado.codigo).toBe('vencido');
    expect(elena?.dias_para_vencer).toBe(-1);
    expect(elena?.certificado?.codigo).toMatch(/^FS-/);
  });

  it('CP-CAL-09: una fila por trabajador y curso con recertificación', async () => {
    let filas = de(await detalle(e.usuarios.adminAndina), t.porVencer, rcp);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      estado: { codigo: 'por_vencer', etiqueta: 'Por vencer' },
      avance_pct: 100,
      nota_final: 15,
      intentos: 1,
      matricula_id: t.matDavid,
      recertificacion: { estado: { codigo: 'en_curso' }, avance_pct: 40 },
      dias_para_vencer: 10,
    });
    // Aprueba la recertificación con 18.0: su certificado nuevo pasa a ser el más reciente.
    await bd.matricula.update({
      where: { id: t.recertDavid },
      data: { estado: 'aprobado', avance_pct: 100, nota_final: 18, intentos_usados: 1 },
    });
    await certificado({
      matricula: t.recertDavid,
      usuario: t.porVencer,
      curso: rcp,
      nota: 18,
      emitido: hoyIso(),
      vence: masDias(365),
      estado: 'vigente',
    });
    filas = de(await detalle(e.usuarios.adminAndina), t.porVencer, rcp);
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      estado: { codigo: 'aprobado' },
      nota_final: 18,
      matricula_id: t.recertDavid,
      recertificacion: null,
    });
  });

  it('P-97: el certificado revocado se ve «Vencido» con «Revocado» y entra en «Requieren acción»', async () => {
    const [norma] = de(
      await detalle(e.usuarios.adminAndina, '&estado=requieren_accion'),
      t.revocado,
      sst,
    );
    expect(norma?.estado.codigo).toBe('vencido');
    expect(norma?.certificado?.revocado).toBe(true);
  });

  it('RN-CER-07: la matrícula cerrada no cuenta', async () => {
    const filas = await detalle(e.usuarios.adminAndina);
    expect(de(filas, t.noIniciado, rcp)).toHaveLength(0);
    expect(de(filas, t.noIniciado, sst)[0]?.estado.codigo).toBe('no_iniciado');
  });

  // ── CP-CAL-01 a 03 · dashboard ────────────────────────────────────────────

  it('CP-CAL-01: KPIs, gráficos y lista por trabajador con primero los que requieren acción', async () => {
    const r = await admin().get('/calificaciones/resumen');
    expect(r.status).toBe(200);
    const filas = await detalle(e.usuarios.adminAndina);
    const conNota = filas.filter((f) => f.nota_final !== null);
    const i = r.body.indicadores as Record<string, unknown>;
    expect(i.evaluaciones).toBe(conNota.length);
    const suma = conNota.reduce((a, f) => a + (f.nota_final as number), 0);
    expect(i.promedio).toBe(Math.round((suma / conNota.length) * 10) / 10);
    expect(i.desaprobados).toBe(filas.filter((f) => f.estado.codigo === 'desaprobado').length);
    expect(i.recertificacion).toMatchObject({
      vencidos: filas.filter((f) => f.estado.codigo === 'vencido').length,
    });
    expect((r.body.distribucion as unknown[]).length).toBe(4);
    expect((r.body.por_curso as { id: string }[]).map((c) => c.id).sort()).toEqual(
      [alt.id, rcp.id, sst.id].sort(),
    );
    expect((r.body.por_sede as { id: string }[]).map((s) => s.id).sort()).toEqual(
      [e.sedes.lima, e.sedes.callao].sort(),
    );
    expect(r.body.filas_total).toBe(filas.length);

    const lista = await admin().get('/calificaciones');
    const trabajadores = (lista.body as { datos: Trabajador[] }).datos;
    const primeroSin = trabajadores.findIndex((x) => !x.requiere_accion);
    expect(primeroSin).toBeGreaterThan(0);
    expect(trabajadores.slice(primeroSin).every((x) => !x.requiere_accion)).toBe(true);
  });

  it('CP-CAL-02: filtrar por curso filtra la pantalla y el gráfico por curso sigue con todos', async () => {
    const r = await admin().get(`/calificaciones/resumen?curso_id=${alt.id}`);
    expect(r.status).toBe(200);
    expect((r.body.por_curso as unknown[]).length).toBe(3);
    const filas = await detalle(e.usuarios.adminAndina, `&curso_id=${alt.id}`);
    expect(filas.every((f) => f.curso.id === alt.id)).toBe(true);
    expect(r.body.filas_filtradas).toBe(filas.length);
  });

  it('CP-CAL-03: buscar por DNI trae solo a esa persona', async () => {
    const dni = (await bd.usuario.findUniqueOrThrow({ where: { id: t.sinIntentos } }))
      .nro_documento;
    const r = await admin().get(`/calificaciones?q=${dni}`);
    const datos = (r.body as { datos: Trabajador[] }).datos;
    expect(datos.map((x) => x.usuario.nombre)).toEqual(['Óscar Benites']);
  });

  it('CP-CAL-10: indicadores con notas decimales y nota mínima propia', async () => {
    const empresa = (
      await bd.empresa.create({
        data: {
          aseguradora_id: e.feseguros,
          razon_social: `Indicadores ${e.sufijo} S.A.C.`,
          ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      })
    ).id;
    const sede = (await bd.sede.create({ data: { empresa_id: empresa, nombre: 'Planta' } })).id;
    for (const [nota, minima] of [
      [10.5, 14],
      [13.9, 14],
      [14.0, 14],
      [17.0, 14],
      [15.0, 16],
    ] as const) {
      const u = await trabajador('Prueba', `Nota ${nota}`, sede, empresa);
      await matricula({
        usuario: u,
        curso: general,
        estado: 'completado',
        avance: 100,
        nota,
        nota_minima: minima,
        intentos: 1,
        empresa,
      });
    }
    const r = await como(e.usuarios.superadmin).get(
      `/calificaciones/resumen?empresa_id=${empresa}`,
    );
    expect(r.status).toBe(200);
    expect((r.body.distribucion as { cantidad: number }[]).map((d) => d.cantidad)).toEqual([
      1, 1, 2, 1,
    ]);
    expect(r.body.indicadores).toMatchObject({ aprobacion_pct: 40, aprobados: 2, promedio: 14.1 });
  });

  // ── RN-SEG-08 · alcance por rol (CP-CAL-08) ───────────────────

  it('CP-CAL-08: la admin ve solo su empresa y la de otra empresa no ve nada de Andina', async () => {
    const andina = await detalle(e.usuarios.adminAndina);
    expect(andina.every((f) => f.empresa.id === e.andina)).toBe(true);
    expect(andina.some((f) => f.usuario.id === e.usuarios.joseArequipa)).toBe(false);
    const arequipa = await detalle(e.usuarios.adminArequipa);
    expect(arequipa.map((f) => f.usuario.id)).toEqual([e.usuarios.joseArequipa]);
    const r = await como(e.usuarios.adminArequipa).get(`/calificaciones?empresa_id=${e.andina}`);
    expect(r.status).toBe(404);
    expect(error(r).codigo).toBe('NO_ENCONTRADO');
  });

  it('CP-CAL-08: la supervisora ve solo su sede y no exporta', async () => {
    const filas = await detalle(e.usuarios.supervisorLima);
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.every((f) => f.usuario.sede?.id === e.sedes.lima)).toBe(true);
    const resumen = await como(e.usuarios.supervisorLima).get('/calificaciones/resumen');
    expect(resumen.body.filas_total).toBe(filas.length);
    const otraSede = await como(e.usuarios.supervisorLima).get(
      `/calificaciones?sede_id=${e.sedes.callao}`,
    );
    expect(otraSede.status).toBe(404);
    const exportar = await como(e.usuarios.supervisorLima).post('/calificaciones/exportaciones', {
      tipo: 'calificaciones_xlsx',
    });
    expect(exportar.status).toBe(403);
    expect(error(exportar).codigo).toBe('SIN_PERMISO');
  });

  it('CP-CAL-08: un trabajador recibe 403 SIN_PERMISO', async () => {
    for (const ruta of ['/calificaciones', '/calificaciones/resumen']) {
      const r = await como(e.usuarios.rosaLima).get(ruta);
      expect(r.status).toBe(403);
      expect(error(r).codigo).toBe('SIN_PERMISO');
    }
  });

  it('CP-CAL-08: el admin de FeSeguros ve sus empresas y exporta solo con empresa_id', async () => {
    const filas = await detalle(e.usuarios.adminFeSeguros);
    const empresas = new Set(filas.map((f) => f.empresa.id));
    expect(empresas.has(e.andina)).toBe(true);
    expect(empresas.has(e.arequipa)).toBe(true);
    const sin = await como(e.usuarios.adminFeSeguros).post('/calificaciones/exportaciones', {
      tipo: 'calificaciones_xlsx',
    });
    expect(sin.status).toBe(422);
    expect(error(sin).fields?.[0]).toMatchObject({
      campo: 'empresa_id',
      mensaje: 'Elige la empresa.',
    });
    const { exportacion } = await exportarYProcesar(e.usuarios.adminFeSeguros, {
      tipo: 'calificaciones_xlsx',
      empresa_id: e.andina,
    });
    expect(exportacion.filas).toBe(filas.filter((f) => f.empresa.id === e.andina).length);
    // Otra aseguradora: la empresa no existe para ella.
    const sur = await como(e.usuarios.adminSur).get(`/calificaciones?empresa_id=${e.andina}`);
    expect(sur.status).toBe(404);
    const surExporta = await como(e.usuarios.adminSur).post('/calificaciones/exportaciones', {
      tipo: 'calificaciones_xlsx',
      empresa_id: e.andina,
    });
    expect(surExporta.status).toBe(404);
  });

  // ── RN-CER-08 · Excel y CSV ───────────────────────────────────────────────

  it('CP-CAL-04: el Excel trae todas las filas, en el orden de RN-CER-08, aunque haya filtros', async () => {
    const todas = await detalle(e.usuarios.adminAndina);
    const { exportacion, contenido } = await exportarYProcesar(e.usuarios.adminAndina, {
      tipo: 'calificaciones_xlsx',
      filtros: { curso_id: alt.id },
    });
    expect(exportacion.filas).toBe(todas.length);
    expect(exportacion.archivo).toMatch(
      /^calificaciones-empresa-andina-s-a-c-\d{4}-\d{2}-\d{2}\.xlsx$/,
    );
    const hoja = await leerExcel(contenido);
    const encabezado = (hoja.getRow(5).values as unknown[]).slice(1);
    expect(encabezado).toEqual([...COLUMNAS_CALIFICACIONES]);
    expect(hoja.rowCount).toBe(5 + todas.length);
    // Encabezado fijo y filtros en el encabezado.
    expect(hoja.views[0]).toMatchObject({ state: 'frozen', ySplit: 5 });
    expect(hoja.autoFilter).toBeTruthy();
    // Nota bajo la mínima, en rojo; «Días para vencer» con la fecha de corte (C3 = hoy).
    let filaRosa: ExcelJS.Row | undefined;
    let filaElena: ExcelJS.Row | undefined;
    const dniRosa = (
      await bd.usuario.findUniqueOrThrow({ where: { id: t.desaprobadoConIntentos } })
    ).nro_documento;
    const dniElena = (await bd.usuario.findUniqueOrThrow({ where: { id: t.vencido } }))
      .nro_documento;
    hoja.eachRow((fila, n) => {
      if (n <= 5) return;
      if (fila.getCell(1).text === dniRosa) filaRosa = fila;
      if (fila.getCell(1).text === dniElena) filaElena = fila;
    });
    expect(filaRosa?.getCell(8).value).toBe(12);
    expect(filaRosa?.getCell(8).font.color?.argb).toBe('FFB42318');
    expect(filaRosa?.getCell(10).text).toMatch(/^Desaprobado · Puede volver a rendir el /);
    const corte = hoja.getCell('C3').value as Date;
    expect(corte.toISOString().slice(0, 10)).toBe(hoyIso());
    const diasElena = filaElena?.getCell(13).value as { formula: string; result: number };
    expect(diasElena.formula).toMatch(/^IF\(L\d+="","",L\d+-\$C\$3\)$/);
    expect(diasElena.result).toBe(diasParaVencer(dia(masDias(-1)), fechaDeLima(new Date())));
  });

  it('CP-CAL-05: el CSV de lo filtrado trae las mismas filas que la vista, con «;» y BOM', async () => {
    const vista = await detalle(e.usuarios.adminAndina, '&estado=requieren_accion');
    const { exportacion, contenido } = await exportarYProcesar(e.usuarios.adminAndina, {
      tipo: 'calificaciones_csv',
      filtros: { estado: 'requieren_accion' },
    });
    expect(exportacion.filas).toBe(vista.length);
    const texto = contenido.toString('utf8');
    expect(texto.charCodeAt(0)).toBe(0xfeff);
    const lineas = texto.slice(1).trimEnd().split('\r\n');
    expect(lineas[0]).toBe(COLUMNAS_CALIFICACIONES.map((c) => `"${c}"`).join(';'));
    expect(lineas).toHaveLength(1 + vista.length);
    expect(texto).toContain('Huamán');
  });

  it('RN-SEG-12: cada exportación queda auditada', async () => {
    const r = await admin().post(
      '/calificaciones/exportaciones',
      { tipo: 'calificaciones_xlsx' },
      randomUUID(),
    );
    expect(r.status).toBe(202);
    await colas.esperarVacia();
    const registro = await bd.registroAuditoria.findFirst({
      where: { accion: 'calificacion.exportar', entidad_id: (r.body as Exportacion).id },
    });
    expect(registro).toMatchObject({ usuario_id: e.usuarios.adminAndina, empresa_id: e.andina });
  });

  it('DF §10: repetir la Idempotency-Key devuelve la misma exportación; con otro tipo, 409', async () => {
    const clave = randomUUID();
    const a = await admin().post(
      '/calificaciones/exportaciones',
      { tipo: 'calificaciones_xlsx' },
      clave,
    );
    const b = await admin().post(
      '/calificaciones/exportaciones',
      { tipo: 'calificaciones_xlsx' },
      clave,
    );
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect((b.body as Exportacion).id).toBe((a.body as Exportacion).id);
    const c = await admin().post(
      '/calificaciones/exportaciones',
      { tipo: 'calificaciones_csv' },
      clave,
    );
    expect(c.status).toBe(409);
    await colas.esperarVacia();
    expect(await bd.exportacion.count({ where: { id: clave } })).toBe(1);
  });

  it('GET /exportaciones/{id}: solo quien la pidió; vencida responde 410 ENLACE_VENCIDO', async () => {
    const { exportacion } = await exportarYProcesar(e.usuarios.adminAndina, {
      tipo: 'calificaciones_xlsx',
    });
    const otro = await como(e.usuarios.adminArequipa).get(`/exportaciones/${exportacion.id}`);
    expect(otro.status).toBe(404);
    const supervisor = await como(e.usuarios.supervisorLima).get(
      `/exportaciones/${exportacion.id}`,
    );
    expect(supervisor.status).toBe(403);
    await bd.exportacion.update({
      where: { id: exportacion.id },
      data: { expira_en: new Date(Date.now() - 1000) },
    });
    const vencida = await admin().get(`/exportaciones/${exportacion.id}`);
    expect(vencida.status).toBe(410);
    expect(error(vencida).codigo).toBe('ENLACE_VENCIDO');
    expect(exportacion.expira_en).toBeTruthy();
  });

  it('CP-CAL-06: más de 5,000 calificaciones: «Te enviaremos el archivo por correo» y correo con enlace de 24 h', async () => {
    const empresa = (
      await bd.empresa.create({
        data: {
          aseguradora_id: e.feseguros,
          razon_social: `Grande ${e.sufijo} S.A.C.`,
          ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      })
    ).id;
    const sede = (await bd.sede.create({ data: { empresa_id: empresa, nombre: 'Planta' } })).id;
    const categoria = await crearCategoria(bd, 'Grande');
    const cursos: CursoCreado[] = [];
    for (let k = 0; k < 6; k++) {
      cursos.push(
        await crearCurso(bd, { categoria, empresa, titulo: `Curso grande ${k} ${e.sufijo}` }),
      );
    }
    const base = randomInt(10_000_000, 99_000_000);
    const usuarios = Array.from({ length: 840 }, (_, k) => ({
      id: randomUUID(),
      empresa_id: empresa,
      sede_id: sede,
      tipo_documento: 'dni' as const,
      nro_documento: String(base + k),
      nombres: 'Trabajador',
      apellido_paterno: `Número ${k}`,
      estado: 'activo' as const,
      origen: 'manual' as const,
      debe_cambiar_password: false,
    }));
    await bd.usuario.createMany({ data: usuarios });
    try {
      await bd.matricula.createMany({
        data: usuarios.flatMap((u) =>
          cursos.map((c) => ({
            empresa_id: empresa,
            usuario_id: u.id,
            curso_id: c.id,
            origen: 'admin' as const,
            estado: 'no_iniciado' as const,
            nota_minima: 14,
            version_curso: 1,
          })),
        ),
      });
      const antes = correo.enviados.length;
      const r = await como(e.usuarios.adminFeSeguros).post(
        '/calificaciones/exportaciones',
        { tipo: 'calificaciones_xlsx', empresa_id: empresa },
        randomUUID(),
      );
      expect(r.status, JSON.stringify(r.body)).toBe(202);
      const creada = r.body as Exportacion;
      expect(creada.filas).toBe(5040);
      expect(creada.por_correo).toBe(true);
      expect(creada.mensaje).toBe('Te enviaremos el archivo por correo');
      await colas.esperarVacia();
      const nuevos = correo.enviados.slice(antes);
      expect(nuevos).toHaveLength(1);
      expect(nuevos[0]?.para).toEqual([e.correo('ana.torres')]);
      expect(nuevos[0]?.texto).toContain(`https://web.prueba.pe/exportaciones/${creada.id}`);
      expect(nuevos[0]?.asunto).toBe('Tu exportación está lista');
      expect(nuevos[0]?.texto).toContain('vence en 24 horas');
      // T-24 (#193): queda en la bitácora de envíos y en la campana.
      const envio = await bd.envioMensaje.findFirstOrThrow({
        where: { usuario_id: e.usuarios.adminFeSeguros, plantilla: { clave: 'exportacion_lista' } },
        orderBy: { creado_en: 'desc' },
      });
      expect(envio.estado).toBe('enviado');
      const campana = await bd.notificacion.findFirstOrThrow({
        where: { usuario_id: e.usuarios.adminFeSeguros, tipo: 'exportacion' },
        orderBy: { creado_en: 'desc' },
      });
      expect(campana.enlace).toBe(`/exportaciones/${creada.id}`);
      const lista = await bd.exportacion.findUniqueOrThrow({ where: { id: creada.id } });
      expect(lista.estado).toBe('lista');
      const horas = (lista.expira_en.getTime() - lista.creado_en.getTime()) / HORA;
      expect(Math.round(horas)).toBe(24);
    } finally {
      // Las 5,040 filas no se quedan en la base: los consolidados de otras pruebas las leerían.
      await bd.matricula.deleteMany({ where: { empresa_id: empresa } });
      await bd.usuario.deleteMany({ where: { empresa_id: empresa } });
    }
  }, 120_000);
});
