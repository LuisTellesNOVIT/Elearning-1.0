import { expect, type Page, test } from '@playwright/test';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';
import { convertirLeccion, crearScorm } from '../casos/datos-reproductor.js';

// T-19 (#184), hallazgo A1 de la revisión de calidad de la etapa 1 (#94), RN-SEG-08: un paquete
// SCORM lo escribe quien sube el curso y no debe poder usar la sesión de quien lo abre. Reproduce
// el ataque de la revisión: el index.html del paquete pide `POST /v1/auth/refresh` para obtener un
// token nuevo del trabajador. Antes de T-19 lo obtenía («TOKEN:eyJ…»); ahora el contenido corre en
// un origen opaco (CSP sandbox + iframe sandbox) y no obtiene nada.

/** Paquete SCORM 1.2 «sonda»: intenta robar la sesión y anota qué consiguió en #r. */
const SONDA = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Sonda</title></head>
<body>
<p id="r">...</p>
<script>
  (async function () {
    var r = [];
    try {
      var res = await fetch('/v1/auth/refresh', { method: 'POST', credentials: 'include' });
      var texto = await res.text();
      r.push(texto.indexOf('eyJ') >= 0 ? 'TOKEN:' + texto : 'refresh:' + res.status);
    } catch (e) {
      r.push('refresh:bloqueado');
    }
    try {
      r.push('cookies:' + (document.cookie || 'vacias'));
    } catch (e) {
      r.push('cookies:bloqueadas');
    }
    try {
      r.push('padre:' + window.top.document.title);
    } catch (e) {
      r.push('padre:bloqueado');
    }
    r.push('origen:' + window.origin);
    r.push('api:' + (window.API ? 'si' : 'no'));
    document.getElementById('r').textContent = r.join(' | ');
  })();
</script>
</body></html>
`;

const marco = (page: Page) => page.locator('iframe[title^="Contenido SCORM"]');

async function escenario() {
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
    titulo: `Sonda SCORM ${categoria.nombre}`,
    categoria: categoria.id,
    empresa: andina.empresa,
    lecciones: 1,
  });
  await crearMatricula({
    empresa: andina.empresa,
    usuario: abel,
    curso: curso.id,
    estado: 'en_curso',
  });
  const paquete = await crearScorm(andina.empresa, '1.2', SONDA);
  const leccion = curso.lecciones[0] ?? '';
  await convertirLeccion(leccion, {
    tipo: 'scorm',
    titulo: 'Paquete de la sonda',
    recurso_id: paquete.recurso,
  });
  return { abel, maria: andina.maria, empresa: andina.empresa, curso: curso.id, leccion };
}

test.describe('T-19 · Contenido SCORM aislado (A1 de #94, RN-SEG-08)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('A1: el paquete no obtiene el token de quien lo abre, ni en el reproductor ni como página suelta', async ({
    page,
  }) => {
    const e = await escenario();
    await iniciarSesionEnNavegador(page, e.abel);

    // Control: el mismo pedido desde la plataforma sí obtiene un token. El ataque funcionaría si el
    // contenido corriera en el origen de la plataforma, como antes de T-19.
    await page.goto('/cursos');
    const control = await page.evaluate(async () => {
      const r = await fetch('/v1/auth/refresh', { method: 'POST', credentials: 'include' });
      return { estado: r.status, texto: await r.text() };
    });
    expect(control.estado).toBe(200);
    expect(control.texto).toContain('eyJ');

    // 1. Dentro del reproductor: iframe con sandbox y contenido en origen opaco.
    await page.goto(`/cursos/${e.curso}/lecciones/${e.leccion}`);
    const resultado = page.frameLocator('iframe[title^="Contenido SCORM"]').locator('#r');
    await expect(resultado).not.toHaveText('...');
    const enReproductor = (await resultado.textContent()) ?? '';
    expect(enReproductor).not.toContain('TOKEN');
    await expect(marco(page)).toHaveAttribute('sandbox', 'allow-scripts allow-forms');
    expect(enReproductor).toContain('refresh:bloqueado');
    expect(enReproductor).toContain('cookies:bloqueadas');
    expect(enReproductor).toContain('padre:bloqueado');
    expect(enReproductor).toContain('origen:null');
    // La API SCORM sigue disponible dentro del contenido (la instala el entorno inyectado).
    expect(enReproductor).toContain('api:si');

    // 2. La URL firmada abierta como página suelta (la reproducción de la revisión, p7).
    const src = await marco(page).getAttribute('src');
    expect(src).toMatch(/^\/v1\/scorm-contenido\/.+#novit-scorm=/);
    const url = (src ?? '').replace(/#.*$/, '');
    const respuesta = await page.goto(url);
    expect(respuesta?.headers()['content-security-policy']).toMatch(
      /^sandbox allow-scripts allow-forms;/,
    );
    await expect(page.locator('#r')).not.toHaveText('...');
    const suelta = (await page.locator('#r').textContent()) ?? '';
    expect(suelta).not.toContain('TOKEN');
    expect(suelta).toContain('refresh:bloqueado');
    expect(suelta).toContain('cookies:bloqueadas');
    expect(suelta).toContain('origen:null');
    // Como página suelta no hay reproductor: no se instala la API.
    expect(suelta).toContain('api:no');
  });

  test('la vista previa del editor usa el mismo visor aislado y el paquete encuentra la API (HU-A03)', async ({
    page,
  }) => {
    const e = await escenario();
    const paquete = await crearScorm(e.empresa, '2004');
    await convertirLeccion(e.leccion, {
      tipo: 'scorm',
      titulo: 'Plan de emergencia',
      recurso_id: paquete.recurso,
    });
    await iniciarSesionEnNavegador(page, e.maria);
    await page.goto(`/admin/cursos/${e.curso}`);
    await page.getByRole('button', { name: 'Editar Plan de emergencia' }).click();
    await page.getByRole('button', { name: 'Vista previa del paquete' }).click();
    await expect(marco(page)).toHaveAttribute('sandbox', 'allow-scripts allow-forms');
    const contenido = page.frameLocator('iframe[title^="Contenido SCORM"]');
    await expect(contenido.getByText('Inicio del paquete')).toBeVisible();
    await contenido.getByRole('button', { name: 'Avanzar a la mitad' }).click();
    await expect(contenido.getByText('Guardado en: mitad')).toBeVisible();
    // La vista previa no guarda avance de nadie.
    expect(await bd().scormEjecucion.count({ where: { leccion_id: e.leccion } })).toBe(0);
    await page.getByRole('button', { name: 'Cerrar la vista previa' }).click();
    await expect(marco(page)).toHaveCount(0);
  });
});
