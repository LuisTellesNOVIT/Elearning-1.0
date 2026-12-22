/**
 * Pasos de T-85 (#440; P-178 #433, puntos 8, 9 y 10): CP-CUR-21 «Recomendados para tu puesto»
 * (RN-RUT-05), CP-CUR-22 el buscador de la cabecera y CP-PRO-25 «⬇ Descargar obligatorios»
 * (RN-PRO-07), con login real (#139) y datos propios de cada escenario.
 *
 * «La pantalla funciona en 360 px de ancho» es un paso compartido de reportes.ts: cada escenario deja
 * en `mundo.revisar360` su propia revisión.
 */
import { expect, type Page } from '@playwright/test';
import { iniciarSesionEnNavegador } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MOVIL = { width: 360, height: 740 };

interface Estado {
  empresa: string;
  norma: string;
  juan: string;
  puesto: string;
  cursos: Record<'auxilios' | 'altura' | 'electrico', CursoE2e>;
  descargas: Record<'sst' | 'epp' | 'bloqueado' | 'opcional', CursoE2e>;
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

const usuario = (empresa: string, nombres: string, puesto: string | null, rol = 'trabajador') =>
  crearUsuario(empresa, {
    nombres,
    paterno: 'Quispe',
    puesto,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: rol }],
  });

/** Puesto de la empresa; `crearAndina` ya crea algunos. */
const crearPuesto = async (empresa: string, nombre: string) =>
  (
    (await bd().puesto.findFirst({ where: { empresa_id: empresa, nombre } })) ??
    (await bd().puesto.create({
      data: { empresa_id: empresa, nombre, nivel: 'operativo', alto_riesgo: true },
    }))
  ).id;

/** Ruta activa asignada a un puesto; `previo` es el prerrequisito del último curso. */
async function rutaDelPuesto(
  empresa: string,
  puesto: string,
  nombre: string,
  cursos: CursoE2e[],
  previo?: CursoE2e,
): Promise<void> {
  const ruta = await bd().ruta.create({
    data: {
      empresa_id: empresa,
      nombre,
      estado: 'activa',
      cursos: {
        create: cursos.map((c, i) => ({
          curso_id: c.id,
          orden: i + 1,
          prerrequisito_curso_id:
            previo !== undefined && i === cursos.length - 1 ? previo.id : null,
        })),
      },
    },
  });
  await bd().rutaAsignacion.create({
    data: { ruta_id: ruta.id, tipo: 'puesto', objetivo_id: puesto },
  });
}

/** Norma, soldadora de Andina, y tres cursos propios publicados. */
async function normaEnAndina(mundo: Mundo): Promise<void> {
  const { empresa } = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  const curso = (titulo: string) =>
    crearCurso({ titulo: `${titulo} ${categoria.nombre}`, categoria: categoria.id, empresa });
  const puesto = await crearPuesto(empresa, 'Soldador');
  Object.assign(mundo, {
    empresa,
    puesto,
    norma: await usuario(empresa, 'Norma', puesto),
    cursos: {
      auxilios: await curso('Primeros auxilios'),
      altura: await curso('Trabajos en altura'),
      electrico: await curso('Riesgo eléctrico'),
    },
  });
}

const enLista = (page: Page, lista: string) =>
  page
    .getByRole('list', { name: lista })
    .locator('article[data-curso]')
    .evaluateAll((t) => t.map((a) => (a as HTMLElement).dataset.curso));
const recomendados = (page: Page) =>
  page.getByRole('heading', { name: 'Recomendados para tu puesto', level: 2 });
const busquedaCatalogo = (page: Page) => page.getByLabel('Buscar cursos', { exact: true });
const busquedaCabecera = (page: Page) => page.getByLabel('Buscar en el catálogo', { exact: true });

async function sinDesborde(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
}

async function abrirCatalogo(page: Page, quien: string): Promise<void> {
  await iniciarSesionEnNavegador(page, quien);
  await page.goto('/catalogo');
  await expect(page.getByRole('list', { name: 'Cursos del catálogo' })).toBeVisible();
}

// ── CP-CUR-21 · Recomendados para tu puesto (RN-RUT-05) ───────────────────────

Dado(
  exacto(
    'Norma Quispe con el puesto Soldador de Empresa Andina, una ruta activa asignada a ese puesto con «Primeros auxilios» y «Trabajos en altura», en ese orden, y otra ruta activa asignada a otro puesto con «Riesgo eléctrico»',
  ),
  async ({ mundo }) => {
    await normaEnAndina(mundo);
    const empresa = leer(mundo, 'empresa');
    const c = leer(mundo, 'cursos');
    await rutaDelPuesto(empresa, leer(mundo, 'puesto'), 'Soldadura segura', [c.auxilios, c.altura]);
    await rutaDelPuesto(empresa, await crearPuesto(empresa, 'Electricista'), 'Energía', [
      c.electrico,
    ]);
  },
);

Cuando(exacto('Norma abre el catálogo'), async ({ page, mundo }) => {
  mundo.revisar360 = async (p: Page) => {
    await p.setViewportSize(MOVIL);
    await expect(recomendados(p)).toBeVisible();
    await sinDesborde(p);
  };
  await abrirCatalogo(page, leer(mundo, 'norma'));
  const c = leer(mundo, 'cursos');
  await expect(recomendados(page)).toBeVisible();
  // El orden es el de la ruta, no el alfabético del catálogo.
  expect(await enLista(page, 'Recomendados para tu puesto')).toEqual([c.auxilios.id, c.altura.id]);
  await expect(page.getByText('Cursos de las rutas de tu puesto: Soldador.')).toBeVisible();
  expect(await enLista(page, 'Cursos del catálogo')).toEqual(
    expect.arrayContaining([c.auxilios.id, c.altura.id, c.electrico.id]),
  );
});

Cuando(exacto('Escribe «altura» en la búsqueda del catálogo'), async ({ page }) => {
  await busquedaCatalogo(page).fill('altura');
  await expect(recomendados(page)).toHaveCount(0);
});

Cuando(exacto('Borra la búsqueda'), async ({ page }) => {
  await busquedaCatalogo(page).fill('');
  await expect(recomendados(page)).toBeVisible();
});

Cuando(
  exacto('Un trabajador sin rutas para su puesto abre el catálogo'),
  async ({ browser, mundo }) => {
    const empresa = leer(mundo, 'empresa');
    const luis = await usuario(empresa, 'Luis', await crearPuesto(empresa, 'Almacenero'));
    const contexto = await browser.newContext();
    try {
      const otra = await contexto.newPage();
      await abrirCatalogo(otra, luis);
      mundo.sinRecomendados = await recomendados(otra).count();
    } finally {
      await contexto.close();
    }
  },
);

Entonces(
  exacto(
    '«Recomendados para tu puesto» muestra el puesto, «Primeros auxilios» y «Trabajos en altura», en el orden de la ruta, y no «Riesgo eléctrico»',
  ),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'cursos');
    await expect
      .poll(() => enLista(page, 'Recomendados para tu puesto'))
      .toEqual([c.auxilios.id, c.altura.id]);
  },
);

Entonces(
  exacto('El catálogo completo sigue debajo con todos los cursos'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'cursos');
    await expect
      .poll(() => enLista(page, 'Cursos del catálogo'))
      .toEqual(expect.arrayContaining([c.auxilios.id, c.altura.id, c.electrico.id]));
  },
);

Entonces(
  exacto('Con la búsqueda los recomendados no se muestran y vuelven al borrarla'),
  async ({ page }) => {
    await expect(recomendados(page)).toBeVisible();
  },
);

Entonces(exacto('Quien no tiene rutas para su puesto no ve la sección'), ({ mundo }) => {
  expect(mundo.sinRecomendados).toBe(0);
});

// ── CP-CUR-22 · Buscador de la cabecera ───────────────────────────────────────

Dado(
  exacto(
    'Norma Quispe en Inicio y los cursos publicados «Trabajos en altura» y «Primeros auxilios» de Empresa Andina',
  ),
  async ({ page, mundo }) => {
    await normaEnAndina(mundo);
    await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { name: 'Hola, Norma' })).toBeVisible();
  },
);

/** Comprueba que el catálogo muestre la búsqueda y el curso esperado, y no el otro. */
async function catalogoCon(page: Page, q: string, si: CursoE2e, no: CursoE2e): Promise<void> {
  await expect(page).toHaveURL(new RegExp(`/catalogo\\?q=${q}$`));
  await expect(busquedaCatalogo(page)).toHaveValue(q);
  await expect(page.locator(`article[data-curso="${si.id}"]`)).toBeVisible();
  await expect(page.locator(`article[data-curso="${no.id}"]`)).toHaveCount(0);
}

Cuando(exacto('Busca «altura» en el buscador de la cabecera'), async ({ page, mundo }) => {
  const c = leer(mundo, 'cursos');
  await busquedaCabecera(page).fill('altura');
  await busquedaCabecera(page).press('Enter');
  await catalogoCon(page, 'altura', c.altura, c.auxilios);
});

Cuando(
  exacto('Con el catálogo abierto, busca «auxilios» en la cabecera'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'cursos');
    await busquedaCabecera(page).fill('auxilios');
    await busquedaCabecera(page).press('Enter');
    await catalogoCon(page, 'auxilios', c.auxilios, c.altura);
  },
);

Cuando(
  exacto('En un celular de 360 px abre el buscador con la lupa y busca «altura»'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'cursos');
    await page.setViewportSize(MOVIL);
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { name: 'Hola, Norma' })).toBeVisible();
    await expect(busquedaCabecera(page)).toBeHidden();
    await sinDesborde(page);
    await page.getByRole('button', { name: 'Abrir el buscador' }).click();
    await expect(busquedaCabecera(page)).toBeFocused();
    await sinDesborde(page);
    const caja = await busquedaCabecera(page).boundingBox();
    const menu = await page.getByRole('button', { name: 'Menú', exact: true }).boundingBox();
    // En su propia fila, debajo de la primera.
    mundo.buscadorEnOtraFila = (caja?.y ?? 0) >= (menu?.y ?? 0) + (menu?.height ?? 0);
    await busquedaCabecera(page).fill('altura');
    await busquedaCabecera(page).press('Enter');
    await catalogoCon(page, 'altura', c.altura, c.auxilios);
  },
);

Entonces(
  exacto('Se abre el catálogo con «altura» en la búsqueda y solo los cursos que coinciden'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'cursos');
    await catalogoCon(page, 'altura', c.altura, c.electrico);
  },
);

Entonces(exacto('La segunda búsqueda reemplaza la primera'), async ({ page, mundo }) => {
  // Lo que se escribe en el catálogo reemplaza la búsqueda de la cabecera, y la misma búsqueda de
  // la cabecera vuelve a aplicarse.
  const c = leer(mundo, 'cursos');
  await busquedaCatalogo(page).fill('');
  await expect(page.locator(`article[data-curso="${c.auxilios.id}"]`)).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo$/);
  await page.getByRole('button', { name: 'Abrir el buscador' }).click();
  await busquedaCabecera(page).fill('altura');
  await busquedaCabecera(page).press('Enter');
  await catalogoCon(page, 'altura', c.altura, c.auxilios);
});

Entonces(
  exacto('En 360 px el buscador se abre en su propia fila, sin desbordar la pantalla'),
  async ({ page, mundo }) => {
    expect(mundo.buscadorEnOtraFila).toBe(true);
    await sinDesborde(page);
    await page.setViewportSize({ width: 800, height: 900 });
    await sinDesborde(page);
  },
);

Entonces(exacto('El admin de empresa no ve este buscador'), async ({ browser, mundo }) => {
  const admin = await usuario(leer(mundo, 'empresa'), 'Carla', null, 'admin_empresa');
  const contexto = await browser.newContext();
  try {
    const otra = await contexto.newPage();
    await iniciarSesionEnNavegador(otra, admin);
    await otra.goto('/admin/cursos');
    await expect(otra.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(busquedaCabecera(otra)).toHaveCount(0);
  } finally {
    await contexto.close();
  }
});

// ── CP-PRO-25 · Descargar obligatorios (RN-PRO-07) ────────────────────────────

const tarjeta = (page: Page, c: CursoE2e) => page.locator(`article[data-curso="${c.id}"]`);
const DISPONIBLE = '✓ Disponible sin conexión';

Dado(
  exacto(
    'Juan Quispe con dos cursos obligatorios con lecciones descargables, uno obligatorio bloqueado por un prerrequisito y uno opcional descargable',
  ),
  async ({ page, mundo }) => {
    await page.setViewportSize(MOVIL);
    mundo.revisar360 = async (p: Page) => {
      await expect(p.getByRole('list', { name: 'Mis cursos' })).toBeVisible();
      await sinDesborde(p);
    };
    const { empresa } = await crearAndina();
    const puesto = await crearPuesto(empresa, 'Operario');
    const juan = await usuario(empresa, 'Juan', puesto);
    const categoria = await crearCategoria('Seguridad');
    const curso = async (titulo: string, obligatorio: boolean) => {
      const c = await crearCurso({
        titulo: `${titulo} ${categoria.nombre}`,
        categoria: categoria.id,
        empresa,
        obligatorio,
        lecciones: 2,
        conEvaluacion: true,
      });
      await bd().leccion.updateMany({
        where: { id: { in: c.lecciones } },
        data: { permite_offline: true },
      });
      await crearMatricula({ empresa, usuario: juan, curso: c.id, estado: 'en_curso' });
      return c;
    };
    const sst = await curso('Seguridad y Salud', true);
    const epp = await curso('Uso correcto de EPP', true);
    const bloqueado = await curso('Espacios confinados', true);
    const opcional = await curso('Ergonomía', false);
    await rutaDelPuesto(empresa, puesto, 'Inducción', [sst, bloqueado], sst);
    Object.assign(mundo, { empresa, juan, descargas: { sst, epp, bloqueado, opcional } });
    await iniciarSesionEnNavegador(page, juan);
    await page.goto('/mis-cursos');
    await expect(tarjeta(page, sst)).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
  },
);

const confirmacion = (page: Page) =>
  page.getByRole('group', { name: 'Confirmar la descarga de los obligatorios' });

Cuando(exacto('Juan pulsa «⬇ Descargar obligatorios» en Mis cursos'), async ({ page, mundo }) => {
  const c = leer(mundo, 'descargas');
  // T-109 (#515): el panel de descarga se abre con «Sin señal», en los filtros.
  await page.getByRole('button', { name: /^Sin señal/ }).click();
  await page.getByRole('button', { name: '⬇ Descargar obligatorios' }).click();
  const grupo = confirmacion(page);
  await expect(
    grupo.getByText(/2 cursos obligatorios, uno por uno \(\d+(\.\d)? (KB|MB) en total\)/),
  ).toBeVisible();
  for (const x of [c.sst, c.epp]) {
    await expect(
      grupo.getByRole('listitem').filter({ hasText: new RegExp(`^${x.titulo} · \\d`) }),
    ).toBeVisible();
  }
  await expect(
    grupo.getByText(`No se incluye ${c.bloqueado.titulo}: Primero aprueba ${c.sst.titulo}.`),
  ).toBeVisible();
  // Nada se guardó todavía.
  mundo.antes = await page.evaluate(() => localStorage.getItem('novit-descargas'));
  await sinDesborde(page);
});

Cuando(exacto('Confirma la descarga'), async ({ page }) => {
  await confirmacion(page)
    .getByRole('button', { name: /^Descargar \d/ })
    .click();
  await expect(
    page
      .getByText('Modo offline para obra y mina')
      .locator('..')
      .getByText(/2 descargados · \d/),
  ).toBeVisible({ timeout: 30_000 });
});

Cuando(exacto('Corta la conexión y abre Mis cursos'), async ({ page, mundo }) => {
  const c = leer(mundo, 'descargas');
  // T-90 (#466): las tarjetas de Mis cursos ya no llevan la descarga por curso; lo descargado se lee
  // del índice del celular y «✓ Disponible sin conexión» se ve en el detalle de cada curso.
  const enCelular = await page.evaluate(() => {
    const texto = localStorage.getItem('novit-descargas');
    return Object.keys(
      texto ? (JSON.parse(texto) as { cursos: Record<string, unknown> }).cursos : {},
    );
  });
  const descargado = (x: { id: string }) => (enCelular.includes(x.id) ? 1 : 0);
  mundo.disponibles = {
    sst: descargado(c.sst),
    epp: descargado(c.epp),
    bloqueado: descargado(c.bloqueado),
    opcional: descargado(c.opcional),
  };
  await page.goto(`/cursos/${c.sst.id}`);
  await expect(page.getByText(DISPONIBLE)).toBeVisible();
  await page.goto('/mis-cursos');
  await expect(tarjeta(page, c.sst)).toBeVisible();
  await expect(page.getByRole('button', { name: '⬇ Descargar obligatorios' })).toHaveCount(0);
  await page.context().setOffline(true);
  await page.goto('/mis-cursos');
});

Entonces(
  exacto(
    'Antes de descargar ve el tamaño total, el de cada curso y que el bloqueado no se incluye',
  ),
  ({ mundo }) => {
    expect(mundo.antes).toBeNull();
  },
);

Entonces(
  exacto(
    'Los dos obligatorios se descargan uno por uno y quedan «✓ Disponible sin conexión»; el opcional y el bloqueado no se descargan',
  ),
  ({ mundo }) => {
    expect(mundo.disponibles).toEqual({ sst: 1, epp: 1, bloqueado: 0, opcional: 0 });
  },
);

Entonces(exacto('Sin conexión ve los dos cursos descargados'), async ({ page, mundo }) => {
  const c = leer(mundo, 'descargas');
  await expect(page.getByText('2 cursos listos sin conexión')).toBeVisible();
  await expect
    .poll(async () => (await enLista(page, 'Cursos descargados')).sort())
    .toEqual([c.sst.id, c.epp.id].sort());
  // Sin conexión no hay buscador: el catálogo necesita la red.
  await expect(busquedaCabecera(page)).toHaveCount(0);
  await sinDesborde(page);
  await page.context().setOffline(false);
  await page.goto('/mis-cursos');
});
