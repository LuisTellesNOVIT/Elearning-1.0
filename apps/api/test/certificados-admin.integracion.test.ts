import 'reflect-metadata';
import { createHash, randomInt, randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { fechaDeLima } from '@novit/reglas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configurarAplicacion } from '../src/aplicacion.js';
import { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import { RELOJ_NOTIFICACIONES } from '../src/notificaciones/notificaciones.service.js';
import { crearCategoria, crearCurso, crearMatricula } from './cursos-apoyo.js';
import { crearEscenario, type Escenario } from './escenario.js';
import {
  candadoIntegraciones,
  CABECERA_USUARIO_PRUEBA,
  configuracionDePrueba,
  directorioTemporal,
  tokenDesdeBase,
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

// HU-A09 · Certificados (admin) (#73) contra PostgreSQL real, con la RLS de #52 y la API como
// novit_api. GET /certificados, POST /certificados/{id}/reenviar y POST /certificados/{id}/revocar,
// con las respuestas de P-97 (#195) y P-98 (#196). RN-CER-01, RN-CER-06, RN-SEG-08 y RN-SEG-12.
// Casos CP-CER-06, CP-CER-15, CP-CER-16 y CP-CER-17.

type Servidor = Parameters<typeof request>[0];
const url = process.env.DATABASE_URL_PRUEBAS ?? '';
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DIA = 86_400_000;
const isoDia = (d: Date) => d.toISOString().slice(0, 10);
const hoy = () => fechaDeLima(new Date());
const enDias = (n: number) => new Date(hoy().getTime() + n * DIA);

interface FilaAdmin {
  id: string;
  codigo: string;
  estado: { codigo: string; etiqueta: string };
  trabajador: { id: string; nombre: string; nro_documento: string };
  sede: { id: string; nombre: string } | null;
  empresa: { id: string; nombre: string };
  curso: { id: string; titulo: string };
  vence_en: string;
  descargable: boolean;
}

interface ListaAdmin {
  datos: FilaAdmin[];
  total: number;
  page: number;
  por_pagina: number;
  estados: { estado: string; cantidad: number }[];
}

describe('HU-A09 · Certificados (admin) (#73)', () => {
  let app: NestExpressApplication;
  let servidor: Servidor;
  let bd: PrismaClient;
  let e: Escenario;
  let categoria: string;
  let correo: CorreoLocal;

  beforeAll(async () => {
    if (url === '') throw new Error('Falta DATABASE_URL_PRUEBAS con un PostgreSQL de prueba.');
    bd = crearClientePrisma(url);
    e = await crearEscenario(bd);
    categoria = await crearCategoria(bd, 'Certificados del admin');
    const config = configuracionDePrueba({
      DATABASE_URL: url,
      WEB_ORIGEN: 'https://escuela.fesegurosperu.com',
    });
    correo = new CorreoLocal(directorioTemporal('correos-hu-a09'));
    const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
      .overrideProvider(SERVICIO_CORREO)
      .useValue(correo)
      // De día en Lima: el reenvío es un aviso (RN-NOT-02) y sale enseguida.
      .overrideProvider(RELOJ_NOTIFICACIONES)
      .useValue({ ahora: () => new Date('2026-12-14T15:00:00Z') })
      .compile();
    app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
    tokenDesdeBase(app, bd);
    configurarAplicacion(app, config);
    await app.init();
    servidor = app.getHttpServer();
  }, 120_000);

  afterAll(async () => {
    await app.close();
    await bd.$disconnect();
  });

  const como = (usuarioId: string) => {
    const s = (r: request.Test) => r.set(CABECERA_USUARIO_PRUEBA, usuarioId);
    return {
      get: (ruta: string) => s(request(servidor).get(`/v1${ruta}`)),
      post: (ruta: string, cuerpo?: object) => s(request(servidor).post(`/v1${ruta}`)).send(cuerpo),
    };
  };

  async function trabajador(
    empresa: string,
    nombres: string,
    paterno: string,
    o: { email?: string | null; sede?: string | null; celular?: string; whatsapp?: boolean } = {},
  ): Promise<string> {
    const rol = await bd.rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    const u = await bd.usuario.create({
      data: {
        empresa_id: empresa,
        sede_id: o.sede ?? null,
        tipo_documento: 'dni',
        nro_documento: String(randomInt(10_000_000, 99_999_999)),
        nombres,
        apellido_paterno: paterno,
        apellido_materno: 'Huamán',
        email: o.email ?? null,
        correo_verificado_en: o.email ? new Date() : null,
        celular: o.celular ?? null,
        acepta_whatsapp: o.whatsapp ?? false,
        estado: 'activo',
        origen: 'manual',
        debe_cambiar_password: false,
      },
    });
    await bd.usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    return u.id;
  }

  /** Curso, matrícula y certificado creados como dueño (sin RLS), como la semilla. */
  async function certificado(
    empresa: string,
    usuario: string,
    o: {
      codigoCurso: string;
      titulo?: string;
      estado: 'vigente' | 'por_vencer' | 'vencido' | 'revocado';
      vence: Date;
      cursoId?: string;
    },
  ): Promise<{ id: string; codigo: string; matricula: string; curso: string }> {
    const cursoId =
      o.cursoId ??
      (
        await crearCurso(bd, {
          categoria,
          empresa,
          // Título único: B2 crea 55 cursos en una empresa y randomInt chocaba con
          // curso_empresa_id_titulo_key (T-42 #297).
          titulo: `${o.titulo ?? 'Curso'} ${randomUUID()}`,
          obligatorio: true,
        })
      ).id;
    const matricula = await crearMatricula(bd, {
      empresa,
      usuario,
      curso: cursoId,
      estado: o.estado === 'vencido' ? 'vencido' : 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    const emitido = new Date(Date.UTC(o.vence.getUTCFullYear() - 1, o.vence.getUTCMonth(), 1));
    const codigo = `FS-${o.codigoCurso}-${emitido.getUTCFullYear()}-${Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('')}`;
    const c = await bd.certificado.create({
      data: {
        empresa_id: empresa,
        matricula_id: matricula,
        usuario_id: usuario,
        curso_id: cursoId,
        codigo,
        nota: 16,
        emitido_en: emitido,
        vence_en: o.vence,
        estado: o.estado,
        pdf_key: `certificados/prueba-a09/${codigo}.pdf`,
        hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
      },
    });
    return { id: c.id, codigo, matricula, curso: cursoId };
  }

  // ── CP-CER-15 · Lista del admin (P-98, punto 1) ──────────────────────────────

  describe('CP-CER-15 / RN-SEG-08: lista de certificados del admin', () => {
    let norma: string;
    let dniNorma: string;
    let rcp: { id: string; codigo: string };
    let deArequipa: { id: string; codigo: string };

    beforeAll(async () => {
      norma = await trabajador(e.andina, 'Norma', 'Quispe', { sede: e.sedes.lima });
      dniNorma = (await bd.usuario.findUniqueOrThrow({ where: { id: norma } })).nro_documento;
      const elena = await trabajador(e.andina, 'Elena', 'Ccori', { sede: e.sedes.callao });
      // 3 por vencer, en orden inverso de vencimiento, más uno vigente, uno vencido y uno revocado.
      for (const [i, dias] of [20, 5, 12].entries()) {
        const c = await certificado(e.andina, i === 0 ? norma : elena, {
          codigoCurso: 'RCP',
          estado: 'por_vencer',
          vence: enDias(dias),
        });
        if (i === 0) rcp = c;
      }
      await certificado(e.andina, norma, {
        codigoCurso: 'SST',
        estado: 'vigente',
        vence: enDias(200),
      });
      await certificado(e.andina, elena, {
        codigoCurso: 'ALT',
        estado: 'vencido',
        vence: enDias(-3),
      });
      await certificado(e.andina, elena, {
        codigoCurso: 'EPP',
        estado: 'revocado',
        vence: enDias(90),
      });
      const jose = e.usuarios.joseArequipa;
      deArequipa = await certificado(e.arequipa, jose, {
        codigoCurso: 'RCP',
        estado: 'por_vencer',
        vence: enDias(1),
      });
    });

    it('CP-CER-15: «Por vencer» trae los de la empresa, ordenados por vencimiento, con sus chips', async () => {
      const r = await como(e.usuarios.adminAndina).get('/certificados?estado=por_vencer');
      expect(r.status).toBe(200);
      const lista = r.body as ListaAdmin;
      expect(lista.total).toBe(3);
      expect(lista.por_pagina).toBe(50);
      expect(lista.datos.map((f) => f.vence_en)).toEqual([
        isoDia(enDias(5)),
        isoDia(enDias(12)),
        isoDia(enDias(20)),
      ]);
      expect(lista.datos.every((f) => f.estado.codigo === 'por_vencer')).toBe(true);
      expect(lista.datos.map((f) => f.codigo)).not.toContain(deArequipa.codigo);
      expect(Object.fromEntries(lista.estados.map((c) => [c.estado, c.cantidad]))).toEqual({
        todos: 6,
        vigente: 1,
        por_vencer: 3,
        vencido: 1,
        revocado: 1,
      });
      const fila = lista.datos.find((f) => f.id === rcp.id);
      expect(fila).toMatchObject({
        codigo: rcp.codigo,
        trabajador: { nombre: 'Norma Quispe Huamán', nro_documento: dniNorma },
        sede: { id: e.sedes.lima, nombre: 'Planta Lima' },
        descargable: true,
      });
    });

    it('CP-CER-15: busca por código, documento y nombre, sin mayúsculas ni tildes', async () => {
      const admin = como(e.usuarios.adminAndina);
      const porCodigo = (await admin.get('/certificados?q=fs-rcp')).body as ListaAdmin;
      expect(porCodigo.total).toBe(3);
      expect(porCodigo.datos.every((f) => f.codigo.startsWith('FS-RCP-'))).toBe(true);
      const porDni = (await admin.get(`/certificados?q=${dniNorma}`)).body as ListaAdmin;
      expect(porDni.datos.map((f) => f.trabajador.id)).toEqual([norma, norma]);
      const porNombre = (await admin.get('/certificados?q=HUAMAN%20')).body as ListaAdmin;
      expect(porNombre.total).toBe(6);
      const sede = (await admin.get(`/certificados?sede_id=${e.sedes.callao}`)).body as ListaAdmin;
      expect(sede.total).toBe(4);
      expect(sede.datos.every((f) => f.sede?.nombre === 'Planta Callao')).toBe(true);
    });

    it('CP-CER-15 / RN-SEG-08: SU, AA y el trabajador 403; otra empresa 404; SA ve todo', async () => {
      for (const u of [e.usuarios.supervisorLima, e.usuarios.adminFeSeguros, norma]) {
        const r = await como(u).get('/certificados');
        expect(r.status).toBe(403);
        expect((r.body as { error: { codigo: string } }).error.codigo).toBe('SIN_PERMISO');
      }
      const ajeno = await como(e.usuarios.adminArequipa).get(`/certificados/${rcp.id}/pdf`);
      expect(ajeno.status).toBe(404);
      expect((ajeno.body as { error: { codigo: string } }).error.codigo).toBe('NO_ENCONTRADO');
      const reenvioAjeno = await como(e.usuarios.adminArequipa).post(
        `/certificados/${rcp.id}/reenviar`,
      );
      expect(reenvioAjeno.status).toBe(404);
      const sedeAjena = await como(e.usuarios.adminArequipa).get(
        `/certificados?sede_id=${e.sedes.lima}`,
      );
      expect(sedeAjena.status).toBe(404);
      const deAqp = (await como(e.usuarios.adminArequipa).get('/certificados')).body as ListaAdmin;
      expect(deAqp.datos.map((f) => f.id)).toEqual([deArequipa.id]);
      const sa = (
        await como(e.usuarios.superadmin)
          .get(`/certificados?q=${dniNorma}`)
          .set('X-Marca', await claveDeMarca(bd, e.feseguros))
      ).body as ListaAdmin;
      expect(sa.total).toBe(2);
    });

    it('T-71 #412 / CP-CER-15 / RN-SEG-08: SA filtra por empresa_id; AE solo la suya; otra o inexistente 404', async () => {
      const sa = como(e.usuarios.superadmin);
      const andina = await sa.get(`/certificados?empresa_id=${e.andina}`);
      expect(andina.status, JSON.stringify(andina.body)).toBe(200);
      const lista = andina.body as ListaAdmin;
      expect(lista.datos.map((f) => f.id)).toContain(rcp.id);
      expect(lista.datos.map((f) => f.id)).not.toContain(deArequipa.id);
      expect(lista.datos.every((f) => f.empresa.id === e.andina)).toBe(true);
      expect(Object.fromEntries(lista.estados.map((c) => [c.estado, c.cantidad]))).toEqual({
        todos: 6,
        vigente: 1,
        por_vencer: 3,
        vencido: 1,
        revocado: 1,
      });
      const aqp = (await sa.get(`/certificados?empresa_id=${e.arequipa}`)).body as ListaAdmin;
      expect(aqp.datos.map((f) => f.id)).toEqual([deArequipa.id]);
      const conFiltro = (await sa.get(`/certificados?empresa_id=${e.andina}&estado=revocado`))
        .body as ListaAdmin;
      expect(conFiltro.total).toBe(1);
      // Inexistente: 404; mal formado: 422.
      const inexistente = await sa.get(`/certificados?empresa_id=${randomUUID()}`);
      expect(inexistente.status).toBe(404);
      expect((inexistente.body as { error: { codigo: string } }).error.codigo).toBe(
        'NO_ENCONTRADO',
      );
      expect((await sa.get('/certificados?empresa_id=andina')).status).toBe(422);
      // El admin de empresa: la suya responde igual que sin filtro; otra empresa, 404.
      const propia = await como(e.usuarios.adminAndina).get(`/certificados?empresa_id=${e.andina}`);
      expect((propia.body as ListaAdmin).total).toBe(6);
      const ajena = await como(e.usuarios.adminAndina).get(
        `/certificados?empresa_id=${e.arequipa}`,
      );
      expect(ajena.status).toBe(404);
      // AA sigue sin acceso, aunque la empresa sea de su aseguradora.
      const aa = await como(e.usuarios.adminFeSeguros).get(`/certificados?empresa_id=${e.andina}`);
      expect(aa.status).toBe(403);
    });

    it('#95 B2: pagina en SQL, 50 por página, por vencimiento y sin repetir filas', async () => {
      const otra = await bd.empresa.create({
        data: {
          aseguradora_id: e.feseguros,
          razon_social: `Empresa de la paginación ${randomInt(1000, 9999)} S.A.C.`,
          ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
          rubro: 'mineria',
          origen: 'manual',
          estado: 'activa',
        },
      });
      const rosa = await trabajador(otra.id, 'Rosa', 'Ñahui');
      const dniRosa = (await bd.usuario.findUniqueOrThrow({ where: { id: rosa } })).nro_documento;
      // 55 certificados: 52 vigentes y 3 vencidos, con vencimientos distintos y desordenados.
      for (let i = 0; i < 55; i += 1) {
        const dias = ((i * 37) % 55) + 1;
        await certificado(otra.id, rosa, {
          codigoCurso: 'PAG',
          estado: i < 3 ? 'vencido' : 'vigente',
          vence: enDias(i < 3 ? -dias : dias + 10),
        });
      }
      const sa = como(e.usuarios.superadmin);
      const marca = await claveDeMarca(bd, e.feseguros);
      const uno = (await sa.get(`/certificados?q=${dniRosa}`).set('X-Marca', marca))
        .body as ListaAdmin;
      const dos = (await sa.get(`/certificados?q=${dniRosa}&page=2`).set('X-Marca', marca))
        .body as ListaAdmin;
      expect([uno.total, uno.datos.length, dos.total, dos.datos.length]).toEqual([55, 50, 55, 5]);
      expect(dos.page).toBe(2);
      const todas = [...uno.datos, ...dos.datos];
      expect(new Set(todas.map((f) => f.id)).size).toBe(55);
      const vences = todas.map((f) => f.vence_en);
      expect(vences).toEqual([...vences].sort());
      expect(Object.fromEntries(uno.estados.map((c) => [c.estado, c.cantidad]))).toEqual({
        todos: 55,
        vigente: 52,
        por_vencer: 0,
        vencido: 3,
        revocado: 0,
      });
      // Con estado: total y página del chip; el nombre con tilde se busca sin ella.
      const vencidos = (await sa.get(`/certificados?q=nahui&estado=vencido`).set('X-Marca', marca))
        .body as ListaAdmin;
      expect(vencidos.total).toBeGreaterThanOrEqual(3);
      expect(vencidos.datos.filter((f) => f.trabajador.id === rosa)).toHaveLength(3);
      // Una página fuera del rango responde vacía, con el total.
      const fuera = (await sa.get(`/certificados?q=${dniRosa}&page=9`).set('X-Marca', marca))
        .body as ListaAdmin;
      expect([fuera.total, fuera.datos.length]).toEqual([55, 0]);
    });

    it('valida los filtros: estado fuera de la lista y page 0 responden 422', async () => {
      const admin = como(e.usuarios.adminAndina);
      expect((await admin.get('/certificados?estado=aprobado')).status).toBe(422);
      expect((await admin.get('/certificados?page=0')).status).toBe(422);
    });
  });

  // ── CP-CER-16 · Reenvío (P-98, punto 3) ──────────────────────────────────────

  describe('CP-CER-16 / RN-CER-01: reenviar un certificado', () => {
    it('envía «Tu certificado de {curso}» con el PDF y el enlace; el cuarto del día responde 429', async () => {
      const email = `norma.${e.sufijo}@prueba.pe`;
      const norma = await trabajador(e.andina, 'Norma', 'Pari', { email });
      const sst = await certificado(e.andina, norma, {
        codigoCurso: 'SST',
        titulo: 'Seguridad y Salud en el Trabajo (SST)',
        estado: 'vigente',
        vence: enDias(200),
      });
      const curso = await bd.curso.findUniqueOrThrow({ where: { id: sst.curso } });
      const r = await como(e.usuarios.adminAndina).post(`/certificados/${sst.id}/reenviar`);
      expect(r.status).toBe(202);
      const cuerpo = r.body as { envio_id: string; reenvios_hoy: number };
      expect(cuerpo.reenvios_hoy).toBe(1);
      await vi.waitFor(
        async () => {
          const envio = await bd.envioMensaje.findUniqueOrThrow({
            where: { id: cuerpo.envio_id },
          });
          expect(envio.estado).toBe('enviado');
        },
        { timeout: 10_000 },
      );
      const [mensaje] = correo.enviados.filter((m) => m.para.includes(email));
      expect(mensaje?.asunto).toBe(`Tu certificado de ${curso.titulo}`);
      expect(mensaje?.texto).toContain(`https://escuela.fesegurosperu.com/verificar/${sst.codigo}`);
      const [adjunto] = mensaje?.adjuntos ?? [];
      expect(adjunto?.nombre).toBe(`Certificado-${sst.codigo}.pdf`);
      expect(
        Buffer.from(adjunto?.contenido ?? [])
          .subarray(0, 5)
          .toString(),
      ).toBe('%PDF-');
      // Bitácora de envíos y auditoría.
      const envio = await bd.envioMensaje.findUniqueOrThrow({
        where: { id: cuerpo.envio_id },
        include: { plantilla: true },
      });
      expect(envio).toMatchObject({ usuario_id: norma, empresa_id: e.andina, destino: email });
      expect(envio.plantilla.clave).toBe('certificado_reenvio');

      // El superadmin también reenvía; la cuenta es por certificado y por día.
      expect(
        (await como(e.usuarios.superadmin).post(`/certificados/${sst.id}/reenviar`)).status,
      ).toBe(202);
      expect(
        (await como(e.usuarios.adminAndina).post(`/certificados/${sst.id}/reenviar`)).status,
      ).toBe(202);
      const cuarto = await como(e.usuarios.adminAndina).post(`/certificados/${sst.id}/reenviar`);
      expect(cuarto.status).toBe(429);
      expect((cuarto.body as { error: { codigo: string } }).error.codigo).toBe('LIMITE');
      expect(Number(cuarto.headers['retry-after'])).toBeGreaterThan(0);
      const auditados = await bd.registroAuditoria.findMany({
        where: { accion: 'certificado.reenviar', entidad_id: sst.id },
      });
      expect(auditados).toHaveLength(3);
      expect(new Set(auditados.map((a) => a.usuario_id))).toEqual(
        new Set([e.usuarios.adminAndina, e.usuarios.superadmin]),
      );
    });

    it('sin correo ni WhatsApp responde 409; con WhatsApp aceptado sí reenvía', async () => {
      const sinCanal = await trabajador(e.andina, 'Rosa', 'Mamani', { celular: '+51987654321' });
      const c = await certificado(e.andina, sinCanal, {
        codigoCurso: 'EPP',
        estado: 'vigente',
        vence: enDias(100),
      });
      const r = await como(e.usuarios.adminAndina).post(`/certificados/${c.id}/reenviar`);
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({
        error: {
          codigo: 'CONFLICTO',
          mensaje: 'El trabajador no tiene correo ni WhatsApp registrado.',
        },
      });
      const conWhatsapp = await trabajador(e.andina, 'Luis', 'Condori', {
        celular: '+51987654322',
        whatsapp: true,
      });
      const c2 = await certificado(e.andina, conWhatsapp, {
        codigoCurso: 'EPP',
        estado: 'por_vencer',
        vence: enDias(10),
      });
      expect(
        (await como(e.usuarios.adminAndina).post(`/certificados/${c2.id}/reenviar`)).status,
      ).toBe(202);
    });

    it('un revocado responde 409 «El certificado fue revocado.»; el trabajador y SU 403', async () => {
      const u = await trabajador(e.andina, 'Carla', 'Ramos', {
        email: `carla.${e.sufijo}@prueba.pe`,
      });
      const c = await certificado(e.andina, u, {
        codigoCurso: 'LOTO',
        estado: 'revocado',
        vence: enDias(100),
      });
      const r = await como(e.usuarios.adminAndina).post(`/certificados/${c.id}/reenviar`);
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({
        error: { codigo: 'CONFLICTO', mensaje: 'El certificado fue revocado.' },
      });
      expect((await como(u).post(`/certificados/${c.id}/reenviar`)).status).toBe(403);
      expect(
        (await como(e.usuarios.supervisorLima).post(`/certificados/${c.id}/reenviar`)).status,
      ).toBe(403);
    });
  });

  // ── CP-CER-06 y CP-CER-17 · Revocación (RN-CER-06, P-97) ─────────────────────

  describe('CP-CER-06 / CP-CER-17 / RN-CER-06: revocar un certificado', () => {
    it('CP-CER-06: AE 403; sin motivo 422; con motivo queda revocado y auditado; la verificación muestra «Revocado»', async () => {
      const norma = await trabajador(e.andina, 'Norma', 'Quispe');
      const c = await certificado(e.andina, norma, {
        codigoCurso: 'SST',
        estado: 'vigente',
        vence: enDias(200),
      });
      const ae = await como(e.usuarios.adminAndina).post(`/certificados/${c.id}/revocar`, {
        motivo: 'Emitido por error en la carga',
      });
      expect(ae.status).toBe(403);
      expect((ae.body as { error: { codigo: string } }).error.codigo).toBe('SIN_PERMISO');
      for (const u of [e.usuarios.adminFeSeguros, e.usuarios.supervisorLima, norma]) {
        expect(
          (await como(u).post(`/certificados/${c.id}/revocar`, { motivo: 'x'.repeat(20) })).status,
        ).toBe(403);
      }

      const sa = como(e.usuarios.superadmin);
      for (const cuerpo of [{}, { motivo: '' }, { motivo: 'corto' }, { motivo: 'x'.repeat(501) }]) {
        const r = await sa.post(`/certificados/${c.id}/revocar`, cuerpo);
        expect(r.status).toBe(422);
        expect(r.body).toMatchObject({
          error: {
            codigo: 'VALIDACION',
            fields: [{ campo: 'motivo', mensaje: 'Escribe el motivo de la revocación.' }],
          },
        });
      }
      expect((await bd.certificado.findUniqueOrThrow({ where: { id: c.id } })).estado).toBe(
        'vigente',
      );

      const r = await sa.post(`/certificados/${c.id}/revocar`, {
        motivo: '  Emitido por error en la carga ',
      });
      expect(r.status).toBe(200);
      expect(r.body).toEqual({
        id: c.id,
        codigo: c.codigo,
        estado: { codigo: 'revocado', etiqueta: 'Revocado' },
      });
      const [auditoria, ...otras] = await bd.registroAuditoria.findMany({
        where: { accion: 'certificado.revocar', entidad_id: c.id },
      });
      expect(otras).toHaveLength(0);
      expect(auditoria).toMatchObject({
        usuario_id: e.usuarios.superadmin,
        empresa_id: e.andina,
        entidad: 'certificado',
        antes: { estado: 'vigente' },
        despues: { estado: 'revocado', motivo: 'Emitido por error en la carga' },
      });
      const publica = await request(servidor).get(`/v1/verificar/${c.codigo}`);
      expect(publica.status).toBe(200);
      expect(publica.body).toMatchObject({
        estado: { codigo: 'revocado', etiqueta: 'Revocado' },
        vence_en: null,
      });
      // El admin de empresa ve el estado «Revocado» en su lista, sin descarga.
      const lista = (await como(e.usuarios.adminAndina).get(`/certificados?q=${c.codigo}`))
        .body as ListaAdmin;
      expect(lista.datos[0]).toMatchObject({
        estado: { codigo: 'revocado', etiqueta: 'Revocado' },
        descargable: false,
      });
      // Un id inexistente responde 404.
      expect(
        (
          await sa.post('/certificados/00000000-0000-4000-8000-000000000000/revocar', {
            motivo: 'Emitido por error en la carga',
          })
        ).status,
      ).toBe(404);
    });

    it('CP-CER-17: la matrícula sigue aprobado; Calificaciones «Vencido» con «Revocado»; no cumple; PDF 409; se puede matricular otra vez', async () => {
      const empresa = (
        await bd.empresa.create({
          data: {
            aseguradora_id: e.feseguros,
            razon_social: `Empresa de revocación ${randomInt(1000, 9999)} S.A.C.`,
            ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
            rubro: 'mineria',
            origen: 'manual',
            estado: 'activa',
          },
        })
      ).id;
      const rolAdmin = await bd.rol.findUniqueOrThrow({ where: { clave: 'admin_empresa' } });
      const admin = await trabajador(empresa, 'María', 'Fuentes', {
        email: `maria.rev.${e.sufijo}@prueba.pe`,
      });
      await bd.usuarioRol.create({ data: { usuario_id: admin, rol_id: rolAdmin.id } });
      const norma = await trabajador(empresa, 'Norma', 'Quispe', {
        email: `norma.rev.${e.sufijo}@prueba.pe`,
      });
      const sst = await certificado(empresa, norma, {
        codigoCurso: 'SST',
        titulo: 'Seguridad y Salud en el Trabajo (SST)',
        estado: 'vigente',
        vence: enDias(200),
      });
      const alt = await certificado(empresa, norma, {
        codigoCurso: 'ALT',
        estado: 'vencido',
        vence: enDias(-10),
      });
      const tablero = async () =>
        ((await como(admin).get('/tablero')).body as { cumplimiento: { cumplen: number } })
          .cumplimiento.cumplen;
      expect(await tablero()).toBe(1);
      const avisosAntes = await bd.envioMensaje.count({ where: { usuario_id: norma } });

      const sa = como(e.usuarios.superadmin);
      expect(
        (
          await sa.post(`/certificados/${sst.id}/revocar`, {
            motivo: 'Emitido por error en la carga',
          })
        ).status,
      ).toBe(200);
      const deAlt = await sa.post(`/certificados/${alt.id}/revocar`, {
        motivo: 'Emitido por error en la carga',
      });
      expect(deAlt.status).toBe(409);
      expect((deAlt.body as { error: { codigo: string } }).error.codigo).toBe(
        'TRANSICION_INVALIDA',
      );
      const otraVez = await sa.post(`/certificados/${sst.id}/revocar`, {
        motivo: 'Emitido por error en la carga',
      });
      expect(otraVez.status).toBe(409);
      expect((otraVez.body as { error: { codigo: string } }).error.codigo).toBe(
        'TRANSICION_INVALIDA',
      );

      // La matrícula sigue en aprobado y no se crea recertificación ni aviso.
      expect((await bd.matricula.findUniqueOrThrow({ where: { id: sst.matricula } })).estado).toBe(
        'aprobado',
      );
      expect(await bd.recertificacion.count({ where: { certificado_anterior_id: sst.id } })).toBe(
        0,
      );
      expect(await bd.envioMensaje.count({ where: { usuario_id: norma } })).toBe(avisosAntes);

      // Calificaciones: «Vencido», con «Revocado» en Certificado, en «Requieren acción».
      const cal = await como(admin).get('/calificaciones?vista=detalle');
      const fila = (
        cal.body as {
          datos: {
            curso: { id: string };
            estado: { codigo: string };
            requiere_accion: boolean;
            certificado: { revocado: boolean } | null;
          }[];
        }
      ).datos.find((f) => f.curso.id === sst.curso);
      expect(fila).toMatchObject({
        estado: { codigo: 'vencido' },
        requiere_accion: true,
        certificado: { revocado: true },
      });
      // El cumplimiento ya no lo cuenta.
      expect(await tablero()).toBe(0);
      // Mis certificados: «Revocado» sin descarga; el PDF responde 409.
      const mis = (await como(norma).get('/me/certificados')).body as {
        datos: { id: string; estado: { codigo: string }; descargable: boolean }[];
      };
      expect(mis.datos.find((c) => c.id === sst.id)).toMatchObject({
        estado: { codigo: 'revocado' },
        descargable: false,
      });
      const pdf = await como(norma).get(`/certificados/${sst.id}/pdf`);
      expect(pdf.status).toBe(409);
      // Se puede matricular otra vez (RN-PRO-01, RN-RUT-03).
      const nueva = await como(admin).post('/matriculas', {
        curso_id: sst.curso,
        usuario_ids: [norma],
      });
      expect(nueva.status, JSON.stringify(nueva.body)).toBe(201);
      expect((nueva.body as { creadas: number }).creadas).toBe(1);
    });
  });

  it('OpenAPI: lista, reenvío y revocación con sus respuestas y su seguridad', async () => {
    const r = await request(servidor).get('/v1/openapi.json').expect(200);
    type Op = {
      security?: unknown[];
      parameters?: { name: string }[];
      responses: Record<string, unknown>;
    };
    const rutas = (r.body as { paths: Record<string, { get?: Op; post?: Op }> }).paths;
    const lista = rutas['/v1/certificados']?.get;
    expect(lista?.security).toEqual([{ bearer: [] }]);
    expect(lista?.parameters?.map((p) => p.name)).toContain('empresa_id');
    expect(Object.keys(lista?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403', '404']),
    );
    const reenvio = rutas['/v1/certificados/{id}/reenviar']?.post;
    expect(Object.keys(reenvio?.responses ?? {})).toEqual(
      expect.arrayContaining(['202', '401', '403', '404', '409', '429']),
    );
    const revocar = rutas['/v1/certificados/{id}/revocar']?.post;
    expect(Object.keys(revocar?.responses ?? {})).toEqual(
      expect.arrayContaining(['200', '401', '403', '404', '409', '422']),
    );
  });
});
