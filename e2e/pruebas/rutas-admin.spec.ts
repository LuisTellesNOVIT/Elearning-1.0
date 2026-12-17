import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso } from '../casos/datos-cursos.js';

// HU-A07 (#80): «Constructor de rutas» en escritorio y en 360 px (proyectos «escritorio» y
// «movil-360»), sin desborde horizontal y con contraste AA (WCAG 2.1). Lista, editor con cursos en
// orden y prerrequisito, activar y asignar a un puesto.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Rutas del admin (HU-A07 #80)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('arma una ruta con prerrequisito, la activa y la asigna a un puesto', async ({ page }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const categoria = await crearCategoria('Seguridad');
    const sufijo = String(Date.now()).slice(-5);
    const sst = await crearCurso({
      titulo: `Seguridad y Salud en el Trabajo ${sufijo}`,
      categoria: categoria.id,
      empresa: a.empresa,
    });
    const alt = await crearCurso({
      titulo: `Trabajos en altura con un título largo para el celular ${sufijo}`,
      categoria: categoria.id,
      empresa: a.empresa,
    });

    await iniciarSesionEnNavegador(page, a.maria);
    await page.goto('/admin/rutas');
    await expect(
      page.getByRole('heading', { name: 'Constructor de rutas', level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('Aún no hay rutas')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await page.getByRole('link', { name: '+ Nueva ruta' }).click();
    await expect(page.getByText('Tu ruta está vacía')).toBeVisible();
    await page.getByLabel('Nombre de la ruta').fill('Inducción operativa');
    for (const c of [sst, alt]) {
      await page.getByLabel('Buscar curso').fill(c.codigo);
      await page.getByRole('button', { name: `Agregar ${c.titulo}` }).click();
    }
    const pasos = page.getByRole('list', { name: 'Cursos de la ruta' });
    await expect(pasos.getByRole('listitem')).toHaveCount(2);
    await page.getByLabel(`Prerrequisito de ${alt.titulo}`).selectOption(sst.id);
    // Al subir ALT, deja de tener un curso anterior y pierde el prerrequisito (RN-RUT-04).
    await page.getByRole('button', { name: `Subir ${alt.titulo}` }).click();
    await expect(page.getByLabel(`Prerrequisito de ${sst.titulo}`)).toHaveValue('');
    await page.getByRole('button', { name: `Subir ${sst.titulo}` }).click();
    await page.getByLabel(`Prerrequisito de ${alt.titulo}`).selectOption(sst.id);
    expect(await sinDesborde(page)).toBe(true);

    await page.getByRole('button', { name: 'Activar ruta' }).click();
    await expect(page.getByText('Ruta guardada y activada.')).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/rutas\/[0-9a-f-]{36}$/);
    const ruta = await bd().ruta.findFirstOrThrow({
      where: { empresa_id: a.empresa },
      include: { cursos: { orderBy: { orden: 'asc' } } },
    });
    expect(ruta.estado).toBe('activa');
    expect(ruta.cursos.map((c) => [c.curso_id, c.prerrequisito_curso_id])).toEqual([
      [sst.id, null],
      [alt.id, sst.id],
    ]);

    const form = page.getByRole('form', { name: 'Asignar la ruta' });
    await form.getByLabel('Puesto', { exact: true }).selectOption({ label: 'Soldador' });
    await form.getByLabel('Plazo en días (opcional)').fill('30');
    await form.getByRole('button', { name: 'Asignar' }).click();
    const asignaciones = page.getByRole('list', { name: 'Asignaciones de la ruta' });
    await expect(asignaciones).toContainText('Puesto: Soldador');
    await expect(asignaciones).toContainText('Plazo de 30 días');
    await expect(asignaciones).toContainText('0 matrículas creadas', { timeout: 15_000 });
    expect(await sinDesborde(page)).toBe(true);
    expect(await contrasteMinimo(page.locator('main'))).toBeGreaterThanOrEqual(4.5);

    await page.goto('/admin/rutas');
    const fila = page.locator('tr[data-ruta="Inducción operativa"]');
    // Horas de contenido, como el prototipo: 90 + 90 min (T-78 #423, P-178 #431).
    await expect(fila).toContainText('2 cursos · 3 h');
    await expect(fila).toContainText('1 asignación');
    await expect(fila).toContainText('Activa');
    expect(await sinDesborde(page)).toBe(true);
  });
});
