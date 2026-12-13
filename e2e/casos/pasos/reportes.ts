/**
 * Pasos de reportes.feature de HU-A01 · Tablero (#71): la parte del Tablero de CP-REP-03 y CP-REP-05,
 * y CP-REP-04, en la pantalla /admin/tablero con María Fuentes (admin de Empresa Andina) y el login
 * real (#139). Los indicadores salen de GET /tablero con la función única de RN-REP-04.
 *
 * La parte del «reporte de avance» de CP-REP-03 y CP-REP-05 la agrega HU-A10 (#74) en estos mismos
 * pasos, que hoy abren solo el Tablero. Los cambios de estado de CP-REP-05 (empezar la
 * recertificación, el vencimiento del certificado y aprobarla) se escriben en la base: el Tablero
 * solo los lee, y la tarea de vencimientos y la emisión del certificado son de otras historias.
 */
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, crearAndina } from '../datos.js';
import { iniciarSesionEnNavegador } from '../datos-acceso.js';
import {
  abrirTablero,
  barras,
  certificar,
  conCertificado,
  crearCursoReporte,
  crearSede,
  crearTrabajador,
  type CursoReporte,
  enDias,
  hoyLima,
  indicador,
  matricular,
  valorIndicador,
} from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

interface Estado {
  andina?: Andina;
  callao?: string;
  /** Cumplimiento general que mostró el Tablero en cada momento del escenario. */
  cumplimientos: string[];
  /** Nota del indicador en cada momento, p. ej. «1 de 2 cursos obligatorios al día». */
  notas: string[];
  sedes?: { nombre: string; porcentaje: number }[];
  alDia?: string;
  trabajadores?: string;
  criticos?: { nombre: string; porcentaje: number }[];
  cursos?: Record<string, CursoReporte>;
  juan?: { anterior: string; recert: string; certificado: string };
}

function estado(mundo: Mundo): Estado {
  mundo.cumplimientos ??= [];
  mundo.notas ??= [];
  return mundo as unknown as Estado;
}

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

async function andina(mundo: Mundo): Promise<Andina> {
  const e = estado(mundo);
  e.andina ??= await crearAndina();
  return e.andina;
}

/** Abre el Tablero como María y guarda el cumplimiento general que muestra. */
async function medirTablero(page: Page, mundo: Mundo): Promise<void> {
  const e = estado(mundo);
  if (e.cumplimientos.length === 0) {
    await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
  }
  await abrirTablero(page);
  e.cumplimientos.push(await valorIndicador(page, 'Cumplimiento general'));
  e.notas.push(
    (await indicador(page, 'Cumplimiento general').locator('span').nth(2).innerText()).trim(),
  );
}

// ── CP-REP-03 · Cálculo del cumplimiento (RN-REP-04) ──────────────────────────

Dado(
  /^10 pares de trabajador activo y curso obligatorio \(6 Aprobado, 1 Por vencer, 1 Vencido, 1 En curso y 1 No iniciado\); y además 1 matrícula cerrada, 1 de un usuario inactivo y 1 de un curso no obligatorio$/,
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const callao = await crearSede(a.empresa, 'Planta Callao');
    e.callao = callao;
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
    const rcp = await crearCursoReporte(a.empresa, 'Primeros auxilios y RCP', {
      obligatorio: false,
    });
    // 5 en Planta Lima (todos cumplen) y 5 en Planta Callao (2 cumplen).
    const plan = [
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'vigente',
      'por_vencer',
      'vencido',
      'en_curso',
      'no_iniciado',
    ] as const;
    for (const [i, situacion] of plan.entries()) {
      const u = await crearTrabajador(a.empresa, i < 5 ? a.sedes.lima : callao, `Trabajador ${i}`);
      if (situacion === 'en_curso' || situacion === 'no_iniciado') {
        await matricular({ empresa: a.empresa, usuario: u, curso: sst.id, estado: situacion });
      } else {
        await conCertificado(a.empresa, u, sst.id, situacion);
      }
    }
    // Las 3 que no cuentan, todas en Planta Callao y con certificado vigente salvo la de RCP.
    const cerrada = await matricular({
      empresa: a.empresa,
      usuario: await crearTrabajador(a.empresa, callao, 'Cerrada'),
      curso: sst.id,
      estado: 'cerrado',
    });
    await certificar(cerrada, 'vigente');
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, callao, 'Inactivo', 'inactivo'),
      sst.id,
      'vigente',
    );
    await matricular({
      empresa: a.empresa,
      usuario: await crearTrabajador(a.empresa, callao, 'Voluntario'),
      curso: rcp.id,
      estado: 'en_curso',
    });
  },
);

Cuando('Abre el Tablero y el reporte de avance', async ({ page, mundo }) => {
  await medirTablero(page, mundo);
});

Cuando('Revisa el avance por sede', async ({ page, mundo }) => {
  estado(mundo).sedes = await barras(page, 'Avance por sede');
});

Entonces('Los dos muestran 70 %', ({ mundo }) => {
  expect(estado(mundo).cumplimientos).toEqual(['70 %']);
});

Entonces('Las 3 últimas matrículas no cuentan', async ({ page }) => {
  // 7 de 10: ni la cerrada, ni la del inactivo, ni la del curso no obligatorio suman al universo.
  await expect(page.getByText('7 de 10 cursos obligatorios al día')).toBeVisible();
});

Entonces('Cada sede usa la misma fórmula con sus trabajadores', async ({ page, mundo }) => {
  // Planta Lima 5 de 5 = 100 % y Planta Callao 2 de 5 = 40 %, de mayor a menor.
  expect(estado(mundo).sedes).toEqual([
    { nombre: 'Planta Lima', porcentaje: 100 },
    { nombre: 'Planta Callao', porcentaje: 40 },
  ]);
  await expect(page.getByText('2 de 5', { exact: true })).toBeVisible();
});

// ── CP-REP-04 · Trabajadores al día y cursos críticos (RN-REP-04) ─────────────

Dado(
  '4 trabajadores con un curso obligatorio: uno aprobado, uno vencido, uno sin aprobar con fecha límite de ayer y uno en curso con fecha límite de mañana; y 7 cursos obligatorios con distinto cumplimiento',
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const t = async (nombre: string) => crearTrabajador(a.empresa, a.sedes.lima, nombre);
    const aprobado = await t('Aprobado');
    const vencido = await t('Vencido');
    const atrasado = await t('Atrasado');
    const enPlazo = await t('EnPlazo');
    const curso = (titulo: string, alto_riesgo = false) =>
      crearCursoReporte(a.empresa, titulo, { alto_riesgo });
    // El curso que tienen los 4 es uno de los 7: SST, 1 de 4 = 25 %.
    const sst = await curso('SST');
    await conCertificado(a.empresa, aprobado, sst.id, 'vigente');
    await conCertificado(a.empresa, vencido, sst.id, 'vencido');
    await matricular({
      empresa: a.empresa,
      usuario: atrasado,
      curso: sst.id,
      estado: 'en_curso',
      fecha_limite: enDias(-1),
    });
    await matricular({
      empresa: a.empresa,
      usuario: enPlazo,
      curso: sst.id,
      estado: 'en_curso',
      fecha_limite: enDias(1),
    });
    // Los otros 6: solo cumplen el aprobado y el que está en plazo (así siguen 2 al día).
    //   ALT 0 % · EPP 33 % · INC 50 % · LOTO 50 % (alto riesgo) · RCP 100 % · ESP 100 %.
    const cumple = [aprobado, enPlazo];
    const noCumple = [vencido, atrasado];
    const plan: [string, boolean, string[], string[]][] = [
      ['Trabajos en altura', false, [], noCumple],
      ['Uso correcto de EPP', false, [enPlazo], noCumple],
      ['Prevención de incendios', false, [aprobado], [vencido]],
      ['Riesgo eléctrico LOTO', true, cumple, noCumple],
      ['Primeros auxilios', false, cumple, []],
      ['Espacios confinados', false, [aprobado], []],
    ];
    e.cursos = { SST: sst };
    for (const [titulo, alto, si, no] of plan) {
      const c = await curso(titulo, alto);
      e.cursos[titulo] = c;
      for (const u of si) await conCertificado(a.empresa, u, c.id, 'vigente');
      for (const u of no) await conCertificado(a.empresa, u, c.id, 'vencido');
    }
  },
);

Cuando('Abre el Tablero', async ({ page, mundo }) => {
  const e = estado(mundo);
  await medirTablero(page, mundo);
  e.alDia = await valorIndicador(page, 'Trabajadores al día');
  e.trabajadores = await page.getByText(/^de \d+ activos$/).innerText();
  e.criticos = await barras(page, 'Cursos críticos');
});

Entonces('Hay 2 al día: el aprobado y el que aún está en plazo', ({ mundo }) => {
  const e = estado(mundo);
  expect(e.alDia).toBe('2');
  expect(e.trabajadores).toBe('de 4 activos');
});

Entonces('Muestra los 5 cursos con menor cumplimiento', ({ mundo }) => {
  const e = estado(mundo);
  const c = exigir(e.cursos, 'los cursos');
  const titulo = (clave: string) => exigir(c[clave], clave).titulo;
  // Fuera quedan los dos de 100 %.
  expect(e.criticos?.map((x) => x.porcentaje)).toEqual([0, 25, 33, 50, 50]);
  expect(e.criticos?.slice(0, 3).map((x) => x.nombre)).toEqual([
    titulo('Trabajos en altura'),
    titulo('SST'),
    titulo('Uso correcto de EPP'),
  ]);
});

Entonces('Si dos empatan, primero va el de alto riesgo', async ({ page, mundo }) => {
  const e = estado(mundo);
  const c = exigir(e.cursos, 'los cursos');
  const loto = exigir(c['Riesgo eléctrico LOTO'], 'LOTO').titulo;
  const inc = exigir(c['Prevención de incendios'], 'INC').titulo;
  expect(e.criticos?.slice(3).map((x) => x.nombre)).toEqual([loto, inc]);
  await expect(
    page.getByRole('listitem').filter({ hasText: loto }).getByText('Alto riesgo'),
  ).toBeVisible();
});

// ── CP-REP-05 · Cumplimiento con dos matrículas del mismo curso (decisiones #25 y #30) ──

Dado(
  'dos trabajadores con el curso obligatorio SST: Norma con el certificado vigente, y Juan con el certificado por vencer y su matrícula de recertificación en no_iniciado',
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
    const norma = await crearTrabajador(a.empresa, a.sedes.lima, 'Norma');
    const juan = await crearTrabajador(a.empresa, a.sedes.lima, 'Juan');
    await conCertificado(a.empresa, norma, sst.id, 'vigente');
    const anterior = await matricular({
      empresa: a.empresa,
      usuario: juan,
      curso: sst.id,
      estado: 'aprobado',
    });
    const certificado = await certificar(anterior, 'por_vencer');
    const recert = await matricular({
      empresa: a.empresa,
      usuario: juan,
      curso: sst.id,
      estado: 'no_iniciado',
      origen: 'recertificacion',
    });
    e.juan = { anterior, recert, certificado };
  },
);

Cuando('Juan empieza la recertificación, sin aprobarla', async ({ page, mundo }) => {
  const juan = exigir(estado(mundo).juan, 'Juan');
  await bd().matricula.update({ where: { id: juan.recert }, data: { estado: 'en_curso' } });
  await medirTablero(page, mundo);
});

Cuando('El certificado de Juan vence sin que haya aprobado', async ({ page, mundo }) => {
  const juan = exigir(estado(mundo).juan, 'Juan');
  await bd().certificado.update({ where: { id: juan.certificado }, data: { estado: 'vencido' } });
  await bd().matricula.update({ where: { id: juan.anterior }, data: { estado: 'vencido' } });
  await medirTablero(page, mundo);
});

Cuando('Juan aprueba la recertificación', async ({ page, mundo }) => {
  const juan = exigir(estado(mundo).juan, 'Juan');
  await bd().matricula.update({ where: { id: juan.recert }, data: { estado: 'aprobado' } });
  await certificar(juan.recert, 'vigente', hoyLima());
  await medirTablero(page, mundo);
});

Entonces('Al inicio los dos muestran 100 %: Juan cuenta una sola vez y cumple', ({ mundo }) => {
  expect(estado(mundo).cumplimientos[0]).toBe('100 %');
});

Entonces('Mientras cursa, sigue en 100 %', ({ mundo }) => {
  expect(estado(mundo).cumplimientos[1]).toBe('100 %');
});

Entonces('Al vencer baja a 50 %, sobre 2 y no sobre 3', ({ mundo }) => {
  const e = estado(mundo);
  expect(e.cumplimientos[2]).toBe('50 %');
  expect(e.notas[2]).toBe('1 de 2 cursos obligatorios al día');
  // En ningún momento Juan cuenta dos veces.
  expect(e.notas.every((n) => n.endsWith('de 2 cursos obligatorios al día'))).toBe(true);
});

Entonces('Al aprobar vuelve a 100 %', ({ mundo }) => {
  expect(estado(mundo).cumplimientos[3]).toBe('100 %');
});
