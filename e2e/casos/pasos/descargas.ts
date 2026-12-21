/**
 * Pasos de cursos-y-progreso.feature para HU-T13 · Móvil y modo offline (#86): CP-PRO-04 y CP-PRO-21
 * a 24, con la PWA real (service worker de `next start`), el login real (#139) y la red cortada con
 * Playwright (`context.setOffline`). RN-PRO-06 y RN-PRO-07; propuesta aprobada de P-118 (#217).
 *
 * El celular es la vista de 360 px; la instalación en sí la hace Chrome de Android, así que
 * CP-PRO-21 comprueba lo que la hace posible: el manifiesto con el nombre y los íconos, el service
 * worker que controla la página y la apertura de `start_url` sin conexión.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { iniciarSesionEnNavegador } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import {
  convertirLeccion,
  crearRecurso,
  crearScorm,
  crearVideo,
  pdf,
} from '../datos-reproductor.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MOVIL = { width: 360, height: 740 };

interface CursoOffline {
  id: string;
  titulo: string;
  matricula: string;
  lecciones: string[];
}

interface Estado {
  empresa: string;
  juan: string;
  rosa: string;
  epp: CursoOffline;
  sst: CursoOffline;
  tamano: string;
  dialogo: string | null;
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

const leccionDe = (c: CursoOffline, i: number): string => {
  const id = c.lecciones[i];
  if (id === undefined) throw new Error(`El curso no tiene la lección ${i + 1}.`);
  return id;
};

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

/** Empresa Andina y Juan Quispe, trabajador, con la vista del celular. */
async function juanEnAndina(page: Page, mundo: Mundo): Promise<void> {
  await page.setViewportSize(MOVIL);
  const andina = await crearAndina();
  mundo.empresa = andina.empresa;
  mundo.juan = await trabajador(andina.empresa, 'Juan', 'Quispe');
}

/**
 * Curso matriculado a Juan. Con `completo`, el de CP-PRO-22: video, PDF y texto con permite_offline,
 * un SCORM y un enlace. Si no, `lecciones` lecciones de texto descargables.
 */
async function cursoDeJuan(
  mundo: Mundo,
  titulo: string,
  opciones: { completo?: boolean; lecciones?: number; video?: boolean } = {},
): Promise<CursoOffline> {
  const empresa = leer(mundo, 'empresa');
  const categoria = await crearCategoria(`Seguridad ${randomUUID().slice(0, 4)}`);
  const total = opciones.completo === true ? 5 : (opciones.lecciones ?? 2);
  const curso = await crearCurso({
    titulo: `${titulo} ${categoria.nombre}`,
    categoria: categoria.id,
    empresa,
    lecciones: total,
    conEvaluacion: true,
  });
  const [l1, l2, l3, l4, l5] = curso.lecciones;
  if (opciones.completo === true) {
    const v = await crearVideo(empresa, 'epp.wav', 4);
    await convertirLeccion(l1 ?? '', { tipo: 'video', titulo: 'Video del EPP', recurso_id: v.id });
    const archivo = await crearRecurso({
      empresa,
      tipo: 'pdf',
      mime: 'application/pdf',
      nombre: 'epp.pdf',
      contenido: pdf(2, 'Ficha del EPP'),
    });
    await convertirLeccion(l2 ?? '', {
      tipo: 'pdf',
      titulo: 'Ficha del EPP',
      recurso_id: archivo.id,
    });
    await convertirLeccion(l3 ?? '', {
      tipo: 'texto',
      titulo: 'Lectura del EPP',
      contenido_texto: '<p>Revisa tu casco, lentes y guantes antes de cada tarea.</p>',
    });
    const scorm = await crearScorm(empresa, '1.2');
    await convertirLeccion(l4 ?? '', {
      tipo: 'scorm',
      titulo: 'Simulador del EPP',
      recurso_id: scorm.recurso,
    });
    await convertirLeccion(l5 ?? '', {
      tipo: 'enlace',
      titulo: 'Norma técnica del EPP',
      url: 'https://www.gob.pe/sunafil',
    });
    await bd().leccion.updateMany({
      where: { id: { in: [l1 ?? '', l2 ?? '', l3 ?? ''] } },
      data: { permite_offline: true },
    });
  } else {
    if (opciones.video === true) {
      const v = await crearVideo(empresa, 'induccion.wav', 4);
      await convertirLeccion(l1 ?? '', {
        tipo: 'video',
        titulo: 'Video de inducción',
        recurso_id: v.id,
      });
    }
    await bd().leccion.updateMany({
      where: { id: { in: curso.lecciones } },
      data: { permite_offline: true },
    });
  }
  const matricula = await crearMatricula({
    empresa,
    usuario: leer(mundo, 'juan'),
    curso: curso.id,
    estado: 'en_curso',
  });
  return { id: curso.id, titulo: curso.titulo, matricula, lecciones: curso.lecciones };
}

/** Espera a que el service worker controle la página (la PWA quedó instalada en el navegador). */
async function conServiceWorker(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
    .toBe(true);
}

const tarjeta = (page: Page, titulo: string) =>
  page.locator('article').filter({ has: page.getByRole('heading', { name: titulo }) });

/** Abre Mis cursos con red y espera la tarjeta del curso. */
async function misCursos(page: Page, titulo: string): Promise<void> {
  await page.goto('/mis-cursos');
  await expect(tarjeta(page, titulo)).toBeVisible();
  await conServiceWorker(page);
}

/**
 * Abre con red el detalle del curso, donde está «⬇ Descargar para ver offline» (T-90 #466), y
 * devuelve la cabecera del curso con su acción principal.
 */
async function detalleDelCurso(page: Page, c: CursoOffline) {
  await page.goto(`/cursos/${c.id}`);
  const cabecera = page.getByRole('region', { name: c.titulo });
  await expect(cabecera.getByRole('heading', { name: c.titulo, level: 2 })).toBeVisible();
  await conServiceWorker(page);
  return cabecera;
}

/**
 * Pulsa «⬇ Descargar para ver offline» en el detalle del curso, lee el tamaño y confirma. Devuelve
 * el tamaño mostrado.
 */
async function descargar(page: Page, c: CursoOffline): Promise<string> {
  const t = await detalleDelCurso(page, c);
  await t.getByRole('button', { name: `Descargar ${c.titulo} para ver offline` }).click();
  const confirmar = t.getByRole('button', { name: /^Descargar \d/ });
  await expect(confirmar).toBeVisible();
  const tamano = ((await confirmar.textContent()) ?? '').replace('Descargar ', '').trim();
  await confirmar.click();
  await expect(t.getByText('✓ Disponible sin conexión')).toBeVisible({ timeout: 30_000 });
  return tamano;
}

const indiceDescargas = (page: Page) =>
  page.evaluate(() => {
    const texto = localStorage.getItem('novit-descargas');
    return texto
      ? (JSON.parse(texto) as { usuario_id: string; cursos: Record<string, unknown> })
      : null;
  });

const clavesGuardadas = (page: Page) =>
  page.evaluate(async () => {
    const claves: string[] = [];
    for (const nombre of await caches.keys()) {
      if (nombre === 'novit-estaticos-v1') continue;
      const cache = await caches.open(nombre);
      for (const r of await cache.keys()) claves.push(new URL(r.url).pathname);
    }
    return claves;
  });

const sinConexion = async (page: Page) => {
  await page.context().setOffline(true);
};
const conConexion = async (page: Page) => {
  await page.context().setOffline(false);
};

const avisoSinConexion = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Estás sin conexión' });

// ── CP-PRO-04 · Progreso offline (RN-PRO-06) ──────────────────────────────────

Dado(exacto('una lección descargada en la PWA'), async ({ page, mundo }) => {
  await juanEnAndina(page, mundo);
  mundo.epp = await cursoDeJuan(mundo, 'Inducción en obra', { lecciones: 2, video: true });
  await iniciarSesionEnNavegador(page, leer(mundo, 'juan'));
  await descargar(page, leer(mundo, 'epp'));
});

Cuando(exacto('Sin conexión, mira el video hasta el final'), async ({ page, mundo }) => {
  const c = leer(mundo, 'epp');
  await sinConexion(page);
  await page.goto(`/cursos/${c.id}/lecciones/${leccionDe(c, 0)}`);
  await expect(avisoSinConexion(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Video de inducción', level: 2 })).toBeVisible();
  const video = page.locator('video');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
  await video.evaluate((v: HTMLVideoElement) => {
    v.muted = true;
    v.playbackRate = 2;
    return v.play();
  });
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.ended), { timeout: 20_000 })
    .toBe(true);
  await expect(
    page.getByText('Sin conexión: guardaremos tu avance cuando vuelva la señal.'),
  ).toBeVisible();
  // Sin red nada llegó al servidor.
  expect(
    (
      await bd().progresoLeccion.findFirst({
        where: { matricula_id: c.matricula, leccion_id: leccionDe(c, 0) },
      })
    )?.estado ?? 'pendiente',
  ).not.toBe('completada');
});

Cuando(exacto('Recupera la conexión'), async ({ page }) => {
  await conConexion(page);
});

Entonces(
  exacto('Al reconectar, la lección queda completada en el servidor'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    await expect
      .poll(
        async () =>
          (
            await bd().progresoLeccion.findFirst({
              where: { matricula_id: c.matricula, leccion_id: leccionDe(c, 0) },
            })
          )?.estado,
        { timeout: 20_000 },
      )
      .toBe('completada');
    // RN-PRO-06: el avance enviado al reconectar actualiza la matrícula (1 de 2 lecciones).
    expect(
      Number((await bd().matricula.findUniqueOrThrow({ where: { id: c.matricula } })).avance_pct),
    ).toBe(50);
    await expect(page.getByText('Avance guardado')).toBeVisible();
  },
);

// ── CP-PRO-21 · Instalar la plataforma en el celular ──────────────────────────

Dado(exacto('Juan Quispe en Chrome de Android con sesión iniciada'), async ({ page, mundo }) => {
  await juanEnAndina(page, mundo);
  mundo.epp = await cursoDeJuan(mundo, 'Uso correcto de EPP', { lecciones: 2 });
  await iniciarSesionEnNavegador(page, leer(mundo, 'juan'));
  await page.goto('/inicio');
  await expect(page.getByRole('heading', { name: 'Hola, Juan' })).toBeVisible();
});

Cuando(exacto('Elige «Instalar» o «Agregar a la pantalla de inicio»'), async ({ page, mundo }) => {
  // Lo que Chrome exige para ofrecer «Instalar»: manifiesto enlazado y service worker activo.
  await conServiceWorker(page);
  const enlace = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(enlace).toBeTruthy();
  mundo.manifiesto = enlace;
  // Antes de salir a obra descarga su curso.
  await descargar(page, leer(mundo, 'epp'));
});

Entonces(
  exacto('Se instala con el nombre y el ícono de la Escuela de Prevención'),
  async ({ page, mundo }) => {
    const r = await page.request.get(String(mundo.manifiesto));
    expect(r.status()).toBe(200);
    const m = (await r.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    expect(m.name).toBe('Escuela de Prevención · FeSeguros');
    expect(m.short_name).toBe('Escuela de Prevención');
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/inicio');
    expect(m.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icono of m.icons) {
      const img = await page.request.get(icono.src);
      expect(img.status()).toBe(200);
      expect(img.headers()['content-type']).toContain('image/png');
    }
    mundo.inicio = m.start_url;
  },
);

Entonces(
  exacto('Al abrirla sin conexión ve sus cursos descargados y el aviso «Estás sin conexión»'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    await sinConexion(page);
    await page.goto(String(mundo.inicio));
    await expect(avisoSinConexion(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Hola, Juan' })).toBeVisible();
    const descargados = page.getByRole('list', { name: 'Cursos descargados' });
    await expect(descargados.getByRole('heading', { name: c.titulo })).toBeVisible();
    await expect(page.getByText('1 curso listo sin conexión')).toBeVisible();
    // 360 px: nada se sale de la pantalla.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      MOVIL.width,
    );
    await conConexion(page);
  },
);

// ── CP-PRO-22 · Descargar un curso y estudiar sin conexión (RN-PRO-07) ────────

Dado(
  exacto(
    'el curso EPP con 5 lecciones: 3 con permite_offline (video, PDF y texto), 1 SCORM y 1 enlace',
  ),
  async ({ page, mundo }) => {
    await juanEnAndina(page, mundo);
    mundo.epp = await cursoDeJuan(mundo, 'Uso correcto de EPP', { completo: true });
    await iniciarSesionEnNavegador(page, leer(mundo, 'juan'));
  },
);

Cuando(
  exacto(
    'Juan pulsa «⬇ Descargar para ver offline» en el detalle del curso y ve el tamaño antes de confirmar',
  ),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    // T-90 (#466): el botón ya no está en la tarjeta de Mis cursos, sino en el detalle del curso.
    await misCursos(page, c.titulo);
    await expect(
      tarjeta(page, c.titulo).getByRole('button', { name: /para ver offline/ }),
    ).toHaveCount(0);
    const t = await detalleDelCurso(page, c);
    await expect(t.getByRole('link', { name: 'Continuar curso' })).toBeVisible();
    const boton = t.getByRole('button', { name: `Descargar ${c.titulo} para ver offline` });
    await expect(boton).toHaveText('⬇ Descargar para ver offline');
    // 360 px: el detalle con la descarga no se sale de la pantalla (T-90 #466).
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      MOVIL.width,
    );
    await boton.click();
    // El tamaño se ve antes de descargar nada.
    await expect(
      t.getByText(/Se guardarán en tu celular 3 de 5 lecciones \(\d+(\.\d)? (KB|MB)\)/),
    ).toBeVisible();
    expect(await clavesGuardadas(page)).toEqual([]);
    mundo.tamano = await descargar(page, c);
    expect(leer(mundo, 'tamano')).toMatch(/^\d+(\.\d)? (KB|MB)$/);
  },
);

Cuando(exacto('Corta la conexión y abre las lecciones'), async ({ page }) => {
  await sinConexion(page);
  await page.goto('/mis-cursos');
  await expect(avisoSinConexion(page)).toBeVisible();
});

Entonces(
  exacto('La tarjeta dice «3 de 5 lecciones disponibles sin conexión»'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    await expect(
      tarjeta(page, c.titulo).getByText('3 de 5 lecciones disponibles sin conexión'),
    ).toBeVisible();
  },
);

Entonces(
  exacto(
    'Las 3 descargadas se ven sin conexión; el SCORM, el enlace y la evaluación final dicen «Necesitas conexión»',
  ),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    const ruta = (i: number) => `/cursos/${c.id}/lecciones/${leccionDe(c, i)}`;

    await page.goto(ruta(0));
    await expect(page.getByRole('heading', { name: 'Video del EPP', level: 2 })).toBeVisible();
    const video = page.locator('video');
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState))
      .toBeGreaterThan(0);
    expect(await video.evaluate((v: HTMLVideoElement) => v.src)).toMatch(/^blob:/);

    await page.goto(ruta(1));
    await expect(page.getByRole('heading', { name: 'Ficha del EPP', level: 2 })).toBeVisible();
    await expect(page.getByText('Ficha del EPP - Pagina 1')).toBeAttached({ timeout: 15_000 });

    await page.goto(ruta(2));
    await expect(page.getByRole('heading', { name: 'Lectura del EPP', level: 2 })).toBeVisible();
    await expect(page.getByText('Revisa tu casco, lentes y guantes')).toBeVisible();
    // En el temario, el SCORM y el enlace no descargados dicen «Necesitas conexión».
    const temario = page.getByRole('navigation', { name: 'Temario del curso' });
    await expect(
      temario.getByRole('link', { name: /Simulador del EPP.*Necesitas conexión/ }),
    ).toBeVisible();
    await expect(
      temario.getByRole('link', { name: /Norma técnica del EPP.*Necesitas conexión/ }),
    ).toBeVisible();

    for (const i of [3, 4]) {
      await page.goto(ruta(i));
      await expect(
        page.getByText(/^Necesitas conexión: esta lección no está descargada/),
      ).toBeVisible();
      await expect(page.locator('iframe')).toHaveCount(0);
    }

    await page.goto(`/cursos/${c.id}`);
    await expect(page.getByRole('heading', { name: c.titulo, level: 2 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Rendir evaluación' })).toBeDisabled();
    await expect(page.getByText('Necesitas conexión', { exact: true }).first()).toBeVisible();
    await page.goto(`/cursos/${c.id}/evaluacion`);
    await expect(
      page.getByText(/Necesitas conexión para rendir la evaluación final/),
    ).toBeVisible();
    // Sin red no se pidió ningún intento.
    expect(await bd().intento.count({ where: { matricula_id: c.matricula } })).toBe(0);
    await conConexion(page);
  },
);

// ── CP-PRO-23 · La descarga vence (RN-PRO-07) ─────────────────────────────────

Dado(exacto('EPP descargado por Juan'), async ({ page, mundo }) => {
  await juanEnAndina(page, mundo);
  mundo.epp = await cursoDeJuan(mundo, 'Uso correcto de EPP', { lecciones: 2 });
  mundo.sst = await cursoDeJuan(mundo, 'Seguridad y salud en el trabajo', { lecciones: 1 });
  await iniciarSesionEnNavegador(page, leer(mundo, 'juan'));
  await descargar(page, leer(mundo, 'epp'));
});

Cuando(
  exacto('Pasan 30 días desde la descarga y abre la app con conexión'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    // El celular guardó la descarga hace 30 días.
    await page.evaluate(
      ({ curso, hace }) => {
        const indice = JSON.parse(localStorage.getItem('novit-descargas') ?? '{}') as {
          cursos: Record<string, { descargada_en: string }>;
        };
        const d = indice.cursos[curso];
        if (d) d.descargada_en = hace;
        localStorage.setItem('novit-descargas', JSON.stringify(indice));
      },
      { curso: c.id, hace: new Date(Date.now() - 30 * 86_400_000).toISOString() },
    );
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { name: 'Hola, Juan' })).toBeVisible();
  },
);

Cuando(
  exacto('Descarga SST y su matrícula pasa a cerrado por una baja'),
  async ({ page, mundo }) => {
    const sst = leer(mundo, 'sst');
    await descargar(page, sst);
    expect(Object.keys((await indiceDescargas(page))?.cursos ?? {})).toContain(sst.id);
    await bd().matricula.update({ where: { id: sst.matricula }, data: { estado: 'cerrado' } });
    await page.goto('/inicio');
    await expect(page.getByRole('heading', { name: 'Hola, Juan' })).toBeVisible();
  },
);

Entonces(
  exacto('EPP ya no está disponible sin conexión y se ofrece descargarlo otra vez'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    await expect
      .poll(async () => Object.keys((await indiceDescargas(page))?.cursos ?? {}))
      .not.toContain(c.id);
    const claves = await clavesGuardadas(page);
    for (const l of c.lecciones) expect(claves.join('\n')).not.toContain(l);
    const t = await detalleDelCurso(page, c);
    await expect(t.getByText('✓ Disponible sin conexión')).toHaveCount(0);
    await expect(
      t.getByRole('button', { name: `Descargar ${c.titulo} para ver offline` }),
    ).toBeVisible();
  },
);

Entonces(exacto('SST se borra del celular'), async ({ page, mundo }) => {
  const sst = leer(mundo, 'sst');
  await expect
    .poll(async () => Object.keys((await indiceDescargas(page))?.cursos ?? {}))
    .not.toContain(sst.id);
  const claves = (await clavesGuardadas(page)).join('\n');
  expect(claves).not.toContain(sst.id);
  for (const l of sst.lecciones) expect(claves).not.toContain(l);
  // Sin conexión ya no se abre.
  await sinConexion(page);
  await page.goto(`/cursos/${sst.id}/lecciones/${leccionDe(sst, 0)}`);
  await expect(page.getByText('Lección 1', { exact: true })).toHaveCount(0);
  await conConexion(page);
});

// ── CP-PRO-24 · Cerrar sesión borra las descargas ────────────────────────────

Dado(exacto('Juan con EPP descargado en un celular compartido'), async ({ page, mundo }) => {
  await juanEnAndina(page, mundo);
  mundo.rosa = await trabajador(leer(mundo, 'empresa'), 'Rosa', 'Huamán');
  mundo.epp = await cursoDeJuan(mundo, 'Uso correcto de EPP', { lecciones: 2 });
  await iniciarSesionEnNavegador(page, leer(mundo, 'juan'));
  await descargar(page, leer(mundo, 'epp'));
  // Estudia sin señal: el avance de la lección 1 queda pendiente en el celular.
  const c = leer(mundo, 'epp');
  await sinConexion(page);
  await page.goto(`/cursos/${c.id}/lecciones/${leccionDe(c, 0)}`);
  await expect(page.getByRole('heading', { name: 'Lección 1', level: 2 })).toBeVisible();
  await expect(
    page.getByText('Sin conexión: guardaremos tu avance cuando vuelva la señal.'),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('novit-avance-pendiente') !== null))
    .toBe(true);
});

Cuando(
  exacto('Cierra sesión y Rosa inicia sesión en el mismo celular'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    // Sin señal no se puede enviar: se le avisa que se perderá y puede cancelar.
    const dialogos: string[] = [];
    page.once('dialog', (d) => {
      dialogos.push(d.message());
      void d.dismiss();
    });
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect.poll(() => dialogos.length).toBe(1);
    mundo.dialogo = dialogos[0] ?? null;
    await expect(page.getByRole('heading', { name: 'Lección 1', level: 2 })).toBeVisible();
    expect(Object.keys((await indiceDescargas(page))?.cursos ?? {})).toContain(c.id);

    // Con señal, el avance pendiente se envía antes de cerrar la sesión.
    await conConexion(page);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.waitForURL('**/ingresar');

    await iniciarSesionEnNavegador(page, leer(mundo, 'rosa'));
    await page.goto('/mis-cursos');
    await expect(page.getByText('Aún no tienes cursos.')).toBeVisible();
  },
);

Entonces(
  exacto('Rosa no ve ni abre las lecciones descargadas por Juan'),
  async ({ page, mundo }) => {
    const c = leer(mundo, 'epp');
    expect(await indiceDescargas(page)).toBeNull();
    const claves = (await clavesGuardadas(page)).join('\n');
    for (const l of c.lecciones) expect(claves).not.toContain(l);
    await sinConexion(page);
    await page.goto('/mis-cursos');
    await expect(page.getByText(c.titulo)).toHaveCount(0);
    await page.goto(`/cursos/${c.id}/lecciones/${leccionDe(c, 0)}`);
    await expect(page.getByRole('heading', { name: 'Lección 1', level: 2 })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Estás sin conexión' })).toBeVisible();
    await conConexion(page);
    // RN-SEG-08: con red, la lección de Juan tampoco es de Rosa.
    await page.goto(`/cursos/${c.id}/lecciones/${leccionDe(c, 0)}`);
    await expect(
      page.getByText('Esta lección no existe o no está disponible para ti.'),
    ).toBeVisible();
  },
);

Entonces(
  exacto(
    'El avance pendiente de Juan que no se sincronizó se envía antes de cerrar la sesión o se le avisa que se perderá',
  ),
  async ({ mundo }) => {
    const c = leer(mundo, 'epp');
    expect(leer(mundo, 'dialogo')).toBe(
      'Tienes avance sin sincronizar. Si cierras sesión sin conexión, ese avance se perderá. ¿Cerrar sesión de todos modos?',
    );
    const progreso = await bd().progresoLeccion.findFirst({
      where: { matricula_id: c.matricula, leccion_id: leccionDe(c, 0) },
    });
    expect(progreso?.estado).toBe('completada');
  },
);
