import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { calcularVenceEn, leerSorteo } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import type { ColasMemoria } from '../src/infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS } from '../src/infraestructura/colas/servicio-colas.js';
import { LogrosService } from '../src/logros/logros.service.js';
import { LogrosTareas } from '../src/logros/logros.tarea.js';
import { RendimientoService } from '../src/logros/rendimiento.service.js';
import type { AlcanceSolicitud } from '../src/seguridad/sesion.js';
import { crearPregunta, preguntasNumeradas } from './banco-datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoCreado } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-T10 · Logros y Mi rendimiento (#88) contra PostgreSQL real, con la RLS y la API como
// novit_api. RN-LOG-01 a RN-LOG-08 (P-133 #254, P-159 #323), P-134 (#255) y CP-LOG-01 a CP-LOG-08.
// Cada caso usa su propia empresa: los jobs se limitan a ella y no tocan los datos de otras pruebas.
// Los relojes de los jobs se fijan en hora de Lima (UTC−5), nunca en el día UTC (#329, #338).

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);

interface Logros {
  puntos: number;
  nivel: { numero: number; nombre: string };
  siguiente_nivel: { numero: number; nombre: string } | null;
  faltan: number | null;
  racha_semanas: number;
  insignias: { clave: string; obtenida: boolean; obtenida_en: string | null }[];
  insignias_obtenidas: number;
  insignias_total: number;
  movimientos: { motivo: string; puntos: number; descripcion: string }[];
}

describe('HU-T10 · Logros y Mi rendimiento (#88)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let rolTrabajador: string;
  let colas: ColasMemoria;
  let logros: LogrosService;
  let tareas: LogrosTareas;
  let rendimiento: RendimientoService;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Logros');
    rolTrabajador = (await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } })).id;
    const config = configuracionDePrueba({ DATABASE_URL: url });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
    colas = app.get<ColasMemoria>(SERVICIO_COLAS);
    logros = app.get(LogrosService);
    tareas = app.get(LogrosTareas);
    rendimiento = app.get(RendimientoService);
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

  const alcanceDe = (usuario: string, empresa: string): AlcanceSolicitud => ({
    alcance: 'propio',
    usuario_id: usuario,
    empresa_id: empresa,
    aseguradora_id: null,
    sedes: [],
  });

  async function empresaDePrueba(): Promise<string> {
    return (
      await bd.empresa.create({
        data: {
          aseguradora_id: e.feseguros,
          razon_social: `Empresa de logros ${String(randomInt(1000, 9999))} S.A.C.`,
          ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      })
    ).id;
  }

  async function trabajador(empresa: string, nombres = 'Norma'): Promise<string> {
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: 'Quispe',
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rolTrabajador } });
    return u.id;
  }

  /** Curso propio con banco de 10 preguntas y evaluación de 10 (nota mínima 14). */
  async function cursoConEvaluacion(
    empresa: string,
    o: { obligatorio?: boolean; lecciones?: number } = {},
  ): Promise<CursoCreado> {
    const c = await crearCurso(bd, {
      categoria,
      empresa,
      titulo: `Uso correcto de EPP ${String(randomInt(100_000, 999_999))}`,
      obligatorio: o.obligatorio ?? true,
      modulos: [o.lecciones ?? 1],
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

  /** Rinde con `correctas` de 10 (nota = correctas × 2). */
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
    const envio = await como(usuario).post(`/intentos/${intento}/enviar`);
    expect(envio.status).toBe(200);
    await colas.esperarVacia();
    return envio;
  }

  /** Matrícula completada lista para rendir. */
  const completada = (empresa: string, usuario: string, curso: string) =>
    crearMatricula(bd, { empresa, usuario, curso, estado: 'completado', avance: 100 });

  async function certificar(matricula: string, estado: 'vigente' | 'por_vencer' | 'vencido') {
    const m = await bd.matricula.findUniqueOrThrow({
      where: { id: matricula },
      include: { curso: { select: { codigo: true } } },
    });
    const codigo = `FS-${m.curso.codigo}-2026-${randomUUID()
      .replaceAll('-', '')
      .slice(0, 8)
      .toUpperCase()
      .replace(/[ILOU]/g, 'A')}`;
    const emitido = dia('2026-06-10');
    await bd.certificado.create({
      data: {
        empresa_id: m.empresa_id,
        matricula_id: m.id,
        usuario_id: m.usuario_id,
        curso_id: m.curso_id,
        codigo,
        nota: 16,
        emitido_en: emitido,
        vence_en: calcularVenceEn(emitido, 12),
        estado,
        pdf_key: `certificados/prueba/${codigo}.pdf`,
        hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
      },
    });
  }

  const misLogros = async (usuario: string) => {
    const r = await como(usuario).get('/me/logros');
    expect(r.status).toBe(200);
    return r.body as Logros;
  };
  const avisos = (usuario: string, tipo?: string) =>
    bd.notificacion.findMany({
      where: { usuario_id: usuario, ...(tipo === undefined ? {} : { tipo }) },
      orderBy: { creado_en: 'asc' },
    });
  const puntosDe = async (usuario: string) =>
    (await bd.registroPuntos.aggregate({ where: { usuario_id: usuario }, _sum: { puntos: true } }))
      ._sum.puntos ?? 0;

  // ── RN-LOG-01 · CP-LOG-01 ───────────────────────────────────────────────────

  it('CP-LOG-01 · RN-LOG-01: +50 por lección una sola vez; el admin no suma por mirar', async () => {
    const empresa = await empresaDePrueba();
    const norma = await trabajador(empresa);
    const c = await cursoConEvaluacion(empresa, { lecciones: 2 });
    const matricula = await crearMatricula(bd, {
      empresa,
      usuario: norma,
      curso: c.id,
      estado: 'en_curso',
    });
    const leccion = c.lecciones[0] ?? '';
    const ruta = `/matriculas/${matricula}/lecciones/${leccion}/progreso`;
    expect((await como(norma).put(ruta, { al_final: true })).status).toBe(200);
    // El reproductor la vuelve a marcar completada: no suma otra vez.
    expect((await como(norma).put(ruta, { al_final: true })).status).toBe(200);
    // Un admin no guarda progreso de una matrícula ajena (la vista previa no guarda nada).
    const admin = await trabajador(empresa, 'María');
    expect((await como(admin).put(ruta, { al_final: true })).status).toBe(404);

    const l = await misLogros(norma);
    expect(l.puntos).toBe(50);
    expect(l.movimientos).toEqual([
      expect.objectContaining({
        motivo: 'leccion',
        puntos: 50,
        descripcion: 'Completaste la lección «Lección 1.1»',
      }),
    ]);
    expect(await puntosDe(admin)).toBe(0);
  });

  // ── RN-LOG-02, RN-LOG-05 · CP-LOG-02 ────────────────────────────────────────

  it('CP-LOG-02 · RN-LOG-02: +200 al aprobar, aviso de nivel y revocar no descuenta', async () => {
    const empresa = await empresaDePrueba();
    const norma = await trabajador(empresa);
    // 1,150 puntos previos (N3 «Practicante»).
    await bd.registroPuntos.createMany({
      data: [
        ...Array.from({ length: 5 }, () => ({
          usuario_id: norma,
          puntos: 200,
          motivo: 'curso_aprobado' as const,
          referencia_id: randomUUID(),
        })),
        ...Array.from({ length: 3 }, () => ({
          usuario_id: norma,
          puntos: 50,
          motivo: 'leccion' as const,
          referencia_id: randomUUID(),
        })),
      ],
    });
    const antes = await misLogros(norma);
    expect(antes).toMatchObject({ puntos: 1150, nivel: { numero: 3, nombre: 'Practicante' } });

    const c = await cursoConEvaluacion(empresa);
    const matricula = await completada(empresa, norma, c.id);
    await rendir(norma, matricula, 8); // 16

    const despues = await misLogros(norma);
    expect(despues).toMatchObject({
      puntos: 1350,
      nivel: { numero: 4, nombre: 'Prevencionista' },
      siguiente_nivel: { numero: 5, nombre: 'Líder en prevención' },
      faltan: 250,
    });
    expect(despues.movimientos[0]).toMatchObject({
      motivo: 'curso_aprobado',
      puntos: 200,
      descripcion: `Aprobaste el curso «${c.titulo}»`,
    });
    expect((await avisos(norma, 'nivel')).map((a) => [a.titulo, a.enlace])).toEqual([
      ['Subiste al nivel 4 · Prevencionista.', '/logros'],
    ]);
    // Revocar el certificado no descuenta.
    const cert = await bd.certificado.findUniqueOrThrow({ where: { matricula_id: matricula } });
    const revocar = await como(e.usuarios.superadmin).post(`/certificados/${cert.id}/revocar`, {
      motivo: 'Emitido por error en la carga',
    });
    expect(revocar.status).toBe(200);
    expect((await misLogros(norma)).puntos).toBe(1350);
    // Sin correo ni WhatsApp por logros (RN-LOG-08).
    expect(await bd.envioMensaje.count({ where: { usuario_id: norma } })).toBe(0);
  });

  // ── RN-LOG-06, RN-LOG-08 · CP-LOG-05 ────────────────────────────────────────

  it('CP-LOG-05 · RN-LOG-06: tres insignias una sola vez, con su fecha y su aviso; 3 de 9', async () => {
    const empresa = await empresaDePrueba();
    const norma = await trabajador(empresa);
    // Un curso obligatorio pendiente: no está «Al día».
    const pendiente = await cursoConEvaluacion(empresa);
    await crearMatricula(bd, { empresa, usuario: norma, curso: pendiente.id, estado: 'en_curso' });

    const primero = await cursoConEvaluacion(empresa);
    await rendir(norma, await completada(empresa, norma, primero.id), 10); // 20 a la primera
    const segundo = await cursoConEvaluacion(empresa, { obligatorio: false });
    await rendir(norma, await completada(empresa, norma, segundo.id), 10);

    const l = await misLogros(norma);
    expect(l.insignias_obtenidas).toBe(3);
    expect(l.insignias_total).toBe(9);
    expect(l.insignias.filter((i) => i.obtenida).map((i) => i.clave)).toEqual([
      'primer_certificado',
      'a_la_primera',
      'puntaje_perfecto',
    ]);
    for (const i of l.insignias) expect(i.obtenida_en === null).toBe(!i.obtenida);
    expect(await bd.insigniaUsuario.count({ where: { usuario_id: norma } })).toBe(3);
    expect((await avisos(norma, 'insignia')).map((a) => a.titulo)).toEqual([
      'Obtuviste la insignia «Primer certificado».',
      'Obtuviste la insignia «A la primera».',
      'Obtuviste la insignia «Puntaje perfecto».',
    ]);
    expect(await bd.envioMensaje.count({ where: { usuario_id: norma } })).toBe(0);
  });

  it('RN-LOG-06: «Ruta completa» al aprobar todos los cursos de una ruta asignada', async () => {
    const empresa = await empresaDePrueba();
    const norma = await trabajador(empresa);
    const a = await cursoConEvaluacion(empresa);
    const b = await cursoConEvaluacion(empresa);
    const ruta = await bd.ruta.create({
      data: { empresa_id: empresa, nombre: 'Ruta de altura', estado: 'activa' },
    });
    await bd.rutaCurso.createMany({
      data: [
        { ruta_id: ruta.id, curso_id: a.id, orden: 1 },
        { ruta_id: ruta.id, curso_id: b.id, orden: 2 },
      ],
    });
    await bd.rutaAsignacion.create({
      data: { ruta_id: ruta.id, tipo: 'usuario', objetivo_id: norma },
    });
    await rendir(norma, await completada(empresa, norma, a.id), 7);
    expect(
      (await misLogros(norma)).insignias.find((i) => i.clave === 'ruta_completa')?.obtenida,
    ).toBe(false);
    await rendir(norma, await completada(empresa, norma, b.id), 7);
    expect(
      (await misLogros(norma)).insignias.find((i) => i.clave === 'ruta_completa')?.obtenida,
    ).toBe(true);
  });

  // ── RN-LOG-04 · CP-LOG-04 ───────────────────────────────────────────────────

  it('CP-LOG-04 · RN-LOG-04: la primera semana no paga, las siguientes +100 y la racha se corta', async () => {
    const empresa = await empresaDePrueba();
    const juan = await trabajador(empresa, 'Juan');
    const c = await crearCurso(bd, { categoria, empresa, titulo: 'Racha', modulos: [3] });
    const matricula = await crearMatricula(bd, {
      empresa,
      usuario: juan,
      curso: c.id,
      estado: 'en_curso',
    });
    // Miércoles 10:00 de Lima de tres semanas seguidas (30/11, 07/12 y 14/12/2026).
    for (const [i, f] of [
      '2026-12-02T15:00:00Z',
      '2026-12-09T15:00:00Z',
      '2026-12-16T15:00:00Z',
    ].entries()) {
      await bd.progresoLeccion.create({
        data: {
          matricula_id: matricula,
          leccion_id: c.lecciones[i] ?? '',
          estado: 'completada',
          pct_visto: 100,
          completada_en: new Date(f),
        },
      });
    }
    // Lunes a las 00:15 de Lima (05:15 UTC) al cerrar cada semana.
    for (const lunes of ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-21', '2026-12-28']) {
      await tareas.racha(new Date(`${lunes}T05:15:00Z`), [empresa]);
    }
    const rachas = await bd.registroPuntos.findMany({
      where: { usuario_id: juan, motivo: 'racha' },
      orderBy: { semana: 'asc' },
      select: { puntos: true, semana: true },
    });
    expect(rachas).toEqual([
      { puntos: 100, semana: dia('2026-12-07') },
      { puntos: 100, semana: dia('2026-12-14') },
    ]);
    const alcance = alcanceDe(juan, empresa);
    // Domingo 20/12 a las 23:59 de Lima: 3 semanas; al cerrar la cuarta sin lecciones, 0.
    expect((await logros.misLogros(alcance, new Date('2026-12-21T04:59:00Z'))).racha_semanas).toBe(
      3,
    );
    expect((await logros.misLogros(alcance, new Date('2026-12-28T05:15:00Z'))).racha_semanas).toBe(
      0,
    );
  });

  // ── RN-LOG-07 · CP-LOG-06 ───────────────────────────────────────────────────

  it('CP-LOG-06 · RN-LOG-07: el retroactivo da 1,000 puntos e insignias sin avisos; repetirlo no cambia nada', async () => {
    const empresa = await empresaDePrueba();
    const juan = await trabajador(empresa, 'Juan');
    const cursos = [
      await crearCurso(bd, { categoria, empresa, titulo: 'SST', modulos: [6], obligatorio: true }),
      await crearCurso(bd, {
        categoria,
        empresa,
        titulo: 'Altura',
        modulos: [6],
        obligatorio: true,
      }),
    ];
    for (const c of cursos) {
      const m = await crearMatricula(bd, {
        empresa,
        usuario: juan,
        curso: c.id,
        estado: 'aprobado',
        avance: 100,
        nota_final: 16,
      });
      await certificar(m, 'vigente');
      for (const leccion of c.lecciones) {
        await bd.progresoLeccion.create({
          data: {
            matricula_id: m,
            leccion_id: leccion,
            estado: 'completada',
            pct_visto: 100,
            completada_en: new Date('2026-06-01T15:00:00Z'),
          },
        });
      }
    }
    const ahora = new Date('2026-12-16T05:30:00Z');
    const primera = await logros.retroactivo(ahora, [empresa]);
    expect(primera).toMatchObject({ usuarios: 1, puntos: 14 });
    expect(await puntosDe(juan)).toBe(1000);
    const claves = (
      await bd.insigniaUsuario.findMany({
        where: { usuario_id: juan },
        select: { insignia: { select: { clave: true } } },
      })
    ).map((i) => i.insignia.clave);
    expect(claves.sort()).toEqual(['al_dia', 'primer_certificado']);
    expect(await avisos(juan)).toEqual([]);

    const segunda = await logros.retroactivo(ahora, [empresa]);
    expect(segunda).toEqual({ usuarios: 1, puntos: 0, insignias: 0 });
    expect(await puntosDe(juan)).toBe(1000);
  });

  // ── P-159 · CP-LOG-08 ───────────────────────────────────────────────────────

  it('CP-LOG-08 · P-159: «Al día» y «Colaborador destacado» en el job de las 00:30', async () => {
    const empresa = await empresaDePrueba();
    const cumple = await trabajador(empresa, 'Norma');
    const nuevo = await trabajador(empresa, 'Elsa');
    const destacado = await trabajador(empresa, 'Juan');
    const sinPuntos = await trabajador(empresa, 'Pedro');
    const obligatorio = await cursoConEvaluacion(empresa);
    const m = await crearMatricula(bd, {
      empresa,
      usuario: cumple,
      curso: obligatorio.id,
      estado: 'aprobado',
      nota_final: 16,
    });
    await certificar(m, 'por_vencer');
    // 00:30 de Lima del 16/12/2026 (05:30 UTC); puntos de comunidad dentro de los 30 días.
    const job = new Date('2026-12-16T05:30:00Z');
    await bd.registroPuntos.create({
      data: {
        usuario_id: destacado,
        puntos: 15,
        motivo: 'comunidad',
        referencia_id: randomUUID(),
        creado_en: new Date('2026-12-10T15:00:00Z'),
      },
    });

    const r = await tareas.diaria(job, [empresa]);
    expect(r.insignias).toMatchObject({ empresas: 1, al_dia: 1, colaborador_destacado: 1 });
    const claves = async (u: string) =>
      (
        await bd.insigniaUsuario.findMany({
          where: { usuario_id: u },
          select: { insignia: { select: { clave: true } } },
        })
      ).map((i) => i.insignia.clave);
    expect(await claves(cumple)).toEqual(['al_dia']);
    expect(await claves(destacado)).toEqual(['colaborador_destacado']);
    expect(await claves(nuevo)).toEqual([]);
    expect(await claves(sinPuntos)).toEqual([]);
    expect((await avisos(cumple, 'insignia')).map((a) => a.titulo)).toEqual([
      'Obtuviste la insignia «Al día».',
    ]);
    expect((await avisos(destacado, 'insignia')).map((a) => a.titulo)).toEqual([
      'Obtuviste la insignia «Colaborador destacado».',
    ]);

    // El recién activado recibe un obligatorio y lo aprueba: «Al día» al emitirse su certificado.
    await rendir(nuevo, await completada(empresa, nuevo, obligatorio.id), 7);
    expect(await claves(nuevo)).toContain('al_dia');

    // Otra corrida no duplica insignias ni avisos.
    await tareas.diaria(job, [empresa]);
    expect(await bd.insigniaUsuario.count({ where: { usuario: { empresa_id: empresa } } })).toBe(
      (await claves(cumple)).length +
        (await claves(destacado)).length +
        (await claves(nuevo)).length,
    );
    expect(await avisos(cumple, 'insignia')).toHaveLength(1);
    expect(await avisos(destacado, 'insignia')).toHaveLength(1);

    // El retroactivo, con otra persona que cumple, da «Al día» sin aviso y nunca «Colaborador destacado».
    const otra = await trabajador(empresa, 'Rosa');
    const mo = await crearMatricula(bd, {
      empresa,
      usuario: otra,
      curso: obligatorio.id,
      estado: 'aprobado',
      nota_final: 18,
    });
    await certificar(mo, 'vigente');
    await bd.registroPuntos.create({
      data: {
        usuario_id: otra,
        puntos: 15,
        motivo: 'comunidad',
        referencia_id: randomUUID(),
        creado_en: new Date('2026-12-12T15:00:00Z'),
      },
    });
    await logros.retroactivo(job, [empresa]);
    expect((await claves(otra)).sort()).toEqual(['al_dia', 'primer_certificado']);
    expect(await avisos(otra)).toEqual([]);
  });

  // ── RN-LOG-08, RN-SEG-08 · CP-LOG-07 ────────────────────────────────────────

  it('CP-LOG-07 · RN-LOG-08: solo lo propio; usuario_id se ignora y sin rol trabajador 403', async () => {
    const empresa = await empresaDePrueba();
    const norma = await trabajador(empresa, 'Norma');
    const juan = await trabajador(empresa, 'Juan');
    await bd.registroPuntos.create({
      data: {
        usuario_id: juan,
        puntos: 200,
        motivo: 'curso_aprobado',
        referencia_id: randomUUID(),
      },
    });
    const insignia = await bd.insignia.findUniqueOrThrow({ where: { clave: 'maratonista' } });
    await bd.insigniaUsuario.create({
      data: { usuario_id: juan, insignia_id: insignia.id, obtenida_en: new Date() },
    });

    const r = await como(norma).get(`/me/logros?usuario_id=${juan}`);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ puntos: 0, insignias_obtenidas: 0, movimientos: [] });
    const rend = await como(norma).get(`/me/rendimiento?usuario_id=${juan}`);
    expect(rend.status).toBe(200);
    expect(rend.body).toMatchObject({ notas_por_curso: [], certificados: { vigentes: 0 } });

    // Admin de empresa sin el rol trabajador.
    for (const ruta of ['/me/logros', '/me/rendimiento']) {
      const sinRol = await como(e.usuarios.adminArequipa).get(ruta);
      expect(sinRol.status).toBe(403);
      expect((sinRol.body as { error: { codigo: string } }).error.codigo).toBe('SIN_PERMISO');
    }
    // Un admin que también es trabajador ve solo lo suyo.
    expect((await misLogros(e.usuarios.adminAndina)).puntos).toBe(0);
  });

  // ── P-134 · Mi rendimiento ──────────────────────────────────────────────────

  it('P-134: Mi rendimiento con avance, promedio y horas del año de Lima', async () => {
    const empresa = await empresaDePrueba();
    const norma = await trabajador(empresa);
    const a = await cursoConEvaluacion(empresa, { lecciones: 4 });
    const b = await cursoConEvaluacion(empresa, { lecciones: 4 });
    const ma = await crearMatricula(bd, {
      empresa,
      usuario: norma,
      curso: a.id,
      estado: 'en_curso',
    });
    const mb = await crearMatricula(bd, {
      empresa,
      usuario: norma,
      curso: b.id,
      estado: 'aprobado',
      nota_final: 16,
    });
    await certificar(mb, 'vigente');
    // Nota de B el 31/12/2025 a las 23:00 de Lima (año anterior) y otra en 2026.
    await bd.intento.create({
      data: {
        evaluacion_id: b.evaluacion ?? '',
        matricula_id: mb,
        nro: 1,
        preguntas_sorteadas: [],
        estado: 'enviado',
        iniciado_en: new Date('2026-01-01T03:40:00Z'),
        enviado_en: new Date('2026-01-01T04:00:00Z'),
        nota: 16,
        aprobado: true,
      },
    });
    const completar = async (m: string, leccion: string, cuando: string) =>
      bd.progresoLeccion.create({
        data: {
          matricula_id: m,
          leccion_id: leccion,
          estado: 'completada',
          pct_visto: 100,
          completada_en: new Date(cuando),
        },
      });
    for (const l of b.lecciones) await completar(mb, l, '2026-11-20T15:00:00Z');
    await completar(ma, a.lecciones[0] ?? '', '2026-12-14T15:00:00Z');
    await completar(ma, a.lecciones[1] ?? '', '2026-12-15T15:00:00Z');

    const r = await rendimiento.miRendimiento(
      alcanceDe(norma, empresa),
      new Date('2026-12-16T15:00:00Z'),
    );
    expect(r).toMatchObject({
      anio: 2026,
      avance_general: 75, // 6 de 8
      promedio_notas: null, // su única nota es de 2025 en Lima
      evaluaciones_del_anio: 0,
      horas_anio: 0.5, // 6 lecciones × 5 min
      certificados: { vigentes: 1, por_vencer: 0 },
      nota_minima: 14,
    });
    expect(r.evolucion).toEqual([
      { curso: b.titulo, nota: 16, nota_minima: 14, fecha: '2026-01-01T04:00:00.000Z' },
    ]);
    expect(r.horas_por_mes.map((h) => [h.mes, h.horas])).toEqual([
      ['2026-07', 0],
      ['2026-08', 0],
      ['2026-09', 0],
      ['2026-10', 0],
      ['2026-11', 0.3],
      ['2026-12', 0.2],
    ]);
    expect(r.notas_por_curso).toHaveLength(2);
    expect(r.notas_por_curso.find((n) => n.curso.id === b.id)).toMatchObject({
      estado: { codigo: 'aprobado' },
      nota_final: 16,
      intentos_usados: 0,
      fecha: '2026-01-01T04:00:00.000Z',
    });
    // El sustento suma lo mismo que cada indicador, con sus mismos filtros.
    const porCurso = (x: { curso: string }, y: { curso: string }) =>
      x.curso.localeCompare(y.curso, 'es');
    expect(r.sustento.avance).toEqual(
      [
        { curso: a.titulo, completadas: 2, lecciones: 4 },
        { curso: b.titulo, completadas: 4, lecciones: 4 },
      ].sort(porCurso),
    );
    expect(r.sustento.notas).toEqual([]); // la de 2025 no entra en el promedio de 2026
    expect(r.sustento.horas).toEqual([
      { curso: b.titulo, lecciones: 4, minutos: 20 },
      { curso: a.titulo, lecciones: 2, minutos: 10 },
    ]);
    expect(r.sustento.certificados).toEqual([
      expect.objectContaining({ curso: b.titulo, estado: 'vigente' }),
    ]);
  });

  it('OpenAPI: GET /me/logros y /me/rendimiento con sus respuestas y su seguridad', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    type Ruta = { get?: { security?: unknown[]; responses: Record<string, unknown> } };
    const rutas = (r.body as { paths: Record<string, Ruta> }).paths;
    for (const ruta of ['/v1/me/logros', '/v1/me/rendimiento']) {
      const get = rutas[ruta]?.get;
      expect(get?.security).toEqual([{ bearer: [] }]);
      expect(Object.keys(get?.responses ?? {})).toEqual(
        expect.arrayContaining(['200', '401', '403']),
      );
    }
  });
});
