import { expect, type Page, test } from '@playwright/test';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearIntento, crearMatricula } from '../casos/datos-cursos.js';

// HU-T03 (#63): Mis cursos y Catálogo del trabajador, en escritorio y en 360 px. Cubre los casos
// CP-PRO-16, CP-CUR-11 y CP-CUR-12 (#163, P-85), ya aprobados en cursos-y-progreso.feature: pasan a
// casos/activos.ts cuando se escriban sus pasos Gherkin.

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

test.describe('Mis cursos y catálogo (HU-T03 #63)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-PRO-16: Mis cursos con avance y estado', async ({ page }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const curso = (titulo: string, extra: Partial<Parameters<typeof crearCurso>[0]> = {}) =>
      crearCurso({ titulo, categoria: seguridad.id, empresa, ...extra });
    const sst = await curso('Seguridad y Salud en el Trabajo (SST)', {
      obligatorio: true,
      lecciones: 7,
    });
    const epp = await curso('Uso correcto de EPP', { obligatorio: true });
    const alt = await curso('Trabajos en altura');
    const loto = await curso('Riesgo eléctrico y bloqueo LOTO');
    const inc = await curso('Prevención y control de incendios', {
      obligatorio: true,
      conEvaluacion: true,
    });
    const rcp = await curso('Primeros auxilios y RCP');
    const m = (
      cursoId: string,
      d: Omit<Parameters<typeof crearMatricula>[0], 'empresa' | 'usuario' | 'curso'>,
    ) => crearMatricula({ empresa, usuario: norma, curso: cursoId, ...d });
    await m(sst.id, { estado: 'en_curso', avance: (3 / 7) * 100 });
    await m(epp.id, { estado: 'no_iniciado' });
    await m(alt.id, { estado: 'aprobado', avance: 100, nota_final: 16 });
    await m(loto.id, { estado: 'completado', avance: 100 });
    const deInc = await m(inc.id, { estado: 'completado', avance: 100 });
    await crearIntento({
      evaluacion: inc.evaluacion ?? '',
      matricula: deInc,
      nota: 12,
      enviado_en: new Date(Date.now() - 2 * 3_600_000),
    });
    await m(rcp.id, { estado: 'cerrado', avance: 60 });

    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/mis-cursos');
    await expect(page.getByRole('heading', { name: 'Mis cursos', level: 1 })).toBeVisible();
    await expect(tarjeta(page, sst.titulo)).toBeVisible();

    const estadoDe = async (titulo: string, estado: string, avance: number) => {
      const t = tarjeta(page, titulo);
      await expect(t.getByText(estado, { exact: false }).first()).toBeVisible();
      await expect(t.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(avance));
      return t;
    };
    await estadoDe(sst.titulo, 'En curso', 43);
    await estadoDe(epp.titulo, 'No iniciado', 0);
    const deAlt = await estadoDe(alt.titulo, 'Aprobado', 100);
    await expect(deAlt.getByText('Aprobado · Nota 16.0')).toBeVisible();
    await estadoDe(loto.titulo, 'En curso', 100);
    const deIncendios = await estadoDe(inc.titulo, 'Desaprobado', 100);
    await expect(
      deIncendios.getByText(/^Puede volver a rendir el \d{2}\/\d{2}\/\d{4}$/),
    ).toBeVisible();
    await expect(tarjeta(page, rcp.titulo)).toHaveCount(0);

    for (const obligatorio of [sst, epp, inc]) {
      await expect(
        tarjeta(page, obligatorio.titulo).getByText('Obligatorio', { exact: true }),
      ).toBeVisible();
    }
    for (const opcional of [alt, loto]) {
      await expect(
        tarjeta(page, opcional.titulo).getByText('Obligatorio', { exact: true }),
      ).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: 'Todos · 5' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // Pestañas por estado visible y filtro de obligatorios.
    await page.getByRole('button', { name: 'En curso · 2' }).click();
    await expect(page.getByRole('article')).toHaveCount(2);
    await page.getByRole('button', { name: 'Todos · 5' }).click();
    await page.getByRole('button', { name: 'Solo obligatorios' }).click();
    await expect(page.getByRole('article')).toHaveCount(3);
    await page.getByLabel('Buscar en mis cursos').fill('incendios');
    await expect(page.getByRole('article')).toHaveCount(1);
  });

  test('CP-CUR-11: catálogo con búsqueda, filtros e «Inscribirme»', async ({ page }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const emergencias = await crearCategoria('Emergencias');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const curso = (titulo: string, categoria: string, obligatorio = false) =>
      crearCurso({ titulo, categoria, empresa, obligatorio });
    const sst = await curso('Seguridad y Salud en el Trabajo (SST) AND', seguridad.id, true);
    const alt = await curso('Trabajos en altura AND', seguridad.id);
    const inc = await curso('Prevención y control de incendios AND', emergencias.id, true);
    const rcp = await curso('Primeros auxilios y RCP AND', emergencias.id);
    // T-76 (#421): duraciones distintas para el filtro por duración.
    await bd().curso.update({ where: { id: inc.id }, data: { duracion_min: 300 } });
    await bd().curso.update({ where: { id: rcp.id }, data: { duracion_min: 45 } });
    await crearMatricula({
      empresa,
      usuario: norma,
      curso: sst.id,
      estado: 'en_curso',
      avance: 40,
    });

    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/catalogo');
    await expect(page.getByRole('heading', { name: 'Catálogo', level: 1 })).toBeVisible();
    await expect(tarjeta(page, rcp.titulo)).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // SST: «Continuar» y no «Inscribirme»; los no obligatorios sin matrícula: «Inscribirme».
    await expect(tarjeta(page, sst.titulo).getByRole('link', { name: /^Continuar/ })).toBeVisible();
    await expect(
      tarjeta(page, sst.titulo).getByRole('button', { name: /Inscribirme/ }),
    ).toHaveCount(0);
    await expect(
      tarjeta(page, inc.titulo).getByRole('button', { name: /Inscribirme/ }),
    ).toHaveCount(0);
    for (const libre of [alt, rcp]) {
      await expect(
        tarjeta(page, libre.titulo).getByRole('button', { name: /Inscribirme/ }),
      ).toBeVisible();
    }

    const buscar = page.getByLabel('Buscar cursos');
    await buscar.fill('ALTURA');
    await expect(tarjeta(page, alt.titulo)).toBeVisible();
    await expect(tarjeta(page, rcp.titulo)).toHaveCount(0);
    await buscar.fill('prevencion');
    await expect(tarjeta(page, inc.titulo)).toBeVisible();
    await expect(tarjeta(page, alt.titulo)).toHaveCount(0);
    await buscar.fill('');

    await page.getByRole('button', { name: emergencias.nombre, exact: true }).click();
    await expect(page.getByRole('article')).toHaveCount(2);
    await expect(tarjeta(page, inc.titulo)).toBeVisible();
    await expect(tarjeta(page, rcp.titulo)).toBeVisible();

    // T-76 (#421): filtro por duración y orden, en la pantalla (prototipo `is.catalogo`).
    const enOrden = () =>
      page.locator('article[data-curso]').evaluateAll((t) => t.map((a) => a.dataset.curso));
    const duracion = page.getByLabel('Duración');
    const orden = page.getByLabel('Ordenar por');
    await duracion.selectOption({ label: 'Más de 4 h' });
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(tarjeta(page, inc.titulo)).toBeVisible();
    await duracion.selectOption({ label: 'Menos de 2 h' });
    await expect(page.getByRole('article')).toHaveCount(1);
    await expect(tarjeta(page, rcp.titulo)).toBeVisible();
    await duracion.selectOption({ label: '2 a 4 h' });
    await expect(page.getByText('Sin resultados')).toBeVisible();
    await duracion.selectOption({ label: 'Duración' });
    await orden.selectOption({ label: 'Nombre A-Z' });
    await expect.poll(enOrden).toEqual([inc.id, rcp.id]);
    await orden.selectOption({ label: 'Obligatorios primero' });
    await expect.poll(enOrden).toEqual([inc.id, rcp.id]);
    await orden.selectOption({ label: 'Relevancia' });
    expect(await sinDesborde(page)).toBe(true);

    await page.getByRole('button', { name: 'Todas', exact: true }).click();
    await expect(tarjeta(page, sst.titulo)).toBeVisible();
    await expect(tarjeta(page, alt.titulo)).toBeVisible();

    // RN-PRO-10: se inscribe en el momento, sin aprobación.
    await tarjeta(page, rcp.titulo)
      .getByRole('button', { name: /Inscribirme/ })
      .click();
    await expect(page.getByText(`Te inscribiste en ${rcp.titulo}.`)).toBeVisible();
    await expect(tarjeta(page, rcp.titulo).getByText('No iniciado')).toBeVisible();
    await expect(tarjeta(page, rcp.titulo).getByRole('link', { name: /^Iniciar/ })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });

  test('T-133: Mis cursos se agrupa por rutas, en su orden, y se puede plegar cada una', async ({
    page,
  }) => {
    const { empresa } = await crearAndina();
    const categoria = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const titulos = ['Trabajos en altura', 'Uso correcto de EPP', 'Orden y limpieza'];
    const cursos: string[] = [];
    for (const titulo of titulos) {
      const c = await crearCurso({ titulo, categoria: categoria.id, empresa });
      await crearMatricula({
        empresa,
        usuario: norma,
        curso: c.id,
        estado: 'en_curso',
        avance: 40,
      });
      cursos.push(c.id);
    }
    const [altura, epp] = cursos as [string, string, string];
    await bd().ruta.create({
      data: {
        empresa_id: empresa,
        nombre: 'Inducción operativa',
        estado: 'activa',
        cursos: {
          create: [
            { curso_id: epp, orden: 1 },
            { curso_id: altura, orden: 2 },
          ],
        },
        asignaciones: { create: { tipo: 'usuario', objetivo_id: norma } },
      },
    });
    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/mis-cursos');

    const ruta = page.getByRole('list', { name: 'Cursos de Inducción operativa' });
    await expect(ruta.getByRole('heading', { level: 3 })).toHaveText([
      'Uso correcto de EPP',
      'Trabajos en altura',
    ]);
    await expect(
      page.getByRole('list', { name: 'Cursos de Otros cursos' }).getByRole('heading', { level: 3 }),
    ).toHaveText(['Orden y limpieza']);
    await expect(page.getByText('0 de 2 aprobados')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await page.getByRole('heading', { name: 'Inducción operativa' }).click();
    await expect(ruta).toBeHidden();
    await page.getByRole('heading', { name: 'Inducción operativa' }).click();
    await ruta.getByRole('link', { name: 'Uso correcto de EPP', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${epp}$`));
  });

  test('T-126: toda la tarjeta abre el detalle del curso, en Mis cursos y en el catálogo', async ({
    page,
  }) => {
    const { empresa } = await crearAndina();
    const categoria = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const mio = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa,
    });
    const libre = await crearCurso({
      titulo: 'Orden y limpieza en el taller',
      categoria: categoria.id,
      empresa,
    });
    await crearMatricula({
      empresa,
      usuario: norma,
      curso: mio.id,
      estado: 'en_curso',
      avance: 40,
    });
    await iniciarSesionEnNavegador(page, norma);

    for (const [ruta, curso] of [
      ['/mis-cursos', mio],
      ['/catalogo', libre],
    ] as const) {
      await page.goto(ruta);
      const t = tarjeta(page, curso.titulo);
      await expect(t).toBeVisible();
      const caja = await t.boundingBox();
      if (!caja) throw new Error('La tarjeta no se dibujó.');
      // La foto y una zona sin texto.
      for (const position of [
        { x: 30, y: caja.height / 2 },
        { x: caja.width - 12, y: caja.height / 2 },
      ]) {
        await t.click({ position });
        await expect(page).toHaveURL(new RegExp(`/cursos/${curso.id}$`));
        await page.goBack();
        await expect(t).toBeVisible();
      }
    }
    // El botón conserva su acción: inscribe sin salir del catálogo.
    await tarjeta(page, libre.titulo)
      .getByRole('button', { name: /Inscribirme/ })
      .click();
    await expect(page.getByText(`Te inscribiste en ${libre.titulo}.`)).toBeVisible();
    await expect(page).toHaveURL(/\/catalogo$/);
  });

  test('CP-CUR-12: el catálogo muestra solo lo que el trabajador puede ver', async ({ page }) => {
    const andina = await crearAndina();
    const otra = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const juan = await trabajador(empresa, 'Juan', 'Pérez');
    const sufijo = seguridad.nombre;
    const general = await crearCurso({
      titulo: `General ${sufijo}`,
      categoria: seguridad.id,
      empresa: null,
    });
    const propio = await crearCurso({
      titulo: `Propio ${sufijo}`,
      categoria: seguridad.id,
      empresa,
    });
    const borrador = await crearCurso({
      titulo: `Borrador ${sufijo}`,
      categoria: seguridad.id,
      empresa,
      estado: 'borrador',
    });
    const archivado = await crearCurso({
      titulo: `Archivado ${sufijo}`,
      categoria: seguridad.id,
      empresa,
      estado: 'archivado',
      lecciones: 3,
    });
    const ajeno = await crearCurso({
      titulo: `De otra empresa ${sufijo}`,
      categoria: seguridad.id,
      empresa: otra.empresa,
    });
    await crearMatricula({
      empresa,
      usuario: juan,
      curso: archivado.id,
      estado: 'en_curso',
      avance: 33,
    });

    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/catalogo');
    await page.getByLabel('Buscar cursos').fill(sufijo);
    await expect(tarjeta(page, general.titulo)).toBeVisible();
    await expect(tarjeta(page, propio.titulo)).toBeVisible();
    await expect(page.getByRole('article')).toHaveCount(2);

    const token = await tokenDe(norma);
    for (const oculto of [borrador, ajeno]) {
      const r = await api('GET', `/cursos/${oculto.id}`, { token });
      expect(r.estado).toBe(404);
      expect(r.cuerpo).toEqual({
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
      });
    }

    // RN-CUR-04: Juan sigue con su curso archivado desde Mis cursos.
    await page.context().clearCookies();
    await iniciarSesionEnNavegador(page, juan);
    await page.goto('/mis-cursos');
    await tarjeta(page, archivado.titulo)
      .getByRole('link', { name: archivado.titulo, exact: true })
      .click();
    await expect(page.getByRole('heading', { name: archivado.titulo, level: 2 })).toBeVisible();
    await expect(page.getByText(/Curso archivado/)).toBeVisible();
    await expect(
      page.getByRole('listitem').filter({ hasText: /^Paso \d+\s*Lección 3\s*Lectura\s*10 min/ }),
    ).toBeVisible();
    await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '33');
    expect(await sinDesborde(page)).toBe(true);
  });
});
