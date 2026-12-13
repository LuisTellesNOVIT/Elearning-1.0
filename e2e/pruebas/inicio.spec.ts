import { expect, type Page, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { bd, iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';
import { convertirLeccion, crearVideo } from '../casos/datos-reproductor.js';

// HU-T02 (#62): Inicio del trabajador en escritorio y en 360 px. Cubre los casos propuestos
// CP-PRO-14 y CP-PRO-15 (#163, P-85), pendientes de aprobación de NOVIT, con las propuestas de #154
// (obligatorio) y #155 (Inicio en la etapa 1): al aprobarse pasan a cursos-y-progreso.feature.

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const conFechaLimite = (matricula: string, fecha: string) =>
  bd().matricula.update({
    where: { id: matricula },
    data: { fecha_limite: new Date(`${fecha}T00:00:00Z`) },
  });

/** Avance guardado en una lección hace `minutos` (progreso_leccion.actualizado_en). */
const avance = (matricula: string, leccion: string, minutos: number, posicion_seg = 0) => {
  const cuando = new Date(Date.now() - minutos * 60_000);
  return bd().progresoLeccion.create({
    data: {
      matricula_id: matricula,
      leccion_id: leccion,
      estado: 'en_curso',
      posicion_seg,
      pct_visto: 20,
      creado_en: cuando,
      actualizado_en: cuando,
    },
  });
};

test.describe('Inicio del trabajador (HU-T02 #62)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-PRO-14 (propuesto): Inicio con pendientes obligatorios y «Reanudar»', async ({
    page,
  }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const categoria = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe');
    const juan = await trabajador(empresa, 'Juan', 'Pérez');
    const s = categoria.nombre;
    const curso = (titulo: string, obligatorio: boolean) =>
      crearCurso({
        titulo: `${titulo} ${s}`,
        categoria: categoria.id,
        empresa,
        obligatorio,
        lecciones: 3,
      });
    const sst = await curso('Seguridad y Salud en el Trabajo (SST)', true);
    const epp = await curso('Uso correcto de EPP', true);
    const alt = await curso('Trabajos en altura', true);
    const rcp = await curso('Primeros auxilios y RCP', false);
    const loto = await curso('Riesgo eléctrico y bloqueo LOTO', true);

    // La última lección que abrió Norma: un video de RCP en el segundo 120.
    const leccionRcp = rcp.lecciones[1] ?? '';
    const video = await crearVideo(empresa, 'rcp.mp4', 600);
    await convertirLeccion(leccionRcp, {
      tipo: 'video',
      titulo: 'Compresiones torácicas',
      recurso_id: video.id,
    });

    const de = (u: string, c: { id: string }, d: Partial<Parameters<typeof crearMatricula>[0]>) =>
      crearMatricula({ empresa, usuario: u, curso: c.id, estado: 'en_curso', ...d });
    const mSst = await de(norma, sst, { avance: 40 });
    await conFechaLimite(mSst, '2027-01-31');
    await conFechaLimite(await de(norma, epp, { estado: 'no_iniciado' }), '2027-01-15');
    await de(norma, alt, { estado: 'aprobado', avance: 100, nota_final: 16 });
    const mRcp = await de(norma, rcp, { origen: 'autoinscripcion', avance: 20 });
    await de(juan, loto, { estado: 'no_iniciado' });
    await avance(mSst, sst.lecciones[0] ?? '', 2 * 24 * 60);
    await avance(mRcp, rcp.lecciones[0] ?? '', 3 * 60);
    await avance(mRcp, leccionRcp, 30, 120);

    await iniciarSesionEnNavegador(page, norma);
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { name: 'Inicio', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hola, Norma', level: 2 })).toBeVisible();

    // Pendientes: EPP y luego SST, cada uno con su fecha límite.
    const pendientes = page.getByRole('list', { name: 'Cursos obligatorios pendientes' });
    const items = pendientes.getByRole('listitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0).getByRole('heading', { name: epp.titulo })).toBeVisible();
    await expect(items.nth(0).getByText('Fecha límite: 15/01/2027')).toBeVisible();
    await expect(items.nth(0).getByText('No iniciado')).toBeVisible();
    await expect(items.nth(1).getByRole('heading', { name: sst.titulo })).toBeVisible();
    await expect(items.nth(1).getByText('Fecha límite: 31/01/2027')).toBeVisible();
    await expect(items.nth(1).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '40');
    for (const oculto of [alt, rcp, loto]) {
      await expect(pendientes.getByText(oculto.titulo)).toHaveCount(0);
    }
    await expect(page.getByText(loto.titulo)).toHaveCount(0);

    // «Continúa donde lo dejaste»: RCP y la lección que abrió.
    const continuar = page.getByRole('region', { name: 'Continúa donde lo dejaste' });
    await expect(continuar.getByRole('link', { name: rcp.titulo })).toBeVisible();
    await expect(continuar.getByText('Módulo 1 · Compresiones torácicas')).toBeVisible();
    await expect(continuar.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '20');
    expect(await sinDesborde(page)).toBe(true);

    // «Reanudar» abre esa lección en el punto donde quedó (segundo 120).
    await continuar.getByRole('link', { name: /^Reanudar/ }).click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${rcp.id}/lecciones/${leccionRcp}$`));
    await expect(page.getByRole('heading', { name: 'Compresiones torácicas' })).toBeVisible();
    await expect
      .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime), {
        timeout: 20_000,
      })
      .toBeGreaterThanOrEqual(119);

    // El título «Lección» de la cabecera no se corta a mitad de palabra en 360 px (#65).
    const titulo = page.getByRole('heading', { name: 'Lección', level: 1 });
    const lineas = await titulo.evaluate((h) => {
      const alto = Number.parseFloat(getComputedStyle(h).lineHeight) || h.clientHeight;
      return Math.round(h.getBoundingClientRect().height / alto);
    });
    expect(lineas).toBe(1);
    expect(await sinDesborde(page)).toBe(true);
  });

  test('CP-PRO-15 (propuesto): Inicio sin pendientes ni cursos en progreso', async ({ page }) => {
    const andina = await crearAndina();
    const carlos = await trabajador(andina.empresa, 'Carlos', 'Huamán');

    await iniciarSesionEnNavegador(page, carlos);
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { name: 'Hola, Carlos', level: 2 })).toBeVisible();
    await expect(page.getByText('No tienes cursos obligatorios pendientes.')).toBeVisible();
    const continuar = page.getByRole('region', { name: 'Continúa donde lo dejaste' });
    await expect(continuar.getByText('Aún no empiezas ningún curso.')).toBeVisible();
    // Etapa 1 (#155): sin «avance general» ni «meta del trimestre».
    await expect(page.getByText(/avance general|meta del trimestre/i)).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);

    await continuar.getByRole('link', { name: 'Ver catálogo' }).click();
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(page.getByRole('heading', { name: 'Catálogo', level: 1 })).toBeVisible();
  });
});
