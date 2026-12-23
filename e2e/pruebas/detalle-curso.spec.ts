import { expect, type Page, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';
import {
  completarLecciones,
  crearCategoria,
  crearCurso,
  crearMatricula,
  crearResena,
} from '../casos/datos-cursos.js';

// HU-T04 (#64): detalle del curso y reseña, en escritorio y en 360 px. Cubre los casos CP-CUR-13 y
// CP-PRO-17 (#163, P-85), ya aprobados en cursos-y-progreso.feature: pasan a casos/activos.ts cuando
// se escriban sus pasos Gherkin. CP-PRO-05 y CP-PRO-06 están en casos/pasos.

const trabajador = (empresa: string, nombres: string, paterno: string, puesto: string | null) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    puesto,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

const ventana = (page: Page) => page.getByRole('dialog', { name: 'Deja tu reseña' });

test.describe('Detalle del curso y reseña (HU-T04 #64)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-CUR-13: detalle con temario, avance, reseñas y «Continuar curso»', async ({ page }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe', andina.puestos.soldador);
    const juan = await trabajador(empresa, 'Juan', 'Pérez', andina.puestos.gerente);
    const rosa = await trabajador(empresa, 'Rosa', 'Huamán', andina.puestos.soldador);
    const carla = await trabajador(empresa, 'Carla', 'Ccori', null);
    const sst = await crearCurso({
      titulo: `Seguridad y Salud en el Trabajo (SST) ${seguridad.nombre}`,
      categoria: seguridad.id,
      empresa,
      modulos: [4, 3, 3],
    });
    const mat = await crearMatricula({
      empresa,
      usuario: norma,
      curso: sst.id,
      estado: 'en_curso',
      avance: 40,
    });
    await completarLecciones(mat, sst.lecciones.slice(0, 4));
    await crearResena({ usuario: juan, curso: sst.id, estrellas: 4, comentario: 'Muy claro.' });
    await crearResena({ usuario: rosa, curso: sst.id, estrellas: 5, comentario: 'Lo aplico.' });
    await crearResena({
      usuario: carla,
      curso: sst.id,
      estrellas: 1,
      comentario: 'Comentario ofensivo',
      estado: 'oculta',
    });

    await iniciarSesionEnNavegador(page, norma);
    await page.goto(`/cursos/${sst.id}`);
    await expect(page.getByRole('heading', { name: sst.titulo, level: 2 })).toBeVisible();
    await expect(page.locator('img[src="/muestra/cursos/sst.jpg"]')).toBeVisible();
    await expect(page.getByText(`Curso de prueba: ${sst.titulo}.`)).toBeVisible();
    await expect(page.getByText(/1 h 30 min · 3 módulos · 10 lecciones/)).toBeVisible();

    // Temario: 3 módulos en orden y «Completada» en las lecciones 1 a 4 (decisión #18).
    await expect(page.getByRole('heading', { level: 3 })).toHaveText([
      'Módulo 1',
      'Módulo 2',
      'Módulo 3',
    ]);
    const lecciones = page.getByRole('listitem').filter({
      hasText: /^Paso \d+\s*Lección \d+\s*(Video|Lectura|Presentación|Enlace|Interactivo)\s*10 min/,
    });
    await expect(lecciones).toHaveCount(10);
    for (let i = 0; i < 10; i += 1) {
      const marca = lecciones.nth(i).getByText('Completada');
      if (i < 4) await expect(marca).toBeVisible();
      else await expect(marca).toHaveCount(0);
    }

    // Reseñas publicadas con nombre, cargo y estrellas; promedio 4.5; la oculta no se ve.
    const seccion = page.getByRole('region', { name: 'Reseñas y valoraciones' });
    await expect(seccion.getByText('4.5', { exact: true })).toBeVisible();
    await expect(seccion.getByText('2 reseñas', { exact: true })).toBeVisible();
    const deJuan = seccion.getByRole('listitem').filter({ hasText: 'Juan Pérez' });
    await expect(deJuan.getByText(/^Gerente · /)).toBeVisible();
    await expect(deJuan.getByRole('img', { name: '4 de 5 estrellas' })).toBeVisible();
    const deRosa = seccion.getByRole('listitem').filter({ hasText: 'Rosa Huamán' });
    await expect(deRosa.getByText(/^Soldador · /)).toBeVisible();
    await expect(deRosa.getByRole('img', { name: '5 de 5 estrellas' })).toBeVisible();
    await expect(page.getByText('Comentario ofensivo')).toHaveCount(0);
    await expect(page.getByText('Carla Ccori')).toHaveCount(0);
    await expect(page.getByRole('link', { name: /4\.5 \(2 reseñas\)/ })).toBeVisible();

    // «Continuar curso» abre la lección 5 (supuesto 3 de #163).
    await expect(page.getByRole('link', { name: 'Continuar curso' })).toHaveAttribute(
      'href',
      `/cursos/${sst.id}/lecciones/${sst.lecciones[4] ?? ''}`,
    );
    expect(await sinDesborde(page)).toBe(true);
  });

  test('CP-PRO-17: sin avance no se reseña; el comentario admite hasta 600 caracteres', async ({
    page,
  }) => {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(empresa, 'Norma', 'Quispe', andina.puestos.soldador);
    const juan = await trabajador(empresa, 'Juan', 'Pérez', andina.puestos.gerente);
    const curso = (titulo: string) =>
      crearCurso({ titulo: `${titulo} ${seguridad.nombre}`, categoria: seguridad.id, empresa });
    const sst = await curso('SST');
    const epp = await curso('Uso correcto de EPP');
    await crearMatricula({ empresa, usuario: norma, curso: sst.id, estado: 'no_iniciado' });
    await crearMatricula({
      empresa,
      usuario: norma,
      curso: epp.id,
      estado: 'en_curso',
      avance: 30,
    });

    await iniciarSesionEnNavegador(page, norma);
    await page.goto(`/cursos/${sst.id}`);
    await expect(
      page.getByText('Podrás dejar tu reseña cuando avances en el curso.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dejar reseña' })).toHaveCount(0);
    const token = await tokenDe(norma);
    const cero = await api('PUT', `/cursos/${sst.id}/resena`, {
      token,
      cuerpo: { estrellas: 5 },
    });
    expect(cero.estado).toBe(409);
    expect(cero.cuerpo).toEqual({
      error: { codigo: 'CONFLICTO', mensaje: 'Podrás dejar tu reseña cuando avances en el curso.' },
    });

    await page.goto(`/cursos/${epp.id}`);
    await page.getByRole('button', { name: 'Dejar reseña' }).click();
    await ventana(page).getByRole('radio', { name: '4 estrellas' }).check();
    const comentario = ventana(page).getByLabel('Comentario (opcional)');
    await comentario.fill('a'.repeat(601));
    await expect(ventana(page).getByText('601/600 caracteres')).toBeVisible();
    await ventana(page).getByRole('button', { name: 'Publicar reseña' }).click();
    await expect(
      ventana(page).getByText('El comentario admite hasta 600 caracteres.'),
    ).toBeVisible();
    await expect(comentario).toHaveAttribute('aria-invalid', 'true');
    expect(await sinDesborde(page)).toBe(true);

    await comentario.fill('a'.repeat(600));
    await ventana(page).getByRole('button', { name: 'Publicar reseña' }).click();
    await expect(page.getByText('¡Gracias! Tu reseña fue publicada.')).toBeVisible();

    await page.getByRole('button', { name: 'Editar mi reseña' }).click();
    await ventana(page).getByRole('radio', { name: '3 estrellas' }).check();
    await comentario.fill('');
    await ventana(page).getByRole('button', { name: 'Publicar reseña' }).click();
    await expect(page.getByText('Tu reseña se actualizó.')).toBeVisible();
    const seccion = page.getByRole('region', { name: 'Reseñas y valoraciones' });
    await expect(seccion.getByRole('listitem').filter({ hasText: 'Norma Quispe' })).toHaveCount(1);
    await expect(seccion.getByRole('img', { name: '3 de 5 estrellas' }).first()).toBeVisible();

    // Juan no tiene matrícula en EPP: 409 y no se guarda.
    const deJuan = await api('PUT', `/cursos/${epp.id}/resena`, {
      token: await tokenDe(juan),
      cuerpo: { estrellas: 5 },
    });
    expect(deJuan.estado).toBe(409);
    const lista = await api('GET', `/cursos/${epp.id}/resenas`, { token });
    expect(lista.cuerpo).toMatchObject({ total: 1, promedio: 3 });
  });

  test('la ventana de reseña se usa con el teclado y devuelve el foco al cerrar', async ({
    page,
  }) => {
    const andina = await crearAndina();
    const seguridad = await crearCategoria('Seguridad');
    const norma = await trabajador(andina.empresa, 'Norma', 'Quispe', andina.puestos.soldador);
    const curso = await crearCurso({
      titulo: `Trabajos en altura ${seguridad.nombre}`,
      categoria: seguridad.id,
      empresa: andina.empresa,
      lecciones: 2,
    });
    await crearMatricula({
      empresa: andina.empresa,
      usuario: norma,
      curso: curso.id,
      estado: 'en_curso',
      avance: 50,
    });
    await iniciarSesionEnNavegador(page, norma);
    await page.goto(`/cursos/${curso.id}`);
    await expect(page.getByText('Aún no hay reseñas de este curso.')).toBeVisible();

    const abrir = page.getByRole('button', { name: 'Dejar reseña' });
    await abrir.focus();
    await page.keyboard.press('Enter');
    await expect(ventana(page)).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(ventana(page)).toBeHidden();
    await expect(abrir).toBeFocused();

    // Con el teclado: flechas en las estrellas y Enter para publicar.
    await page.keyboard.press('Enter');
    await ventana(page).getByRole('radio', { name: '1 estrella' }).focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(ventana(page).getByRole('radio', { name: '3 estrellas' })).toBeChecked();
    await ventana(page).getByRole('button', { name: 'Publicar reseña' }).press('Enter');
    await expect(page.getByText('¡Gracias! Tu reseña fue publicada.')).toBeVisible();
    await expect(page.getByRole('link', { name: /3\.0 \(1 reseña\)/ })).toBeVisible();
  });
});
