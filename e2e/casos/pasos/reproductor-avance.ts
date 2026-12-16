/**
 * Pasos de cursos-y-progreso.feature para el avance en el reproductor (HU-T05, #65; T-53 #372):
 * CP-PRO-18, CP-PRO-19 y CP-PRO-20. Los demás casos del reproductor están en reproductor.ts.
 * Los videos son WAV generados en datos-reproductor.ts, igual que allí.
 */
import { expect, type Page } from '@playwright/test';
import { api, type RespuestaApi, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import { convertirLeccion, crearRecurso, crearVideo, pdf } from '../datos-reproductor.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Foto {
  estado: string | null;
  avance: number;
  botonMarcar: number;
}

interface Estado {
  empresa: string;
  norma: string;
  juan: string;
  curso: CursoE2e;
  matricula: string;
  respuestas: Record<string, RespuestaApi>;
  /** CP-PRO-18: lo guardado tras volver la conexión, tras cerrar y el punto al reabrir. */
  alVolver: { posicion: number; pct: number };
  alCerrar: { posicion: number; pct: number };
  reanudado: number;
  /** CP-PRO-19: estado de la lección y avance del curso en cada momento. */
  fotos: Record<string, Foto>;
  /** CP-PRO-20: hora de la consulta de Norma (segundos). */
  pedidoEn: number;
}

const leer = <K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] => {
  const valor = mundo[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor as Estado[K];
};

const respuesta = (mundo: Mundo, clave: string): RespuestaApi => {
  const r = leer(mundo, 'respuestas')[clave];
  if (r === undefined) throw new Error(`Falta la respuesta «${clave}».`);
  return r;
};

const leccion = (mundo: Mundo, i: number): string => {
  const id = leer(mundo, 'curso').lecciones[i];
  if (id === undefined) throw new Error(`El curso no tiene la lección ${i + 1}.`);
  return id;
};

const rutaLeccion = (mundo: Mundo, i: number) =>
  `/cursos/${leer(mundo, 'curso').id}/lecciones/${leccion(mundo, i)}`;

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

/** Empresa Andina y Norma matriculada (en_curso) en un curso de `lecciones` lecciones de texto. */
async function cursoDeNorma(mundo: Mundo, lecciones: number, titulo: string): Promise<void> {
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
  Object.assign(mundo, { empresa: andina.empresa, norma, curso, matricula, respuestas: {} });
}

const progreso = (mundo: Mundo, i: number) =>
  bd().progresoLeccion.findFirst({
    where: { matricula_id: leer(mundo, 'matricula'), leccion_id: leccion(mundo, i) },
  });

const avanceCurso = async (mundo: Mundo) =>
  Number(
    (await bd().matricula.findUniqueOrThrow({ where: { id: leer(mundo, 'matricula') } }))
      .avance_pct,
  );

const video = (page: Page) => page.locator('video');
const tiempo = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => v.currentTime);

async function videoListo(page: Page): Promise<void> {
  await expect
    .poll(() => video(page).evaluate((v: HTMLVideoElement) => v.readyState))
    .toBeGreaterThan(0);
}

const marcaCompletada = (page: Page) => page.getByText(/^✓\s*Completada$/);

// ── CP-PRO-18 · El avance guardado no retrocede (RN-PRO-06) ──────────────────

/** El reproductor guarda la posición y el % visto de un video de 600 s. */
const guardar = async (mundo: Mundo, posicion_seg: number) =>
  api('PUT', `/matriculas/${leer(mundo, 'matricula')}/lecciones/${leccion(mundo, 0)}/progreso`, {
    token: await tokenDe(leer(mundo, 'norma')),
    cuerpo: { posicion_seg, pct_visto: Math.round((posicion_seg / 600) * 10000) / 100 },
  });

Dado(
  exacto(
    'Norma en una lección de video de 10 minutos, en_curso, con el avance guardado en el segundo 300',
  ),
  async ({ mundo, $testInfo }) => {
    // Mira un minuto de video a 2× (el máximo de RN-PRO-04): unos 30 s reales.
    $testInfo.setTimeout($testInfo.timeout + 120_000);
    await cursoDeNorma(mundo, 2, 'Trabajo en altura');
    const v = await crearVideo(leer(mundo, 'empresa'), 'altura.wav', 600);
    await convertirLeccion(leccion(mundo, 0), {
      tipo: 'video',
      titulo: 'Línea de vida',
      recurso_id: v.id,
    });
    const r = await guardar(mundo, 300);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    expect(r.cuerpo).toMatchObject({ estado: 'en_curso', posicion_seg: 300, pct_visto: 50 });
  },
);

Cuando(
  exacto(
    'Mira hasta el segundo 360 y el reproductor guarda cada 10 segundos (PUT /v1/matriculas/{id}/lecciones/{leccionId}/progreso)',
  ),
  async ({ mundo }) => {
    for (let s = 310; s <= 360; s += 10) {
      const r = await guardar(mundo, s);
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
      leer(mundo, 'respuestas').ultimo = r;
    }
  },
);

Cuando(exacto('Llega tarde un guardado anterior con el segundo 120'), async ({ mundo }) => {
  leer(mundo, 'respuestas').tardio = await guardar(mundo, 120);
});

Cuando(exacto('Se repite el último guardado'), async ({ mundo }) => {
  mundo.antesDeRepetir = await avanceCurso(mundo);
  leer(mundo, 'respuestas').repetido = await guardar(mundo, 360);
});

Cuando(
  exacto('Se corta la conexión, mira hasta el segundo 420 y vuelve la conexión'),
  async ({ page, mundo }) => {
    await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
    await page.goto(rutaLeccion(mundo, 0));
    await videoListo(page);
    // Retoma en el segundo 360 (lo guardado).
    await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(359);
    await video(page).evaluate((x: HTMLVideoElement) => {
      x.muted = true;
      x.playbackRate = 2;
      // Si el reproductor pausa justo después (p. ej. al guardar), play() se rechaza con AbortError:
      // no se espera esa promesa; el poll de abajo comprueba que el video avanza (CP-PRO-18).
      void x.play().catch(() => undefined);
    });
    // Con el video ya en el navegador se corta la señal: lo que mira queda pendiente.
    await expect
      .poll(() =>
        video(page).evaluate((x: HTMLVideoElement) =>
          x.buffered.length > 0 ? x.buffered.end(x.buffered.length - 1) : 0,
        ),
      )
      .toBeGreaterThanOrEqual(430);
    await page.context().setOffline(true);
    await expect.poll(() => tiempo(page), { timeout: 60_000 }).toBeGreaterThanOrEqual(421);
    await video(page).evaluate((x: HTMLVideoElement) => {
      x.pause();
    });
    await expect(
      page.getByText('Sin conexión: guardaremos tu avance cuando vuelva la señal.'),
    ).toBeVisible();
    expect((await progreso(mundo, 0))?.posicion_seg).toBeLessThan(420);
    await page.context().setOffline(false);
    await expect
      .poll(async () => (await progreso(mundo, 0))?.posicion_seg ?? 0)
      .toBeGreaterThanOrEqual(420);
    const p = await progreso(mundo, 0);
    mundo.alVolver = { posicion: p?.posicion_seg ?? 0, pct: Number(p?.pct_visto) };
  },
);

Cuando(exacto('Vuelve al segundo 60, reproduce y cierra la lección'), async ({ page, mundo }) => {
  // Tras un corte de más de ~30 s el navegador deja el video con error de red, a veces recién al
  // retroceder. El reproductor lo vuelve a cargar en el mismo segundo y sigue reproduciendo (T-68 #402).
  // Se retrocede con el video listo en el segundo 420.
  await expect
    .poll(() =>
      video(page).evaluate(
        (x: HTMLVideoElement) => x.error === null && x.readyState > 0 && x.currentTime >= 419,
      ),
    )
    .toBe(true);
  await video(page).evaluate((x: HTMLVideoElement) => {
    x.currentTime = 60;
    void x.play().catch(() => undefined);
  });
  await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThan(62);
  await page.getByRole('link', { name: '← Detalle del curso' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/cursos/${leer(mundo, 'curso').id}$`));
  // Al cerrar se envía el último guardado («al salir»): se da un momento para que llegue.
  await page.waitForTimeout(1_000);
  const p = await progreso(mundo, 0);
  mundo.alCerrar = { posicion: p?.posicion_seg ?? 0, pct: Number(p?.pct_visto) };
});

Cuando(exacto('Abre otra vez la lección'), async ({ page, mundo }) => {
  await page.goto(rutaLeccion(mundo, 0));
  await videoListo(page);
  const maximo = leer(mundo, 'alVolver').posicion;
  await expect.poll(() => tiempo(page), { timeout: 20_000 }).toBeGreaterThanOrEqual(maximo - 1);
  mundo.reanudado = await tiempo(page);
});

Entonces(exacto('El guardado tardío no baja el avance'), ({ mundo }) => {
  const r = respuesta(mundo, 'tardio');
  expect(r.estado).toBe(200);
  expect(r.cuerpo).toMatchObject({ posicion_seg: 360, pct_visto: 60 });
});

Entonces(exacto('El guardado repetido no cambia nada'), ({ mundo }) => {
  const r = respuesta(mundo, 'repetido');
  const ultimo = respuesta(mundo, 'ultimo');
  expect(r.estado).toBe(200);
  expect(r.cuerpo).toMatchObject({
    estado: ultimo.cuerpo.estado,
    posicion_seg: 360,
    pct_visto: 60,
  });
  const avance = (x: RespuestaApi) => (x.cuerpo.matricula as { avance_pct: number }).avance_pct;
  expect(avance(r)).toBe(avance(ultimo));
  expect(mundo.antesDeRepetir).toBe(avance(ultimo));
});

Entonces(exacto('Al volver la conexión el avance llega al segundo 420'), ({ mundo }) => {
  const v = leer(mundo, 'alVolver');
  expect(v.posicion).toBeGreaterThanOrEqual(420);
  expect(v.pct).toBeGreaterThanOrEqual(70);
});

Entonces(exacto('Retroceder no baja el porcentaje visto'), ({ mundo }) => {
  const v = leer(mundo, 'alVolver');
  const c = leer(mundo, 'alCerrar');
  expect(c.pct).toBeGreaterThanOrEqual(v.pct);
  expect(c.posicion).toBeGreaterThanOrEqual(v.posicion);
});

Entonces(exacto('La lección se reanuda en el segundo 420'), ({ mundo }) => {
  const r = leer(mundo, 'reanudado');
  expect(r).toBeGreaterThanOrEqual(419);
  expect(r).toBeGreaterThanOrEqual(leer(mundo, 'alCerrar').posicion - 1);
});

Entonces(
  exacto('El selector de velocidad ofrece de 0.75× a 2× y nada fuera de ese rango'),
  async ({ page }) => {
    const velocidad = page.getByRole('group', { name: 'Velocidad' });
    await expect(velocidad.getByRole('radio')).toHaveCount(5);
    for (const v of ['0.75×', '1×', '1.25×', '1.5×', '2×']) {
      await expect(velocidad.getByRole('radio', { name: v, exact: true })).toBeAttached();
    }
    // Una velocidad fuera del rango se corrige al máximo permitido (RN-PRO-04).
    await video(page).evaluate((x: HTMLVideoElement) => {
      x.playbackRate = 3;
    });
    await expect.poll(() => video(page).evaluate((x: HTMLVideoElement) => x.playbackRate)).toBe(2);
    expect(await sinDesborde(page)).toBe(true);
  },
);

// ── CP-PRO-19 · PDF y texto se completan al llegar al final (RN-PRO-02) ──────

Dado(
  exacto('un curso de 10 lecciones con una lección PDF de 12 páginas y una lección de texto largo'),
  async ({ mundo }) => {
    await cursoDeNorma(mundo, 10, 'Orden y limpieza');
    const reglamento = await crearRecurso({
      empresa: leer(mundo, 'empresa'),
      tipo: 'pdf',
      mime: 'application/pdf',
      nombre: 'reglamento.pdf',
      contenido: pdf(12, 'Reglamento interno'),
    });
    await convertirLeccion(leccion(mundo, 0), {
      tipo: 'pdf',
      titulo: 'Reglamento interno de SST',
      recurso_id: reglamento.id,
    });
    const parrafos = Array.from(
      { length: 60 },
      (_, i) => `<p>Paso ${i + 1}: mantén el área de trabajo ordenada y libre de obstáculos.</p>`,
    ).join('');
    await convertirLeccion(leccion(mundo, 1), {
      tipo: 'texto',
      titulo: 'Las 5S en planta',
      contenido_texto: parrafos,
    });
    mundo.fotos = {};
  },
);

/** Estado de la lección `i`, avance del curso y si se ofrece «Marcar como completada». */
async function foto(page: Page, mundo: Mundo, clave: string, i: number): Promise<void> {
  leer(mundo, 'fotos')[clave] = {
    estado: (await progreso(mundo, i))?.estado ?? null,
    avance: await avanceCurso(mundo),
    botonMarcar: await page.getByRole('button', { name: 'Marcar como completada' }).count(),
  };
}

Cuando(exacto('Abre el PDF y llega a la página 11'), async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, leer(mundo, 'norma'));
  await page.goto(rutaLeccion(mundo, 0));
  await expect(page.getByText('Página 1 de 12', { exact: true })).toBeVisible();
  const siguiente = page.getByRole('button', { name: 'Página siguiente →' });
  for (let n = 2; n <= 11; n += 1) {
    await siguiente.click();
    await expect(page.getByText(`Página ${n} de 12`, { exact: true })).toBeVisible();
  }
  await expect(page.getByText('Avance guardado')).toBeVisible();
  await foto(page, mundo, 'pagina11', 0);
});

Cuando(exacto('Llega a la página 12'), async ({ page, mundo }) => {
  await page.getByRole('button', { name: 'Página siguiente →' }).click();
  await expect(page.getByText('Página 12 de 12', { exact: true })).toBeVisible();
  await expect(marcaCompletada(page)).toBeVisible();
  await expect.poll(async () => (await progreso(mundo, 0))?.estado).toBe('completada');
  await foto(page, mundo, 'pagina12', 0);
  expect(await sinDesborde(page)).toBe(true);
});

Cuando(exacto('Abre la lección de texto y se desplaza hasta el final'), async ({ page, mundo }) => {
  await page.getByRole('link', { name: 'Siguiente →' }).click();
  await expect(page.getByRole('heading', { name: 'Las 5S en planta', level: 2 })).toBeVisible();
  await expect(page.getByText('Avance guardado')).toBeVisible();
  await expect(marcaCompletada(page)).toHaveCount(0);
  await foto(page, mundo, 'textoAlAbrir', 1);
  await page.getByText('Paso 60:').scrollIntoViewIfNeeded();
  await expect(marcaCompletada(page)).toBeVisible();
  await expect.poll(async () => (await progreso(mundo, 1))?.estado).toBe('completada');
  await foto(page, mundo, 'textoAlFinal', 1);
  expect(await sinDesborde(page)).toBe(true);
});

const fotoDe = (mundo: Mundo, clave: string): Foto => {
  const f = leer(mundo, 'fotos')[clave];
  if (f === undefined) throw new Error(`Falta el momento «${clave}».`);
  return f;
};

Entonces(exacto('En la página 11 la lección sigue pendiente'), ({ mundo }) => {
  // Abrirla la deja en_curso (08); no se completa antes de la última página.
  expect(fotoDe(mundo, 'pagina11')).toMatchObject({ estado: 'en_curso', avance: 0 });
});

Entonces(exacto('En la página 12 queda completada y avance_pct sube 10 puntos'), ({ mundo }) => {
  const antes = fotoDe(mundo, 'pagina11');
  const despues = fotoDe(mundo, 'pagina12');
  expect(despues.estado).toBe('completada');
  expect(despues.avance - antes.avance).toBe(10);
});

Entonces(exacto('La lección de texto queda completada al llegar al final'), ({ mundo }) => {
  expect(fotoDe(mundo, 'textoAlAbrir').estado).toBe('en_curso');
  expect(fotoDe(mundo, 'textoAlFinal')).toMatchObject({ estado: 'completada', avance: 20 });
});

Entonces(exacto('Ninguna de las dos muestra «Marcar como completada»'), ({ mundo }) => {
  for (const clave of ['pagina11', 'pagina12', 'textoAlAbrir', 'textoAlFinal']) {
    expect(fotoDe(mundo, clave).botonMarcar, clave).toBe(0);
  }
});

// ── CP-PRO-20 · Solo quien está matriculado abre las lecciones (RN-SEG-08) ───

Dado(
  exacto('Norma matriculada en SST y Juan, de la misma empresa, sin matrícula en SST'),
  async ({ mundo }) => {
    await cursoDeNorma(mundo, 2, 'SST');
    const v = await crearVideo(leer(mundo, 'empresa'), 'induccion.wav', 12);
    await convertirLeccion(leccion(mundo, 0), { tipo: 'video', recurso_id: v.id });
    mundo.juan = await trabajador(leer(mundo, 'empresa'), 'Juan', 'Pérez');
    mundo.avanceAntes = await avanceCurso(mundo);
  },
);

Cuando(
  exacto('Juan pide una lección de SST (GET /v1/lecciones/{id}/reproducir)'),
  async ({ mundo }) => {
    leer(mundo, 'respuestas').abrir = await api(
      'GET',
      `/lecciones/${leccion(mundo, 0)}/reproducir`,
      { token: await tokenDe(leer(mundo, 'juan')) },
    );
  },
);

Cuando(exacto('Juan guarda progreso en la matrícula de Norma'), async ({ mundo }) => {
  leer(mundo, 'respuestas').guardar = await api(
    'PUT',
    `/matriculas/${leer(mundo, 'matricula')}/lecciones/${leccion(mundo, 0)}/progreso`,
    { token: await tokenDe(leer(mundo, 'juan')), cuerpo: { posicion_seg: 11, pct_visto: 95 } },
  );
});

Cuando(exacto('Norma pide la misma lección'), async ({ mundo }) => {
  const token = await tokenDe(leer(mundo, 'norma'));
  mundo.pedidoEn = Math.floor(Date.now() / 1000);
  leer(mundo, 'respuestas').norma = await api('GET', `/lecciones/${leccion(mundo, 0)}/reproducir`, {
    token,
  });
});

Entonces(exacto('Las dos llamadas de Juan responden 404 NO_ENCONTRADO'), ({ mundo }) => {
  for (const clave of ['abrir', 'guardar']) {
    const r = respuesta(mundo, clave);
    expect(r.estado, clave).toBe(404);
    expect(r.cuerpo).toEqual({
      error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
    });
  }
});

Entonces(exacto('El avance de Norma no cambia'), async ({ mundo }) => {
  expect(await progreso(mundo, 0)).toBeNull();
  expect(await avanceCurso(mundo)).toBe(mundo.avanceAntes);
});

Entonces(exacto('Norma recibe la URL firmada, que vence a los 15 minutos'), ({ mundo }) => {
  const r = respuesta(mundo, 'norma');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const url = new URL((r.cuerpo.video as { url: string }).url);
  const expira = Number(url.searchParams.get('expira'));
  const antes = leer(mundo, 'pedidoEn');
  expect(expira - antes).toBeGreaterThanOrEqual(15 * 60 - 5);
  expect(expira - antes).toBeLessThanOrEqual(15 * 60 + 5);
});
