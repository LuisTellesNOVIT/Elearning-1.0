/**
 * Pasos de HU-T06 · Evaluación final (rendir) (#66): CP-PRO-03 (cursos-y-progreso.feature), CP-EVA-01
 * a 08 y 10 a 18 (evaluacion-final.feature; CP-EVA-17 y 18 de T-103 #497, P-188) y CP-BAN-13 (banco-de-preguntas.feature). El trabajador
 * rinde en la pantalla «Evaluación final» o con la API; María Fuentes (admin de Empresa Andina)
 * habilita el intento extra en «Matriculados» y anula con la API. Las horas se simulan corriendo
 * hacia atrás las fechas de los intentos.
 *
 * «El admin ve al trabajador en «Requieren acción»» (CP-EVA-05) se prueba en Calificaciones
 * (HU-A06, #72) y «Se emite certificado» (CP-EVA-02) lo agrega HU-T08 (#70).
 */
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, crearAndina } from '../datos.js';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { crearPregunta } from '../datos-banco.js';
import {
  agotarIntentos,
  enviar,
  estadoEvaluacion,
  fechaYHoraLima,
  HORA,
  iniciar,
  type IntentoVisto,
  matricularCompleto,
  prepararRendicion,
  type Rendicion,
  rendir,
  responder,
  retroceder,
  trabajadorDe,
} from '../datos-evaluacion.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature (paréntesis, llaves y barras incluidos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Estado {
  andina?: Andina;
  r?: Rendicion;
  intentos: IntentoVisto[];
  respuestas: Record<string, RespuestaApi>;
  inicioEnPantalla?: Record<string, unknown>;
  envioEnPantalla?: Record<string, unknown>;
  otra?: Rendicion;
  p1?: string;
  p2?: string;
}

function estado(mundo: Mundo): Estado {
  mundo.intentos ??= [];
  mundo.respuestas ??= {};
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

async function preparar(
  mundo: Mundo,
  o: Parameters<typeof prepararRendicion>[1] = {},
): Promise<Rendicion> {
  const e = estado(mundo);
  e.r = await prepararRendicion(await andina(mundo), o);
  return e.r;
}

const rendicion = (mundo: Mundo): Rendicion => exigir(estado(mundo).r, 'la matrícula');

const BUENA = 'Bloquear y etiquetar';
const MALA = 'Seguir trabajando';
const RETRO = 'El bloqueo protege a quien interviene el equipo.';

/** Abre «Evaluación final» del curso como el trabajador. */
async function abrirEvaluacion(page: Page, r: Rendicion): Promise<void> {
  await iniciarSesionEnNavegador(page, r.usuario);
  await page.goto(`/cursos/${r.curso}/evaluacion`);
  await expect(page.getByRole('heading', { name: 'Evaluación final', level: 1 })).toBeVisible();
}

/**
 * En la pantalla: responde las `total` preguntas (las primeras `correctas` bien), confirma el envío
 * y devuelve el cuerpo de POST /intentos/{id}/enviar.
 */
async function responderYEnviarEnPantalla(
  page: Page,
  total: number,
  correctas: number,
): Promise<Record<string, unknown>> {
  for (let k = 0; k < total; k++) {
    await expect(page.getByText(`Pregunta ${k + 1} de ${total}`, { exact: true })).toBeVisible();
    const guardado = page.waitForResponse(
      (r) => r.url().includes('/respuestas') && r.request().method() === 'PUT',
    );
    await page.getByRole('radio', { name: k < correctas ? BUENA : MALA }).check();
    expect((await guardado).status()).toBe(200);
    if (k < total - 1) await page.getByRole('button', { name: 'Siguiente →' }).click();
  }
  await page.getByRole('button', { name: 'Enviar evaluación' }).click();
  const envio = page.waitForResponse(
    (r) => r.url().endsWith('/enviar') && r.request().method() === 'POST',
  );
  await page
    .getByRole('button', { name: `¿Confirmar envío? (${total}/${total} respondidas)` })
    .click();
  const respuesta = await envio;
  expect(respuesta.status()).toBe(200);
  return (await respuesta.json()) as Record<string, unknown>;
}

async function comenzarEnPantalla(page: Page): Promise<Record<string, unknown>> {
  const inicio = page.waitForResponse(
    (r) => /\/matriculas\/[^/]+\/intentos$/.test(r.url()) && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Comenzar evaluación' }).click();
  const r = await inicio;
  expect(r.status()).toBe(201);
  return (await r.json()) as Record<string, unknown>;
}

const auditoriasDe = (entidad: string, accion: string) =>
  bd().registroAuditoria.findMany({
    where: { entidad_id: entidad, accion },
    orderBy: { creado_en: 'asc' },
  });

const intentosDe = (matricula: string) =>
  bd().intento.findMany({ where: { matricula_id: matricula }, orderBy: { creado_en: 'asc' } });

const matriculaDe = (matricula: string) =>
  bd().matricula.findUniqueOrThrow({ where: { id: matricula } });

const intentoExtra = async (maria: string, matricula: string, motivo?: string) =>
  api('POST', `/matriculas/${matricula}/intento-extra`, {
    token: await tokenDe(maria),
    cuerpo: motivo === undefined ? {} : { motivo },
  });

// ── CP-PRO-03 · Evaluación bloqueada sin 100 % (RN-PRO-05) ───────────────────

Dado(exacto('un curso con avance 80 %'), async ({ mundo }) => {
  await preparar(mundo, { estado: 'en_curso', avance: 80 });
});

Cuando(exacto('Pulsa «Rendir evaluación»'), async ({ page, mundo }) => {
  const r = rendicion(mundo);
  await iniciarSesionEnNavegador(page, r.usuario);
  await page.goto(`/cursos/${r.curso}`);
  await page.getByRole('link', { name: 'Rendir evaluación' }).click();
  await expect(page).toHaveURL(new RegExp(`/cursos/${r.curso}/evaluacion$`));
});

Entonces(
  exacto('Muestra «Completa todas las lecciones para rendir la evaluación.»'),
  async ({ page, mundo }) => {
    await expect(
      page.getByText('Completa todas las lecciones para rendir la evaluación.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Comenzar evaluación' })).toHaveCount(0);
    // La API también lo rechaza (409) y no crea el intento.
    const r = rendicion(mundo);
    const inicio = await api('POST', `/matriculas/${r.matricula}/intentos`, {
      token: await tokenDe(r.usuario),
    });
    expect(inicio.estado).toBe(409);
    expect(await bd().intento.count({ where: { matricula_id: r.matricula } })).toBe(0);
  },
);

// ── CP-EVA-01 · Sorteo distinto por intento (RN-EVA-02) ──────────────────────

Dado(exacto('banco de 32 preguntas, sorteo de 10'), async ({ mundo }) => {
  await preparar(mundo, { preguntas: 32, sorteo: 10 });
});

Cuando(exacto('Inicia el intento 1 y anota las preguntas'), async ({ mundo }) => {
  const e = estado(mundo);
  e.intentos.push(await rendir(rendicion(mundo), 3));
});

Cuando(exacto('Inicia el intento 2 (después de 24 h)'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = rendicion(mundo);
  await retroceder(r.matricula, 25);
  e.intentos.push(await iniciar(r.usuario, r.matricula));
});

Entonces(exacto('Cada intento tiene 10 preguntas'), ({ mundo }) => {
  const [uno, dos] = estado(mundo).intentos;
  expect(uno?.preguntas).toHaveLength(10);
  expect(dos?.preguntas).toHaveLength(10);
  expect(new Set(uno?.preguntas.map((p) => p.pregunta_id)).size).toBe(10);
});

Entonces(exacto('El conjunto u orden difiere entre intentos'), ({ mundo }) => {
  const [uno, dos] = estado(mundo).intentos;
  expect(dos?.preguntas.map((p) => p.pregunta_id)).not.toEqual(
    uno?.preguntas.map((p) => p.pregunta_id),
  );
});

// ── CP-EVA-17 y CP-EVA-18 · Sorteo sin repetir entre intentos (RN-EVA-02, P-188 #496) ──────

const idsDe = (i: IntentoVisto | undefined): string[] =>
  i?.preguntas.map((p) => p.pregunta_id) ?? [];

Dado(
  exacto('un trabajador con avance 100 %, un banco de 60 preguntas y un sorteo de 20'),
  async ({ mundo }) => {
    await preparar(mundo, { preguntas: 60, sorteo: 20 });
  },
);

Cuando(exacto('Rinde el intento 1 y desaprueba'), async ({ mundo }) => {
  const intento = await rendir(rendicion(mundo), 3);
  expect(intento.resultado?.aprobado).toBe(false);
  estado(mundo).intentos.push(intento);
});

Cuando(exacto('Rinde el intento 2 después de 24 horas y desaprueba'), async ({ mundo }) => {
  const r = rendicion(mundo);
  await retroceder(r.matricula, 25);
  const intento = await rendir(r, 3);
  expect(intento.resultado?.aprobado).toBe(false);
  estado(mundo).intentos.push(intento);
});

Cuando(exacto('Rinde el intento 3 después de 24 horas'), async ({ mundo }) => {
  const r = rendicion(mundo);
  await retroceder(r.matricula, 25);
  estado(mundo).intentos.push(await rendir(r, 3));
});

Entonces(exacto('Cada uno de los 3 intentos tiene 20 preguntas'), ({ mundo }) => {
  const intentos = estado(mundo).intentos;
  expect(intentos.map((i) => [i.nro, i.preguntas.length])).toEqual([
    [1, 20],
    [2, 20],
    [3, 20],
  ]);
});

Entonces(exacto('Los 3 intentos no repiten ninguna pregunta'), ({ mundo }) => {
  const vistas = estado(mundo).intentos.flatMap(idsDe);
  expect(vistas).toHaveLength(60);
  expect(new Set(vistas).size).toBe(60);
});

Entonces(exacto('Entre los 3 intentos salen las 60 preguntas del banco'), ({ mundo }) => {
  const vistas = estado(mundo).intentos.flatMap(idsDe);
  expect([...vistas].sort()).toEqual([...rendicion(mundo).preguntas].sort());
});

Dado(
  exacto(
    'un trabajador con avance 100 %, un banco de 25 preguntas, un sorteo de 20 y el intento 1 desaprobado hace 25 horas',
  ),
  async ({ mundo }) => {
    const r = await preparar(mundo, { preguntas: 25, sorteo: 20 });
    const uno = await rendir(r, 3);
    expect(uno.resultado?.aprobado).toBe(false);
    await retroceder(r.matricula, 25);
    estado(mundo).intentos.push(uno);
  },
);

Cuando(exacto('Inicia el intento 2'), async ({ mundo }) => {
  const r = rendicion(mundo);
  const dos = await iniciar(r.usuario, r.matricula);
  expect(dos.nro).toBe(2);
  estado(mundo).intentos.push(dos);
});

Entonces(
  exacto('El intento 2 trae las 5 preguntas que no salieron en el intento 1'),
  ({ mundo }) => {
    const [uno, dos] = estado(mundo).intentos;
    const noVistas = rendicion(mundo).preguntas.filter((id) => !idsDe(uno).includes(id));
    expect(noVistas).toHaveLength(5);
    expect(
      idsDe(dos)
        .filter((id) => noVistas.includes(id))
        .sort(),
    ).toEqual([...noVistas].sort());
  },
);

Entonces(exacto('Lo completa con 15 preguntas del intento 1'), ({ mundo }) => {
  const [uno, dos] = estado(mundo).intentos;
  expect(idsDe(dos)).toHaveLength(20);
  expect(idsDe(dos).filter((id) => idsDe(uno).includes(id))).toHaveLength(15);
});

Entonces(exacto('No repite ninguna pregunta dentro del intento'), ({ mundo }) => {
  const dos = estado(mundo).intentos[1];
  expect(new Set(idsDe(dos)).size).toBe(idsDe(dos).length);
});

// ── CP-EVA-02 · Cálculo de nota (RN-EVA-03) ──────────────────────────────────

Dado(exacto('un intento de 10 preguntas'), async ({ mundo }) => {
  await preparar(mundo, { preguntas: 10, sorteo: 10 });
});

Cuando(exacto('Responde 7 correctas y envía'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirEvaluacion(page, rendicion(mundo));
  await comenzarEnPantalla(page);
  e.envioEnPantalla = await responderYEnviarEnPantalla(page, 10, 7);
});

Entonces(exacto('Nota 14.0 → Aprobado'), async ({ page, mundo }) => {
  await expect(page.getByText('14.0', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '¡Aprobaste la evaluación!' })).toBeVisible();
  await expect(page.getByText('Aprobado', { exact: true })).toBeVisible();
  const m = await matriculaDe(rendicion(mundo).matricula);
  expect(m.estado).toBe('aprobado');
  expect(Number(m.nota_final)).toBe(14);
});

Entonces(exacto('Se emite certificado'), async ({ page, mundo }) => {
  // HU-T08 (#70, P-103 #201): en la misma transacción que aprueba la matrícula.
  const c = await bd().certificado.findUniqueOrThrow({
    where: { matricula_id: rendicion(mundo).matricula },
  });
  expect(c.estado).toBe('vigente');
  expect(Number(c.nota)).toBe(14);
  await expect(page.getByRole('link', { name: 'Ver mi certificado' }).last()).toBeVisible();
});

// ── CP-EVA-03 · Múltiple sin puntaje parcial (RN-EVA-03) ─────────────────────

Dado(exacto('una pregunta múltiple con correctas A, B, D'), async ({ mundo }) => {
  const r = await preparar(mundo, { preguntas: 5, sorteo: 5, tipo: 'multiple' });
  // Cuatro alternativas: A, B y D correctas; C incorrecta.
  for (const pregunta of r.preguntas) {
    await bd().alternativa.deleteMany({ where: { pregunta_id: pregunta } });
    await bd().alternativa.createMany({
      data: [
        { pregunta_id: pregunta, letra: 'A', texto: 'Usar arnés', es_correcta: true },
        { pregunta_id: pregunta, letra: 'B', texto: 'Anclar la línea de vida', es_correcta: true },
        {
          pregunta_id: pregunta,
          letra: 'C',
          texto: 'Trabajar sin supervisión',
          es_correcta: false,
        },
        { pregunta_id: pregunta, letra: 'D', texto: 'Revisar el equipo', es_correcta: true },
      ],
    });
  }
});

Cuando(exacto('Marca A y B'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = rendicion(mundo);
  const intento = await iniciar(r.usuario, r.matricula);
  const respuestas = intento.preguntas.map((p) => ({
    pregunta_id: p.pregunta_id,
    alternativas: p.alternativas
      .filter((a) => a.texto === 'Usar arnés' || a.texto === 'Anclar la línea de vida')
      .map((a) => a.id),
  }));
  const guardado = await api('PUT', `/intentos/${intento.id}/respuestas`, {
    token: await tokenDe(r.usuario),
    cuerpo: { respuestas },
  });
  expect(guardado.estado).toBe(200);
  e.intentos.push(await enviar(r.usuario, intento.id));
});

Entonces(exacto('La pregunta cuenta como incorrecta'), ({ mundo }) => {
  const [enviado] = estado(mundo).intentos;
  expect(enviado?.resultado).toMatchObject({ correctas: 0, nota: 0 });
  for (const p of enviado?.preguntas ?? []) {
    expect(p.marcadas).toHaveLength(2);
    expect(p.correcta).toBe(false);
  }
});

// ── CP-EVA-04 · Espera de 24 horas entre intentos (RN-EVA-05) ────────────────

Dado(exacto('intento 1 desaprobado hace 2 horas'), async ({ mundo }) => {
  const r = await preparar(mundo);
  await rendir(r, 3);
  await retroceder(r.matricula, 2);
});

Entonces(
  exacto('Muestra «Podrás volver a intentarlo el {fecha} a las {hora}.»'),
  async ({ page, mundo }) => {
    const r = rendicion(mundo);
    const [uno] = await intentosDe(r.matricula);
    const desde = new Date(exigir(uno?.enviado_en ?? undefined, 'el envío').getTime() + 24 * HORA);
    const { fecha, hora } = fechaYHoraLima(desde);
    await expect(
      page.getByText(`Podrás volver a intentarlo el ${fecha} a las ${hora}.`),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Comenzar evaluación' })).toHaveCount(0);
  },
);

// ── CP-EVA-05 · Tres intentos desaprobados (RN-EVA-05) ───────────────────────

Dado(exacto('intentos 1 y 2 con nota < 14'), async ({ mundo }) => {
  const r = await preparar(mundo);
  for (let k = 0; k < 2; k++) {
    await retroceder(r.matricula, 25);
    await rendir(r, 5);
  }
  await retroceder(r.matricula, 25);
});

Cuando(exacto('Rinde el intento 3 con nota 12'), async ({ mundo }) => {
  const tercero = await rendir(rendicion(mundo), 6);
  expect(tercero.resultado?.nota).toBe(12);
  estado(mundo).intentos.push(tercero);
});

Entonces(exacto('Matrícula en estado desaprobado'), async ({ mundo }) => {
  expect((await matriculaDe(rendicion(mundo).matricula)).estado).toBe('desaprobado');
});

Entonces(exacto('El botón de evaluación desaparece'), async ({ page, mundo }) => {
  await abrirEvaluacion(page, rendicion(mundo));
  await expect(
    page.getByText(
      'Ya usaste tus 3 intentos. Tu administrador puede habilitarte un intento extra.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Comenzar evaluación' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Nuevo intento/ })).toHaveCount(0);
});

Entonces(exacto('El admin ve al trabajador en «Requieren acción»'), async ({ page, mundo }) => {
  // María Fuentes abre Calificaciones (HU-A06, #72) y filtra «Requieren acción» (RN-CER-07).
  await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
  await page.goto('/admin/calificaciones');
  await page.getByRole('button', { name: /^Requieren acción · \d+$/ }).click();
  const fila = page
    .getByRole('list', { name: 'Trabajadores' })
    .getByRole('button', { expanded: false })
    .filter({ hasText: 'Juan Pérez' });
  await expect(fila).toHaveCount(1);
  await expect(fila).toContainText('Desaprobado');
  await fila.click();
  const curso = page.getByRole('row').filter({ hasText: 'Bloqueo y etiquetado de energías' });
  await expect(curso.locator('td[data-etiqueta="Intentos"]')).toHaveText('3');
  // El intento extra se da en «Matriculados» del curso (HU-T06; propuesta de P-82, #160).
  await curso.getByRole('link', { name: /^Ver a Juan Pérez en Matriculados/ }).click();
  await expect(page).toHaveURL(/\/admin\/cursos\/[0-9a-f-]+\/matriculados\?q=\d{8}$/);
  await expect(
    page.getByRole('button', { name: 'Habilitar intento extra a Juan Pérez' }),
  ).toBeVisible();
});

// ── CP-EVA-06 · Intento extra por admin (RN-EVA-05, decisión #22) ─────────────

Dado(exacto('una matrícula desaprobada'), async ({ mundo }) => {
  await agotarIntentos(await preparar(mundo));
});

Cuando(exacto('Pulsa «Habilitar intento extra»'), async ({ page, mundo }) => {
  const r = rendicion(mundo);
  await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
  await page.goto(`/admin/cursos/${r.curso}/matriculados`);
  await expect(page.getByRole('heading', { name: 'Matriculados', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: /^Habilitar intento extra a Juan/ }).click();
  const dialogo = page.getByRole('dialog', { name: 'Habilitar intento extra' });
  // Sin motivo no se habilita (RN-EVA-10).
  await dialogo.getByRole('button', { name: 'Habilitar intento' }).click();
  await expect(dialogo.getByText('Escribe el motivo.')).toBeVisible();
  await dialogo.getByLabel('Motivo').fill('Estuvo de descanso médico durante la capacitación.');
  await dialogo.getByRole('button', { name: 'Habilitar intento' }).click();
  await expect(page.getByText(/^Habilitaste un intento extra a Juan/)).toBeVisible();
});

Entonces(
  exacto('El trabajador puede rendir 1 vez más de inmediato, sin esperar 24 horas (decisión #22)'),
  async ({ mundo }) => {
    const r = rendicion(mundo);
    const estadoApi = await estadoEvaluacion(r.usuario, r.matricula);
    expect(estadoApi.cuerpo).toMatchObject({
      habilitada: true,
      matricula: { intentos_restantes: 1, puede_rendir_desde: null },
    });
    const cuarto = await iniciar(r.usuario, r.matricula);
    expect(cuarto.nro).toBe(4);
  },
);

Entonces(exacto('Queda registro de auditoría con el motivo'), async ({ mundo }) => {
  const [registro] = await auditoriasDe(rendicion(mundo).matricula, 'evaluacion.intento_extra');
  expect(registro?.usuario_id).toBe((await andina(mundo)).maria);
  expect(registro?.despues).toMatchObject({
    motivo: 'Estuvo de descanso médico durante la capacitación.',
  });
});

// ── CP-EVA-07 · Tiempo límite vence (RN-EVA-06) ──────────────────────────────

Dado(exacto('evaluación con 15 min, 6 respondidas de 10'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = await preparar(mundo, { tiempo: 15 });
  const intento = await iniciar(r.usuario, r.matricula);
  await responder(r.usuario, intento, 6, 6);
  e.intentos.push(intento);
});

Cuando(exacto('Deja pasar el tiempo'), async ({ mundo }) => {
  // 16 minutos después: la API cierra el intento al consultarlo (y el job cada 15 min).
  await retroceder(rendicion(mundo).matricula, 16 / 60);
});

Entonces(exacto('Se envía sola y califica 4 sin responder como incorrectas'), async ({ mundo }) => {
  const r = rendicion(mundo);
  const [intento] = estado(mundo).intentos;
  const visto = await api('GET', `/intentos/${exigir(intento, 'el intento').id}`, {
    token: await tokenDe(r.usuario),
  });
  expect(visto.cuerpo).toMatchObject({
    estado: 'expirado',
    respondidas: 6,
    resultado: { correctas: 6, total: 10, nota: 12, aprobado: false },
  });
  // Ya no acepta respuestas.
  const tarde = await api('PUT', `/intentos/${exigir(intento, 'el intento').id}/respuestas`, {
    token: await tokenDe(r.usuario),
    cuerpo: { respuestas: [] },
  });
  expect(tarde.estado).toBe(409);
});

// ── CP-EVA-08 · Mejor nota cuenta (RN-EVA-08) ────────────────────────────────

Dado(exacto('intento 1 = 15, intento 2 no aplica (ya aprobado)'), async ({ mundo }) => {
  const r = await preparar(mundo, { preguntas: 20, sorteo: 20 });
  expect((await rendir(r, 15)).resultado?.nota).toBe(15);
  const segundo = await api('POST', `/matriculas/${r.matricula}/intentos`, {
    token: await tokenDe(r.usuario),
  });
  expect(segundo.estado).toBe(409);
  expect(segundo.cuerpo).toMatchObject({ error: { mensaje: 'Ya aprobaste esta evaluación.' } });
});

Cuando(exacto('Revisa Calificaciones'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = rendicion(mundo);
  e.respuestas.calificaciones = await estadoEvaluacion(r.usuario, r.matricula);
});

Entonces(exacto('Nota final 15'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.respuestas.calificaciones?.cuerpo).toMatchObject({
    mejor_nota: 15,
    aprobado: true,
    matricula: { nota_final: 15, estado: 'aprobado' },
  });
  expect(Number((await matriculaDe(rendicion(mundo).matricula)).nota_final)).toBe(15);
});

// ── CP-EVA-10 · Retomar el intento en otro dispositivo (RN-EVA-07) ───────────

Dado(
  exacto('un intento en_curso con 4 de 10 preguntas respondidas en el celular'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = await preparar(mundo);
    const intento = await iniciar(r.usuario, r.matricula);
    await responder(r.usuario, intento, 4, 4);
    e.intentos.push(intento);
  },
);

Cuando(exacto('Abre la evaluación en una computadora'), async ({ page, mundo }) => {
  const r = rendicion(mundo);
  await abrirEvaluacion(page, r);
  await page.getByRole('button', { name: 'Continuar evaluación' }).click();
  // Sigue en la primera sin responder.
  await expect(page.getByText('Pregunta 5 de 10', { exact: true })).toBeVisible();
});

Cuando(
  exacto('Llama a POST /v1/matriculas/{id}/intentos con ese intento todavía abierto'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = rendicion(mundo);
    e.respuestas.segundo = await api('POST', `/matriculas/${r.matricula}/intentos`, {
      token: await tokenDe(r.usuario),
    });
  },
);

Entonces(
  exacto('Ve las mismas 10 preguntas, en el mismo orden y con sus 4 respuestas'),
  async ({ page, mundo }) => {
    const r = rendicion(mundo);
    const [original] = estado(mundo).intentos;
    const preguntas = exigir(original, 'el intento').preguntas;
    const visto = await api('GET', `/intentos/${exigir(original, 'el intento').id}`, {
      token: await tokenDe(r.usuario),
    });
    const vistas = (visto.cuerpo as unknown as IntentoVisto).preguntas;
    expect(vistas.map((p) => p.pregunta_id)).toEqual(preguntas.map((p) => p.pregunta_id));
    expect(vistas.filter((p) => p.marcadas.length > 0)).toHaveLength(4);
    // En la pantalla: cuatro puntos respondidos y la primera pregunta con su marca.
    await expect(page.getByRole('button', { name: /, respondida$/ })).toHaveCount(4);
    await page.getByRole('button', { name: 'Pregunta 1, respondida' }).click();
    await expect(page.getByText(preguntas[0]?.enunciado ?? '')).toBeVisible();
    await expect(page.getByRole('radio', { name: BUENA })).toBeChecked();
  },
);

Entonces(exacto('El segundo inicio responde 409 y no se crea otro intento'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.respuestas.segundo?.estado).toBe(409);
  expect(await bd().intento.count({ where: { matricula_id: rendicion(mundo).matricula } })).toBe(1);
});

// ── CP-EVA-11 y CP-EVA-12 · Respuestas al enviar (RN-EVA-09) ─────────────────

Dado(exacto('una evaluación con mostrar_respuestas = false'), async ({ mundo }) => {
  await preparar(mundo, { mostrar: false });
});

Dado(exacto('una evaluación con mostrar_respuestas = true'), async ({ mundo }) => {
  await preparar(mundo, { mostrar: true });
});

Cuando(exacto('Envía el intento'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirEvaluacion(page, rendicion(mundo));
  await comenzarEnPantalla(page);
  e.envioEnPantalla = await responderYEnviarEnPantalla(page, 10, 7);
});

Entonces(exacto('Ve su nota y si aprobó'), async ({ page }) => {
  await expect(page.getByText('14.0', { exact: true })).toBeVisible();
  await expect(page.getByText('Aprobado', { exact: true })).toBeVisible();
});

Entonces(
  exacto('Ni la pantalla ni la respuesta de la API traen las correctas o la retroalimentación'),
  async ({ page, mundo }) => {
    const cuerpo = JSON.stringify(exigir(estado(mundo).envioEnPantalla, 'el envío'));
    expect(cuerpo).not.toContain('es_correcta');
    expect(cuerpo).not.toContain('retroalimentacion');
    expect(cuerpo).not.toContain(RETRO);
    await expect(page.getByText('Respuesta correcta:', { exact: false })).toHaveCount(0);
    await expect(page.getByText(RETRO)).toHaveCount(0);
  },
);

Cuando(exacto('Inicia el intento'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirEvaluacion(page, rendicion(mundo));
  e.inicioEnPantalla = await comenzarEnPantalla(page);
});

Cuando(exacto('Responde y lo envía'), async ({ page, mundo }) => {
  estado(mundo).envioEnPantalla = await responderYEnviarEnPantalla(page, 10, 7);
});

Entonces(exacto('Antes de enviar, la API no revela las correctas'), ({ mundo }) => {
  const cuerpo = JSON.stringify(exigir(estado(mundo).inicioEnPantalla, 'el inicio'));
  expect(cuerpo).not.toContain('es_correcta');
  expect(cuerpo).not.toContain(RETRO);
});

Entonces(
  exacto('Al enviar ve las respuestas correctas y la retroalimentación de cada pregunta'),
  async ({ page }) => {
    const lista = page.getByRole('list', { name: 'Respuestas' });
    await expect(lista.getByRole('listitem')).toHaveCount(10);
    await expect(lista.getByText('Correcto.', { exact: true })).toHaveCount(7);
    await expect(lista.getByText(`Respuesta correcta: ${BUENA}`)).toHaveCount(3);
    await expect(lista.getByText(RETRO)).toHaveCount(10);
  },
);

// ── CP-EVA-14 · Anular un intento y volver a rendir sin esperar (RN-EVA-10) ──

Dado(
  exacto('un trabajador con el intento 1 desaprobado hace 25 horas y el intento 2 en_curso'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = await preparar(mundo);
    await rendir(r, 3);
    await retroceder(r.matricula, 25);
    e.intentos.push(await iniciar(r.usuario, r.matricula));
  },
);

Cuando(exacto('Llama a POST /v1/intentos/{id}/anular sin motivo'), async ({ mundo }) => {
  const e = estado(mundo);
  const [segundo] = e.intentos;
  e.respuestas.sinMotivo = await api(
    'POST',
    `/intentos/${exigir(segundo, 'el intento').id}/anular`,
    {
      token: await tokenDe((await andina(mundo)).maria),
      cuerpo: {},
    },
  );
});

Cuando(exacto('Lo llama con motivo'), async ({ mundo }) => {
  const e = estado(mundo);
  const [segundo] = e.intentos;
  e.respuestas.conMotivo = await api(
    'POST',
    `/intentos/${exigir(segundo, 'el intento').id}/anular`,
    {
      token: await tokenDe((await andina(mundo)).maria),
      cuerpo: { motivo: 'Se cortó la luz en la planta durante la evaluación.' },
    },
  );
});

Cuando(exacto('El trabajador inicia un intento'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = rendicion(mundo);
  e.respuestas.nuevo = await api('POST', `/matriculas/${r.matricula}/intentos`, {
    token: await tokenDe(r.usuario),
  });
});

Entonces(exacto('Sin motivo no se anula'), ({ mundo }) => {
  const r = estado(mundo).respuestas.sinMotivo;
  expect(r?.estado).toBe(422);
  expect(r?.cuerpo).toMatchObject({
    error: { codigo: 'VALIDACION', fields: [{ campo: 'motivo', mensaje: 'Escribe el motivo.' }] },
  });
});

Entonces(exacto('Con motivo el intento queda anulado y auditado'), async ({ mundo }) => {
  const e = estado(mundo);
  const segundo = exigir(e.intentos[0], 'el intento');
  expect(e.respuestas.conMotivo?.estado).toBe(200);
  expect((await bd().intento.findUniqueOrThrow({ where: { id: segundo.id } })).estado).toBe(
    'anulado',
  );
  const [registro] = await auditoriasDe(segundo.id, 'evaluacion.anular_intento');
  expect(registro?.despues).toMatchObject({
    motivo: 'Se cortó la luz en la planta durante la evaluación.',
  });
});

Entonces(
  exacto('El trabajador inicia otro intento de inmediato, sin esperar 24 horas'),
  ({ mundo }) => {
    expect(estado(mundo).respuestas.nuevo?.estado).toBe(201);
  },
);

Entonces(
  exacto('El anulado no cuenta: lleva usado 1 intento y el nuevo es el segundo'),
  ({ mundo }) => {
    expect(estado(mundo).respuestas.nuevo?.cuerpo).toMatchObject({
      nro: 2,
      matricula: { intentos_usados: 1 },
    });
  },
);

// ── CP-EVA-15 · Intento sin tiempo límite abandonado (RN-EVA-06) ─────────────

Dado(
  exacto(
    'una evaluación sin tiempo límite y un intento en_curso iniciado hace 24 horas, con 6 de 10 respondidas, las 6 correctas',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = await preparar(mundo, { tiempo: null });
    const intento = await iniciar(r.usuario, r.matricula);
    await responder(r.usuario, intento, 6, 6);
    await retroceder(r.matricula, 24 + 1 / 60);
    e.intentos.push(intento);
  },
);

Cuando(exacto('Corre el proceso de cierre'), async ({ mundo }) => {
  // El job «evaluacion-cierre» corre cada 15 minutos dentro de la API; el mismo cierre se aplica
  // en cada consulta de la matrícula, que es lo que la prueba puede disparar desde fuera.
  const e = estado(mundo);
  const r = rendicion(mundo);
  e.respuestas.cierre = await estadoEvaluacion(r.usuario, r.matricula);
  expect(e.respuestas.cierre.estado).toBe(200);
});

Entonces(exacto('El intento pasa a expirado'), async ({ mundo }) => {
  const [intento] = estado(mundo).intentos;
  const fila = await bd().intento.findUniqueOrThrow({
    where: { id: exigir(intento, 'el intento').id },
  });
  expect(fila.estado).toBe('expirado');
});

Entonces(exacto('Se califica con 12.0'), async ({ mundo }) => {
  const [intento] = estado(mundo).intentos;
  const fila = await bd().intento.findUniqueOrThrow({
    where: { id: exigir(intento, 'el intento').id },
  });
  expect(Number(fila.nota)).toBe(12);
  expect(fila.aprobado).toBe(false);
});

Entonces(exacto('Cuenta como uno de los 3 intentos'), ({ mundo }) => {
  expect(estado(mundo).respuestas.cierre?.cuerpo).toMatchObject({
    intento_en_curso: null,
    matricula: { intentos_usados: 1, intentos_restantes: 2 },
  });
});

// ── CP-EVA-16 · El intento extra no espera 24 horas (RN-EVA-05) ──────────────

Dado(
  exacto('una matrícula desaprobada cuyo tercer intento se envió hace 1 hora'),
  async ({ mundo }) => {
    await agotarIntentos(await preparar(mundo), 1);
  },
);

Cuando(exacto('El admin habilita un intento extra con motivo'), async ({ mundo }) => {
  const r = rendicion(mundo);
  const extra = await intentoExtra(
    (await andina(mundo)).maria,
    r.matricula,
    'Reprogramado por turno de noche.',
  );
  expect(extra.estado, JSON.stringify(extra.cuerpo)).toBe(200);
});

Cuando(exacto('El trabajador lo inicia de inmediato y desaprueba'), async ({ mundo }) => {
  const e = estado(mundo);
  const cuarto = await rendir(rendicion(mundo), 3);
  expect(cuarto.resultado?.aprobado).toBe(false);
  e.intentos.push(cuarto);
});

Cuando(exacto('El admin habilita otro'), async ({ mundo }) => {
  const r = rendicion(mundo);
  const maria = (await andina(mundo)).maria;
  const extra = await intentoExtra(maria, r.matricula, 'Segundo intento extra por reprogramación.');
  expect(extra.estado, JSON.stringify(extra.cuerpo)).toBe(200);
  // Uno a la vez: con un extra pendiente, otro responde 409 TRANSICION_INVALIDA.
  const doble = await intentoExtra(maria, r.matricula, 'Uno más.');
  expect(doble.estado).toBe(409);
  expect(doble.cuerpo).toMatchObject({ error: { codigo: 'TRANSICION_INVALIDA' } });
});

Entonces(exacto('El trabajador puede rendir sin esperar'), async ({ mundo }) => {
  const r = rendicion(mundo);
  const quinto = await iniciar(r.usuario, r.matricula);
  expect(quinto.nro).toBe(5);
});

Entonces(exacto('Se habilitan de uno en uno y sin tope'), async ({ mundo }) => {
  const r = rendicion(mundo);
  expect(await bd().intento.count({ where: { matricula_id: r.matricula } })).toBe(5);
});

Entonces(exacto('Cada uno queda auditado con su motivo'), async ({ mundo }) => {
  const registros = await auditoriasDe(rendicion(mundo).matricula, 'evaluacion.intento_extra');
  expect(registros.map((a) => (a.despues as { motivo?: string }).motivo)).toEqual([
    'Reprogramado por turno de noche.',
    'Segundo intento extra por reprogramación.',
  ]);
});

// ── CP-BAN-13 · Cambiar el banco no altera intentos rendidos (RN-BAN-06) ─────

Dado(
  exacto('un intento enviado con nota 16.0 que incluyó las preguntas P1 y P2'),
  async ({ mundo }) => {
    const e = estado(mundo);
    // Banco de 5 y sorteo de 5: el intento incluye todas, P1 y P2 entre ellas.
    const r = await preparar(mundo, { preguntas: 5, sorteo: 5 });
    [e.p1, e.p2] = r.preguntas;
    const rendido = await rendir(r, 4);
    expect(rendido.resultado?.nota).toBe(16);
    e.intentos.push(rendido);
  },
);

Cuando(exacto('Edita el enunciado y la respuesta correcta de P1'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = await api('PATCH', `/preguntas/${exigir(e.p1, 'P1')}`, {
    token: await tokenDe((await andina(mundo)).maria),
    cuerpo: {
      enunciado: '¿Qué se hace antes de intervenir un equipo energizado?',
      alternativas: [
        { texto: BUENA, es_correcta: false },
        { texto: 'Avisar al supervisor', es_correcta: true },
        { texto: MALA, es_correcta: false },
      ],
    },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});

Cuando(exacto('Elimina P2'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = await api('DELETE', `/preguntas/${exigir(e.p2, 'P2')}`, {
    token: await tokenDe((await andina(mundo)).maria),
  });
  expect(r.estado).toBe(204);
});

Cuando(exacto('Consulta el intento ya rendido'), async ({ mundo }) => {
  const e = estado(mundo);
  e.respuestas.rendido = await api('GET', `/intentos/${exigir(e.intentos[0], 'el intento').id}`, {
    token: await tokenDe((await andina(mundo)).maria),
  });
  expect(e.respuestas.rendido.estado).toBe(200);
});

Entonces(exacto('El intento conserva la nota 16.0'), ({ mundo }) => {
  expect(estado(mundo).respuestas.rendido?.cuerpo).toMatchObject({ resultado: { nota: 16 } });
});

Entonces(
  exacto('Conserva P1 y P2 con el texto, las alternativas y las correctas que tenían al rendirlo'),
  ({ mundo }) => {
    const e = estado(mundo);
    const original = exigir(e.intentos[0], 'el intento');
    const visto = e.respuestas.rendido?.cuerpo as unknown as IntentoVisto;
    for (const id of [exigir(e.p1, 'P1'), exigir(e.p2, 'P2')]) {
      const antes = original.preguntas.find((p) => p.pregunta_id === id);
      const ahora = visto.preguntas.find((p) => p.pregunta_id === id);
      expect(ahora?.enunciado).toBe(antes?.enunciado);
      expect(ahora?.alternativas.map((a) => a.texto)).toEqual(
        antes?.alternativas.map((a) => a.texto),
      );
      expect(ahora?.alternativas.find((a) => a.es_correcta)?.texto).toBe(BUENA);
    }
  },
);

Entonces(exacto('Los intentos nuevos usan P1 corregida y no sortean P2'), async ({ mundo }) => {
  const e = estado(mundo);
  const r = rendicion(mundo);
  // Otra pregunta para que el banco vuelva a tener 5 vigentes; rinde otro trabajador.
  await crearPregunta(r.banco, { enunciado: 'Pregunta nueva de bloqueo y etiquetado' });
  const a = await andina(mundo);
  const norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
  const matricula = await matricularCompleto(a.empresa, norma, r.curso);
  const nuevo = await iniciar(norma, matricula);
  expect(nuevo.preguntas.map((p) => p.pregunta_id)).not.toContain(exigir(e.p2, 'P2'));
  expect(nuevo.preguntas.find((p) => p.pregunta_id === e.p1)?.enunciado).toBe(
    '¿Qué se hace antes de intervenir un equipo energizado?',
  );
});
