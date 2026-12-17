import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { contrasteMinimo } from '../casos/contraste.js';
import { bd, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula, matriculasDe } from '../casos/datos-cursos.js';

// T-77 (#422; P-175 #424): Admin › Usuarios con «Último acceso» y selección múltiple con
// «Asignar cursos» (POST /matriculas, P-129 #235; CP-PRO-07, CP-PRO-12) y «Desactivar» uno por uno
// (RN-USR-06, RN-USR-08, RN-USR-09), en escritorio y en 360 px. Solo la empresa propia (RN-SEG-08).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Usuarios: selección múltiple (T-77 #422)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('la admin asigna cursos a varios usuarios y ve los omitidos con su motivo', async ({
    page,
  }) => {
    const andina = await crearAndina();
    const otra = await crearAndina();
    const categoria = await crearCategoria('Seguridad');
    const sufijo = randomUUID().slice(0, 6);
    const altura = await crearCurso({
      titulo: `Trabajos en altura ${sufijo}`,
      categoria: categoria.id,
      empresa: andina.empresa,
    });
    const epp = await crearCurso({
      titulo: `Uso de EPP ${sufijo}`,
      categoria: categoria.id,
      empresa: andina.empresa,
    });
    await crearCurso({
      titulo: `Borrador ${sufijo}`,
      categoria: categoria.id,
      empresa: andina.empresa,
      estado: 'borrador',
    });
    const rosa = await crearUsuario(andina.empresa, { nombres: 'Rosa', paterno: 'Huamán' });
    const carlos = await crearUsuario(andina.empresa, { nombres: 'Carlos', paterno: 'Ramos' });
    await crearUsuario(otra.empresa, { nombres: 'José', paterno: 'Mamani' });
    // Rosa ya tiene EPP en curso: se omite con el motivo de RN-PRO-01 (CP-PRO-07, CP-PRO-12).
    await crearMatricula({
      empresa: andina.empresa,
      usuario: rosa,
      curso: epp.id,
      estado: 'en_curso',
    });
    // Último acceso de Carlos: hoy en Lima.
    await bd().usuario.update({ where: { id: carlos }, data: { ultimo_acceso: new Date() } });

    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/usuarios');
    const tabla = page.getByRole('table');
    await expect(tabla.getByRole('columnheader', { name: 'Último acceso' })).toBeVisible();
    const filaCarlos = tabla.getByRole('row', { name: /Carlos Ramos/ });
    await expect(filaCarlos.getByText(/^hoy, \d{2}:\d{2}$/)).toBeVisible();
    await expect(tabla.getByRole('row', { name: /Rosa Huamán/ }).getByText('Nunca')).toBeVisible();
    // Solo su empresa (RN-SEG-08).
    await expect(tabla.getByText('José Mamani')).toHaveCount(0);

    await page.getByRole('checkbox', { name: 'Seleccionar a Rosa Huamán' }).check();
    await page.getByRole('checkbox', { name: 'Seleccionar a Carlos Ramos' }).check();
    const barra = page.getByRole('region', { name: 'Usuarios seleccionados' });
    await expect(barra.getByText('2 usuarios seleccionados')).toBeVisible();
    const asignar = barra.getByRole('button', { name: 'Asignar cursos' });
    expect(await contrasteMinimo(asignar)).toBeGreaterThanOrEqual(4.5);
    expect(await sinDesborde(page)).toBe(true);
    await asignar.click();

    const ventana = page.getByRole('dialog', { name: 'Asignar cursos' });
    await expect(ventana).toBeVisible();
    // Escape cierra sin matricular (antes de escribir: en un campo de búsqueda, Escape lo vacía).
    await page.keyboard.press('Escape');
    await expect(ventana).toBeHidden();
    await asignar.click();
    await expect(ventana).toBeVisible();
    await ventana.getByLabel('Buscar curso por título o código').fill(sufijo);
    await expect(ventana.getByText(`Trabajos en altura ${sufijo}`)).toBeVisible();
    // Un curso en borrador no se ofrece (P-129 #235).
    await expect(ventana.getByText(`Borrador ${sufijo}`)).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);
    await ventana
      .getByRole('checkbox', { name: new RegExp(`Trabajos en altura ${sufijo}`) })
      .check();
    await ventana.getByRole('checkbox', { name: new RegExp(`Uso de EPP ${sufijo}`) }).check();
    await ventana.getByLabel('Fecha límite (opcional)').fill('2027-01-31');
    await ventana.getByRole('button', { name: 'Asignar (2)' }).click();

    await expect(ventana).toBeHidden();
    await expect(page.getByText(`Trabajos en altura ${sufijo}: 2 matriculados.`)).toBeVisible();
    await expect(page.getByText(`Uso de EPP ${sufijo}: 1 matriculado, 1 omitido.`)).toBeVisible();
    await expect(page.getByText('Rosa Huamán: Ya está matriculado en este curso.')).toBeVisible();
    await expect(barra).toBeHidden();
    expect(await sinDesborde(page)).toBe(true);

    for (const u of [rosa, carlos]) {
      expect((await matriculasDe(u, altura.id)).map((m) => [m.estado, m.origen])).toEqual([
        ['no_iniciado', 'admin'],
      ]);
    }
    // Rosa conserva su única matrícula de EPP; Carlos tiene la nueva con su fecha límite.
    expect(await matriculasDe(rosa, epp.id)).toHaveLength(1);
    const m = await bd().matricula.findFirstOrThrow({
      where: { usuario_id: carlos, curso_id: epp.id },
    });
    expect(m.fecha_limite?.toISOString().slice(0, 10)).toBe('2027-01-31');
  });

  test('«Desactivar» en lote desactiva uno por uno y no a la propia cuenta (RN-USR-08)', async ({
    page,
  }) => {
    const andina = await crearAndina();
    const luis = await crearUsuario(andina.empresa, { nombres: 'Luis', paterno: 'Cano' });
    const ana = await crearUsuario(andina.empresa, { nombres: 'Ana', paterno: 'Torres' });

    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto('/admin/usuarios');
    await expect(page.getByRole('row', { name: /Ana Torres/ })).toBeVisible();
    await page.getByRole('checkbox', { name: 'Seleccionar los usuarios de esta página' }).check();
    const barra = page.getByRole('region', { name: 'Usuarios seleccionados' });
    await expect(barra.getByText('3 usuarios seleccionados')).toBeVisible();

    page.once('dialog', (d) => {
      expect(d.message()).toBe(
        '¿Desactivar a 3 usuarios? Ya no podrán ingresar; su historial se conserva.',
      );
      void d.accept();
    });
    await barra.getByRole('button', { name: 'Desactivar' }).click();

    await expect(page.getByText('Se desactivó a 2 usuarios.')).toBeVisible();
    await expect(page.getByText(/María .*: No puedes cambiar tu propio acceso\./)).toBeVisible();
    for (const u of [luis, ana]) {
      expect((await bd().usuario.findUniqueOrThrow({ where: { id: u } })).estado).toBe('inactivo');
    }
    expect((await bd().usuario.findUniqueOrThrow({ where: { id: andina.maria } })).estado).toBe(
      'activo',
    );
    expect(await sinDesborde(page)).toBe(true);
  });
});
