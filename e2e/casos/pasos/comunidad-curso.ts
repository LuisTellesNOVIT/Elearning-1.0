/**
 * CP-COM-22 (T-74 #419, RN-COM-09, RN-PRO-05): el detalle del curso muestra «Comunidad del curso» con
 * «Ir a la comunidad», el reproductor ofrece «💬 Preguntar en la comunidad» y, al 100 %, «Rendir
 * evaluación →». La comunidad de tipo curso se crea con la API del admin después de la matrícula: así
 * arma su membresía (RN-COM-09). Las lecciones son de texto: se completan al leerlas hasta el final.
 *
 * «La pantalla funciona en 360 px de ancho» es un paso compartido de reportes.ts: este escenario deja
 * su revisión en `mundo.revisar360`.
 */
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  completarLecciones,
  crearCategoria,
  crearCurso,
  crearMatricula,
  type CursoE2e,
} from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const RENDIR = 'Rendir evaluación →';
const PREGUNTAR = 'Preguntar en la comunidad';

interface EscenarioComunidadCurso {
  trabajador: string;
  altura: CursoE2e;
  confinados: CursoE2e;
  comunidad: { id: string; nombre: string };
  /** Lo que se vio en cada paso y revisan los Entonces. */
  vio: {
    tarjeta?: { nombre: boolean; miembros: boolean };
    irAComunidad?: string;
    rendirAl50?: boolean;
    rendirAl100?: boolean;
    preguntar?: string;
    evaluacion?: string;
    confinados?: { tarjeta: boolean; preguntar: boolean };
  };
}

const escenario = (mundo: Mundo): EscenarioComunidadCurso => {
  const e = mundo.comunidadCurso as EscenarioComunidadCurso | undefined;
  if (e === undefined) throw new Error('El escenario de CP-COM-22 no preparó sus datos.');
  return e;
};

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Chip de la comunidad elegida en Comunidades (aria-pressed). */
async function comunidadElegida(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/comunidades\?comunidad=/);
  const elegida = page
    .getByRole('navigation', { name: 'Tus comunidades' })
    .locator('button[aria-pressed="true"]');
  await expect(elegida).toHaveCount(1, { timeout: 20_000 });
  return (await elegida.textContent()) ?? '';
}

async function abrirLeccion(page: Page, curso: CursoE2e, indice: number): Promise<void> {
  const leccion = curso.lecciones[indice];
  if (leccion === undefined) throw new Error(`El curso no tiene la lección ${String(indice + 1)}.`);
  await page.goto(`/cursos/${curso.id}/lecciones/${leccion}`);
  await expect(
    page.getByRole('heading', { name: `Lección ${String(indice + 1)}`, level: 2 }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Avance guardado')).toBeVisible({ timeout: 20_000 });
}

Dado(
  exacto(
    'un trabajador de Empresa Andina matriculado en «Trabajos en altura» (2 lecciones, la primera completada: avance 50 %), la comunidad de tipo curso de ese curso y «Espacios confinados», un curso sin comunidad en el que también está matriculado',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const categoria = await crearCategoria(`Seguridad ${String(Date.now())}`);
    const altura = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 2,
      conEvaluacion: true,
    });
    const confinados = await crearCurso({
      titulo: 'Espacios confinados',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 1,
    });
    const trabajador = await crearUsuario(andina.empresa, {
      nombres: 'Carlos',
      paterno: 'Huamán',
      email: correoUnico('carlos'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'trabajador' }],
    });
    const matricula = await crearMatricula({
      empresa: andina.empresa,
      usuario: trabajador,
      curso: altura.id,
      estado: 'en_curso',
      avance: 50,
    });
    await completarLecciones(matricula, altura.lecciones.slice(0, 1));
    await crearMatricula({
      empresa: andina.empresa,
      usuario: trabajador,
      curso: confinados.id,
      estado: 'en_curso',
    });
    // La comunidad se crea después de la matrícula: la API agrega como miembros a los matriculados.
    const nombre = 'Trabajos en altura – Andina';
    const r = await api('POST', '/comunidades', {
      token: await tokenDe(andina.maria),
      cuerpo: { nombre, tipo: 'curso', curso_id: altura.id },
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    const e: EscenarioComunidadCurso = {
      trabajador,
      altura,
      confinados,
      comunidad: { id: String(r.cuerpo.id), nombre },
      vio: {},
    };
    mundo.comunidadCurso = e;
    mundo.revisar360 = async (page: Page) => {
      const antes = page.viewportSize();
      await page.setViewportSize({ width: 360, height: 740 });
      try {
        await page.goto(`/cursos/${altura.id}`);
        await expect(page.getByRole('link', { name: 'Ir a la comunidad' })).toBeVisible({
          timeout: 20_000,
        });
        expect(await sinDesborde(page)).toBe(true);
        await abrirLeccion(page, altura, 1);
        await expect(page.getByRole('link', { name: RENDIR })).toBeVisible();
        await expect(page.getByRole('link', { name: PREGUNTAR })).toBeVisible();
        expect(await sinDesborde(page)).toBe(true);
      } finally {
        if (antes) await page.setViewportSize(antes);
      }
    };
  },
);

Cuando(
  exacto('Abre el detalle de «Trabajos en altura» y pulsa «Ir a la comunidad»'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    await iniciarSesionEnNavegador(page, e.trabajador);
    await page.goto(`/cursos/${e.altura.id}`);
    const tarjeta = page.locator('section, div').filter({
      has: page.getByRole('heading', { name: 'Comunidad del curso' }),
    });
    await expect(page.getByRole('heading', { name: 'Comunidad del curso' })).toBeVisible({
      timeout: 20_000,
    });
    e.vio.tarjeta = {
      nombre: await tarjeta.last().getByText(e.comunidad.nombre).isVisible(),
      miembros: await tarjeta
        .last()
        .getByText(/\d+ miembros?\b/)
        .isVisible(),
    };
    await page.getByRole('link', { name: 'Ir a la comunidad' }).click();
    e.vio.irAComunidad = await comunidadElegida(page);
  },
);

Cuando(exacto('Abre la primera lección del curso'), async ({ page, mundo }) => {
  const e = escenario(mundo);
  await abrirLeccion(page, e.altura, 0);
  await expect(page.getByRole('link', { name: PREGUNTAR })).toBeVisible({ timeout: 20_000 });
  e.vio.rendirAl50 = await page.getByRole('link', { name: RENDIR }).isVisible();
});

Cuando(exacto('Abre la última lección y la lee hasta el final'), async ({ page, mundo }) => {
  const e = escenario(mundo);
  await abrirLeccion(page, e.altura, 1);
  // El texto es corto: su final ya está a la vista y la lección se completa sola (RN-PRO-02).
  await page.getByText('Contenido de prueba.').scrollIntoViewIfNeeded();
  await expect(page.getByText('Completada', { exact: false }).first()).toBeVisible({
    timeout: 20_000,
  });
  const rendir = page.getByRole('link', { name: RENDIR });
  await rendir.waitFor({ state: 'visible', timeout: 20_000 });
  e.vio.rendirAl100 = await rendir.isVisible();
});

Cuando(exacto('Pulsa «💬 Preguntar en la comunidad»'), async ({ page, mundo }) => {
  const e = escenario(mundo);
  await page.getByRole('link', { name: PREGUNTAR }).click();
  e.vio.preguntar = await comunidadElegida(page);
});

Cuando(
  exacto('Vuelve a la última lección y pulsa «Rendir evaluación →»'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    await abrirLeccion(page, e.altura, 1);
    await page.getByRole('link', { name: RENDIR }).click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${e.altura.id}/evaluacion$`));
    e.vio.evaluacion = new URL(page.url()).pathname;
  },
);

Cuando(
  exacto('Abre el detalle de «Espacios confinados» y una de sus lecciones'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    // Espera a que GET /comunidades responda antes de mirar: la tarjeta llega aparte.
    const comunidades = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/v1/comunidades',
    );
    await page.goto(`/cursos/${e.confinados.id}`);
    await comunidades;
    await expect(page.getByRole('heading', { name: 'Espacios confinados' })).toBeVisible({
      timeout: 20_000,
    });
    const tarjeta = await page.getByRole('heading', { name: 'Comunidad del curso' }).isVisible();
    const enReproductor = page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/v1/comunidades',
    );
    await abrirLeccion(page, e.confinados, 0);
    await enReproductor;
    await expect(page.getByRole('heading', { name: 'Materiales de la lección' })).toBeVisible();
    e.vio.confinados = {
      tarjeta,
      preguntar: await page.getByRole('link', { name: PREGUNTAR }).isVisible(),
    };
  },
);

Entonces(
  exacto(
    'El detalle muestra la tarjeta «Comunidad del curso» con el nombre de la comunidad y sus miembros',
  ),
  ({ mundo }) => {
    expect(escenario(mundo).vio.tarjeta).toEqual({ nombre: true, miembros: true });
  },
);

Entonces(
  exacto('«Ir a la comunidad» abre Comunidades con la comunidad del curso elegida'),
  ({ mundo }) => {
    const e = escenario(mundo);
    expect(e.vio.irAComunidad).toContain(e.comunidad.nombre);
  },
);

Entonces(exacto('Con avance 50 % la lección no ofrece «Rendir evaluación →»'), ({ mundo }) => {
  expect(escenario(mundo).vio.rendirAl50).toBe(false);
});

Entonces(
  exacto('Al completar la última lección (avance 100 %) aparece «Rendir evaluación →»'),
  ({ mundo }) => {
    expect(escenario(mundo).vio.rendirAl100).toBe(true);
  },
);

Entonces(
  exacto('«Preguntar en la comunidad» abre Comunidades con la comunidad del curso elegida'),
  ({ mundo }) => {
    const e = escenario(mundo);
    expect(e.vio.preguntar).toContain(e.comunidad.nombre);
  },
);

Entonces(exacto('«Rendir evaluación →» lleva a la evaluación final del curso'), ({ mundo }) => {
  const e = escenario(mundo);
  expect(e.vio.evaluacion).toBe(`/cursos/${e.altura.id}/evaluacion`);
});

Entonces(
  exacto(
    '«Espacios confinados» no muestra la tarjeta «Comunidad del curso» ni «Preguntar en la comunidad»',
  ),
  ({ mundo }) => {
    expect(escenario(mundo).vio.confinados).toEqual({ tarjeta: false, preguntar: false });
  },
);
