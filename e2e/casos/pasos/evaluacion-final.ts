/**
 * Pasos de evaluacion-final.feature de HU-A05 (#69): CP-EVA-09 contra la API y la pantalla «Editor
 * de evaluación», y la parte de CP-EVA-13 que es de esta historia (la nota mínima se copia en la
 * matrícula al crearla, RN-EVA-04). María Fuentes y los trabajadores ingresan con el login real (#139).
 *
 * HU-T06 (#66) agrega rendir la evaluación: CP-PRO-03, CP-EVA-01 a 08, 10 a 16 (cierra CP-EVA-13 con
 * la calificación) y CP-BAN-13. La nota mínima de la empresa no tiene endpoint en la etapa 1
 * (PATCH /empresas/{id} llega con HU-A13): el paso la cambia en la base (P-91 #176).
 */
import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { api as llamar, iniciarSesionEnNavegador, tokenDe, URL_API } from '../datos-acceso.js';
import { type CursoConBanco, crearCursoConBanco, preguntasNumeradas } from '../datos-banco.js';
import { enviar, iniciar, type IntentoVisto, responder } from '../datos-evaluacion.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

interface Estado {
  andina?: Andina;
  banco60?: CursoConBanco;
  banco32?: CursoConBanco;
  rechazados: { sorteo: number; estado: number; guardado: number | null }[];
  guardados: { sorteo: number; guardado: number | null }[];
  sst?: CursoConBanco;
  juan?: string;
  norma?: string;
  notas?: Record<'juan' | 'norma', IntentoVisto>;
}

function estado(mundo: Mundo): Estado {
  mundo.rechazados ??= [];
  mundo.guardados ??= [];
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

const sorteoGuardado = async (c: CursoConBanco): Promise<number | null> =>
  (await bd().evaluacion.findUnique({ where: { curso_id: c.curso } }))?.cantidad_sorteo ?? null;

const ponerSorteo = async (
  request: APIRequestContext,
  usuario: string,
  c: CursoConBanco,
  n: number,
) =>
  request.put(`${URL_API}/v1/cursos/${c.curso}/evaluacion`, {
    headers: { authorization: `Bearer ${await tokenDe(usuario)}` },
    data: { cantidad_sorteo: n },
  });

/** Abre el Editor de evaluación del curso como María. */
async function abrirEditor(page: Page, mundo: Mundo, c: CursoConBanco): Promise<void> {
  await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
  await page.goto(`/admin/cursos/${c.curso}/evaluacion`);
  await expect(page.getByRole('heading', { name: 'Editor de evaluación', level: 1 })).toBeVisible();
}

async function guardarEnPantalla(page: Page, n: number): Promise<void> {
  await page.getByRole('radio', { name: 'Otra cantidad' }).check();
  await page.getByLabel('Preguntas por intento').fill(String(n));
  await page.getByRole('button', { name: 'Guardar evaluación' }).click();
}

// ── CP-EVA-09 · Cantidad de preguntas a sortear (RN-EVA-01) ─────────────────────

Dado('un curso con un banco de 60 preguntas y otro con un banco de 32', async ({ mundo }) => {
  const a = await andina(mundo);
  const e = estado(mundo);
  e.banco60 = await crearCursoConBanco({
    empresa: a.empresa,
    titulo: 'Manejo defensivo para conductores de mina',
    preguntas: preguntasNumeradas(60, 'Pregunta de manejo defensivo'),
  });
  e.banco32 = await crearCursoConBanco({
    empresa: a.empresa,
    titulo: 'Uso correcto de EPP',
    preguntas: preguntasNumeradas(32, 'Pregunta de EPP'),
  });
});

Cuando('En el de 60, configura el sorteo en 4 y luego en 51', async ({ request, mundo }) => {
  const e = estado(mundo);
  const c = exigir(e.banco60, 'el banco de 60');
  const maria = (await andina(mundo)).maria;
  for (const n of [4, 51]) {
    const r = await ponerSorteo(request, maria, c, n);
    const cuerpo = (await r.json()) as { error: { fields: { campo: string; mensaje: string }[] } };
    expect(cuerpo.error.fields).toEqual([
      {
        campo: 'cantidad_sorteo',
        codigo: 'RN-EVA-01',
        mensaje: 'La cantidad de preguntas a sortear debe ser un número entero de 5 a 50.',
      },
    ]);
    e.rechazados.push({ sorteo: n, estado: r.status(), guardado: await sorteoGuardado(c) });
  }
});

Cuando('En el de 60, configura 5 y luego 50', async ({ page, mundo }) => {
  const e = estado(mundo);
  const c = exigir(e.banco60, 'el banco de 60');
  await abrirEditor(page, mundo, c);
  for (const n of [5, 50]) {
    await guardarEnPantalla(page, n);
    await expect(page.getByText('Evaluación guardada.', { exact: false })).toBeVisible();
    await expect(page.getByText(`Cada intento sortea ${n} de estas 60 preguntas`)).toBeVisible();
    e.guardados.push({ sorteo: n, guardado: await sorteoGuardado(c) });
  }
});

Cuando('En el de 32, configura 33 y luego 32', async ({ page, request, mundo }) => {
  const e = estado(mundo);
  const c = exigir(e.banco32, 'el banco de 32');
  const maria = (await andina(mundo)).maria;
  const mensaje = 'La evaluación sortea 33 preguntas, pero el banco solo tiene 32.';
  const r = await ponerSorteo(request, maria, c, 33);
  const cuerpo = (await r.json()) as { error: { fields: { mensaje: string }[] } };
  expect(cuerpo.error.fields[0]?.mensaje).toBe(mensaje);
  e.rechazados.push({ sorteo: 33, estado: r.status(), guardado: await sorteoGuardado(c) });

  // En la pantalla, el mismo mensaje bajo el campo y nada se guarda; luego 32 sí.
  await abrirEditor(page, mundo, c);
  await guardarEnPantalla(page, 33);
  await expect(page.getByText(mensaje)).toBeVisible();
  expect(await sorteoGuardado(c)).toBeNull();
  await guardarEnPantalla(page, 32);
  await expect(page.getByText('Evaluación guardada.', { exact: false })).toBeVisible();
  e.guardados.push({ sorteo: 32, guardado: await sorteoGuardado(c) });
});

Entonces('4, 51 y 33 de 32 responden 422 y no se guardan', ({ mundo }) => {
  expect(estado(mundo).rechazados).toEqual([
    { sorteo: 4, estado: 422, guardado: null },
    { sorteo: 51, estado: 422, guardado: null },
    { sorteo: 33, estado: 422, guardado: null },
  ]);
});

Entonces('5, 50 y 32 de 32 se guardan', ({ mundo }) => {
  expect(estado(mundo).guardados).toEqual([
    { sorteo: 5, guardado: 5 },
    { sorteo: 50, guardado: 50 },
    { sorteo: 32, guardado: 32 },
  ]);
});

// ── CP-EVA-13 · Nota mínima de la empresa, fija en la matrícula (RN-EVA-04) ─────

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

/** Autoinscripción (POST /me/matriculas): crea la matrícula y copia la nota mínima (RN-EVA-04). */
async function matricular(usuario: string, c: CursoConBanco): Promise<void> {
  const r = await llamar('POST', '/me/matriculas', {
    token: await tokenDe(usuario),
    cuerpo: { curso_id: c.curso },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
}

const notaMinimaDe = async (usuario: string, c: CursoConBanco): Promise<string> =>
  (
    await bd().matricula.findFirstOrThrow({
      where: { usuario_id: usuario, curso_id: c.curso },
      select: { nota_minima: true },
    })
  ).nota_minima.toFixed(1);

Dado(
  'Empresa Andina con nota mínima 14.0 y Juan matriculado en el curso general SST',
  async ({ mundo }) => {
    const a = await andina(mundo);
    const e = estado(mundo);
    await bd().empresa.update({ where: { id: a.empresa }, data: { nota_minima: 14 } });
    e.sst = await crearCursoConBanco({
      empresa: null,
      titulo: 'Seguridad y Salud en el Trabajo (SST)',
      // 20 preguntas: 15 correctas dan 15.0 (RN-EVA-03).
      sorteo: 20,
      preguntas: preguntasNumeradas(20, 'Pregunta SST'),
    });
    await bd().curso.update({
      where: { id: e.sst.curso },
      data: { estado: 'publicado', obligatorio: false },
    });
    e.juan = await trabajador(a.empresa, 'Juan', 'Pérez');
    await matricular(e.juan, e.sst);
  },
);

Cuando('La empresa cambia su nota mínima a 16.0', async ({ mundo }) => {
  const a = await andina(mundo);
  await bd().empresa.update({ where: { id: a.empresa }, data: { nota_minima: 16 } });
});

Cuando('Norma se matricula en SST', async ({ mundo }) => {
  const e = estado(mundo);
  e.norma = await trabajador((await andina(mundo)).empresa, 'Norma', 'Quispe');
  await matricular(e.norma, exigir(e.sst, 'el curso SST'));
});

Entonces('La matrícula de Juan guarda 14.0 y la de Norma 16.0', async ({ mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.sst, 'el curso SST');
  expect(await notaMinimaDe(exigir(e.juan, 'Juan'), sst)).toBe('14.0');
  expect(await notaMinimaDe(exigir(e.norma, 'Norma'), sst)).toBe('16.0');
});

/** Ambos ven todas las lecciones y rinden con 15 de 20 correctas (15.0, RN-EVA-03). */
Cuando('Juan y Norma obtienen 15.0', async ({ mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.sst, 'el curso SST');
  const rendir15 = async (usuario: string): Promise<IntentoVisto> => {
    const m = await bd().matricula.findFirstOrThrow({
      where: { usuario_id: usuario, curso_id: sst.curso },
    });
    await bd().matricula.update({
      where: { id: m.id },
      data: { estado: 'completado', avance_pct: 100 },
    });
    const intento = await iniciar(usuario, m.id);
    await responder(usuario, intento, 15);
    return enviar(usuario, intento.id);
  };
  e.notas = {
    juan: await rendir15(exigir(e.juan, 'Juan')),
    norma: await rendir15(exigir(e.norma, 'Norma')),
  };
  expect(e.notas.juan.resultado?.nota).toBe(15);
  expect(e.notas.norma.resultado?.nota).toBe(15);
});

const estadoMatricula = async (usuario: string, c: CursoConBanco): Promise<string> =>
  (
    await bd().matricula.findFirstOrThrow({
      where: { usuario_id: usuario, curso_id: c.curso },
      select: { estado: true },
    })
  ).estado;

Entonces('Juan aprueba', async ({ mundo }) => {
  const e = estado(mundo);
  expect(exigir(e.notas, 'las notas').juan.resultado?.aprobado).toBe(true);
  expect(await estadoMatricula(exigir(e.juan, 'Juan'), exigir(e.sst, 'el curso SST'))).toBe(
    'aprobado',
  );
});

Entonces('Norma no aprueba', async ({ mundo }) => {
  const e = estado(mundo);
  const norma = exigir(e.notas, 'las notas').norma;
  expect(norma.resultado?.aprobado).toBe(false);
  // Le quedan dos intentos: la matrícula sigue completada, no aprobada (08 §Matrícula).
  expect(norma.matricula).toMatchObject({ estado: 'completado', intentos_restantes: 2 });
  expect(await estadoMatricula(exigir(e.norma, 'Norma'), exigir(e.sst, 'el curso SST'))).toBe(
    'completado',
  );
});
