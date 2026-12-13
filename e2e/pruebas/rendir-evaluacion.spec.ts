import { expect, type Page, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import {
  agotarIntentos,
  iniciar,
  matricularCompleto,
  prepararRendicion,
  responder,
  trabajadorDe,
} from '../casos/datos-evaluacion.js';

// HU-T06 (#66): la pantalla «Evaluación final» del trabajador y «Matriculados» del admin, en 360 px
// (proyecto movil-360) y en escritorio, sin desborde horizontal. Los casos CP-EVA-… están en casos/pasos/evaluacion-rendir.ts.
const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Evaluación final y Matriculados (HU-T06 #66)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('introducción, preguntas con reloj y resultado con nuevo intento', async ({ page }) => {
    const andina = await crearAndina();
    const r = await prepararRendicion(andina, { preguntas: 5, sorteo: 5, tiempo: 15 });
    await iniciarSesionEnNavegador(page, r.usuario);
    await page.goto(`/cursos/${r.curso}`);
    await page.getByRole('link', { name: 'Rendir evaluación' }).click();

    // Introducción (prototipo: preguntas, tiempo, intentos y nota mínima).
    await expect(page.getByRole('heading', { name: /^Evaluación final: / })).toBeVisible();
    await expect(page.getByText('15 min')).toBeVisible();
    await expect(page.getByText('14.0/20')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
    await page.getByRole('button', { name: 'Comenzar evaluación' }).click();

    // Pregunta con reloj de cuenta regresiva y autoguardado.
    await expect(page.getByText('Pregunta 1 de 5', { exact: true })).toBeVisible();
    await expect(page.getByRole('timer', { name: 'Tiempo restante' })).toContainText(
      /1[45]:\d\d restantes/,
    );
    expect(await sinDesborde(page)).toBe(true);
    for (let k = 0; k < 5; k++) {
      await page
        .getByRole('radio', { name: k < 2 ? 'Bloquear y etiquetar' : 'Seguir trabajando' })
        .check();
      await expect(page.getByText('Respuesta guardada')).toBeVisible();
      if (k < 4) await page.getByRole('button', { name: 'Siguiente →' }).click();
    }
    await page.getByRole('button', { name: 'Enviar evaluación' }).click();
    await page.getByRole('button', { name: '¿Confirmar envío? (5/5 respondidas)' }).click();

    // Resultado desaprobado: 2 de 5 → 8.0, con la espera de 24 horas (RN-EVA-05).
    await expect(
      page.getByRole('heading', { name: 'Aún no alcanzas la nota mínima' }),
    ).toBeVisible();
    await expect(page.getByText('8.0', { exact: true })).toBeVisible();
    await expect(
      page.getByText(/^Podrás volver a intentarlo el \d\d\/\d\d\/\d{4} a las \d\d:\d\d\.$/),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Nuevo intento/ })).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);
    await page.getByRole('link', { name: 'Volver al curso' }).click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${r.curso}$`));
  });

  test('Matriculados: habilitar intento extra y anular un intento en curso', async ({ page }) => {
    const andina = await crearAndina();
    const r = await prepararRendicion(andina, { preguntas: 5, sorteo: 5 });
    await agotarIntentos(r);
    const rosa = await trabajadorDe(andina.empresa, 'Rosa', 'Huamán');
    const matriculaRosa = await matricularCompleto(andina.empresa, rosa, r.curso);
    const enCurso = await iniciar(rosa, matriculaRosa);
    await responder(rosa, enCurso, 1, 1);

    await iniciarSesionEnNavegador(page, andina.maria);
    await page.goto(`/admin/cursos/${r.curso}`);
    await page.getByRole('link', { name: 'Ver matriculados →' }).click();
    await expect(page.getByRole('heading', { name: 'Matriculados', level: 1 })).toBeVisible();
    await expect(page.getByText('Desaprobado', { exact: true })).toBeVisible();
    await expect(page.getByText('Intento 1 en curso')).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // WCAG 2.5.3 (#185, B2): el nombre accesible empieza con el texto visible del botón.
    const anular = page.getByRole('button', { name: 'Anular intento en curso de Rosa Huamán' });
    await expect(anular).toHaveText('Anular intento');
    const extraJuan = page.getByRole('button', { name: /^Habilitar intento extra a Juan/ });
    await expect(extraJuan).toHaveText('Habilitar intento extra');

    // Anular: pide motivo y el intento no cuenta (RN-EVA-10).
    await anular.click();
    const dialogo = page.getByRole('dialog', { name: 'Anular intento' });
    await dialogo.getByLabel('Motivo').fill('Se cortó la conexión en el comedor.');
    expect(await sinDesborde(page)).toBe(true);
    await dialogo.getByRole('button', { name: 'Anular intento' }).click();
    await expect(
      page.getByText('Anulaste el intento en curso de Rosa Huamán. No cuenta como intento.'),
    ).toBeVisible();
    expect((await bd().intento.findUniqueOrThrow({ where: { id: enCurso.id } })).estado).toBe(
      'anulado',
    );
    await expect(page.getByText('Intento 1 en curso')).toHaveCount(0);

    // Intento extra para Juan, desaprobado.
    await page.getByRole('button', { name: /^Habilitar intento extra a Juan/ }).click();
    const extra = page.getByRole('dialog', { name: 'Habilitar intento extra' });
    await extra.getByLabel('Motivo').fill('Estuvo de vacaciones.');
    await extra.getByRole('button', { name: 'Habilitar intento' }).click();
    await expect(page.getByText(/^Habilitaste un intento extra a Juan/)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Habilitar intento extra a Juan/ })).toHaveCount(
      0,
    );
  });
});
