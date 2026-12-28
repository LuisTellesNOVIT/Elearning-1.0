import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect, type Page, test } from '@playwright/test';
import type ExcelJS from 'exceljs';
import { bd, crearAndina } from '../casos/datos.js';
import { api, tokenDe } from '../casos/datos-acceso.js';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  tokenAseguradora,
} from '../casos/datos-aseguradora.js';
import { crearCategoria, crearCurso } from '../casos/datos-cursos.js';
import { trabajadorDe } from '../casos/datos-evaluacion.js';

// T-70 (#411, decisión de NOVIT del 16/12/2026 en #45): Calificaciones y Encuestas de una empresa en
// la consola de clientes, con el admin de aseguradora como actor. Los casos CP-CAL-01 a 05 y 08 y
// CP-ENC-09, 12 y 13 ya corren en la suite CP con la admin de empresa; aquí se prueba la misma
// pantalla en /consola/clientes/{id}, con `empresa_id`, en escritorio y en 360 px.

const RUC_ANDINA_SEMILLA = '20512345671';
const DIA_MS = 86_400_000;

/** exceljs se carga con require (ver casos/datos.ts: el cargador ESM falla). */
const excel = (): typeof ExcelJS => createRequire(import.meta.url)('exceljs') as typeof ExcelJS;

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Empresa Andina de la semilla (48 trabajadores, 247 calificaciones) y su aseguradora. */
async function andinaDeLaSemilla(): Promise<{ id: string; aseguradora: string }> {
  const e = await bd().empresa.findUnique({
    where: { ruc: RUC_ANDINA_SEMILLA },
    select: { id: true, aseguradora_id: true },
  });
  if (e === null) throw new Error('Falta la semilla de Empresa Andina (pnpm semilla).');
  return { id: e.id, aseguradora: e.aseguradora_id };
}

/** Pide la exportación con el botón, espera «Descargar …» y baja el archivo. */
async function descargar(page: Page, boton: RegExp): Promise<{ archivo: Buffer; nombre: string }> {
  await page.getByRole('button', { name: boton }).click();
  const enlace = page.getByRole('link', { name: /^Descargar / });
  await expect(enlace).toBeVisible({ timeout: 60_000 });
  const url = (await enlace.getAttribute('href')) ?? '';
  const nombre = ((await enlace.textContent()) ?? '').replace(/^Descargar /, '');
  const r = await page.request.get(url);
  expect(r.status()).toBe(200);
  return { archivo: await r.body(), nombre };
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

interface PreguntaApi {
  texto: string;
  tipo_respuesta: string;
  categoria_id: string;
}

/** Activa la encuesta de la empresa (P-115: empieza inactiva) con su admin. */
async function activarEncuesta(admin: string): Promise<void> {
  const token = await tokenDe(admin);
  const r = await api('GET', '/encuestas/actual', { token });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const enc = r.cuerpo as unknown as {
    disparadores: string[];
    canales: string[];
    recordatorio_dias: number | null;
    preguntas: PreguntaApi[];
  };
  const g = await api('PUT', '/encuestas/actual', {
    token,
    cuerpo: {
      activa: true,
      disparadores: enc.disparadores,
      canales: enc.canales,
      recordatorio_dias: enc.recordatorio_dias,
      preguntas: enc.preguntas.map((p) => ({
        texto: p.texto,
        tipo_respuesta: p.tipo_respuesta,
        categoria_id: p.categoria_id,
      })),
    },
  });
  expect(g.estado, JSON.stringify(g.cuerpo)).toBe(200);
}

/**
 * Un envío respondido (responder es de HU-T07 #84; aquí se escribe como lo dejaría esa historia):
 * `nps` en la pregunta NPS y 4 en las demás.
 */
async function respondida(
  empresa: string,
  usuario: string,
  curso: string,
  nps: number,
  comentario: string | null,
): Promise<void> {
  const enc = await bd().encuesta.findFirstOrThrow({
    where: { empresa_id: empresa, activa: true },
    include: { preguntas: true },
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
        create: enc.preguntas.map((p) => ({
          pregunta_id: p.id,
          valor: p.tipo_respuesta === 'nps' ? nps : 4,
        })),
      },
    },
  });
}

const COMENTARIO = 'El instructor explicó muy bien el uso del arnés.';

test.describe('Consola › Clientes › Calificaciones y Encuestas (T-70 #411)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-CAL-01 a CP-CAL-05 y CP-CAL-08: el admin de aseguradora ve y exporta las calificaciones de su cliente', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const andina = await andinaDeLaSemilla();
    const lucia = await adminDeAseguradora(andina.aseguradora);
    // El resumen de la API con la empresa, para comparar con la pantalla.
    const token = await tokenAseguradora(lucia);
    const resumen = await api('GET', `/calificaciones/resumen?empresa_id=${andina.id}`, { token });
    expect(resumen.estado).toBe(200);
    expect(resumen.cuerpo.filas_total).toBe(247);

    await aseguradoraEnNavegador(page, lucia);
    // Desde el detalle del cliente.
    await page.goto(`/consola/clientes/${andina.id}`);
    await page
      .getByRole('navigation', { name: /^Ver más de / })
      .getByRole('link', { name: 'Calificaciones' })
      .click();
    await expect(page).toHaveURL(
      new RegExp(`/consola/clientes/${andina.id}/calificaciones(\\?|$)`),
    );
    await expect(page.getByRole('heading', { name: 'Calificaciones', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Empresa Andina S.A.C.' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Distribución de notas' })).toBeVisible({
      timeout: 30_000,
    });

    // CP-CAL-01: indicadores, gráficos y la lista de los 48 trabajadores de la empresa.
    const i = resumen.cuerpo.indicadores as { promedio: number | null; desaprobados: number };
    const kpis = page.getByRole('list', { name: 'Indicadores' });
    const valor = (titulo: string) =>
      kpis.getByRole('listitem').filter({ hasText: titulo }).locator('strong');
    await expect(valor('Promedio general')).toHaveText(i.promedio?.toFixed(1) ?? '—');
    await expect(valor('Desaprobados')).toHaveText(String(i.desaprobados));
    await expect(
      page.getByText('48 trabajadores · primero los que requieren acción'),
    ).toBeVisible();
    // La consola no enlaza a «Matriculados» del portal admin.
    await expect(page.locator('main a[href^="/admin/"]')).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);

    // CP-CAL-02: el gráfico por curso filtra la pantalla y sigue mostrando todos los cursos.
    const porCurso = page.getByRole('region', { name: 'Aprobación por curso' });
    const cursos = await porCurso.getByRole('button').count();
    await porCurso.getByRole('button', { name: /^Trabajos en altura/ }).click();
    await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
    await expect(porCurso.getByRole('button')).toHaveCount(cursos);

    // CP-CAL-04: con el filtro activo, el Excel trae las 247 filas de la empresa.
    const xlsx = await descargar(page, /^⬇ Exportar Excel · todas las calificaciones/);
    expect(xlsx.nombre).toMatch(/^calificaciones-empresa-andina-s-a-c-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const libro = new (excel().Workbook)();
    await libro.xlsx.load(new Uint8Array(xlsx.archivo).buffer);
    expect((libro.getWorksheet('Calificaciones')?.rowCount ?? 0) - 5).toBe(247);
    await page.getByRole('button', { name: 'Limpiar filtros' }).click();

    // CP-CAL-03: buscar por DNI.
    await page.getByRole('searchbox', { name: 'Buscar por nombre o DNI' }).fill('47706962');
    await expect(page.getByText('1 trabajador · primero los que requieren acción')).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Trabajadores' }).getByRole('button', { expanded: false }),
    ).toHaveCount(1);
    await page.getByRole('searchbox', { name: 'Buscar por nombre o DNI' }).fill('');

    // CP-CAL-05: «Requieren acción» y el CSV con las mismas filas que la vista.
    await page.getByRole('button', { name: /^Requieren acción · \d+$/ }).click();
    const filtrado = await api(
      'GET',
      `/calificaciones/resumen?empresa_id=${andina.id}&estado=requieren_accion`,
      { token },
    );
    const csv = await descargar(page, /^⬇ Exportar solo lo filtrado/);
    expect(csv.nombre).toMatch(/\.csv$/);
    expect([...csv.archivo.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lineas = csv.archivo.toString('utf8').trimEnd().split('\r\n');
    expect(lineas.length - 1).toBe(filtrado.cuerpo.filas_filtradas);

    // CP-CAL-08: una empresa de otra aseguradora no se ve (404 sin revelar que existe).
    const ajena = await crearAndina();
    await page.goto(`/consola/clientes/${ajena.empresa}/calificaciones`);
    await expect(page.getByText('El recurso no existe.').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Distribución de notas' })).toHaveCount(0);
  });

  test('CP-ENC-09, CP-ENC-12 y CP-ENC-13: resultados e informe PDF de la empresa, sin comentarios', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const a = await crearAndina();
    await activarEncuesta(a.maria);
    const categoria = await crearCategoria('Encuestas');
    const curso = (
      await crearCurso({
        titulo: `Trabajos en altura ${randomUUID().slice(0, 6)}`,
        categoria: categoria.id,
        empresa: a.empresa,
      })
    ).id;
    // CP-ENC-12: 10, 10, 9, 9, 9, 8, 8, 7, 6 y 0 → 50 % promotores − 20 % detractores = +30.
    for (const [k, nps] of [10, 10, 9, 9, 9, 8, 8, 7, 6, 0].entries()) {
      const trabajador = await trabajadorDe(a.empresa, `Trabajador${k}`, 'Quispe');
      await respondida(a.empresa, trabajador, curso, nps, k === 0 ? COMENTARIO : null);
    }
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } });
    const lucia = await adminDeAseguradora(aseguradora_id);

    await aseguradoraEnNavegador(page, lucia);
    await page.goto(`/consola/clientes/${a.empresa}`);
    await page
      .getByRole('navigation', { name: /^Ver más de / })
      .getByRole('link', { name: 'Encuestas' })
      .click();
    await expect(page).toHaveURL(new RegExp(`/consola/clientes/${a.empresa}/encuestas(\\?|$)`));
    await expect(page.getByRole('heading', { name: 'Encuestas', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Empresa Andina S.A.C.' })).toBeVisible();

    // CP-ENC-12: el NPS de la empresa.
    await expect(page.getByText('+30', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('region', { name: 'Promedio por categoría' })).toBeVisible();
    // CP-ENC-13 (RN-ENC-11, decisión #58): sin comentarios; sin Configuración ni WhatsApp (#45).
    await expect(page.getByRole('region', { name: 'Comentarios recientes' })).toHaveCount(0);
    await expect(page.getByText(COMENTARIO)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Configuración/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Enviar por WhatsApp/ })).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);

    // CP-ENC-09: «⬇ Informe PDF» con la marca y el promedio por categoría, sin comentarios.
    const popup = page
      .context()
      .waitForEvent('page', { timeout: 60_000 })
      .catch(() => null);
    await page.getByRole('button', { name: /Informe PDF/ }).click();
    const enlace = page.getByRole('link', { name: 'Abrir informe PDF' });
    await expect(enlace).toBeVisible({ timeout: 60_000 });
    await (await popup)?.close();
    const pdf = await page.request.get((await enlace.getAttribute('href')) ?? '');
    expect(pdf.status()).toBe(200);
    const texto = await textoPdf(new Uint8Array(await pdf.body()));
    expect(texto).toContain('FeSeguros');
    expect(texto).toContain('Plataforma operada por NOVIT Learning');
    expect(texto).toContain('3. Promedio por categoría de evaluación');
    expect(texto).not.toContain('arnés');
    expect(texto).not.toContain('5. Comentarios');
  });
});
