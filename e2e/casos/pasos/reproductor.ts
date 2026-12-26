/**
 * Pasos de cursos-y-progreso.feature para el reproductor de lecciones (HU-T05, #65): CP-PRO-01, 02,
 * 08, 09, 10 y 13, en la pantalla /cursos/{id}/lecciones/{leccionId} con el login real (#139).
 * Los videos son WAV generados en datos-reproductor.ts; los PDF y paquetes SCORM también.
 * CP-CUR-07 (HLS) espera a #161 y CP-PRO-04 (sin conexión) pasó a HU-T13 (#162).
 */
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import {
  convertirLeccion,
  crearRecurso,
  crearScorm,
  crearSubtitulo,
  crearVideo,
  pdf,
} from '../datos-reproductor.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Estado {
  empresa: string;
  norma: string;
  juan: string;
  admin: string;
  curso: CursoE2e;
  matricula: string;
  respuestas: Record<string, RespuestaApi>;
  notaNorma: string;
  penultima: string | null;
  deshabilitado: boolean;
  retomados: string[];
  opciones: string[][];
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

const leccion = (mundo: Mundo, i: number): string => {
  const id = leer(mundo, 'curso').lecciones[i];
  if (id === undefined) throw new Error(`El curso no tiene la lección ${i + 1}.`);
  return id;
};

const respuesta = (mundo: Mundo, clave: string): RespuestaApi => {
  const r = leer(mundo, 'respuestas')[clave];
  if (r === undefined) throw new Error(`Falta la respuesta «${clave}».`);
  return r;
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

/** Empresa Andina, Norma matriculada en un curso de `lecciones` lecciones de texto. */
async function cursoDeNorma(mundo: Mundo, lecciones: number, titulo: string): Promise<CursoE2e> {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  mundo.empresa = andina.empresa;
  mundo.norma = await trabajador(andina.empresa, 'Norma', 'Quispe');
  const curso = await crearCurso({
    titulo: `${titulo} ${categoria.nombre}`,
    categoria: categoria.id,
    empresa: andina.empresa,
    lecciones,
  });
  mundo.curso = curso;
  mundo.matricula = await crearMatricula({
    empresa: andina.empresa,
    usuario: leer(mundo, 'norma'),
    curso: curso.id,
    estado: 'no_iniciado',
  });
  mundo.respuestas = {};
  return curso;
}

const rutaLeccion = (mundo: Mundo, i: number) =>
  `/cursos/${leer(mundo, 'curso').id}/lecciones/${leccion(mundo, i)}`;

/** Abre la lección `i` y espera su título. */
async function abrir(page: Page, mundo: Mundo, i: number, titulo: string): Promise<void> {
  await page.goto(rutaLeccion(mundo, i));
  await expect(page.getByRole('heading', { name: titulo, level: 2 })).toBeVisible();
}

const progreso = (mundo: Mundo, i: number) =>
  bd().progresoLeccion.findFirst({
    where: { matricula_id: leer(mundo, 'matricula'), leccion_id: leccion(mundo, i) },
  });

const estadoProgreso = async (mundo: Mundo, i: number) =>
  (await progreso(mundo, i))?.estado ?? null;

const marcaCompletada = (page: Page) => page.getByText(/^✓\s*Completada$/);
const video = (page: Page) => page.locator('video');

/** Espera a que el video tenga su duración cargada. */
async function videoListo(page: Page): Promise<void> {
  await expect
    .poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThan(0);
}

/** Reproduce en silencio a `velocidad` hasta el segundo `hasta` y pausa. */
async function reproducirHasta(page: Page, hasta: number, velocidad = 2): Promise<void> {
  await videoListo(page);
  await video(page).evaluate((v: HTMLVideoElement, r) => {
    v.muted = true;
    v.playbackRate = r;
    return v.play();
  }, velocidad);
  await expect
    .poll(() => video(page).evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(hasta);
  await video(page).evaluate((v: HTMLVideoElement) => {
    v.pause();
  });
}

// ── CP-PRO-01 · Lección de video se completa al 90 % (RN-PRO-02) ──────────────

Dado(exacto('un curso de 10 lecciones sin avance'), async ({ page, mundo }) => {
  const curso = await cursoDeNorma(mundo, 10, 'Trabajo en altura');
  const v = await crearVideo(mundo.empresa as string, 'arnes.wav', 12);
  await convertirLeccion(leccion(mundo, 0), {
    tipo: 'video',
    titulo: 'Inspección del arnés',
    recurso_id: v.id,
  });
  expect(curso.lecciones).toHaveLength(10);
  expect(
    await bd().progresoLeccion.count({ where: { matricula_id: leer(mundo, 'matricula') } }),
  ).toBe(0);
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
});

Cuando(exacto('Reproduce el video de la lección 1 hasta el 90 %'), async ({ page, mundo }) => {
  await abrir(page, mundo, 0, 'Inspección del arnés');
  await expect(marcaCompletada(page)).toHaveCount(0);
  // 90 % de 12 segundos = 10.8 s; RN-PRO-02 guarda en cuanto cruza el umbral.
  await reproducirHasta(page, 10.9);
});

Entonces(exacto('La lección queda completada con ✓'), async ({ page, mundo }) => {
  await expect(marcaCompletada(page)).toBeVisible();
  const actual = page.locator('nav[aria-label="Temario del curso"] a[aria-current="page"]');
  await expect(actual).toContainText('✓');
  await expect(actual).toContainText('Completada');
  expect(await estadoProgreso(mundo, 0)).toBe('completada');
});

Entonces(exacto('avance_pct = 10'), async ({ page, mundo }) => {
  await expect
    .poll(async () =>
      Number(
        (await bd().matricula.findUniqueOrThrow({ where: { id: leer(mundo, 'matricula') } }))
          .avance_pct,
      ),
    )
    .toBe(10);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10');
});

// ── CP-PRO-02 · No adelantar el video la primera vez (RN-PRO-04) ─────────────

Dado(exacto('una lección de video no vista'), async ({ page, mundo }) => {
  await cursoDeNorma(mundo, 2, 'Bloqueo y etiquetado');
  const v = await crearVideo(mundo.empresa as string, 'loto.wav', 30);
  await convertirLeccion(leccion(mundo, 0), {
    tipo: 'video',
    titulo: 'Bloqueo de energías',
    recurso_id: v.id,
  });
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  await abrir(page, mundo, 0, 'Bloqueo de energías');
  await videoListo(page);
});

Cuando(exacto('Intenta arrastrar la barra al final'), async ({ page }) => {
  await video(page).evaluate((v: HTMLVideoElement) => {
    v.currentTime = v.duration - 1;
  });
});

Entonces(exacto('El video no avanza más allá del punto máximo visto'), async ({ page }) => {
  await expect
    .poll(() => video(page).evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeLessThan(1);
  await expect(page.getByText(/Puedes adelantar solo hasta donde ya viste/)).toBeVisible();
});

Entonces(exacto('Sí permite retroceder'), async ({ page }) => {
  await reproducirHasta(page, 4);
  await video(page).evaluate((v: HTMLVideoElement) => {
    v.currentTime = 1;
  });
  await expect
    .poll(() => video(page).evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(1, 0);
  // Adelantar dentro de lo ya visto también se puede.
  await video(page).evaluate((v: HTMLVideoElement) => {
    v.currentTime = 3;
  });
  await expect
    .poll(() => video(page).evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(3, 0);
});

// ── CP-PRO-08 · Notas personales: largo y privacidad (RN-PRO-08) ─────────────

Dado(exacto('Norma y Juan matriculados en el mismo curso'), async ({ mundo }) => {
  const curso = await cursoDeNorma(mundo, 2, 'Primeros auxilios');
  const empresa = leer(mundo, 'empresa');
  mundo.juan = await trabajador(empresa, 'Juan', 'Pérez');
  await crearMatricula({
    empresa,
    usuario: leer(mundo, 'juan'),
    curso: curso.id,
    estado: 'en_curso',
  });
  mundo.admin = await crearUsuario(empresa, {
    nombres: 'Rosa',
    paterno: 'Huamán',
    email: correoUnico('rosa'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
});

const notas = (mundo: Mundo) => `/lecciones/${leccion(mundo, 0)}/notas`;

Cuando(exacto('Norma guarda una nota de 1,000 caracteres en la lección 1'), async ({ mundo }) => {
  const r = await api('POST', notas(mundo), {
    token: await tokenDe(leer(mundo, 'norma')),
    cuerpo: { texto: 'a'.repeat(1000) },
  });
  leer(mundo, 'respuestas').mil = r;
  mundo.notaNorma = String(r.cuerpo.id);
});

Cuando(exacto('Norma intenta guardar otra de 1,001'), async ({ mundo }) => {
  leer(mundo, 'respuestas').milUno = await api('POST', notas(mundo), {
    token: await tokenDe(leer(mundo, 'norma')),
    cuerpo: { texto: 'b'.repeat(1001) },
  });
});

Cuando(exacto('Juan pide las notas de la lección 1'), async ({ mundo }) => {
  leer(mundo, 'respuestas').juan = await api('GET', notas(mundo), {
    token: await tokenDe(leer(mundo, 'juan')),
  });
});

Cuando(exacto('Juan intenta borrar la nota de Norma'), async ({ mundo }) => {
  leer(mundo, 'respuestas').borrado = await api(
    'DELETE',
    `${notas(mundo)}/${leer(mundo, 'notaNorma')}`,
    { token: await tokenDe(leer(mundo, 'juan')) },
  );
});

Cuando(exacto('El admin de la empresa pide las notas de la lección 1'), async ({ mundo }) => {
  leer(mundo, 'respuestas').admin = await api('GET', notas(mundo), {
    token: await tokenDe(leer(mundo, 'admin')),
  });
});

Entonces(exacto('La de 1,000 se guarda'), async ({ mundo }) => {
  const r = respuesta(mundo, 'mil');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  const nota = await bd().notaPersonal.findUniqueOrThrow({
    where: { id: leer(mundo, 'notaNorma') },
  });
  expect(nota.texto).toHaveLength(1000);
});

Entonces(exacto('La de 1,001 responde 422'), async ({ mundo }) => {
  const r = respuesta(mundo, 'milUno');
  expect(r.estado).toBe(422);
  expect(JSON.stringify(r.cuerpo)).toContain('La nota admite hasta 1,000 caracteres.');
  expect(
    await bd().notaPersonal.count({
      where: { usuario_id: leer(mundo, 'norma'), leccion_id: leccion(mundo, 0) },
    }),
  ).toBe(1);
});

Entonces(exacto('Juan no ve la nota de Norma'), ({ mundo }) => {
  const r = respuesta(mundo, 'juan');
  expect(r.estado).toBe(200);
  expect(r.cuerpo.datos).toEqual([]);
});

Entonces(
  exacto('El borrado responde 404 NO_ENCONTRADO y la nota se conserva'),
  async ({ mundo }) => {
    const r = respuesta(mundo, 'borrado');
    expect(r.estado).toBe(404);
    expect((r.cuerpo.error as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
    expect(await bd().notaPersonal.count({ where: { id: leer(mundo, 'notaNorma') } })).toBe(1);
  },
);

Entonces(exacto('El admin recibe 403'), ({ mundo }) => {
  expect(respuesta(mundo, 'admin').estado).toBe(403);
});

// ── CP-PRO-09 · Completar presentaciones y enlaces (RN-PRO-02, decisión #18) ──

const ENLACE = 'https://ejemplo.pe/norma-sst';

Dado(
  exacto('un curso con una lección de presentación, una de enlace y una de video'),
  async ({ page, mundo }) => {
    await cursoDeNorma(mundo, 3, 'Prevención de incendios');
    const empresa = leer(mundo, 'empresa');
    const diapositivas = await crearRecurso({
      empresa,
      tipo: 'pdf',
      mime: 'application/pdf',
      nombre: 'extintores.pdf',
      contenido: pdf(3, 'Extintores'),
    });
    await convertirLeccion(leccion(mundo, 0), {
      tipo: 'presentacion',
      titulo: 'Tipos de extintores',
      recurso_id: diapositivas.id,
    });
    await convertirLeccion(leccion(mundo, 1), {
      tipo: 'enlace',
      titulo: 'Norma técnica de extintores',
      url: ENLACE,
    });
    const v = await crearVideo(empresa, 'evacuacion.wav', 12);
    await convertirLeccion(leccion(mundo, 2), {
      tipo: 'video',
      titulo: 'Rutas de evacuación',
      recurso_id: v.id,
    });
    // El enlace externo no sale a internet en la prueba.
    await page
      .context()
      .route(`${ENLACE}**`, (r) =>
        r.fulfill({ contentType: 'text/html', body: '<h1>Norma técnica</h1>' }),
      );
    await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  },
);

Cuando(
  exacto('Avanza la presentación hasta la penúltima diapositiva y luego hasta la última'),
  async ({ page, mundo }) => {
    await abrir(page, mundo, 0, 'Tipos de extintores');
    await expect(page.getByText('Diapositiva 1 de 3', { exact: true })).toBeVisible();
    const siguiente = page.getByRole('button', { name: 'Diapositiva siguiente →' });
    await siguiente.click();
    await expect(page.getByText('Diapositiva 2 de 3', { exact: true })).toBeVisible();
    await expect(page.getByText('Avance guardado')).toBeVisible();
    mundo.penultima = await estadoProgreso(mundo, 0);
    await siguiente.click();
    await expect(page.getByText('Diapositiva 3 de 3', { exact: true })).toBeVisible();
    await expect(marcaCompletada(page)).toBeVisible();
  },
);

const marcar = (page: Page) => page.getByRole('button', { name: 'Marcar como completada' });

Cuando(exacto('Abre la lección de enlace sin abrir el enlace'), async ({ page, mundo }) => {
  await abrir(page, mundo, 1, 'Norma técnica de extintores');
  await expect(marcar(page)).toBeVisible();
  mundo.deshabilitado = await marcar(page).isDisabled();
});

Cuando(exacto('Abre el enlace y pulsa «Marcar como completada»'), async ({ page }) => {
  const ventana = page.waitForEvent('popup');
  await page.getByRole('link', { name: /Abrir enlace/ }).click();
  await (await ventana).close();
  await expect(marcar(page)).toBeEnabled();
  await marcar(page).click();
  await expect(marcaCompletada(page)).toBeVisible();
});

Cuando(exacto('Abre la lección de video'), async ({ page, mundo }) => {
  await abrir(page, mundo, 2, 'Rutas de evacuación');
  await videoListo(page);
});

Entonces(
  exacto('La presentación se completa al mostrar la última diapositiva'),
  async ({ mundo }) => {
    expect(mundo.penultima).toBe('en_curso');
    expect(await estadoProgreso(mundo, 0)).toBe('completada');
  },
);

Entonces(exacto('El botón está deshabilitado hasta abrir el enlace'), ({ mundo }) => {
  expect(mundo.deshabilitado).toBe(true);
});

Entonces(exacto('Al pulsarlo, la lección de enlace queda completada'), async ({ mundo }) => {
  const p = await progreso(mundo, 1);
  expect(p?.estado).toBe('completada');
  // Decisión #18: completada_en registra cuándo abrió el enlace.
  expect(p?.completada_en).not.toBeNull();
});

Entonces(exacto('La lección de video no muestra ese botón'), async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Rutas de evacuación' })).toBeVisible();
  await expect(marcar(page)).toHaveCount(0);
});

// ── CP-PRO-10 · Retomar un SCORM y no contar su puntaje (RN-CUR-10) ───────────

const TITULOS_SCORM = ['Uso de extintores (SCORM 1.2)', 'Plan de emergencia (SCORM 2004)'];
const marcoScorm = (page: Page) => page.frameLocator('iframe[title^="Contenido SCORM"]');

Dado(
  exacto('una lección con un paquete SCORM 1.2 y otra con uno 2004'),
  async ({ page, mundo }) => {
    await cursoDeNorma(mundo, 2, 'Respuesta ante emergencias');
    const empresa = leer(mundo, 'empresa');
    for (const [i, version] of (['1.2', '2004'] as const).entries()) {
      const paquete = await crearScorm(empresa, version);
      await convertirLeccion(leccion(mundo, i), {
        tipo: 'scorm',
        titulo: TITULOS_SCORM[i],
        recurso_id: paquete.recurso,
      });
    }
    await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  },
);

const ejecucion = (mundo: Mundo, i: number) =>
  bd().scormEjecucion.findFirst({
    where: { matricula_id: leer(mundo, 'matricula'), leccion_id: leccion(mundo, i) },
  });

Cuando(exacto('Avanza a la mitad del paquete y cierra'), async ({ page, mundo }) => {
  for (const [i, titulo] of TITULOS_SCORM.entries()) {
    await abrir(page, mundo, i, titulo);
    const marco = marcoScorm(page);
    await expect(marco.getByText('Inicio del paquete')).toBeVisible();
    await marco.getByRole('button', { name: 'Avanzar a la mitad' }).click();
    await expect(marco.getByText('Guardado en: mitad')).toBeVisible();
    await expect.poll(async () => (await ejecucion(mundo, i))?.lesson_location).toBe('mitad');
    // Cierra: vuelve al detalle del curso.
    await page.getByRole('link', { name: '← Detalle del curso' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${leer(mundo, 'curso').id}$`));
  }
});

Cuando(exacto('Lo abre otra vez'), async ({ page, mundo }) => {
  mundo.retomados = [];
  for (const [i, titulo] of TITULOS_SCORM.entries()) {
    await abrir(page, mundo, i, titulo);
    const estado = marcoScorm(page).locator('#estado');
    await expect(estado).not.toHaveText('Cargando…');
    leer(mundo, 'retomados').push((await estado.textContent()) ?? '');
  }
});

Cuando(exacto('Lo termina con un puntaje interno de 100'), async ({ page, mundo }) => {
  for (const [i, titulo] of TITULOS_SCORM.entries()) {
    await abrir(page, mundo, i, titulo);
    const marco = marcoScorm(page);
    await marco.getByRole('button', { name: 'Terminar con 100' }).click();
    await expect(marco.getByText('Paquete terminado')).toBeVisible();
    await expect(marcaCompletada(page)).toBeVisible();
  }
});

Entonces(exacto('Continúa donde lo dejó'), ({ mundo }) => {
  expect(mundo.retomados).toEqual(['Retomado en: mitad', 'Retomado en: mitad']);
});

Entonces(exacto('La lección se completa según cmi.completion_status'), async ({ mundo }) => {
  for (const i of [0, 1]) {
    expect((await ejecucion(mundo, i))?.completion_status).toBe('completed');
    expect(await estadoProgreso(mundo, i)).toBe('completada');
  }
});

Entonces(exacto('El puntaje queda guardado y no cambia la nota del curso'), async ({ mundo }) => {
  for (const i of [0, 1]) {
    expect(Number((await ejecucion(mundo, i))?.score_raw)).toBe(100);
  }
  const m = await bd().matricula.findUniqueOrThrow({ where: { id: leer(mundo, 'matricula') } });
  expect(m.nota_final).toBeNull();
  expect(await bd().intento.count({ where: { matricula_id: m.id } })).toBe(0);
});

// ── CP-PRO-13 · Subtítulos en quechua (decisión #47) ─────────────────────────

const TITULOS_VIDEO = ['Uso del casco', 'Uso de guantes'];

Dado(
  exacto('una lección de video con subtítulos en español y quechua, y otra solo en español'),
  async ({ page, mundo }) => {
    await cursoDeNorma(mundo, 2, 'Equipos de protección personal');
    const empresa = leer(mundo, 'empresa');
    for (const [i, titulo] of TITULOS_VIDEO.entries()) {
      const v = await crearVideo(empresa, `epp-${i + 1}.wav`, 12);
      await crearSubtitulo(v, 'es', 'Revisa el casco antes de usarlo.');
      if (i === 0) await crearSubtitulo(v, 'qu', 'Cascota qhaway manaraq churakuspa.');
      await convertirLeccion(leccion(mundo, i), { tipo: 'video', titulo, recurso_id: v.id });
    }
    await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  },
);

const subtitulos = (page: Page) => page.getByRole('combobox', { name: 'Subtítulos' });

Cuando(exacto('Abre el menú de subtítulos en las dos lecciones'), async ({ page, mundo }) => {
  mundo.opciones = [];
  for (const [i, titulo] of TITULOS_VIDEO.entries()) {
    await abrir(page, mundo, i, titulo);
    await expect(subtitulos(page)).toBeVisible();
    // Abren en español en todos los cursos (T-165).
    await expect(subtitulos(page)).toHaveValue('es');
    leer(mundo, 'opciones').push(await subtitulos(page).locator('option').allTextContents());
  }
});

Entonces(exacto('La primera ofrece español y quechua'), ({ mundo }) => {
  expect(leer(mundo, 'opciones')[0]).toEqual(['Desactivados', 'Español', 'Quechua']);
});

Entonces(exacto('La segunda ofrece solo español'), ({ mundo }) => {
  expect(leer(mundo, 'opciones')[1]).toEqual(['Desactivados', 'Español']);
});

Entonces(exacto('Los textos de la pantalla siguen en español'), async ({ page, mundo }) => {
  await abrir(page, mundo, 0, TITULOS_VIDEO[0] ?? '');
  await subtitulos(page).selectOption({ label: 'Quechua' });
  // El texto se lee sobre el video, no basta con que la pista esté elegida (T-153 #589).
  await expect(page.getByTestId('subtitulo')).toBeVisible();
  await expect(page.getByTestId('subtitulo')).toHaveText('Cascota qhaway manaraq churakuspa.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-PE');
  await expect(page.getByRole('group', { name: 'Velocidad' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis notas' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Materiales de la lección' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Siguiente →' })).toBeVisible();
});
