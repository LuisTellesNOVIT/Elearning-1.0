import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../casos/datos.js';
import { bd, iniciarSesionEnNavegador } from '../casos/datos-acceso.js';
import { crearPregunta, preguntasNumeradas } from '../casos/datos-banco.js';
import { crearCategoria, crearCurso, crearMatricula } from '../casos/datos-cursos.js';

// T-151 (#586, RN-PRO-11), T-152 (#587) y T-155 (#592, RN-PRO-02), en escritorio y en 360 px.

interface EjerciciosCurso {
  peligros: { puntos: { nombre: string; titulo: string; texto: string }[] };
  pasos: { pasos: { titulo: string; texto: string }[] };
  decidir: {
    decisiones: { opciones: { texto: string; correcta: boolean; porque: string }[] }[];
  };
}

async function escenario(d: {
  estado: 'en_curso' | 'aprobado';
  titulos: string[];
  codigo?: string;
}) {
  const { empresa } = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  const norma = await crearUsuario(empresa, {
    nombres: 'Norma',
    paterno: 'Quispe',
    email: correoUnico('norma'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });
  const curso = await crearCurso({
    titulo: `Bloqueo y etiquetado ${categoria.nombre}`,
    categoria: categoria.id,
    empresa,
    lecciones: d.titulos.length,
    conEvaluacion: true,
  });
  for (const [i, titulo] of d.titulos.entries()) {
    await bd().leccion.update({ where: { id: curso.lecciones[i] ?? '' }, data: { titulo } });
  }
  if (d.codigo) await bd().curso.update({ where: { id: curso.id }, data: { codigo: d.codigo } });
  const aprobado = d.estado === 'aprobado';
  const matricula = await crearMatricula({
    empresa,
    usuario: norma,
    curso: curso.id,
    estado: d.estado,
    avance: aprobado ? 100 : 0,
    nota_final: aprobado ? 20 : null,
  });
  return { norma, curso, matricula };
}

async function sinDesborde(page: Page) {
  const { ancho, visible } = await page.evaluate(() => ({
    ancho: document.documentElement.scrollWidth,
    visible: document.documentElement.clientWidth,
  }));
  expect(ancho).toBeLessThanOrEqual(visible);
}

const boton = (page: Page, nombre: string | RegExp) => page.getByRole('button', { name: nombre });

test.describe('Ejercicios interactivos y «Volver a empezar» (T-151, T-152, T-155)', () => {
  test.skip(!process.env.DATABASE_URL, 'Necesita DATABASE_URL con la base de pruebas.');

  test('RN-PRO-02: los tres ejercicios se resuelven y completan su lección', async ({ page }) => {
    const e = await escenario({
      estado: 'en_curso',
      codigo: 'LOTO',
      titulos: [
        '[MUESTRA] Ejercicio: Encuentra el peligro',
        '[MUESTRA] Ejercicio: Ordena los pasos',
        '[MUESTRA] Ejercicio: Decide y mira',
      ],
    });
    const completadas = () =>
      bd().progresoLeccion.count({
        where: { matricula_id: e.matricula, estado: 'completada' },
      });
    await iniciarSesionEnNavegador(page, e.norma);

    await page.goto(`/cursos/${e.curso.id}/lecciones/${e.curso.lecciones[0]}`);
    await expect(page.getByText('0 de 4 peligros')).toBeVisible();
    await sinDesborde(page);
    for (const p of ['Extintor', 'Tablero eléctrico', 'Válvula de aire', 'Manómetro']) {
      await boton(page, p).click();
    }
    await expect(page.getByText('3 de 4 peligros')).toBeVisible();
    expect(await completadas()).toBe(0);
    await boton(page, 'Carga levantada').click();
    await expect(page.getByText('✓ Encontraste los 4 peligros')).toBeVisible();
    await expect.poll(completadas).toBe(1);

    await page.goto(`/cursos/${e.curso.id}/lecciones/${e.curso.lecciones[1]}`);
    await boton(page, /^Verifica/).click();
    await expect(page.getByText('Todavía no.')).toBeVisible();
    await sinDesborde(page);
    for (const p of [/^Prepárate/, /^Apaga/, /^Aísla/, /^Bloquea/, /^Libera/, /^Verifica/]) {
      await boton(page, p).click();
    }
    await expect(page.getByText('✓ Lo lograste con 1 error')).toBeVisible();
    await expect.poll(completadas).toBe(2);

    await page.goto(`/cursos/${e.curso.id}/lecciones/${e.curso.lecciones[2]}`);
    await boton(page, /Corto el candado/).click();
    await expect(page.getByText('Raúl estaba detrás de la faja.')).toBeVisible();
    await sinDesborde(page);
    await boton(page, 'Volver a decidir').click();
    await boton(page, /ubiquen a Raúl/).click();
    await boton(page, /Siguiente decisión/).click();
    await boton(page, /Espero a que ponga el suyo/).click();
    await expect(page.getByText('✓ Resolviste las 2 decisiones')).toBeVisible();
    await expect.poll(completadas).toBe(3);
  });

  test('RN-PRO-02: los ejercicios de cada curso se resuelven de principio a fin', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const e = await escenario({
      estado: 'en_curso',
      titulos: [
        '[MUESTRA] Ejercicio: Encuentra el peligro',
        '[MUESTRA] Ejercicio: Ordena los pasos',
        '[MUESTRA] Ejercicio: Decide y mira',
      ],
    });
    await iniciarSesionEnNavegador(page, e.norma);
    const carpeta = resolve(import.meta.dirname, '../../apps/web/public/ejercicios');
    for (const codigo of readdirSync(carpeta)) {
      await test.step(codigo, async () => {
        const d = JSON.parse(
          readFileSync(resolve(carpeta, codigo, 'ejercicio.json'), 'utf8'),
        ) as EjerciciosCurso;
        await bd().curso.update({ where: { id: e.curso.id }, data: { codigo } });
        const abrir = (i: number) =>
          page.goto(`/cursos/${e.curso.id}/lecciones/${e.curso.lecciones[i]}`);
        const exacto = (name: string) => page.getByRole('button', { name, exact: true });

        await abrir(0);
        for (const p of d.peligros.puntos) {
          await exacto(p.nombre).click();
          await expect(page.getByText(`${p.titulo} ${p.texto}`).first()).toBeVisible();
        }
        await expect(page.getByText('✓ Encontraste los 4 peligros')).toBeVisible();
        await sinDesborde(page);

        await abrir(1);
        for (const p of d.pasos.pasos)
          await exacto(`${p.titulo}${p.texto}`)
            .or(exacto(`${p.titulo} ${p.texto}`))
            .click();
        await expect(page.getByText('✓ Lo lograste al primer intento')).toBeVisible();
        await sinDesborde(page);

        await abrir(2);
        for (const [i, x] of d.decidir.decisiones.entries()) {
          for (const o of x.opciones.filter((y) => !y.correcta)) {
            await exacto(o.texto).click();
            await expect(page.getByText(o.porque)).toBeVisible();
            await exacto('Volver a decidir').click();
          }
          await exacto(x.opciones.find((y) => y.correcta)?.texto ?? '').click();
          const cargada = await page
            .locator(`img[src*="/ejercicios/${codigo}/"]`)
            .evaluate((img: HTMLImageElement) => img.decode().then(() => img.naturalWidth));
          expect(cargada).toBeGreaterThan(0);
          if (i === 0) await boton(page, /Siguiente decisión/).click();
        }
        await expect(page.getByText('✓ Resolviste las 2 decisiones')).toBeVisible();
        await sinDesborde(page);
      });
    }
  });

  test('RN-PRO-11: con el curso aprobado, repasar o volver a empezar desde 0 %', async ({
    page,
  }) => {
    const e = await escenario({ estado: 'aprobado', titulos: ['Lectura: Energías'] });
    await iniciarSesionEnNavegador(page, e.norma);
    await page.goto(`/cursos/${e.curso.id}`);
    await expect(page.getByRole('link', { name: 'Repasar curso' })).toBeVisible();
    await sinDesborde(page);
    await boton(page, 'Volver a empezar (solo pruebas)').click();
    await boton(page, /^Volver a empezar$/).click();
    await expect(page.getByText('Listo: el curso empieza de nuevo en 0 %.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Repasar curso' })).toHaveCount(0);

    const filas = await bd().matricula.findMany({
      where: { usuario_id: e.norma, curso_id: e.curso.id },
      orderBy: { creado_en: 'asc' },
    });
    expect(filas.map((m) => m.estado)).toEqual(['cerrado', 'no_iniciado']);
    expect(Number(filas[1]?.avance_pct)).toBe(0);
  });

  test('RN-PRO-11: volver a rendir conserva las lecciones y habilita la evaluación', async ({
    page,
  }) => {
    const e = await escenario({ estado: 'aprobado', titulos: ['Lectura: Energías'] });
    await bd().progresoLeccion.create({
      data: {
        matricula_id: e.matricula,
        leccion_id: e.curso.lecciones[0] ?? '',
        estado: 'completada',
      },
    });
    const { banco_id } = await bd().evaluacion.findFirstOrThrow({
      where: { curso_id: e.curso.id },
    });
    for (const p of preguntasNumeradas(12, 'Bloqueo')) await crearPregunta(banco_id, p);
    await iniciarSesionEnNavegador(page, e.norma);
    await page.goto(`/cursos/${e.curso.id}/evaluacion`);
    await boton(page, 'Volver a rendir (solo pruebas)').click();
    await expect(page.getByText(/Tus lecciones siguen hechas/)).toBeVisible();
    await sinDesborde(page);
    await boton(page, /^Volver a rendir$/).click();
    await expect(boton(page, 'Comenzar evaluación')).toBeVisible();
    await expect(boton(page, 'Volver a rendir (solo pruebas)')).toHaveCount(0);
    await sinDesborde(page);

    const filas = await bd().matricula.findMany({
      where: { usuario_id: e.norma, curso_id: e.curso.id },
      orderBy: { creado_en: 'asc' },
    });
    expect(filas.map((m) => [m.estado, Number(m.avance_pct)])).toEqual([
      ['cerrado', 100],
      ['completado', 100],
    ]);
  });
});
