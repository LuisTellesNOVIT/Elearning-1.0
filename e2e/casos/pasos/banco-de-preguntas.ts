import { readFile } from 'node:fs/promises';
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { type Andina, bd, crearAndina } from '../datos.js';
import { iniciarSesionEnNavegador, tokenDe, tokenSuperadmin } from '../datos-acceso.js';
import {
  abrirLibro,
  type CursoConBanco,
  crearCursoConBanco,
  crearPregunta,
  excelCualquiera,
  filaBanco,
  plantillaBancoConFilas,
  preguntasNumeradas,
  SEIS_FILAS,
} from '../datos-banco.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

// Casos CP-BAN de HU-A04 (#68): banco-de-preguntas.feature. María Fuentes (admin de Empresa Andina)
// ingresa con el login real (#139). Cada escenario crea su propia empresa y sus cursos.
// CP-BAN-03 se completó en T-20 (#185) con «Publicar» de HU-A03 (#67); CP-BAN-13 llegó con HU-T06
// (#66) y CP-BAN-10 y la parte de la evaluación de CP-BAN-14 con HU-A05 (#69).

const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';
const LOTO = 'Riesgo eléctrico y bloqueo LOTO';

interface FilaVista {
  fila: string;
  enunciado: string;
  estado: string;
}

interface Estado {
  andina?: Andina;
  banco?: CursoConBanco;
  archivo?: Buffer;
  nombreArchivo?: string;
  estados: number[];
  preguntasAntes?: number;
  vista?: { resumen: string; leidas: string; filas: FilaVista[] };
  importacion?: string;
  descarga?: Buffer;
  original?: { enunciado: string; alternativas: unknown[] };
}

function estado(mundo: Mundo): Estado {
  mundo.estados ??= [];
  return mundo as unknown as Estado;
}

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

async function andina(mundo: Mundo): Promise<Andina> {
  const e = estado(mundo);
  e.andina ??= await crearAndina();
  return e.andina;
}

async function bancoLoto(mundo: Mundo, sorteo?: number): Promise<CursoConBanco> {
  const e = estado(mundo);
  e.banco ??= await crearCursoConBanco({
    empresa: (await andina(mundo)).empresa,
    titulo: LOTO,
    sorteo,
    preguntas: [{ enunciado: '¿Qué significa LOTO?' }],
  });
  return e.banco;
}

const contar = (bancoId: string) =>
  bd().pregunta.count({ where: { banco_id: bancoId, eliminado_en: null } });

/** Entra como María, abre el banco de preguntas y elige el banco del escenario. */
async function abrirBanco(page: Page, mundo: Mundo): Promise<void> {
  const a = await andina(mundo);
  const b = exigir(estado(mundo).banco, 'el banco');
  await iniciarSesionEnNavegador(page, a.maria);
  await page.goto('/admin/banco-de-preguntas');
  await expect(page.getByRole('heading', { name: 'Banco de preguntas', level: 1 })).toBeVisible();
  const nombre = (await bd().bancoPreguntas.findUniqueOrThrow({ where: { id: b.banco } })).nombre;
  await page
    .getByRole('navigation', { name: 'Bancos por curso' })
    .getByRole('button', { name: new RegExp(nombre) })
    .click();
  await expect(page.getByRole('heading', { name: nombre, level: 2 })).toBeVisible();
}

const formulario = (page: Page) => page.getByRole('form', { name: /pregunta/ });

async function abrirFormulario(page: Page): Promise<void> {
  await page.getByRole('button', { name: '+ Nueva pregunta' }).click();
  await expect(formulario(page)).toBeVisible();
}

async function llenarPregunta(
  page: Page,
  d: {
    tipo?: string;
    dificultad?: string;
    enunciado: string;
    alternativas: string[];
    correctas: number[];
  },
): Promise<void> {
  const f = formulario(page);
  if (d.tipo !== undefined) await f.getByRole('button', { name: d.tipo, exact: true }).click();
  if (d.dificultad !== undefined)
    await f.getByLabel('Dificultad').selectOption({ label: d.dificultad });
  await f.getByLabel('Enunciado').fill(d.enunciado);
  const letras = ['A', 'B', 'C', 'D'];
  for (const [i, texto] of d.alternativas.entries()) {
    await f.getByLabel(`Alternativa ${letras[i] ?? 'A'}`, { exact: true }).fill(texto);
  }
  for (const i of d.correctas) {
    await f
      .getByRole(d.tipo === 'Opción múltiple' ? 'checkbox' : 'radio', {
        name: `Marcar ${letras[i] ?? 'A'} como correcta`,
      })
      .click();
  }
}

/** Llamadas a la API con el token del login real de María (#139). */
async function api(request: APIRequestContext, usuarioId: string) {
  return llamadas(request, await tokenDe(usuarioId));
}

function llamadas(request: APIRequestContext, token: string) {
  const headers = { authorization: `Bearer ${token}` };
  return {
    get: (ruta: string) => request.get(`${URL_API}/v1${ruta}`, { headers }),
    put: (ruta: string, data: unknown) => request.put(`${URL_API}/v1${ruta}`, { headers, data }),
    post: (ruta: string, data: unknown) => request.post(`${URL_API}/v1${ruta}`, { headers, data }),
    patch: (ruta: string, data: unknown) =>
      request.patch(`${URL_API}/v1${ruta}`, { headers, data }),
    delete: (ruta: string) => request.delete(`${URL_API}/v1${ruta}`, { headers }),
  };
}

const sufijo = () => Math.random().toString(36).slice(2, 6);

/** Pregunta válida de opción única para la API; `cambios` reemplaza campos. */
const preguntaValida = (cambios: Record<string, unknown> = {}) => ({
  tipo: 'unica',
  dificultad: 'media',
  enunciado: `¿Qué se verifica antes de intervenir el tablero? ${sufijo()}`,
  retroalimentacion: 'Se verifica la energía cero.',
  alternativas: [
    { texto: 'La energía cero', es_correcta: true },
    { texto: `El color del casco ${sufijo()}`, es_correcta: false },
    { texto: `La hora de salida ${sufijo()}`, es_correcta: false },
  ],
  ...cambios,
});

async function crearPorApi(
  request: APIRequestContext,
  mundo: Mundo,
  cuerpo: Record<string, unknown>,
): Promise<number> {
  const a = await andina(mundo);
  const b = exigir(estado(mundo).banco, 'el banco');
  const r = await (await api(request, a.maria)).post(`/bancos/${b.banco}/preguntas`, cuerpo);
  estado(mundo).estados.push(r.status());
  return r.status();
}

/** Sube el archivo por la pantalla y espera a que termine la validación en cola. */
async function subir(page: Page, mundo: Mundo): Promise<void> {
  const e = estado(mundo);
  await page.getByRole('button', { name: '⬆ Importar desde Excel' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: e.nombreArchivo ?? 'preguntas-loto.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: exigir(e.archivo, 'el archivo'),
  });
}

/** Lee la vista previa de la pantalla (antes de importar, que la cierra). */
async function leerVista(page: Page, mundo: Mundo): Promise<void> {
  const tabla = page.getByRole('table', { name: 'Vista previa de la importación' });
  await expect(tabla).toBeVisible({ timeout: 30_000 });
  const filas: FilaVista[] = [];
  for (const fila of await tabla.locator('tbody tr').all()) {
    const celdas = await fila.locator('td').allInnerTexts();
    filas.push({ fila: celdas[0] ?? '', enunciado: celdas[1] ?? '', estado: celdas[3] ?? '' });
  }
  const b = exigir(estado(mundo).banco, 'el banco');
  const importacion = await bd().importacionBanco.findFirstOrThrow({
    where: { banco_id: b.banco, estado: 'lista' },
    orderBy: { creado_en: 'desc' },
  });
  estado(mundo).importacion = importacion.id;
  estado(mundo).vista = {
    resumen: await page.getByLabel('Resumen de la vista previa').innerText(),
    leidas: await page.getByText(/filas? leídas?/).innerText(),
    filas,
  };
}

async function importar(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Importar \d+ preguntas?$/ }).click();
  await expect(page.getByText(/^Se import(ó|aron) \d+ preguntas?/)).toBeVisible();
}

async function descargar(
  page: Page,
  boton: string | RegExp,
): Promise<{ nombre: string; contenido: Buffer }> {
  const [descarga] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: boton }).click(),
  ]);
  const ruta = await descarga.path();
  return { nombre: descarga.suggestedFilename(), contenido: await readFile(ruta) };
}

// ── Formulario (CP-BAN-01, CP-BAN-02, CP-BAN-11, CP-BAN-12) ─────────────────────

Dado('el banco «Riesgo eléctrico y bloqueo LOTO»', async ({ page, mundo }) => {
  await bancoLoto(mundo, 5);
  await abrirBanco(page, mundo);
});

Cuando('Pulsa «+ Nueva pregunta»', async ({ page, mundo }) => {
  estado(mundo).preguntasAntes = await contar(exigir(estado(mundo).banco, 'el banco').banco);
  await abrirFormulario(page);
});

Cuando(
  'Elige Opción múltiple, completa 4 alternativas, marca solo 1 correcta y guarda',
  async ({ page }) => {
    await llenarPregunta(page, {
      tipo: 'Opción múltiple',
      dificultad: 'Media',
      enunciado: '¿Qué pasos incluye el bloqueo LOTO?',
      alternativas: ['Bloquear', 'Etiquetar', 'Verificar energía cero', 'Seguir trabajando'],
      correctas: [0],
    });
    await formulario(page).getByRole('button', { name: 'Guardar pregunta' }).click();
  },
);

Entonces(
  'Muestra «Marca al menos 2 respuestas correctas.» y no guarda',
  async ({ page, mundo }) => {
    await expect(
      formulario(page).getByText('Marca al menos 2 respuestas correctas.'),
    ).toBeVisible();
    const b = exigir(estado(mundo).banco, 'el banco');
    expect(await contar(b.banco)).toBe(estado(mundo).preguntasAntes);
    // La API aplica la misma regla (RN-BAN-03).
    const r = await (
      await api(page.request, (await andina(mundo)).maria)
    ).post(
      `/bancos/${b.banco}/preguntas`,
      preguntaValida({
        tipo: 'multiple',
        alternativas: [
          { texto: 'Bloquear', es_correcta: true },
          { texto: 'Etiquetar', es_correcta: false },
          { texto: 'Verificar', es_correcta: false },
          { texto: 'Seguir', es_correcta: false },
        ],
      }),
    );
    expect(r.status()).toBe(422);
    expect(await contar(b.banco)).toBe(estado(mundo).preguntasAntes);
  },
);

Dado('existe «¿Qué significa LOTO?» en el banco', async ({ page, mundo }) => {
  await bancoLoto(mundo);
  await abrirBanco(page, mundo);
});

Cuando('Crea «¿que significa  loto?»', async ({ page, mundo }) => {
  estado(mundo).preguntasAntes = await contar(exigir(estado(mundo).banco, 'el banco').banco);
  await abrirFormulario(page);
  await llenarPregunta(page, {
    dificultad: 'Fácil',
    enunciado: '¿que significa  loto?',
    alternativas: ['Bloqueo y etiquetado', 'Lote de trabajo', 'Lista de tareas'],
    correctas: [0],
  });
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/preguntas') && r.request().method() === 'POST'),
    formulario(page).getByRole('button', { name: 'Guardar pregunta' }).click(),
  ]);
  estado(mundo).estados.push(respuesta.status());
});

Entonces('Responde 409 «Esta pregunta ya existe en el banco.»', async ({ page, mundo }) => {
  expect(estado(mundo).estados.at(-1)).toBe(409);
  await expect(page.getByText('Esta pregunta ya existe en el banco.')).toBeVisible();
  expect(await contar(exigir(estado(mundo).banco, 'el banco').banco)).toBe(
    estado(mundo).preguntasAntes,
  );
});

Dado('el formulario «+ Nueva pregunta» con los demás datos correctos', async ({ page, mundo }) => {
  await bancoLoto(mundo);
  await abrirBanco(page, mundo);
  estado(mundo).preguntasAntes = await contar(exigir(estado(mundo).banco, 'el banco').banco);
  await abrirFormulario(page);
});

const x = (n: number) => 'x'.repeat(n);
const alternativasCon = (texto: string) => [
  { texto, es_correcta: true },
  { texto: `Segunda ${sufijo()}`, es_correcta: false },
  { texto: `Tercera ${sufijo()}`, es_correcta: false },
];

Cuando(
  'Guarda con un enunciado de 9 y luego de 501 caracteres',
  async ({ page, request, mundo }) => {
    // En la pantalla, el mensaje bajo el campo (la misma regla que la API).
    await llenarPregunta(page, {
      dificultad: 'Media',
      enunciado: x(9),
      alternativas: ['Uno', 'Dos', 'Tres'],
      correctas: [0],
    });
    await formulario(page).getByRole('button', { name: 'Guardar pregunta' }).click();
    await expect(
      formulario(page).getByText('El enunciado debe tener de 10 a 500 caracteres.'),
    ).toBeVisible();
    await crearPorApi(request, mundo, preguntaValida({ enunciado: x(9) }));
    await crearPorApi(request, mundo, preguntaValida({ enunciado: x(501) }));
  },
);

Cuando('Guarda con una alternativa vacía y luego de 251 caracteres', async ({ request, mundo }) => {
  await crearPorApi(request, mundo, preguntaValida({ alternativas: alternativasCon('') }));
  await crearPorApi(request, mundo, preguntaValida({ alternativas: alternativasCon(x(251)) }));
});

Cuando('Guarda con una retroalimentación de 501 caracteres', async ({ request, mundo }) => {
  await crearPorApi(request, mundo, preguntaValida({ retroalimentacion: x(501) }));
});

Cuando(
  'Guarda con los límites: enunciado de 10 y de 500, alternativas de 1 y de 250, y retroalimentación de 500',
  async ({ request, mundo }) => {
    const e = estado(mundo);
    e.preguntasAntes = await contar(exigir(e.banco, 'el banco').banco);
    await crearPorApi(request, mundo, preguntaValida({ enunciado: `L${x(9)}` }));
    await crearPorApi(request, mundo, preguntaValida({ enunciado: `M${x(499)}` }));
    await crearPorApi(request, mundo, preguntaValida({ alternativas: alternativasCon('Z') }));
    await crearPorApi(request, mundo, preguntaValida({ alternativas: alternativasCon(x(250)) }));
    await crearPorApi(request, mundo, preguntaValida({ retroalimentacion: x(500) }));
  },
);

Entonces('Los valores fuera de rango responden 422 y no se guardan', ({ mundo }) => {
  expect(estado(mundo).estados.slice(0, 5)).toEqual([422, 422, 422, 422, 422]);
});

Entonces('Los valores límite se guardan', { tags: '@CP-BAN-11' }, async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.estados.slice(5)).toEqual([201, 201, 201, 201, 201]);
  expect(await contar(exigir(e.banco, 'el banco').banco)).toBe((e.preguntasAntes ?? 0) + 5);
});

Cuando('Guarda sin elegir dificultad', async ({ page, request, mundo }) => {
  await llenarPregunta(page, {
    enunciado: '¿Qué se coloca en el punto de bloqueo?',
    alternativas: ['Un candado personal', 'Una cinta', 'Nada'],
    correctas: [0],
  });
  await formulario(page).getByRole('button', { name: 'Guardar pregunta' }).click();
  await expect(
    formulario(page).getByText('Elige la dificultad: fácil, media o difícil.'),
  ).toBeVisible();
  await crearPorApi(request, mundo, preguntaValida({ dificultad: undefined }));
});

Cuando('Envía a la API la dificultad «extrema»', async ({ request, mundo }) => {
  await crearPorApi(request, mundo, preguntaValida({ dificultad: 'extrema' }));
});

Cuando('Guarda con fácil, media y difícil', async ({ page, request, mundo }) => {
  // Fácil por la pantalla; media y difícil por la API.
  const f = formulario(page);
  await f.getByLabel('Dificultad').selectOption({ label: 'Fácil' });
  const [respuesta] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/preguntas') && r.request().method() === 'POST'),
    f.getByRole('button', { name: 'Guardar pregunta' }).click(),
  ]);
  estado(mundo).estados.push(respuesta.status());
  await expect(page.getByText('Pregunta guardada.')).toBeVisible();
  await crearPorApi(request, mundo, preguntaValida({ dificultad: 'media' }));
  await crearPorApi(request, mundo, preguntaValida({ dificultad: 'dificil' }));
});

Entonces('Las dos primeras responden 422 y no se guardan', ({ mundo }) => {
  expect(estado(mundo).estados.slice(0, 2)).toEqual([422, 422]);
});

Entonces('Las tres últimas se guardan', async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.estados.slice(2)).toEqual([201, 201, 201]);
  const guardadas = await bd().pregunta.findMany({
    where: { banco_id: exigir(e.banco, 'el banco').banco, origen: 'manual' },
    select: { dificultad: true },
    orderBy: { creado_en: 'desc' },
    take: 3,
  });
  expect(guardadas.map((p) => p.dificultad).sort()).toEqual(['dificil', 'facil', 'media']);
  expect(await contar(exigir(e.banco, 'el banco').banco)).toBe((e.preguntasAntes ?? 0) + 3);
});

// ── Aviso del sorteo (CP-BAN-03) ────────────────────────────────────────────────

Dado('evaluación de Trabajos en altura sortea 10 y el banco tiene 7', async ({ mundo }) => {
  estado(mundo).banco = await crearCursoConBanco({
    empresa: (await andina(mundo)).empresa,
    titulo: 'Trabajos en altura',
    sorteo: 10,
    preguntas: preguntasNumeradas(7, 'Pregunta de trabajos en altura'),
  });
});

Cuando('Abre el banco', async ({ page, mundo }) => {
  await abrirBanco(page, mundo);
});

Entonces(
  'Aviso «La evaluación sortea 10 preguntas, pero el banco solo tiene 7.»',
  async ({ page }) => {
    await expect(
      page.getByText('La evaluación sortea 10 preguntas, pero el banco solo tiene 7.'),
    ).toBeVisible();
    await expect(page.getByText('⚠ Faltan preguntas para el sorteo')).toBeVisible();
  },
);
Entonces('El curso no se puede publicar', async ({ request, mundo }) => {
  // El curso cumple todo lo demás de RN-CUR-02 (portada, descripción y una lección): solo falta
  // completar el banco (RN-BAN-07).
  const a = await andina(mundo);
  const b = exigir(estado(mundo).banco, 'el banco');
  const llamar = await api(request, a.maria);
  const modulo = await llamar.post(`/cursos/${b.curso}/modulos`, {
    titulo: 'Equipos de protección',
  });
  expect(modulo.status()).toBe(201);
  const moduloId = ((await modulo.json()) as { modulo: { id: string } }).modulo.id;
  const leccion = await llamar.post(`/modulos/${moduloId}/lecciones`, {
    titulo: 'Uso del arnés',
    tipo: 'texto',
    duracion_min: 5,
    contenido_texto: '<p>Revisa el arnés antes de cada uso.</p>',
  });
  expect(leccion.status()).toBe(201);

  const publicar = await llamar.post(`/cursos/${b.curso}/publicar`, {});
  expect(publicar.status()).toBe(422);
  expect(((await publicar.json()) as { error: { mensaje: string } }).error.mensaje).toBe(
    'La evaluación sortea 10 preguntas, pero el banco solo tiene 7.',
  );
  const curso = await bd().curso.findUniqueOrThrow({ where: { id: b.curso } });
  expect(curso.estado).toBe('borrador');
});

// ── Plantilla e importación (CP-BAN-04 a CP-BAN-09) ─────────────────────────────

Dado('el banco abierto', async ({ page, mundo }) => {
  await bancoLoto(mundo);
  await abrirBanco(page, mundo);
});

Cuando(
  'Pulsa «Importar desde Excel» → «plantilla-banco-preguntas.xlsx»',
  async ({ page, mundo }) => {
    await page.getByRole('button', { name: '⬆ Importar desde Excel' }).click();
    const d = await descargar(page, /plantilla-banco-preguntas\.xlsx/);
    expect(d.nombre).toBe('plantilla-banco-preguntas.xlsx');
    estado(mundo).descarga = d.contenido;
  },
);

Entonces(
  /^Descarga el \.xlsx con hojas Instrucciones, Preguntas \(encabezados A–I y listas desplegables\) y Ejemplo$/,
  async ({ mundo }) => {
    const libro = await abrirLibro(exigir(estado(mundo).descarga, 'la descarga'));
    expect(libro.worksheets.map((h) => h.name)).toEqual(['Instrucciones', 'Preguntas', 'Ejemplo']);
    const hoja = exigir(libro.getWorksheet('Preguntas'), 'la hoja Preguntas');
    expect(Array.from({ length: 9 }, (_, i) => hoja.getCell(1, i + 1).text.trim())).toEqual([
      'Tipo',
      'Dificultad',
      'Enunciado',
      'Alternativa A',
      'Alternativa B',
      'Alternativa C',
      'Alternativa D',
      'Respuesta correcta',
      'Retroalimentación',
    ]);
    const listas = Object.values(
      (hoja as unknown as { dataValidations: { model: Record<string, { type: string }> } })
        .dataValidations.model,
    ).filter((v) => v.type === 'list');
    expect(listas.length).toBeGreaterThanOrEqual(2);
  },
);

Dado(
  'un Excel con 6 filas: 3 válidas, 1 repetida, 1 sin respuesta correcta, 1 con tipo «Abierta»',
  async ({ mundo }) => {
    await bancoLoto(mundo);
    estado(mundo).archivo = await plantillaBancoConFilas(SEIS_FILAS);
  },
);

// «Sube el archivo» también está en usuarios.feature (CP-USR-06): cada uno con su etiqueta.
Cuando('Sube el archivo', { tags: '@CP-BAN-05' }, async ({ page, mundo }) => {
  await abrirBanco(page, mundo);
  await subir(page, mundo);
});

Cuando('Revisa la vista previa', async ({ page, mundo }) => {
  await leerVista(page, mundo);
});

Cuando('Elige «Omitir» repetidas y pulsa «Importar»', async ({ page }) => {
  await page.getByLabel('Preguntas repetidas').selectOption('omitir');
  await expect(page.getByRole('button', { name: 'Importar 3 preguntas' })).toBeVisible();
  await importar(page);
});

Entonces('Vista previa: 3 listas · 1 repetida · 2 con error, con motivo por fila', ({ mundo }) => {
  const vista = exigir(estado(mundo).vista, 'la vista previa');
  expect(vista.resumen.replace(/\s+/g, ' ')).toBe('✓ 3 listas 1 repetida ✕ 2 con error');
  expect(vista.filas.map((f) => [f.fila, f.estado])).toEqual([
    ['2', 'Lista'],
    ['3', 'Lista'],
    ['4', 'Repetida'],
    ['5', 'Con error'],
    ['6', 'Lista'],
    ['7', 'Con error'],
  ]);
  expect(vista.filas.find((f) => f.fila === '7')?.enunciado).toContain(
    'el tipo no está en la lista (columna A)',
  );
});

Entonces(/^Fila 5: «falta la respuesta correcta \(columna H\)»$/, ({ mundo }) => {
  const vista = exigir(estado(mundo).vista, 'la vista previa');
  expect(vista.filas.find((f) => f.fila === '5')?.enunciado).toContain(
    'falta la respuesta correcta (columna H)',
  );
});

Entonces(/^Se agregan solo 3 preguntas \(origen = importacion\)$/, async ({ mundo }) => {
  const e = estado(mundo);
  const b = exigir(e.banco, 'el banco');
  const importadas = await bd().pregunta.findMany({
    where: { importacion_id: exigir(e.importacion, 'la importación') },
  });
  expect(importadas).toHaveLength(3);
  expect(importadas.every((p) => p.origen === 'importacion')).toBe(true);
  expect(await contar(b.banco)).toBe(4);
});

Dado('la vista previa con 1 repetida', async ({ page, mundo }) => {
  const b = await bancoLoto(mundo);
  const original = await bd().pregunta.findUniqueOrThrow({
    where: { id: exigir(b.preguntas[0], 'la pregunta original') },
    include: { alternativas: { orderBy: { letra: 'asc' } } },
  });
  estado(mundo).original = {
    enunciado: original.enunciado,
    alternativas: original.alternativas.map((a) => [a.letra, a.texto, a.es_correcta]),
  };
  estado(mundo).archivo = await plantillaBancoConFilas(SEIS_FILAS);
  await abrirBanco(page, mundo);
  await subir(page, mundo);
  await leerVista(page, mundo);
  expect(exigir(estado(mundo).vista, 'la vista previa').resumen).toContain('1 repetida');
});

Cuando('Elige «Reemplazar» e importa', async ({ page }) => {
  await page.getByLabel('Preguntas repetidas').selectOption('reemplazar');
  await expect(page.getByRole('button', { name: 'Importar 4 preguntas' })).toBeVisible();
  await importar(page);
});

Entonces(
  'Se importan 4 preguntas; la repetida sustituye a la original',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const b = exigir(e.banco, 'el banco');
    await expect(page.getByText('Se importaron 4 preguntas')).toBeVisible();
    const vigentes = await bd().pregunta.findMany({
      where: { banco_id: b.banco, eliminado_en: null },
    });
    expect(vigentes).toHaveLength(4);
    expect(vigentes.find((p) => p.enunciado === '¿Qué significa LOTO?')?.origen).toBe(
      'importacion',
    );
  },
);

Entonces('Los intentos ya rendidos no cambian', async ({ mundo }) => {
  // La original no se borra ni se cambia: queda en borrado lógico con sus alternativas, así los
  // intentos que la referencian (respuesta_intento.pregunta_id) siguen intactos (RN-BAN-06).
  const e = estado(mundo);
  const b = exigir(e.banco, 'el banco');
  const original = await bd().pregunta.findUniqueOrThrow({
    where: { id: exigir(b.preguntas[0], 'la pregunta original') },
    include: { alternativas: { orderBy: { letra: 'asc' } } },
  });
  expect(original.eliminado_en).not.toBeNull();
  expect({
    enunciado: original.enunciado,
    alternativas: original.alternativas.map((a) => [a.letra, a.texto, a.es_correcta]),
  }).toEqual(e.original);
});

Dado('un Excel cualquiera', async ({ mundo }) => {
  await bancoLoto(mundo);
  estado(mundo).archivo = await excelCualquiera();
  estado(mundo).nombreArchivo = 'preguntas.xlsx';
});

Cuando('Lo sube', async ({ page, mundo }) => {
  await abrirBanco(page, mundo);
  await subir(page, mundo);
});

Entonces(
  'Responde «El archivo no usa la plantilla oficial. Descárgala de nuevo.»',
  async ({ page }) => {
    await expect(
      page.getByRole('alert').filter({
        hasText: 'El archivo no usa la plantilla oficial. Descárgala de nuevo.',
      }),
    ).toBeVisible();
  },
);

Entonces('Importación en estado fallida', async ({ mundo }) => {
  const b = exigir(estado(mundo).banco, 'el banco');
  const importaciones = await bd().importacionBanco.findMany({ where: { banco_id: b.banco } });
  expect(importaciones.map((i) => i.estado)).toEqual(['fallida']);
  expect(await contar(b.banco)).toBe(1);
});

Dado('una importación con 2 errores', async ({ page, mundo }) => {
  await bancoLoto(mundo);
  estado(mundo).archivo = await plantillaBancoConFilas(SEIS_FILAS);
  await abrirBanco(page, mundo);
  await subir(page, mundo);
  await leerVista(page, mundo);
});

Cuando('Pulsa «Descargar filas con error»', async ({ page, mundo }) => {
  const d = await descargar(page, 'Descargar filas con error');
  expect(d.nombre).toBe('filas-con-error.xlsx');
  estado(mundo).descarga = d.contenido;
});

Entonces('Excel con las 2 filas y la columna «Error»', async ({ mundo }) => {
  const libro = await abrirLibro(exigir(estado(mundo).descarga, 'la descarga'));
  const hoja = exigir(libro.getWorksheet('Preguntas'), 'la hoja Preguntas');
  expect(hoja.getCell('J1').text).toBe('Error');
  expect([hoja.getCell('C2').text, hoja.getCell('J2').text]).toEqual([
    '¿Cuándo se inspeccionan los guantes?',
    'falta la respuesta correcta (columna H)',
  ]);
  expect(hoja.getCell('J3').text).toBe('el tipo no está en la lista (columna A)');
  expect(hoja.getCell('C4').text).toBe('');
});

Dado('la plantilla sin tocar la hoja Ejemplo y 2 filas en Preguntas', async ({ mundo }) => {
  await bancoLoto(mundo);
  estado(mundo).archivo = await plantillaBancoConFilas([
    filaBanco('¿Cuándo se cambia el filtro del respirador?'),
    filaBanco('¿Quién autoriza el permiso de trabajo en altura?'),
  ]);
});

Cuando('Importa', async ({ page, mundo }) => {
  await abrirBanco(page, mundo);
  await subir(page, mundo);
  await leerVista(page, mundo);
  await importar(page);
});

Entonces('Se leen 2 filas, no 5', async ({ mundo }) => {
  const e = estado(mundo);
  expect(exigir(e.vista, 'la vista previa').leidas).toContain('2 filas leídas');
  const importacion = await bd().importacionBanco.findUniqueOrThrow({
    where: { id: exigir(e.importacion, 'la importación') },
  });
  expect(importacion).toMatchObject({ estado: 'importada', filas_total: 2, filas_validas: 2 });
  expect(await contar(exigir(e.banco, 'el banco').banco)).toBe(3);
});

// ── Curso del catálogo general (CP-BAN-14) ──────────────────────────────────────

Dado('el curso SST del catálogo general con su banco y su evaluación', async ({ mundo }) => {
  await andina(mundo);
  const b = await crearCursoConBanco({
    empresa: null,
    titulo: 'Seguridad y Salud en el Trabajo (SST)',
    sorteo: 2,
    preguntas: preguntasNumeradas(3, 'Pregunta SST del catálogo'),
  });
  estado(mundo).banco = b;
  await crearPregunta(b.banco, { enunciado: '¿Qué es un peligro?', tipo: 'verdadero_falso' });
  // Publicado, para comprobar que el admin de empresa lo sigue viendo en el catálogo (HU-T03).
  await bd().curso.update({ where: { id: b.curso }, data: { estado: 'publicado' } });
  estado(mundo).preguntasAntes = await contar(b.banco);
});

Cuando(
  'El admin de empresa intenta crear, editar y borrar preguntas de ese banco',
  async ({ request, mundo }) => {
    const e = estado(mundo);
    const b = exigir(e.banco, 'el banco');
    const id = exigir(b.preguntas[0], 'la pregunta');
    const maria = await api(request, (await andina(mundo)).maria);
    for (const r of [
      await maria.post(`/bancos/${b.banco}/preguntas`, preguntaValida()),
      await maria.patch(`/preguntas/${id}`, { enunciado: 'Pregunta cambiada por la empresa' }),
      await maria.delete(`/preguntas/${id}`),
    ]) {
      e.estados.push(r.status());
      expect(((await r.json()) as { error: { codigo: string } }).error.codigo).toBe('SIN_PERMISO');
    }
  },
);

Cuando('El admin de empresa intenta cambiar su evaluación', async ({ request, mundo }) => {
  const e = estado(mundo);
  const b = exigir(e.banco, 'el banco');
  const maria = await api(request, (await andina(mundo)).maria);
  for (const r of [
    await maria.get(`/cursos/${b.curso}/evaluacion`),
    await maria.put(`/cursos/${b.curso}/evaluacion`, { cantidad_sorteo: 3, nota_minima: 11 }),
  ]) {
    e.estados.push(r.status());
    expect(((await r.json()) as { error: { codigo: string } }).error.codigo).toBe('SIN_PERMISO');
  }
});

const ENUNCIADO_NOVIT = '¿Qué es un peligro en el trabajo, según la Ley 29783?';

Cuando('El superadmin edita una pregunta', async ({ request, mundo }) => {
  const b = exigir(estado(mundo).banco, 'el banco');
  const sa = llamadas(request, await tokenSuperadmin());
  const r = await sa.patch(`/preguntas/${exigir(b.preguntas[1], 'la pregunta')}`, {
    enunciado: ENUNCIADO_NOVIT,
  });
  expect(r.status(), await r.text()).toBe(200);
});

Entonces('Los intentos del admin responden 403 SIN_PERMISO y nada cambia', async ({ mundo }) => {
  const e = estado(mundo);
  const b = exigir(e.banco, 'el banco');
  expect(e.estados).toEqual([403, 403, 403, 403, 403]);
  expect(await contar(b.banco)).toBe(exigir(e.preguntasAntes, 'el conteo inicial'));
  const tocada = await bd().pregunta.findUniqueOrThrow({
    where: { id: exigir(b.preguntas[0], 'la pregunta') },
  });
  expect(tocada).toMatchObject({
    enunciado: 'Pregunta SST del catálogo número 1',
    eliminado_en: null,
  });
  const evaluacion = await bd().evaluacion.findUniqueOrThrow({ where: { curso_id: b.curso } });
  expect({ sorteo: evaluacion.cantidad_sorteo, nota: evaluacion.nota_minima.toFixed(1) }).toEqual({
    sorteo: 2,
    nota: '14.0',
  });
});

Entonces('El admin sigue viendo el curso', async ({ request, mundo }) => {
  const b = exigir(estado(mundo).banco, 'el banco');
  const maria = await api(request, (await andina(mundo)).maria);
  const r = await maria.get(`/cursos/${b.curso}`);
  expect(r.status(), await r.text()).toBe(200);
  expect(((await r.json()) as { titulo: string }).titulo).toBe(b.titulo);
});

Entonces('El cambio del superadmin se guarda', async ({ mundo }) => {
  const b = exigir(estado(mundo).banco, 'el banco');
  const editada = await bd().pregunta.findUniqueOrThrow({
    where: { id: exigir(b.preguntas[1], 'la pregunta') },
  });
  expect(editada.enunciado).toBe(ENUNCIADO_NOVIT);
});

// ── Un solo banco por curso y empresa (CP-BAN-10, RN-BAN-01) ─────────────────────

interface EstadoBan10 {
  alt?: CursoConBanco;
  loto?: CursoConBanco;
  segundoBanco?: unknown;
  respuestaEvaluacion?: { estado: number; cuerpo: unknown };
}

const ban10 = (mundo: Mundo) => mundo as unknown as EstadoBan10;

Dado(
  'Empresa Andina con el curso propio ALT y su banco, y el curso propio LOTO con el suyo',
  async ({ mundo }) => {
    const a = await andina(mundo);
    const m = ban10(mundo);
    m.alt = await crearCursoConBanco({
      empresa: a.empresa,
      titulo: 'Trabajos en altura',
      preguntas: preguntasNumeradas(8, 'Pregunta de altura'),
    });
    m.loto = await crearCursoConBanco({
      empresa: a.empresa,
      titulo: LOTO,
      sorteo: 5,
      preguntas: preguntasNumeradas(8, 'Pregunta LOTO'),
    });
  },
);

Cuando('Se intenta crear un segundo banco para ALT en la misma empresa', async ({ mundo }) => {
  const a = await andina(mundo);
  const m = ban10(mundo);
  // No hay endpoint para crear bancos: el banco se crea con el curso (P-81 #159, punto 4). La regla
  // la garantiza el índice único banco_preguntas_curso_id_key de la base.
  m.segundoBanco = await bd()
    .bancoPreguntas.create({
      data: {
        empresa_id: a.empresa,
        curso_id: exigir(m.alt, 'el curso ALT').curso,
        nombre: 'Segundo banco de altura',
      },
    })
    .then(
      () => null,
      (error: unknown) => error,
    );
});

Cuando('Configura la evaluación final de ALT con el banco de LOTO', async ({ request, mundo }) => {
  const m = ban10(mundo);
  const maria = await api(request, (await andina(mundo)).maria);
  const r = await maria.put(`/cursos/${exigir(m.alt, 'el curso ALT').curso}/evaluacion`, {
    banco_id: exigir(m.loto, 'el curso LOTO').banco,
    cantidad_sorteo: 5,
  });
  m.respuestaEvaluacion = { estado: r.status(), cuerpo: await r.json() };
});

// Los paréntesis son texto opcional en las expresiones de Cucumber: por eso va como RegExp.
Entonces(/^La base rechaza el segundo banco \(conflicto, 409\)$/, async ({ mundo }) => {
  const m = ban10(mundo);
  // P2002: violación del índice único; la API la responde como 409 CONFLICTO (esViolacionUnica).
  expect(m.segundoBanco).toMatchObject({ code: 'P2002' });
  const alt = exigir(m.alt, 'el curso ALT');
  expect(await bd().bancoPreguntas.count({ where: { curso_id: alt.curso } })).toBe(1);
});

Entonces('La evaluación no se guarda: responde 409', async ({ mundo }) => {
  const m = ban10(mundo);
  expect(m.respuestaEvaluacion).toEqual({
    estado: 409,
    cuerpo: {
      error: {
        codigo: 'CONFLICTO',
        mensaje: 'La evaluación solo puede usar el banco de preguntas de su curso.',
      },
    },
  });
  const alt = exigir(m.alt, 'el curso ALT');
  expect(await bd().evaluacion.findUnique({ where: { curso_id: alt.curso } })).toBeNull();
});
