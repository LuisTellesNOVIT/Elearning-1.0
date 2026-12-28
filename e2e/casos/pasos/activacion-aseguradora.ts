/**
 * Pasos de Activación por empresa (HU-S05, #79) en activacion-por-dni.feature: CP-ACT-12, 15, 24,
 * 35, 36 y 37. Van en su propio archivo para no mezclarse con los de HU-T14 y HU-A14; cada paso va
 * acotado a su CP con `tags`, así no choca con textos iguales de otros .feature («Corre el job
 * diario»). La vista va por la pantalla /consola/activacion; el aislamiento, contra la API.
 * CP-ACT-12 y CP-ACT-37 usan la API de Emifast (HU-E01) y toman el bloqueo de las integraciones.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';
import type ExcelJS from 'exceljs';
import { api, tokenDe, tokenSuperadmin, type RespuestaApi } from '../datos-acceso.js';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  correrSinArranque,
  crearInclusion,
  type CuentaAseguradora,
  empresaConPlanilla,
  enlaceYSede,
  type InclusionE2e,
  resumenAseguradora,
  type ResumenAseguradora,
  tokenAseguradora,
} from '../datos-aseguradora.js';
import {
  crearEmpresaEmifast,
  type Emifast,
  type EmpresaEmifast,
  enviarPlanilla,
  prepararEmifast,
  trabajador,
} from '../datos-emifast.js';
import { bd } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Empresa {
  empresa: string;
  enlace: string;
  sede: string;
  razon: string;
  maria?: string;
}

interface EstadoAseguradora {
  aseguradora: string;
  admins: CuentaAseguradora[];
  empresas: Empresa[];
  inclusiones: InclusionE2e[];
  e?: Emifast;
  emifast?: EmpresaEmifast;
  otra?: { aseguradora: string; empresa: string; inclusion: InclusionE2e };
  respuestas: Record<string, RespuestaApi>;
  antes?: ResumenAseguradora;
  descarga?: Buffer;
  descarte?: { estado: string; enAlerta: boolean; motivo: unknown };
}

function estado(mundo: Mundo): EstadoAseguradora {
  const s = mundo.aseguradora as EstadoAseguradora | undefined;
  if (s === undefined) throw new Error('El escenario no preparó la aseguradora.');
  return s;
}

function exigir<T>(valor: T | undefined, nombre: string): T {
  if (valor === undefined) throw new Error(`El escenario no tiene ${nombre}.`);
  return valor;
}

const primeraEmpresa = (s: EstadoAseguradora): Empresa => exigir(s.empresas[0], 'la empresa');
const primerAdmin = (s: EstadoAseguradora): CuentaAseguradora => exigir(s.admins[0], 'el admin');

/** Aseguradora del escenario con sus admin y la Empresa Andina con su planilla. */
async function iniciar(
  mundo: Mundo,
  admins: number,
  andina: { total: number; activos: number; emitida: number | null; vigencia?: number },
): Promise<EstadoAseguradora> {
  const aseguradora = (
    await bd().aseguradora.create({
      data: {
        razon_social: 'FeSeguros S.A.',
        ruc: `20${String(randomInt(100_000_000, 999_999_999))}`,
        nombre_portal: 'Escuela de Prevención',
        dominio: `${randomUUID()}.e2e.test`,
        logo_url: 'https://feseguros.test/logo.png',
        color_primario: '#287DA1',
        estado: 'activa',
      },
    })
  ).id;
  const lista: CuentaAseguradora[] = [];
  for (const nombre of ['Lucía', 'Rosa'].slice(0, admins)) {
    lista.push(await adminDeAseguradora(aseguradora, nombre));
  }
  const e = await empresaConPlanilla(aseguradora, { nombre: 'Empresa Andina S.A.C.', ...andina });
  const s: EstadoAseguradora = {
    aseguradora,
    admins: lista,
    empresas: [
      { empresa: e.empresa, enlace: e.enlace, sede: e.sede, razon: e.razon, maria: e.maria },
    ],
    inclusiones: [],
    respuestas: {},
  };
  mundo.aseguradora = s;
  return s;
}

/** Inicia con Emifast conectado y una empresa creada por PUT /emifast/empresas/{ruc}. */
async function iniciarConEmifast(mundo: Mundo): Promise<EstadoAseguradora> {
  const e = await prepararEmifast();
  const emp = await crearEmpresaEmifast(e);
  const { enlace, sede } = await enlaceYSede(emp.empresa);
  const s: EstadoAseguradora = {
    aseguradora: e.aseguradora,
    admins: [await adminDeAseguradora(e.aseguradora)],
    empresas: [{ empresa: emp.empresa, enlace, sede, razon: 'Empresa Andina S.A.C.' }],
    inclusiones: [],
    respuestas: {},
    e,
    emifast: emp,
  };
  mundo.aseguradora = s;
  return s;
}

const filaDe = (r: ResumenAseguradora, empresa: string) =>
  exigir(
    r.empresas.find((x) => x.empresa_id === empresa),
    `la fila de ${empresa}`,
  );

async function abrirActivacion(page: Page, cuenta: CuentaAseguradora): Promise<void> {
  await aseguradoraEnNavegador(page, cuenta);
  await page.goto('/consola/activacion');
  await expect(page.getByRole('heading', { name: 'Activación por empresa' })).toBeVisible({
    timeout: 30_000,
  });
}

async function planillaCon(s: EstadoAseguradora, i: InclusionE2e): Promise<void> {
  const e = exigir(s.e, 'Emifast');
  const emp = exigir(s.emifast, 'la empresa de Emifast');
  await enviarPlanilla(e, emp, [
    trabajador({
      nro_documento: i.dni,
      nombres: i.nombres,
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
    }),
  ]);
}

const inclusionDe = (id: string) =>
  bd().solicitudAcceso.findUniqueOrThrow({ where: { id }, select: { inclusion_sctr: true } });

// ── CP-ACT-12 · Conciliación automática de la inclusión (RN-ACT-11) ───────────

Dado(
  exacto('una solicitud aprobada con inclusion_sctr = enviada_emifast'),
  { tags: '@CP-ACT-12' },
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmifast(mundo);
    s.inclusiones.push(await crearInclusion(primeraEmpresa(s), 'enviada_emifast'));
    s.antes = await resumenAseguradora(await tokenAseguradoraDe(s));
  },
);

Cuando(
  exacto('Emifast envía una planilla que incluye ese DNI'),
  { tags: '@CP-ACT-12' },
  async ({ mundo }) => {
    const s = estado(mundo);
    await planillaCon(s, exigir(s.inclusiones[0], 'la inclusión'));
  },
);

Entonces(exacto('inclusion_sctr = incluido'), { tags: '@CP-ACT-12' }, async ({ mundo }) => {
  const i = exigir(estado(mundo).inclusiones[0], 'la inclusión');
  expect((await inclusionDe(i.id)).inclusion_sctr).toBe('incluido');
});

Entonces(
  exacto('El trabajador entra al denominador y numerador del %'),
  { tags: '@CP-ACT-12' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const empresa = primeraEmpresa(s).empresa;
    const antes = filaDe(exigir(s.antes, 'el resumen previo'), empresa);
    const despues = filaDe(await resumenAseguradora(await tokenAseguradoraDe(s)), empresa);
    expect(despues.trabajadores_planilla).toBe(antes.trabajadores_planilla + 1);
    expect(despues.activados).toBe(antes.activados + 1);
    expect(despues.fuera_de_planilla).toBe(0);
  },
);

/** Token del primer admin de la aseguradora del escenario (se reutiliza dentro del escenario). */
async function tokenAseguradoraDe(s: EstadoAseguradora): Promise<string> {
  const guardado = s.respuestas.token?.cuerpo.token;
  if (typeof guardado === 'string') return guardado;
  const token = await tokenAseguradora(primerAdmin(s));
  s.respuestas.token = { estado: 200, cuerpo: { token }, cookies: {} };
  return token;
}

// ── CP-ACT-15 y CP-ACT-24 · Empresa sin arranque (RN-ACT-15, decisión #41) ────

Dado(
  exacto('póliza con emitida_en hace 7 días y 6 % de activación (decisión #41)'),
  { tags: '@CP-ACT-15' },
  async ({ mundo }) => {
    // 1 de 17 = 5,9 % → 6 %. Dos admin: «todos» reciben el aviso.
    await iniciar(mundo, 2, { total: 17, activos: 1, emitida: 7 });
  },
);

Dado(
  exacto(
    'FeSeguros con 2 admin de aseguradora y dos empresas con 10 % de activación: una con poliza_sctr.emitida_en de hace 7 días y otra sin ese dato, con vigencia_desde de hace 7 días',
  ),
  { tags: '@CP-ACT-24' },
  async ({ mundo }) => {
    const s = await iniciar(mundo, 2, { total: 10, activos: 1, emitida: 7 });
    const sur = await empresaConPlanilla(s.aseguradora, {
      nombre: 'Constructora Sur S.A.C.',
      total: 10,
      activos: 1,
      emitida: null,
      vigencia: 7,
    });
    s.empresas.push({ empresa: sur.empresa, enlace: sur.enlace, sede: sur.sede, razon: sur.razon });
  },
);

Cuando(exacto('Corre el job diario'), { tags: '@CP-ACT-15 or @CP-ACT-24' }, async ({ mundo }) => {
  const s = estado(mundo);
  const r = await correrSinArranque(s.empresas.map((e) => e.empresa));
  expect(r.sin_arranque).toBe(s.empresas.length);
});

async function verSinArranque(page: Page, s: EstadoAseguradora): Promise<void> {
  await abrirActivacion(page, primerAdmin(s));
  await page.getByRole('button', { name: 'Sin arranque', exact: true }).click();
  await expect(page).toHaveURL(/estado=sin_arranque/);
  const filas = page.locator('tbody tr[data-estado]');
  await expect(filas).toHaveCount(s.empresas.length);
  for (const e of s.empresas) {
    const fila = filas.filter({ hasText: e.razon });
    await expect(fila.getByText('Sin arranque', { exact: true })).toBeVisible();
    await expect(fila.getByRole('button', { name: 'Llamar al contacto' })).toBeVisible();
  }
}

Entonces(
  exacto('La empresa aparece «Sin arranque» en Activación por empresa'),
  { tags: '@CP-ACT-15' },
  async ({ page, mundo }) => {
    await verSinArranque(page, estado(mundo));
  },
);

Entonces(
  exacto('Las dos aparecen en el filtro «Sin arranque»'),
  { tags: '@CP-ACT-24' },
  async ({ page, mundo }) => {
    await verSinArranque(page, estado(mundo));
  },
);

/** Avisos de la campana y correos de «sin arranque» de cada admin (sin WhatsApp, RN-ACT-06). */
async function avisosSinArranque(s: EstadoAseguradora): Promise<void> {
  for (const admin of s.admins) {
    const campana = await bd().notificacion.findMany({ where: { usuario_id: admin.id } });
    expect(campana).toHaveLength(s.empresas.length);
    expect(campana.every((n) => n.tipo === 'activacion')).toBe(true);
    expect(campana.every((n) => n.enlace === '/consola/activacion?estado=sin_arranque')).toBe(true);
    for (const e of s.empresas) {
      expect(campana.some((n) => n.titulo.startsWith(`${e.razon} sigue sin arranque`))).toBe(true);
    }
    await expect
      .poll(async () =>
        (
          await bd().envioMensaje.findMany({
            where: { usuario_id: admin.id, plantilla: { clave: 'activacion_sin_arranque' } },
            select: { canal: true, estado: true },
          })
        ).map((x) => x.canal),
      )
      .toEqual(s.empresas.map(() => 'correo'));
  }
}

Entonces(
  exacto(
    'Todos los admin_aseguradora de la aseguradora reciben un aviso en la app y un correo; no se crea una tarea (decisión #41)',
  ),
  { tags: '@CP-ACT-15' },
  async ({ mundo }) => {
    await avisosSinArranque(estado(mundo));
  },
);

Entonces(
  exacto('Los 2 admin de aseguradora reciben un aviso en la app y un correo por cada empresa'),
  { tags: '@CP-ACT-24' },
  async ({ mundo }) => {
    const s = estado(mundo);
    expect(s.admins).toHaveLength(2);
    await avisosSinArranque(s);
  },
);

Entonces(exacto('No se crea ninguna tarea'), { tags: '@CP-ACT-24' }, async ({ mundo }) => {
  // Decisión #41: solo aviso en la app y correo. La campana de los admin no tiene otros tipos y
  // las empresas no reciben nada (ni avisos a su admin).
  const s = estado(mundo);
  for (const e of s.empresas) {
    const usuarios = await bd().usuario.findMany({
      where: { empresa_id: e.empresa },
      select: { id: true },
    });
    expect(
      await bd().notificacion.count({ where: { usuario_id: { in: usuarios.map((u) => u.id) } } }),
    ).toBe(0);
  }
});

// ── CP-ACT-35 · Cada aseguradora ve solo sus empresas (RN-SEG-08) ─────────────

Dado(
  exacto(
    'FeSeguros con Empresa Andina y otra aseguradora con una empresa y una inclusión pendiente',
  ),
  { tags: '@CP-ACT-35' },
  async ({ mundo }) => {
    const s = await iniciar(mundo, 1, { total: 4, activos: 2, emitida: 30 });
    s.inclusiones.push(await crearInclusion(primeraEmpresa(s), 'pendiente'));
    const otraAseg = (
      await bd().aseguradora.create({
        data: {
          razon_social: 'Seguros del Norte S.A.',
          ruc: `20${String(randomInt(100_000_000, 999_999_999))}`,
          nombre_portal: 'Escuela Norte',
          dominio: `${randomUUID()}.e2e.test`,
          logo_url: 'https://norte.test/logo.png',
          color_primario: '#1F6F4A',
          estado: 'activa',
        },
      })
    ).id;
    const otra = await empresaConPlanilla(otraAseg, {
      nombre: 'Minera Norte S.A.C.',
      total: 3,
      activos: 1,
      emitida: 30,
    });
    s.otra = {
      aseguradora: otraAseg,
      empresa: otra.empresa,
      inclusion: await crearInclusion(otra, 'pendiente', 'Pedro'),
    };
  },
);

Cuando(
  exacto('Un admin de FeSeguros abre Activación por empresa y pide GET /v1/aseguradora/activacion'),
  { tags: '@CP-ACT-35' },
  async ({ page, mundo }) => {
    const s = estado(mundo);
    await abrirActivacion(page, primerAdmin(s));
    await expect(page.locator('tbody tr[data-estado]')).toHaveCount(1);
    await expect(
      page.locator('tbody tr[data-estado]').filter({ hasText: 'Empresa Andina S.A.C.' }),
    ).toBeVisible();
    await expect(page.getByText('Minera Norte S.A.C.')).toHaveCount(0);
    s.respuestas.fe = await api('GET', '/aseguradora/activacion', {
      token: await tokenAseguradoraDe(s),
    });
  },
);

Cuando(
  exacto('Intenta enviar a Emifast la inclusión de la otra aseguradora'),
  { tags: '@CP-ACT-35' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const otra = exigir(s.otra, 'la otra aseguradora');
    s.respuestas.envio = await api('POST', '/aseguradora/inclusiones/enviar-emifast', {
      token: await tokenAseguradoraDe(s),
      cuerpo: { ids: [otra.inclusion.id] },
    });
  },
);

Cuando(
  exacto('Un admin_empresa de Andina pide GET /v1/aseguradora/activacion'),
  { tags: '@CP-ACT-35' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const maria = exigir(primeraEmpresa(s).maria, 'María');
    s.respuestas.empresa = await api('GET', '/aseguradora/activacion', {
      token: await tokenDe(maria),
    });
  },
);

Entonces(
  exacto('El admin de FeSeguros ve solo Andina y su inclusión de la otra aseguradora responde 404'),
  { tags: '@CP-ACT-35' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const fe = exigir(s.respuestas.fe, 'la respuesta de FeSeguros');
    expect(fe.estado).toBe(200);
    const r = fe.cuerpo as unknown as ResumenAseguradora;
    expect(r.empresas.map((e) => e.empresa_id)).toEqual([primeraEmpresa(s).empresa]);
    expect(r.inclusiones.map((i) => i.id)).toEqual(s.inclusiones.map((i) => i.id));
    const envio = exigir(s.respuestas.envio, 'el envío');
    expect(envio.estado).toBe(404);
    const otra = exigir(s.otra, 'la otra aseguradora');
    expect((await inclusionDe(otra.inclusion.id)).inclusion_sctr).toBe('pendiente');
  },
);

Entonces(exacto('El admin_empresa recibe 403 SIN_PERMISO'), { tags: '@CP-ACT-35' }, ({ mundo }) => {
  const r = exigir(estado(mundo).respuestas.empresa, 'la respuesta del admin_empresa');
  expect(r.estado).toBe(403);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
});

Entonces(
  exacto('El superadmin ve las dos aseguradoras'),
  { tags: '@CP-ACT-35' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const otra = exigir(s.otra, 'la otra aseguradora');
    // T-173 (#626): ve las dos, de una en una y sin mezclarlas.
    const token = await tokenSuperadmin();
    const suyas = await resumenAseguradora(token, s.aseguradora);
    const ajenas = await resumenAseguradora(token, otra.aseguradora);
    const empresas = (r: ResumenAseguradora) => r.empresas.map((e) => e.empresa_id);
    expect(empresas(suyas)).toContain(primeraEmpresa(s).empresa);
    expect(empresas(suyas)).not.toContain(otra.empresa);
    expect(empresas(ajenas)).toEqual([otra.empresa]);
    expect(suyas.inclusiones.map((i) => i.id)).toEqual(
      expect.arrayContaining(s.inclusiones.map((i) => i.id)),
    );
    expect(ajenas.inclusiones.map((i) => i.id)).toEqual([otra.inclusion.id]);
  },
);

// ── CP-ACT-36 · Enviar inclusiones a Emifast sin su API (RN-ACT-11, P-120) ────

function excel(): typeof ExcelJS {
  return createRequire(import.meta.url)('exceljs') as typeof ExcelJS;
}

Dado(
  exacto('2 inclusiones pendientes de Andina y la cotización de Emifast sin conectar'),
  { tags: '@CP-ACT-36' },
  async ({ mundo }) => {
    const s = await iniciar(mundo, 1, { total: 4, activos: 2, emitida: 30 });
    s.inclusiones.push(await crearInclusion(primeraEmpresa(s), 'pendiente', 'Carla'));
    s.inclusiones.push(await crearInclusion(primeraEmpresa(s), 'pendiente', 'Lucas'));
    s.antes = await resumenAseguradora(await tokenAseguradoraDe(s));
  },
);

Cuando(
  exacto('Un admin de FeSeguros las selecciona y pulsa «Enviar a Emifast para cotizar inclusión»'),
  { tags: '@CP-ACT-36' },
  async ({ page, mundo }) => {
    const s = estado(mundo);
    await abrirActivacion(page, primerAdmin(s));
    await expect(
      page.getByRole('heading', { name: '2 trabajadores fuera de planilla en 1 empresa' }),
    ).toBeVisible();
    await page.getByText('Ver trabajadores fuera de planilla').click();
    for (const i of s.inclusiones) {
      await expect(
        page.getByRole('checkbox', { name: `Enviar a Emifast a ${i.nombres} Rojas Vega` }),
      ).toBeChecked();
    }
    const descarga = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Enviar a Emifast para cotizar inclusión' }).click();
    const archivo = await descarga;
    expect(archivo.suggestedFilename()).toMatch(/^inclusiones-emifast-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const ruta = await archivo.path();
    s.descarga = await readFile(ruta);
    await expect(page.getByText(/Se marcaron 2 inclusiones como enviadas a Emifast/)).toBeVisible();
  },
);

Entonces(
  exacto(
    'Descarga un Excel con RUC, póliza, documento, nombres, apellidos, cargo, sede y fecha de aprobación',
  ),
  { tags: '@CP-ACT-36' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const libro = new (excel().Workbook)();
    await libro.xlsx.load(exigir(s.descarga, 'el Excel') as unknown as ArrayBuffer);
    const hoja = exigir(libro.getWorksheet('Inclusiones SCTR'), 'la hoja');
    const fila = (n: number) =>
      (hoja.getRow(n).values as unknown[]).slice(1).map((v) => (v instanceof Date ? 'fecha' : v));
    expect(fila(3)).toEqual([
      'RUC',
      'Razón social',
      'Póliza',
      'Tipo de documento',
      'Número de documento',
      'Nombres',
      'Apellido paterno',
      'Apellido materno',
      'Cargo',
      'Sede',
      'Fecha de aprobación',
    ]);
    const empresa = await bd().empresa.findUniqueOrThrow({
      where: { id: primeraEmpresa(s).empresa },
      select: { ruc: true },
    });
    const documentos = [fila(4), fila(5)].map((f) => {
      expect(f[0]).toBe(empresa.ruc);
      expect(f[1]).toBe('Empresa Andina S.A.C.');
      expect(f[8]).toBe('Operaria');
      expect(f[9]).toBe('Planta Lima');
      expect(f[10]).toBeTruthy();
      return f[4];
    });
    expect(documentos.sort()).toEqual(s.inclusiones.map((i) => i.dni).sort());
    expect(hoja.getRow(6).hasValues).toBe(false);
  },
);

Entonces(
  exacto('Las 2 pasan a enviada_emifast con fecha y quién las envió, en la auditoría'),
  { tags: '@CP-ACT-36' },
  async ({ mundo }) => {
    const s = estado(mundo);
    for (const i of s.inclusiones) {
      expect((await inclusionDe(i.id)).inclusion_sctr).toBe('enviada_emifast');
      const aud = await bd().registroAuditoria.findFirstOrThrow({
        where: { accion: 'inclusion.enviar_emifast', entidad_id: i.id },
      });
      expect(aud.usuario_id).toBe(primerAdmin(s).id);
      expect(aud.creado_en).toBeInstanceOf(Date);
    }
  },
);

Entonces(
  exacto('Siguen sin contar en el % de activación hasta que lleguen en una planilla'),
  { tags: '@CP-ACT-36' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const empresa = primeraEmpresa(s).empresa;
    const antes = filaDe(exigir(s.antes, 'el resumen previo'), empresa);
    const despues = filaDe(await resumenAseguradora(await tokenAseguradoraDe(s)), empresa);
    expect(despues.trabajadores_planilla).toBe(antes.trabajadores_planilla);
    expect(despues.activados).toBe(antes.activados);
    expect(despues.porcentaje).toBe(antes.porcentaje);
    expect(despues.fuera_de_planilla).toBe(2);
  },
);

// ── CP-ACT-37 · Descartar una inclusión (RN-ACT-11) ──────────────────────────

Dado(
  exacto('una inclusión enviada_emifast'),
  { tags: '@CP-ACT-37' },
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    const s = await iniciarConEmifast(mundo);
    s.inclusiones.push(await crearInclusion(primeraEmpresa(s), 'enviada_emifast'));
  },
);

Cuando(
  exacto('Un admin de FeSeguros la descarta con el motivo «No renovará con FeSeguros»'),
  { tags: '@CP-ACT-37' },
  async ({ page, mundo }) => {
    const s = estado(mundo);
    const i = exigir(s.inclusiones[0], 'la inclusión');
    await abrirActivacion(page, primerAdmin(s));
    await page.getByText('Ver trabajadores fuera de planilla').click();
    await page.getByRole('button', { name: 'Descartar', exact: true }).click();
    await page.getByLabel('Motivo').fill('No renovará con FeSeguros');
    await page.getByRole('button', { name: 'Descartar inclusión' }).click();
    await expect(page.getByText(`Se descartó la inclusión de ${i.nombres} Rojas.`)).toBeVisible();
    // Sin otras inclusiones abiertas, la alerta desaparece.
    await expect(page.getByText('Ver trabajadores fuera de planilla')).toHaveCount(0);
    const aud = await bd().registroAuditoria.findFirstOrThrow({
      where: { accion: 'inclusion.descartar', entidad_id: i.id },
    });
    const r = await resumenAseguradora(await tokenAseguradoraDe(s));
    s.descarte = {
      estado: (await inclusionDe(i.id)).inclusion_sctr,
      enAlerta: r.inclusiones.some((x) => x.id === i.id),
      motivo: (aud.despues as { motivo?: unknown } | null)?.motivo,
    };
    s.antes = r;
  },
);

Cuando(
  exacto('Después Emifast envía una planilla con ese documento'),
  { tags: '@CP-ACT-37' },
  async ({ mundo }) => {
    const s = estado(mundo);
    await planillaCon(s, exigir(s.inclusiones[0], 'la inclusión'));
  },
);

Entonces(
  exacto('La inclusión queda descartado con el motivo y sale de la alerta'),
  { tags: '@CP-ACT-37' },
  ({ mundo }) => {
    expect(exigir(estado(mundo).descarte, 'el descarte')).toEqual({
      estado: 'descartado',
      enAlerta: false,
      motivo: 'No renovará con FeSeguros',
    });
  },
);

Entonces(
  exacto('Con la planilla pasa a incluido y el trabajador entra al %'),
  { tags: '@CP-ACT-37' },
  async ({ mundo }) => {
    const s = estado(mundo);
    const i = exigir(s.inclusiones[0], 'la inclusión');
    expect((await inclusionDe(i.id)).inclusion_sctr).toBe('incluido');
    const empresa = primeraEmpresa(s).empresa;
    const antes = filaDe(exigir(s.antes, 'el resumen previo'), empresa);
    const despues = filaDe(await resumenAseguradora(await tokenAseguradoraDe(s)), empresa);
    expect(despues.trabajadores_planilla).toBe(antes.trabajadores_planilla + 1);
    expect(despues.activados).toBe(antes.activados + 1);
  },
);
