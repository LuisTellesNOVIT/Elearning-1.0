import { createHash, randomBytes } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { bd, crearEmpresa, digitos } from '../casos/datos-acceso.js';

/**
 * Pantallas de acceso con la marca FeSeguros (HU-T01, #59). Corre en escritorio y a 360 px
 * (proyecto movil-360): estructura y textos del prototipo, sin desborde horizontal.
 */
const capturas = process.env.E2E_CAPTURAS;

async function sinDesborde(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
  );
}

test.describe('Pantallas de acceso (HU-T01 #59)', () => {
  test('el login tiene la estructura, la marca y los textos del prototipo', async ({
    page,
  }, info) => {
    await page.goto('/ingresar');
    await expect(page).toHaveTitle('Ingresar · Escuela de Prevención');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ingresar');
    await expect(page.getByText('Escribe tus datos para continuar.')).toBeVisible();
    await expect(page.getByLabel('Correo o DNI')).toBeVisible();
    await expect(page.getByLabel('Contraseña o PIN')).toHaveAttribute('type', 'password');
    await expect(page.getByRole('link', { name: '¿Olvidaste tu contraseña?' })).toHaveAttribute(
      'href',
      '/recuperar',
    );
    await expect(page.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    await expect(
      page.getByText('¿Problemas para ingresar? Escríbenos por WhatsApp al'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: '949 153 262' })).toHaveAttribute(
      'href',
      'https://wa.me/51949153262',
    );
    await expect(page.getByText('Plataforma operada por')).toBeVisible();
    const lema = page.getByText('Capacitación que te protege a ti y a tu familia');
    const panel = page.getByRole('region', { name: 'Escuela de Prevención FeSeguros' });
    const logoFormulario = page.locator('.acceso__formulario > img');
    // T-102 (#494): campos y botón de 50 px de la muestra aprobada.
    for (const campo of [page.getByLabel('Correo o DNI'), page.getByLabel('Contraseña o PIN')]) {
      expect((await campo.boundingBox())?.height).toBe(50);
    }
    const boton = page.getByRole('button', { name: 'Ingresar' });
    expect((await boton.boundingBox())?.height).toBe(50);
    // Los enlaces de recuperación van debajo del botón.
    const enlace = await page.getByRole('link', { name: 'Olvidé mi PIN' }).boundingBox();
    expect(enlace?.y ?? 0).toBeGreaterThan(
      ((await boton.boundingBox())?.y ?? 0) + ((await boton.boundingBox())?.height ?? 0),
    );
    // El panel de la marca se oculta bajo 768 px (acceso.css): 360 px y el iPhone de WebKit (T-66 #385).
    if ((page.viewportSize()?.width ?? 1280) < 768) {
      await expect(lema).toBeHidden();
      // Sin panel, el logo va sobre el formulario.
      await expect(logoFormulario).toBeVisible();
    } else {
      await expect(lema).toBeVisible();
      await expect(
        panel.getByText(
          'Escuela de Prevención: tus cursos de seguridad y salud en el trabajo, desde tu celular.',
        ),
      ).toBeVisible();
      for (const ventaja of ['Desde tu celular', 'Certificado con QR', 'Datos protegidos']) {
        await expect(panel.getByRole('listitem').filter({ hasText: ventaja })).toBeVisible();
      }
      await expect(panel.locator('svg.acceso__ilustracion')).toHaveAttribute('aria-hidden', 'true');
      // T-102: el logo blanco de 36 px va arriba a la izquierda y sale del formulario.
      const logo = await panel.getByRole('img', { name: 'FeSeguros' }).boundingBox();
      const caja = await panel.boundingBox();
      expect(logo?.height).toBe(36);
      expect((logo?.y ?? 0) - (caja?.y ?? 0)).toBe(44);
      expect((logo?.x ?? 0) - (caja?.x ?? 0)).toBe(44);
      await expect(logoFormulario).toBeHidden();
    }
    expect(await sinDesborde(page)).toBe(true);
    if (capturas) await page.screenshot({ path: `${capturas}/login-${info.project.name}.png` });
  });

  test('recuperar y restablecer la contraseña caben en la pantalla', async ({ page }, info) => {
    await page.goto('/recuperar');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Recupera tu contraseña');
    await page.getByLabel('Correo').fill('no-es-correo');
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await expect(page.getByText('Ingresa un correo válido.')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    if (capturas) await page.screenshot({ path: `${capturas}/recuperar-${info.project.name}.png` });

    await page.goto('/restablecer?token=enlace-de-prueba');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crea una contraseña nueva');
    await page.getByLabel(/^Contraseña nueva/).fill('corta');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    await expect(
      page.getByText('La contraseña debe tener al menos 8 caracteres, con letras y números.'),
    ).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });

  test('aceptar la invitación (#306): cabe en la pantalla, define la contraseña y entra', async ({
    page,
  }, info) => {
    // Un trabajador invitado con su enlace de 7 días (RN-USR-05); solo se guarda el hash.
    const empresa = await crearEmpresa();
    const dni = `6${digitos(7)}`;
    const usuario = await bd().usuario.create({
      data: {
        empresa_id: empresa,
        tipo_documento: 'dni',
        nro_documento: dni,
        nombres: 'Rosa',
        apellido_paterno: 'Mamani',
        email: `rosa.mamani.${digitos(8)}@andina.test`,
        debe_cambiar_password: false,
        estado: 'invitado',
        origen: 'manual',
      },
    });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd().usuarioRol.create({ data: { usuario_id: usuario.id, rol_id: rol.id } });
    const token = randomBytes(32).toString('base64url');
    await bd().tokenAcceso.create({
      data: {
        usuario_id: usuario.id,
        empresa_id: empresa,
        tipo: 'invitacion',
        token_hash: createHash('sha256').update(token).digest('hex'),
        expira_en: new Date(Date.now() + 7 * 86_400_000),
      },
    });

    await page.goto(`/activar/${token}`);
    await expect(page).toHaveTitle('Activa tu cuenta · Escuela de Prevención');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Activa tu cuenta');
    await expect(page.getByLabel(/^Contraseña/)).toHaveAttribute('type', 'password');
    await page.getByLabel(/^Contraseña/).fill('corta');
    await page.getByRole('button', { name: 'Activar mi cuenta' }).click();
    await expect(
      page.getByText('La contraseña debe tener al menos 8 caracteres, con letras y números.'),
    ).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    if (capturas) await page.screenshot({ path: `${capturas}/activar-${info.project.name}.png` });

    await page.getByLabel(/^Contraseña/).fill('Planta2026');
    await page.getByLabel(/^Repite la contraseña/).fill('Planta2026');
    await page.getByRole('button', { name: 'Activar mi cuenta' }).click();
    await expect(page).toHaveURL(/\/inicio$/);
    expect((await bd().usuario.findUniqueOrThrow({ where: { id: usuario.id } })).estado).toBe(
      'activo',
    );

    // El enlace ya se usó (RN-SEG-13): abrirlo de nuevo muestra el aviso de la regla.
    await page.goto(`/activar/${token}`);
    await page.getByLabel(/^Contraseña/).fill('Planta2027');
    await page.getByLabel(/^Repite la contraseña/).fill('Planta2027');
    await page.getByRole('button', { name: 'Activar mi cuenta' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('El enlace ya no sirve');
    await expect(
      page.getByText('Este enlace venció. Pide a tu administrador que te lo reenvíe.'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ir a ingresar' })).toHaveAttribute(
      'href',
      '/ingresar',
    );
    expect(await sinDesborde(page)).toBe(true);
  });

  test('sin sesión, los portales llevan al login', async ({ page }) => {
    await page.goto('/inicio');
    await expect(page).toHaveURL(/\/ingresar$/);
  });
});
