import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import {
  abrirImprimible,
  abrirReportes,
  conCertificado,
  crearCursoReporte,
  crearSede,
  crearTrabajador,
  indicador,
  matricular,
  valorIndicador,
} from '../casos/datos-reportes.js';

// HU-A10 · Reportes (#74) en escritorio y en 360 px (proyectos escritorio y movil-360): la pantalla
// de Reportes del prototipo («Tableros y reportes de avance»), la programación de envíos y la vista
// imprimible (P-101 #199). La supervisora ve su sede y la vista imprimible, sin Excel ni
// programación (RN-REP-01, P-99 #197). WCAG 2.1 AA: contraste 4.5:1, controles con nombre y sin
// desborde horizontal.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function escenario() {
  const a = await crearAndina();
  const callao = await crearSede(a.empresa, 'Planta Callao');
  const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
  await conCertificado(
    a.empresa,
    await crearTrabajador(a.empresa, a.sedes.lima, 'Rosa'),
    sst.id,
    'vigente',
  );
  await conCertificado(
    a.empresa,
    await crearTrabajador(a.empresa, callao, 'Elena'),
    sst.id,
    'vencido',
  );
  await matricular({
    empresa: a.empresa,
    usuario: await crearTrabajador(a.empresa, callao, 'Dante'),
    curso: sst.id,
    estado: 'en_curso',
  });
  return { a, callao };
}

test.describe('Reportes (HU-A10 #74)', () => {
  test('la admin ve el reporte, programa y cancela un envío automático', async ({ page }) => {
    const { a } = await escenario();
    await iniciarSesionEnNavegador(page, a.maria);
    await abrirReportes(page);

    // Los 8 indicadores de P-100, con las mismas cifras que el Tablero (1 de 3 = 33 %).
    expect(await valorIndicador(page, 'Cumplimiento general')).toBe('33 %');
    for (const titulo of [
      'Trabajadores al día',
      'Con cursos vencidos',
      'Certificados por vencer',
      'Horas de capacitación',
      'Nota promedio',
      'Cursos activos',
      'Certificados vigentes',
    ]) {
      await expect(indicador(page, titulo)).toBeVisible();
    }
    await expect(page.getByText(/vs mes anterior/i)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Ranking de sedes' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Avance por trabajador (3)' })).toBeVisible();

    // El filtro por estado deja solo a Elena (vencido).
    const detalle = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Avance por trabajador (3)' }) });
    await expect(detalle.getByRole('row')).toHaveCount(4);
    await page.getByLabel('Estado').selectOption('vencido');
    await expect(detalle.getByRole('row')).toHaveCount(2);
    await expect(detalle.getByRole('row', { name: /Elena/ })).toBeVisible();

    // Programar envío: semanal por correo; aparece en «Envíos automáticos activos».
    await page.getByRole('button', { name: 'Programar envío', exact: true }).click();
    const dialogo = page.getByRole('dialog', { name: 'Programar envío automático' });
    await expect(dialogo.getByRole('radio', { name: 'Semanal (lunes)' })).toBeChecked();
    await dialogo.getByRole('radio', { name: 'PDF + Excel' }).check();
    const correo = correoUnico('gerencia');
    await dialogo.getByLabel('Destinatarios').fill(correo);
    await dialogo.getByRole('button', { name: 'Activar envío automático' }).click();
    await expect(dialogo).toBeHidden();
    await expect(page.getByText('Se activó el envío automático.')).toBeVisible();
    const lista = page.getByRole('region', { name: /Envíos automáticos activos/ });
    await expect(lista).toContainText(`Semanal (lunes) · PDF + Excel · por correo → ${correo}`);
    await expect(lista).toContainText('08:00');

    // WCAG 1.4.3 y 360 px sin desborde.
    expect(await contrasteMinimo(indicador(page, 'Cumplimiento general'))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(await sinDesborde(page)).toBe(true);

    // Cancelar el envío lo quita de la lista.
    await lista.getByRole('button', { name: /^Cancelar el envío semanal/ }).click();
    await expect(page.getByText('Se canceló el envío automático.')).toBeVisible();
    await expect(page.getByRole('region', { name: /Envíos automáticos activos/ })).toHaveCount(0);
  });

  test('la supervisora ve su sede y la vista imprimible, sin Excel ni programación', async ({
    page,
  }) => {
    const { a } = await escenario();
    const supervisora = await crearUsuario(a.empresa, {
      nombres: 'Pilar',
      paterno: 'Prueba',
      sede: a.sedes.lima,
      email: correoUnico('pilar'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: a.sedes.lima }, { clave: 'trabajador' }],
    });
    await iniciarSesionEnNavegador(page, supervisora);
    await abrirReportes(page);
    expect(await valorIndicador(page, 'Cumplimiento general')).toBe('100 %');
    await expect(page.getByRole('button', { name: 'Excel', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Programar envío', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: 'PDF', exact: true }).click();
    await expect(page.getByRole('heading', { name: '3. Ranking de sedes' })).toBeVisible({
      timeout: 20_000,
    });
    await expect(
      page.locator('section').filter({ hasText: '3. Ranking de sedes' }).locator('tbody tr'),
    ).toHaveCount(1);
    expect(await sinDesborde(page)).toBe(true);
  });

  test('la vista imprimible lleva la marca, la nota de la Ley 29783 y el pie de NOVIT', async ({
    page,
  }) => {
    const { a } = await escenario();
    await iniciarSesionEnNavegador(page, a.maria);
    await abrirImprimible(page);
    await expect(page.getByRole('img', { name: 'FeSeguros' })).toBeVisible();
    await expect(page.getByText(/Ley N\.º 29783/)).toBeVisible();
    await expect(
      page.locator('article footer').getByText('Plataforma operada por NOVIT Learning'),
    ).toBeVisible();
    expect(
      await contrasteMinimo(page.getByRole('heading', { name: 'Empresa Andina S.A.C.' })),
    ).toBeGreaterThanOrEqual(4.5);
    expect(await sinDesborde(page)).toBe(true);
  });
});
