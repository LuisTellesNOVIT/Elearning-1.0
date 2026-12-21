/**
 * Pasos de la foto de perfil (T-89 #465; P-185 #464): CP-USR-28 a CP-USR-30 de usuarios.feature.
 * «La pantalla funciona en 360 px de ancho» es el paso de reportes.ts, con su revisión en
 * `mundo.revisar360`.
 */
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, tokenDe, URL_API } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MENSAJE = 'La foto debe ser JPG o PNG de hasta 5 MB.';

interface Escena {
  rosa: string;
  maria?: string;
  jose?: string;
  vista?: { ancho: number; alto: number };
  mariaVeFoto?: boolean;
  respuestaJose?: number;
  respuestaPng?: { estado: number; mensaje?: string };
}

function escena(mundo: Mundo): Escena {
  if (mundo.fotoPerfil === undefined) throw new Error('Falta el «Dado» del escenario.');
  return mundo.fotoPerfil as Escena;
}

/** JPG real hecho con el canvas del navegador (el recorte necesita una imagen que se decodifique). */
async function jpg(page: Page, ancho: number, alto: number): Promise<Buffer> {
  const base64 = await page.evaluate(
    ([w, h]) => {
      const lienzo = document.createElement('canvas');
      lienzo.width = w;
      lienzo.height = h;
      const c = lienzo.getContext('2d');
      if (c === null) throw new Error('Sin canvas.');
      c.fillStyle = '#287DA1';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#f5b400';
      c.fillRect(w / 2 - h / 4, h / 4, h / 2, h / 2);
      return lienzo.toDataURL('image/jpeg', 0.9).split(',')[1] ?? '';
    },
    [ancho, alto] as const,
  );
  return Buffer.from(base64, 'base64');
}

/** POST /v1/me/foto en multipart, como la web. */
async function subirPorApi(usuario: string, contenido: Buffer, nombre: string, tipo: string) {
  const formulario = new FormData();
  formulario.append('archivo', new Blob([new Uint8Array(contenido)], { type: tipo }), nombre);
  const r = await fetch(`${URL_API}/v1/me/foto`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await tokenDe(usuario)}` },
    body: formulario,
  });
  const cuerpo = (await r.json().catch(() => ({}))) as {
    error?: { codigo: string; fields?: { mensaje: string }[] };
  };
  return { estado: r.status, cuerpo };
}

const fotoGuardada = async (id: string) =>
  (await bd().usuario.findUniqueOrThrow({ where: { id }, select: { foto_url: true } })).foto_url;

const botonCuenta = (page: Page) =>
  page.getByRole('banner').locator('button[aria-haspopup="menu"]');

async function rosaDeAndina(conFoto: boolean, page: Page): Promise<Escena & { empresa: string }> {
  const a = await crearAndina();
  const rosa = await crearUsuario(a.empresa, {
    nombres: 'Rosa',
    paterno: 'Huamán',
    sede: a.sedes.lima,
    puesto: a.puestos.soldador,
    email: correoUnico('rosa.huaman'),
    verificado: true,
    clave: CLAVE_E2E,
  });
  if (conFoto) {
    await page.goto('/ingresar');
    const r = await subirPorApi(rosa, await jpg(page, 600, 600), 'rosa.jpg', 'image/jpeg');
    expect(r.estado).toBe(200);
  }
  return { rosa, maria: a.maria, empresa: a.empresa };
}

// ── CP-USR-28 y CP-USR-29 ───────────────────────────────────────────────────

Dado(exacto('Rosa, trabajadora de Empresa Andina, sin foto de perfil'), async ({ page, mundo }) => {
  mundo.fotoPerfil = await rosaDeAndina(false, page);
});

Cuando(exacto('Abre Mi perfil'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, escena(mundo).rosa);
  await page.goto('/perfil');
  await expect(page.getByRole('region', { name: 'Resumen del perfil' })).toBeVisible();
});

Cuando(exacto('Elige «Subir foto» con una foto JPG de 1200 × 800 px'), async ({ page, mundo }) => {
  const e = escena(mundo);
  const perfil = page.getByRole('region', { name: 'Resumen del perfil' });
  await expect(perfil.getByRole('button', { name: 'Subir foto' })).toBeVisible();
  await perfil.locator('input[type="file"]').setInputFiles({
    name: 'rosa.jpg',
    mimeType: 'image/jpeg',
    buffer: await jpg(page, 1200, 800),
  });
  const vista = page
    .getByRole('dialog', { name: 'Tu foto nueva' })
    .getByRole('img', { name: 'Vista previa de la foto de Rosa Huamán' });
  await expect(vista).toBeVisible();
  e.vista = await vista.evaluate((img: HTMLImageElement) => ({
    ancho: img.naturalWidth,
    alto: img.naturalHeight,
  }));
});

Cuando(exacto('Pulsa «Guardar foto»'), async ({ page }) => {
  const respuesta = page.waitForResponse(
    (r) => r.url().endsWith('/v1/me/foto') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Guardar foto' }).click();
  expect((await respuesta).status()).toBe(200);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

Entonces(
  exacto('Antes de guardar ve la vista previa de la foto recortada en cuadrado'),
  ({ mundo }) => {
    const { vista } = escena(mundo);
    expect(vista?.ancho).toBeGreaterThan(0);
    expect(vista?.ancho).toBe(vista?.alto);
  },
);

Entonces(
  exacto('Mi perfil y la cabecera del portal muestran su foto en lugar de las iniciales'),
  async ({ page }) => {
    const perfil = page.getByRole('region', { name: 'Resumen del perfil' });
    await expect(perfil.locator('.fs-avatar img')).toBeVisible();
    await expect(botonCuenta(page).locator('img')).toBeVisible();
    await expect(botonCuenta(page)).toHaveAccessibleName('Rosa Huamán');
    // Al volver a abrir la página la foto sigue (viene de GET /me con URL firmada).
    await page.reload();
    await expect(botonCuenta(page).locator('img')).toBeVisible();
  },
);

Entonces(exacto('La foto guardada mide 512 × 512 px'), async ({ page }) => {
  const img = botonCuenta(page).locator('img');
  await expect
    .poll(() =>
      img.evaluate((i: HTMLImageElement) => [i.complete, i.naturalWidth, i.naturalHeight]),
    )
    .toEqual([true, 512, 512]);
});

Entonces(exacto('El cambio de foto queda en la auditoría'), async ({ mundo }) => {
  const { rosa } = escena(mundo);
  const registro = await bd().registroAuditoria.findFirst({
    where: { entidad_id: rosa, accion: 'usuario.editar_perfil' },
    orderBy: { creado_en: 'desc' },
  });
  expect(registro?.despues).toMatchObject({ foto: true, origen: 'perfil' });
});

Cuando(
  exacto('Abre Mi perfil y elige «Subir foto» con un archivo GIF'),
  async ({ page, mundo }) => {
    await iniciarSesionEnNavegador(page, escena(mundo).rosa);
    await page.goto('/perfil');
    const perfil = page.getByRole('region', { name: 'Resumen del perfil' });
    await perfil.locator('input[type="file"]').setInputFiles({
      name: 'rosa.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1'),
    });
  },
);

Cuando(exacto('Pide POST /v1/me/foto con un PNG de 6 MB'), async ({ mundo }) => {
  const e = escena(mundo);
  const png = Buffer.alloc(6 * 1024 * 1024);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const r = await subirPorApi(e.rosa, png, 'grande.png', 'image/png');
  expect(r.cuerpo.error?.codigo).toBe('VALIDACION');
  e.respuestaPng = { estado: r.estado, mensaje: r.cuerpo.error?.fields?.[0]?.mensaje };
});

Entonces(
  exacto('Ve «La foto debe ser JPG o PNG de hasta 5 MB.» y no se abre la vista previa'),
  async ({ page }) => {
    await expect(page.getByRole('alert').filter({ hasText: MENSAJE })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  },
);

Entonces(exacto('La API responde 422 VALIDACION con el mismo mensaje'), ({ mundo }) => {
  expect(escena(mundo).respuestaPng).toEqual({ estado: 422, mensaje: MENSAJE });
});

Entonces(exacto('Rosa sigue sin foto'), async ({ mundo }) => {
  expect(await fotoGuardada(escena(mundo).rosa)).toBeNull();
});

// ── CP-USR-30 ───────────────────────────────────────────────────────────────

Dado(
  exacto(
    'Rosa, trabajadora de Empresa Andina con foto de perfil, María, admin de Empresa Andina, y José, admin de otra empresa',
  ),
  async ({ page, mundo }) => {
    const e: Escena = await rosaDeAndina(true, page);
    const otra = await crearAndina();
    e.jose = await crearUsuario(otra.empresa, {
      nombres: 'José',
      paterno: 'Quispe',
      sede: otra.sedes.lima,
      email: correoUnico('jose.quispe'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'admin_empresa' }],
    });
    mundo.fotoPerfil = e;
    mundo.revisar360 = async (p: Page) => {
      for (const width of [360, 800, 1280]) {
        await p.setViewportSize({ width, height: 740 });
        await p.goto('/perfil');
        await expect(p.getByRole('region', { name: 'Resumen del perfil' })).toBeVisible();
        await expect(botonCuenta(p)).toBeVisible();
        expect(
          await p.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
    };
  },
);

Cuando(exacto('María abre «Ver perfil» de Rosa'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await iniciarSesionEnNavegador(page, e.maria ?? '');
  await page.goto(`/admin/usuarios/${e.rosa}`);
  const datos = page.getByRole('region', { name: 'Rosa Huamán' });
  await expect(datos).toBeVisible();
  const img = datos.locator('.fs-avatar img');
  e.mariaVeFoto =
    (await img.count()) === 1 &&
    (await img.evaluate(
      (i: HTMLImageElement) =>
        new Promise<boolean>((listo) => {
          if (i.complete) listo(i.naturalWidth > 0);
          else
            i.addEventListener(
              'load',
              () => {
                listo(i.naturalWidth > 0);
              },
              { once: true },
            );
        }),
    ));
});

Cuando(exacto('José pide GET /v1/usuarios/{id} con el id de Rosa'), async ({ mundo }) => {
  const e = escena(mundo);
  const r = await api('GET', `/usuarios/${e.rosa}`, { token: await tokenDe(e.jose ?? '') });
  expect(JSON.stringify(r.cuerpo)).not.toContain('foto_url');
  e.respuestaJose = r.estado;
});

Cuando(exacto('Rosa pulsa «Quitar foto» en Mi perfil'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, escena(mundo).rosa);
  await page.goto('/perfil');
  const perfil = page.getByRole('region', { name: 'Resumen del perfil' });
  const respuesta = page.waitForResponse(
    (r) => r.url().endsWith('/v1/me/foto') && r.request().method() === 'DELETE',
  );
  await perfil.getByRole('button', { name: 'Quitar foto' }).click();
  expect((await respuesta).status()).toBe(204);
  await expect(perfil.getByText('Listo. Quitamos tu foto.')).toBeVisible();
});

Entonces(exacto('María ve la foto de Rosa'), ({ mundo }) => {
  expect(escena(mundo).mariaVeFoto).toBe(true);
});

Entonces(exacto('A José le responde 404 NO_ENCONTRADO'), ({ mundo }) => {
  expect(escena(mundo).respuestaJose).toBe(404);
});

Entonces(exacto('Rosa ve sus iniciales en Mi perfil y en la cabecera'), async ({ page, mundo }) => {
  const perfil = page.getByRole('region', { name: 'Resumen del perfil' });
  await expect(perfil.locator('.fs-avatar').first()).toHaveText('RH');
  await expect(botonCuenta(page).locator('.fs-avatar')).toHaveText('RH');
  await expect(perfil.getByRole('button', { name: 'Subir foto' })).toBeVisible();
  expect(await fotoGuardada(escena(mundo).rosa)).toBeNull();
});
