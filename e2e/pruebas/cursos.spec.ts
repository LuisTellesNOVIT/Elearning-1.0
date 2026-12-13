import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';

// HU-A03 (#67): lista y editor de cursos del portal de administración, en escritorio y en 360 px.
test.describe('Administración de cursos (HU-A03 #67)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('crea un curso y lo edita sin desborde horizontal', async ({ page }) => {
    await bd().categoria.upsert({
      where: { nombre: 'Seguridad' },
      update: {},
      create: { nombre: 'Seguridad', orden: 1 },
    });
    const andina = await crearAndina();
    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/cursos');
    const sinDesborde = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );

    await expect(page.getByRole('heading', { name: 'Cursos', level: 1 })).toBeVisible();
    await expect(page.getByPlaceholder('Buscar cursos…')).toBeVisible();
    expect(await sinDesborde()).toBe(true);

    await page.getByRole('button', { name: '+ Crear curso' }).click();
    await expect(page.getByRole('heading', { name: 'Nuevo curso' })).toBeVisible();
    expect(await sinDesborde()).toBe(true);
    const titulo = `Trabajos en altura ${randomUUID().slice(0, 6)}`;
    await page.getByLabel('Título').fill(titulo);
    await page.getByLabel('Código').fill('alt1');
    await page.getByLabel('Categoría').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Crear curso' }).click();

    await expect(page.getByRole('link', { name: '← Cursos' })).toBeVisible();
    await expect(page.getByText('BORRADOR', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Título')).toHaveValue(titulo);
    await expect(page.getByLabel('Código')).toHaveValue('ALT1');
    await expect(page.getByText('Para publicar falta', { exact: true })).toBeVisible();
    await expect(page.getByText('Evaluación final', { exact: true })).toBeVisible();
    expect(await sinDesborde()).toBe(true);

    await page.getByRole('button', { name: '+ Agregar módulo' }).click();
    await page.getByLabel('Nombre del módulo').fill('Normativa y responsabilidades');
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Módulo 1 · Normativa y responsabilidades' }),
    ).toBeVisible();
    await page.getByRole('button', { name: '+ Agregar lección' }).click();
    await expect(page.getByRole('heading', { name: 'Nueva lección' })).toBeVisible();
    // «Sesión en vivo» no está entre los tipos del editor (decisión #18).
    await expect(page.getByLabel('Tipo de lección').locator('option')).toHaveText([
      'Video',
      'PDF',
      'Presentación',
      'Texto',
      'Enlace',
      'SCORM',
    ]);
    expect(await sinDesborde()).toBe(true);

    await page.getByRole('link', { name: '← Cursos' }).click();
    await expect(page.getByRole('link', { name: `Editar ${titulo}` })).toBeVisible();
    expect(await sinDesborde()).toBe(true);
  });
});
