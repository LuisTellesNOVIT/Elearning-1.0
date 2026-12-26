import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import {
  abrirCargaExcel,
  aseguradoraSinEmifast,
  clienteNuevo,
  comoArchivo,
  llenarPlantilla,
  persona,
  revisarEnPantalla,
} from '../casos/datos-planilla-excel.js';

// T-167 (#614, RN-INT-21): los tres pasos de «Cargar por Excel» en escritorio y en 360 px, sin
// desborde y con el foco en el título de cada paso. Los datos guardados los comprueba CP-EMI-22.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('RN-INT-21: cargar un cliente y sus usuarios por Excel en tres pasos', async ({ page }) => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');
  test.setTimeout(120_000);
  const { lucia } = await aseguradoraSinEmifast();
  const cliente = {
    ...clienteNuevo(),
    correoAdmin: `maria.fernanda.fuentes.${randomUUID()}@example.com`,
  };
  const archivo = await llenarPlantilla(cliente, [
    persona('Norma', 'Quispe'),
    persona('Luis', 'Rojas', `luis.${randomUUID().slice(0, 8)}@example.com`),
    ['DNI', '4539', 'Rosa', 'Vega'],
  ]);
  const titulo = page.getByRole('heading', { name: 'Cargar cliente y usuarios por Excel' });

  await abrirCargaExcel(page, lucia);
  await expect(titulo).toBeFocused();
  await expect(page.getByRole('link', { name: 'Descargar plantilla' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Descargar ejemplo lleno' })).toBeVisible();
  expect(await sinDesborde(page)).toBe(true);

  await revisarEnPantalla(page, comoArchivo(archivo));
  await expect(page.getByText('Todavía no se guardó nada.')).toBeVisible();
  await expect(titulo).toBeFocused();
  expect(await sinDesborde(page)).toBe(true);

  // El correo largo del admin parte dentro del aviso, sin salirse de su caja.
  const correoDentro = await page
    .getByRole('listitem')
    .filter({ hasText: cliente.correoAdmin })
    .evaluate((li) => {
      const texto = document.createRange();
      texto.selectNodeContents(li);
      const caja = li.closest('[role=status]')?.getBoundingClientRect();
      return caja !== undefined && texto.getBoundingClientRect().right <= caja.right;
    });
  expect(correoDentro).toBe(true);

  await page.getByRole('button', { name: 'Confirmar y cargar' }).click();
  await expect(page.getByText(`${cliente.razon}: cliente creado`)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: 'Descargar Excel de errores' })).toBeVisible();
  expect(await sinDesborde(page)).toBe(true);

  await page.getByRole('button', { name: 'Listo' }).click();
  await expect(titulo).toHaveCount(0);
  // La tabla de empresas ya trae al cliente nuevo.
  await expect(page.getByText(cliente.razon).first()).toBeVisible();
});
