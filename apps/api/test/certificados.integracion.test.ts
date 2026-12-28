import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { calcularVenceEn, fechaDeLima, leerSorteo } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { CertificadosService } from '../src/certificacion/certificados/certificados.service.js';
import { VencimientosService } from '../src/certificacion/certificados/vencimientos.service.js';
import {
  ALMACEN_ARCHIVOS,
  type AlmacenArchivos,
} from '../src/infraestructura/archivos/almacen-archivos.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { crearPregunta, preguntasNumeradas } from './banco-datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T08 · Certificados (trabajador) (#70) contra PostgreSQL real, con la RLS de #52 y la API como
// novit_api (#142). RN-CER-01 a RN-CER-05, RN-RUT-03, RN-SEG-08 y los estados de 08 (certificado y
// matrícula), con las propuestas de P-96, P-97 y P-103. Casos CP-EVA-02 (parte del certificado),
// CP-CER-01 a 05, 07 a 14.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const DIA = 86_400_000;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const isoDia = (d: Date) => d.toISOString().slice(0, 10);
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
/** 00:05 de Lima de un día (05:05 UTC), la hora del job diario. */
const a005 = (iso: string) => new Date(`${iso}T05:05:00Z`);

interface CertificadoPropio {
  id: string;
  codigo: string;
  estado: { codigo: string; etiqueta: string };
  curso: { id: string; codigo: string; titulo: string };
  emitido_en: string;
  vence_en: string | null;
  descargable: boolean;
  enlace_verificacion: string;
  recertificacion: { matricula_id: string; curso_id: string; estado: string } | null;
}

describe('HU-T08 · Certificados (trabajador) (#70)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let rolTrabajador: string;
  let vencimientos: VencimientosService;
  let almacen: AlmacenArchivos;
  let colas: ColasMemoria;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Certificados');
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    const config = configuracionDePrueba({
      DATABASE_URL: url,
      WEB_ORIGEN: 'https://escuela.fesegurosperu.com',
    });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    // Como en Vercel (aplicacion.ts): un solo proxy de confianza, para simular dos IP (CP-CER-09).
    app.set('trust proxy', 1);
    await app.init();
    servidor = app.getHttpServer();
    vencimientos = app.get(VencimientosService);
    almacen = app.get<AlmacenArchivos>(ALMACEN_ARCHIVOS);
    colas = app.get<ColasMemoria>(SERVICIO_COLAS);
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      put: (ruta: string, cuerpo?: object) => s(request(servidor).put(`/v1${ruta}`)).send(cuerpo),
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
    };
  };

  /** Lee el cuerpo binario del PDF. */
  const binario = (r: request.Test) =>
    r.buffer(true).parse((res, fin) => {
      const partes: Buffer[] = [];
      res.on('data', (c: Buffer) => partes.push(c));
      res.on('end', () => {
        fin(null, Buffer.concat(partes));
      });
    });

  async function trabajador(
    empresa: string,
    nombres = 'Norma',
    o: { email?: string; sede?: string | null } = {},
  ): Promise<string> {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: o.sede ?? null,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: 'Quispe',
        apellido_materno: 'Huamán',
        email: o.email ?? null,
        correo_verificado_en: o.email ? new Date() : null,
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  }

  /** Curso propio de la empresa con banco de 10 preguntas y evaluación de 10 (CP-EVA-02). */
  async function cursoConEvaluacion(empresa: string, codigo?: string): Promise<CursoCreado> {
    const c = await crearCurso(bd, {
      categoria,
      empresa,
      titulo: `Uso correcto de EPP ${randomInt(100_000, 999_999)}`,
      obligatorio: true,
      ...(codigo !== undefined ? { codigo } : {}),
    });
    const banco = await bd.bancoPreguntas.create({
      data: { empresa_id: empresa, curso_id: c.id, nombre: c.titulo },
    });
    for (const p of preguntasNumeradas(10, 'Pregunta de EPP')) await crearPregunta(bd, banco.id, p);
    const ev = await bd.evaluacion.create({
      data: {
        curso_id: c.id,
        banco_id: banco.id,
        cantidad_sorteo: 10,
        nota_minima: 14,
        mostrar_respuestas: true,
      },
    });
    return { ...c, evaluacion: ev.id };
  }

  /** Rinde con `correctas` de 10 y devuelve la respuesta de POST /intentos/{id}/enviar. */
  async function rendir(usuario: string, matricula: string, correctas: number) {
    const inicio = await como(usuario).post(`/matriculas/${matricula}/intentos`);
    expect(inicio.status).toBe(201);
    const intento = (inicio.body as { id: string }).id;
    const fila = await bd.intento.findUniqueOrThrow({ where: { id: intento } });
    const sorteo = leerSorteo(fila.preguntas_sorteadas) ?? [];
    const respuestas = sorteo.map((p, k) => ({
      pregunta_id: p.pregunta_id,
      alternativas:
        k < correctas
          ? p.alternativas.filter((a) => a.es_correcta).map((a) => a.id)
          : [p.alternativas.find((a) => !a.es_correcta)?.id ?? ''],
    }));
    expect(
      (await como(usuario).put(`/intentos/${intento}/respuestas`, { respuestas })).status,
    ).toBe(200);
    return como(usuario).post(`/intentos/${intento}/enviar`);
  }

  /** Certificado creado como dueño (sin RLS), igual que la semilla. */
  async function certificar(
    matricula: string,
    o: {
      estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado';
      emitido: string;
      vence?: string;
    },
  ): Promise<{ id: string; codigo: string }> {
    const m = await bd.matricula.findUniqueOrThrow({
      where: { id: matricula },
      include: { curso: { select: { codigo: true } } },
    });
    const emitido = dia(o.emitido);
    const codigo = `FS-${m.curso.codigo}-${emitido.getUTCFullYear()}-${Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('')}`;
    const c = await bd.certificado.create({
      data: {
        empresa_id: m.empresa_id,
        matricula_id: m.id,
        usuario_id: m.usuario_id,
        curso_id: m.curso_id,
        codigo,
        nota: 16,
        emitido_en: emitido,
        vence_en: o.vence === undefined ? calcularVenceEn(emitido, 12) : dia(o.vence),
        estado: o.estado,
        pdf_key: `certificados/prueba/${codigo}.pdf`,
        hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
      },
    });
    return { id: c.id, codigo };
  }

  /** Empresa propia para los casos del job: así la corrida no toca datos de otras pruebas. */
  async function empresaDePrueba(alerta = 30, vigencia = 12): Promise<string> {
    return (
      await bd.empresa.create({
        data: {
          aseguradora_id: e.feseguros,
          razon_social: `Empresa del job ${randomInt(1000, 9999)} S.A.C.`,
          ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
          alerta_vencimiento_dias: alerta,
          vigencia_certificado_meses: vigencia,
        },
      })
    ).id;
  }

  async function adminDe(empresa: string): Promise<string> {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres: 'María',
        apellido_paterno: 'Fuentes',
        email: `maria.${randomInt(100_000, 999_999)}@prueba.pe`,
        correo_verificado_en: new Date(),
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'admin_empresa' } });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    return u.id;
  }

  // ── Emisión al aprobar (CP-EVA-02, CP-CER-12, CP-CER-04) ─────────────────────

  it('CP-EVA-02 / CP-CER-12: aprobar emite el certificado en la misma respuesta y sale un solo correo', async () => {
    const c = await cursoConEvaluacion(e.andina);
    const usuario = await trabajador(e.andina, 'Norma', { email: `norma.${e.sufijo}@prueba.pe` });
    const matricula = await crearMatricula(bd, {
      empresa: e.andina,
      usuario,
      curso: c.id,
      estado: 'completado',
      avance: 100,
    });
    const envio = await rendir(usuario, matricula, 7);
    expect(envio.status).toBe(200);
    expect(
      (envio.body as { resultado: { nota: number; aprobado: boolean } }).resultado,
    ).toMatchObject({ nota: 14, aprobado: true });
    // En la misma transacción: al responder ya existen la matrícula aprobada y su certificado.
    const m = await bd.matricula.findUniqueOrThrow({
      where: { id: matricula },
      include: { certificados: true },
    });
    expect(m.estado).toBe('aprobado');
    expect(m.certificados).toHaveLength(1);
    const cert = m.certificados[0];
    if (cert === undefined) throw new Error('Sin certificado.');
    const hoy = fechaDeLima(new Date());
    expect(cert.estado).toBe('vigente');
    expect(isoDia(cert.emitido_en)).toBe(isoDia(hoy));
    // RN-CER-02: 12 meses (vigencia por defecto de la empresa).
    expect(isoDia(cert.vence_en)).toBe(isoDia(calcularVenceEn(hoy, 12)));
    expect(Number(cert.nota)).toBe(14);
    expect(cert.codigo).toMatch(
      new RegExp(`^FS-${c.codigo}-${hoy.getUTCFullYear()}-[0-9A-HJKMNP-TV-Z]{8}$`),
    );
    expect(cert.pdf_key).toBe(`certificados/${cert.id}.pdf`);
    expect(cert.hash_verificacion).toMatch(/^[0-9a-f]{64}$/);

    await colas.esperarVacia();
    // P-103, punto 5: campana «Ya tienes tu certificado de {curso}»; el correo es curso_aprobado (RN-NOT-08, T-135 #562). Los avisos de
    // insignias y nivel de HU-T10 (#88) van aparte (tipo insignia y nivel).
    const avisos = await bd.notificacion.findMany({
      where: { usuario_id: usuario, tipo: 'certificado' },
    });
    expect(avisos.map((a) => a.titulo)).toEqual([`Ya tienes tu certificado de ${c.titulo}`]);
    expect(avisos[0]?.enlace).toBe('/certificados');
    expect(
      await bd.envioMensaje.findMany({
        where: { usuario_id: usuario },
        select: { plantilla: { select: { clave: true } } },
      }),
    ).toEqual([{ plantilla: { clave: 'curso_aprobado' } }]);
    // RN-CER-01: el PDF se genera en cola y queda en pdf_key.
    expect(await almacen.existe(cert.pdf_key)).toBe(true);
  });

  it('CP-CER-04: dos aprobaciones del mismo curso dan códigos distintos; la base rechaza uno repetido', async () => {
    const c = await cursoConEvaluacion(e.andina);
    const codigos: string[] = [];
    for (const nombre of ['Norma', 'David']) {
      const usuario = await trabajador(e.andina, nombre);
      const matricula = await crearMatricula(bd, {
        empresa: e.andina,
        usuario,
        curso: c.id,
        estado: 'completado',
        avance: 100,
      });
      expect((await rendir(usuario, matricula, 9)).status).toBe(200);
      const cert = await bd.certificado.findUniqueOrThrow({ where: { matricula_id: matricula } });
      codigos.push(cert.codigo);
    }
    expect(new Set(codigos).size).toBe(2);
    const otro = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: await trabajador(e.andina, 'Rosa'),
      curso: c.id,
      estado: 'aprobado',
      nota_final: 15,
    });
    const m = await bd.matricula.findUniqueOrThrow({ where: { id: otro } });
    await expect(
      bd.certificado.create({
        data: {
          empresa_id: m.empresa_id,
          matricula_id: m.id,
          usuario_id: m.usuario_id,
          curso_id: m.curso_id,
          codigo: codigos[0] ?? '',
          nota: 15,
          emitido_en: dia('2026-12-10'),
          vence_en: dia('2027-12-10'),
          estado: 'vigente',
          pdf_key: 'certificados/x.pdf',
          hash_verificacion: '0'.repeat(64),
        },
      }),
    ).rejects.toThrow();
  });

  it('desaprobar no emite certificado', async () => {
    const c = await cursoConEvaluacion(e.andina);
    const usuario = await trabajador(e.andina);
    const matricula = await crearMatricula(bd, {
      empresa: e.andina,
      usuario,
      curso: c.id,
      estado: 'completado',
      avance: 100,
    });
    expect((await rendir(usuario, matricula, 5)).status).toBe(200);
    expect(await bd.certificado.count({ where: { matricula_id: matricula } })).toBe(0);
  });

  // ── Mis certificados y PDF: solo lo propio (CP-CER-11, RN-SEG-08, P-97) ──────

  describe('CP-CER-11 / RN-SEG-08: Mis certificados y descarga solo del propio', () => {
    let norma: string;
    let david: string;
    let sst: { id: string; codigo: string };
    let alt: { id: string; codigo: string };
    let rcpDavid: { id: string; codigo: string };
    let revocado: { id: string; codigo: string };
    let deArequipa: { id: string; codigo: string };

    beforeAll(async () => {
      norma = await trabajador(e.andina, 'Norma');
      david = await trabajador(e.andina, 'David');
      const curso = async (t: string) =>
        crearCurso(bd, { categoria, empresa: e.andina, titulo: `${t} ${randomUUID()}` });
      const aprobada = async (usuario: string, cursoId: string, estado = 'aprobado' as const) =>
        crearMatricula(bd, {
          empresa: e.andina,
          usuario,
          curso: cursoId,
          estado,
          avance: 100,
          nota_final: 16,
        });
      sst = await certificar(await aprobada(norma, (await curso('SST')).id), {
        estado: 'vigente',
        emitido: '2026-06-10',
      });
      alt = await certificar(
        await crearMatricula(bd, {
          empresa: e.andina,
          usuario: norma,
          curso: (await curso('Trabajos en altura')).id,
          estado: 'vencido',
          nota_final: 15,
        }),
        { estado: 'vencido', emitido: '2025-01-10' },
      );
      revocado = await certificar(await aprobada(norma, (await curso('LOTO')).id), {
        estado: 'revocado',
        emitido: '2026-05-10',
      });
      rcpDavid = await certificar(await aprobada(david, (await curso('RCP')).id), {
        estado: 'por_vencer',
        emitido: '2025-12-20',
      });
      const cursoAqp = await crearCurso(bd, { categoria, titulo: `SST general ${e.sufijo}` });
      deArequipa = await certificar(
        await crearMatricula(bd, {
          empresa: e.arequipa,
          usuario: e.usuarios.joseArequipa,
          curso: cursoAqp.id,
          estado: 'aprobado',
          nota_final: 16,
        }),
        { estado: 'vigente', emitido: '2026-06-10' },
      );
    });

    it('GET /me/certificados trae solo los de la sesión, con estado, código, emisión y vencimiento', async () => {
      const r = await como(norma).get('/me/certificados');
      expect(r.status).toBe(200);
      const datos = (r.body as { datos: CertificadoPropio[] }).datos;
      expect(datos.map((c) => c.codigo).sort()).toEqual(
        [sst.codigo, alt.codigo, revocado.codigo].sort(),
      );
      const porCodigo = new Map(datos.map((c) => [c.codigo, c]));
      expect(porCodigo.get(sst.codigo)).toMatchObject({
        estado: { codigo: 'vigente', etiqueta: 'Vigente' },
        emitido_en: '2026-06-10',
        vence_en: '2027-06-10',
        descargable: true,
        enlace_verificacion: `/verificar/${sst.codigo}`,
      });
      expect(porCodigo.get(alt.codigo)?.estado.etiqueta).toBe('Vencido');
      // P-97, punto 6: el revocado se ve «Revocado», sin descarga ni vigencia.
      expect(porCodigo.get(revocado.codigo)).toMatchObject({
        estado: { codigo: 'revocado', etiqueta: 'Revocado' },
        descargable: false,
        vence_en: null,
      });
      expect(datos.some((c) => c.codigo === rcpDavid.codigo)).toBe(false);
    });

    it('el PDF propio se descarga; el de otro trabajador de la misma empresa responde 404', async () => {
      const propio = await binario(como(norma).get(`/certificados/${sst.id}/pdf`));
      expect(propio.status).toBe(200);
      expect(propio.headers['content-type']).toBe('application/pdf');
      expect(propio.headers['content-disposition']).toContain(`${sst.codigo}.pdf`);
      expect((propio.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
      // Se generó al pedirlo y quedó guardado.
      expect(await almacen.existe(`certificados/prueba/${sst.codigo}.pdf`)).toBe(true);

      const ajeno = await como(norma).get(`/certificados/${rcpDavid.id}/pdf`);
      expect(ajeno.status).toBe(404);
      expect((ajeno.body as { error: { codigo: string } }).error.codigo).toBe('NO_ENCONTRADO');
      expect((await como(david).get(`/certificados/${sst.id}/pdf`)).status).toBe(404);
    });

    it('P-97: el PDF de un revocado responde 409 «El certificado fue revocado.»', async () => {
      const r = await como(norma).get(`/certificados/${revocado.id}/pdf`);
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({
        error: { codigo: 'CONFLICTO', mensaje: 'El certificado fue revocado.' },
      });
    });

    it('RN-SEG-08: admin de la empresa y superadmin descargan; otra empresa 404; supervisor y aseguradora 403', async () => {
      expect(
        (await binario(como(e.usuarios.adminAndina).get(`/certificados/${rcpDavid.id}/pdf`)))
          .status,
      ).toBe(200);
      expect(
        (await binario(como(e.usuarios.superadmin).get(`/certificados/${deArequipa.id}/pdf`)))
          .status,
      ).toBe(200);
      expect((await como(e.usuarios.adminArequipa).get(`/certificados/${sst.id}/pdf`)).status).toBe(
        404,
      );
      expect(
        (await como(e.usuarios.adminAndina).get(`/certificados/${deArequipa.id}/pdf`)).status,
      ).toBe(404);
      // El supervisor lleva además el rol trabajador: con él solo ve lo propio (404 a lo ajeno).
      expect(
        (await como(e.usuarios.supervisorLima).get(`/certificados/${sst.id}/pdf`)).status,
      ).toBe(404);
      expect(
        (await como(e.usuarios.adminFeSeguros).get(`/certificados/${sst.id}/pdf`)).status,
      ).toBe(403);
      expect((await como(e.usuarios.adminFeSeguros).get('/me/certificados')).status).toBe(403);
      expect((await request(servidor).get('/v1/me/certificados')).status).toBe(401);
      expect((await como(norma).get('/certificados/no-es-uuid/pdf')).status).toBe(404);
    });

    it('CP-CER-03: la verificación pública muestra nombre, curso, fecha y vigencia, sin documento', async () => {
      const r = await request(servidor).get(`/v1/verificar/${sst.codigo.toLowerCase()}`);
      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        codigo: sst.codigo,
        estado: { codigo: 'vigente', etiqueta: 'Vigente' },
        trabajador: 'Norma Quispe Huamán',
        curso: expect.stringMatching(/^SST /) as unknown,
        emitido_en: '2026-06-10',
        vence_en: '2027-06-10',
        // T-172 (#625): la clave de la aseguradora, para el logo de la página.
        marca: expect.stringMatching(/^[a-z][a-z0-9-]+$/) as unknown,
      });
      const u = await bd.usuario.findUniqueOrThrow({ where: { id: norma } });
      expect(JSON.stringify(r.body)).not.toContain(u.nro_documento);
      // P-97: el revocado se ve «Revocado», con nombre y curso y sin vigencia.
      const rev = await request(servidor).get(`/v1/verificar/${revocado.codigo}`);
      expect(rev.body).toMatchObject({ estado: { etiqueta: 'Revocado' }, vence_en: null });
      expect((await request(servidor).get('/v1/verificar/FS-SST-2026-0000000I')).status).toBe(404);
      expect((await request(servidor).get('/v1/verificar/FS-ZZZ-2026-00000000')).status).toBe(404);
    });

    it('CP-CER-09: 30 consultas por minuto por IP; la 31 responde 429 y otra IP sigue', async () => {
      const ip = `203.0.113.${randomInt(1, 250)}`;
      const consultar = (desde: string) =>
        request(servidor).get(`/v1/verificar/${sst.codigo}`).set('X-Forwarded-For', desde);
      for (let i = 0; i < 30; i++) expect((await consultar(ip)).status).toBe(200);
      const exceso = await consultar(ip);
      expect(exceso.status).toBe(429);
      expect((exceso.body as { error: { codigo: string } }).error.codigo).toBe('LIMITE');
      expect(Number(exceso.headers['retry-after'])).toBeGreaterThan(0);
      expect((await consultar(`198.51.100.${randomInt(1, 250)}`)).status).toBe(200);
    });
  });

  // ── Job diario (CP-CER-01, 02, 05, 07, 08, 14) ──────────────────────────────

  it('CP-CER-01 / CP-CER-05: al faltar 30 días pasa a por_vencer, crea la recertificación sin duplicar y avisa', async () => {
    const empresa = await empresaDePrueba(30);
    const admin = await adminDe(empresa);
    const c = await crearCurso(bd, { categoria, empresa, titulo: `SST ${randomInt(1000, 9999)}` });
    const usuario = await trabajador(empresa, 'Norma', {
      email: `norma.j${randomInt(1, 1e6)}@prueba.pe`,
    });
    const matricula = await crearMatricula(bd, {
      empresa,
      usuario,
      curso: c.id,
      estado: 'aprobado',
      nota_final: 16,
    });
    const cert = await certificar(matricula, { estado: 'vigente', emitido: '2025-12-05' });

    // Un día antes (faltan 31) no cambia.
    await vencimientos.procesar(a005('2026-11-04'), { empresa_ids: [empresa] });
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'vigente',
    );

    const r = await vencimientos.procesar(a005('2026-11-05'), { empresa_ids: [empresa] });
    expect(r).toMatchObject({ por_vencer: 1, recertificaciones: 1 });
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'por_vencer',
    );
    expect((await bd.matricula.findUniqueOrThrow({ where: { id: matricula } })).estado).toBe(
      'aprobado',
    );
    const recert = await bd.recertificacion.findUniqueOrThrow({
      where: { certificado_anterior_id: cert.id },
      include: { matricula_nueva: true },
    });
    expect(recert.matricula_nueva).toMatchObject({
      estado: 'no_iniciado',
      origen: 'recertificacion',
      usuario_id: usuario,
      curso_id: c.id,
    });
    // Avisos: el trabajador (correo y campana) y el admin (resumen por correo).
    const campana = await bd.notificacion.findMany({ where: { usuario_id: usuario } });
    expect(campana.map((n) => n.titulo)).toEqual([
      `Tu certificado de ${c.titulo} vence el 05/12/2026. Ya puedes hacer la recertificación.`,
    ]);
    expect(campana[0]?.enlace).toBe(`/cursos/${c.id}`);
    const envios = await bd.envioMensaje.findMany({
      where: { empresa_id: empresa },
      include: { plantilla: { select: { clave: true } } },
    });
    expect(envios.map((x) => [x.usuario_id, x.plantilla.clave]).sort()).toEqual(
      [
        [usuario, 'certificado_por_vencer'],
        [admin, 'certificados_por_vencer_resumen'],
      ].sort(),
    );

    // La segunda corrida (al día siguiente) no crea otra matrícula ni avisa otra vez.
    const otra = await vencimientos.procesar(a005('2026-11-06'), { empresa_ids: [empresa] });
    expect(otra).toMatchObject({ por_vencer: 0, recertificaciones: 0, avisos: 0 });
    expect(
      await bd.matricula.count({ where: { usuario_id: usuario, origen: 'recertificacion' } }),
    ).toBe(1);
    expect(await bd.envioMensaje.count({ where: { empresa_id: empresa } })).toBe(2);
  });

  it('CP-CER-02: con vence_en 04/12/2026, el job del 05/12/2026 lo deja vencido y la matrícula vencida', async () => {
    const empresa = await empresaDePrueba(30);
    const c = await crearCurso(bd, { categoria, empresa, titulo: `ALT ${randomInt(1000, 9999)}` });
    const usuario = await trabajador(empresa);
    const matricula = await crearMatricula(bd, {
      empresa,
      usuario,
      curso: c.id,
      estado: 'aprobado',
      nota_final: 15,
    });
    const cert = await certificar(matricula, {
      estado: 'por_vencer',
      emitido: '2025-12-04',
      vence: '2026-12-04',
    });
    await vencimientos.procesar(a005('2026-12-04'), { empresa_ids: [empresa] });
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'por_vencer',
    );
    const r = await vencimientos.procesar(a005('2026-12-05'), { empresa_ids: [empresa] });
    expect(r.vencidos).toBe(1);
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'vencido',
    );
    expect((await bd.matricula.findUniqueOrThrow({ where: { id: matricula } })).estado).toBe(
      'vencido',
    );
  });

  it('CP-CER-08: con 60 días de alerta pasa a por_vencer; con 30, sigue vigente', async () => {
    const [con60, con30] = [await empresaDePrueba(60), await empresaDePrueba(30)];
    const certs: string[] = [];
    for (const empresa of [con60, con30]) {
      const c = await crearCurso(bd, {
        categoria,
        empresa,
        titulo: `SST ${randomInt(1000, 9999)}`,
      });
      const m = await crearMatricula(bd, {
        empresa,
        usuario: await trabajador(empresa),
        curso: c.id,
        estado: 'aprobado',
        nota_final: 16,
      });
      certs.push((await certificar(m, { estado: 'vigente', emitido: '2025-12-04' })).id);
    }
    // Vencen el 04/12/2026: el 05/10/2026 faltan 60 días.
    const r = await vencimientos.procesar(a005('2026-10-05'), { empresa_ids: [con60, con30] });
    expect(r.por_vencer).toBe(1);
    const [a, b] = await Promise.all(
      certs.map((id) => bd.certificado.findUniqueOrThrow({ where: { id } })),
    );
    expect(a?.estado).toBe('por_vencer');
    expect(b?.estado).toBe('vigente');
    expect(await bd.recertificacion.count({ where: { certificado_anterior_id: certs[0] } })).toBe(
      1,
    );
    expect(await bd.notificacion.count({ where: { usuario_id: a?.usuario_id } })).toBe(1);
  });

  it('#146: en una empresa suspendida el job cambia el estado y crea la recertificación, sin avisos', async () => {
    const empresa = await empresaDePrueba(30);
    await adminDe(empresa);
    const c = await crearCurso(bd, { categoria, empresa, titulo: `SST ${randomInt(1000, 9999)}` });
    const m = await crearMatricula(bd, {
      empresa,
      usuario: await trabajador(empresa, 'Norma', { email: `n.${randomInt(1, 1e6)}@prueba.pe` }),
      curso: c.id,
      estado: 'aprobado',
      nota_final: 16,
    });
    const cert = await certificar(m, { estado: 'vigente', emitido: '2025-12-05' });
    await bd.empresa.update({ where: { id: empresa }, data: { estado: 'suspendida' } });
    const r = await vencimientos.procesar(a005('2026-11-05'), { empresa_ids: [empresa] });
    expect(r).toMatchObject({ por_vencer: 1, recertificaciones: 1, avisos: 0 });
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'por_vencer',
    );
    expect(await bd.envioMensaje.count({ where: { empresa_id: empresa } })).toBe(0);
  });

  it('CP-CER-07 / RN-RUT-03: aprobar la recertificación emite un certificado nuevo; el anterior vence en su fecha', async () => {
    const empresa = await empresaDePrueba(30);
    const c = await cursoConEvaluacion(empresa);
    const usuario = await trabajador(empresa);
    const anterior = await crearMatricula(bd, {
      empresa,
      usuario,
      curso: c.id,
      estado: 'aprobado',
      nota_final: 15,
    });
    const hoy = fechaDeLima(new Date());
    // Vence en 10 días: ya está por vencer.
    const venceAnterior = new Date(hoy.getTime() + 10 * DIA);
    const cert = await certificar(anterior, {
      estado: 'vigente',
      emitido: isoDia(new Date(venceAnterior.getTime() - 365 * DIA)),
      vence: isoDia(venceAnterior),
    });
    await vencimientos.procesar(new Date(), { empresa_ids: [empresa] });
    const recert = await bd.recertificacion.findUniqueOrThrow({
      where: { certificado_anterior_id: cert.id },
    });
    // RN-RUT-03 no impidió la matrícula de recertificación; el trabajador la cursa y la aprueba.
    await bd.matricula.update({
      where: { id: recert.matricula_nueva_id },
      data: { estado: 'completado', avance_pct: 100 },
    });
    expect((await rendir(usuario, recert.matricula_nueva_id, 9)).status).toBe(200);
    const nuevo = await bd.certificado.findUniqueOrThrow({
      where: { matricula_id: recert.matricula_nueva_id },
    });
    expect(isoDia(nuevo.emitido_en)).toBe(isoDia(hoy));
    expect(isoDia(nuevo.vence_en)).toBe(isoDia(calcularVenceEn(hoy, 12)));
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'por_vencer',
    );
    // Al pasar su vence_en, el anterior queda vencido (y su matrícula); el nuevo sigue vigente.
    await vencimientos.procesar(new Date(venceAnterior.getTime() + DIA + 6 * 3_600_000), {
      empresa_ids: [empresa],
    });
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
      'vencido',
    );
    expect((await bd.matricula.findUniqueOrThrow({ where: { id: anterior } })).estado).toBe(
      'vencido',
    );
    expect((await bd.certificado.findUniqueOrThrow({ where: { id: nuevo.id } })).estado).toBe(
      'vigente',
    );
    // P-96: Mis cursos muestra una tarjeta del curso, «Aprobado», con la matrícula nueva.
    const mis = await como(usuario).get('/me/matriculas');
    const tarjetas = (
      mis.body as {
        datos: { id: string; curso: { id: string }; estado_visible: { codigo: string } }[];
      }
    ).datos.filter((t) => t.curso.id === c.id);
    expect(tarjetas).toHaveLength(1);
    expect(tarjetas[0]).toMatchObject({
      id: recert.matricula_nueva_id,
      estado_visible: { codigo: 'aprobado' },
    });
  });

  it('CP-CER-14: lo aprobado antes de la etapa 2 recibe su certificado una sola vez, sin avisos', async () => {
    const empresa = await empresaDePrueba(30);
    const c = await cursoConEvaluacion(empresa);
    const ahora = new Date();
    const hace = (dias: number) => new Date(ahora.getTime() - dias * DIA);
    const casos = [hace(60), hace(365 - 20), hace(395)];
    const matriculas: string[] = [];
    for (const momento of casos) {
      const usuario = await trabajador(empresa, 'Juan', {
        email: `j.${randomInt(1, 1e6)}@prueba.pe`,
      });
      const m = await crearMatricula(bd, {
        empresa,
        usuario,
        curso: c.id,
        estado: 'aprobado',
        avance: 100,
        nota_final: 16,
      });
      await bd.intento.create({
        data: {
          evaluacion_id: c.evaluacion ?? '',
          matricula_id: m,
          nro: 1,
          preguntas_sorteadas: [],
          estado: 'enviado',
          iniciado_en: new Date(momento.getTime() - 20 * 60_000),
          enviado_en: momento,
          nota: 16,
          aprobado: true,
        },
      });
      matriculas.push(m);
    }
    const primera = await vencimientos.procesar(ahora, { empresa_ids: [empresa] });
    expect(primera.emitidos).toBe(3);
    expect(primera.avisos).toBe(0);
    const certs = await Promise.all(
      matriculas.map((id) =>
        bd.certificado.findUniqueOrThrow({
          where: { matricula_id: id },
          include: { recertificacion: true, matricula: { select: { estado: true } } },
        }),
      ),
    );
    expect(certs.map((x) => isoDia(x.emitido_en))).toEqual(
      casos.map((d) => isoDia(fechaDeLima(d))),
    );
    expect(certs.map((x) => x.estado)).toEqual(['vigente', 'por_vencer', 'vencido']);
    expect(certs.map((x) => x.recertificacion !== null)).toEqual([false, true, true]);
    expect(certs.map((x) => x.matricula.estado)).toEqual(['aprobado', 'aprobado', 'vencido']);
    expect(
      await bd.notificacion.count({
        where: { usuario_id: { in: certs.map((x) => x.usuario_id) } },
      }),
    ).toBe(0);
    expect(await bd.envioMensaje.count({ where: { empresa_id: empresa } })).toBe(0);

    const segunda = await vencimientos.procesar(ahora, { empresa_ids: [empresa] });
    expect(segunda).toMatchObject({
      emitidos: 0,
      por_vencer: 0,
      vencidos: 0,
      recertificaciones: 0,
    });
    expect(await bd.certificado.count({ where: { empresa_id: empresa } })).toBe(3);
  });

  // ── Inicio y Mis cursos (CP-CER-13, P-96) ────────────────────────────────────

  it('CP-CER-13 / P-96: Inicio trae los certificados por vencer propios; Mis cursos, una tarjeta por curso', async () => {
    const empresa = await empresaDePrueba(30);
    const c = await crearCurso(bd, { categoria, empresa, titulo: `RCP ${randomInt(1000, 9999)}` });
    const david = await trabajador(empresa, 'David');
    const norma = await trabajador(empresa, 'Norma');
    const m = await crearMatricula(bd, {
      empresa,
      usuario: david,
      curso: c.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 15,
    });
    const hoy = fechaDeLima(new Date());
    const vence = new Date(hoy.getTime() + 20 * DIA);
    const cert = await certificar(m, {
      estado: 'vigente',
      emitido: isoDia(new Date(vence.getTime() - 365 * DIA)),
      vence: isoDia(vence),
    });
    await vencimientos.procesar(new Date(), { empresa_ids: [empresa] });
    const recert = await bd.recertificacion.findUniqueOrThrow({
      where: { certificado_anterior_id: cert.id },
    });

    const inicio = await como(david).get('/me/inicio');
    expect(inicio.status).toBe(200);
    expect((inicio.body as { certificados_por_vencer: unknown[] }).certificados_por_vencer).toEqual(
      [
        {
          id: cert.id,
          codigo: cert.codigo,
          curso: { id: c.id, titulo: c.titulo },
          vence_en: isoDia(vence),
          recertificacion_matricula_id: recert.matricula_nueva_id,
        },
      ],
    );
    const deNorma = await como(norma).get('/me/inicio');
    expect(
      (deNorma.body as { certificados_por_vencer: unknown[] }).certificados_por_vencer,
    ).toEqual([]);

    const mis = await como(david).get('/me/matriculas');
    const tarjetas = (
      mis.body as {
        datos: {
          id: string;
          estado: string;
          curso: { id: string };
          estado_visible: { codigo: string; etiqueta: string };
          certificado: { id: string; estado: string; vence_en: string } | null;
        }[];
      }
    ).datos.filter((t) => t.curso.id === c.id);
    expect(tarjetas).toHaveLength(1);
    expect(tarjetas[0]).toMatchObject({
      id: recert.matricula_nueva_id,
      estado: 'no_iniciado',
      estado_visible: { codigo: 'por_vencer', etiqueta: 'Por vencer' },
      certificado: { id: cert.id, estado: 'por_vencer', vence_en: isoDia(vence) },
    });
  });

  it('#95 B12: tarea:regenerar-pdf vuelve a generar los PDF guardados, sin los revocados', async () => {
    const norma = await trabajador(e.andina, 'Norma');
    const crear = async (estado: 'vigente' | 'revocado') => {
      const c = await crearCurso(bd, {
        categoria,
        empresa: e.andina,
        titulo: `Regenerar ${randomInt(100_000, 999_999)}`,
      });
      const m = await crearMatricula(bd, {
        empresa: e.andina,
        usuario: norma,
        curso: c.id,
        estado: 'aprobado',
        avance: 100,
        nota_final: 16,
      });
      return certificar(m, { estado, emitido: '2026-11-02' });
    };
    const vigente = await crear('vigente');
    const revocado = await crear('revocado');
    const viejo = Buffer.from('PDF anterior con [MUESTRA]');
    for (const c of [vigente, revocado]) {
      await almacen.guardar(`certificados/prueba/${c.codigo}.pdf`, viejo, 'application/pdf');
    }
    const r = await app
      .get(CertificadosService)
      .regenerarPdfs({ codigos: [vigente.codigo, revocado.codigo] });
    expect(r).toEqual({ regenerados: 1, fallidos: [] });
    const nuevo = await almacen.leer(`certificados/prueba/${vigente.codigo}.pdf`);
    expect(nuevo?.subarray(0, 5).toString()).toBe('%PDF-');
    expect(await almacen.leer(`certificados/prueba/${revocado.codigo}.pdf`)).toEqual(viejo);
    // Sin filtros que coincidan no toca nada.
    expect(
      await app.get(CertificadosService).regenerarPdfs({ codigos: ['FS-XXX-2026-NOEXISTE'] }),
    ).toEqual({ regenerados: 0, fallidos: [] });
  });

  it('OpenAPI: Mis certificados, PDF y verificación pública con sus respuestas y su seguridad', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    type Ruta = { get?: { security?: unknown[]; responses: Record<string, unknown> } };
    const rutas = (r.body as { paths: Record<string, Ruta> }).paths;
    const mis = rutas['/v1/me/certificados']?.get;
    expect(mis?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(mis?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403']),
    );
    const pdf = rutas['/v1/certificados/{id}/pdf']?.get;
    expect(pdf?.security).toEqual([{ bearer: [] }]);
    expect(Object.keys(pdf?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403', '404', '409']),
    );
    const verificar = rutas['/v1/verificar/{codigo}']?.get;
    expect(verificar?.security ?? []).toEqual([]);
    expect(Object.keys(verificar?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '404', '429']),
    );
  });
});
