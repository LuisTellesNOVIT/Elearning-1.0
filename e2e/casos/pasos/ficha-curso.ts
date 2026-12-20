/**
 * CP-CUR-19 y CP-CUR-20 (T-80 #435; P-178 #433, puntos 2 y 12): la «Ficha del curso» del editor
 * (RN-CUR-11) y su vista en el detalle del trabajador, y el «Historial de versiones» de solo lectura.
 *
 * «La pantalla funciona en 360 px de ancho» es un paso compartido de reportes.ts: cada escenario deja
 * su revisión en `mundo.revisar360`.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

/** Mensajes de RN-CUR-11 (06-reglas-de-negocio-y-validacion.md). */
const MENSAJES_FICHA = {
  aprendizajes: 'Escribe hasta 8 puntos en «Lo que aprenderás».',
  habilidad: 'Cada habilidad admite hasta 40 caracteres.',
};

const INSTRUCTOR = 'Ing. Lucía Paredes';
const CARGO = 'Instructora · Especialista SST';
const APRENDIZAJES = ['Inspeccionar el arnés antes de cada uso', 'Instalar una línea de vida'];
const HABILIDADES = ['Trabajo en altura', 'Rescate'];

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Tarjeta (`section.fs-tarjeta`) con ese título. */
const tarjeta = (page: Page, titulo: string): Locator =>
  page.locator('section.fs-tarjeta', { has: page.getByRole('heading', { name: titulo }) });

async function abrirEditor(page: Page, admin: string, curso: string): Promise<void> {
  await iniciarSesionEnNavegador(page, admin);
  await page.goto(`/admin/cursos/${curso}`);
  await expect(page.getByRole('heading', { name: 'Ficha del curso' })).toBeVisible({
    timeout: 20_000,
  });
}

// ── CP-CUR-19 · Ficha del curso ─────────────────────────────────────────────

interface EscenarioFicha {
  maria: string;
  trabajador: string;
  altura: CursoE2e;
  confinados: CursoE2e;
  categoria: string;
  vio: {
    errores?: { aprendizajes: string; habilidad: string };
    detalle?: {
      instructor: boolean;
      iniciales: string;
      cargo: boolean;
      aprendizajes: string[];
      habilidades: string[];
      videoAntes: number;
      videoDespues: string | null;
    };
    confinados?: { instructor: number; aprende: number; habilidades: number; video: number };
  };
}

const ficha = (mundo: Mundo): EscenarioFicha => {
  const e = mundo.fichaCurso as EscenarioFicha | undefined;
  if (e === undefined) throw new Error('El escenario de CP-CUR-19 no preparó sus datos.');
  return e;
};

Dado(
  exacto(
    'el curso publicado «Trabajos en altura» de Empresa Andina, con un trabajador matriculado, y «Espacios confinados», un curso sin ficha en el que también está matriculado',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const categoria = await crearCategoria(`Seguridad ${String(Date.now())}`);
    const altura = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 2,
    });
    const confinados = await crearCurso({
      titulo: 'Espacios confinados',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 1,
    });
    const trabajador = await crearUsuario(andina.empresa, {
      nombres: 'Carlos',
      paterno: 'Huamán',
      email: correoUnico('carlos'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'trabajador' }],
    });
    for (const curso of [altura, confinados]) {
      await crearMatricula({
        empresa: andina.empresa,
        usuario: trabajador,
        curso: curso.id,
        estado: 'en_curso',
      });
    }
    const e: EscenarioFicha = {
      maria: andina.maria,
      trabajador,
      altura,
      confinados,
      categoria: categoria.nombre,
      vio: {},
    };
    mundo.fichaCurso = e;
    mundo.revisar360 = async (page: Page) => {
      const antes = page.viewportSize();
      await page.setViewportSize({ width: 360, height: 740 });
      try {
        await page.goto(`/cursos/${altura.id}`);
        await expect(page.getByRole('heading', { name: 'Lo que aprenderás' })).toBeVisible({
          timeout: 20_000,
        });
        await expect(page.getByRole('button', { name: 'Ver presentación' })).toBeVisible();
        // La marca del video no tapa la categoría, aunque su nombre sea largo.
        const categoria = await page.getByText(e.categoria, { exact: true }).boundingBox();
        const marca = await page.getByText('🎬 Video de presentación').boundingBox();
        if (categoria === null || marca === null) throw new Error('Faltan las marcas de portada.');
        const separadas =
          marca.y >= categoria.y + categoria.height || marca.x >= categoria.x + categoria.width;
        expect(separadas).toBe(true);
        expect(await sinDesborde(page)).toBe(true);
        await abrirEditor(page, e.maria, altura.id);
        expect(await sinDesborde(page)).toBe(true);
      } finally {
        if (antes) await page.setViewportSize(antes);
      }
    };
  },
);

Cuando(
  exacto(
    'La admin de Andina guarda en «Ficha del curso» el instructor «Ing. Lucía Paredes», su cargo, 2 puntos de «Lo que aprenderás» y 2 habilidades',
  ),
  async ({ page, mundo }) => {
    const e = ficha(mundo);
    await abrirEditor(page, e.maria, e.altura.id);
    const t = tarjeta(page, 'Ficha del curso');
    await t.getByLabel('Instructor', { exact: true }).fill(INSTRUCTOR);
    await t.getByLabel('Cargo o especialidad del instructor').fill(CARGO);
    await t.getByLabel('Lo que aprenderás').fill(APRENDIZAJES.join('\n'));
    await t.getByLabel('Habilidades que ganarás').fill(HABILIDADES.join(', '));
    await t.getByRole('button', { name: 'Guardar ficha' }).click();
    await expect(page.getByText('Guardamos la ficha del curso.')).toBeVisible({ timeout: 20_000 });
  },
);

Cuando(
  exacto('Intenta guardar 9 puntos en «Lo que aprenderás» y una habilidad de 41 caracteres'),
  async ({ page, mundo }) => {
    const e = ficha(mundo);
    const t = tarjeta(page, 'Ficha del curso');
    const nueve = Array.from({ length: 9 }, (_, i) => `Punto ${String(i + 1)}`);
    await t.getByLabel('Lo que aprenderás').fill(nueve.join('\n'));
    await t.getByRole('button', { name: 'Guardar ficha' }).click();
    const errorAprendizajes = t.getByText(MENSAJES_FICHA.aprendizajes, { exact: true });
    await expect(errorAprendizajes).toBeVisible({ timeout: 20_000 });

    await t.getByLabel('Lo que aprenderás').fill(APRENDIZAJES.join('\n'));
    await t.getByLabel('Habilidades que ganarás').fill(`Rescate, ${'h'.repeat(41)}`);
    await t.getByRole('button', { name: 'Guardar ficha' }).click();
    const errorHabilidad = t.getByText(MENSAJES_FICHA.habilidad, { exact: true });
    await expect(errorHabilidad).toBeVisible({ timeout: 20_000 });
    e.vio.errores = {
      aprendizajes: MENSAJES_FICHA.aprendizajes,
      habilidad: (await errorHabilidad.textContent()) ?? '',
    };
    // Vuelve a lo guardado: las habilidades válidas.
    await t.getByLabel('Habilidades que ganarás').fill(HABILIDADES.join(', '));
  },
);

Cuando(exacto('Sube el video de presentación del curso'), async ({ page }) => {
  const t = tarjeta(page, 'Ficha del curso');
  await t.locator('input[type="file"]').setInputFiles({
    name: 'presentacion-altura.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('....ftypisom video de presentación'),
  });
  await expect(page.getByText('Guardamos el video de presentación.')).toBeVisible({
    timeout: 20_000,
  });
  await expect(t.getByText('presentacion-altura.mp4')).toBeVisible();
});

Cuando(
  exacto('El trabajador abre el detalle de «Trabajos en altura» y pulsa «Ver presentación»'),
  async ({ page, mundo }) => {
    const e = ficha(mundo);
    await iniciarSesionEnNavegador(page, e.trabajador);
    await page.goto(`/cursos/${e.altura.id}`);
    await expect(page.getByText(INSTRUCTOR, { exact: true })).toBeVisible({ timeout: 20_000 });
    const aprende = tarjeta(page, 'Lo que aprenderás');
    const boton = page.getByRole('button', { name: 'Ver presentación' });
    await expect(boton).toBeVisible();
    const videoAntes = await page.locator('video').count();
    await boton.click();
    const video = page.getByLabel('Video de presentación de Trabajos en altura');
    await expect(video).toBeVisible();
    e.vio.detalle = {
      instructor: true,
      iniciales:
        (await page
          .locator('section[aria-labelledby="titulo-curso"] .fs-avatar')
          .first()
          .textContent()) ?? '',
      cargo: (await page.getByText(CARGO, { exact: true }).count()) === 1,
      aprendizajes: (await aprende.locator('ul').first().locator('li').allTextContents()).map((t) =>
        t.replace('✓', '').trim(),
      ),
      habilidades: await page
        .getByRole('list', { name: 'Habilidades que ganarás' })
        .locator('li')
        .allTextContents(),
      videoAntes,
      videoDespues: await video.getAttribute('src'),
    };
  },
);

Cuando(exacto('Abre el detalle de «Espacios confinados»'), async ({ page, mundo }) => {
  const e = ficha(mundo);
  await page.goto(`/cursos/${e.confinados.id}`);
  await expect(page.getByRole('heading', { name: 'Espacios confinados', level: 2 })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('heading', { name: 'Programa del curso' })).toBeVisible();
  e.vio.confinados = {
    instructor: await page.locator('section[aria-labelledby="titulo-curso"] .fs-avatar').count(),
    aprende: await page.getByRole('heading', { name: 'Lo que aprenderás' }).count(),
    habilidades: await page.getByRole('heading', { name: 'Habilidades que ganarás' }).count(),
    video:
      (await page.getByRole('button', { name: 'Ver presentación' }).count()) +
      (await page.getByText('🎬 Video de presentación').count()),
  };
});

Entonces(exacto('La ficha se guarda y el curso sigue en la misma versión'), async ({ mundo }) => {
  const e = ficha(mundo);
  const curso = await bd().curso.findUniqueOrThrow({
    where: { id: e.altura.id },
    select: {
      version: true,
      instructor_nombre: true,
      instructor_cargo: true,
      aprendizajes: true,
      habilidades: true,
      video_presentacion_recurso_id: true,
    },
  });
  expect(curso).toMatchObject({
    version: 1,
    instructor_nombre: INSTRUCTOR,
    instructor_cargo: CARGO,
    aprendizajes: APRENDIZAJES,
    habilidades: HABILIDADES,
  });
  expect(curso.video_presentacion_recurso_id).not.toBeNull();
});

Entonces(
  exacto(
    'Los 9 puntos responden «Escribe hasta 8 puntos en «Lo que aprenderás».» y la habilidad larga «Cada habilidad admite hasta 40 caracteres.»',
  ),
  ({ mundo }) => {
    expect(ficha(mundo).vio.errores).toEqual({
      aprendizajes: 'Escribe hasta 8 puntos en «Lo que aprenderás».',
      habilidad: 'Cada habilidad admite hasta 40 caracteres.',
    });
  },
);

Entonces(
  exacto(
    'El detalle muestra al instructor con sus iniciales y su cargo, «Lo que aprenderás» y «Habilidades que ganarás»',
  ),
  ({ mundo }) => {
    expect(ficha(mundo).vio.detalle).toMatchObject({
      instructor: true,
      iniciales: 'LP',
      cargo: true,
      aprendizajes: APRENDIZAJES,
      habilidades: HABILIDADES,
    });
  },
);

Entonces(
  exacto('El video de presentación se pide solo al pulsar «Ver presentación»'),
  ({ mundo }) => {
    const d = ficha(mundo).vio.detalle;
    expect(d?.videoAntes).toBe(0);
    expect(d?.videoDespues).toBeTruthy();
  },
);

Entonces(
  exacto('«Espacios confinados» no muestra instructor, «Lo que aprenderás», habilidades ni video'),
  ({ mundo }) => {
    expect(ficha(mundo).vio.confinados).toEqual({
      instructor: 0,
      aprende: 0,
      habilidades: 0,
      video: 0,
    });
  },
);

// ── CP-CUR-20 · Historial de versiones ──────────────────────────────────────

interface EscenarioHistorial {
  maria: string;
  otraAdmin: string;
  curso: CursoE2e;
  modulo: string;
  vio: {
    versionTrasFicha?: number;
    versionTrasLeccion?: number;
    filas?: string[];
    botones?: (string | null)[];
    otraEmpresa?: { estado: number; codigo: unknown };
  };
}

const historial = (mundo: Mundo): EscenarioHistorial => {
  const e = mundo.historialVersiones as EscenarioHistorial | undefined;
  if (e === undefined) throw new Error('El escenario de CP-CUR-20 no preparó sus datos.');
  return e;
};

async function abrirHistorial(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Historial de versiones' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Historial de versiones' });
  await expect(dialogo.getByRole('list', { name: 'Versiones del curso' })).toBeVisible({
    timeout: 20_000,
  });
  return dialogo;
}

Dado(
  exacto(
    'el curso publicado «Trabajos en altura» de Empresa Andina en la versión 1 y la admin de otra empresa',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const otra = await crearAndina();
    const categoria = await crearCategoria(`Seguridad ${String(Date.now())}`);
    const curso = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 1,
    });
    const modulo = await bd().modulo.findFirstOrThrow({
      where: { curso_id: curso.id },
      select: { id: true },
    });
    const e: EscenarioHistorial = {
      maria: andina.maria,
      otraAdmin: otra.maria,
      curso,
      modulo: modulo.id,
      vio: {},
    };
    mundo.historialVersiones = e;
    mundo.revisar360 = async (page: Page) => {
      const antes = page.viewportSize();
      await page.setViewportSize({ width: 360, height: 740 });
      try {
        await page.goto(`/admin/cursos/${curso.id}`);
        await expect(page.getByRole('heading', { name: 'Ficha del curso' })).toBeVisible({
          timeout: 20_000,
        });
        expect(await sinDesborde(page)).toBe(true);
        const dialogo = await abrirHistorial(page);
        const caja = await dialogo.boundingBox();
        expect(caja?.width ?? 999).toBeLessThanOrEqual(360);
        expect(await sinDesborde(page)).toBe(true);
      } finally {
        if (antes) await page.setViewportSize(antes);
      }
    };
  },
);

Cuando(exacto('La admin de Andina cambia la ficha del curso'), async ({ mundo }) => {
  const e = historial(mundo);
  const r = await api('PATCH', `/cursos/${e.curso.id}`, {
    token: await tokenDe(e.maria),
    cuerpo: { instructor_nombre: INSTRUCTOR, habilidades: HABILIDADES },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  e.vio.versionTrasFicha = r.cuerpo.version as number;
});

Cuando(exacto('Agrega una lección al curso publicado'), async ({ mundo }) => {
  const e = historial(mundo);
  const r = await api('POST', `/modulos/${e.modulo}/lecciones`, {
    token: await tokenDe(e.maria),
    cuerpo: {
      titulo: 'Rescate en altura',
      tipo: 'texto',
      duracion_min: 10,
      contenido_texto: '<p>Plan de rescate antes de subir.</p>',
    },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  e.vio.versionTrasLeccion = r.cuerpo.version as number;
});

Cuando(exacto('Abre «Historial de versiones» en el editor'), async ({ page, mundo }) => {
  const e = historial(mundo);
  await abrirEditor(page, e.maria, e.curso.id);
  const dialogo = await abrirHistorial(page);
  e.vio.filas = await dialogo.getByRole('listitem').allTextContents();
  e.vio.botones = await Promise.all(
    (await dialogo.getByRole('button').all()).map((b) => b.getAttribute('aria-label')),
  );
  await dialogo.getByRole('button', { name: 'Cerrar' }).click();
});

Cuando(exacto('La admin de la otra empresa pide el historial de ese curso'), async ({ mundo }) => {
  const e = historial(mundo);
  const r = await api('GET', `/gestion/cursos/${e.curso.id}/versiones`, {
    token: await tokenDe(e.otraAdmin),
  });
  e.vio.otraEmpresa = {
    estado: r.estado,
    codigo: (r.cuerpo.error as { codigo?: string } | undefined)?.codigo,
  };
});

Entonces(exacto('Cambiar la ficha no crea versión'), ({ mundo }) => {
  const v = historial(mundo).vio;
  expect(v.versionTrasFicha).toBe(1);
  expect(v.versionTrasLeccion).toBe(2);
});

Entonces(
  exacto(
    'El historial lista la versión 2 como actual y la versión 1, cada una con su fecha y hora de Lima',
  ),
  async ({ mundo }) => {
    const e = historial(mundo);
    const lima = (d: Date) =>
      new Intl.DateTimeFormat('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'America/Lima',
      }).format(d);
    const cambio = await bd().registroAuditoria.findFirstOrThrow({
      where: { entidad_id: e.curso.id, accion: 'curso.version' },
      select: { creado_en: true },
    });
    // El curso se creó publicado en la base: la versión 1 lleva su fecha de publicación.
    const curso = await bd().curso.findUniqueOrThrow({
      where: { id: e.curso.id },
      select: { publicado_en: true },
    });
    expect(e.vio.filas).toEqual([
      `Versión 2 · actual${lima(cambio.creado_en)}`,
      `Versión 1${lima(curso.publicado_en ?? new Date(0))}`,
    ]);
  },
);

Entonces(
  exacto('La lista es de solo lectura: no ofrece volver a una versión anterior'),
  ({ mundo }) => {
    expect(historial(mundo).vio.botones).toEqual(['Cerrar']);
  },
);

Entonces(exacto('La otra empresa recibe 404 NO_ENCONTRADO'), ({ mundo }) => {
  expect(historial(mundo).vio.otraEmpresa).toEqual({ estado: 404, codigo: 'NO_ENCONTRADO' });
});
