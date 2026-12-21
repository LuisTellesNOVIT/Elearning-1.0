import type { Page } from '@playwright/test';

/**
 * T-89 (#465; P-185 #464): «Cerrar sesión» está en el menú de la cuenta de la cabecera (la foto o
 * las iniciales y el nombre), junto a «Mi perfil». Abre el menú y elige la opción.
 */
export async function abrirMenuCuenta(page: Page): Promise<void> {
  await page.getByRole('banner').locator('button[aria-haspopup="menu"]').click();
}

export async function cerrarSesionDesdeMenu(page: Page): Promise<void> {
  await abrirMenuCuenta(page);
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
}
