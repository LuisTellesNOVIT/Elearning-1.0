import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, matriculasDe } from '../casos/datos-cursos.js';

// T-26 (#233): «Matricular trabajadores» en la pestaña Matriculados (propuesta de P-82, #160), en
// escritorio y en 360 px. Por sede o puesto, o uno a uno, con fecha límite opcional; solo los
// trabajadores de la propia empresa (RN-SEG-08). WCAG 2.1 AA: diálogo con nombre, casillas con su
// etiqueta, Escape lo cierra, contraste 4.5:1 y sin desborde horizontal.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('la admin elige trabajadores por sede y uno a uno, con fecha límite, y los ve en Matriculados', async ({
  page,
}) => {
  const andina = await crearAndina();
  const otra = await crearAndina();
  const callao = (
    await bd().sede.create({ data: { empresa_id: andina.empresa, nombre: 'Planta Callao' } })
  ).id;
  const categoria = await crearCategoria('Seguridad');
  const curso = await crearCurso({
    titulo: 'Trabajos en altura',
    categoria: categoria.id,
    empresa: andina.empresa,
    obligatorio: true,
  });
  const trabajador = (empresa: string, nombres: string, paterno: string, sede: string) =>
    crearUsuario(empresa, { nombres, paterno, sede, puesto: null });
  const rosa = await trabajador(andina.empresa, 'Rosa', 'Huamán', andina.sedes.lima);
  const carlos = await trabajador(andina.empresa, 'Carlos', 'Ramos', andina.sedes.lima);
  const elena = await trabajador(andina.empresa, 'Elena', 'Ccori', callao);
  await trabajador(otra.empresa, 'José', 'Mamani', otra.sedes.lima);

  await iniciarSesionEnNavegador(page, andina.maria);
  await page.goto(`/admin/cursos/${curso.id}/matriculados`);
  await expect(
    page.getByRole('heading', { name: 'Matriculados: Trabajos en altura' }),
  ).toBeVisible();
  const boton = page.getByRole('button', { name: 'Matricular trabajadores' });
  expect(await contrasteMinimo(boton)).toBeGreaterThanOrEqual(4.5);
  await boton.click();

  const ventana = page.getByRole('dialog', { name: 'Matricular trabajadores' });
  await expect(ventana).toBeVisible();
  // Solo los de su empresa: José (otra empresa) no aparece.
  await expect(ventana.getByText('Rosa Huamán')).toBeVisible();
  await expect(ventana.getByText('José Mamani')).toHaveCount(0);
  expect(await sinDesborde(page)).toBe(true);

  // Escape cierra sin matricular.
  await page.keyboard.press('Escape');
  await expect(ventana).toBeHidden();
  await boton.click();
  await expect(ventana).toBeVisible();

  // Por sede: Planta Callao → Elena.
  await ventana.getByLabel('Sede').selectOption({ label: 'Planta Callao' });
  await expect(ventana.getByText('Rosa Huamán')).toHaveCount(0);
  await ventana.getByRole('button', { name: 'Elegir al que coincide' }).click();
  await expect(ventana.getByText('1 trabajador elegido')).toBeVisible();
  // Uno a uno: Rosa, buscándola por nombre.
  await ventana.getByLabel('Sede').selectOption({ label: 'Todas las sedes' });
  await ventana.getByLabel('Buscar por nombre o DNI').fill('rosa');
  await ventana.getByRole('checkbox', { name: /Rosa Huamán/ }).check();
  await expect(ventana.getByText('2 trabajadores elegidos')).toBeVisible();
  await ventana.getByLabel('Fecha límite (opcional)').fill('2027-01-31');
  expect(await sinDesborde(page)).toBe(true);
  await ventana.getByRole('button', { name: 'Matricular (2)' }).click();

  await expect(ventana).toBeHidden();
  await expect(page.getByText('Se matricularon 2 trabajadores.')).toBeVisible();
  const tabla = page.getByRole('table');
  await expect(tabla.getByText('Rosa Huamán')).toBeVisible();
  await expect(tabla.getByText('Elena Ccori')).toBeVisible();
  await expect(tabla.getByText('Carlos Ramos')).toHaveCount(0);
  for (const u of [rosa, elena]) {
    expect((await matriculasDe(u, curso.id)).map((m) => [m.estado, m.origen])).toEqual([
      ['no_iniciado', 'admin'],
    ]);
  }
  const m = await bd().matricula.findFirstOrThrow({ where: { usuario_id: rosa } });
  expect(m.fecha_limite?.toISOString().slice(0, 10)).toBe('2027-01-31');
  expect(await matriculasDe(carlos, curso.id)).toHaveLength(0);
  expect(await sinDesborde(page)).toBe(true);

  // Otra vez Rosa sola: la API responde 409 (RN-PRO-01) y la ventana lo muestra.
  await boton.click();
  await ventana.getByLabel('Buscar por nombre o DNI').fill('rosa');
  await ventana.getByRole('checkbox', { name: /Rosa Huamán/ }).check();
  await ventana.getByRole('button', { name: 'Matricular (1)' }).click();
  await expect(ventana.getByRole('alert')).toHaveText('Ya está matriculado en este curso.');
  expect(await matriculasDe(rosa, curso.id)).toHaveLength(1);
});

test('un curso archivado no ofrece «Matricular trabajadores» (RN-CUR-04)', async ({ page }) => {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  const curso = await crearCurso({
    titulo: 'Curso archivado',
    categoria: categoria.id,
    empresa: andina.empresa,
    estado: 'archivado',
  });
  await iniciarSesionEnNavegador(page, andina.maria);
  await page.goto(`/admin/cursos/${curso.id}/matriculados`);
  await expect(page.getByRole('heading', { name: 'Matriculados: Curso archivado' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Matricular trabajadores' })).toHaveCount(0);
});
