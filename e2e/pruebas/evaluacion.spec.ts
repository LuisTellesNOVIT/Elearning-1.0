import { expect, test } from '@playwright/test';
import { bd, crearAndina } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCursoConBanco, preguntasNumeradas } from '../casos/datos-banco.js';

// HU-A05 (#69): la pantalla «Editor de evaluación», en escritorio y en 360 px, sin desborde
// horizontal; se llega desde el banco de preguntas con «Configurar evaluación →».
test.describe('Editor de evaluación (HU-A05 #69)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('configura sorteo, nota mínima, tiempo límite y respuestas', async ({ page }) => {
    const andina = await crearAndina();
    const curso = await crearCursoConBanco({
      empresa: andina.empresa,
      titulo: 'Riesgo eléctrico y bloqueo LOTO',
      preguntas: preguntasNumeradas(12, 'Pregunta LOTO'),
    });
    await iniciarSesionEnNavegador(page, andina.maria);
    const sinDesborde = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      );

    await page.goto('/admin/banco-de-preguntas');
    await expect(
      page.getByText('Aún no hay una evaluación final que use este banco.'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Configurar evaluación →' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/cursos/${curso.curso}/evaluacion$`));
    await expect(
      page.getByRole('heading', { name: 'Editor de evaluación', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('Riesgo eléctrico y bloqueo LOTO · Evaluación final'),
    ).toBeVisible();
    await expect(page.getByText('· 12 preguntas')).toBeVisible();
    // Valores por defecto (P-75 #153): nota de la empresa, 3 intentos, 24 h y respuestas ocultas.
    await expect(page.getByLabel('Nota mínima (sobre 20)')).toHaveValue('14.0');
    await expect(page.getByText('Intentos por trabajador')).toBeVisible();
    await expect(page.getByText('24 horas')).toBeVisible();
    await expect(page.getByLabel('Sin tiempo límite')).toBeChecked();
    await expect(
      page.getByLabel('Mostrar las respuestas correctas y la retroalimentación al terminar'),
    ).not.toBeChecked();
    expect(await sinDesborde()).toBe(true);

    // Errores de la regla bajo cada campo, sin guardar.
    await page.getByRole('radio', { name: 'Otra cantidad' }).check();
    await page.getByLabel('Preguntas por intento').fill('4');
    await page.getByLabel('Nota mínima (sobre 20)').fill('10');
    await page.getByLabel('Sin tiempo límite').uncheck();
    await page.getByLabel('Minutos').fill('200');
    await page.getByRole('button', { name: 'Guardar evaluación' }).click();
    await expect(
      page.getByText('La cantidad de preguntas a sortear debe ser un número entero de 5 a 50.'),
    ).toBeVisible();
    await expect(
      page.getByText('La nota mínima debe estar entre 11.0 y 20.0, con un decimal como máximo.'),
    ).toBeVisible();
    await expect(
      page.getByText(
        'El tiempo límite debe ser de 5 a 180 minutos. Déjalo vacío para no poner límite.',
      ),
    ).toBeVisible();
    await expect(page.getByLabel('Preguntas por intento')).toHaveAttribute('aria-invalid', 'true');
    expect(await sinDesborde()).toBe(true);
    expect(await bd().evaluacion.findUnique({ where: { curso_id: curso.curso } })).toBeNull();

    await page.getByRole('radio', { name: '10 preguntas' }).check();
    await page.getByLabel('Nota mínima (sobre 20)').fill('15,5');
    await page.getByLabel('Minutos').fill('15');
    await page
      .getByLabel('Mostrar las respuestas correctas y la retroalimentación al terminar')
      .check();
    await page.getByRole('button', { name: 'Guardar evaluación' }).click();
    await expect(page.getByText('Evaluación guardada.', { exact: false })).toBeVisible();
    await expect(page.getByText('Cada intento sortea 10 de estas 12 preguntas')).toBeVisible();
    await expect(page.getByText('Tiempo: 15 min', { exact: false })).toBeVisible();
    const guardada = await bd().evaluacion.findUniqueOrThrow({ where: { curso_id: curso.curso } });
    expect({
      sorteo: guardada.cantidad_sorteo,
      nota: guardada.nota_minima.toFixed(1),
      tiempo: guardada.tiempo_limite_min,
      mostrar: guardada.mostrar_respuestas,
    }).toEqual({ sorteo: 10, nota: '15.5', tiempo: 15, mostrar: true });
    expect(await sinDesborde()).toBe(true);
  });
});
