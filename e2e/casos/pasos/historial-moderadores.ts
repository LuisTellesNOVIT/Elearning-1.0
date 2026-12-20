/**
 * CP-COM-23 y CP-COM-24 (T-84 #439, P-178 #433 puntos 6 y 7, P-182 #450): «📋 Historial» de mis
 * preguntas en el reproductor, que se pide solo al abrir su pestaña, y «Moderan: …» en el resumen de la
 * comunidad. Las comunidades y las publicaciones se crean con la API, como en la plataforma.
 *
 * «La pantalla funciona en 360 px de ancho» es un paso compartido de reportes.ts: cada escenario deja
 * su revisión en `mundo.revisar360`.
 */
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const EN_CURSO = '¿Cada cuánto se cambia la línea de vida del arnés?';
const EN_TEMA = '¿Qué casco uso para trabajar en altura?';
const SIN_CURSO = '¿Dónde reporto un extintor vencido?';
const DE_ROSA = '¿Quién firma el permiso de trabajo en altura?';
const HISTORIAL = '📋 Historial';
const LISTA = 'Mis preguntas de este curso';

interface EscenarioHistorial {
  carlos: string;
  rosa: string;
  altura: CursoE2e;
  tema: string;
  vio: {
    notasAlAbrir?: boolean;
    pedidosAntes?: number;
    preguntas?: string[];
    elegida?: string;
    otroAutor?: RespuestaApi;
  };
}
interface EscenarioModeradores {
  carlos: string;
  vio: { planta?: string; lima?: string };
}

const historial = (mundo: Mundo): EscenarioHistorial => {
  const e = mundo.historialPreguntas as EscenarioHistorial | undefined;
  if (e === undefined) throw new Error('El escenario de CP-COM-23 no preparó sus datos.');
  return e;
};
const moderadores = (mundo: Mundo): EscenarioModeradores => {
  const e = mundo.moderadoresComunidad as EscenarioModeradores | undefined;
  if (e === undefined) throw new Error('El escenario de CP-COM-24 no preparó sus datos.');
  return e;
};

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function en360(page: Page, revisar: () => Promise<void>): Promise<void> {
  const antes = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  try {
    await revisar();
    expect(await sinDesborde(page)).toBe(true);
  } finally {
    if (antes) await page.setViewportSize(antes);
  }
}

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

/** POST con la sesión de esa persona; devuelve el id creado. */
async function crear(usuario: string, ruta: string, cuerpo: Record<string, unknown>) {
  const r = await api('POST', ruta, { token: await tokenDe(usuario), cuerpo });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  return String(r.cuerpo.id);
}

async function abrirLeccion(page: Page, e: EscenarioHistorial): Promise<void> {
  await page.goto(`/cursos/${e.altura.id}/lecciones/${e.altura.lecciones[0] ?? ''}`);
  await expect(page.getByText('Avance guardado')).toBeVisible({ timeout: 20_000 });
  // La comunidad llega aparte; con su enlace a la vista, la carga de la lección terminó.
  await expect(page.getByRole('link', { name: 'Preguntar en la comunidad' })).toBeVisible({
    timeout: 20_000,
  });
}

// ── CP-COM-23 ────────────────────────────────────────────────────────────────

Dado(
  exacto(
    'Carlos y Rosa, trabajadores de Empresa Andina matriculados en «Trabajos en altura», que preguntaron en la comunidad de ese curso, y Carlos también en la comunidad «Seguridad en planta», una vez con ese curso relacionado y otra sin curso',
  ),
  async ({ mundo }) => {
    const a = await crearAndina();
    const categoria = await crearCategoria(`Seguridad ${String(Date.now())}`);
    const altura = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: a.empresa,
      lecciones: 1,
    });
    const carlos = await trabajador(a.empresa, 'Carlos', 'Huamán');
    const rosa = await trabajador(a.empresa, 'Rosa', 'Delgado');
    for (const usuario of [carlos, rosa]) {
      await crearMatricula({ empresa: a.empresa, usuario, curso: altura.id, estado: 'en_curso' });
    }
    const delCurso = await crear(a.maria, '/comunidades', {
      nombre: 'Trabajos en altura – Andina',
      tipo: 'curso',
      curso_id: altura.id,
    });
    const tema = await crear(a.maria, '/comunidades', {
      nombre: 'Seguridad en planta',
      tipo: 'tema',
      abierta: true,
    });
    const enCurso = `/comunidades/${delCurso}/publicaciones`;
    const enTema = `/comunidades/${tema}/publicaciones`;
    const primera = await crear(carlos, enCurso, { tipo: 'pregunta', texto: EN_CURSO });
    await crear(rosa, enCurso, { tipo: 'pregunta', texto: DE_ROSA });
    await crear(rosa, `/publicaciones/${primera}/comentarios`, { texto: 'Cada 6 meses.' });
    await crear(carlos, enTema, { tipo: 'pregunta', texto: EN_TEMA, curso_id: altura.id });
    await crear(carlos, enTema, { tipo: 'pregunta', texto: SIN_CURSO });
    const e: EscenarioHistorial = { carlos, rosa, altura, tema, vio: {} };
    mundo.historialPreguntas = e;
    mundo.revisar360 = (page: Page) =>
      en360(page, async () => {
        await abrirLeccion(page, e);
        await page.getByRole('tab', { name: HISTORIAL }).click();
        await expect(page.getByRole('list', { name: LISTA })).toBeVisible({ timeout: 20_000 });
      });
  },
);

Cuando(exacto('Carlos abre una lección de «Trabajos en altura»'), async ({ page, mundo }) => {
  const e = historial(mundo);
  await iniciarSesionEnNavegador(page, e.carlos);
  let pedidos = 0;
  const contar = (r: { url: () => string }) => {
    if (new URL(r.url()).pathname.endsWith('/publicaciones')) pedidos += 1;
  };
  await abrirLeccion(page, e);
  // Se mide una carga completa de la lección, ya fuera de Inicio (que sí pide publicaciones).
  page.on('request', contar);
  await abrirLeccion(page, e);
  page.off('request', contar);
  e.vio.pedidosAntes = pedidos;
  e.vio.notasAlAbrir =
    (await page.getByRole('tab', { name: '📝 Mis notas' }).getAttribute('aria-selected')) ===
    'true';
});

Cuando(exacto('Pulsa la pestaña «📋 Historial»'), async ({ page, mundo }) => {
  await page.getByRole('tab', { name: HISTORIAL }).click();
  const lista = page.getByRole('list', { name: LISTA });
  await expect(lista).toBeVisible({ timeout: 20_000 });
  historial(mundo).vio.preguntas = await lista.getByRole('listitem').allTextContents();
});

Cuando(exacto('Pulsa su pregunta de «Seguridad en planta»'), async ({ page, mundo }) => {
  const e = historial(mundo);
  await page.getByRole('link', { name: EN_TEMA }).click();
  await expect(page).toHaveURL(new RegExp(`/comunidades\\?comunidad=${e.tema}&publicacion=`));
  const elegida = page
    .getByRole('navigation', { name: 'Tus comunidades' })
    .locator('button[aria-pressed="true"]');
  await expect(elegida).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText(EN_TEMA).first()).toBeVisible({ timeout: 20_000 });
  e.vio.elegida = (await elegida.textContent()) ?? '';
});

Cuando(
  exacto('Pide GET /v1/comunidades/{id}/publicaciones con autor igual al id de Rosa'),
  async ({ mundo }) => {
    const e = historial(mundo);
    e.vio.otroAutor = await api('GET', `/comunidades/${e.tema}/publicaciones?autor=${e.rosa}`, {
      token: await tokenDe(e.carlos),
    });
  },
);

Entonces(
  exacto('La lección abre en «📝 Mis notas» y no pide el historial hasta abrir su pestaña'),
  ({ mundo }) => {
    const { notasAlAbrir, pedidosAntes } = historial(mundo).vio;
    expect({ notasAlAbrir, pedidosAntes }).toEqual({ notasAlAbrir: true, pedidosAntes: 0 });
  },
);

Entonces(
  exacto(
    'El historial muestra sus 2 preguntas del curso, la más reciente primero, con su comunidad y «1 respuesta» en la que respondió Rosa',
  ),
  ({ mundo }) => {
    const filas = historial(mundo).vio.preguntas ?? [];
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('Seguridad en planta');
    expect(filas[0]).toContain(EN_TEMA);
    expect(filas[0]).toContain('0 respuestas');
    expect(filas[1]).toContain('Trabajos en altura – Andina');
    expect(filas[1]).toContain(EN_CURSO);
    expect(filas[1]).toMatch(/ 1 respuesta$/);
  },
);

Entonces(exacto('No muestra la pregunta de Rosa ni la suya sin curso relacionado'), ({ mundo }) => {
  const todo = (historial(mundo).vio.preguntas ?? []).join(' ');
  expect(todo).not.toContain(DE_ROSA);
  expect(todo).not.toContain(SIN_CURSO);
});

Entonces(exacto('La pregunta abre Comunidades en «Seguridad en planta»'), ({ mundo }) => {
  expect(historial(mundo).vio.elegida).toContain('Seguridad en planta');
});

Entonces(
  exacto('La API responde 422 VALIDACION «El filtro autor solo admite «yo».»'),
  ({ mundo }) => {
    const r = historial(mundo).vio.otroAutor;
    expect(r?.estado).toBe(422);
    expect(JSON.stringify(r?.cuerpo)).toContain('VALIDACION');
    expect(JSON.stringify(r?.cuerpo)).toContain('El filtro autor solo admite «yo».');
  },
);

// ── CP-COM-24 ────────────────────────────────────────────────────────────────

const resumen = (page: Page) =>
  page.getByRole('complementary', { name: 'Resumen de la comunidad' });

/** Elige la comunidad en los chips y devuelve el texto de su resumen. */
async function elegir(page: Page, nombre: string): Promise<string> {
  await page
    .getByRole('navigation', { name: 'Tus comunidades' })
    .getByRole('button', { name: nombre })
    .click({ timeout: 20_000 });
  await expect(resumen(page).getByRole('heading', { name: nombre })).toBeVisible({
    timeout: 20_000,
  });
  return (await resumen(page).textContent()) ?? '';
}

Dado(
  exacto(
    'Carlos, trabajador de Empresa Andina, miembro de «Seguridad en planta», donde el admin nombró moderadores a Rosa Delgado y Juan Pérez, y de «Planta Lima», sin moderadores nombrados',
  ),
  async ({ mundo }) => {
    const a = await crearAndina();
    const carlos = await trabajador(a.empresa, 'Carlos', 'Huamán');
    const rosa = await trabajador(a.empresa, 'Rosa', 'Delgado');
    const juan = await trabajador(a.empresa, 'Juan', 'Pérez');
    await bd().usuario.update({ where: { id: carlos }, data: { sede_id: a.sedes.lima } });
    const planta = await crear(a.maria, '/comunidades', {
      nombre: 'Seguridad en planta',
      tipo: 'tema',
      abierta: true,
    });
    await crear(a.maria, '/comunidades', {
      nombre: 'Planta Lima',
      tipo: 'sede',
      sede_id: a.sedes.lima,
    });
    for (const usuario_id of [rosa, juan]) {
      const r = await api('POST', `/comunidades/${planta}/moderadores`, {
        token: await tokenDe(a.maria),
        cuerpo: { usuario_id },
      });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    }
    mundo.moderadoresComunidad = { carlos, vio: {} };
    mundo.revisar360 = (page: Page) =>
      en360(page, async () => {
        await page.goto('/comunidades');
        await elegir(page, 'Seguridad en planta');
        await expect(resumen(page).getByText('Moderan: Juan Pérez, Rosa Delgado')).toBeVisible();
      });
  },
);

Cuando(exacto('Carlos abre Comunidades y elige «Seguridad en planta»'), async ({ page, mundo }) => {
  const e = moderadores(mundo);
  await iniciarSesionEnNavegador(page, e.carlos);
  await page.goto('/comunidades');
  e.vio.planta = await elegir(page, 'Seguridad en planta');
});

Cuando(exacto('Elige «Planta Lima»'), async ({ page, mundo }) => {
  moderadores(mundo).vio.lima = await elegir(page, 'Planta Lima');
});

Entonces(
  exacto('El resumen de «Seguridad en planta» muestra «Moderan: Juan Pérez, Rosa Delgado»'),
  ({ mundo }) => {
    expect(moderadores(mundo).vio.planta).toContain('Moderan: Juan Pérez, Rosa Delgado');
  },
);

Entonces(exacto('El resumen de «Planta Lima» no muestra «Moderan:»'), ({ mundo }) => {
  const { lima } = moderadores(mundo).vio;
  expect(lima).toContain('Planta Lima');
  expect(lima).not.toContain('Moderan:');
});
