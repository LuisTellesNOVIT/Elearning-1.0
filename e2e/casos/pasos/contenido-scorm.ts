/**
 * Pasos de T-49 · «Contenido SCORM» del admin (#340, P-161 #339) en cursos-y-progreso.feature:
 * CP-CUR-18 (@propuesto). Los paquetes se crean como dueño de las tablas, como los deja el editor
 * (HU-A03) y el procesamiento de T-19 (#184); la pantalla es de solo lectura.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, crearAndina } from '../datos.js';
import { iniciarSesionEnNavegador, tokenDe, URL_API } from '../datos-acceso.js';
import { crearCategoria, crearCurso } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature («», comas y paréntesis incluidos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MOTIVO = 'El ZIP no tiene imsmanifest.xml en la raíz.';

interface Fila {
  curso: string;
  leccion: string;
  version: string;
  tamano: string;
  subido: string;
  estado: string;
}

interface Estado {
  andina: Andina;
  otra: Andina;
  altura: { id: string; titulo: string };
  espacios: { id: string; titulo: string };
  ajeno: { id: string; titulo: string };
  leccionLista: string;
  filas?: Fila[];
  opcionesCurso?: string[];
  filtradas?: Fila[];
  botones?: string[];
  anchoMovil?: number;
  urlEditor?: string;
}

function estado(mundo: Mundo): Estado {
  if (mundo.altura === undefined) throw new Error('Falta el «Dado» de CP-CUR-18.');
  return mundo as unknown as Estado;
}

/** Lección SCORM con su ZIP y su paquete en el último módulo del curso. */
async function leccionScorm(d: {
  curso: string;
  empresa: string;
  orden: number;
  titulo: string;
  estado: 'listo' | 'error';
  bytes: number;
}): Promise<string> {
  const modulo = await bd().modulo.findFirstOrThrow({
    where: { curso_id: d.curso },
    orderBy: { orden: 'desc' },
  });
  const recurso = await bd().recurso.create({
    data: {
      empresa_id: d.empresa,
      tipo: 'scorm',
      s3_key: `scorm/${randomUUID()}.zip`,
      nombre: `${d.titulo}.zip`,
      mime: 'application/zip',
      bytes: BigInt(d.bytes),
    },
  });
  await bd().paqueteScorm.create({
    data: {
      recurso_id: recurso.id,
      version_scorm: 'v2004',
      punto_entrada: d.estado === 'listo' ? 'index.html' : '',
      estado: d.estado,
      error: d.estado === 'error' ? MOTIVO : null,
    },
  });
  return (
    await bd().leccion.create({
      data: {
        modulo_id: modulo.id,
        titulo: d.titulo,
        tipo: 'scorm',
        duracion_min: 15,
        orden: d.orden,
        recurso_id: recurso.id,
        permite_offline: false,
        hash_contenido: randomUUID().replaceAll('-', '').padEnd(64, '0'),
      },
    })
  ).id;
}

Dado(
  exacto(
    'el curso «Trabajos en altura» de Empresa Andina con un paquete SCORM 2004 listo y otro con error, y un curso de otra empresa con un paquete SCORM',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const otra = await crearAndina();
    const categoria = (await crearCategoria('Seguridad')).id;
    const sufijo = randomUUID().slice(0, 6);
    const curso = async (empresa: string, titulo: string) => {
      const c = await crearCurso({ titulo, categoria, empresa, lecciones: 1 });
      return { id: c.id, titulo: c.titulo };
    };
    const altura = await curso(andina.empresa, `Trabajos en altura ${sufijo}`);
    const leccionLista = await leccionScorm({
      curso: altura.id,
      empresa: andina.empresa,
      orden: 2,
      titulo: 'Simulación de rescate',
      estado: 'listo',
      bytes: 48 * 1024 * 1024,
    });
    await leccionScorm({
      curso: altura.id,
      empresa: andina.empresa,
      orden: 3,
      titulo: 'Arnés y línea de vida',
      estado: 'error',
      bytes: 3 * 1024 * 1024,
    });
    // Otro curso de Andina con SCORM, para que el filtro se note.
    const espacios = await curso(andina.empresa, `Espacios confinados ${sufijo}`);
    await leccionScorm({
      curso: espacios.id,
      empresa: andina.empresa,
      orden: 2,
      titulo: 'Medición de gases',
      estado: 'listo',
      bytes: 20 * 1024 * 1024,
    });
    const ajeno = await curso(otra.empresa, `Excavaciones ${sufijo}`);
    await leccionScorm({
      curso: ajeno.id,
      empresa: otra.empresa,
      orden: 2,
      titulo: 'Entibado de zanjas',
      estado: 'listo',
      bytes: 10 * 1024 * 1024,
    });
    Object.assign(mundo, { andina, otra, altura, espacios, ajeno, leccionLista });
  },
);

Cuando(exacto('La admin de Andina abre «Contenido SCORM»'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await iniciarSesionEnNavegador(page, e.andina.maria);
  await page.goto('/admin/scorm');
  await expect(page.getByRole('heading', { name: 'Contenido SCORM', level: 1 })).toBeVisible();
  // Desde el menú lateral también se llega: la opción ya no da 404.
  await expect(page.getByRole('link', { name: 'Contenido SCORM' }).first()).toBeVisible();
  const tabla = page.getByRole('table');
  await expect(tabla.getByRole('row')).toHaveCount(4); // cabecera + 3 paquetes de Andina
  e.filas = await leerFilas(page);
  e.opcionesCurso = await page
    .getByLabel('Curso', { exact: true })
    .locator('option')
    .allTextContents();
  e.botones = await page.getByRole('main').getByRole('button').allTextContents();
  // A 360 px la tabla pasa a una tarjeta por paquete, sin desborde horizontal.
  const antes = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole('link', { name: /^Abrir en el editor/ }).first()).toBeVisible();
  e.anchoMovil = await page.evaluate(() => document.documentElement.scrollWidth);
  if (antes) await page.setViewportSize(antes);
});

async function leerFilas(page: Page): Promise<Fila[]> {
  return page.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => {
      const celda = (n: string) =>
        (tr.querySelector(`td[data-etiqueta="${n}"]`)?.textContent ?? '').trim();
      return {
        curso: celda('Curso'),
        leccion: celda('Lección'),
        version: celda('Versión'),
        tamano: celda('Tamaño'),
        subido: celda('Subido'),
        estado: celda('Estado'),
      };
    }),
  );
}

Cuando(exacto('Filtra por el curso «Trabajos en altura»'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await page.getByLabel('Curso', { exact: true }).selectOption({ label: e.altura.titulo });
  await expect(page.locator('tbody tr')).toHaveCount(2);
  e.filtradas = await leerFilas(page);
});

Cuando(exacto('Elige «Abrir en el editor» en el paquete listo'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await page
    .getByRole('link', {
      name: `Abrir en el editor la lección Simulación de rescate de ${e.altura.titulo}`,
    })
    .click();
  await page.waitForURL(/\/admin\/cursos\/[^/?]+\?leccion=/);
  e.urlEditor = page.url();
});

Entonces(
  exacto(
    'Ve solo los paquetes de su empresa, con curso, lección, versión, tamaño, fecha de subida y estado',
  ),
  ({ mundo }) => {
    const e = estado(mundo);
    const filas = e.filas ?? [];
    expect(filas.map((f) => f.leccion.split('Módulo')[0])).toEqual([
      'Medición de gases',
      'Simulación de rescate',
      'Arnés y línea de vida',
    ]);
    expect(filas.every((f) => !f.curso.includes(e.ajeno.titulo))).toBe(true);
    const lista = filas[1];
    expect(lista?.curso).toContain(e.altura.titulo);
    expect(lista?.leccion).toContain('Módulo 1 · lección 2');
    expect(lista?.version).toContain('SCORM 2004');
    expect(lista?.tamano).toContain('48.0 MB');
    expect(lista?.subido).toMatch(/\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}/);
    expect(lista?.estado).toContain('Listo');
    // El filtro ofrece solo los cursos con SCORM de Andina.
    expect(e.opcionesCurso).toEqual(['Todos los cursos', e.espacios.titulo, e.altura.titulo]);
    expect((e.filtradas ?? []).every((f) => f.curso.includes(e.altura.titulo))).toBe(true);
  },
);

Entonces(
  exacto('El paquete con error muestra «Con error» y su motivo, sin versión'),
  ({ mundo }) => {
    const e = estado(mundo);
    const conError = (e.filtradas ?? []).find((f) => f.leccion.startsWith('Arnés y línea de vida'));
    expect(conError?.estado).toContain('Con error');
    expect(conError?.estado).toContain(MOTIVO);
    expect(conError?.version).toContain('—');
  },
);

Entonces(
  exacto('Pedir los paquetes del curso de la otra empresa responde 404 NO_ENCONTRADO'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = await fetch(`${URL_API}/v1/gestion/scorm?curso_id=${e.ajeno.id}`, {
      headers: { authorization: `Bearer ${await tokenDe(e.andina.maria)}` },
    });
    expect(r.status).toBe(404);
    expect(((await r.json()) as { error: { codigo: string } }).error.codigo).toBe('NO_ENCONTRADO');
  },
);

Entonces(exacto('El editor del curso se abre en esa lección'), async ({ page, mundo }) => {
  const e = estado(mundo);
  expect(e.urlEditor).toContain(`/admin/cursos/${e.altura.id}?leccion=${e.leccionLista}`);
  await expect(page.getByRole('heading', { name: 'Editar «Simulación de rescate»' })).toBeVisible();
  await expect(page.locator(`#leccion-${e.leccionLista}`)).toBeFocused();
});

Entonces(
  exacto('La pantalla no permite subir ni reemplazar paquetes y a 360 px no se desborda'),
  ({ mundo }) => {
    const e = estado(mundo);
    expect((e.botones ?? []).filter((b) => /subir|reemplazar|seleccionar/i.test(b))).toEqual([]);
    expect(e.anchoMovil).toBeLessThanOrEqual(360);
  },
);
