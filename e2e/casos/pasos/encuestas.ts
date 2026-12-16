/**
 * Pasos de encuestas.feature de HU-A11 · Encuestas, lado admin (#82): CP-ENC-01 a 03 y 06 a 17, en
 * /admin/encuestas con María Fuentes (admin de una Empresa Andina propia del escenario) y el login
 * real (#139). Los disparadores pasan por la API real: el 100 % con PUT de progreso y la aprobación
 * con POST /intentos/{id}/enviar (RN-ENC-04, RN-ENC-05). En los casos del admin las respuestas las
 * escribe el escenario en la base; al final, los de HU-T07 · lado trabajador (#84): CP-ENC-04, 05,
 * 18, 19 y 20 responden por el enlace /e/{token} y dentro de la plataforma. El recordatorio (CP-ENC-06) corre la tarea `tarea-encuestas` con el momento fijo (`--ahora`)
 * y limitada a la empresa del escenario (`--empresa`), como el job de certificados.
 */
import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  api,
  iniciarSesionEnNavegador,
  JWT_SECRETO_E2E,
  type RespuestaApi,
  tokenDe,
} from '../datos-acceso.js';
import { leerPdfCertificado } from '../datos-certificados.js';
import { crearCategoria, crearCurso } from '../datos-cursos.js';
import { prepararRendicion, type Rendicion, rendir, trabajadorDe } from '../datos-evaluacion.js';
import { CLAVE_CIFRADO_E2E, conectarWhatsappEnBase } from '../datos-integraciones.js';
import { DIRECTORIO_ARCHIVOS } from '../datos-reproductor.js';
import { ARCHIVO_DNS, CARPETA_CORREOS, CARPETA_WHATSAPP } from '../rutas.js';
import { Cuando, Dado, Entonces, type Mundo, test } from './bdd.js';

const DIA_MS = 86_400_000;
const TAREA = resolve(import.meta.dirname, '../../../apps/api/dist/tarea-encuestas.js');
const URL_WEB = process.env.E2E_URL_WEB ?? 'http://localhost:3000';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

type Disparador = 'al_terminar_curso' | 'al_aprobar_examen' | 'al_emitir_certificado';

interface PreguntaApi {
  id: string;
  texto: string;
  tipo_respuesta: 'estrellas' | 'caritas' | 'nps';
  categoria_id: string;
  categoria: string;
}
interface EncuestaApi {
  id: string;
  activa: boolean;
  disparadores: Disparador[];
  canales: string[];
  recordatorio_dias: number | null;
  preguntas: PreguntaApi[];
}
interface ResultadosApi {
  nps: { nps: number | null; total: number };
  satisfaccion: number | null;
  comentarios: { texto: string; autor: string }[] | null;
  categorias: { nombre: string; promedio: number | null }[];
  whatsapp: { texto: string; url: string };
}

interface Estado {
  andina?: Andina;
  otra?: Andina;
  aseguradora?: string;
  trabajador?: string;
  juan?: string;
  rendiciones?: Rendicion[];
  empresas?: { andina: Andina; disparador: Disparador; rendicion?: Rendicion; leccion?: string }[];
  /** Envíos de cada empresa de CP-ENC-11 después de cada paso. */
  conteos?: Record<string, number[]>;
  respuestas?: Record<string, RespuestaApi>;
  estados?: number[];
  avisoCon7?: boolean;
  envioViejo?: string;
  encuestaVieja?: string;
  recordatorios?: number[];
  enviadoEn?: Date;
  envio?: string;
  pdf?: Uint8Array;
  whatsappAntes?: number;
  urlWhatsapp?: string;
}

const estado = (mundo: Mundo): Estado => mundo;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

async function andina(mundo: Mundo): Promise<Andina> {
  const e = estado(mundo);
  e.andina ??= await crearAndina();
  return e.andina;
}

// ── Ayudas ───────────────────────────────────────────────────────────────────

async function encuestaDe(a: Andina): Promise<EncuestaApi> {
  const r = await api('GET', '/encuestas/actual', { token: await tokenDe(a.maria) });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as unknown as EncuestaApi;
}

const cuerpoDe = (enc: EncuestaApi, cambios: Record<string, unknown> = {}) => ({
  activa: enc.activa,
  disparadores: enc.disparadores,
  canales: enc.canales,
  recordatorio_dias: enc.recordatorio_dias,
  preguntas: enc.preguntas.map((p) => ({
    texto: p.texto,
    tipo_respuesta: p.tipo_respuesta,
    categoria_id: p.categoria_id,
  })),
  ...cambios,
});

async function guardarEncuesta(a: Andina, cuerpo: object): Promise<RespuestaApi> {
  return api('PUT', '/encuestas/actual', { token: await tokenDe(a.maria), cuerpo });
}

/** Activa la encuesta de la empresa con los cambios dados (P-115: empieza inactiva). */
async function configurar(a: Andina, cambios: Record<string, unknown> = {}): Promise<EncuestaApi> {
  const r = await guardarEncuesta(a, cuerpoDe(await encuestaDe(a), { activa: true, ...cambios }));
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as unknown as EncuestaApi;
}

const idCategoria = (enc: EncuestaApi, nombre: string): string =>
  exigir(enc.preguntas.find((p) => p.categoria === nombre)?.categoria_id, `la categoría ${nombre}`);

async function cursoSimple(empresa: string, titulo: string): Promise<string> {
  const categoria = await crearCategoria('Encuestas');
  return (
    await crearCurso({
      titulo: `${titulo} ${randomUUID().slice(0, 6)}`,
      categoria: categoria.id,
      empresa,
    })
  ).id;
}

/**
 * Un envío respondido con los valores por pregunta de la encuesta activa. Responderlo es de HU-T07
 * (#84): aquí se escribe en la base como lo dejaría esa historia.
 */
async function respondida(
  empresa: string,
  usuario: string,
  curso: string,
  valor: (p: { tipo_respuesta: string; orden: number }) => number,
  comentario: string | null = null,
): Promise<string> {
  const enc = await bd().encuesta.findFirstOrThrow({
    where: { empresa_id: empresa, activa: true },
    include: { preguntas: { orderBy: { orden: 'asc' } } },
  });
  const ahora = new Date();
  const envio = await bd().envioEncuesta.create({
    data: {
      encuesta_id: enc.id,
      usuario_id: usuario,
      curso_id: curso,
      token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
      disparador: 'al_aprobar_examen',
      estado: 'respondido',
      enviado_en: ahora,
      expira_en: new Date(ahora.getTime() + 15 * DIA_MS),
    },
  });
  await bd().respuestaEncuesta.create({
    data: {
      envio_id: envio.id,
      comentario,
      respondido_en: ahora,
      canal_respuesta: 'enlace',
      items: {
        create: enc.preguntas.map((p) => ({ pregunta_id: p.id, valor: valor(p) })),
      },
    },
  });
  return envio.id;
}

const enviosDe = (usuario: string, curso?: string) =>
  bd().envioEncuesta.findMany({
    where: { usuario_id: usuario, ...(curso === undefined ? {} : { curso_id: curso }) },
  });

/**
 * Corre `tarea-encuestas` con la base y las carpetas de la API de la e2e. `ahora` fija el momento de
 * la corrida y el reloj de sus notificaciones (RN-NOT-02, #338).
 */
async function correrTareaEncuestas(empresas: string[], ahora: string): Promise<void> {
  await promisify(execFile)(
    process.execPath,
    [TAREA, ...empresas.map((e) => `--empresa=${e}`), `--ahora=${ahora}`],
    {
      cwd: resolve(import.meta.dirname, '../../../apps/api'),
      env: {
        ...process.env,
        APP_ENTORNO: 'local',
        COLAS_DRIVER: 'local',
        ARCHIVOS_DRIVER: 'local',
        ARCHIVOS_LOCAL_DIRECTORIO: DIRECTORIO_ARCHIVOS,
        CORREO_DRIVER: 'local',
        CORREO_LOCAL_DIRECTORIO: CARPETA_CORREOS,
        JWT_SECRETO: JWT_SECRETO_E2E,
        WEB_ORIGEN: URL_WEB,
        SECRETOS_CLAVE_CIFRADO: CLAVE_CIFRADO_E2E,
        WHATSAPP_DRIVER: 'local',
        WHATSAPP_LOCAL_DIRECTORIO: CARPETA_WHATSAPP,
        DNS_DRIVER: 'local',
        DNS_LOCAL_ARCHIVO: ARCHIVO_DNS,
      },
      timeout: 90_000,
    },
  );
}

/** Las 10:00 de Lima de hoy: horario diurno para RN-NOT-02. */
function diurnoDeHoy(): string {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date());
  return `${hoy}T15:00:00Z`;
}

async function abrirEncuestas(page: Page, usuario: string): Promise<void> {
  // Los escenarios con pantalla inician sesión con 2FA y recorren varias vistas.
  test.setTimeout(90_000);
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto('/admin/encuestas');
  await expect(page.getByRole('button', { name: 'Dashboard' })).toBeVisible();
}

async function abrirConfiguracion(page: Page, usuario: string): Promise<void> {
  await abrirEncuestas(page, usuario);
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByRole('button', { name: 'Guardar encuesta' })).toBeVisible();
}

async function guardarEnPantalla(page: Page): Promise<number> {
  const respuesta = page.waitForResponse(
    (r) => r.url().includes('/v1/encuestas/actual') && r.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Guardar encuesta' }).click();
  return (await respuesta).status();
}

/** Texto de todas las páginas de un PDF (pdf.js). */
async function textoPdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const partes: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    partes.push(
      (await pagina.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' '),
    );
  }
  await doc.destroy();
  return partes.join('\n');
}

/** Pide el informe por la API, espera a que esté listo y baja el PDF. */
async function informePorApi(usuario: string, empresa?: string): Promise<Uint8Array> {
  const token = await tokenDe(usuario);
  const r = await api('POST', '/encuestas/informe', {
    token,
    cuerpo: empresa === undefined ? {} : { empresa_id: empresa },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
  const salida: { url: string | null } = { url: null };
  await expect
    .poll(
      async () => {
        const g = await api('GET', `/exportaciones/${String(r.cuerpo.id)}`, { token });
        salida.url = (g.cuerpo.url as string | null) ?? null;
        return g.cuerpo.estado;
      },
      { timeout: 30_000 },
    )
    .toBe('lista');
  const bajada = await fetch(exigir(salida.url ?? undefined, 'la URL del informe'));
  expect(bajada.status).toBe(200);
  return new Uint8Array(await bajada.arrayBuffer());
}

// ── CP-ENC-01 y CP-ENC-10 · Encuestas → Configuración → Preguntas ────────────

Dado(exacto('Encuestas → Configuración → Preguntas'), async ({ page, mundo }) => {
  const a = await andina(mundo);
  // La encuesta inicial ya existe al abrir la pantalla (se crea al primer uso, P-115).
  await encuestaDe(a);
  await abrirConfiguracion(page, a.maria);
  await expect(page.getByRole('button', { name: '1. Preguntas de la encuesta' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

Cuando(exacto('Pulsa «+ Agregar pregunta»'), async ({ page }) => {
  await page.getByRole('button', { name: '+ Agregar pregunta' }).click();
  await expect(page.getByLabel('¿Qué quieres preguntar?')).toBeVisible();
});

Cuando(
  exacto('Escribe el texto, elige Estrellas y pulsa «Guardar» sin categoría'),
  async ({ page }) => {
    await page.getByLabel('¿Qué quieres preguntar?').fill('¿El instructor resolvió tus dudas?');
    await page.getByRole('button', { name: /Estrellas/ }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  },
);

Entonces(
  exacto('Muestra «Elige la categoría de evaluación de la pregunta.»'),
  async ({ page, mundo }) => {
    await expect(
      page
        .getByRole('alert')
        .filter({ hasText: 'Elige la categoría de evaluación de la pregunta.' }),
    ).toBeVisible();
    // RN-ENC-01 también en la API: sin categoría responde 422 con el mismo mensaje.
    const a = await andina(mundo);
    const enc = await encuestaDe(a);
    const cuerpo = cuerpoDe(enc);
    cuerpo.preguntas.push({
      texto: '¿El instructor resolvió tus dudas?',
      tipo_respuesta: 'estrellas',
      categoria_id: null as unknown as string,
    });
    const r = await guardarEncuesta(a, cuerpo);
    expect(r.estado).toBe(422);
    expect(JSON.stringify(r.cuerpo)).toContain('Elige la categoría de evaluación de la pregunta.');
    expect((await encuestaDe(a)).preguntas).toHaveLength(5);
  },
);

// ── CP-ENC-02 · Crear categoría nueva (RN-ENC-02) ────────────────────────────

Dado(exacto('una pregunta en edición'), async ({ page, mundo }) => {
  const a = await andina(mundo);
  await encuestaDe(a);
  await abrirConfiguracion(page, a.maria);
  await page.getByRole('button', { name: 'Editar' }).first().click();
  await expect(page.getByLabel('¿Qué quieres preguntar?')).toBeVisible();
});

Cuando(exacto('Escribe «Seguridad» y pulsa «+ Crear categoría»'), async ({ page }) => {
  await page.getByLabel('Nueva categoría').fill('Seguridad');
  await page.getByRole('button', { name: '+ Crear categoría' }).click();
});

Cuando(exacto('Guarda'), { tags: '@CP-ENC-02' }, async ({ page }) => {
  // Queda elegida al crearla (CP-ENC-02).
  await expect(page.getByRole('button', { name: 'Seguridad', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  expect(await guardarEnPantalla(page)).toBe(200);
  await expect(page.getByText('Se guardó la encuesta.')).toBeVisible();
});

Entonces(exacto('La categoría se crea y queda elegida'), async ({ mundo }) => {
  const a = await andina(mundo);
  const categoria = await bd().categoriaEvaluacion.findFirstOrThrow({
    where: { empresa_id: a.empresa, nombre: 'Seguridad' },
  });
  const enc = await encuestaDe(a);
  expect(enc.preguntas[0]?.categoria_id).toBe(categoria.id);
  expect(enc.preguntas[0]?.categoria).toBe('Seguridad');
});

Entonces(
  exacto('Aparece en el resumen de categorías y en el promedio del dashboard'),
  async ({ page }) => {
    await expect(page.getByText('Seguridad · 1', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Dashboard' }).click();
    const panel = page.getByRole('region', { name: 'Promedio por categoría' });
    await expect(panel.getByRole('listitem').filter({ hasText: 'Seguridad' })).toContainText(
      '(1 pregunta)',
      { timeout: 15_000 },
    );
  },
);

// ── CP-ENC-03 · Un solo envío por trabajador y curso (RN-ENC-05) ─────────────

Dado(exacto('disparadores «al aprobar» y «al emitir certificado» activos'), async ({ mundo }) => {
  const a = await andina(mundo);
  const enc = await configurar(a, {
    disparadores: ['al_aprobar_examen', 'al_emitir_certificado'],
  });
  expect(enc.disparadores).toEqual(['al_aprobar_examen', 'al_emitir_certificado']);
});

Cuando(exacto('El trabajador aprueba y se emite el certificado'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = await prepararRendicion(await andina(mundo));
  const intento = await rendir(r, 10);
  expect(intento.resultado?.aprobado).toBe(true);
  expect(await bd().certificado.count({ where: { matricula_id: r.matricula } })).toBe(1);
  e.rendiciones = [r];
});

Entonces(exacto('Se crea un único envio_encuesta'), async ({ mundo }) => {
  const [r] = exigir(estado(mundo).rendiciones, 'la rendición');
  const { usuario, curso } = exigir(r, 'la rendición');
  await expect.poll(async () => (await enviosDe(usuario, curso)).length).toBe(1);
  const [envio] = await enviosDe(usuario, curso);
  // El primero de los dos que llegan juntos (RN-ENC-04).
  expect(envio?.disparador).toBe('al_aprobar_examen');
});

// ── CP-ENC-06 · Recordatorio único (RN-ENC-07) ───────────────────────────────

Dado(exacto('recordatorio a 3 días y sin respuesta'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const enc = await configurar(a, { recordatorio_dias: 3 });
  expect(enc.recordatorio_dias).toBe(3);
  const trabajador = await trabajadorDe(a.empresa, 'Rosa', 'Quispe');
  const curso = await cursoSimple(a.empresa, 'Trabajos en altura');
  // Enviado hace poco, a las 10:00 de Lima de un día fijo; vence a los 15 días.
  const enviado = new Date('2026-12-01T15:00:00Z');
  const envio = await bd().envioEncuesta.create({
    data: {
      encuesta_id: enc.id,
      usuario_id: trabajador,
      curso_id: curso,
      token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
      disparador: 'al_aprobar_examen',
      estado: 'enviado',
      enviado_en: enviado,
      expira_en: new Date(enviado.getTime() + 15 * DIA_MS),
    },
  });
  Object.assign(e, { trabajador, enviadoEn: enviado, envio: envio.id, recordatorios: [] });
});

const recordatoriosDe = (usuario: string) =>
  bd().envioMensaje.count({
    where: { usuario_id: usuario, plantilla: { clave: 'encuesta_recordatorio' } },
  });

Cuando(exacto('Pasan 3 y luego 6 días'), async ({ mundo, $testInfo }) => {
  // Cada corrida de la tarea levanta la aplicación (unos segundos).
  $testInfo.setTimeout($testInfo.timeout + 90_000);
  const e = estado(mundo);
  const a = await andina(mundo);
  const enviado = exigir(e.enviadoEn, 'el envío');
  const trabajador = exigir(e.trabajador, 'el trabajador');
  const recordatorios = exigir(e.recordatorios, 'los recordatorios');
  for (const dias of [2, 3, 6]) {
    await correrTareaEncuestas(
      [a.empresa],
      new Date(enviado.getTime() + dias * DIA_MS).toISOString(),
    );
    recordatorios.push(await recordatoriosDe(trabajador));
  }
});

Entonces(exacto('Se envía 1 recordatorio a los 3 días y ninguno más'), async ({ mundo }) => {
  const e = estado(mundo);
  // A los 2 días ninguno; a los 3, uno; a los 6, sigue uno.
  expect(e.recordatorios).toEqual([0, 1, 1]);
  const envio = await bd().envioEncuesta.findUniqueOrThrow({
    where: { id: exigir(e.envio, 'el envío') },
  });
  expect(envio.recordado_en?.toISOString()).toBe(
    new Date(exigir(e.enviadoEn, 'el envío').getTime() + 3 * DIA_MS).toISOString(),
  );
  expect(envio.estado).toBe('enviado');
});

// ── CP-ENC-07 · Promedio por categoría (RN-ENC-09) ───────────────────────────

Dado(exacto('Contenido con 2 preguntas: estrellas 4 y NPS 8'), async ({ mundo }) => {
  const a = await andina(mundo);
  const inicial = await encuestaDe(a);
  const contenido = idCategoria(inicial, 'Contenido');
  await configurar(a, {
    preguntas: [
      {
        texto: '¿Qué tan claro fue el contenido?',
        tipo_respuesta: 'estrellas',
        categoria_id: contenido,
      },
      {
        texto: '¿Recomendarías el contenido del curso?',
        tipo_respuesta: 'nps',
        categoria_id: contenido,
      },
    ],
  });
  const trabajador = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
  await respondida(a.empresa, trabajador, await cursoSimple(a.empresa, 'Uso de EPP'), (p) =>
    p.tipo_respuesta === 'estrellas' ? 4 : 8,
  );
});

Cuando(exacto('Abre el dashboard de encuestas'), async ({ page, mundo }) => {
  await abrirEncuestas(page, (await andina(mundo)).maria);
  await expect(page.getByRole('region', { name: 'Promedio por categoría' })).toBeVisible();
});

Entonces(
  exacto('Contenido = ((4/5 + 8/10)/2) × 5 = 4.0 / 5 y se indica «(2 preguntas)»'),
  async ({ page }) => {
    const fila = page
      .getByRole('region', { name: 'Promedio por categoría' })
      .getByRole('listitem')
      .filter({ hasText: 'Contenido' });
    await expect(fila).toContainText('(2 preguntas)');
    await expect(fila).toContainText('4.0 / 5');
  },
);

// ── CP-ENC-08 · WhatsApp sin consentimiento (RN-ENC-12, RN-NOT-01) ───────────

Dado(exacto('trabajador con acepta_whatsapp = false y con correo'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  await configurar(a, { canales: ['correo', 'whatsapp'], disparadores: ['al_aprobar_examen'] });
  const r = await prepararRendicion(a, { nombres: 'Carlos', paterno: 'Huamán' });
  await bd().usuario.update({
    where: { id: r.usuario },
    data: { celular: '+51987654321', acepta_whatsapp: false },
  });
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: r.usuario } });
  expect(u.email).not.toBeNull();
  e.rendiciones = [r];
});

Cuando(exacto('Se dispara la encuesta'), async ({ mundo, $testInfo }) => {
  $testInfo.setTimeout($testInfo.timeout + 30_000);
  const [r] = exigir(estado(mundo).rendiciones, 'la rendición');
  const rendicion = exigir(r, 'la rendición');
  expect((await rendir(rendicion, 10)).resultado?.aprobado).toBe(true);
  await expect
    .poll(async () => (await enviosDe(rendicion.usuario, rendicion.curso)).length)
    .toBe(1);
  // De noche el envío espera a las 07:00 (RN-NOT-02): la tarea lo corre a las 10:00 de Lima, también
  // con el reloj de las notificaciones, así el mensaje sale aunque la prueba corra de noche (#338).
  await correrTareaEncuestas([(await andina(mundo)).empresa], diurnoDeHoy());
  await expect
    .poll(async () => (await enviosDe(rendicion.usuario, rendicion.curso))[0]?.estado)
    .toBe('enviado');
});

Entonces(exacto('Se envía solo por correo'), async ({ mundo }) => {
  const [r] = exigir(estado(mundo).rendiciones, 'la rendición');
  const mensajes = await bd().envioMensaje.findMany({
    where: {
      usuario_id: exigir(r, 'la rendición').usuario,
      plantilla: { clave: 'encuesta_satisfaccion' },
    },
    select: { canal: true },
  });
  expect(mensajes.map((m) => m.canal)).toEqual(['correo']);
});

// ── CP-ENC-09 · Abrir informe PDF (RN-REP-01) ────────────────────────────────

Dado(exacto('Encuestas → Dashboard'), async ({ page, mundo }) => {
  const a = await andina(mundo);
  await configurar(a);
  const trabajador = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
  await respondida(a.empresa, trabajador, await cursoSimple(a.empresa, 'Uso de EPP'), (p) =>
    p.tipo_respuesta === 'nps' ? 9 : 4,
  );
  await abrirEncuestas(page, a.maria);
  await expect(page.getByRole('region', { name: 'Promedio por categoría' })).toBeVisible();
});

Cuando(exacto('Pulsa «⬇ Informe PDF»'), async ({ page, mundo }) => {
  // Al quedar listo, la pantalla lo abre en otra pestaña y deja el enlace «Abrir informe PDF».
  const ventana = page.waitForEvent('popup').catch(() => null);
  await page.getByRole('button', { name: /Informe PDF/ }).click();
  const enlace = page.getByRole('link', { name: 'Abrir informe PDF' });
  await expect(enlace).toBeVisible({ timeout: 30_000 });
  const href = exigir((await enlace.getAttribute('href')) ?? undefined, 'el enlace del informe');
  const r = await page.request.get(href);
  expect(r.status()).toBe(200);
  expect(r.headers()['content-type']).toContain('application/pdf');
  estado(mundo).pdf = new Uint8Array(await r.body());
  await (await ventana)?.close();
});

Entonces(
  exacto('Abre el informe con marca FeSeguros y «Plataforma operada por NOVIT Learning»'),
  async ({ mundo }) => {
    const pdf = exigir(estado(mundo).pdf, 'el PDF');
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
    const leido = await leerPdfCertificado(pdf);
    // El logo de FeSeguros es una imagen; el pie lo nombra en texto.
    expect(leido.imagenes).toBeGreaterThanOrEqual(1);
    const texto = await textoPdf(pdf);
    expect(texto).toContain('FeSeguros');
    expect(texto).toContain('Plataforma operada por NOVIT Learning');
  },
);

Entonces(exacto('Sección 3 con promedio por categoría de evaluación'), async ({ mundo }) => {
  const texto = await textoPdf(exigir(estado(mundo).pdf, 'el PDF'));
  expect(texto).toContain('3. Promedio por categoría de evaluación');
  expect(texto).toContain('Contenido');
});

// ── CP-ENC-10 · Cantidad de preguntas (RN-ENC-03) ────────────────────────────

Cuando(exacto('Guarda la encuesta sin preguntas'), async ({ page, mundo }) => {
  const e = estado(mundo);
  e.estados = [];
  while ((await page.getByRole('button', { name: 'Eliminar pregunta' }).count()) > 0) {
    await page.getByRole('button', { name: 'Eliminar pregunta' }).first().click();
  }
  e.estados.push(await guardarEnPantalla(page));
  await expect(page.getByText('La encuesta debe tener de 1 a 10 preguntas.').first()).toBeVisible();
});

Cuando(exacto('Guarda la encuesta con 11 preguntas'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const enc = await encuestaDe(a);
  const categoria = idCategoria(enc, 'Contenido');
  const once = Array.from({ length: 11 }, (_, i) => ({
    texto: `Pregunta número ${i + 1} de la encuesta`,
    tipo_respuesta: 'estrellas',
    categoria_id: categoria,
  }));
  const r = await guardarEncuesta(a, cuerpoDe(enc, { preguntas: once }));
  expect(JSON.stringify(r.cuerpo)).toContain('La encuesta debe tener de 1 a 10 preguntas.');
  exigir(e.estados, 'los estados').push(r.estado);
});

Cuando(exacto('Agrega la pregunta 7 y guarda'), async ({ page, mundo }) => {
  const e = estado(mundo);
  // La pantalla vuelve a la encuesta guardada (5 preguntas) y suma 2 ideas de un clic.
  await page.reload();
  await page.getByRole('button', { name: 'Configuración' }).click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(5);
  const ideas = page.getByRole('button', { name: /^\+ ¿/ });
  await ideas.first().click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(6);
  await expect(page.getByText(/Se recomiendan 6 como máximo/)).toBeHidden();
  await ideas.first().click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(7);
  e.avisoCon7 = await page
    .getByText(
      'Tienes 7 preguntas. Se recomiendan 6 como máximo: con más, menos trabajadores terminan la encuesta.',
    )
    .isVisible();
  expect(await guardarEnPantalla(page)).toBe(200);
  await expect(page.getByText('Se guardó la encuesta.')).toBeVisible();
});

Cuando(exacto('Guarda con 10 preguntas'), async ({ page }) => {
  const ideas = page.getByRole('button', { name: /^\+ ¿/ });
  await ideas.first().click();
  await ideas.first().click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(9);
  await page.getByRole('button', { name: '+ Agregar pregunta' }).click();
  await page.getByLabel('¿Qué quieres preguntar?').fill('¿El instructor resolvió tus dudas?');
  await page.getByRole('button', { name: 'Instructor', exact: true }).click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(10);
  expect(await guardarEnPantalla(page)).toBe(200);
  await expect(page.getByText('Se guardó la encuesta.')).toBeVisible();
});

Cuando(exacto('Abre la vista previa'), async ({ page }) => {
  await page.getByRole('button', { name: 'Previsualizar' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Así ve la encuesta el trabajador' }),
  ).toBeVisible();
});

Entonces(exacto('Con 0 y 11 responde 422'), ({ mundo }) => {
  expect(estado(mundo).estados).toEqual([422, 422]);
});

Entonces(
  exacto('Con 7 la pantalla avisa que se recomiendan 6 como máximo y permite guardar'),
  ({ mundo }) => {
    expect(estado(mundo).avisoCon7).toBe(true);
  },
);

Entonces(exacto('Con 10 se guarda'), async ({ mundo }) => {
  expect((await encuestaDe(await andina(mundo))).preguntas).toHaveLength(10);
});

Entonces(exacto('El comentario libre aparece siempre al final'), async ({ page }) => {
  const dialogo = page.getByRole('dialog', { name: 'Así ve la encuesta el trabajador' });
  await expect(dialogo.getByRole('listitem')).toHaveCount(10);
  const texto = await dialogo.innerText();
  const ultima = texto.indexOf('10. ¿El instructor resolvió tus dudas?');
  const comentario = texto.indexOf('¿Algo más que quieras contarnos?');
  expect(ultima).toBeGreaterThan(-1);
  expect(comentario).toBeGreaterThan(ultima);
});

// ── CP-ENC-11 · Cada disparador crea el envío (RN-ENC-04) ────────────────────

const DISPARADORES: readonly Disparador[] = [
  'al_terminar_curso',
  'al_aprobar_examen',
  'al_emitir_certificado',
];

async function contar(mundo: Mundo): Promise<void> {
  const e = estado(mundo);
  e.conteos ??= {};
  for (const x of exigir(e.empresas, 'las empresas')) {
    const r = exigir(x.rendicion, 'la rendición');
    (e.conteos[x.disparador] ??= []).push((await enviosDe(r.usuario, r.curso)).length);
  }
}

Dado(
  exacto('tres empresas, cada una con un solo disparador activo y distinto'),
  async ({ mundo }) => {
    const e = estado(mundo);
    e.empresas = [];
    for (const disparador of DISPARADORES) {
      const a = await crearAndina();
      await configurar(a, { disparadores: [disparador] });
      // Un curso con una lección de texto y el trabajador matriculado sin avance.
      const r = await prepararRendicion(a, { estado: 'en_curso', avance: 0 });
      const modulo = await bd().modulo.create({
        data: { curso_id: r.curso, titulo: 'Módulo 1', orden: 1 },
      });
      const leccion = await bd().leccion.create({
        data: {
          modulo_id: modulo.id,
          titulo: 'Lección 1',
          tipo: 'texto',
          duracion_min: 10,
          orden: 1,
          contenido_texto: 'Contenido de prueba.',
          permite_offline: false,
          hash_contenido: randomUUID().replaceAll('-', '').padEnd(64, '0'),
        },
      });
      e.empresas.push({ andina: a, disparador, rendicion: r, leccion: leccion.id });
    }
  },
);

Cuando(exacto('En cada empresa, un trabajador llega al 100 % de avance'), async ({ mundo }) => {
  for (const x of exigir(estado(mundo).empresas, 'las empresas')) {
    const r = exigir(x.rendicion, 'la rendición');
    const p = await api(
      'PUT',
      `/matriculas/${r.matricula}/lecciones/${exigir(x.leccion, 'la lección')}/progreso`,
      { token: await tokenDe(r.usuario), cuerpo: { al_final: true } },
    );
    expect(p.estado, JSON.stringify(p.cuerpo)).toBe(200);
    expect((await bd().matricula.findUniqueOrThrow({ where: { id: r.matricula } })).estado).toBe(
      'completado',
    );
  }
  await contar(mundo);
});

Cuando(exacto('Aprueba el examen'), { tags: '@CP-ENC-11' }, async ({ mundo }) => {
  for (const x of exigir(estado(mundo).empresas, 'las empresas')) {
    const r = exigir(x.rendicion, 'la rendición');
    expect((await rendir(r, 10)).resultado?.aprobado).toBe(true);
  }
  await contar(mundo);
});

Cuando(exacto('Se emite su certificado'), { tags: '@CP-ENC-11' }, async ({ mundo }) => {
  // Se emite al aprobar, en la misma transacción (HU-T08).
  for (const x of exigir(estado(mundo).empresas, 'las empresas')) {
    const r = exigir(x.rendicion, 'la rendición');
    expect(await bd().certificado.count({ where: { matricula_id: r.matricula } })).toBe(1);
  }
  await contar(mundo);
});

Entonces(exacto('En la primera, el envío se crea al llegar al 100 %'), ({ mundo }) => {
  expect(estado(mundo).conteos?.al_terminar_curso).toEqual([1, 1, 1]);
});

Entonces(exacto('En la segunda, al aprobar'), ({ mundo }) => {
  expect(estado(mundo).conteos?.al_aprobar_examen).toEqual([0, 1, 1]);
});

Entonces(exacto('En la tercera, al emitirse el certificado'), ({ mundo }) => {
  // El certificado se emite junto con la aprobación: el envío ya está tras aprobar.
  expect(estado(mundo).conteos?.al_emitir_certificado).toEqual([0, 1, 1]);
});

Entonces(exacto('envio_encuesta.disparador guarda el que corresponde'), async ({ mundo }) => {
  for (const x of exigir(estado(mundo).empresas, 'las empresas')) {
    const r = exigir(x.rendicion, 'la rendición');
    expect((await enviosDe(r.usuario, r.curso)).map((v) => v.disparador)).toEqual([x.disparador]);
  }
});

// ── CP-ENC-12 · Cálculo del NPS (RN-ENC-10) ──────────────────────────────────

Dado(
  exacto('una pregunta NPS con 10 respuestas: 10, 10, 9, 9, 9, 8, 8, 7, 6 y 0'),
  async ({ mundo }) => {
    const a = await andina(mundo);
    const inicial = await encuestaDe(a);
    await configurar(a, {
      preguntas: [
        {
          texto: '¿Qué tan claro fue el contenido?',
          tipo_respuesta: 'estrellas',
          categoria_id: idCategoria(inicial, 'Contenido'),
        },
        {
          texto: '¿Cómo te sentiste con la plataforma?',
          tipo_respuesta: 'caritas',
          categoria_id: idCategoria(inicial, 'Plataforma'),
        },
        {
          texto: '¿Recomendarías este curso a un compañero?',
          tipo_respuesta: 'nps',
          categoria_id: idCategoria(inicial, 'Satisfacción general'),
        },
      ],
    });
    const trabajador = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
    for (const [i, valor] of [10, 10, 9, 9, 9, 8, 8, 7, 6, 0].entries()) {
      // Estrellas y caritas con valores que, si contaran, cambiarían el NPS.
      await respondida(
        a.empresa,
        trabajador,
        await cursoSimple(a.empresa, `Curso ${i + 1}`),
        (p) => (p.tipo_respuesta === 'nps' ? valor : 1),
      );
    }
  },
);

Entonces(exacto('NPS = 50 % promotores − 20 % detractores = 30'), async ({ page }) => {
  const nps = page.getByRole('region', { name: 'NPS · Satisfacción global' });
  await expect(nps).toContainText('+30');
  await expect(nps).toContainText('50 % Promotores');
  await expect(nps).toContainText('30 % Pasivos');
  await expect(nps).toContainText('20 % Detractores');
});

Entonces(exacto('Las respuestas de estrellas y caritas no cambian el NPS'), async ({ mundo }) => {
  const r = await api('GET', '/encuestas/resultados', {
    token: await tokenDe((await andina(mundo)).maria),
  });
  const res = r.cuerpo as unknown as ResultadosApi;
  expect(res.nps).toMatchObject({ nps: 30, total: 10 });
});

// ── CP-ENC-13 · Privacidad de las respuestas (RN-ENC-11, decisión #58) ───────

const COMENTARIO = 'El instructor explicó muy bien el uso del arnés.';

Dado(exacto('Juan Quispe respondió una encuesta con un comentario'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  await configurar(a);
  const juan = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
  await respondida(
    a.empresa,
    juan,
    await cursoSimple(a.empresa, 'Trabajos en altura'),
    (p) => (p.tipo_respuesta === 'nps' ? 10 : 5),
    COMENTARIO,
  );
  e.juan = juan;
  e.trabajador = await trabajadorDe(a.empresa, 'Rosa', 'Mamani');
  e.otra = await crearAndina();
  await configurar(e.otra);
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } });
  const valeria = await crearUsuario(a.empresa, {
    nombres: 'Valeria',
    paterno: 'Rojas',
    email: correoUnico('valeria'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_aseguradora' }],
  });
  await bd().usuario.update({
    where: { id: valeria },
    data: { empresa_id: null, sede_id: null, aseguradora_id },
  });
  e.aseguradora = valeria;
  e.respuestas = {};
});

Cuando(exacto('Otro trabajador llama a GET /v1/encuestas/resultados'), async ({ mundo }) => {
  const e = estado(mundo);
  exigir(e.respuestas, 'las respuestas').trabajador = await api('GET', '/encuestas/resultados', {
    token: await tokenDe(exigir(e.trabajador, 'el trabajador')),
  });
});

Cuando(exacto('El admin de Empresa Andina abre los resultados'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  await abrirEncuestas(page, a.maria);
  await expect(page.getByRole('region', { name: 'Comentarios recientes' })).toBeVisible();
  exigir(e.respuestas, 'las respuestas').maria = await api('GET', '/encuestas/resultados', {
    token: await tokenDe(a.maria),
  });
});

Cuando(exacto('El admin de otra empresa abre los suyos'), async ({ mundo }) => {
  const e = estado(mundo);
  const otra = exigir(e.otra, 'la otra empresa');
  const respuestas = exigir(e.respuestas, 'las respuestas');
  const token = await tokenDe(otra.maria);
  respuestas.otra = await api('GET', '/encuestas/resultados', { token });
  respuestas.otraPideAndina = await api(
    'GET',
    `/encuestas/resultados?empresa_id=${(await andina(mundo)).empresa}`,
    { token },
  );
});

Cuando(
  exacto('El admin de aseguradora abre los resultados y genera el informe'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const valeria = exigir(e.aseguradora, 'el admin de aseguradora');
    exigir(e.respuestas, 'las respuestas').aseguradora = await api(
      'GET',
      `/encuestas/resultados?empresa_id=${a.empresa}`,
      { token: await tokenDe(valeria) },
    );
    e.pdf = await informePorApi(valeria, a.empresa);
  },
);

Entonces(exacto('El trabajador recibe 403'), { tags: '@CP-ENC-13' }, ({ mundo }) => {
  expect(estado(mundo).respuestas?.trabajador?.estado).toBe(403);
});

Entonces(
  exacto('El admin de Empresa Andina ve el comentario firmado «Juan Q.»'),
  async ({ page, mundo }) => {
    const panel = page.getByRole('region', { name: 'Comentarios recientes' });
    await expect(panel).toContainText(COMENTARIO);
    await expect(panel).toContainText('Juan Q.');
    await expect(panel).not.toContainText('Quispe');
    const r = exigir(estado(mundo).respuestas?.maria, 'la respuesta de María');
    expect(r.estado).toBe(200);
    expect((r.cuerpo as unknown as ResultadosApi).comentarios).toContainEqual(
      expect.objectContaining({ texto: COMENTARIO, autor: 'Juan Q.' }),
    );
  },
);

Entonces(exacto('El admin de la otra empresa no ve nada de Empresa Andina'), ({ mundo }) => {
  const r = exigir(estado(mundo).respuestas, 'las respuestas');
  expect(r.otra?.estado).toBe(200);
  const texto = JSON.stringify(r.otra?.cuerpo);
  expect(texto).not.toContain('arnés');
  expect(texto).not.toContain('Juan');
  expect((r.otra?.cuerpo as unknown as ResultadosApi).nps.total).toBe(0);
  expect(r.otraPideAndina?.estado).toBe(404);
});

Entonces(
  exacto(
    'El admin de aseguradora ve promedios, NPS e informe, sin comentarios ni respuestas individuales, tampoco en la respuesta de la API',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = exigir(e.respuestas?.aseguradora, 'la respuesta de la aseguradora');
    expect(r.estado).toBe(200);
    const res = r.cuerpo as unknown as ResultadosApi;
    expect(res.nps.nps).toBe(100);
    expect(res.satisfaccion).toBe(5);
    expect(res.categorias.some((c) => c.promedio !== null)).toBe(true);
    expect(res.comentarios).toBeNull();
    expect(JSON.stringify(res)).not.toContain('arnés');
    expect(JSON.stringify(res)).not.toContain('Juan');
    const texto = await textoPdf(exigir(e.pdf, 'el informe'));
    expect(texto).toContain('3. Promedio por categoría de evaluación');
    expect(texto).not.toContain('arnés');
    expect(texto).not.toContain('Juan Q.');
    expect(texto).not.toContain('5. Comentarios');
  },
);

// ── CP-ENC-14 · No se elimina una categoría con preguntas (RN-ENC-02) ────────

Dado(
  exacto('la categoría «Instructor» con 1 pregunta y la categoría «Seguridad» sin preguntas'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const enc = await encuestaDe(a);
    expect(enc.preguntas.filter((p) => p.categoria === 'Instructor')).toHaveLength(1);
    const token = await tokenDe(a.maria);
    const creada = await api('POST', '/encuestas/categorias', {
      token,
      cuerpo: { nombre: 'Seguridad' },
    });
    expect(creada.estado, JSON.stringify(creada.cuerpo)).toBe(201);
    e.respuestas = {};
  },
);

const categoriaDe = async (empresa: string, nombre: string) =>
  bd().categoriaEvaluacion.findFirst({ where: { empresa_id: empresa, nombre } });

Cuando(exacto('María elimina «Instructor» y luego «Seguridad»'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const token = await tokenDe(a.maria);
  const respuestas = exigir(e.respuestas, 'las respuestas');
  for (const nombre of ['Instructor', 'Seguridad']) {
    const c = exigir((await categoriaDe(a.empresa, nombre)) ?? undefined, nombre);
    respuestas[nombre] = await api('DELETE', `/encuestas/categorias/${c.id}`, { token });
  }
});

Cuando(exacto('Crea la categoría «instructor» en minúsculas'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  exigir(e.respuestas, 'las respuestas').instructor = await api('POST', '/encuestas/categorias', {
    token: await tokenDe(a.maria),
    cuerpo: { nombre: 'instructor' },
  });
});

Entonces(exacto('Eliminar «Instructor» responde 409 y no cambia nada'), async ({ mundo }) => {
  const r = exigir(estado(mundo).respuestas?.Instructor, 'la respuesta');
  expect(r.estado).toBe(409);
  expect(JSON.stringify(r.cuerpo)).toContain(
    'La categoría tiene preguntas asignadas: cámbialas de categoría antes de eliminarla.',
  );
  const a = await andina(mundo);
  expect(await categoriaDe(a.empresa, 'Instructor')).not.toBeNull();
  expect((await encuestaDe(a)).preguntas.filter((p) => p.categoria === 'Instructor')).toHaveLength(
    1,
  );
});

Entonces(exacto('«Seguridad» se elimina'), async ({ mundo }) => {
  expect(estado(mundo).respuestas?.Seguridad?.estado).toBe(204);
  expect(await categoriaDe((await andina(mundo)).empresa, 'Seguridad')).toBeNull();
});

Entonces(exacto('Crear «instructor» responde 409 porque ya existe'), ({ mundo }) => {
  const r = exigir(estado(mundo).respuestas?.instructor, 'la respuesta');
  expect(r.estado).toBe(409);
  expect(JSON.stringify(r.cuerpo)).toContain('Ya existe la categoría «Instructor».');
});

// ── CP-ENC-15 · Editar la encuesta con respuestas (RN-ENC-03, P-115) ─────────

Dado(
  exacto('la encuesta de Andina con 10 respuestas y satisfacción 4.5 sobre 5'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const enc = await configurar(a);
    // 4 de estrellas (5, 4, 5, 4) y la de 0 a 10 en 9: cada respuesta da 0.9 → 4.5 sobre 5.
    const trabajador = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
    for (let i = 0; i < 10; i++) {
      await respondida(
        a.empresa,
        trabajador,
        await cursoSimple(a.empresa, `Curso ${i + 1}`),
        (p) => (p.tipo_respuesta === 'nps' ? 9 : p.orden % 2 === 1 ? 5 : 4),
      );
    }
    // Un envío creado antes del cambio, aún sin responder.
    const pendiente = await bd().envioEncuesta.create({
      data: {
        encuesta_id: enc.id,
        usuario_id: await trabajadorDe(a.empresa, 'Rosa', 'Mamani'),
        curso_id: await cursoSimple(a.empresa, 'Orden y limpieza'),
        token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: 'enviado',
        enviado_en: new Date(),
        expira_en: new Date(Date.now() + 15 * DIA_MS),
      },
    });
    const r = await api('GET', '/encuestas/resultados', { token: await tokenDe(a.maria) });
    expect((r.cuerpo as unknown as ResultadosApi).satisfaccion).toBe(4.5);
    e.encuestaVieja = enc.id;
    e.envioViejo = pendiente.id;
  },
);

Cuando(exacto('María cambia el texto de una pregunta y borra otra'), async ({ page, mundo }) => {
  await abrirConfiguracion(page, (await andina(mundo)).maria);
  await page.getByRole('button', { name: 'Editar' }).first().click();
  await page.getByLabel('¿Qué quieres preguntar?').fill('¿Qué tan claro fue todo el contenido?');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: 'Eliminar pregunta' }).nth(1).click();
  await expect(page.getByRole('heading', { level: 4 })).toHaveCount(4);
  expect(await guardarEnPantalla(page)).toBe(200);
  await expect(
    page.getByText('Se guardó como una versión nueva: las respuestas anteriores se conservan.'),
  ).toBeVisible();
});

Entonces(
  exacto('Se crea una versión nueva de la encuesta y la anterior queda inactiva'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const versiones = await bd().encuesta.findMany({
      where: { empresa_id: a.empresa },
      include: { preguntas: true },
      orderBy: { creado_en: 'asc' },
    });
    expect(versiones).toHaveLength(2);
    const [vieja, nueva] = versiones;
    expect(vieja?.id).toBe(e.encuestaVieja);
    expect(vieja?.activa).toBe(false);
    expect(vieja?.preguntas).toHaveLength(5);
    expect(nueva?.activa).toBe(true);
    expect(nueva?.preguntas).toHaveLength(4);
    expect(nueva?.preguntas.map((p) => p.texto)).toContain('¿Qué tan claro fue todo el contenido?');
  },
);

Entonces(
  exacto('El dashboard sigue mostrando 4.5 para las 10 respuestas anteriores'),
  async ({ page }) => {
    await page.getByRole('button', { name: 'Dashboard' }).click();
    await expect(page.getByRole('region', { name: 'Satisfacción promedio' })).toContainText(
      '4.5/5',
    );
    await expect(page.getByRole('region', { name: 'Tasa de respuesta' })).toContainText(
      '10 de 11 encuestas',
    );
  },
);

Entonces(
  exacto('Un envío creado antes del cambio se responde con las preguntas con que se creó'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const envio = await bd().envioEncuesta.findUniqueOrThrow({
      where: { id: exigir(e.envioViejo, 'el envío') },
      include: { encuesta: { include: { preguntas: { orderBy: { orden: 'asc' } } } } },
    });
    expect(envio.encuesta_id).toBe(e.encuestaVieja);
    expect(envio.encuesta.preguntas).toHaveLength(5);
    expect(envio.encuesta.preguntas[0]?.texto).toBe(
      '¿Qué tan claro y útil fue el contenido del curso?',
    );
  },
);

// ── CP-ENC-16 · Una encuesta inactiva no crea envíos (P-115) ─────────────────

Dado(exacto('una empresa nueva con su encuesta inicial inactiva'), async ({ mundo }) => {
  const enc = await encuestaDe(await andina(mundo));
  expect(enc.activa).toBe(false);
  expect(enc.disparadores).toEqual(['al_aprobar_examen']);
  estado(mundo).rendiciones = [];
});

Cuando(exacto('Un trabajador aprueba un curso'), async ({ mundo }) => {
  const r = await prepararRendicion(await andina(mundo), { nombres: 'Juan', paterno: 'Pérez' });
  expect((await rendir(r, 10)).resultado?.aprobado).toBe(true);
  exigir(estado(mundo).rendiciones, 'las rendiciones').push(r);
});

Cuando(exacto('El admin activa la encuesta y otro trabajador aprueba'), async ({ page, mundo }) => {
  const a = await andina(mundo);
  await abrirConfiguracion(page, a.maria);
  await page.getByRole('switch', { name: 'Encuesta activa' }).check();
  expect(await guardarEnPantalla(page)).toBe(200);
  await expect(page.getByText('Se guardó la encuesta.')).toBeVisible();
  expect((await encuestaDe(a)).activa).toBe(true);
  const r = await prepararRendicion(a, { nombres: 'Rosa', paterno: 'Mamani' });
  expect((await rendir(r, 10)).resultado?.aprobado).toBe(true);
  exigir(estado(mundo).rendiciones, 'las rendiciones').push(r);
});

Entonces(exacto('El primero no recibe encuesta'), async ({ mundo }) => {
  const [primero] = exigir(estado(mundo).rendiciones, 'las rendiciones');
  expect(await enviosDe(exigir(primero, 'el primero').usuario)).toHaveLength(0);
});

Entonces(exacto('El segundo sí'), async ({ mundo }) => {
  const [, segundo] = exigir(estado(mundo).rendiciones, 'las rendiciones');
  const s = exigir(segundo, 'el segundo');
  await expect.poll(async () => (await enviosDe(s.usuario, s.curso)).length).toBe(1);
});

// ── CP-ENC-17 · Resumen por WhatsApp sin datos privados (RN-ENC-11, P-116) ───

Dado(
  exacto('el dashboard de Encuestas de Andina con comentarios de trabajadores'),
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    await configurar(a);
    const juan = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
    await respondida(
      a.empresa,
      juan,
      await cursoSimple(a.empresa, 'Trabajos en altura'),
      (p) => (p.tipo_respuesta === 'nps' ? 10 : 5),
      COMENTARIO,
    );
    // Un envío sin responder: la tasa de respuesta es 50 %.
    await bd().envioEncuesta.create({
      data: {
        encuesta_id: (await encuestaDe(a)).id,
        usuario_id: await trabajadorDe(a.empresa, 'Rosa', 'Mamani'),
        curso_id: await cursoSimple(a.empresa, 'Orden y limpieza'),
        token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: 'enviado',
        enviado_en: new Date(),
        expira_en: new Date(Date.now() + 15 * DIA_MS),
      },
    });
    await abrirEncuestas(page, a.maria);
    await expect(page.getByRole('region', { name: 'Comentarios recientes' })).toContainText(
      COMENTARIO,
    );
    e.whatsappAntes = await bd().envioMensaje.count({
      where: { empresa_id: a.empresa },
    });
  },
);

Cuando(exacto('María pulsa «💬 Enviar por WhatsApp»'), async ({ page, mundo }) => {
  // wa.me es externo: la prueba no sale a internet y solo mira a dónde abre.
  await page
    .context()
    .route('https://wa.me/**', (r) =>
      r.fulfill({ status: 200, contentType: 'text/html', body: '<p>WhatsApp</p>' }),
    );
  const ventana = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Enviar por WhatsApp' }).click();
  const popup = await ventana;
  estado(mundo).urlWhatsapp = popup.url();
  await popup.close();
});

const textoWhatsapp = (mundo: Mundo): string => {
  const url = exigir(estado(mundo).urlWhatsapp, 'la URL de WhatsApp');
  expect(url.startsWith('https://wa.me/?text=')).toBe(true);
  return new URL(url).searchParams.get('text') ?? '';
};

Entonces(
  exacto('Se abre WhatsApp con el NPS, la satisfacción y la tasa de respuesta del periodo'),
  ({ mundo }) => {
    const texto = textoWhatsapp(mundo);
    expect(texto).toContain('Empresa Andina S.A.C.');
    expect(texto).toContain('NPS +100');
    expect(texto).toContain('Satisfacción 5.0/5');
    expect(texto).toContain('50 % de respuesta');
  },
);

Entonces(exacto('El texto no lleva comentarios, nombres ni enlaces públicos'), ({ mundo }) => {
  const texto = textoWhatsapp(mundo);
  expect(texto).not.toContain('arnés');
  expect(texto).not.toContain('Juan');
  expect(texto).not.toContain('Quispe');
  expect(texto).not.toMatch(/https?:\/\//);
});

Entonces(exacto('La plataforma no registra ningún envío de WhatsApp'), async ({ mundo }) => {
  const a = await andina(mundo);
  expect(
    await bd().envioMensaje.count({
      where: { empresa_id: a.empresa },
    }),
  ).toBe(estado(mundo).whatsappAntes);
});

// ═══ HU-T07 · Encuesta de satisfacción, lado trabajador (#84) ═══════════════
// RN-ENC-05, RN-ENC-06, RN-ENC-08 y RN-ENC-11, con P-114 (#213) y P-148 (#294).

interface Trabajador84 {
  andina: Andina;
  juan: string;
  curso: string;
  envio: string;
  /** Ruta del enlace personal: /e/{token}. */
  enlace?: string;
  vioEncuesta?: boolean;
  estados?: number[];
  estadoTrasErrores?: string;
  ajeno?: number;
  comentario?: string;
}

const t07 = (mundo: Mundo): Trabajador84 =>
  exigir(mundo.trabajador84 as Trabajador84 | undefined, 'el envío de HU-T07');

/** Un envío de Juan con su token, escrito como lo deja el JOB al enviarlo (RN-ENC-06). */
async function envioConToken(
  a: Andina,
  juan: string,
  curso: string,
  enviado: Date,
): Promise<{ id: string; token: string }> {
  const enc = await bd().encuesta.findFirstOrThrow({
    where: { empresa_id: a.empresa, activa: true },
  });
  const token = randomBytes(32).toString('base64url');
  const envio = await bd().envioEncuesta.create({
    data: {
      encuesta_id: enc.id,
      usuario_id: juan,
      curso_id: curso,
      token_hash: createHash('sha256').update(token).digest('hex'),
      disparador: 'al_aprobar_examen',
      estado: 'enviado',
      enviado_en: enviado,
      expira_en: new Date(enviado.getTime() + 15 * DIA_MS),
    },
  });
  return { id: envio.id, token };
}

/** Elige la última opción de cada pregunta (5 estrellas, 😀 o 10) y pulsa «Enviar encuesta →». */
async function responderEnPantalla(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: '¿Qué te pareció el curso?' })).toBeVisible();
  const grupos = page.getByRole('group');
  const n = await grupos.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    // Como el trabajador: toca la estrella, la carita o el número visible (la etiqueta del radio).
    const grupo = grupos.nth(i);
    await grupo.locator('label').last().click();
    await expect(grupo.getByRole('radio').last()).toBeChecked();
  }
  await expect(page.getByText(`${n} de ${n} respondidas`)).toBeVisible();
  await page.getByRole('button', { name: 'Enviar encuesta →' }).click();
  await expect(page.getByRole('heading', { name: '¡Gracias por tu opinión!' })).toBeVisible();
}

const enviosDeJuan = (e: Trabajador84) =>
  bd().envioEncuesta.findUniqueOrThrow({ where: { id: e.envio }, include: { respuesta: true } });

// ── CP-ENC-04 · Responder por enlace sin contraseña ─────────────────────────

Dado(exacto('un envío por WhatsApp'), async ({ mundo, integraciones, $testInfo }) => {
  expect(integraciones).toBe('bloqueadas');
  $testInfo.setTimeout($testInfo.timeout + 90_000);
  await conectarWhatsappEnBase();
  await bd().plantillaMensaje.update({
    where: { clave_canal: { clave: 'encuesta_satisfaccion', canal: 'whatsapp' } },
    data: { activa: true, meta_template: 'novit_encuesta_satisfaccion' },
  });
  const a = await crearAndina();
  await configurar(a, { canales: ['whatsapp'], disparadores: ['al_aprobar_examen'] });
  const r = await prepararRendicion(a, {
    titulo: 'Uso correcto de EPP',
    nombres: 'Juan',
    paterno: 'Quispe',
  });
  await bd().usuario.update({
    where: { id: r.usuario },
    data: {
      celular: `9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      acepta_whatsapp: true,
      fecha_aceptacion_whatsapp: new Date(),
      whatsapp_registrado_por: a.maria,
    },
  });
  expect((await rendir(r, 10)).resultado?.aprobado).toBe(true);
  await expect.poll(async () => (await enviosDe(r.usuario, r.curso)).length).toBe(1);
  // De noche el envío espera a las 07:00 (RN-NOT-02): la tarea lo corre a las 10:00 de Lima, también
  // con el reloj de las notificaciones, así el mensaje sale aunque la prueba corra de noche (#338).
  await correrTareaEncuestas([a.empresa], diurnoDeHoy());
  const [envio] = await enviosDe(r.usuario, r.curso);
  expect(envio?.estado).toBe('enviado');
  const wa = await bd().envioMensaje.findFirstOrThrow({
    where: {
      usuario_id: r.usuario,
      canal: 'whatsapp',
      plantilla: { clave: 'encuesta_satisfaccion' },
    },
  });
  const mensaje = await readFile(join(CARPETA_WHATSAPP, `${wa.proveedor_id ?? ''}.json`), 'utf8');
  const enlace = /\/e\/[A-Za-z0-9_-]{43}/.exec(mensaje)?.[0];
  expect(enlace, mensaje).toBeDefined();
  mundo.trabajador84 = {
    andina: a,
    juan: r.usuario,
    curso: r.curso,
    envio: exigir(envio, 'el envío').id,
    enlace,
  } satisfies Trabajador84;
});

Cuando(exacto('Abre el enlace en el celular'), async ({ page, mundo }) => {
  const e = t07(mundo);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(exigir(e.enlace, 'el enlace'));
  await expect(page.getByRole('heading', { name: '¿Qué te pareció el curso?' })).toBeVisible();
  // Sin iniciar sesión: sigue en el enlace, sin pasar por /ingresar.
  expect(new URL(page.url()).pathname).toBe(e.enlace);
  e.vioEncuesta = true;
  // Funciona en 360 px: nada se sale de la pantalla.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

Cuando(exacto('Responde todas las preguntas y envía'), async ({ page }) => {
  await responderEnPantalla(page);
});

Entonces(exacto('Ve la encuesta sin iniciar sesión'), async ({ page, mundo }) => {
  expect(t07(mundo).vioEncuesta).toBe(true);
  const cookies = await page.context().cookies();
  expect(cookies.filter((c) => c.path.startsWith('/v1/auth'))).toEqual([]);
});

Entonces(exacto('Estado respondido'), async ({ mundo }) => {
  const envio = await enviosDeJuan(t07(mundo));
  expect(envio.estado).toBe('respondido');
  expect(envio.respuesta?.canal_respuesta).toBe('enlace');
});

Entonces(
  exacto('Al reabrir el enlace: «Esta encuesta ya fue respondida»'),
  async ({ page, mundo }) => {
    await page.goto(exigir(t07(mundo).enlace, 'el enlace'));
    await expect(
      page.getByRole('heading', { name: 'Esta encuesta ya fue respondida.' }),
    ).toBeVisible();
  },
);

// ── CP-ENC-05 · Enlace vencido ──────────────────────────────────────────────

Dado(exacto('un envío de hace 16 días'), async ({ mundo }) => {
  const a = await crearAndina();
  await configurar(a);
  const juan = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
  const curso = await cursoSimple(a.empresa, 'Uso de EPP');
  const { id, token } = await envioConToken(a, juan, curso, new Date(Date.now() - 16 * DIA_MS));
  mundo.trabajador84 = {
    andina: a,
    juan,
    curso,
    envio: id,
    enlace: `/e/${token}`,
  } satisfies Trabajador84;
});

Cuando(exacto('Abre el enlace'), async ({ page, mundo }) => {
  const e = t07(mundo);
  const enlace = exigir(e.enlace, 'el enlace');
  e.estados = [(await api('GET', enlace)).estado];
  await page.goto(enlace);
});

Entonces(exacto('Pantalla «Este enlace venció» (410)'), async ({ page, mundo }) => {
  const e = t07(mundo);
  await expect(page.getByRole('heading', { name: 'Este enlace venció.' })).toBeVisible();
  expect(e.estados).toEqual([410]);
  expect((await enviosDeJuan(e)).estado).toBe('vencido');
});

// ── CP-ENC-18 · Responder la encuesta dentro de la plataforma (P-114) ───────

Dado(
  exacto(
    'Juan Quispe aprueba EPP a las 22:00 y su envío de encuesta queda programado para las 07:00',
  ),
  async ({ mundo }) => {
    const a = await crearAndina();
    // La API de la e2e corre con el reloj real: aprueba con la encuesta aún inactiva y el envío se
    // escribe como lo deja `disparar` a las 22:00 (programado). El caso exacto a las 22:00 lo
    // cubre la prueba de integración de la API.
    const r = await prepararRendicion(a, {
      titulo: 'Uso correcto de EPP',
      nombres: 'Juan',
      paterno: 'Quispe',
    });
    expect((await rendir(r, 10)).resultado?.aprobado).toBe(true);
    const enc = await configurar(a, { canales: ['correo'], recordatorio_dias: 3 });
    const noche = new Date(`${diurnoDeHoy().slice(0, 10)}T03:00:00Z`);
    const envio = await bd().envioEncuesta.create({
      data: {
        encuesta_id: enc.id,
        usuario_id: r.usuario,
        curso_id: r.curso,
        token_hash: createHash('sha256').update(randomBytes(32)).digest('hex'),
        disparador: 'al_aprobar_examen',
        estado: 'programado',
        expira_en: new Date(noche.getTime() + 15 * DIA_MS),
      },
    });
    mundo.trabajador84 = {
      andina: a,
      juan: r.usuario,
      curso: r.curso,
      envio: envio.id,
    } satisfies Trabajador84;
  },
);

Cuando(
  exacto('Pulsa «Responder encuesta del curso (1 min)» y responde todas las preguntas'),
  async ({ page, mundo }) => {
    test.setTimeout(90_000);
    const e = t07(mundo);
    await iniciarSesionEnNavegador(page, e.juan);
    // Antes de responder, el aviso está en Mis certificados.
    await page.goto('/certificados');
    await expect(page.getByRole('list', { name: 'Encuestas pendientes' })).toBeVisible();
    await page.goto(`/cursos/${e.curso}/evaluacion`);
    await page.getByRole('link', { name: 'Responder encuesta del curso (1 min)' }).click();
    await expect(page).toHaveURL(new RegExp(`/encuestas/${e.envio}$`));
    await responderEnPantalla(page);
  },
);

Entonces(
  exacto('La respuesta queda con canal plataforma y el envío pasa a respondido'),
  async ({ mundo }) => {
    const envio = await enviosDeJuan(t07(mundo));
    expect(envio.estado).toBe('respondido');
    expect(envio.respuesta?.canal_respuesta).toBe('plataforma');
  },
);

Entonces(
  exacto('A las 07:00 no sale el correo ni, después, el recordatorio'),
  async ({ mundo, $testInfo }) => {
    $testInfo.setTimeout($testInfo.timeout + 90_000);
    const e = t07(mundo);
    const hoy = diurnoDeHoy().slice(0, 10);
    // Las 07:00 de Lima del día siguiente a las 22:00 y, después, el día del recordatorio.
    const siete = new Date(`${hoy}T12:00:00Z`);
    await correrTareaEncuestas([e.andina.empresa], siete.toISOString());
    await correrTareaEncuestas(
      [e.andina.empresa],
      new Date(siete.getTime() + 4 * DIA_MS + 3 * 3_600_000).toISOString(),
    );
    expect(
      await bd().envioMensaje.count({
        where: {
          usuario_id: e.juan,
          plantilla: { clave: { in: ['encuesta_satisfaccion', 'encuesta_recordatorio'] } },
        },
      }),
    ).toBe(0);
    expect(await enviosDeJuan(e)).toMatchObject({
      estado: 'respondido',
      enviado_en: null,
      recordado_en: null,
    });
  },
);

Entonces(exacto('El aviso desaparece de Mis certificados'), async ({ page }) => {
  await page.goto('/certificados');
  await expect(page.getByText('Tus certificados son verificables públicamente')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Encuestas pendientes' })).toHaveCount(0);
});

Entonces(
  exacto('GET /v1/me/encuestas/{envio_id} de otro trabajador responde 404'),
  async ({ mundo }) => {
    const e = t07(mundo);
    const otro = await trabajadorDe(e.andina.empresa, 'Rosa', 'Huamán');
    const r = await api('GET', `/me/encuestas/${e.envio}`, { token: await tokenDe(otro) });
    expect(r.estado).toBe(404);
  },
);

// ── CP-ENC-19 · Respuestas incompletas o fuera de rango (RN-ENC-08) ─────────

interface PreguntaEnlace {
  id: string;
  tipo_respuesta: 'estrellas' | 'caritas' | 'nps';
}

async function enviarPorEnlace(
  mundo: Mundo,
  valores: Partial<Record<PreguntaEnlace['tipo_respuesta'], number>>,
  comentario?: string,
): Promise<void> {
  const e = t07(mundo);
  const enlace = exigir(e.enlace, 'el enlace');
  const enc = await bd().envioEncuesta.findUniqueOrThrow({
    where: { id: e.envio },
    select: { encuesta: { select: { preguntas: { select: { id: true, tipo_respuesta: true } } } } },
  });
  const respuestas = (enc.encuesta.preguntas as PreguntaEnlace[])
    .filter((p) => valores[p.tipo_respuesta] !== undefined)
    .map((p) => ({ pregunta_id: p.id, valor: valores[p.tipo_respuesta] }));
  const r = await api('POST', enlace, {
    cuerpo: { respuestas, ...(comentario === undefined ? {} : { comentario }) },
  });
  (e.estados ??= []).push(r.estado);
}

Dado(
  exacto('un enlace de encuesta vigente con una pregunta de estrellas, una de caritas y una NPS'),
  async ({ mundo }) => {
    const a = await crearAndina();
    const inicial = await encuestaDe(a);
    await configurar(a, {
      preguntas: [
        {
          texto: '¿Qué tan claro fue el contenido?',
          tipo_respuesta: 'estrellas',
          categoria_id: idCategoria(inicial, 'Contenido'),
        },
        {
          texto: '¿Cómo te sentiste con la plataforma?',
          tipo_respuesta: 'caritas',
          categoria_id: idCategoria(inicial, 'Plataforma'),
        },
        {
          texto: '¿Recomendarías este curso a un compañero?',
          tipo_respuesta: 'nps',
          categoria_id: idCategoria(inicial, 'Satisfacción general'),
        },
      ],
    });
    const juan = await trabajadorDe(a.empresa, 'Juan', 'Quispe');
    const curso = await cursoSimple(a.empresa, 'Uso de EPP');
    const { id, token } = await envioConToken(a, juan, curso, new Date());
    mundo.trabajador84 = {
      andina: a,
      juan,
      curso,
      envio: id,
      enlace: `/e/${token}`,
    } satisfies Trabajador84;
  },
);

Cuando(exacto('Envía estrellas 6, caritas 0, NPS 11'), async ({ mundo }) => {
  await enviarPorEnlace(mundo, { estrellas: 6, caritas: 0, nps: 11 });
});

Cuando(exacto('Envía sin responder la pregunta NPS'), async ({ mundo }) => {
  await enviarPorEnlace(mundo, { estrellas: 5, caritas: 3 });
});

Cuando(exacto('Envía un comentario de 1,001 caracteres'), async ({ mundo }) => {
  await enviarPorEnlace(mundo, { estrellas: 5, caritas: 3, nps: 10 }, 'a'.repeat(1001));
  t07(mundo).estadoTrasErrores = (await enviosDeJuan(t07(mundo))).estado;
});

Cuando(
  exacto('Envía estrellas 5, caritas 3, NPS 10 y un comentario de 1,000 caracteres'),
  async ({ mundo }) => {
    await enviarPorEnlace(mundo, { estrellas: 5, caritas: 3, nps: 10 }, 'b'.repeat(1000));
  },
);

Entonces(exacto('Los tres primeros responden 422 y el envío sigue sin responder'), ({ mundo }) => {
  const e = t07(mundo);
  expect(e.estados?.slice(0, 3)).toEqual([422, 422, 422]);
  expect(e.estadoTrasErrores).toBe('enviado');
});

Entonces(exacto('El último se guarda y el envío queda respondido'), async ({ mundo }) => {
  const e = t07(mundo);
  expect(e.estados?.[3]).toBe(200);
  const envio = await enviosDeJuan(e);
  expect(envio.estado).toBe('respondido');
  expect(envio.respuesta?.comentario).toHaveLength(1000);
});

// ── CP-ENC-20 · Reseña pública opcional al terminar la encuesta ─────────────

Dado(exacto('Juan respondió la encuesta de EPP desde la plataforma'), async ({ page, mundo }) => {
  test.setTimeout(90_000);
  const a = await crearAndina();
  await configurar(a, { disparadores: ['al_aprobar_examen'] });
  const r = await prepararRendicion(a, {
    titulo: 'Uso correcto de EPP',
    nombres: 'Juan',
    paterno: 'Quispe',
  });
  expect((await rendir(r, 10)).resultado?.aprobado).toBe(true);
  await expect.poll(async () => (await enviosDe(r.usuario, r.curso)).length).toBe(1);
  const [envio] = await enviosDe(r.usuario, r.curso);
  const e: Trabajador84 = {
    andina: a,
    juan: r.usuario,
    curso: r.curso,
    envio: exigir(envio, 'el envío').id,
    comentario: `Comentario privado de la encuesta ${randomUUID().slice(0, 8)}`,
  };
  mundo.trabajador84 = e;
  await iniciarSesionEnNavegador(page, e.juan);
  await page.goto(`/encuestas/${e.envio}`);
  await page.getByLabel(/¿Algo que quieras agregar\?/).fill(exigir(e.comentario, 'el comentario'));
  await responderEnPantalla(page);
});

Cuando(exacto('Ve la invitación a publicar una reseña y la omite'), async ({ page }) => {
  await expect(page.getByRole('link', { name: 'Publicar una reseña del curso' })).toBeVisible();
  await expect(page.getByText('La encuesta es privada.')).toBeVisible();
  await page.getByRole('link', { name: 'Ver mis certificados' }).click();
  await expect(page).toHaveURL(/\/certificados$/);
});

Cuando(
  exacto('Vuelve otro día y publica una reseña de 4 estrellas desde el detalle del curso'),
  async ({ page, mundo }) => {
    const e = t07(mundo);
    await page.goto(`/cursos/${e.curso}`);
    await page.getByRole('button', { name: 'Dejar reseña' }).click();
    const ventana = page.getByRole('dialog', { name: 'Deja tu reseña' });
    await ventana.getByRole('radio', { name: '4 estrellas' }).check();
    await ventana.getByRole('button', { name: 'Publicar reseña' }).click();
    await expect(ventana).toBeHidden();
  },
);

Entonces(exacto('Omitirla no cambia la encuesta respondida'), async ({ mundo }) => {
  const e = t07(mundo);
  const envio = await enviosDeJuan(e);
  expect(envio.estado).toBe('respondido');
  expect(envio.respuesta).toMatchObject({
    canal_respuesta: 'plataforma',
    comentario: e.comentario,
  });
  expect(await bd().respuestaEncuesta.count({ where: { envio_id: e.envio } })).toBe(1);
});

Entonces(
  exacto('La reseña aparece en las reseñas públicas del curso, y las respuestas de la encuesta no'),
  async ({ mundo }) => {
    const e = t07(mundo);
    const companero = await trabajadorDe(e.andina.empresa, 'Rosa', 'Huamán');
    const r = await api('GET', `/cursos/${e.curso}/resenas`, { token: await tokenDe(companero) });
    expect(r.estado).toBe(200);
    const datos = (r.cuerpo as { datos: { estrellas: number }[] }).datos;
    expect(datos.map((d) => d.estrellas)).toEqual([4]);
    expect(JSON.stringify(r.cuerpo)).not.toContain(exigir(e.comentario, 'el comentario'));
  },
);
