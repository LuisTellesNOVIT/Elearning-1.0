/**
 * Pasos de «Ver perfil» y «Avance» en Admin › Usuarios (T-81 #436; P-178 #433, punto 5; P-184
 * #456): CP-USR-26 y CP-USR-27 de usuarios.feature. «La pantalla funciona en 360 px de ancho» es el
 * paso de reportes.ts, con su revisión en `mundo.revisar360`.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { contrasteMinimo } from '../contraste.js';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { certificarEn } from '../datos-certificados.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Escena {
  quien: string;
  rosa: string;
  elena: string;
  jose: string;
  avances: Record<string, string>;
  respuestas: Record<string, RespuestaApi>;
}

function escena(mundo: Mundo): Escena {
  if (mundo.perfilUsuario === undefined) throw new Error('Falta el «Dado» del escenario.');
  return mundo.perfilUsuario as Escena;
}

const sinDesborde = async (page: Page) => {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
};

const fila = (page: Page, nombre: string) =>
  page.getByRole('table', { name: 'Usuarios' }).getByRole('row', { name: new RegExp(nombre) });

// ── CP-USR-26 · Cursos y avance ─────────────────────────────────────────────

Dado(
  exacto(
    'María, admin de Empresa Andina, con Rosa, que aprobó «SST» con nota 16.0 y va en 43 % de «Trabajos en altura», y Elena, sin cursos',
  ),
  async ({ mundo }) => {
    const a = await crearAndina();
    const persona = (nombres: string, paterno: string) =>
      crearUsuario(a.empresa, {
        nombres,
        paterno,
        sede: a.sedes.lima,
        puesto: a.puestos.soldador,
      });
    const rosa = await persona('Rosa', 'Huamán');
    const elena = await persona('Elena', 'Ríos');
    const categoria = (await crearCategoria('Seguridad')).id;
    const sst = await crearCurso({ titulo: 'SST', categoria, empresa: a.empresa });
    const altura = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria,
      empresa: a.empresa,
    });
    const comun = { empresa: a.empresa, usuario: rosa };
    const aprobada = await crearMatricula({
      ...comun,
      curso: sst.id,
      estado: 'aprobado',
      avance: 100,
      nota_final: 16,
    });
    await certificarEn(aprobada, { estado: 'vigente', emitido: new Date('2026-12-01T00:00:00Z') });
    await crearMatricula({ ...comun, curso: altura.id, estado: 'en_curso', avance: 43 });
    const e: Escena = { quien: a.maria, rosa, elena, jose: '', avances: {}, respuestas: {} };
    mundo.perfilUsuario = e;
    mundo.revisar360 = async (page: Page) => {
      for (const width of [360, 800, 1024, 1280]) {
        await page.setViewportSize({ width, height: 740 });
        await page.goto(`/admin/usuarios/${rosa}`);
        await expect(page.getByRole('progressbar', { name: 'Avance en SST' })).toBeVisible();
        await sinDesborde(page);
        await page.goto('/admin/usuarios');
        const enlace = page.getByRole('link', { name: 'Ver perfil de Rosa Huamán' });
        await expect(enlace).toBeVisible();
        expect(await contrasteMinimo(enlace)).toBeGreaterThanOrEqual(4.5);
        await sinDesborde(page);
      }
    };
  },
);

Cuando(exacto('María abre Usuarios'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await iniciarSesionEnNavegador(page, e.quien);
  await page.goto('/admin/usuarios');
  for (const nombre of ['Rosa Huamán', 'Elena Ríos']) {
    const avance = fila(page, nombre).locator('td[data-titulo="Avance"] [aria-hidden="true"]');
    e.avances[nombre] = (await avance.innerText()).trim();
  }
});

Cuando(exacto('Pulsa «Ver perfil» de Rosa'), async ({ page }) => {
  await page.getByRole('link', { name: 'Ver perfil de Rosa Huamán' }).click();
  await expect(page.getByRole('heading', { name: 'Rosa Huamán', level: 2 })).toBeVisible();
});

Entonces(exacto('La columna «Avance» muestra «72 %» para Rosa y «—» para Elena'), ({ mundo }) => {
  expect(escena(mundo).avances).toEqual({ 'Rosa Huamán': '72 %', 'Elena Ríos': '—' });
});

Entonces(
  exacto('El perfil muestra el documento, la sede, el puesto y el avance de 72 % de Rosa'),
  async ({ page, mundo }) => {
    const e = escena(mundo);
    await expect(page).toHaveURL(new RegExp(`/admin/usuarios/${e.rosa}$`));
    const { nro_documento } = await bd().usuario.findUniqueOrThrow({ where: { id: e.rosa } });
    const datos = page.getByRole('region', { name: 'Rosa Huamán' });
    for (const texto of [`DNI ${nro_documento}`, 'Planta Lima', 'Soldador']) {
      await expect(datos.getByText(texto, { exact: true })).toBeVisible();
    }
    await expect(datos.getByRole('progressbar', { name: 'Avance de Rosa Huamán' })).toHaveAttribute(
      'aria-valuenow',
      '72',
    );
  },
);

Entonces(
  exacto(
    'Muestra «SST» Aprobado, con 100 % y nota 16.0, y «Trabajos en altura» En curso, con 43 %',
  ),
  async ({ page }) => {
    const tabla = page.getByRole('table', { name: 'Cursos y avance' });
    const sst = tabla.getByRole('row', { name: /SST/ });
    for (const texto of ['Aprobado', '100 %', '16.0']) {
      await expect(sst.getByText(texto, { exact: true })).toBeVisible();
    }
    const altura = tabla.getByRole('row', { name: /Trabajos en altura/ });
    for (const texto of ['En curso', '43 %']) {
      await expect(altura.getByText(texto, { exact: true })).toBeVisible();
    }
  },
);

Entonces(exacto('El perfil no tiene botones para editar'), async ({ page }) => {
  for (const region of ['Rosa Huamán', /^Cursos/]) {
    await expect(page.getByRole('region', { name: region }).getByRole('button')).toHaveCount(0);
  }
});

// ── CP-USR-27 · Alcance (RN-SEG-08) ─────────────────────────────────────────

Dado(
  exacto(
    'Jorge, supervisor de Planta Lima, con Rosa en su sede, Elena en Planta Callao y José en otra empresa',
  ),
  async ({ mundo }) => {
    const a = await crearAndina();
    const otra = await crearAndina();
    const callao = await bd().sede.create({
      data: { empresa_id: a.empresa, nombre: 'Planta Callao' },
    });
    const jorge = await crearUsuario(a.empresa, {
      nombres: 'Jorge',
      paterno: 'Salinas',
      sede: a.sedes.lima,
      email: correoUnico('jorge'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: a.sedes.lima }],
    });
    const rosa = await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Huamán',
      sede: a.sedes.lima,
      email: correoUnico('rosa'),
      verificado: true,
      clave: CLAVE_E2E,
    });
    const elena = await crearUsuario(a.empresa, {
      nombres: 'Elena',
      paterno: 'Ríos',
      sede: callao.id,
    });
    const jose = await crearUsuario(otra.empresa, { nombres: 'José', paterno: 'Mamani' });
    const e: Escena = { quien: jorge, rosa, elena, jose, avances: {}, respuestas: {} };
    mundo.perfilUsuario = e;
  },
);

Cuando(exacto('Jorge abre el perfil de Rosa desde Usuarios'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, escena(mundo).quien);
  await page.goto('/admin/usuarios');
  await expect(fila(page, 'Rosa Huamán')).toBeVisible();
  await expect(page.getByText('Elena Ríos')).toHaveCount(0);
  await page.getByRole('link', { name: 'Ver perfil de Rosa Huamán' }).click();
});

Entonces(exacto('Ve el perfil de Rosa'), async ({ mundo }) => {
  const e = escena(mundo);
  const r = await api('GET', `/usuarios/${e.rosa}`, { token: await tokenDe(e.quien) });
  expect(r.estado).toBe(200);
  expect(r.cuerpo).toMatchObject({ id: e.rosa, avance_pct: null, matriculas: [] });
});

Cuando(exacto('Abre la dirección del perfil de Elena'), async ({ page, mundo }) => {
  // Antes de salir del perfil de Rosa: se ve en pantalla (CP-USR-27, primer resultado).
  await expect(page.getByRole('heading', { name: 'Rosa Huamán', level: 2 })).toBeVisible();
  await page.goto(`/admin/usuarios/${escena(mundo).elena}`);
});

Cuando(exacto('Pide GET /v1/usuarios/{id} con el id de José'), async ({ mundo }) => {
  const e = escena(mundo);
  const token = await tokenDe(e.quien);
  for (const [nombre, id] of Object.entries({
    elena: e.elena,
    jose: e.jose,
    inexistente: randomUUID(),
  })) {
    e.respuestas[nombre] = await api('GET', `/usuarios/${id}`, { token });
  }
});

Cuando(exacto('Rosa pide GET /v1/usuarios/{id} con su propio id'), async ({ mundo }) => {
  const e = escena(mundo);
  e.respuestas.rosa = await api('GET', `/usuarios/${e.rosa}`, { token: await tokenDe(e.rosa) });
});

Entonces(
  exacto('El perfil de Elena muestra «El recurso no existe.», sin sus datos'),
  async ({ page }) => {
    await expect(page.getByRole('main').getByText('El recurso no existe.')).toBeVisible();
    await expect(page.getByText('Elena')).toHaveCount(0);
  },
);

Entonces(
  exacto('La API responde 404 NO_ENCONTRADO con Elena, con José y con un id inexistente'),
  ({ mundo }) => {
    const { respuestas } = escena(mundo);
    for (const nombre of ['elena', 'jose', 'inexistente']) {
      expect(respuestas[nombre]?.estado).toBe(404);
      expect(respuestas[nombre]?.cuerpo).toEqual({
        error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
      });
    }
  },
);

Entonces(exacto('A Rosa le responde 403 SIN_PERMISO'), ({ mundo }) => {
  const r = escena(mundo).respuestas.rosa;
  expect(r?.estado).toBe(403);
  expect((r?.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
});
