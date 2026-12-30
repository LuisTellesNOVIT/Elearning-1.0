import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { fechaDeLima, proximaEjecucion } from '@novit/reglas';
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
import { generarPdfReporteAvance } from '../src/reportes/pdf-reporte-avance.js';
import { ProgramadosService } from '../src/reportes/programados.service.js';
import { cargarCumplimiento } from '../src/reportes/pares-cumplimiento.js';
import type {
  ReporteAvanceRespuesta,
  ReporteCertificadosRespuesta,
  ReporteCursosRespuesta,
} from '../src/reportes/reporte-avance.dto.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  candadoIntegraciones,
  CABECERA_USUARIO_PRUEBA,
  configuracionDePrueba,
  tokenDesdeBase,
  correoLocalDe,
} from './utilidades.js';
import { claveDeMarca, clienteDuenio } from './datos-acceso.js';

// El correo de la plataforma es una fila única y otro archivo la cambia (CP-NOT-24): se toma el turno
// compartido para que sus correos no se desvíen mientras corren estas pruebas.
let soltarIntegraciones: () => Promise<void> = () => Promise.resolve();
beforeAll(async () => {
  soltarIntegraciones = await candadoIntegraciones(clienteDuenio(), 'compartido');
}, 900_000);
afterAll(async () => {
  await soltarIntegraciones();
});

// HU-A10 · Reportes (#74) contra PostgreSQL real, con la RLS y la API como novit_api: GET
// /reportes/avance, POST /reportes/avance/pdf y /excel, GET · POST · DELETE /reportes/programados y
// la ejecución de los envíos. RN-REP-01 a RN-REP-04, RN-NOT-04, RN-NOT-05 y RN-SEG-12; la parte del
// reporte de avance de CP-REP-03 y CP-REP-05, y CP-REP-01, 02 y 08 a 11 (aprobados en #206), con las
// propuestas de P-99, P-100, P-101 y P-102. Incluye la prueba de volumen del consolidado (riesgo de
// #74: el tablero del superadmin pasaba de los 5 s con ~46,000 matrículas).

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const HORA = 3_600_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const hoyIso = () => fechaDeLima(new Date()).toISOString().slice(0, 10);
const ayerIso = () =>
  new Date(fechaDeLima(new Date()).getTime() - 86_400_000).toISOString().slice(0, 10);

interface Exportacion {
  id: string;
  tipo: string;
  estado: string;
  filas: number | null;
  url: string | null;
  archivo: string | null;
  expira_en: string;
  creado_en: string;
}
interface Programado {
  id: string;
  empresa_id: string;
  frecuencia: string;
  canal: string;
  destinatarios: string[];
  proxima_ejecucion: string;
  ultimo_estado: string | null;
}
interface CuerpoError {
  error: { codigo: string; mensaje: string; fields?: { campo: string; mensaje: string }[] };
}
interface Tablero {
  cumplimiento: { asignados: number; cumplen: number; porcentaje: number | null };
  trabajadores: { trabajadores: number; al_dia: number };
  vencimientos: { vencidos: number; por_vencer: number };
  por_sede: { sede_id: string | null; porcentaje: number | null; asignados: number }[];
  cursos_criticos: { curso_id: string; porcentaje: number | null }[];
}

describe('HU-A10 · Reportes (#74)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let e5: Escenario;
  let colas: ColasMemoria;
  let correo: CorreoLocal;
  let archivos: AlmacenArchivos;
  let rolTrabajador: string;
  let categoria: string;
  let sst: CursoCreado;
  let rcp: CursoCreado;
  let sst5: CursoCreado;
  const juan = {} as { anterior: string; recert: string; certificado: string };

  const trabajador = async (
    empresa: string,
    sede: string | null,
    nombres: string,
    extra: {
      estado?: 'activo' | 'inactivo';
      area?: string | null;
      celular?: string;
      acepta_whatsapp?: boolean;
      email?: string;
    } = {},
  ) => {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: sede,
        area_id: extra.area ?? null,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: 'Prueba',
        estado: extra.estado ?? 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
        celular: extra.celular ?? null,
        acepta_whatsapp: extra.acepta_whatsapp ?? false,
        email: extra.email ?? null,
        correo_verificado_en: extra.email === undefined ? null : new Date(),
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  };

  const codigo = (curso: string) =>
    `FS-${curso}-2026-${Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('')}`;

  const certificar = async (
    matricula: string,
    estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado',
    emitido = '2025-12-20',
  ) => {
    const m = await bd.matricula.findUniqueOrThrow({
      where: { id: matricula },
      include: { curso: { select: { codigo: true } } },
    });
    const c = codigo(m.curso.codigo);
    const emitidoEn = new Date(`${emitido}T00:00:00Z`);
    return (
      await bd.certificado.create({
        data: {
          empresa_id: m.empresa_id,
          matricula_id: m.id,
          usuario_id: m.usuario_id,
          curso_id: m.curso_id,
          codigo: c,
          nota: 16,
          emitido_en: emitidoEn,
          vence_en: new Date(emitidoEn.getTime() + 365 * 86_400_000),
          estado,
          pdf_key: `certificados/prueba/${c}.pdf`,
          hash_verificacion: createHash('sha256').update(c).digest('hex'),
        },
      })
    ).id;
  };

  const conCertificado = async (
    empresa: string,
    usuario: string,
    curso: string,
    estado: 'vigente' | 'por_vencer' | 'vencido',
    nota = 16,
    emitido?: string,
  ) => {
    const m = await crearMatricula(bd, {
      empresa,
      usuario,
      curso,
      estado: estado === 'vencido' ? 'vencido' : 'aprobado',
      avance: 100,
      nota_final: nota,
    });
    await certificar(m, estado, emitido);
    return m;
  };

  /** Compañía del superadmin en los consolidados (T-173 #626); a los demás no les cambia nada. */
  let marca = '';
  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    categoria = await crearCategoria(bd, 'Reportes');
    [e, e5] = [await crearEscenario(bd), await crearEscenario(bd)];
    marca = await claveDeMarca(bd, e.feseguros);
    sst = await crearCurso(bd, { categoria, titulo: `SST ${e.sufijo}`, obligatorio: true });
    rcp = await crearCurso(bd, { categoria, titulo: `RCP ${e.sufijo}`, obligatorio: false });
    sst5 = await crearCurso(bd, { categoria, titulo: `SST ${e5.sufijo}`, obligatorio: true });

    // CP-REP-03: 10 pares de trabajador activo y SST (5 en Planta Lima, en Operaciones, y 5 en
    // Planta Callao, sin área): 6 Aprobado, 1 Por vencer, 1 Vencido, 1 En curso y 1 No iniciado. El
    // primer aprobado lo aprobó hoy (horas del periodo).
    const estados = [
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'por_vencer',
      'vencido',
      'en_curso',
      'no_iniciado',
    ] as const;
    for (const [i, estado] of estados.entries()) {
      const lima = i < 5;
      const u = await trabajador(e.andina, lima ? e.sedes.lima : e.sedes.callao, `T${i + 1}`, {
        area: lima ? e.areas.operaciones : null,
      });
      if (estado === 'en_curso' || estado === 'no_iniciado') {
        // El no iniciado tiene la fecha límite de ayer: queda «Atrasado» (RN-REP-04).
        await crearMatricula(bd, {
          empresa: e.andina,
          usuario: u,
          curso: sst.id,
          estado,
          fecha_limite: estado === 'no_iniciado' ? ayerIso() : null,
        });
      } else {
        await conCertificado(e.andina, u, sst.id, estado, 12 + i, i === 0 ? hoyIso() : undefined);
      }
    }
    // Las 3 que no cuentan: una matrícula cerrada, una de un usuario inactivo y una de un curso no
    // obligatorio.
    const cerrada = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: await trabajador(e.andina, e.sedes.lima, 'Cerrada'),
      curso: sst.id,
      estado: 'cerrado',
    });
    await certificar(cerrada, 'vigente');
    await conCertificado(
      e.andina,
      await trabajador(e.andina, e.sedes.lima, 'Inactivo', { estado: 'inactivo' }),
      sst.id,
      'vigente',
    );
    await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.rosaLima,
      curso: rcp.id,
      estado: 'en_curso',
    });
    await conCertificado(e.arequipa, e.usuarios.joseArequipa, sst.id, 'vencido');

    // CP-REP-05: Norma con el certificado vigente; Juan con el certificado por vencer y su
    // matrícula de recertificación en no_iniciado.
    const norma = await trabajador(e5.andina, e5.sedes.lima, 'Norma');
    const juanId = await trabajador(e5.andina, e5.sedes.lima, 'Juan');
    await conCertificado(e5.andina, norma, sst5.id, 'vigente');
    juan.anterior = await crearMatricula(bd, {
      empresa: e5.andina,
      usuario: juanId,
      curso: sst5.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 15,
    });
    juan.certificado = await certificar(juan.anterior, 'por_vencer');
    juan.recert = await crearMatricula(bd, {
      empresa: e5.andina,
      usuario: juanId,
      curso: sst5.id,
      estado: 'no_iniciado',
      origen: 'recertificacion',
    });

    const config = configuracionDePrueba({
      DATABASE_URL: url,
      WEB_ORIGEN: 'https://web.prueba.pe',
    });
    // RN-NOT-02: los reportes salen de día; el reloj fija las 10:00 de Lima.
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
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuario: string) => ({
    get: (ruta: string) =>
      request(servidor).get(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario),
    post: (ruta: string, cuerpo: object = {}) =>
      request(servidor).post(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario).send(cuerpo),
    delete: (ruta: string) =>
      request(servidor).delete(`/v1${ruta}`).set(CABECERA_USUARIO_PRUEBA, usuario),
  });
  const reporteDe = async (usuario: string, consulta = '') => {
    const pedido = como(usuario).get(`/reportes/avance${consulta}`);
    const r = await (consulta === '' ? pedido.set('X-Marca', marca) : pedido);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as ReporteAvanceRespuesta;
  };
  const tableroDe = async (usuario: string, consulta = '') => {
    const pedido = como(usuario).get(`/tablero${consulta}`);
    const r = await (consulta === '' ? pedido.set('X-Marca', marca) : pedido);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as Tablero;
  };
  const error = (r: request.Response) => (r.body as CuerpoError).error;

  /** Pide la exportación, la procesa y la devuelve lista con su archivo. */
  const exportar = async (usuario: string, formato: 'pdf' | 'excel', cuerpo: object = {}) => {
    const r = await como(usuario).post(`/reportes/avance/${formato}`, cuerpo);
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    const creada = r.body as Exportacion;
    expect(creada.estado).toBe('pendiente');
    await colas.esperarVacia();
    const g = await como(usuario).get(`/exportaciones/${creada.id}`);
    expect(g.status, JSON.stringify(g.body)).toBe(200);
    const lista = g.body as Exportacion;
    expect(lista.estado).toBe('lista');
    expect(lista.url).not.toBeNull();
    const fila = await bd.exportacion.findUniqueOrThrow({ where: { id: creada.id } });
    const archivo = await archivos.leer(fila.archivo_key ?? '');
    if (archivo === null) throw new Error('Falta el archivo de la exportación.');
    return { creada, lista, fila, archivo };
  };

  // ── RN-REP-04 · las mismas cifras que el Tablero ───────────────────────────

  it('CP-REP-03 (reporte de avance): 70 % como el Tablero; las 3 matrículas que no cuentan quedan fuera; cada sede con la misma fórmula', async () => {
    const r = await reporteDe(e.usuarios.adminAndina);
    const t = await tableroDe(e.usuarios.adminAndina);
    expect(r.indicadores.cumplimiento).toEqual({ asignados: 10, cumplen: 7, porcentaje: 70 });
    expect(r.indicadores.cumplimiento).toEqual(t.cumplimiento);
    expect(r.indicadores.trabajadores).toEqual(t.trabajadores);
    expect(r.indicadores.vencimientos).toEqual(t.vencimientos);
    expect(r.por_sede.map((s) => [s.id, s.porcentaje, s.asignados])).toEqual(
      t.por_sede.map((s) => [s.sede_id, s.porcentaje, s.asignados]),
    );
    expect(r.por_sede.map((s) => [s.nombre, s.porcentaje, s.trabajadores])).toEqual([
      ['Planta Lima', 100, 5],
      ['Planta Callao', 40, 5],
    ]);
    expect(r.cursos_criticos.map((c) => [c.curso_id, c.porcentaje])).toEqual(
      t.cursos_criticos.map((c) => [c.curso_id, c.porcentaje]),
    );
  });

  it('CP-REP-05 (reporte de avance): Juan cuenta una sola vez; 100 %, 100 %, 50 % sobre 2 y 100 %, igual que el Tablero', async () => {
    const admin = e5.usuarios.adminAndina;
    const medir = async () => {
      const r = await reporteDe(admin);
      const t = await tableroDe(admin);
      expect(r.indicadores.cumplimiento).toEqual(t.cumplimiento);
      return r.indicadores.cumplimiento;
    };
    expect(await medir()).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
    await bd.matricula.update({ where: { id: juan.recert }, data: { estado: 'en_curso' } });
    expect(await medir()).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
    await bd.certificado.update({ where: { id: juan.certificado }, data: { estado: 'vencido' } });
    await bd.matricula.update({ where: { id: juan.anterior }, data: { estado: 'vencido' } });
    expect(await medir()).toEqual({ asignados: 2, cumplen: 1, porcentaje: 50 });
    const r = await reporteDe(admin);
    expect(r.trabajadores.find((x) => x.nombre.startsWith('Juan'))?.estado.codigo).toBe('vencido');
    await bd.matricula.update({ where: { id: juan.recert }, data: { estado: 'aprobado' } });
    await certificar(juan.recert, 'vigente', hoyIso());
    expect(await medir()).toEqual({ asignados: 2, cumplen: 2, porcentaje: 100 });
  });

  // ── CP-REP-08 · Contenido (P-100) ──────────────────────────────────────────

  it('CP-REP-08: razón social, RUC, periodo y emisión; los 8 indicadores; área, sedes, cursos críticos y detalle; pie de NOVIT', async () => {
    const r = await reporteDe(e.usuarios.adminAndina);
    const empresa = await bd.empresa.findUniqueOrThrow({ where: { id: e.andina } });
    expect(r.empresa).toEqual({
      id: e.andina,
      razon_social: 'Empresa Andina S.A.C.',
      ruc: empresa.ruc,
    });
    expect(r.alcance).toBe('empresa');
    expect(r.fecha_corte).toBe(hoyIso());
    expect(r.periodo).toEqual({ desde: `${hoyIso().slice(0, 8)}01`, hasta: hoyIso() });
    const i = r.indicadores;
    // Al día: los 7 que cumplen y el que está en curso sin fecha límite.
    expect(i.trabajadores).toEqual({ trabajadores: 10, al_dia: 8 });
    expect(i.con_cursos_vencidos).toBe(1);
    expect(i.vencimientos).toEqual({ vencidos: 1, por_vencer: 1 });
    // Solo el aprobado hoy cae en el periodo: 60 min = 1 h; ÷ 10 trabajadores.
    expect(i.horas).toEqual({ total: 1, por_trabajador: 0.1 });
    // Notas 12 a 19 de los 8 con certificado; el inactivo (16) también está en Calificaciones.
    expect(i.nota_promedio).toBe(
      Math.round(((12 + 13 + 14 + 15 + 16 + 17 + 18 + 19 + 16) / 9) * 10) / 10,
    );
    expect(i.cursos_activos).toEqual({ total: 2, obligatorios: 1 });
    expect(i.certificados_vigentes).toBe(7);
    expect(r.por_area.map((a) => [a.nombre, a.trabajadores, a.porcentaje])).toEqual([
      ['Operaciones', 5, 100],
      ['Sin área', 5, 40],
    ]);
    expect(r.cursos_criticos).toHaveLength(1);
    expect(r.cursos_criticos[0]).toMatchObject({
      titulo: sst.titulo,
      inscritos: 10,
      porcentaje: 70,
    });
    // Detalle: los 10 del universo, de menor a mayor cumplimiento.
    expect(r.trabajadores).toHaveLength(10);
    expect(r.trabajadores.slice(0, 3).map((x) => x.avance.porcentaje)).toEqual([0, 0, 0]);
    expect(new Set(r.trabajadores.map((x) => x.estado.etiqueta))).toEqual(
      new Set(['Al día', 'Atrasado', 'Vencido']),
    );
    // El PDF lleva la marca, la nota de la Ley 29783, la muestra y el pie (RN-REP-03); no hay
    // «vs mes anterior».
    const pdf = await generarPdfReporteAvance(r);
    const texto = pdf.textos.join('\n');
    expect(texto).toContain('Empresa Andina S.A.C.');
    expect(texto).toContain(`RUC ${empresa.ruc}`);
    expect(texto).toContain('Ley N.º 29783');
    expect(texto).toContain(
      'Muestra de 10 de 10 trabajadores. El detalle completo va en el Excel.',
    );
    expect(texto).toContain('Plataforma operada por NOVIT Learning');
    expect(texto).not.toContain('vs mes anterior');
  });

  // ── T-83 (#438) · «Por curso» y «Certificados y vencimientos» (P-178, P-183) ──

  const cursosDe = async (usuario: string, consulta = '') => {
    const pedido = como(usuario).get(`/reportes/cursos${consulta}`);
    const r = await (consulta === '' ? pedido.set('X-Marca', marca) : pedido);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as ReporteCursosRespuesta;
  };
  const certificadosDe = async (usuario: string, consulta = '') => {
    const pedido = como(usuario).get(`/reportes/certificados${consulta}`);
    const r = await (consulta === '' ? pedido.set('X-Marca', marca) : pedido);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as ReporteCertificadosRespuesta;
  };

  it('CP-REP-13: por curso, el avance es el de «Cursos más críticos» y la aprobación, la de Calificaciones', async () => {
    const r = await cursosDe(e.usuarios.adminAndina);
    expect(r.fecha_corte).toBe(hoyIso());
    // Primero el obligatorio; el opcional no tiene avance ni notas.
    expect(r.cursos.map((c) => c.curso_id)).toEqual([sst.id, rcp.id]);
    const avance = await reporteDe(e.usuarios.adminAndina);
    expect(r.cursos).toHaveLength(avance.indicadores.cursos_activos.total);
    expect(r.cursos[0]).toMatchObject({
      obligatorio: true,
      inscritos: 10,
      avance: { asignados: 10, cumplen: 7, porcentaje: 70 },
      nota_promedio: avance.cursos_criticos[0]?.nota_promedio,
    });
    expect(avance.cursos_criticos[0]).toMatchObject({ curso_id: sst.id, porcentaje: 70 });
    expect(r.cursos[1]).toMatchObject({
      obligatorio: false,
      inscritos: 1,
      avance: { asignados: 0, cumplen: 0, porcentaje: null },
      evaluaciones: 0,
      aprobacion_pct: null,
      nota_promedio: null,
    });
    const resumen = await como(e.usuarios.adminAndina).get('/calificaciones/resumen');
    expect(resumen.status).toBe(200);
    const { por_curso } = resumen.body as {
      por_curso: { id: string; evaluaciones: number; aprobacion_pct: number; promedio: number }[];
    };
    const enCalificaciones = por_curso.find((c) => c.id === sst.id);
    expect(enCalificaciones?.evaluaciones).toBeGreaterThan(0);
    expect(r.cursos[0]).toMatchObject({
      evaluaciones: enCalificaciones?.evaluaciones,
      aprobacion_pct: enCalificaciones?.aprobacion_pct,
      nota_promedio: enCalificaciones?.promedio,
    });
  });

  it('CP-REP-14: vigentes, por vencer y vencidos del reporte de avance; 12 meses desde el actual y la suma da los vigentes', async () => {
    const r = await certificadosDe(e.usuarios.adminAndina);
    const { indicadores } = await reporteDe(e.usuarios.adminAndina);
    expect(r).toMatchObject({
      vigentes: 7,
      por_vencer: 1,
      vencidos: 1,
      // El que aprobó hoy vence en este mismo mes del próximo año.
      despues: 1,
    });
    expect(r.vigentes).toBe(indicadores.certificados_vigentes);
    expect({ vencidos: r.vencidos, por_vencer: r.por_vencer }).toEqual(indicadores.vencimientos);
    expect(r.por_mes).toHaveLength(12);
    expect(r.por_mes[0]?.mes).toBe(hoyIso().slice(0, 7));
    expect(r.por_mes.reduce((suma, m) => suma + m.cantidad, 0) + r.despues).toBe(r.vigentes);
  });

  it('CP-REP-14: la recertificación pendiente no duplica el certificado de Juan (P-96)', async () => {
    const r = await certificadosDe(e5.usuarios.adminAndina);
    const { indicadores } = await reporteDe(e5.usuarios.adminAndina);
    expect(r.vigentes).toBe(indicadores.certificados_vigentes);
    const [curso] = (await cursosDe(e5.usuarios.adminAndina)).cursos;
    expect(curso).toMatchObject({ curso_id: sst5.id, inscritos: 2 });
  });

  it('CP-REP-15: cada rol ve su alcance; otra empresa responde 404 y el trabajador, 403', async () => {
    for (const ruta of ['/reportes/cursos', '/reportes/certificados']) {
      const rosa = await como(e.usuarios.rosaLima).get(ruta);
      expect(rosa.status).toBe(403);
      expect(error(rosa).codigo).toBe('SIN_PERMISO');
      for (const [usuario, empresa] of [
        [e.usuarios.adminArequipa, e.andina],
        [e.usuarios.supervisorLima, e.arequipa],
        [e.usuarios.adminFeSeguros, e.mineraSur],
        [e.usuarios.superadmin, randomUUID()],
      ] as const) {
        const otra = await como(usuario).get(`${ruta}?empresa_id=${empresa}`);
        expect(otra.status).toBe(404);
        expect(error(otra).codigo).toBe('NO_ENCONTRADO');
      }
      expect((await como(e.usuarios.superadmin).get(`${ruta}?empresa_id=x`)).status).toBe(422);
    }

    // Supervisora: solo Planta Lima (5 de los 10, todos aprobados).
    const lima = await cursosDe(e.usuarios.supervisorLima);
    expect(lima.cursos.find((c) => c.curso_id === sst.id)).toMatchObject({
      inscritos: 5,
      avance: { asignados: 5, cumplen: 5, porcentaje: 100 },
    });
    expect(await certificadosDe(e.usuarios.supervisorLima)).toMatchObject({
      vigentes: 5,
      por_vencer: 0,
      vencidos: 0,
    });

    // El mismo curso en otra empresa: cada admin ve solo lo suyo.
    const arequipa = await cursosDe(e.usuarios.adminArequipa);
    expect(arequipa.cursos.find((c) => c.curso_id === sst.id)).toMatchObject({
      inscritos: 1,
      avance: { asignados: 1, cumplen: 0, porcentaje: 0 },
    });
    expect(await certificadosDe(e.usuarios.adminArequipa)).toMatchObject({
      vigentes: 0,
      vencidos: 1,
    });

    // FeSeguros y el superadmin: consolidado, o una empresa con empresa_id.
    for (const usuario of [e.usuarios.adminFeSeguros, e.usuarios.superadmin]) {
      const todas = await cursosDe(usuario);
      expect(todas.cursos.find((c) => c.curso_id === sst.id)).toMatchObject({
        inscritos: 11,
        avance: { asignados: 11, cumplen: 7, porcentaje: 64 },
      });
      const andina = await cursosDe(usuario, `?empresa_id=${e.andina}`);
      expect(andina).toEqual(await cursosDe(e.usuarios.adminAndina));
      expect(await certificadosDe(usuario, `?empresa_id=${e.andina}`)).toEqual(
        await certificadosDe(e.usuarios.adminAndina),
      );
    }
  });

  it('T-83: cuatro consultas para leer los pares, con uno o con varios cursos (sin N+1)', async () => {
    const contar = async (empresa: string) => {
      let consultas = 0;
      const contador = bd.$extends({
        query: {
          $allModels: {
            $allOperations: ({ args, query }) => {
              consultas += 1;
              return query(args);
            },
          },
        },
      });
      const datos = await cargarCumplimiento(
        contador as unknown as Parameters<typeof cargarCumplimiento>[0],
        { empresa: null, empresaIds: [empresa], usuarioIds: null },
      );
      return { consultas, cursos: datos.cursosActivos.length };
    };
    const una = await contar(e5.andina);
    const varias = await contar(e.andina);
    expect(varias.cursos).toBeGreaterThan(una.cursos);
    // Con intentos, que Prisma trae en la misma operación de matrículas.
    expect([una.consultas, varias.consultas]).toEqual([4, 4]);
  });

  // ── CP-REP-11 · Quién ve y quién exporta (RN-REP-01, P-99, P-101) ─────────

  it('CP-REP-11: el trabajador recibe 403 en todo; la supervisora ve Planta Lima sin Excel ni programación; la admin y FeSeguros (con empresa_id) ven y exportan', async () => {
    const rosa = e.usuarios.rosaLima;
    expect((await como(rosa).get('/reportes/avance')).status).toBe(403);
    expect((await como(rosa).post('/reportes/avance/excel')).status).toBe(403);
    expect((await como(rosa).get('/reportes/programados')).status).toBe(403);

    const sup = await reporteDe(e.usuarios.supervisorLima);
    expect(sup.alcance).toBe('sede');
    expect(sup.por_sede.map((s) => s.nombre)).toEqual(['Planta Lima']);
    expect(sup.indicadores.cumplimiento).toEqual({ asignados: 5, cumplen: 5, porcentaje: 100 });
    const supExcel = await como(e.usuarios.supervisorLima).post('/reportes/avance/excel');
    expect(supExcel.status).toBe(403);
    expect(error(supExcel).codigo).toBe('SIN_PERMISO');
    expect((await como(e.usuarios.supervisorLima).post('/reportes/avance/pdf')).status).toBe(403);
    const supProg = await como(e.usuarios.supervisorLima).post('/reportes/programados', {
      tipo: 'avance',
      frecuencia: 'semanal',
      formato: 'pdf',
      canal: 'correo',
      destinatarios: ['gerencia@andina.pe'],
    });
    expect(supProg.status).toBe(403);

    // La admin de otra empresa no pide la de Andina: 404.
    expect(
      (await como(e.usuarios.adminArequipa).get(`/reportes/avance?empresa_id=${e.andina}`)).status,
    ).toBe(404);

    // FeSeguros: consolidado sin empresa_id; con empresa_id, Andina; otra aseguradora, 404.
    const consolidado = await reporteDe(e.usuarios.adminFeSeguros);
    expect(consolidado.empresa).toBeNull();
    expect(consolidado.alcance).toBe('aseguradora');
    const andina = await reporteDe(e.usuarios.adminFeSeguros, `?empresa_id=${e.andina}`);
    expect(andina.indicadores.cumplimiento.porcentaje).toBe(70);
    expect(
      (await como(e.usuarios.adminFeSeguros).get(`/reportes/avance?empresa_id=${e.mineraSur}`))
        .status,
    ).toBe(404);
    const sinEmpresa = await como(e.usuarios.adminFeSeguros).post('/reportes/avance/excel');
    expect(sinEmpresa.status).toBe(422);
    expect(error(sinEmpresa).fields?.[0]).toMatchObject({
      campo: 'empresa_id',
      mensaje: 'Elige la empresa.',
    });
    const otra = await como(e.usuarios.adminFeSeguros).post('/reportes/avance/excel', {
      empresa_id: e.mineraSur,
    });
    expect(otra.status).toBe(404);
    const { fila } = await exportar(e.usuarios.adminFeSeguros, 'excel', { empresa_id: e.andina });
    expect(fila.empresa_id).toBe(e.andina);
    // El admin de aseguradora no programa (reporte.programar: AE y SA).
    expect((await como(e.usuarios.adminFeSeguros).get('/reportes/programados')).status).toBe(403);
  });

  // ── CP-REP-09 · Excel y PDF en el servidor (P-101) ─────────────────────────

  it('CP-REP-09: el Excel trae «Indicadores» y «Trabajadores» con todos, su avance, por vencer, nota y estado; vence a las 24 horas; queda auditado', async () => {
    const { creada, lista, archivo } = await exportar(e.usuarios.adminAndina, 'excel');
    expect(creada.tipo).toBe('reporte_avance_xlsx');
    expect(lista.archivo).toBe(`reporte-avance-empresa-andina-s-a-c-${hoyIso()}.xlsx`);
    expect(lista.filas).toBe(10);
    const horas =
      (new Date(lista.expira_en).getTime() - new Date(lista.creado_en).getTime()) / HORA;
    expect(Math.round(horas)).toBe(24);
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(archivo as unknown as ArrayBuffer);
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Indicadores', 'Trabajadores']);
    const hoja = libro.getWorksheet('Trabajadores');
    if (hoja === undefined) throw new Error('Falta la hoja Trabajadores.');
    expect(hoja.getRow(1).values).toEqual([
      undefined,
      'DNI',
      'Trabajador',
      'Cargo',
      'Sede',
      'Área',
      'Cumplidos',
      'Asignados',
      'Avance %',
      'Por vencer',
      'Nota promedio',
      'Estado',
    ]);
    expect(hoja.actualRowCount).toBe(11);
    const estados = new Set<string>();
    hoja.eachRow((fila, n) => {
      if (n > 1) estados.add(fila.getCell(11).text);
    });
    expect(estados).toEqual(new Set(['Al día', 'Atrasado', 'Vencido']));
    const indicadores = libro.getWorksheet('Indicadores');
    const textos: string[] = [];
    indicadores?.eachRow((f) => {
      textos.push(f.getCell(1).text);
    });
    expect(textos).toEqual(
      expect.arrayContaining([
        'Cumplimiento general',
        'Trabajadores al día',
        'Con cursos vencidos',
        'Certificados por vencer',
        'Horas de capacitación',
        'Nota promedio (0-20)',
        'Cursos activos',
        'Certificados vigentes',
      ]),
    );
    // RN-SEG-12: cada exportación queda auditada.
    const auditoria = await bd.registroAuditoria.findFirst({
      where: { entidad: 'exportacion', entidad_id: creada.id, accion: 'reporte.exportar' },
    });
    expect(auditoria?.usuario_id).toBe(e.usuarios.adminAndina);
    // Solo quien la pidió la ve (P-128).
    expect((await como(e.usuarios.adminFeSeguros).get(`/exportaciones/${creada.id}`)).status).toBe(
      404,
    );
  });

  it('RN-REP-03: el PDF en el servidor es un PDF con la marca y queda listo con su enlace', async () => {
    const { creada, lista, archivo } = await exportar(e.usuarios.adminAndina, 'pdf');
    expect(creada.tipo).toBe('reporte_avance_pdf');
    expect(lista.archivo).toBe(`reporte-avance-empresa-andina-s-a-c-${hoyIso()}.pdf`);
    expect(archivo.subarray(0, 5).toString()).toBe('%PDF-');
  });

  // ── Envíos programados (RN-REP-02, P-102) ──────────────────────────────────

  const programar = (usuario: string, cuerpo: Record<string, unknown>) =>
    como(usuario).post('/reportes/programados', {
      tipo: 'avance',
      frecuencia: 'semanal',
      formato: 'pdf',
      canal: 'correo',
      ...cuerpo,
    });

  it('CP-REP-01: semanal al próximo lunes y mensual al próximo día 1, 08:00 de Lima; el barrido genera y envía a todos', async () => {
    const admin = e.usuarios.adminArequipa;
    const antes = new Date();
    const semanal = await programar(admin, { destinatarios: ['Gerencia@Arequipa.pe'] });
    expect(semanal.status, JSON.stringify(semanal.body)).toBe(201);
    const s = semanal.body as Programado;
    expect(s.destinatarios).toEqual(['gerencia@arequipa.pe']);
    const proxS = new Date(s.proxima_ejecucion);
    expect(proxS.getUTCDay()).toBe(1);
    expect(proxS.getUTCHours()).toBe(13);
    expect(proxS.getTime()).toBeGreaterThan(antes.getTime());
    expect(s.proxima_ejecucion).toBe(proximaEjecucion('semanal', antes).toISOString());

    const diez = Array.from({ length: 10 }, (_, k) => `jefe${k}.${e.sufijo}@prueba.pe`);
    const mensual = await programar(admin, {
      frecuencia: 'mensual',
      formato: 'pdf_excel',
      destinatarios: diez,
    });
    expect(mensual.status, JSON.stringify(mensual.body)).toBe(201);
    const m = mensual.body as Programado;
    const proxM = new Date(m.proxima_ejecucion);
    expect([proxM.getUTCDate(), proxM.getUTCHours()]).toEqual([1, 13]);

    // Con la fecha del caso: el sábado 12/12/2026 a las 10:00 de Lima.
    const servicio = app.get(ProgramadosService);
    const alcance = {
      alcance: 'empresa' as const,
      usuario_id: admin,
      empresa_id: e.arequipa,
      aseguradora_id: null,
      sedes: [],
    };
    const sabado = new Date('2026-12-12T15:00:00Z');
    const fijo = await servicio.crear(
      alcance,
      {
        tipo: 'avance',
        frecuencia: 'semanal',
        formato: 'excel',
        canal: 'correo',
        destinatarios: ['a@b.pe'],
      },
      null,
      sabado,
    );
    expect(fijo.proxima_ejecucion).toBe('2026-12-14T13:00:00.000Z');
    const fijoM = await servicio.crear(
      alcance,
      {
        tipo: 'avance',
        frecuencia: 'mensual',
        formato: 'excel',
        canal: 'correo',
        destinatarios: ['a@b.pe'],
      },
      null,
      sabado,
    );
    expect(fijoM.proxima_ejecucion).toBe('2027-01-01T13:00:00.000Z');

    // «Al llegar la hora»: el barrido corre las vencidas de Arequipa. Va en la última de las dos
    // fechas: a fin de mes el día 1 puede llegar antes que el lunes.
    const hora = proxS > proxM ? proxS : proxM;
    const enviados = correo.enviados.length;
    const resumen = await servicio.barrer(hora, [e.arequipa]);
    expect(resumen.ejecuciones).toHaveLength(4);
    await colas.esperarVacia();
    const nuevos = correo.enviados.slice(enviados);
    const para = nuevos.flatMap((c) => c.para).sort();
    expect(para).toEqual([...diez, 'gerencia@arequipa.pe', 'a@b.pe', 'a@b.pe'].sort());
    const delMensual = nuevos.find((c) => c.para[0] === diez[0]);
    expect(delMensual?.asunto).toMatch(/^Reporte de avance de Constructora Arequipa S\.A\. · /);
    expect(delMensual?.adjuntos?.map((a) => a.nombre).sort()).toEqual(
      expect.arrayContaining([expect.stringMatching(/\.pdf$/), expect.stringMatching(/\.xlsx$/)]),
    );
    expect(delMensual?.de).toContain('notificaciones@');
    const ejecuciones = await bd.ejecucionReporte.findMany({
      where: { id: { in: resumen.ejecuciones } },
    });
    expect(ejecuciones.every((x) => x.estado === 'lista' && x.archivo_key !== null)).toBe(true);
    // La próxima queda después del barrido; un segundo barrido a la misma hora no repite nada.
    const tras = await bd.reporteProgramado.findUniqueOrThrow({ where: { id: m.id } });
    expect(tras.proxima_ejecucion.getTime()).toBeGreaterThan(hora.getTime());
    expect((await servicio.barrer(hora, [e.arequipa])).ejecuciones).toHaveLength(0);
    const lista = await como(admin).get('/reportes/programados');
    expect(lista.status).toBe(200);
    expect(
      (lista.body as { datos: Programado[] }).datos.find((p) => p.id === m.id)?.ultimo_estado,
    ).toBe('lista');
  });

  it('CP-REP-02: sin destinatarios, con 11 o con «maria@» responde 422 y no se programa nada', async () => {
    const admin = e.usuarios.adminAndina;
    const contar = () => bd.reporteProgramado.count({ where: { empresa_id: e.andina } });
    const antes = await contar();
    const casos: [string[], string][] = [
      [[], 'Agrega al menos un destinatario.'],
      [
        Array.from({ length: 11 }, (_, k) => `p${k}@andina.pe`),
        'Puedes agregar hasta 10 destinatarios.',
      ],
      [['maria@'], 'maria@ no es un correo válido.'],
    ];
    for (const [destinatarios, mensaje] of casos) {
      const r = await programar(admin, { destinatarios });
      expect(r.status, JSON.stringify(r.body)).toBe(422);
      expect(error(r).codigo).toBe('VALIDACION');
      expect(error(r).fields?.map((f) => f.mensaje)).toContain(mensaje);
    }
    expect(await contar()).toBe(antes);
  });

  it('CP-REP-10: por WhatsApp solo a quien aceptó, solo el tipo avance, y 409 sin la integración conectada', async () => {
    const admin = e.usuarios.adminAndina;
    const sufijoCel = String(randomInt(10_000_000, 99_999_999));
    const celNorma = `9${sufijoCel}`;
    const celOtro = `9${String(randomInt(10_000_000, 99_999_999))}`;
    const norma = await trabajador(e.andina, e.sedes.lima, 'Norma', {
      celular: `+51${celNorma}`,
      acepta_whatsapp: true,
      email: e.correo('norma'),
    });
    await trabajador(e.andina, e.sedes.lima, 'Otro', {
      celular: `+51${celOtro}`,
      acepta_whatsapp: false,
    });
    const previa = await bd.integracion.findFirst({
      where: { tipo: 'whatsapp', aseguradora_id: null },
    });
    const conectar = async (activa: boolean) => {
      const datos = {
        activa,
        estado: activa ? ('conectada' as const) : ('desactivada' as const),
      };
      const fila = await bd.integracion.findFirst({
        where: { tipo: 'whatsapp', aseguradora_id: null },
      });
      if (fila === null) {
        await bd.integracion.create({
          data: { tipo: 'whatsapp', config: {}, secretos_cifrados: Buffer.from(''), ...datos },
        });
      } else await bd.integracion.update({ where: { id: fila.id }, data: datos });
    };
    try {
      await conectar(true);
      const antes = new Date();
      const primero = await programar(admin, { canal: 'whatsapp', destinatarios: [celNorma] });
      expect(primero.status, JSON.stringify(primero.body)).toBe(201);
      const p = primero.body as Programado;
      expect(p.destinatarios).toEqual([`+51${celNorma}`]);
      expect(p.proxima_ejecucion).toBe(proximaEjecucion('semanal', antes).toISOString());

      const segundo = await programar(admin, { canal: 'whatsapp', destinatarios: [celOtro] });
      expect(segundo.status).toBe(422);
      expect(error(segundo).fields?.[0]?.mensaje).toBe(
        `${celOtro} no aceptó recibir WhatsApp de la plataforma.`,
      );

      const calificaciones = await programar(admin, {
        tipo: 'calificaciones',
        destinatarios: ['gerencia@andina.pe'],
      });
      expect(calificaciones.status).toBe(422);
      expect(error(calificaciones).fields?.[0]?.mensaje).toBe(
        'Por ahora solo se programa el reporte de avance.',
      );

      // La corrida por WhatsApp llega a Norma (punto de integración con HU-S04: hoy por correo).
      const enviados = correo.enviados.length;
      const ejecucion = await bd.$transaction(async (tx) => {
        await tx.reporteProgramado.update({
          where: { id: p.id },
          data: { proxima_ejecucion: new Date(Date.now() - 60_000) },
        });
        return null;
      });
      expect(ejecucion).toBeNull();
      const resumen = await app.get(ProgramadosService).barrer(new Date(), [e.andina]);
      expect(resumen.ejecuciones.length).toBeGreaterThanOrEqual(1);
      await colas.esperarVacia();
      const envio = await bd.envioMensaje.findFirst({
        where: { usuario_id: norma, plantilla: { clave: 'reporte_programado' } },
      });
      expect(envio).not.toBeNull();
      expect(correo.enviados.slice(enviados).some((c) => c.para.includes(e.correo('norma')))).toBe(
        true,
      );

      await conectar(false);
      const sinIntegracion = await programar(admin, {
        canal: 'whatsapp',
        destinatarios: [celNorma],
      });
      expect(sinIntegracion.status).toBe(409);
      expect(error(sinIntegracion)).toMatchObject({
        codigo: 'CONFLICTO',
        mensaje: 'WhatsApp no está activo en la plataforma.',
      });
    } finally {
      if (previa === null) {
        await bd.integracion.deleteMany({ where: { tipo: 'whatsapp', aseguradora_id: null } });
      } else {
        await bd.integracion.update({
          where: { id: previa.id },
          data: { activa: previa.activa, estado: previa.estado },
        });
      }
    }
  });

  it('RN-REP-02: una empresa suspendida no ejecuta; la corrida queda fallida con «Empresa suspendida»', async () => {
    const otra = await crearEscenario(bd);
    const r = await programar(otra.usuarios.adminAndina, { destinatarios: ['jefe@andina.pe'] });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const p = r.body as Programado;
    await bd.empresa.update({ where: { id: otra.andina }, data: { estado: 'suspendida' } });
    const enviados = correo.enviados.length;
    const resumen = await app
      .get(ProgramadosService)
      .barrer(new Date(p.proxima_ejecucion), [otra.andina]);
    expect(resumen).toEqual({ ejecuciones: [], omitidas: 1, sin_encolar: 0 });
    await colas.esperarVacia();
    expect(correo.enviados.length).toBe(enviados);
    const corrida = await bd.ejecucionReporte.findFirstOrThrow({ where: { reporte_id: p.id } });
    expect(corrida).toMatchObject({ estado: 'fallida', error: 'Empresa suspendida' });
  });

  it('RN-REP-02: sin PATCH; se elimina (auditado) y otra empresa recibe 404; el superadmin programa con empresa_id', async () => {
    const r = await programar(e.usuarios.adminAndina, { destinatarios: ['borrar@andina.pe'] });
    const p = r.body as Programado;
    expect(
      (await como(e.usuarios.adminArequipa).delete(`/reportes/programados/${p.id}`)).status,
    ).toBe(404);
    expect(
      (await como(e.usuarios.adminAndina).delete(`/reportes/programados/${p.id}`)).status,
    ).toBe(204);
    expect(
      (await como(e.usuarios.adminAndina).delete(`/reportes/programados/${p.id}`)).status,
    ).toBe(404);
    const auditoria = await bd.registroAuditoria.findFirst({
      where: {
        entidad: 'reporte_programado',
        entidad_id: p.id,
        accion: 'reporte.programar',
        antes: { not: undefined },
      },
      orderBy: { creado_en: 'desc' },
    });
    expect(auditoria).not.toBeNull();

    const sa = e.usuarios.superadmin;
    const sin = await programar(sa, { destinatarios: ['sa@andina.pe'] });
    expect(sin.status).toBe(422);
    expect(error(sin).fields?.[0]?.mensaje).toBe('Elige la empresa.');
    const con = await programar(sa, { destinatarios: ['sa@andina.pe'], empresa_id: e.andina });
    expect(con.status).toBe(201);
    expect((con.body as Programado).empresa_id).toBe(e.andina);
  });

  // ── Volumen del consolidado (riesgo de #74) ────────────────────────────────

  it('volumen: el consolidado del superadmin con 36,000 matrículas responde el Tablero y el reporte en menos de 5 s', async () => {
    const aseguradora = await bd.aseguradora.findUniqueOrThrow({ where: { id: e.feseguros } });
    const empresa = (
      await bd.empresa.create({
        data: {
          aseguradora_id: aseguradora.id,
          razon_social: `Volumen ${e.sufijo} S.A.C.`,
          ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      })
    ).id;
    const sede = (await bd.sede.create({ data: { empresa_id: empresa, nombre: 'Planta' } })).id;
    const cursos: CursoCreado[] = [];
    for (let k = 0; k < 6; k++) {
      cursos.push(
        await crearCurso(bd, {
          categoria,
          empresa,
          titulo: `Curso volumen ${k} ${e.sufijo}`,
          obligatorio: true,
        }),
      );
    }
    const base = randomInt(10_000_000, 95_000_000);
    const usuarios = Array.from({ length: 6000 }, (_, k) => ({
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
    try {
      await bd.usuario.createMany({ data: usuarios });
      const matriculas = usuarios.flatMap((u, k) =>
        cursos.map((c, j) => ({
          id: randomUUID(),
          empresa_id: empresa,
          usuario_id: u.id,
          curso_id: c.id,
          origen: 'admin' as const,
          estado: (k + j) % 2 === 0 ? ('aprobado' as const) : ('en_curso' as const),
          nota_minima: 14,
          nota_final: (k + j) % 2 === 0 ? 16 : null,
          version_curso: 1,
        })),
      );
      for (let i = 0; i < matriculas.length; i += 6000) {
        await bd.matricula.createMany({ data: matriculas.slice(i, i + 6000) });
      }
      const aprobadas = matriculas.filter((m) => m.estado === 'aprobado');
      const codigoCurso = new Map(cursos.map((c) => [c.id, c.codigo]));
      for (let i = 0; i < aprobadas.length; i += 4000) {
        await bd.certificado.createMany({
          data: aprobadas.slice(i, i + 4000).map((m) => {
            const c = codigo(codigoCurso.get(m.curso_id) ?? 'X');
            return {
              empresa_id: empresa,
              matricula_id: m.id,
              usuario_id: m.usuario_id,
              curso_id: m.curso_id,
              codigo: c,
              nota: 16,
              emitido_en: new Date('2026-06-01T00:00:00Z'),
              vence_en: new Date('2027-06-01T00:00:00Z'),
              estado: 'vigente' as const,
              pdf_key: `certificados/prueba/${c}.pdf`,
              hash_verificacion: createHash('sha256').update(c).digest('hex'),
            };
          }),
        });
      }
      await bd.$executeRawUnsafe('ANALYZE matricula, certificado, usuario');
      const sa = e.usuarios.superadmin;
      const { aseguradora_id } = await bd.empresa.findUniqueOrThrow({ where: { id: empresa } });
      marca = await claveDeMarca(bd, aseguradora_id);

      // El consolidado cuenta toda la base, que las otras pruebas en paralelo cambian entre una
      // solicitud y la siguiente (T-42 #297): aquí se mide su tiempo y que incluya las 36,000
      // matrículas; la igualdad entre el Tablero y el reporte se compara con la empresa de esta
      // prueba, que nadie más toca.
      const t0 = Date.now();
      const tablero = await tableroDe(sa);
      const msTablero = Date.now() - t0;
      expect(tablero.cumplimiento.asignados).toBeGreaterThanOrEqual(36_000);

      const t1 = Date.now();
      const reporte = await reporteDe(sa);
      const msReporte = Date.now() - t1;
      expect(reporte.indicadores.cumplimiento.asignados).toBeGreaterThanOrEqual(36_000);
      expect(reporte.indicadores.cumplimiento.cumplen).toBeGreaterThanOrEqual(18_000);

      const t2 = Date.now();
      const deLaEmpresa = await reporteDe(sa, `?empresa_id=${empresa}`);
      const msEmpresa = Date.now() - t2;
      expect(deLaEmpresa.indicadores.cumplimiento).toEqual({
        asignados: 36_000,
        cumplen: 18_000,
        porcentaje: 50,
      });
      expect(deLaEmpresa.trabajadores).toHaveLength(6000);
      // T-83 (#438): las dos pestañas nuevas, en el consolidado.
      const t3 = Date.now();
      expect((await cursosDe(sa)).cursos.length).toBeGreaterThan(0);
      const msCursos = Date.now() - t3;
      const t4 = Date.now();
      expect((await certificadosDe(sa)).vigentes).toBeGreaterThanOrEqual(18_000);
      const msCertificados = Date.now() - t4;
      expect(msCursos).toBeLessThan(5000);
      expect(msCertificados).toBeLessThan(5000);
      const tableroDeLaEmpresa = await tableroDe(sa, `?empresa_id=${empresa}`);
      expect(tableroDeLaEmpresa.cumplimiento).toEqual(deLaEmpresa.indicadores.cumplimiento);
      console.info(
        `Volumen (#74): tablero ${msTablero} ms, reporte consolidado ${msReporte} ms, reporte de la empresa ${msEmpresa} ms.`,
      );
      expect(msTablero).toBeLessThan(5000);
      expect(msReporte).toBeLessThan(5000);
      expect(msEmpresa).toBeLessThan(5000);
    } finally {
      marca = await claveDeMarca(bd, e.feseguros);
      // Las 36,000 filas no se quedan: los consolidados de otras pruebas las leerían.
      await bd.certificado.deleteMany({ where: { empresa_id: empresa } });
      await bd.matricula.deleteMany({ where: { empresa_id: empresa } });
      await bd.usuario.deleteMany({ where: { empresa_id: empresa } });
    }
  }, 180_000);
});
