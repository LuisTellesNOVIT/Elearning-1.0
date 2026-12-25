import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import {
  crearEmpresaConEnlace,
  crearPrematriculado,
  documentoLibre,
  type EmpresaActivacion,
} from '../casos/datos-activacion.js';
import { crearCategoria, crearCurso } from '../casos/datos-cursos.js';
import { bd, CLAVE_E2E, correoUnico, crearUsuario } from '../casos/datos.js';

// HU-A14 (#78): «Activación» del admin de empresa y de la supervisora en escritorio y en 360 px
// (proyectos «escritorio» y «movil-360»). Hallazgos de calidad de #96:
// · A3: ninguna de las pestañas se sale de la pantalla (scrollWidth ≤ ancho).
// · M5: el Modo charla registra CE (decisión #39), anula la charla abierta y, después de recargar,
//   adjunta y baja la lista firmada de la charla cerrada (RN-ACT-12, P-119 #218, P-150 #303).

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** PDF mínimo: la API revisa el contenido real (%PDF-), no la extensión. */
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n', 'latin1');

async function escenario(): Promise<{ e: EmpresaActivacion; rosa: string }> {
  const e = await crearEmpresaConEnlace();
  const categoria = await crearCategoria('Seguridad');
  const curso = await crearCurso({
    categoria: categoria.id,
    titulo: `Inducción SST ${randomUUID().slice(0, 8)}`,
    empresa: null,
    estado: 'publicado',
  });
  await bd().aseguradora.update({
    where: { id: e.aseguradora },
    data: { curso_base_id: curso.id },
  });
  const rosa = await crearUsuario(e.empresa, {
    nombres: 'Rosa',
    paterno: 'Díaz',
    sede: e.sede,
    email: correoUnico('rosa.diaz'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'supervisor', sede: e.sede }],
  });
  await bd().solicitudAcceso.create({
    data: {
      empresa_id: e.empresa,
      enlace_id: e.enlace,
      tipo_documento: 'dni',
      nro_documento: documentoLibre('7', 8),
      nombres: 'Carla Milagros',
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      cargo: 'Operaria de mantenimiento de equipos pesados',
      sede_id: e.sede,
      correo: correoUnico('carla.milagros.rojas.vega'),
      estado: 'pendiente',
      inclusion_sctr: 'no_aplica',
    },
  });
  return { e, rosa };
}

/** Recorre todas las pestañas y comprueba que ninguna se sale de la pantalla (A3). */
async function recorrerPestanas(page: Page): Promise<string[]> {
  await page.goto('/admin/activacion');
  const pestanas = page.getByRole('tablist', { name: 'Activación' }).getByRole('tab');
  await expect(pestanas.first()).toBeVisible();
  const nombres = await pestanas.allInnerTexts();
  for (const nombre of nombres) {
    await page.getByRole('tab', { name: nombre, exact: true }).click();
    const panel = page.getByRole('tabpanel');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('status')).toHaveCount(0);
    expect(await sinDesborde(page), `La pestaña «${nombre}» se sale de la pantalla.`).toBe(true);
  }
  return nombres;
}

test.describe('Activación del admin de empresa (HU-A14 #78)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('A3 · las 5 pestañas de María no se salen de la pantalla', async ({ page }) => {
    test.setTimeout(90_000);
    const { e } = await escenario();
    for (let i = 0; i < 3; i += 1) await crearPrematriculado(e);
    await iniciarSesionEnNavegador(page, e.maria);
    const pestanas = await recorrerPestanas(page);
    expect(pestanas).toHaveLength(5);
    expect(pestanas[0]).toBe('Resumen');
    expect(pestanas).toContain('Modo charla');
    expect(pestanas).toContain('Kit de arranque');
  });

  test('RN-ACT-16 · CP-ACT-16 · «Abrir en WhatsApp» del kit abre wa.me con el mensaje, sin envíos (T-78 #423)', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { e } = await escenario();
    await iniciarSesionEnNavegador(page, e.maria);
    await page.goto('/admin/activacion?pestana=kit');
    const mensaje = page.getByRole('region', {
      name: 'Mensaje para el grupo de WhatsApp de la obra',
    });
    await expect(mensaje.getByRole('button', { name: 'Copiar mensaje' })).toBeVisible();
    const abrir = mensaje.getByRole('link', { name: 'Abrir en WhatsApp' });
    const href = await abrir.getAttribute('href');
    const url = new URL(href ?? '');
    expect(url.origin + url.pathname).toBe('https://wa.me/');
    expect(url.searchParams.get('text')).toBe(
      (await mensaje.locator('p').first().innerText()).trim(),
    );
    await expect(abrir).toHaveAttribute('target', '_blank');
    expect(await sinDesborde(page)).toBe(true);
    // El enlace solo abre el WhatsApp del propio admin: la plataforma no registra envíos.
    const envios = await bd().envioMensaje.count({
      where: { canal: 'whatsapp', usuario_id: e.maria },
    });
    expect(envios).toBe(0);
  });

  test('A3 · las pestañas de Rosa (supervisora) no se salen de la pantalla', async ({ page }) => {
    test.setTimeout(90_000);
    const { e, rosa } = await escenario();
    for (let i = 0; i < 3; i += 1) await crearPrematriculado(e);
    await iniciarSesionEnNavegador(page, rosa);
    expect(await recorrerPestanas(page)).toContain('Modo charla');
  });

  test('RN-ACT-12 · M5: charla con CE, anular, y lista firmada de una charla cerrada tras recargar', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { e } = await escenario();
    const ce = await crearPrematriculado(e, {
      tipo: 'ce',
      documento: documentoLibre('00', 9),
      nombres: 'Luis Alberto',
      paterno: 'Gómez',
    });
    const dni = await crearPrematriculado(e, { nombres: 'Juan', paterno: 'Quispe' });

    await iniciarSesionEnNavegador(page, e.maria);
    await page.goto('/admin/activacion?pestana=charla');
    const nueva = page.getByRole('form', { name: 'Nueva charla' });
    const empezar = async () => {
      await nueva.getByLabel('Capacitador').fill('María Fuentes');
      await nueva.getByRole('button', { name: 'Empezar charla' }).click();
      await expect(page.getByRole('region', { name: 'Charla en curso' })).toBeVisible();
    };
    const enCurso = page.getByRole('region', { name: 'Charla en curso' });

    // CE de la planilla (decisión #39): el tipo se elige junto al número.
    await empezar();
    await enCurso.getByLabel('Tipo de documento').selectOption('ce');
    await enCurso.getByLabel('Número de documento del asistente').fill(ce.documento);
    await enCurso.getByRole('button', { name: 'Agregar' }).click();
    await expect(enCurso.getByText(`CE ${ce.documento}`)).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    // Anular (08 · charla: abierta → anulada).
    page.once('dialog', (d) => void d.accept());
    await enCurso.getByRole('button', { name: 'Anular charla' }).click();
    await expect(page.getByText('Charla anulada.')).toBeVisible();
    const anteriores = page.getByRole('region', { name: 'Charlas anteriores' });
    await expect(anteriores.getByText('Anulada', { exact: true })).toBeVisible();

    // Otra charla con DNI, cerrada. La charla nueva vuelve a empezar con DNI.
    await empezar();
    await expect(enCurso.getByLabel('Tipo de documento')).toHaveValue('dni');
    await enCurso.getByLabel('Número de documento del asistente').fill(dni.documento);
    await enCurso.getByRole('button', { name: 'Agregar' }).click();
    await expect(enCurso.getByText(`DNI ${dni.documento}`)).toBeVisible();
    await enCurso.getByRole('button', { name: 'Cerrar charla y guardar asistencia' }).click();
    await expect(page.getByText(/^Asistencia guardada/)).toBeVisible();

    // Después de recargar, la charla cerrada sigue a la vista para adjuntar la lista (P-119).
    await page.reload();
    const cerrada = anteriores.locator('[data-charla]').filter({ hasText: 'Sin lista firmada' });
    await expect(cerrada).toHaveCount(1);
    await cerrada.getByLabel('Adjuntar lista firmada').setInputFiles({
      name: 'lista-firmada.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    await expect(page.getByText('Lista firmada adjunta.')).toBeVisible();
    await page.reload();
    const conLista = anteriores
      .locator('[data-charla]')
      .filter({ hasText: 'Lista firmada adjunta' });
    await expect(conLista.getByRole('button', { name: 'Descargar lista firmada' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    const charlas = await bd().charla.findMany({
      where: { empresa_id: e.empresa },
      select: {
        estado: true,
        lista_firmada_key: true,
        asistentes: { select: { usuario_id: true } },
      },
    });
    expect(charlas.map((c) => c.estado).sort()).toEqual(['anulada', 'cerrada']);
    const guardada = charlas.find((c) => c.estado === 'cerrada');
    expect(guardada?.lista_firmada_key).not.toBeNull();
    expect(guardada?.asistentes.map((a) => a.usuario_id)).toEqual([dni.id]);
  });

  test('RN-ACT-12 · T-147: la guía de 5 minutos llena el tema, se imprime sola y sigue en la charla abierta', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const { e } = await escenario();
    // Sin el diálogo del navegador: se revisa la hoja con los estilos de impresión.
    await page.addInitScript(() => {
      window.print = () => undefined;
    });
    await iniciarSesionEnNavegador(page, e.maria);
    await page.goto('/admin/activacion?pestana=charla');
    const titulo = 'Riesgo eléctrico y bloqueo LOTO';
    const nueva = page.getByRole('form', { name: 'Nueva charla' });
    await nueva.getByLabel('Guía de 5 minutos').selectOption({ label: titulo });
    await expect(nueva.getByLabel('Tema')).toHaveValue(titulo);
    await expect(nueva.getByLabel('Duración (minutos)')).toHaveValue('5');
    const guia = page.getByRole('article', { name: titulo });
    await expect(guia.getByRole('heading', { name: 'Detén el trabajo si…' })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);

    await guia.getByRole('button', { name: 'Imprimir guía' }).click();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('[data-hoja-guia]')).toBeVisible();
    await expect(page.getByText('Dictada por (nombre y firma)')).toBeVisible();
    await expect(nueva).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('[data-hoja-guia]')).toHaveCount(0);

    await nueva.getByLabel('Capacitador').fill('María Fuentes');
    await nueva.getByRole('button', { name: 'Empezar charla' }).click();
    const enCurso = page.getByRole('region', { name: 'Charla en curso' });
    await expect(enCurso.getByText('Ver guía')).toBeVisible();
    await expect(enCurso.getByRole('article')).toBeHidden();
    await enCurso.getByText('Ver guía').click();
    await expect(enCurso.getByRole('article', { name: titulo })).toBeVisible();
    expect(await sinDesborde(page)).toBe(true);
  });
});
