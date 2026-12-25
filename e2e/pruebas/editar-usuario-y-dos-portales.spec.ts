/**
 * T-138 (#569) y T-139 (#570): el admin de empresa edita a un trabajador y lo nombra supervisor desde
 * la pantalla (CP-USR-13, RN-ACT-10); esa persona gestiona su sede y entra a sus propios cursos con la
 * misma cuenta (CP-SEG-22). T-140 (#571): los pasos para instalar en el iPhone (CP-PRO-21).
 */
import { expect, test } from '@playwright/test';
import { bd, iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { prepararRendicion } from '../casos/datos-evaluacion.js';
import { contrasteMinimo } from '../casos/contraste.js';

test('CP-USR-13 y CP-SEG-22: nombrar supervisor a un trabajador que sigue llevando sus cursos', async ({
  page,
  browser,
}) => {
  const a = await crearAndina();
  const lima = a.sedes.lima;
  const r = await prepararRendicion(a, { titulo: 'Curso de Rosa' });
  const rosa = await crearUsuario(a.empresa, {
    nombres: 'Rosa',
    paterno: 'Díaz',
    sede: lima,
    email: correoUnico('rosa'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });
  await bd().matricula.update({ where: { id: r.matricula }, data: { usuario_id: rosa } });

  await iniciarSesionEnNavegador(page, a.maria);
  await page.goto(`/admin/usuarios/${rosa}`);
  await page.getByRole('button', { name: 'Editar usuario' }).click();
  const formulario = page.getByRole('form', { name: 'Editar a Rosa Díaz' });
  await formulario.getByRole('checkbox', { name: 'Supervisor' }).check();
  expect(await contrasteMinimo(formulario)).toBeGreaterThanOrEqual(4.5);

  // RN-SEG-08: sin sede no se guarda y el motivo queda junto a los roles.
  await formulario.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(formulario.getByText('Elige la sede del supervisor.')).toBeVisible();

  await formulario.getByLabel('Sede que supervisa').selectOption(lima);
  await formulario
    .getByRole('checkbox', { name: 'Aprueba solicitudes de acceso de su sede' })
    .check();
  await formulario.getByLabel('Celular').fill('987654321');
  await formulario.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
  const guardada = await bd().usuario.findUniqueOrThrow({
    where: { id: rosa },
    include: { roles: { include: { rol: true } } },
  });
  expect(guardada.celular).toBe('+51987654321');
  expect(guardada.roles.map((x) => x.rol.clave).sort()).toEqual(['supervisor', 'trabajador']);
  expect(guardada.roles.find((x) => x.rol.clave === 'supervisor')).toMatchObject({
    sede_id: lima,
    aprueba_activacion: true,
  });

  const contexto = await browser.newContext({ viewport: page.viewportSize() });
  const suya = await contexto.newPage();
  await iniciarSesionEnNavegador(suya, rosa);
  await suya.goto('/admin/usuarios');
  await expect(suya.getByRole('heading', { level: 1, name: 'Usuarios' })).toBeVisible();
  // «Certificados» de gestión es del admin de empresa: antes aparecía y respondía 403.
  await expect(suya.locator('a[href="/admin/certificados"]')).toHaveCount(0);
  await expect(suya.locator('a[href="/mis-cursos"]')).toHaveCount(1);
  await suya.goto('/mis-cursos');
  await expect(suya.getByText('Curso de Rosa').first()).toBeVisible();
  await expect(suya).toHaveURL(/\/mis-cursos$/);
  await expect(suya.locator('a[href="/admin/tablero"]').first()).toBeAttached();
  await contexto.close();
});

test('CP-PRO-21: Ingresar explica cómo instalar en el iPhone, y solo ahí', async ({ browser }) => {
  const iphone = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
    viewport: { width: 390, height: 844 },
  });
  const pagina = await iphone.newPage();
  await pagina.goto('/ingresar');
  await pagina.getByText('Instalar en tu iPhone o iPad').click();
  await expect(pagina.getByText('Baja y elige «Agregar a inicio».')).toBeVisible();
  await iphone.close();

  const otro = await browser.newContext();
  const pc = await otro.newPage();
  await pc.goto('/ingresar');
  await expect(pc.getByRole('button', { name: 'Ingresar', exact: true })).toBeVisible();
  await expect(pc.getByText('Instalar en tu iPhone o iPad')).toHaveCount(0);
  await otro.close();
});
