import { expect, type Page, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';

// T-101 (#493; pedido de NOVIT del 21/12/2026): las tarjetas de Mis cursos y del catálogo, a la
// mitad. En 1440 px entran 4 por fila, de 260 a 300 px de ancho, con la foto en 16:9 y las tarjetas
// de cada fila alineadas (T-96); en 360 px, una sola columna con la acción de 40 px como mínimo.
// T-128 (#547; pedido de NOVIT del 23/12/2026): la foto vuelve a ir arriba, completa, con el texto
// debajo; reemplaza la foto a la izquierda de T-109 (#515).

interface Medida {
  x: number;
  y: number;
  ancho: number;
  alto: number;
  foto: { ancho: number; alto: number };
  barra: number | null;
  accion: { y: number; alto: number };
}

/** Mide solo las tarjetas de los cursos de la prueba: el catálogo puede traer cursos de otras. */
const medir = (page: Page, ids: string[]): Promise<Medida[]> =>
  page.locator('article[data-curso]').evaluateAll((todas, ids) => {
    const tarjetas = todas.filter((t) => ids.includes(t.getAttribute('data-curso') ?? ''));
    return tarjetas.map((t) => {
      const r = t.getBoundingClientRect();
      const foto = (t.querySelector('img') as HTMLImageElement).getBoundingClientRect();
      const barra = t.querySelector('[role="progressbar"]')?.getBoundingClientRect() ?? null;
      const accion = (
        t.querySelector('a[aria-label*=":"], button') as HTMLElement
      ).getBoundingClientRect();
      return {
        x: Math.round(r.x),
        y: Math.round(r.y),
        ancho: r.width,
        alto: Math.round(r.height),
        foto: { ancho: foto.width, alto: foto.height },
        barra: barra ? Math.round(barra.y) : null,
        accion: { y: Math.round(accion.y), alto: accion.height },
      };
    });
  }, ids);

const columnas = (page: Page) =>
  page
    .getByRole('list', { name: /^(Mis cursos|Cursos del catálogo)$/ })
    .evaluate((ul) => getComputedStyle(ul).gridTemplateColumns.split(' ').length);

const filas = (medidas: Medida[]) => {
  const porFila = new Map<number, Medida[]>();
  for (const m of medidas) porFila.set(m.y, [...(porFila.get(m.y) ?? []), m]);
  return [...porFila.values()];
};

const sinDesborde = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('Tarjetas de cursos al 50 % (T-101 #493)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  async function preparar() {
    const andina = await crearAndina();
    const empresa = andina.empresa;
    const seguridad = await crearCategoria('Seguridad');
    const norma = await crearUsuario(empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      email: correoUnico('norma'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'trabajador' }],
    });
    const cursos = [
      { titulo: 'Seguridad y Salud en el Trabajo (SST)', estado: 'en_curso', avance: 40 },
      { titulo: 'Uso correcto de EPP', estado: 'no_iniciado' },
      { titulo: 'Trabajos en altura', estado: 'aprobado', avance: 100, nota_final: 16 },
      { titulo: 'Riesgo eléctrico y bloqueo LOTO', estado: 'en_curso', avance: 25 },
      {
        titulo: 'Prevención y control de incendios',
        estado: 'aprobado',
        avance: 100,
        nota_final: 17,
      },
    ] as const;
    const ids: string[] = [];
    for (const [i, { titulo, ...matricula }] of cursos.entries()) {
      const curso = await crearCurso({
        titulo,
        categoria: seguridad.id,
        empresa,
        obligatorio: i % 2 === 0,
      });
      await crearMatricula({ empresa, usuario: norma, curso: curso.id, ...matricula });
      ids.push(curso.id);
    }
    return { norma, ids };
  }

  for (const [ruta, porFila, minimo, maximo] of [
    ['/mis-cursos', 4, 260, 300],
    ['/catalogo', 4, 260, 300],
  ] as const) {
    test(`T-101, T-128: en 1440 px, ${ruta} muestra ${porFila} tarjetas por fila y alineadas`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'escritorio', 'Solo en escritorio.');
      const { norma, ids } = await preparar();
      await page.setViewportSize({ width: 1440, height: 900 });
      await iniciarSesionEnNavegador(page, norma);
      await page.goto(ruta);
      await expect(page.locator(`article[data-curso="${ids[4]}"]`)).toBeVisible();
      expect(await columnas(page)).toBe(porFila);
      const medidas = await medir(page, ids);
      expect(medidas).toHaveLength(5);
      for (const m of medidas) {
        expect(m.ancho).toBeGreaterThanOrEqual(minimo);
        expect(m.ancho).toBeLessThanOrEqual(maximo);
        // Foto horizontal 16:9 a todo el ancho.
        expect(m.ancho - m.foto.ancho).toBeLessThanOrEqual(2);
        expect(m.foto.ancho / m.foto.alto).toBeCloseTo(16 / 9, 1);
      }
      // T-96: en cada fila, el mismo alto, la barra y la acción a la misma altura.
      for (const fila of filas(medidas)) {
        expect(new Set(fila.map((m) => m.alto)).size).toBe(1);
        expect(new Set(fila.map((m) => m.barra)).size).toBe(1);
        expect(new Set(fila.map((m) => m.accion.y)).size).toBe(1);
      }
    });

    test(`T-101: en 360 px, ${ruta} muestra una columna y la acción mide 40 px como mínimo`, async ({
      page,
    }, info) => {
      test.skip(info.project.name !== 'movil-360', 'Solo en 360 px.');
      const { norma, ids } = await preparar();
      await iniciarSesionEnNavegador(page, norma);
      await page.goto(ruta);
      await expect(page.locator(`article[data-curso="${ids[4]}"]`)).toBeAttached();
      expect(await columnas(page)).toBe(1);
      const medidas = await medir(page, ids);
      expect(medidas).toHaveLength(5);
      expect(new Set(medidas.map((m) => m.x)).size).toBe(1);
      for (const m of medidas) expect(m.accion.alto).toBeGreaterThanOrEqual(40);
      expect(await sinDesborde(page)).toBe(true);
    });
  }
});
