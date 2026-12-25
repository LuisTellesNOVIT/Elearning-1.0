/**
 * T-141 (#573): el admin de empresa corrige una sede y un puesto (RN-ORG-04). T-142 (#574): renombra y
 * elimina categorías de la encuesta (RN-ENC-02, CP-ENC-14).
 */
import { expect, test, type Page } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearAndina } from '../casos/datos.js';

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('RN-ORG-04: el admin corrige una sede y no puede repetir el nombre de un puesto', async ({
  page,
}, info) => {
  const a = await crearAndina();
  const sede = await bd().sede.create({ data: { empresa_id: a.empresa, nombre: 'Planta Tacnna' } });
  await bd().puesto.createMany({
    data: [
      { empresa_id: a.empresa, nombre: 'Gruero uno', nivel: 'operativo', alto_riesgo: true },
      { empresa_id: a.empresa, nombre: 'Gruero dos', nivel: 'operativo', alto_riesgo: false },
    ],
  });
  await iniciarSesionEnNavegador(page, a.maria);
  await page.goto('/admin/usuarios');
  await page.getByRole('tab', { name: 'Sedes, áreas y puestos' }).click();

  await page.getByRole('button', { name: 'Editar Planta Tacnna' }).click();
  const f = page.getByRole('form', { name: 'Editar Planta Tacnna' });
  await expect(f.getByLabel('Nombre de la sede')).toBeFocused();
  await f.getByLabel('Nombre de la sede').fill('Planta Tacna');
  await f.getByLabel('Región (opcional)').fill('Tacna');
  expect(await contrasteMinimo(f)).toBeGreaterThanOrEqual(4.5);
  expect(await sinDesborde(page)).toBe(true);
  await page.screenshot({ path: info.outputPath('sede.png'), fullPage: true });
  await f.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Se guardaron los cambios de «Planta Tacna».')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar Planta Tacna' })).toBeVisible();
  expect(await bd().sede.findUniqueOrThrow({ where: { id: sede.id } })).toMatchObject({
    nombre: 'Planta Tacna',
    region: 'Tacna',
  });

  await page.getByRole('button', { name: 'Editar Gruero dos' }).click();
  const p = page.getByRole('form', { name: 'Editar Gruero dos' });
  await p.getByLabel('Nombre del puesto').fill('GRUERO UNO');
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(p.getByText('Ya existe un puesto con ese nombre.')).toBeVisible();
  await p.getByLabel('Nombre del puesto').fill('Rigger');
  await p.getByRole('checkbox', { name: 'Puesto de alto riesgo' }).check();
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Se guardaron los cambios de «Rigger».')).toBeVisible();
  expect(
    await bd().puesto.findFirstOrThrow({ where: { empresa_id: a.empresa, nombre: 'Rigger' } }),
  ).toMatchObject({ alto_riesgo: true, nivel: 'operativo' });
});

test('RN-ENC-02: renombra una categoría en uso y elimina solo la que no se usa', async ({
  page,
}, info) => {
  const a = await crearAndina();
  await iniciarSesionEnNavegador(page, a.maria);
  await page.goto('/admin/encuestas');
  await page.getByRole('button', { name: /Configuración/ }).click();
  await expect(page.getByText(/^Administrar categorías/)).toBeVisible();
  await bd().categoriaEvaluacion.create({
    data: { empresa_id: a.empresa, nombre: 'Por error', orden: 90 },
  });
  await page.reload();
  await page.getByRole('button', { name: /Configuración/ }).click();
  await page.getByText(/^Administrar categorías/).click();

  await expect(page.getByRole('button', { name: 'Eliminar Contenido' })).toBeDisabled();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Eliminar Por error' }).click();
  await expect(page.getByText('Se eliminó «Por error».')).toBeVisible();

  await page.getByRole('button', { name: 'Renombrar Contenido' }).click();
  await page.getByLabel('Nombre nuevo de Contenido').fill('Contenido del curso');
  const panel = page.locator('details').filter({ hasText: 'Administrar categorías' });
  expect(await contrasteMinimo(panel)).toBeGreaterThanOrEqual(4.5);
  expect(await sinDesborde(page)).toBe(true);
  await page.screenshot({ path: info.outputPath('categorias.png'), fullPage: true });
  await panel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Ahora se llama «Contenido del curso».')).toBeVisible();
  const nombres = (
    await bd().categoriaEvaluacion.findMany({ where: { empresa_id: a.empresa } })
  ).map((c) => c.nombre);
  expect(nombres).toContain('Contenido del curso');
  expect(nombres).not.toContain('Contenido');
  expect(nombres).not.toContain('Por error');
});
