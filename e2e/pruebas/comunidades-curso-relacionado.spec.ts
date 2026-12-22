import { expect, type Page, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';
import { trabajadorDe } from '../casos/datos-evaluacion.js';

// T-75 (#420): en Comunidades, el compositor ofrece «📘 Curso relacionado» con los cursos del
// trabajador y envía curso_id; la publicación muestra el curso. El enlace `?comunidad=` (T-74)
// abre esa comunidad aunque no sea la primera. Corre en escritorio y en 360 px (proyecto movil-360).
// Prototipo `is.comunidades`.

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Comunidades · Curso relacionado (T-75 #420)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('publica con un curso relacionado y abre la comunidad del enlace ?comunidad=', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const a = await crearAndina();
    const categoria = await crearCategoria('Seguridad T-75');
    const altura = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: a.empresa,
      lecciones: 1,
    });
    const confinados = await crearCurso({
      titulo: 'Espacios confinados',
      categoria: categoria.id,
      empresa: a.empresa,
      lecciones: 1,
    });
    const norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    await bd().usuario.update({ where: { id: norma }, data: { sede_id: a.sedes.lima } });
    for (const curso of [altura, confinados]) {
      await crearMatricula({
        empresa: a.empresa,
        usuario: norma,
        curso: curso.id,
        estado: 'en_curso',
      });
    }
    const admin = await tokenDe(a.maria);
    // «Planta Lima» va primero por orden alfabético; el enlace pide la de tema «Seguridad en planta».
    const sede = await api('POST', '/comunidades', {
      token: admin,
      cuerpo: { nombre: 'Planta Lima', tipo: 'sede', sede_id: a.sedes.lima },
    });
    expect(sede.estado, JSON.stringify(sede.cuerpo)).toBe(201);
    const tema = await api('POST', '/comunidades', {
      token: admin,
      cuerpo: { nombre: 'Seguridad en planta', tipo: 'tema', abierta: true },
    });
    expect(tema.estado, JSON.stringify(tema.cuerpo)).toBe(201);
    const temaId = String(tema.cuerpo.id);

    await iniciarSesionEnNavegador(page, norma);
    await page.goto(`/comunidades?comunidad=${temaId}`);
    await expect(
      page.getByRole('heading', { name: 'Publicar en Seguridad en planta como' }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page
        .getByRole('navigation', { name: 'Tus comunidades' })
        .locator('button[aria-pressed="true"]'),
    ).toContainText('Seguridad en planta');

    // El formulario se abre al elegir un tipo (T-107 #511).
    const tipos = page.getByRole('group', { name: 'Tipo de publicación' });
    await tipos.getByRole('button', { name: 'Pregunta' }).click();
    const selector = page.getByRole('combobox', { name: 'Curso relacionado' });
    await expect(selector).toHaveValue('');
    await expect(selector.getByRole('option')).toHaveText([
      'Sin curso relacionado',
      'Espacios confinados',
      'Trabajos en altura',
    ]);
    await selector.selectOption({ label: 'Trabajos en altura' });
    await page.getByLabel('Tu pregunta').fill('¿Cada cuánto se inspecciona la línea de vida?');
    await page.getByRole('button', { name: 'Publicar', exact: true }).click();
    await expect(page.getByText('Tu publicación ya está en la comunidad.')).toBeVisible();
    await expect(selector).toBeHidden();
    await tipos.getByRole('button', { name: 'Pregunta' }).click();
    await expect(selector).toHaveValue('');

    const publicada = await bd().publicacion.findFirst({
      where: { comunidad_id: temaId, autor_id: norma },
      select: { id: true, curso_id: true },
    });
    expect(publicada?.curso_id).toBe(altura.id);
    await expect(page.locator(`#publicacion-${String(publicada?.id)}`)).toContainText(
      'Pregunta · ',
    );
    await expect(page.locator(`#publicacion-${String(publicada?.id)}`)).toContainText(
      '· Trabajos en altura',
    );
    expect(await sinDesborde(page)).toBe(true);
  });

  test('un curso de otra empresa en curso_id responde 404 y no publica (RN-SEG-08)', async () => {
    const a = await crearAndina();
    const b = await crearAndina();
    const categoria = await crearCategoria('Seguridad T-75 ajena');
    const ajeno = await crearCurso({
      titulo: 'Curso de otra empresa',
      categoria: categoria.id,
      empresa: b.empresa,
      lecciones: 1,
    });
    const norma = await trabajadorDe(a.empresa, 'Norma', 'Quispe');
    const tema = await api('POST', '/comunidades', {
      token: await tokenDe(a.maria),
      cuerpo: { nombre: 'Seguridad en planta', tipo: 'tema', abierta: true },
    });
    expect(tema.estado, JSON.stringify(tema.cuerpo)).toBe(201);
    const r = await api('POST', `/comunidades/${String(tema.cuerpo.id)}/publicaciones`, {
      token: await tokenDe(norma),
      cuerpo: { tipo: 'pregunta', texto: '¿Puedo relacionar este curso?', curso_id: ajeno.id },
    });
    expect(r.estado).toBe(404);
    expect(await bd().publicacion.count({ where: { comunidad_id: String(tema.cuerpo.id) } })).toBe(
      0,
    );
  });
});
