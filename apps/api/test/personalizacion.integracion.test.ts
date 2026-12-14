import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { MENSAJES_EMPRESA, MENSAJES_LOGO } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import { CABECERA_USUARIO_PRUEBA, configuracionDePrueba, tokenDesdeBase } from './utilidades.js';

// HU-A13 · Personalización (#83) contra PostgreSQL real, con la RLS y la API como novit_api:
// GET y PATCH /empresas/{id} (RN-ORG-06, RN-ORG-07), el logo con POST /recursos/subidas (P-117 #216)
// y su URL firmada en GET /me. Casos CP-ORG-07, CP-ORG-08, CP-ORG-09, CP-ORG-13 (salvo la activación
// por DNI, que llega con HU-T14 #77; P-141 #269) y CP-ORG-14.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const MB = 1024 * 1024;

/** PNG con las dimensiones pedidas (la validación lee la cabecera); `relleno` sube el peso. */
function png(ancho: number, alto: number, relleno = 0): Buffer {
  const b = Buffer.alloc(33 + relleno);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(ancho, 16);
  b.writeUInt32BE(alto, 20);
  return b;
}

describe('HU-A13 · Personalización (#83)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    const config = configuracionDePrueba({ DATABASE_URL: url });
    const modulo = await Test.createTestingModule({
      imports: [AppModule.registrar(config)],
    }).compile();
    app = modulo.createNestApplication<NestExpressApplication>();
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => {
    const conSesion = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => conSesion(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) =>
        conSesion(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
      patch: (ruta: string, cuerpo: object) =>
        conSesion(request(servidor).patch(`/v1${ruta}`)).send(cuerpo),
    };
  };

  const empresaEnBd = (id: string) =>
    bd.empresa.findUniqueOrThrow({
      where: { id },
      select: {
        nota_minima: true,
        vigencia_certificado_meses: true,
        alerta_vencimiento_dias: true,
        nombre_portal: true,
        logo_url: true,
      },
    });

  /** Sube un logo con la subida firmada y lo confirma; devuelve el pedido y la confirmación. */
  const subirLogo = async (
    usuarioId: string,
    contenido: Buffer,
    mime = 'image/png',
    extra: Record<string, unknown> = {},
  ) => {
    const pedido = await como(usuarioId).post('/recursos/subidas', {
      tipo: 'logo',
      nombre: 'logo-andina.png',
      mime,
      bytes: contenido.length,
      ...extra,
    });
    if (pedido.status !== 201) return { pedido, confirmado: null };
    const subida = pedido.body.subida as { url: string; encabezados: Record<string, string> };
    const put = await request(servidor).put(subida.url).set(subida.encabezados).send(contenido);
    expect(put.status).toBe(204);
    const confirmado = await como(usuarioId).post(`/recursos/${pedido.body.recurso.id}/confirmar`);
    return { pedido, confirmado };
  };

  it('CP-ORG-07: fuera de rango responde 422 y no cambia nada; los límites se guardan', async () => {
    const admin = como(e.usuarios.adminAndina);
    const antes = await empresaEnBd(e.andina);
    const fuera: [string, unknown, string][] = [
      ['nota_minima', 10.9, MENSAJES_EMPRESA.notaMinima],
      ['nota_minima', 20.1, MENSAJES_EMPRESA.notaMinima],
      ['vigencia_certificado_meses', 5, MENSAJES_EMPRESA.vigencia],
      ['vigencia_certificado_meses', 37, MENSAJES_EMPRESA.vigencia],
      ['alerta_vencimiento_dias', 6, MENSAJES_EMPRESA.alerta],
      ['alerta_vencimiento_dias', 91, MENSAJES_EMPRESA.alerta],
    ];
    for (const [campo, valor, mensaje] of fuera) {
      // Con un campo válido al lado: tampoco se guarda (no cambia nada).
      const r = await admin.patch(`/empresas/${e.andina}`, { [campo]: valor, nombre_portal: 'X' });
      expect(r.status, `${campo}=${String(valor)}`).toBe(422);
      expect(r.body.error).toMatchObject({
        codigo: 'VALIDACION',
        fields: [{ campo, codigo: 'RN-ORG-06', mensaje }],
      });
    }
    expect(await empresaEnBd(e.andina)).toEqual(antes);

    for (const [nota, vigencia, alerta] of [
      [11.0, 6, 7],
      [20.0, 36, 90],
    ] as const) {
      const r = await admin.patch(`/empresas/${e.andina}`, {
        nota_minima: nota,
        vigencia_certificado_meses: vigencia,
        alerta_vencimiento_dias: alerta,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toMatchObject({
        nota_minima: nota,
        vigencia_certificado_meses: vigencia,
        alerta_vencimiento_dias: alerta,
      });
      const fila = await empresaEnBd(e.andina);
      expect(Number(fila.nota_minima)).toBe(nota);
      expect(fila.vigencia_certificado_meses).toBe(vigencia);
      expect(fila.alerta_vencimiento_dias).toBe(alerta);
    }
  });

  it('CP-ORG-08: un color, el logo o el nombre de la aseguradora responden 422 y no cambian', async () => {
    const aseguradora = await bd.aseguradora.findUniqueOrThrow({ where: { id: e.feseguros } });
    const antes = await empresaEnBd(e.andina);
    for (const cuerpo of [
      { color_primario: '#FF0000' },
      { aseguradora: { logo_url: 'https://otro.pe/logo.png' } },
      { logo_url: 'https://otro.pe/logo.png' },
      { razon_social: 'Otra S.A.C.' },
    ]) {
      const r = await como(e.usuarios.adminAndina).patch(`/empresas/${e.andina}`, cuerpo);
      expect(r.status, JSON.stringify(cuerpo)).toBe(422);
      expect(r.body.error.fields[0]).toMatchObject({ mensaje: 'Este campo no está permitido.' });
    }
    expect(await bd.aseguradora.findUniqueOrThrow({ where: { id: e.feseguros } })).toEqual(
      aseguradora,
    );
    expect(await empresaEnBd(e.andina)).toEqual(antes);
  });

  it('CP-ORG-09: sin nombre se ve la razón social; 60 caracteres se guardan y 61 responden 422', async () => {
    const admin = como(e.usuarios.adminAndina);
    let r = await admin.patch(`/empresas/${e.andina}`, { nombre_portal: null });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nombre_portal: null, nombre_visible: 'Empresa Andina S.A.C.' });
    expect((await admin.get('/me')).body.empresa).toMatchObject({ nombre_portal: null });

    const sesenta = 'Escuela de Prevención de Empresa Andina · Planta Lima y Callao'.slice(0, 60);
    expect(Array.from(sesenta)).toHaveLength(60);
    r = await admin.patch(`/empresas/${e.andina}`, { nombre_portal: sesenta });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ nombre_portal: sesenta, nombre_visible: sesenta });
    expect((await admin.get('/me')).body.empresa).toMatchObject({ nombre_portal: sesenta });

    r = await admin.patch(`/empresas/${e.andina}`, { nombre_portal: `${sesenta}x` });
    expect(r.status).toBe(422);
    expect(r.body.error.fields).toEqual([
      { campo: 'nombre_portal', codigo: 'RN-ORG-07', mensaje: MENSAJES_EMPRESA.nombrePortal },
    ]);
    expect((await empresaEnBd(e.andina)).nombre_portal).toBe(sesenta);
  });

  it('CP-ORG-13: SVG, PNG de 1.2 MB, PNG de 40 × 40 y PDF con nombre .png responden 422; PNG de 300 × 120 se guarda con URL firmada de 15 minutos', async () => {
    const admin = como(e.usuarios.adminAndina);
    await admin.patch(`/empresas/${e.andina}`, { logo_recurso_id: null });

    const svg = await subirLogo(e.usuarios.adminAndina, Buffer.from('<svg/>'), 'image/svg+xml');
    expect(svg.pedido.status).toBe(422);
    expect(svg.pedido.body.error.fields[0]).toMatchObject({ mensaje: MENSAJES_LOGO.formato });

    const pesado = await admin.post('/recursos/subidas', {
      tipo: 'logo',
      nombre: 'logo.png',
      mime: 'image/png',
      bytes: Math.round(1.2 * MB),
    });
    expect(pesado.status).toBe(422);
    expect(pesado.body.error.fields[0]).toMatchObject({ mensaje: MENSAJES_LOGO.tamano });

    const chico = await subirLogo(e.usuarios.adminAndina, png(40, 40));
    expect(chico.confirmado?.status).toBe(422);
    expect(chico.confirmado?.body.error.fields[0]).toMatchObject({
      codigo: 'RN-ORG-07',
      mensaje: MENSAJES_LOGO.dimensiones,
    });

    const pdf = await subirLogo(e.usuarios.adminAndina, Buffer.from('%PDF-1.7\n1 0 obj\n'));
    expect(pdf.confirmado?.status).toBe(422);
    expect(pdf.confirmado?.body.error.fields[0]).toMatchObject({ mensaje: MENSAJES_LOGO.formato });

    // Lo rechazado se borra: no se puede guardar como logo.
    const rechazado = await admin.patch(`/empresas/${e.andina}`, {
      logo_recurso_id: chico.pedido.body.recurso.id,
    });
    expect(rechazado.status).toBe(404);
    expect((await empresaEnBd(e.andina)).logo_url).toBeNull();

    const bueno = await subirLogo(e.usuarios.adminAndina, png(300, 120, 200 * 1024));
    expect(bueno.confirmado?.status, JSON.stringify(bueno.confirmado?.body)).toBe(200);
    const guardado = await admin.patch(`/empresas/${e.andina}`, {
      logo_recurso_id: bueno.pedido.body.recurso.id,
    });
    expect(guardado.status).toBe(200);
    const clave = (await empresaEnBd(e.andina)).logo_url;
    // Se guarda la clave del archivo, no una URL.
    expect(clave).toMatch(new RegExp(`^empresas/${e.andina}/logo/[0-9a-f-]+\\.png$`));

    for (const enlace of [guardado.body.logo_url, (await admin.get('/me')).body.empresa.logo_url]) {
      const firmada = new URL(enlace as string);
      expect(firmada.searchParams.get('clave')).toBe(clave);
      const vence = Number(firmada.searchParams.get('expira')) - Date.now() / 1000;
      expect(vence).toBeGreaterThan(14 * 60);
      expect(vence).toBeLessThanOrEqual(15 * 60);
      const archivo = await request(servidor).get(`${firmada.pathname}${firmada.search}`);
      expect(archivo.status).toBe(200);
    }
    // La URL sin firma no sirve el archivo.
    const sinFirma = await request(servidor).get(
      `/v1/archivos-locales?clave=${encodeURIComponent(clave ?? '')}`,
    );
    expect(sinFirma.status).not.toBe(200);

    // «Quitar logo» lo deja vacío.
    const quitado = await admin.patch(`/empresas/${e.andina}`, { logo_recurso_id: null });
    expect(quitado.body.logo_url).toBeNull();
    expect((await empresaEnBd(e.andina)).logo_url).toBeNull();
  });

  it('CP-ORG-14: supervisor y trabajador 403; María en otra empresa 404; el admin de FeSeguros cambia la nota y queda en la auditoría', async () => {
    for (const usuario of [e.usuarios.supervisorLima, e.usuarios.rosaLima]) {
      const r = await como(usuario).patch(`/empresas/${e.andina}`, { nota_minima: 15 });
      expect(r.status).toBe(403);
      expect(r.body.error.codigo).toBe('SIN_PERMISO');
      expect((await como(usuario).get(`/empresas/${e.andina}`)).status).toBe(403);
    }
    const ajena = await como(e.usuarios.adminAndina).patch(`/empresas/${e.arequipa}`, {
      nota_minima: 15,
    });
    expect(ajena.status).toBe(404);
    expect(ajena.body.error.codigo).toBe('NO_ENCONTRADO');
    expect((await como(e.usuarios.adminAndina).get(`/empresas/${e.arequipa}`)).status).toBe(404);

    await como(e.usuarios.adminAndina).patch(`/empresas/${e.andina}`, { nota_minima: 14 });
    const r = await como(e.usuarios.adminFeSeguros).patch(`/empresas/${e.andina}`, {
      nota_minima: 15.0,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.nota_minima).toBe(15);
    const auditoria = await bd.registroAuditoria.findFirst({
      where: {
        accion: 'empresa.configurar',
        entidad_id: e.andina,
        usuario_id: e.usuarios.adminFeSeguros,
      },
      orderBy: { creado_en: 'desc' },
    });
    expect(auditoria).toMatchObject({
      empresa_id: e.andina,
      entidad: 'empresa',
      antes: { nota_minima: 14 },
      despues: { nota_minima: 15 },
    });
  });

  it('RN-SEG-08: el admin de otra aseguradora no ve ni cambia Andina; el superadmin sí; el AA no sube logos', async () => {
    expect((await como(e.usuarios.adminSur).get(`/empresas/${e.andina}`)).status).toBe(404);
    expect(
      (await como(e.usuarios.adminSur).patch(`/empresas/${e.andina}`, { nota_minima: 16 })).status,
    ).toBe(404);
    const fe = await como(e.usuarios.adminFeSeguros).get(`/empresas/${e.arequipa}`);
    expect(fe.status).toBe(200);
    expect(fe.body).toMatchObject({ id: e.arequipa, razon_social: 'Constructora Arequipa S.A.' });

    const sa = await como(e.usuarios.superadmin).patch(`/empresas/${e.mineraSur}`, {
      alerta_vencimiento_dias: 45,
    });
    expect(sa.status).toBe(200);
    expect(sa.body.alerta_vencimiento_dias).toBe(45);

    // POST /recursos/subidas es AE SA (P-141): el admin de aseguradora no sube el logo.
    const aa = await como(e.usuarios.adminFeSeguros).post('/recursos/subidas', {
      tipo: 'logo',
      nombre: 'logo.png',
      mime: 'image/png',
      bytes: 100,
      empresa_id: e.andina,
    });
    expect(aa.status).toBe(403);
    // El admin de empresa no sube logos a otra empresa; el superadmin indica la empresa.
    const otra = await como(e.usuarios.adminAndina).post('/recursos/subidas', {
      tipo: 'logo',
      nombre: 'logo.png',
      mime: 'image/png',
      bytes: 100,
      empresa_id: e.arequipa,
    });
    expect(otra.status).toBe(404);
    const delSa = await subirLogo(e.usuarios.superadmin, png(200, 200), 'image/png', {
      empresa_id: e.arequipa,
    });
    expect(delSa.confirmado?.status).toBe(200);
    // Un logo de Arequipa no se puede usar en Andina.
    const cruzado = await como(e.usuarios.superadmin).patch(`/empresas/${e.andina}`, {
      logo_recurso_id: delSa.pedido.body.recurso.id,
    });
    expect(cruzado.status).toBe(404);
  });

  it('decisión #21: la nota mínima nueva vale para las matrículas nuevas; la de quien ya cursa no cambia', async () => {
    const categoria = await crearCategoria(bd, 'Personalización');
    const curso = await crearCurso(bd, { categoria, titulo: `SST general ${e.sufijo}` });
    await como(e.usuarios.adminAndina).patch(`/empresas/${e.andina}`, { nota_minima: 14 });
    const cursando = await crearMatricula(bd, {
      empresa: e.andina,
      usuario: e.usuarios.rosaLima,
      curso: curso.id,
      estado: 'en_curso',
    });
    const r = await como(e.usuarios.adminAndina).patch(`/empresas/${e.andina}`, {
      nota_minima: 17.5,
    });
    expect(r.status).toBe(200);
    const nueva = await como(e.usuarios.adminAndina).post('/matriculas', {
      curso_id: curso.id,
      usuario_ids: [e.usuarios.elenaCallao],
    });
    expect(nueva.status, JSON.stringify(nueva.body)).toBe(201);
    const nota = async (id: string) =>
      Number((await bd.matricula.findUniqueOrThrow({ where: { id } })).nota_minima);
    expect(await nota(cursando)).toBe(14);
    expect(await nota(nueva.body.matriculas[0].id as string)).toBe(17.5);
  });
});
