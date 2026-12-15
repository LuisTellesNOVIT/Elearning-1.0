import { expect, type Page, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { api, bd, iniciarSesionEnNavegador, tokenDe } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';
import { contrasteMinimo } from '../casos/contraste.js';
import { convertirLeccion, crearRecurso, crearVideo, pdf } from '../casos/datos-reproductor.js';

// HU-T05 (#65): reproductor de lecciones en escritorio y en 360 px. CP-PRO-18, CP-PRO-19 y CP-PRO-20
// ya están aprobados y en cursos-y-progreso.feature (#163). Mientras sus pasos Gherkin no estén en
// casos/pasos (y por eso aún no en casos/activos.ts), esta prueba cubre cada escenario en la CI.
// CP-PRO-01, 02, 08, 09, 10 y 13 están en casos/pasos.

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

interface Escenario {
  empresa: string;
  norma: string;
  curso: { id: string; lecciones: string[] };
  matricula: string;
}

async function escenario(lecciones: number, titulo: string): Promise<Escenario> {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  const norma = await trabajador(andina.empresa, 'Norma', 'Quispe');
  const curso = await crearCurso({
    titulo: `${titulo} ${categoria.nombre}`,
    categoria: categoria.id,
    empresa: andina.empresa,
    lecciones,
  });
  const matricula = await crearMatricula({
    empresa: andina.empresa,
    usuario: norma,
    curso: curso.id,
    estado: 'en_curso',
  });
  return { empresa: andina.empresa, norma, curso, matricula };
}

const leccionDe = (e: Escenario, i: number): string => {
  const id = e.curso.lecciones[i];
  if (id === undefined) throw new Error(`Falta la lección ${i + 1}.`);
  return id;
};

const rutaDe = (e: Escenario, i: number) => `/cursos/${e.curso.id}/lecciones/${leccionDe(e, i)}`;

const progresoDe = (e: Escenario, i: number) =>
  bd().progresoLeccion.findFirst({
    where: { matricula_id: e.matricula, leccion_id: leccionDe(e, i) },
  });

const avanceDe = async (e: Escenario) =>
  Number((await bd().matricula.findUniqueOrThrow({ where: { id: e.matricula } })).avance_pct);

const tiempo = (page: Page) =>
  page.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime);

async function videoListo(page: Page): Promise<void> {
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThan(0);
}

const marcaCompletada = (page: Page) => page.getByText(/^✓\s*Completada$/);

test.describe('Reproductor de lecciones (HU-T05 #65)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('CP-PRO-20: solo quien está matriculado abre las lecciones (RN-SEG-08)', async () => {
    const e = await escenario(2, 'SST');
    const v = await crearVideo(e.empresa, 'induccion.wav', 12);
    await convertirLeccion(leccionDe(e, 0), { tipo: 'video', recurso_id: v.id });
    const juan = await trabajador(e.empresa, 'Juan', 'Pérez');
    const juanToken = await tokenDe(juan);

    const abrir = await api('GET', `/lecciones/${leccionDe(e, 0)}/reproducir`, {
      token: juanToken,
    });
    const guardar = await api(
      'PUT',
      `/matriculas/${e.matricula}/lecciones/${leccionDe(e, 0)}/progreso`,
      { token: juanToken, cuerpo: { posicion_seg: 11, pct_visto: 95 } },
    );
    for (const r of [abrir, guardar]) {
      expect(r.estado).toBe(404);
      expect((r.cuerpo.error as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
    }
    expect(await progresoDe(e, 0)).toBeNull();
    expect(await avanceDe(e)).toBe(0);

    const antes = Math.floor(Date.now() / 1000);
    const norma = await api('GET', `/lecciones/${leccionDe(e, 0)}/reproducir`, {
      token: await tokenDe(e.norma),
    });
    expect(norma.estado).toBe(200);
    const url = new URL((norma.cuerpo.video as { url: string }).url);
    const expira = Number(url.searchParams.get('expira'));
    expect(expira - antes).toBeGreaterThanOrEqual(15 * 60 - 5);
    expect(expira - antes).toBeLessThanOrEqual(15 * 60 + 5);
  });

  test('CP-PRO-18: el avance guardado no retrocede y se retoma sin conexión (RN-PRO-06)', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const e = await escenario(2, 'Trabajo en altura');
    const v = await crearVideo(e.empresa, 'altura.wav', 600);
    await convertirLeccion(leccionDe(e, 0), {
      tipo: 'video',
      titulo: 'Línea de vida',
      recurso_id: v.id,
    });
    const token = await tokenDe(e.norma);
    const ruta = `/matriculas/${e.matricula}/lecciones/${leccionDe(e, 0)}/progreso`;
    const guardar = (posicion_seg: number) =>
      api('PUT', ruta, {
        token,
        cuerpo: { posicion_seg, pct_visto: Math.round((posicion_seg / 600) * 10000) / 100 },
      });

    expect((await guardar(300)).estado).toBe(200);
    expect((await guardar(360)).estado).toBe(200);
    const tardio = await guardar(120);
    expect(tardio.cuerpo).toMatchObject({ posicion_seg: 360, pct_visto: 60 });
    const repetido = await guardar(360);
    expect(repetido.cuerpo).toMatchObject({ posicion_seg: 360, pct_visto: 60 });

    // Retoma en el segundo 360 y sigue sin conexión: el avance queda en el navegador.
    await iniciarSesionEnNavegador(page, e.norma);
    await page.goto(rutaDe(e, 0));
    await videoListo(page);
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(359);
    await page.locator('video').evaluate((x: HTMLVideoElement) => {
      x.muted = true;
      x.playbackRate = 2;
      return x.play();
    });
    // Se corta la señal con el video ya cargado: lo que mira después queda en el navegador.
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(362);
    await page.context().setOffline(true);
    await expect.poll(() => tiempo(page), { timeout: 30_000 }).toBeGreaterThanOrEqual(372);
    await page.locator('video').evaluate((x: HTMLVideoElement) => {
      x.pause();
    });
    await expect(
      page.getByText('Sin conexión: guardaremos tu avance cuando vuelva la señal.'),
    ).toBeVisible();
    expect((await progresoDe(e, 0))?.posicion_seg).toBeLessThan(372);

    // Vuelve la conexión: se envía lo pendiente.
    await page.context().setOffline(false);
    await expect
      .poll(async () => (await progresoDe(e, 0))?.posicion_seg)
      .toBeGreaterThanOrEqual(372);
    const maximo = (await progresoDe(e, 0))?.posicion_seg ?? 0;
    const pct = Number((await progresoDe(e, 0))?.pct_visto);

    // Retrocede al segundo 60, reproduce un poco y cierra: el porcentaje no baja.
    await page.locator('video').evaluate((x: HTMLVideoElement) => {
      x.currentTime = 60;
      return x.play();
    });
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThan(61);
    await page.getByRole('link', { name: '← Detalle del curso' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${e.curso.id}$`));
    const despues = await progresoDe(e, 0);
    expect(despues?.posicion_seg).toBe(maximo);
    expect(Number(despues?.pct_visto)).toBe(pct);

    // Abre otra vez: se reanuda en el mayor.
    await page.goto(rutaDe(e, 0));
    await videoListo(page);
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(maximo - 1);

    // Velocidades de 0.75× a 2× (RN-PRO-04), y se cambian con el teclado.
    const velocidad = page.getByRole('group', { name: 'Velocidad' });
    await expect(velocidad.getByRole('radio')).toHaveCount(5);
    for (const v of ['0.75×', '1×', '1.25×', '1.5×', '2×']) {
      await expect(velocidad.getByRole('radio', { name: v, exact: true })).toBeAttached();
    }
    await velocidad.getByRole('radio', { name: '1×', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(velocidad.getByRole('radio', { name: '1.25×', exact: true })).toBeChecked();
    expect(await page.locator('video').evaluate((x: HTMLVideoElement) => x.playbackRate)).toBe(
      1.25,
    );
    expect(await sinDesborde(page)).toBe(true);
  });

  test('CP-PRO-19: PDF y texto se completan solo al llegar al final (RN-PRO-02)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const e = await escenario(10, 'Orden y limpieza');
    const reglamento = await crearRecurso({
      empresa: e.empresa,
      tipo: 'pdf',
      mime: 'application/pdf',
      nombre: 'reglamento.pdf',
      contenido: pdf(12, 'Reglamento interno'),
    });
    await convertirLeccion(leccionDe(e, 0), {
      tipo: 'pdf',
      titulo: 'Reglamento interno de SST',
      recurso_id: reglamento.id,
    });
    const parrafos = Array.from(
      { length: 60 },
      (_, i) => `<p>Paso ${i + 1}: mantén el área de trabajo ordenada y libre de obstáculos.</p>`,
    ).join('');
    await convertirLeccion(leccionDe(e, 1), {
      tipo: 'texto',
      titulo: 'Las 5S en planta',
      contenido_texto: parrafos,
    });

    await iniciarSesionEnNavegador(page, e.norma);
    await page.goto(rutaDe(e, 0));
    await expect(page.getByText('Página 1 de 12', { exact: true })).toBeVisible();
    // WCAG 1.4.3 (#185, B1): el ítem activo del temario llega a 4.5:1, también al pasar el mouse.
    const activo = page
      .getByRole('navigation', { name: 'Temario del curso' })
      .locator('[aria-current="page"]');
    await expect.poll(() => contrasteMinimo(activo)).toBeGreaterThanOrEqual(4.5);
    const otra = page
      .getByRole('navigation', { name: 'Temario del curso' })
      .getByRole('link', { name: /Las 5S en planta/ });
    await otra.hover();
    await expect.poll(() => contrasteMinimo(otra)).toBeGreaterThanOrEqual(4.5);
    const siguiente = page.getByRole('button', { name: 'Página siguiente →' });
    for (let n = 2; n <= 11; n += 1) {
      await siguiente.click();
      await expect(page.getByText(`Página ${n} de 12`, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('Avance guardado')).toBeVisible();
    expect((await progresoDe(e, 0))?.estado).toBe('en_curso');
    expect(await avanceDe(e)).toBe(0);
    await siguiente.click();
    await expect(page.getByText('Página 12 de 12', { exact: true })).toBeVisible();
    await expect(marcaCompletada(page)).toBeVisible();
    expect((await progresoDe(e, 0))?.estado).toBe('completada');
    expect(await avanceDe(e)).toBe(10);
    await expect(page.getByRole('button', { name: 'Marcar como completada' })).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);

    // «Siguiente →» lleva a la lección de texto; se completa al llegar al final.
    await page.getByRole('link', { name: 'Siguiente →' }).click();
    await expect(page.getByRole('heading', { name: 'Las 5S en planta', level: 2 })).toBeVisible();
    await expect(page.getByText('Avance guardado')).toBeVisible();
    expect((await progresoDe(e, 1))?.estado).toBe('en_curso');
    await expect(marcaCompletada(page)).toHaveCount(0);
    await page.getByText('Paso 60:').scrollIntoViewIfNeeded();
    await expect(marcaCompletada(page)).toBeVisible();
    expect((await progresoDe(e, 1))?.estado).toBe('completada');
    expect(await avanceDe(e)).toBe(20);
    await expect(page.getByRole('button', { name: 'Marcar como completada' })).toHaveCount(0);
    expect(await sinDesborde(page)).toBe(true);
  });

  test('Notas: anclar una nota al minuto del video, volver a ese minuto y borrarla (RN-PRO-08)', async ({
    page,
  }) => {
    const e = await escenario(2, 'Uso del extintor');
    const v = await crearVideo(e.empresa, 'pass.wav', 20);
    await convertirLeccion(leccionDe(e, 0), {
      tipo: 'video',
      titulo: 'Técnica PASS',
      recurso_id: v.id,
    });
    await iniciarSesionEnNavegador(page, e.norma);
    await page.goto(rutaDe(e, 0));
    await videoListo(page);
    await page.locator('video').evaluate((x: HTMLVideoElement) => {
      x.muted = true;
      x.playbackRate = 2;
      return x.play();
    });
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(6);
    await page.locator('video').evaluate((x: HTMLVideoElement) => {
      x.pause();
    });

    const notas = page.getByRole('region', { name: 'Mis notas' });
    await notas
      .getByLabel('Nota en el minuto actual del video')
      .fill('Apuntar a la base del fuego.');
    await notas.getByRole('button', { name: /^Anclar en 0:0\d$/ }).click();
    await expect(notas.getByText('Apuntar a la base del fuego.')).toBeVisible();
    // Nota vacía: mensaje de la regla.
    await notas.getByRole('button', { name: 'Guardar nota' }).click();
    await expect(notas.getByText('Escribe tu nota.')).toBeVisible();

    const ir = notas.getByRole('button', { name: /^Ir al minuto 0:0\d del video$/ });
    await page.locator('video').evaluate((x: HTMLVideoElement) => {
      x.currentTime = 0;
    });
    await ir.click();
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(5);
    await expect(page.locator('video')).toBeFocused();

    await notas.getByRole('button', { name: /^Borrar la nota/ }).click();
    await expect(notas.getByText('Aún no tienes notas en esta lección.')).toBeVisible();
    expect(await bd().notaPersonal.count({ where: { usuario_id: e.norma } })).toBe(0);
    expect(await sinDesborde(page)).toBe(true);
  });
});
