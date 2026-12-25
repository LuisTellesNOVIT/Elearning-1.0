/**
 * Pasos de cursos-y-progreso.feature del lado del trabajador (T-53, #372):
 * - HU-T02 · Inicio (#62): CP-PRO-14 y CP-PRO-15.
 * - HU-T03 · Mis cursos y catálogo (#63): CP-PRO-16, CP-CUR-11 y CP-CUR-12.
 *
 * Cada escenario crea su Empresa Andina, sus trabajadores (login real, #139) y sus cursos. El
 * catálogo general es compartido: es el de la semilla más los cursos generales que crean otros
 * escenarios en la misma base, así que CP-CUR-11 comprueba que se vean sus 7 cursos y que todo lo
 * demás que se ve sea del catálogo general publicado (la diferencia está anotada en #372).
 */
import { expect, type Page } from '@playwright/test';
import { api, type RespuestaApi, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  crearCategoria,
  crearCurso,
  crearIntento,
  crearMatricula,
  type CursoE2e,
} from '../datos-cursos.js';
import { convertirLeccion, crearVideo } from '../datos-reproductor.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface CursoVisto {
  id: string;
  titulo: string;
}

interface Estado {
  empresa: string;
  norma: string;
  juan: string;
  /** Cursos del escenario por su código del .feature (SST, EPP, ALT, …). */
  cursos: Record<string, CursoE2e | CursoVisto>;
  /** CP-PRO-14: la lección que Norma abrió al último. */
  leccionRcp: string;
  /** CP-CUR-11: lo que muestra el catálogo tras cada búsqueda o filtro. */
  vistos: Record<string, CursoVisto[]>;
  /** CP-CUR-11: id de la categoría Seguridad de la semilla. */
  seguridad: string;
  /** CP-CUR-12 y CP-PRO-16: respuestas de la API. */
  respuestas: Record<string, RespuestaApi>;
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

const curso = (mundo: Mundo, codigo: string): CursoE2e | CursoVisto => {
  const c = leer(mundo, 'cursos')[codigo];
  if (c === undefined) throw new Error(`El escenario no creó el curso ${codigo}.`);
  return c;
};

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Tarjeta del curso por su título (cada tarjeta es un <article> con el título como enlace). */
const tarjeta = (page: Page, titulo: string) =>
  page.getByRole('article').filter({ has: page.getByRole('link', { name: titulo, exact: true }) });

/** Cursos que muestra la pantalla, en orden (las tarjetas llevan data-curso). */
const cursosEnPantalla = (page: Page): Promise<CursoVisto[]> =>
  page.locator('article[data-curso]').evaluateAll((tarjetas) =>
    tarjetas.map((t) => ({
      id: (t as HTMLElement).dataset.curso ?? '',
      titulo: (t.querySelector('h2 a, h3 a')?.textContent ?? '').trim(),
    })),
  );

/** Sin mayúsculas ni tildes, como busca el catálogo. */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Día de Lima (dd/mm/aaaa), como lo muestra la web. */
const diaDeLima = (fecha: Date) =>
  new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(fecha);

/** Curso del catálogo general de la semilla por su código. */
async function deLaSemilla(codigo: string): Promise<CursoVisto> {
  return bd().curso.findFirstOrThrow({
    where: { codigo, empresa_id: null, estado: 'publicado' },
    select: { id: true, titulo: true },
  });
}

/**
 * Los cursos que ve el trabajador son publicados, sin borrar, y del catálogo general o de su
 * empresa (RN-CUR-04, RN-SEG-08): devuelve los que no cumplen.
 */
async function noVisibles(empresa: string, ids: string[]): Promise<string[]> {
  const filas = await bd().curso.findMany({
    where: { id: { in: ids } },
    select: { id: true, titulo: true, estado: true, empresa_id: true, eliminado_en: true },
  });
  return filas
    .filter(
      (c) =>
        c.estado !== 'publicado' ||
        c.eliminado_en !== null ||
        (c.empresa_id !== null && c.empresa_id !== empresa),
    )
    .map((c) => c.titulo);
}

// ── CP-CUR-11 · Catálogo con búsqueda y filtros (HU-T03 #63) ─────────────────

Dado(
  exacto(
    'el catálogo general publicado (SST, EPP, ALT, LOTO, INC y RCP) y el curso propio publicado AND1 de Empresa Andina',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const seguridad = await bd().categoria.findUniqueOrThrow({ where: { nombre: 'Seguridad' } });
    const cursos: Estado['cursos'] = {};
    for (const codigo of ['SST', 'EPP', 'ALT', 'LOTO', 'INC', 'RCP']) {
      cursos[codigo] = await deLaSemilla(codigo);
    }
    // AND1 es el curso propio de la empresa; el código es único en la base compartida.
    cursos.AND1 = await crearCurso({
      titulo: `Inducción de planta Empresa Andina ${andina.empresa.slice(0, 6)}`,
      categoria: seguridad.id,
      empresa: andina.empresa,
    });
    Object.assign(mundo, {
      empresa: andina.empresa,
      norma: await trabajador(andina.empresa, 'Norma', 'Quispe'),
      cursos,
      seguridad: seguridad.id,
      vistos: {},
    });
  },
);

Dado(exacto('Norma tiene SST en_curso'), async ({ mundo }) => {
  await crearMatricula({
    empresa: leer(mundo, 'empresa'),
    usuario: leer(mundo, 'norma'),
    curso: curso(mundo, 'SST').id,
    estado: 'en_curso',
    avance: 40,
  });
});

/** Escribe en el buscador y espera a que la lista sea la de esa búsqueda. */
async function buscar(page: Page, mundo: Mundo, texto: string, esperado: string): Promise<void> {
  if (!page.url().endsWith('/catalogo')) {
    await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
    await page.goto('/catalogo');
    await expect(page.getByRole('heading', { name: 'Catálogo', level: 1 })).toBeVisible();
    await page.locator('article[data-curso]').first().waitFor();
  }
  await page.getByLabel('Buscar cursos').fill(texto);
  const q = normalizar(texto);
  // La búsqueda espera una pausa tras la última tecla: se espera la lista filtrada.
  await expect
    .poll(async () => {
      const vistos = await cursosEnPantalla(page);
      return (
        vistos.length > 0 &&
        vistos.every((c) => normalizar(c.titulo).includes(q)) &&
        vistos.some((c) => c.titulo === esperado)
      );
    })
    .toBe(true);
  leer(mundo, 'vistos')[texto] = await cursosEnPantalla(page);
}

Cuando(exacto('Busca «ALTURA»'), async ({ page, mundo }) => {
  await buscar(page, mundo, 'ALTURA', 'Trabajos en altura');
});

Cuando(exacto('Busca «prevencion»'), async ({ page, mundo }) => {
  await buscar(page, mundo, 'prevencion', 'Prevención y control de incendios');
});

Cuando(exacto('Filtra por la categoría de ALT'), async ({ page, mundo }) => {
  await page.getByLabel('Buscar cursos').fill('');
  await page.getByRole('button', { name: 'Seguridad', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Seguridad', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // Sin búsqueda y con la categoría: ALT se ve, INC (Emergencias) ya no.
  await expect(tarjeta(page, curso(mundo, 'ALT').titulo)).toBeVisible();
  await expect(tarjeta(page, curso(mundo, 'INC').titulo)).toHaveCount(0);
  leer(mundo, 'vistos').categoria = await cursosEnPantalla(page);
});

Cuando(exacto('Quita los filtros'), async ({ page, mundo }) => {
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  await expect(tarjeta(page, curso(mundo, 'INC').titulo)).toBeVisible();
  await expect(tarjeta(page, curso(mundo, 'AND1').titulo)).toBeVisible();
  leer(mundo, 'vistos').todos = await cursosEnPantalla(page);
});

const vistos = (mundo: Mundo, clave: string): CursoVisto[] => {
  const v = leer(mundo, 'vistos')[clave];
  if (v === undefined) throw new Error(`Falta lo que mostró el catálogo en «${clave}».`);
  return v;
};

Entonces(exacto('«ALTURA» devuelve «Trabajos en altura»'), async ({ mundo }) => {
  const v = vistos(mundo, 'ALTURA');
  expect(v.map((c) => c.id)).toContain(curso(mundo, 'ALT').id);
  expect(v.every((c) => normalizar(c.titulo).includes('altura'))).toBe(true);
  expect(
    await noVisibles(
      leer(mundo, 'empresa'),
      v.map((c) => c.id),
    ),
  ).toEqual([]);
});

Entonces(exacto('«prevencion» devuelve «Prevención y control de incendios»'), async ({ mundo }) => {
  const v = vistos(mundo, 'prevencion');
  expect(v.map((c) => c.id)).toContain(curso(mundo, 'INC').id);
  // Sin tildes ni mayúsculas: «prevencion» encuentra «Prevención».
  expect(v.every((c) => normalizar(c.titulo).includes('prevencion'))).toBe(true);
  expect(
    await noVisibles(
      leer(mundo, 'empresa'),
      v.map((c) => c.id),
    ),
  ).toEqual([]);
});

Entonces(exacto('El filtro muestra solo los cursos de esa categoría'), async ({ mundo }) => {
  const v = vistos(mundo, 'categoria');
  const filas = await bd().curso.findMany({
    where: { id: { in: v.map((c) => c.id) } },
    select: { categoria_id: true },
  });
  expect(filas).toHaveLength(v.length);
  expect(filas.every((f) => f.categoria_id === leer(mundo, 'seguridad'))).toBe(true);
  const ids = v.map((c) => c.id);
  for (const codigo of ['SST', 'EPP', 'ALT', 'LOTO', 'AND1']) {
    expect(ids).toContain(curso(mundo, codigo).id);
  }
  for (const codigo of ['INC', 'RCP']) expect(ids).not.toContain(curso(mundo, codigo).id);
});

Entonces(exacto('Sin filtros ve los 7 cursos'), async ({ mundo }) => {
  const ids = vistos(mundo, 'todos').map((c) => c.id);
  for (const codigo of ['SST', 'EPP', 'ALT', 'LOTO', 'INC', 'RCP', 'AND1']) {
    expect(ids).toContain(curso(mundo, codigo).id);
  }
  // Lo demás que se ve es del catálogo general publicado (la base es compartida): nada de otra
  // empresa, ni borradores, ni archivados.
  expect(await noVisibles(leer(mundo, 'empresa'), ids)).toEqual([]);
});

Entonces(exacto('SST muestra «Continuar» y no «Inscribirme»'), async ({ page, mundo }) => {
  const titulo = curso(mundo, 'SST').titulo;
  const sst = tarjeta(page, titulo);
  await expect(sst.getByRole('link', { name: `Continuar: ${titulo}` })).toBeVisible();
  await expect(sst.getByText('En curso')).toBeVisible();
  await expect(sst.getByRole('button', { name: /Inscribirme/ })).toHaveCount(0);
});

Entonces(
  exacto('Los cursos no obligatorios sin matrícula muestran «Inscribirme»'),
  async ({ page, mundo }) => {
    for (const codigo of ['ALT', 'LOTO', 'RCP', 'AND1']) {
      const titulo = curso(mundo, codigo).titulo;
      await expect(
        tarjeta(page, titulo).getByRole('button', { name: `Inscribirme en ${titulo}` }),
      ).toBeVisible();
    }
    // Los obligatorios sin matrícula los asigna la empresa: no se inscribe uno mismo (RN-PRO-10).
    for (const codigo of ['EPP', 'INC']) {
      const t = tarjeta(page, curso(mundo, codigo).titulo);
      await expect(t.getByRole('button', { name: /Inscribirme/ })).toHaveCount(0);
      await expect(t.getByText('Lo asigna tu empresa')).toBeVisible();
    }
    expect(await sinDesborde(page)).toBe(true);
  },
);

// ── CP-CUR-12 · El catálogo muestra solo lo que el trabajador puede ver (HU-T03 #63) ──────

Dado(
  exacto(
    'un curso general publicado, un curso propio de Empresa Andina publicado, uno en borrador, uno archivado en el que Juan tiene una matrícula en_curso, y un curso publicado de otra empresa',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const otra = await crearAndina();
    const empresa = andina.empresa;
    const categoria = await crearCategoria('Seguridad');
    const s = categoria.nombre;
    const nuevo = (titulo: string, d: Partial<Parameters<typeof crearCurso>[0]> = {}) =>
      crearCurso({ titulo: `${titulo} ${s}`, categoria: categoria.id, empresa, ...d });
    const archivado = await nuevo('Archivado', { estado: 'archivado', lecciones: 3 });
    const cursos: Estado['cursos'] = {
      general: await nuevo('General', { empresa: null }),
      propio: await nuevo('Propio'),
      borrador: await nuevo('Borrador', { estado: 'borrador' }),
      archivado,
      ajeno: await nuevo('De otra empresa', { empresa: otra.empresa }),
    };
    const juan = await trabajador(empresa, 'Juan', 'Pérez');
    await crearMatricula({
      empresa,
      usuario: juan,
      curso: archivado.id,
      estado: 'en_curso',
      avance: 33,
    });
    Object.assign(mundo, {
      empresa,
      norma: await trabajador(empresa, 'Norma', 'Quispe'),
      juan,
      cursos,
      vistos: {},
      respuestas: {},
    });
  },
);

Cuando(exacto('Norma abre el catálogo (GET /v1/cursos)'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  await page.goto('/catalogo');
  await expect(page.getByRole('heading', { name: 'Catálogo', level: 1 })).toBeVisible();
  await expect(tarjeta(page, curso(mundo, 'general').titulo)).toBeVisible();
  leer(mundo, 'vistos').pantalla = await cursosEnPantalla(page);
  leer(mundo, 'respuestas').catalogo = await api('GET', '/cursos', {
    token: await tokenDe(leer(mundo, 'norma')),
  });
});

Cuando(
  exacto('Norma pide por id el borrador y el de la otra empresa (GET /v1/cursos/{id})'),
  async ({ mundo }) => {
    const token = await tokenDe(leer(mundo, 'norma'));
    for (const clave of ['borrador', 'ajeno']) {
      leer(mundo, 'respuestas')[clave] = await api('GET', `/cursos/${curso(mundo, clave).id}`, {
        token,
      });
    }
  },
);

Cuando(exacto('Juan abre el curso archivado desde «Mis cursos»'), async ({ page, mundo }) => {
  await page.context().clearCookies();
  await iniciarSesionEnNavegador(page, leer(mundo, 'juan'));
  await page.goto('/mis-cursos');
  const archivado = curso(mundo, 'archivado').titulo;
  await tarjeta(page, archivado).getByRole('link', { name: archivado, exact: true }).click();
  await expect(page.getByRole('heading', { name: archivado, level: 2 })).toBeVisible();
});

Entonces(exacto('Norma ve solo el curso general y el propio publicados'), ({ mundo }) => {
  const delEscenario = Object.values(leer(mundo, 'cursos')).map((c) => c.id);
  const esperado = [curso(mundo, 'general').id, curso(mundo, 'propio').id].sort();
  // En la pantalla y en la API, de los cursos del escenario solo están esos dos.
  const enPantalla = vistos(mundo, 'pantalla')
    .map((c) => c.id)
    .filter((id) => delEscenario.includes(id));
  expect(enPantalla.sort()).toEqual(esperado);
  const r = leer(mundo, 'respuestas').catalogo;
  expect(r?.estado).toBe(200);
  const enApi = (r?.cuerpo.datos as { id: string }[])
    .map((c) => c.id)
    .filter((id) => delEscenario.includes(id));
  expect(enApi.sort()).toEqual(esperado);
});

Entonces(exacto('Las dos consultas por id responden 404 NO_ENCONTRADO'), ({ mundo }) => {
  for (const clave of ['borrador', 'ajeno']) {
    const r = leer(mundo, 'respuestas')[clave];
    expect(r?.estado).toBe(404);
    expect(r?.cuerpo).toEqual({
      error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
    });
  }
});

Entonces(
  exacto('Juan abre el curso archivado y sigue con sus lecciones (RN-CUR-04)'),
  async ({ page, mundo }) => {
    const archivado = curso(mundo, 'archivado') as CursoE2e;
    await expect(page.getByText(/Curso archivado/)).toBeVisible();
    await expect(
      page.getByRole('listitem').filter({ hasText: /^Paso \d+\s*Lección 3\s*Lectura\s*10 min/ }),
    ).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
    // Sigue con sus lecciones: la API le entrega la lección del curso archivado.
    const r = await api('GET', `/lecciones/${archivado.lecciones[0] ?? ''}/reproducir`, {
      token: await tokenDe(leer(mundo, 'juan')),
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    expect(await sinDesborde(page)).toBe(true);
  },
);

// ── CP-PRO-14 · Inicio del trabajador (HU-T02 #62) ───────────────────────────

const conFechaLimite = (matricula: string, fecha: string) =>
  bd().matricula.update({
    where: { id: matricula },
    data: { fecha_limite: new Date(`${fecha}T00:00:00Z`) },
  });

/** Avance guardado en una lección hace `minutos` (progreso_leccion.actualizado_en). */
const avanceHace = (matricula: string, leccion: string, minutos: number, posicion_seg = 0) => {
  const cuando = new Date(Date.now() - minutos * 60_000);
  return bd().progresoLeccion.create({
    data: {
      matricula_id: matricula,
      leccion_id: leccion,
      estado: 'en_curso',
      posicion_seg,
      pct_visto: 20,
      creado_en: cuando,
      actualizado_en: cuando,
    },
  });
};

Dado(
  exacto(
    'Norma Quispe con SST obligatorio en_curso al 40 % y fecha límite 31/01/2027, EPP obligatorio no_iniciado con fecha límite 15/01/2027, ALT obligatorio aprobado y RCP por autoinscripción en_curso al 20 %, que fue la última lección que abrió',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const categoria = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const nuevo = (titulo: string, obligatorio: boolean) =>
      crearCurso({
        titulo: `${titulo} ${categoria.nombre}`,
        categoria: categoria.id,
        empresa,
        obligatorio,
        lecciones: 3,
      });
    const cursos = {
      SST: await nuevo('Seguridad y Salud en el Trabajo (SST)', true),
      EPP: await nuevo('Uso correcto de EPP', true),
      ALT: await nuevo('Trabajos en altura', true),
      RCP: await nuevo('Primeros auxilios y RCP', false),
      LOTO: await nuevo('Riesgo eléctrico y bloqueo LOTO', true),
    };
    // La última lección que abrió: un video de RCP en el segundo 120.
    const leccionRcp = cursos.RCP.lecciones[1] ?? '';
    const video = await crearVideo(empresa, 'rcp.wav', 600);
    await convertirLeccion(leccionRcp, {
      tipo: 'video',
      titulo: 'Compresiones torácicas',
      recurso_id: video.id,
    });
    const de = (c: CursoE2e, d: Partial<Parameters<typeof crearMatricula>[0]>) =>
      crearMatricula({ empresa, usuario: norma, curso: c.id, estado: 'en_curso', ...d });
    const sst = await de(cursos.SST, { avance: 40 });
    await conFechaLimite(sst, '2027-01-31');
    await conFechaLimite(await de(cursos.EPP, { estado: 'no_iniciado' }), '2027-01-15');
    await de(cursos.ALT, { estado: 'aprobado', avance: 100, nota_final: 16 });
    const rcp = await de(cursos.RCP, { origen: 'autoinscripcion', avance: 20 });
    await avanceHace(sst, cursos.SST.lecciones[0] ?? '', 2 * 24 * 60);
    await avanceHace(rcp, cursos.RCP.lecciones[0] ?? '', 3 * 60);
    await avanceHace(rcp, leccionRcp, 30, 120);
    Object.assign(mundo, { empresa, norma, cursos, leccionRcp });
  },
);

Dado(exacto('Juan, de la misma empresa, con LOTO obligatorio no_iniciado'), async ({ mundo }) => {
  const empresa = leer(mundo, 'empresa');
  const juan = await trabajador(empresa, 'Juan', 'Pérez');
  mundo.juan = juan;
  await crearMatricula({
    empresa,
    usuario: juan,
    curso: curso(mundo, 'LOTO').id,
    estado: 'no_iniciado',
  });
});

/**
 * Inicio como lo vio Norma al ingresar, en una pestaña aparte: «Reanudar» lleva la principal a la
 * lección, y abrirla vuelve a calcular el avance del curso.
 */
const inicio = (mundo: Mundo): Page => {
  const vista = mundo.pestanaInicio as Page | undefined;
  if (vista === undefined) throw new Error('Falta el Inicio que vio Norma.');
  return vista;
};

Cuando(exacto('Norma ingresa a Inicio'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  const vista = await page.context().newPage();
  for (const p of [page, vista]) {
    await p.goto('/inicio');
    await expect(p.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
    await expect(
      p.getByRole('region', { name: 'Continúa donde lo dejaste' }).getByRole('link', {
        name: /^Reanudar/,
      }),
    ).toBeVisible();
  }
  mundo.pestanaInicio = vista;
});

Cuando(exacto('Pulsa «Reanudar»'), async ({ page }) => {
  await page
    .getByRole('region', { name: 'Continúa donde lo dejaste' })
    .getByRole('link', { name: /^Reanudar/ })
    .click();
});

Entonces(exacto('Ve «Hola, Norma»'), async ({ mundo }) => {
  await expect(inicio(mundo).getByRole('heading', { name: 'Hola, Norma', level: 2 })).toBeVisible();
});

Entonces(
  exacto('En «Cursos obligatorios pendientes» ve EPP y luego SST, cada uno con su fecha límite'),
  async ({ mundo }) => {
    const items = inicio(mundo)
      .getByRole('list', { name: 'Cursos obligatorios pendientes' })
      .getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(
      items.nth(0).getByRole('heading', { name: curso(mundo, 'EPP').titulo }),
    ).toBeVisible();
    await expect(items.nth(0).getByText('Fecha límite: 15/01/2027')).toBeVisible();
    await expect(items.nth(0).getByText('No iniciado')).toBeVisible();
    await expect(
      items.nth(1).getByRole('heading', { name: curso(mundo, 'SST').titulo }),
    ).toBeVisible();
    await expect(items.nth(1).getByText('Fecha límite: 31/01/2027')).toBeVisible();
    await expect(items.nth(1).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
  },
);

Entonces(exacto('No ve ALT, RCP ni el curso LOTO de Juan'), async ({ mundo }) => {
  const p = inicio(mundo);
  const pendientes = p.getByRole('list', { name: 'Cursos obligatorios pendientes' });
  for (const codigo of ['ALT', 'RCP', 'LOTO']) {
    await expect(pendientes.getByText(curso(mundo, codigo).titulo)).toHaveCount(0);
  }
  await expect(p.getByText(curso(mundo, 'LOTO').titulo)).toHaveCount(0);
});

Entonces(
  exacto('«Continúa donde lo dejaste» muestra RCP y la lección que abrió'),
  async ({ mundo }) => {
    const p = inicio(mundo);
    const continuar = p.getByRole('region', { name: 'Continúa donde lo dejaste' });
    await expect(continuar.getByRole('link', { name: curso(mundo, 'RCP').titulo })).toBeVisible();
    await expect(continuar.getByRole('heading', { name: 'Compresiones torácicas' })).toBeVisible();
    await expect(continuar.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20');
    expect(await sinDesborde(p)).toBe(true);
  },
);

Entonces(exacto('«Reanudar» abre esa lección en el punto donde quedó'), async ({ page, mundo }) => {
  const rcp = curso(mundo, 'RCP').id;
  await expect(page).toHaveURL(
    new RegExp(`/cursos/${rcp}/lecciones/${leer(mundo, 'leccionRcp')}$`),
  );
  await expect(page.getByRole('heading', { name: 'Compresiones torácicas' })).toBeVisible();
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime), {
      timeout: 20_000,
    })
    .toBeGreaterThanOrEqual(119);
});

// ── CP-PRO-15 · Inicio sin pendientes ni cursos en progreso (HU-T02 #62) ─────

/**
 * «La pantalla funciona en 360 px de ancho» es un paso compartido con reportes.ts (CP-REP): allí se
 * llama a esta revisión cuando el escenario la dejó en `mundo.revisar360`.
 */
async function inicioEn360(page: Page): Promise<void> {
  const antes = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  try {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Hola, Carlos', level: 2 })).toBeVisible();
    await expect(page.getByText('No tienes cursos obligatorios pendientes.')).toBeVisible();
    const continuar = page.getByRole('region', { name: 'Continúa donde lo dejaste' });
    await expect(continuar.getByText('Aún no empiezas ningún curso.')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    await continuar.getByRole('link', { name: 'Ver catálogo' }).click();
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(page.getByRole('heading', { name: 'Catálogo', level: 1 })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  } finally {
    if (antes) await page.setViewportSize(antes);
  }
}

Dado(exacto('un trabajador de Empresa Andina sin matrículas'), async ({ mundo }) => {
  const andina = await crearAndina();
  Object.assign(mundo, {
    empresa: andina.empresa,
    norma: await trabajador(andina.empresa, 'Carlos', 'Huamán'),
    revisar360: inicioEn360,
  });
});

Cuando(exacto('Ingresa a Inicio'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  await page.goto('/inicio');
  await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
});

Entonces(exacto('Ve el saludo con su nombre'), async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Hola, Carlos', level: 2 })).toBeVisible();
});

Entonces(exacto('Ve «No tienes cursos obligatorios pendientes.»'), async ({ page }) => {
  await expect(page.getByText('No tienes cursos obligatorios pendientes.')).toBeVisible();
});

Entonces(
  exacto('Ve «Aún no empiezas ningún curso.» con el botón «Ver catálogo»'),
  async ({ page }) => {
    const continuar = page.getByRole('region', { name: 'Continúa donde lo dejaste' });
    await expect(continuar.getByText('Aún no empiezas ningún curso.')).toBeVisible();
    await expect(continuar.getByRole('link', { name: 'Ver catálogo' })).toHaveAttribute(
      'href',
      '/catalogo',
    );
    // Etapa 1 (#155): sin «avance general» ni «meta del trimestre».
    await expect(page.getByText(/avance general|meta del trimestre/i)).toHaveCount(0);
  },
);

// ── CP-PRO-16 · Mis cursos con avance y estado (HU-T03 #63) ──────────────────

Dado(
  exacto(
    'Norma con SST en_curso con 3 de 7 lecciones completadas, EPP no_iniciado, ALT aprobado con nota 16.0, LOTO completado sin intentos, INC completado con un intento de 12.0 enviado hace 2 horas y RCP cerrado',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const nuevo = (titulo: string, extra: Partial<Parameters<typeof crearCurso>[0]> = {}) =>
      crearCurso({
        titulo: `${titulo} ${seguridad.nombre}`,
        categoria: seguridad.id,
        empresa,
        ...extra,
      });
    const cursos = {
      SST: await nuevo('Seguridad y Salud en el Trabajo (SST)', {
        obligatorio: true,
        lecciones: 7,
      }),
      EPP: await nuevo('Uso correcto de EPP', { obligatorio: true }),
      ALT: await nuevo('Trabajos en altura'),
      LOTO: await nuevo('Riesgo eléctrico y bloqueo LOTO'),
      INC: await nuevo('Prevención y control de incendios', {
        obligatorio: true,
        conEvaluacion: true,
      }),
      RCP: await nuevo('Primeros auxilios y RCP'),
    };
    const m = (
      c: CursoE2e,
      d: Omit<Parameters<typeof crearMatricula>[0], 'empresa' | 'usuario' | 'curso'>,
    ) => crearMatricula({ empresa, usuario: norma, curso: c.id, ...d });
    await m(cursos.SST, { estado: 'en_curso', avance: (3 / 7) * 100 });
    await m(cursos.EPP, { estado: 'no_iniciado' });
    await m(cursos.ALT, { estado: 'aprobado', avance: 100, nota_final: 16 });
    await m(cursos.LOTO, { estado: 'completado', avance: 100 });
    const inc = await m(cursos.INC, { estado: 'completado', avance: 100 });
    const enviado = new Date(Date.now() - 2 * 3_600_000);
    await crearIntento({
      evaluacion: cursos.INC.evaluacion ?? '',
      matricula: inc,
      nota: 12,
      enviado_en: enviado,
    });
    await m(cursos.RCP, { estado: 'cerrado', avance: 60 });
    // La evaluación de INC espera 24 horas entre intentos (crearCurso, RN-EVA-05).
    Object.assign(mundo, {
      empresa,
      norma,
      cursos,
      respuestas: {},
      reintento: diaDeLima(new Date(enviado.getTime() + 24 * 3_600_000)),
    });
  },
);

Cuando(exacto('Abre «Mis cursos» (GET /v1/me/matriculas)'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  await page.goto('/mis-cursos');
  await expect(page.getByRole('heading', { name: 'Mis cursos', level: 1 })).toBeVisible();
  await expect(tarjeta(page, curso(mundo, 'SST').titulo)).toBeVisible();
  leer(mundo, 'respuestas').mias = await api('GET', '/me/matriculas', {
    token: await tokenDe(leer(mundo, 'norma')),
  });
});

/** Tarjeta de Mis cursos con su estado y su avance. */
async function conEstado(page: Page, titulo: string, estado: string, avance: number) {
  const t = tarjeta(page, titulo);
  await expect(t.getByText(estado, { exact: false }).first()).toBeVisible();
  await expect(t.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(avance));
  return t;
}

Entonces(exacto('SST aparece «En curso» con avance 43 %'), async ({ page, mundo }) => {
  await conEstado(page, curso(mundo, 'SST').titulo, 'En curso', 43);
});

Entonces(exacto('EPP aparece «No iniciado» con 0 %'), async ({ page, mundo }) => {
  await conEstado(page, curso(mundo, 'EPP').titulo, 'No iniciado', 0);
});

Entonces(exacto('ALT aparece «Aprobado» con nota 16.0'), async ({ page, mundo }) => {
  const t = await conEstado(page, curso(mundo, 'ALT').titulo, 'Aprobado', 100);
  await expect(t.getByText('Aprobado · Nota 16.0')).toBeVisible();
});

Entonces(exacto('LOTO aparece «En curso» con 100 %'), async ({ page, mundo }) => {
  // Completado sin intentos: para el trabajador sigue «En curso» hasta rendir (decisión #18).
  await conEstado(page, curso(mundo, 'LOTO').titulo, 'En curso', 100);
});

Entonces(
  exacto('INC aparece «Desaprobado» con «Puede volver a rendir el {fecha}»'),
  async ({ page, mundo }) => {
    const t = await conEstado(page, curso(mundo, 'INC').titulo, 'Desaprobado', 100);
    await expect(
      t.getByText(`Puede volver a rendir el ${String(mundo.reintento)}`, { exact: true }),
    ).toBeVisible();
  },
);

Entonces(exacto('RCP no aparece'), async ({ page, mundo }) => {
  await expect(tarjeta(page, curso(mundo, 'RCP').titulo)).toHaveCount(0);
  const r = leer(mundo, 'respuestas').mias;
  expect(r?.estado).toBe(200);
  const cursos = (r?.cuerpo.datos as { curso: { id: string } }[]).map((m) => m.curso.id);
  expect(cursos).not.toContain(curso(mundo, 'RCP').id);
  expect(cursos).toHaveLength(5);
  await expect(page.getByRole('button', { name: 'Todos · 5' })).toBeVisible();
});

Entonces(exacto('Los obligatorios llevan la marca «Obligatorio»'), async ({ page, mundo }) => {
  for (const codigo of ['SST', 'EPP', 'INC']) {
    await expect(
      tarjeta(page, curso(mundo, codigo).titulo).getByText('Obligatorio', { exact: true }),
    ).toBeVisible();
  }
  for (const codigo of ['ALT', 'LOTO']) {
    await expect(
      tarjeta(page, curso(mundo, codigo).titulo).getByText('Obligatorio', { exact: true }),
    ).toHaveCount(0);
  }
  expect(await sinDesborde(page)).toBe(true);
});
