import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type FrameLocator, type Page, test } from '@playwright/test';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';
import { convertirLeccion, crearScorm } from '../casos/datos-reproductor.js';

// T-21 (#189), hallazgos M4 y B6 de la segunda revisión de calidad de la etapa 1 (#94); HU-T05 (#65),
// RN-SEG-08, RN-CUR-10. El visor SCORM solo guarda avance con los mensajes de su propio marco y con
// origen opaco (`apps/web/components/visor-scorm.tsx`, filtro de `evento.source` y `evento.origin`).
// Estas pruebas reproducen los ataques de la revisión y fallan si se quita ese filtro. Además:
// los guardados van de a uno (B6) y las páginas de la web no se dejan enmarcar por otro sitio.

/** Estado SCORM válido para `validarMensajeScorm` (mismas claves que envía el entorno). */
const estado = (ubicacion: string, completada: boolean) => ({
  lesson_location: ubicacion,
  suspend_data: null,
  completion_status: completada ? 'completed' : 'incomplete',
  success_status: completada ? 'passed' : 'unknown',
  score_raw: completada ? 100 : null,
  total_time: 'PT1S',
});

const mensaje = (ubicacion: string, completada: boolean) =>
  JSON.stringify({ canal: 'novit-scorm', tipo: 'guardar', estado: estado(ubicacion, completada) });

/**
 * Paquete SCORM 1.2 de prueba. «Guardar avance propio» es el control: el contenido legítimo del
 * marco avisa un guardado (sin completar). Si `anidados`, el paquete abre dos marcos internos
 * (srcdoc y data:) que intentan completar la lección hablando directo con el visor.
 */
function paquete(anidados: boolean): string {
  const atacante = `<script>parent.parent.postMessage(${mensaje('anidado', true)}, '*');parent.postMessage('anidado-enviado', '*');</script>`;
  // Dentro de un <script> del paquete, «</» se escribe «<\/» para no cerrarlo antes de tiempo.
  const literal = (texto: string) => JSON.stringify(texto).replace(/<\//g, '<\\/');
  const marcos = anidados
    ? `var listos = 0;
window.addEventListener('message', function (e) {
  if (e.data === 'anidado-enviado') { listos++; document.getElementById('r').textContent = 'anidados:' + listos; }
});
var f = document.createElement('iframe'); f.srcdoc = ${literal(atacante)}; document.body.appendChild(f);
var g = document.createElement('iframe'); g.src = 'data:text/html,' + encodeURIComponent(${literal(atacante)}); document.body.appendChild(g);`
    : `document.getElementById('r').textContent = 'legitimo';`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Puente</title></head>
<body>
<p id="r">...</p>
<button type="button" id="propio">Guardar avance propio</button>
<script>
document.getElementById('propio').addEventListener('click', function () {
  parent.postMessage(${mensaje('propio', false)}, '*');
});
${marcos}
</script>
</body></html>
`;
}

async function escenario(html: string) {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  const abel = await crearUsuario(andina.empresa, {
    nombres: 'Abel',
    paterno: 'Huamán',
    email: correoUnico('abel'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });
  const curso = await crearCurso({
    titulo: `Puente SCORM ${categoria.nombre}`,
    categoria: categoria.id,
    empresa: andina.empresa,
    lecciones: 2,
  });
  await crearMatricula({
    empresa: andina.empresa,
    usuario: abel,
    curso: curso.id,
    estado: 'en_curso',
  });
  const recurso = await crearScorm(andina.empresa, '1.2', html);
  const leccion = curso.lecciones[0] ?? '';
  await convertirLeccion(leccion, {
    tipo: 'scorm',
    titulo: 'Paquete del puente',
    recurso_id: recurso.recurso,
  });
  return { abel, curso: curso.id, leccion, ruta: `/cursos/${curso.id}/lecciones/${leccion}` };
}

const ejecuciones = (leccion: string) =>
  bd().scormEjecucion.findMany({ where: { leccion_id: leccion } });
const estadoLeccion = async (leccion: string) =>
  (await bd().progresoLeccion.findMany({ where: { leccion_id: leccion } })).map((p) => p.estado);

/** Cuerpos de los PUT de progreso de la lección que salen de la página. */
function registrarPuts(page: Page, leccion: string): string[] {
  const cuerpos: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PUT' && r.url().includes(`/lecciones/${leccion}/progreso`)) {
      cuerpos.push(r.postData() ?? '');
    }
  });
  return cuerpos;
}

const contenido = (page: Page): FrameLocator =>
  page.frameLocator('iframe[title^="Contenido SCORM"]');

/** Tiempo para que un mensaje falsificado, si se aceptara, llegue a la base. */
const MARGEN_MS = 2500;

/**
 * Lo común de M4 tras el ataque: nada guardado ni completado; luego el control legítimo sí guarda
 * (prueba que el visor escuchaba) y la lección sigue en curso.
 */
async function comprobarSinAvanceFalsificado(page: Page, leccion: string, puts: string[]) {
  await page.waitForTimeout(MARGEN_MS);
  expect(await ejecuciones(leccion)).toHaveLength(0);
  expect(await estadoLeccion(leccion)).toEqual(['en_curso']);
  expect(puts.filter((c) => c.includes('scorm'))).toEqual([]);

  await contenido(page).getByRole('button', { name: 'Guardar avance propio' }).click();
  await expect
    .poll(async () => (await ejecuciones(leccion)).map((f) => f.lesson_location))
    .toEqual(['propio']);
  expect(await estadoLeccion(leccion)).toEqual(['en_curso']);
  expect(puts.some((c) => c.includes('anidado') || c.includes('externo'))).toBe(false);
}

test.describe('T-21 · Puente SCORM: solo el propio marco guarda avance (M4 y B6 de #94, HU-T05)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  let externo: Server;
  let urlExterna = '';
  test.beforeAll(async () => {
    // Sitio atacante en otro origen (127.0.0.1 y otro puerto).
    externo = createServer((_req, res) => {
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(
        '<!doctype html><html lang="es"><head><title>Sitio externo</title></head><body></body></html>',
      );
    });
    await new Promise<void>((r) => externo.listen(0, '127.0.0.1', r));
    urlExterna = `http://127.0.0.1:${(externo.address() as AddressInfo).port}`;
  });
  test.afterAll(async () => {
    await new Promise((r) => externo.close(r));
  });

  test('M4 (a): un sitio externo que abre la lección con window.open y le envía «completado» no guarda avance', async ({
    page,
    context,
    baseURL,
  }) => {
    const e = await escenario(paquete(false));
    await iniciarSesionEnNavegador(page, e.abel);
    await page.goto(`${urlExterna}/atacante`);
    const [leccionAbierta] = await Promise.all([
      context.waitForEvent('page'),
      page.evaluate((u) => {
        (window as unknown as { w: Window | null }).w = window.open(u);
      }, `${baseURL}${e.ruta}`),
    ]);
    const puts = registrarPuts(leccionAbierta, e.leccion);
    await expect(contenido(leccionAbierta).locator('#r')).toHaveText('legitimo');
    await expect.poll(() => estadoLeccion(e.leccion)).toEqual(['en_curso']);

    const enviado = await page.evaluate(
      (m) => {
        const w = (window as unknown as { w: Window }).w;
        w.postMessage(JSON.parse(m), '*');
        return true;
      },
      mensaje('externo', true),
    );
    expect(enviado).toBe(true);

    await comprobarSinAvanceFalsificado(leccionAbierta, e.leccion, puts);
  });

  test('M4 (b): un marco anidado dentro del paquete que envía «completado» al visor no guarda avance', async ({
    page,
  }) => {
    const e = await escenario(paquete(true));
    await iniciarSesionEnNavegador(page, e.abel);
    const puts = registrarPuts(page, e.leccion);
    await page.goto(e.ruta);
    await expect(contenido(page).locator('#r')).toHaveText('anidados:2');
    await expect.poll(() => estadoLeccion(e.leccion)).toEqual(['en_curso']);

    await comprobarSinAvanceFalsificado(page, e.leccion, puts);
  });

  test('B6: 300 «guardar» seguidos producen pocos PUT y se guarda el último estado', async ({
    page,
  }) => {
    const rafaga = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Ráfaga</title></head>
<body><p id="r">...</p>
<script>
var base = ${JSON.stringify(estado('', false))};
for (var i = 0; i < 300; i++) {
  parent.postMessage({ canal: 'novit-scorm', tipo: 'guardar', estado: Object.assign({}, base, { lesson_location: 'r' + i }) }, '*');
}
document.getElementById('r').textContent = 'fin';
</script></body></html>
`;
    const e = await escenario(rafaga);
    await iniciarSesionEnNavegador(page, e.abel);
    const puts = registrarPuts(page, e.leccion);
    await page.goto(e.ruta);
    await expect(contenido(page).locator('#r')).toHaveText('fin');
    await expect
      .poll(async () => (await ejecuciones(e.leccion)).map((f) => f.lesson_location))
      .toEqual(['r299']);
    await page.waitForTimeout(1000);
    const conScorm = puts.filter((c) => c.includes('scorm'));
    // Uno en vuelo y, al terminar, uno con el último estado (antes eran 300).
    expect(conScorm.length).toBeLessThanOrEqual(3);
    expect(conScorm.at(-1)).toContain('"r299"');
    expect(await estadoLeccion(e.leccion)).toEqual(['en_curso']);
  });

  test('frame-ancestors: las páginas de la web no se dejan enmarcar por otro sitio, la API sí entrega el SCORM aislado', async ({
    page,
    request,
    baseURL,
  }) => {
    for (const ruta of ['/', '/cursos']) {
      const r = await request.get(ruta, { maxRedirects: 0 });
      expect(r.headers()['content-security-policy']).toBe("frame-ancestors 'self'");
      expect(r.headers()['x-frame-options']).toBe('SAMEORIGIN');
    }
    // Un sitio externo intenta enmarcar la web: el navegador no la muestra dentro del marco.
    await page.goto(`${urlExterna}/enmarcar`);
    await page.evaluate((src) => {
      const marco = document.createElement('iframe');
      marco.title = 'Intento de enmarcar';
      marco.src = src;
      document.body.appendChild(marco);
    }, `${baseURL}/`);
    await page.waitForTimeout(1500);
    const marco = page.frames().find((f) => f !== page.mainFrame());
    expect(marco).toBeDefined();
    const titulo = await marco?.title().catch(() => '');
    expect(titulo ?? '').not.toContain('Escuela de Prevención');
  });
});
