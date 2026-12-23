/**
 * Pasos de cursos-y-progreso.feature para el detalle del curso y la reseña (HU-T04, #64; T-53 #372):
 * CP-CUR-13 y CP-PRO-17. CP-PRO-05 y CP-PRO-06 (la ventana de reseña) están en cursos-y-progreso.ts.
 */
import { expect, type Page } from '@playwright/test';
import { api, type RespuestaApi, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  completarLecciones,
  crearCategoria,
  crearCurso,
  crearMatricula,
  crearResena,
  type CursoE2e,
} from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Estado {
  empresa: string;
  norma: string;
  juan: string;
  sst: CursoE2e;
  epp: CursoE2e;
  /** CP-CUR-13: dirección a la que llevó «Continuar curso». */
  continuar: string;
  respuestas: Record<string, RespuestaApi>;
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

const respuesta = (mundo: Mundo, clave: string): RespuestaApi => {
  const r = leer(mundo, 'respuestas')[clave];
  if (r === undefined) throw new Error(`Falta la respuesta «${clave}».`);
  return r;
};

const trabajador = (empresa: string, nombres: string, paterno: string, puesto: string | null) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    puesto,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

// ── CP-CUR-13 · Detalle del curso ────────────────────────────────────────────

Dado(
  exacto(
    'Norma matriculada en SST, con 3 módulos y 10 lecciones, las lecciones 1 a 4 completadas, 2 reseñas publicadas de 4 y 5 estrellas y 1 reseña oculta',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe', andina.puestos.soldador);
    const juan = await trabajador(empresa, 'Juan', 'Pérez', andina.puestos.gerente);
    const rosa = await trabajador(empresa, 'Rosa', 'Huamán', andina.puestos.soldador);
    const carla = await trabajador(empresa, 'Carla', 'Ccori', null);
    const sst = await crearCurso({
      titulo: `Seguridad y Salud en el Trabajo (SST) ${seguridad.nombre}`,
      categoria: seguridad.id,
      empresa,
      modulos: [4, 3, 3],
    });
    const matricula = await crearMatricula({
      empresa,
      usuario: norma,
      curso: sst.id,
      estado: 'en_curso',
      avance: 40,
    });
    await completarLecciones(matricula, sst.lecciones.slice(0, 4));
    await crearResena({ usuario: juan, curso: sst.id, estrellas: 4, comentario: 'Muy claro.' });
    await crearResena({ usuario: rosa, curso: sst.id, estrellas: 5, comentario: 'Lo aplico.' });
    await crearResena({
      usuario: carla,
      curso: sst.id,
      estrellas: 1,
      comentario: 'Comentario ofensivo',
      estado: 'oculta',
    });
    Object.assign(mundo, { empresa, norma, sst, respuestas: {} });
  },
);

/**
 * El detalle como lo vio Norma, en una pestaña aparte: «Continuar curso» lleva la principal a la
 * lección 5, y abrir una lección de texto corta ya la completa (RN-PRO-02).
 */
const detalle = (mundo: Mundo): Page => {
  const vista = mundo.pestanaDetalle as Page | undefined;
  if (vista === undefined) throw new Error('Falta el detalle que vio Norma.');
  return vista;
};

Cuando(exacto('Abre el detalle del curso (GET /v1/cursos/{id})'), async ({ page, mundo }) => {
  const sst = leer(mundo, 'sst');
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  const vista = await page.context().newPage();
  for (const p of [page, vista]) {
    await p.goto(`/cursos/${sst.id}`);
    await expect(p.getByRole('heading', { name: sst.titulo, level: 2 })).toBeVisible();
    await expect(p.getByRole('link', { name: 'Continuar curso' })).toBeVisible();
  }
  mundo.pestanaDetalle = vista;
  leer(mundo, 'respuestas').detalle = await api('GET', `/cursos/${sst.id}`, {
    token: await tokenDe(leer(mundo, 'norma')),
  });
});

Cuando(exacto('Pulsa «Continuar curso»'), async ({ page, mundo }) => {
  await page.getByRole('link', { name: 'Continuar curso' }).click();
  await page.waitForURL(/\/lecciones\//);
  mundo.continuar = new URL(page.url()).pathname;
});

Entonces(
  exacto('Ve la portada, la descripción, la duración y los 3 módulos con sus lecciones en orden'),
  async ({ mundo }) => {
    const sst = leer(mundo, 'sst');
    const p = detalle(mundo);
    await expect(p.locator('img[src="/muestra/cursos/sst.jpg"]')).toBeVisible();
    await expect(p.getByText(`Curso de prueba: ${sst.titulo}.`)).toBeVisible();
    await expect(p.getByText(/1 h 30 min · 3 módulos · 10 lecciones/)).toBeVisible();
    await expect(p.getByRole('heading', { level: 3 })).toHaveText([
      'Módulo 1',
      'Módulo 2',
      'Módulo 3',
    ]);
    const lecciones = p.getByRole('listitem').filter({
      hasText: /^Paso \d+\s*Lección \d+\s*(Video|Lectura|Presentación|Enlace|Interactivo)\s*10 min/,
    });
    await expect(lecciones).toHaveCount(10);
    for (let i = 0; i < 10; i += 1) {
      await expect(lecciones.nth(i)).toContainText(
        new RegExp(`Lección ${i + 1}\\s*(Video|Lectura|Presentación|Enlace|Interactivo)\\s*10 min`),
      );
    }
    // La API entrega el mismo temario, en orden.
    const r = respuesta(mundo, 'detalle');
    expect(r.estado).toBe(200);
    const modulos = r.cuerpo.modulos as { titulo: string; lecciones: { id: string }[] }[];
    expect(modulos.map((m) => m.titulo)).toEqual(['Módulo 1', 'Módulo 2', 'Módulo 3']);
    expect(modulos.flatMap((m) => m.lecciones.map((l) => l.id))).toEqual(sst.lecciones);
    expect(await sinDesborde(p)).toBe(true);
  },
);

Entonces(exacto('Las lecciones 1 a 4 tienen ✓'), async ({ mundo }) => {
  const lecciones = detalle(mundo)
    .getByRole('listitem')
    .filter({
      hasText: /^Paso \d+\s*Lección \d+\s*(Video|Lectura|Presentación|Enlace|Interactivo)\s*10 min/,
    });
  for (let i = 0; i < 10; i += 1) {
    const marca = lecciones.nth(i).getByText('✓');
    if (i < 4) {
      await expect(marca).toBeVisible();
      await expect(lecciones.nth(i).getByText('Completada')).toBeVisible();
    } else {
      await expect(marca).toHaveCount(0);
    }
  }
});

Entonces(
  exacto('Ve las 2 reseñas publicadas con nombre, cargo y estrellas, y el promedio 4.5'),
  async ({ mundo }) => {
    const p = detalle(mundo);
    const seccion = p.getByRole('region', { name: 'Reseñas y valoraciones' });
    await expect(seccion.getByText('4.5', { exact: true })).toBeVisible();
    await expect(seccion.getByText('2 reseñas', { exact: true })).toBeVisible();
    const deJuan = seccion.getByRole('listitem').filter({ hasText: 'Juan Pérez' });
    await expect(deJuan.getByText(/^Gerente · /)).toBeVisible();
    await expect(deJuan.getByRole('img', { name: '4 de 5 estrellas' })).toBeVisible();
    const deRosa = seccion.getByRole('listitem').filter({ hasText: 'Rosa Huamán' });
    await expect(deRosa.getByText(/^Soldador · /)).toBeVisible();
    await expect(deRosa.getByRole('img', { name: '5 de 5 estrellas' })).toBeVisible();
    await expect(p.getByRole('link', { name: /4\.5 \(2 reseñas\)/ })).toBeVisible();
  },
);

Entonces(exacto('No ve la reseña oculta'), async ({ mundo }) => {
  const p = detalle(mundo);
  await expect(p.getByText('Comentario ofensivo')).toHaveCount(0);
  await expect(p.getByText('Carla Ccori')).toHaveCount(0);
  const lista = await api('GET', `/cursos/${leer(mundo, 'sst').id}/resenas`, {
    token: await tokenDe(leer(mundo, 'norma')),
  });
  expect(lista.cuerpo).toMatchObject({ total: 2, promedio: 4.5 });
});

Entonces(exacto('«Continuar curso» abre la lección 5'), async ({ page, mundo }) => {
  const sst = leer(mundo, 'sst');
  const quinta = sst.lecciones[4] ?? '';
  expect(leer(mundo, 'continuar')).toBe(`/cursos/${sst.id}/lecciones/${quinta}`);
  await expect(page.getByRole('heading', { name: 'Lección 5', level: 2 })).toBeVisible();
});

// ── CP-PRO-17 · Reseña sin avance o con comentario largo (RN-PRO-09) ─────────

Dado(
  exacto('Norma con SST en avance 0 % y EPP en avance 30 %, y Juan sin matrícula en EPP'),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const nuevo = (titulo: string) =>
      crearCurso({ titulo: `${titulo} ${seguridad.nombre}`, categoria: seguridad.id, empresa });
    const sst = await nuevo('SST');
    const epp = await nuevo('Uso correcto de EPP');
    const norma = await trabajador(empresa, 'Norma', 'Quispe', andina.puestos.soldador);
    await crearMatricula({ empresa, usuario: norma, curso: sst.id, estado: 'no_iniciado' });
    await crearMatricula({
      empresa,
      usuario: norma,
      curso: epp.id,
      estado: 'en_curso',
      avance: 30,
    });
    Object.assign(mundo, {
      empresa,
      norma,
      juan: await trabajador(empresa, 'Juan', 'Pérez', andina.puestos.gerente),
      sst,
      epp,
      respuestas: {},
    });
  },
);

const resenar = async (mundo: Mundo, quien: 'norma' | 'juan', curso: CursoE2e, cuerpo: object) =>
  api('PUT', `/cursos/${curso.id}/resena`, { token: await tokenDe(leer(mundo, quien)), cuerpo });

const resenasDe = (curso: string) =>
  bd().resenaCurso.findMany({
    where: { curso_id: curso },
    select: { usuario_id: true, estrellas: true, comentario: true },
  });

Cuando(
  exacto('Norma reseña SST con 5 estrellas (PUT /v1/cursos/{id}/resena)'),
  async ({ mundo }) => {
    leer(mundo, 'respuestas').sst = await resenar(mundo, 'norma', leer(mundo, 'sst'), {
      estrellas: 5,
    });
  },
);

Cuando(
  exacto('Norma reseña EPP con 4 estrellas y un comentario de 601 caracteres'),
  async ({ mundo }) => {
    leer(mundo, 'respuestas').largo = await resenar(mundo, 'norma', leer(mundo, 'epp'), {
      estrellas: 4,
      comentario: 'a'.repeat(601),
    });
    mundo.trasLargo = await resenasDe(leer(mundo, 'epp').id);
  },
);

Cuando(exacto('Lo repite con un comentario de 600 caracteres'), async ({ mundo }) => {
  leer(mundo, 'respuestas').justo = await resenar(mundo, 'norma', leer(mundo, 'epp'), {
    estrellas: 4,
    comentario: 'a'.repeat(600),
  });
  mundo.trasJusto = await resenasDe(leer(mundo, 'epp').id);
});

Cuando(exacto('Lo repite con 3 estrellas y sin comentario'), async ({ mundo }) => {
  leer(mundo, 'respuestas').edicion = await resenar(mundo, 'norma', leer(mundo, 'epp'), {
    estrellas: 3,
  });
});

Cuando(exacto('Juan reseña EPP'), async ({ mundo }) => {
  leer(mundo, 'respuestas').juan = await resenar(mundo, 'juan', leer(mundo, 'epp'), {
    estrellas: 5,
  });
});

Entonces(exacto('La reseña de SST responde 409 y no se guarda'), async ({ mundo }) => {
  const r = respuesta(mundo, 'sst');
  expect(r.estado).toBe(409);
  expect(r.cuerpo).toEqual({
    error: { codigo: 'CONFLICTO', mensaje: 'Podrás dejar tu reseña cuando avances en el curso.' },
  });
  expect(await resenasDe(leer(mundo, 'sst').id)).toEqual([]);
});

Entonces(exacto('La de 601 caracteres responde 422'), ({ mundo }) => {
  const r = respuesta(mundo, 'largo');
  expect(r.estado).toBe(422);
  const error = r.cuerpo.error as { codigo: string; fields?: unknown };
  expect(error.codigo).toBe('VALIDACION');
  expect(error.fields).toEqual([
    expect.objectContaining({
      campo: 'comentario',
      mensaje: 'El comentario admite hasta 600 caracteres.',
    }),
  ]);
  expect(mundo.trasLargo).toEqual([]);
});

Entonces(exacto('La de 600 caracteres se guarda'), ({ mundo }) => {
  const r = respuesta(mundo, 'justo');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBeLessThan(300);
  expect(mundo.trasJusto).toEqual([
    { usuario_id: leer(mundo, 'norma'), estrellas: 4, comentario: 'a'.repeat(600) },
  ]);
});

Entonces(
  exacto('La última edita la misma reseña: EPP tiene una sola reseña de Norma, con 3 estrellas'),
  async ({ mundo }) => {
    const r = respuesta(mundo, 'edicion');
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    expect(await resenasDe(leer(mundo, 'epp').id)).toEqual([
      { usuario_id: leer(mundo, 'norma'), estrellas: 3, comentario: null },
    ]);
  },
);

Entonces(exacto('La de Juan responde 409 y no se guarda'), async ({ mundo }) => {
  const r = respuesta(mundo, 'juan');
  expect(r.estado).toBe(409);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('CONFLICTO');
  const deJuan = (await resenasDe(leer(mundo, 'epp').id)).filter(
    (x) => x.usuario_id === leer(mundo, 'juan'),
  );
  expect(deJuan).toEqual([]);
  const lista = await api('GET', `/cursos/${leer(mundo, 'epp').id}/resenas`, {
    token: await tokenDe(leer(mundo, 'norma')),
  });
  expect(lista.cuerpo).toMatchObject({ total: 1, promedio: 3 });
});
