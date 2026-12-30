/**
 * Pasos de reportes.feature de HU-A01 · Tablero (#71): la parte del Tablero de CP-REP-03 y CP-REP-05,
 * y CP-REP-04, en la pantalla /admin/tablero con María Fuentes (admin de Empresa Andina) y el login
 * real (#139). Los indicadores salen de GET /tablero con la función única de RN-REP-04.
 *
 * HU-A10 · Reportes (#74) agrega la parte del «reporte de avance» de CP-REP-03 y CP-REP-05 (los pasos
 * abren también /admin/reportes y comparan sus cifras con las del Tablero) y CP-REP-01, 02 y 07 a 11
 * (aprobados en #206), al final del archivo. Los cambios de estado de CP-REP-05 (empezar la
 * recertificación, el vencimiento del certificado y aprobarla) se escriben en la base: el Tablero
 * solo los lee, y la tarea de vencimientos y la emisión del certificado son de otras historias.
 */
import { execFile } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';
import type ExcelJS from 'exceljs';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  api,
  crearEmpresa,
  iniciarSesionEnNavegador,
  JWT_SECRETO_E2E,
  mensajeError,
  type RespuestaApi,
  tokenDe,
  URL_API,
} from '../datos-acceso.js';
import { DIRECTORIO_ARCHIVOS } from '../datos-reproductor.js';
import { CARPETA_CORREOS } from '../rutas.js';
import {
  abrirImprimible,
  abrirReportes,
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
import { Cuando, Dado, Entonces, type Mundo, test } from './bdd.js';

interface Estado {
  andina?: Andina;
  callao?: string;
  /** Cumplimiento general que mostró el Tablero en cada momento del escenario. */
  cumplimientos: string[];
  conSesion?: boolean;
  /** El mismo indicador en el reporte de avance (HU-A10, #74), en los mismos momentos. */
  reportes: string[];
  /** Ranking de sedes del reporte de avance. */
  sedesReporte?: { nombre: string; porcentaje: number }[];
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
  mundo.reportes ??= [];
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
  if (e.conSesion !== true) {
    await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
    e.conSesion = true;
  }
  await abrirTablero(page);
  e.cumplimientos.push(await valorIndicador(page, 'Cumplimiento general'));
  e.notas.push(
    (await indicador(page, 'Cumplimiento general').locator('span').nth(2).innerText()).trim(),
  );
}

/**
 * RN-REP-04: abre el reporte de avance y luego el Tablero (queda en el Tablero); guarda el
 * cumplimiento de los dos y comprueba que la nota «X de N» sea la misma.
 */
async function medirAmbos(page: Page, mundo: Mundo): Promise<void> {
  const e = estado(mundo);
  if (e.conSesion !== true) {
    await iniciarSesionEnNavegador(page, (await andina(mundo)).maria);
    e.conSesion = true;
  }
  await abrirReportes(page);
  e.reportes.push(await valorIndicador(page, 'Cumplimiento general'));
  const notaReporte = (
    await indicador(page, 'Cumplimiento general').locator('span').nth(2).innerText()
  ).trim();
  e.sedesReporte = await barras(page, 'Ranking de sedes');
  await medirTablero(page, mundo);
  // «7 de 10 cursos obligatorios» (reporte) y «7 de 10 cursos obligatorios al día» (Tablero).
  expect(`${notaReporte} al día`).toBe(e.notas.at(-1));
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
  await medirAmbos(page, mundo);
});

Cuando('Revisa el avance por sede', async ({ page, mundo }) => {
  estado(mundo).sedes = await barras(page, 'Avance por sede');
});

Entonces('Los dos muestran 70 %', ({ mundo }) => {
  expect(estado(mundo).cumplimientos).toEqual(['70 %']);
  expect(estado(mundo).reportes).toEqual(['70 %']);
});

Entonces('Las 3 últimas matrículas no cuentan', async ({ page }) => {
  // 7 de 10: ni la cerrada, ni la del inactivo, ni la del curso no obligatorio suman al universo.
  await expect(page.getByText('7 de 10 cursos obligatorios al día')).toBeVisible();
});

Entonces('Cada sede usa la misma fórmula con sus trabajadores', async ({ page, mundo }) => {
  // Planta Lima 5 de 5 = 100 % y Planta Callao 2 de 5 = 40 %, de mayor a menor.
  const esperado = [
    { nombre: 'Planta Lima', porcentaje: 100 },
    { nombre: 'Planta Callao', porcentaje: 40 },
  ];
  expect(estado(mundo).sedes).toEqual(esperado);
  // El ranking de sedes del reporte de avance usa la misma fórmula (RN-REP-04).
  expect(estado(mundo).sedesReporte).toEqual(esperado);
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
  e.trabajadores = await page.getByText(/^de \d+ con cursos obligatorios$/).innerText();
  e.criticos = await barras(page, 'Cursos críticos');
});

Entonces('Hay 2 al día: el aprobado y el que aún está en plazo', ({ mundo }) => {
  const e = estado(mundo);
  expect(e.alDia).toBe('2');
  expect(e.trabajadores).toBe('de 4 con cursos obligatorios');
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
  await medirAmbos(page, mundo);
});

Cuando('El certificado de Juan vence sin que haya aprobado', async ({ page, mundo }) => {
  const juan = exigir(estado(mundo).juan, 'Juan');
  await bd().certificado.update({ where: { id: juan.certificado }, data: { estado: 'vencido' } });
  await bd().matricula.update({ where: { id: juan.anterior }, data: { estado: 'vencido' } });
  await medirAmbos(page, mundo);
});

Cuando('Juan aprueba la recertificación', async ({ page, mundo }) => {
  const juan = exigir(estado(mundo).juan, 'Juan');
  await bd().matricula.update({ where: { id: juan.recert }, data: { estado: 'aprobado' } });
  await certificar(juan.recert, 'vigente', hoyLima());
  await medirAmbos(page, mundo);
});

Entonces('Al inicio los dos muestran 100 %: Juan cuenta una sola vez y cumple', ({ mundo }) => {
  expect(estado(mundo).cumplimientos[0]).toBe('100 %');
  expect(estado(mundo).reportes[0]).toBe('100 %');
});

Entonces('Mientras cursa, sigue en 100 %', ({ mundo }) => {
  expect(estado(mundo).cumplimientos[1]).toBe('100 %');
  expect(estado(mundo).reportes[1]).toBe('100 %');
});

Entonces('Al vencer baja a 50 %, sobre 2 y no sobre 3', ({ mundo }) => {
  const e = estado(mundo);
  expect(e.cumplimientos[2]).toBe('50 %');
  expect(e.reportes[2]).toBe('50 %');
  expect(e.notas[2]).toBe('1 de 2 cursos obligatorios al día');
  // En ningún momento Juan cuenta dos veces.
  expect(e.notas.every((n) => n.endsWith('de 2 cursos obligatorios al día'))).toBe(true);
});

Entonces('Al aprobar vuelve a 100 %', ({ mundo }) => {
  expect(estado(mundo).cumplimientos[3]).toBe('100 %');
  expect(estado(mundo).reportes[3]).toBe('100 %');
});

// ══ HU-A10 · Reportes (#74) ═══════════════════════════════════════════════════

/** Paso con el texto exacto del .feature (paréntesis, llaves y barras incluidos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

/** exceljs se carga con require (ver datos.ts: el cargador ESM de playwright-bdd falla). */
const excel = (): typeof ExcelJS => createRequire(import.meta.url)('exceljs') as typeof ExcelJS;

const RUC_ANDINA_SEMILLA = '20512345671';
const HORA_MS = 3_600_000;
const TAREA_REPORTES = resolve(import.meta.dirname, '../../../apps/api/dist/tarea-reportes.js');

interface Programado {
  id: string;
  destinatarios: string[];
  proxima_ejecucion: string;
}
interface Cumplimiento {
  asignados: number;
  cumplen: number;
  porcentaje: number | null;
}
interface ReporteApi {
  empresa: { razon_social: string; ruc: string } | null;
  indicadores: {
    cumplimiento: Cumplimiento;
    trabajadores: { trabajadores: number; al_dia: number };
    vencimientos: { vencidos: number; por_vencer: number };
  };
  por_sede: (Cumplimiento & { id: string | null; nombre: string })[];
  cursos_criticos: (Cumplimiento & { curso_id: string })[];
  trabajadores: { nro_documento: string; avance: Cumplimiento }[];
}
interface TableroApi {
  cumplimiento: Cumplimiento;
  trabajadores: { trabajadores: number; al_dia: number };
  vencimientos: { vencidos: number; por_vencer: number };
  por_sede: (Cumplimiento & { sede_id: string | null })[];
  cursos_criticos: (Cumplimiento & { curso_id: string })[];
}

interface EstadoAvance {
  andina?: Andina;
  admin?: string;
  empresa?: string;
  /** CP-REP-01: instante de cada solicitud y lo que respondió. */
  semanal?: { antes: Date; p: Programado };
  mensual?: { antes: Date; p: Programado };
  /** CP-REP-02 y CP-REP-10: respuestas de POST /reportes/programados. */
  respuestas: RespuestaApi[];
  mensajes: string[];
  tablero?: string;
  reporte?: ReporteApi;
  exportacion?: { id: string; archivo: Buffer; expira_en: string; creado_en: number };
  norma?: { id: string; celular: string };
  otro?: { celular: string };
  integracionPrevia?: { id: string; activa: boolean; estado: string } | null;
  roles?: Record<'trabajador' | 'supervisora' | 'admin' | 'aseguradora', string>;
  vistas?: Record<string, RespuestaApi>;
  excels?: Record<string, RespuestaApi>;
  programarSupervisora?: RespuestaApi;
}

function avance(mundo: Mundo): EstadoAvance {
  mundo.respuestas ??= [];
  mundo.mensajes ??= [];
  return mundo as unknown as EstadoAvance;
}

/** La admin del escenario: María de una Empresa Andina nueva. */
async function maria(mundo: Mundo): Promise<string> {
  const e = avance(mundo);
  const a = await andina(mundo);
  e.empresa = a.empresa;
  e.admin ??= a.maria;
  return e.admin;
}

/** Admin de empresa nueva en la Empresa Andina de la semilla (48 trabajadores, 4 sedes). */
async function adminDeLaSemilla(mundo: Mundo): Promise<string> {
  const e = avance(mundo);
  if (e.admin !== undefined) return e.admin;
  const empresa = await bd().empresa.findUnique({
    where: { ruc: RUC_ANDINA_SEMILLA },
    select: { id: true },
  });
  if (empresa === null) throw new Error('Falta la semilla de Empresa Andina (pnpm semilla).');
  e.empresa = empresa.id;
  e.admin = await crearUsuario(empresa.id, {
    nombres: 'Lucía',
    paterno: 'Paredes',
    email: correoUnico('lucia.paredes'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
  return e.admin;
}

/** Próximo lunes (semanal) o día 1 (mensual) a las 08:00 de Lima (13:00 UTC), después de `desde`. */
function proximaEsperada(frecuencia: 'semanal' | 'mensual', desde: Date): Date {
  const lima = new Date(desde.getTime() - 5 * HORA_MS);
  const candidato = new Date(
    Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate(), 13),
  );
  if (frecuencia === 'semanal') {
    while (candidato.getUTCDay() !== 1 || candidato <= desde) {
      candidato.setUTCDate(candidato.getUTCDate() + 1);
    }
    return candidato;
  }
  candidato.setUTCDate(1);
  while (candidato <= desde) candidato.setUTCMonth(candidato.getUTCMonth() + 1);
  return candidato;
}

async function programar(
  usuario: string,
  cuerpo: Record<string, unknown>,
): Promise<{ antes: Date; r: RespuestaApi }> {
  const token = await tokenDe(usuario);
  const antes = new Date();
  const r = await api('POST', '/reportes/programados', {
    token,
    cuerpo: { tipo: 'avance', frecuencia: 'semanal', formato: 'pdf', canal: 'correo', ...cuerpo },
  });
  return { antes, r };
}

const fechaLima = (iso: string): string => {
  const lima = new Date(new Date(iso).getTime() - 5 * HORA_MS).toISOString();
  return `${lima.slice(8, 10)}/${lima.slice(5, 7)}/${lima.slice(0, 4)} ${lima.slice(11, 16)}`;
};

/** Corre el barrido de los envíos programados como la programación diaria (RN-REP-02). */
async function correrBarrido(ahora: string, empresa: string): Promise<string> {
  if (!process.env.DATABASE_URL) {
    throw new Error('CP-REP-01 necesita DATABASE_URL (la base de pruebas, nunca la de Neon).');
  }
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [TAREA_REPORTES, `--ahora=${ahora}`, `--empresa=${empresa}`],
    {
      cwd: import.meta.dirname,
      timeout: 150_000,
      env: {
        ...process.env,
        APP_ENTORNO: 'local',
        COLAS_DRIVER: 'local',
        ARCHIVOS_DRIVER: 'local',
        ARCHIVOS_LOCAL_DIRECTORIO: DIRECTORIO_ARCHIVOS,
        CORREO_DRIVER: 'local',
        CORREO_LOCAL_DIRECTORIO: CARPETA_CORREOS,
        JWT_SECRETO: JWT_SECRETO_E2E,
        API_URL_PUBLICA: URL_API,
        WEB_ORIGEN: process.env.E2E_URL_WEB ?? 'http://localhost:3000',
      },
    },
  );
  return stdout;
}

// ── CP-REP-01 · Programación semanal y mensual (RN-REP-02, P-102) ────────────

Dado(exacto('hoy es sábado 12/12/2026'), async ({ mundo }) => {
  // La API toma la hora del servidor: los pasos comparan con la regla aplicada al instante de cada
  // solicitud (el sábado 12/12/2026 da el lunes 14/12 y el 01/01/2027). La fecha fija del caso la
  // prueban la integración (servicio con ahora = 12/12/2026 10:00) y las pruebas de la regla.
  expect(proximaEsperada('semanal', new Date('2026-12-12T15:00:00Z')).toISOString()).toBe(
    '2026-12-14T13:00:00.000Z',
  );
  expect(proximaEsperada('mensual', new Date('2026-12-12T15:00:00Z')).toISOString()).toBe(
    '2027-01-01T13:00:00.000Z',
  );
  const a = await andina(mundo);
  const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
  for (const nombre of ['Ana', 'Beto', 'Carla']) {
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, a.sedes.lima, nombre),
      sst.id,
      'vigente',
    );
  }
});

Cuando('Programa el reporte de avance semanal a 1 destinatario', async ({ mundo }) => {
  const e = avance(mundo);
  const { antes, r } = await programar(await maria(mundo), {
    destinatarios: [correoUnico('gerencia')],
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  e.semanal = { antes, p: r.cuerpo as unknown as Programado };
});

Cuando('Programa otro mensual a 10 destinatarios', async ({ mundo }) => {
  const e = avance(mundo);
  const destinatarios = Array.from({ length: 10 }, (_, k) => correoUnico(`jefe${k}`));
  const { antes, r } = await programar(await maria(mundo), {
    frecuencia: 'mensual',
    formato: 'pdf_excel',
    destinatarios,
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  e.mensual = { antes, p: r.cuerpo as unknown as Programado };
});

Entonces(
  exacto('El semanal queda para el lunes 14/12/2026 a las 08:00, hora de Lima'),
  ({ mundo }) => {
    const s = exigir(avance(mundo).semanal, 'el semanal');
    expect(s.p.proxima_ejecucion).toBe(proximaEsperada('semanal', s.antes).toISOString());
    expect(new Date(s.p.proxima_ejecucion).getUTCDay()).toBe(1);
    expect(fechaLima(s.p.proxima_ejecucion)).toMatch(/ 08:00$/);
  },
);

Entonces(exacto('El mensual queda para el 01/01/2027 a las 08:00, hora de Lima'), ({ mundo }) => {
  const m = exigir(avance(mundo).mensual, 'el mensual');
  expect(m.p.proxima_ejecucion).toBe(proximaEsperada('mensual', m.antes).toISOString());
  expect(fechaLima(m.p.proxima_ejecucion)).toMatch(/^01\/\d\d\/\d{4} 08:00$/);
});

Entonces('Al llegar la hora se genera y se envía a todos los destinatarios', async ({ mundo }) => {
  test.setTimeout(180_000);
  const e = avance(mundo);
  const s = exigir(e.semanal, 'el semanal');
  const m = exigir(e.mensual, 'el mensual');
  // A la hora del último ya pasó la del otro: el barrido corre los dos. A fin de mes el día 1 puede
  // llegar antes que el lunes.
  const hora = [s.p.proxima_ejecucion, m.p.proxima_ejecucion].sort().at(-1) as string;
  const salida = await correrBarrido(hora, exigir(e.empresa, 'la empresa'));
  expect(JSON.parse(salida.trim().split('\n').at(-1) ?? '{}')).toMatchObject({ omitidas: 0 });
  const corridas = await bd().ejecucionReporte.findMany({
    where: { reporte_id: { in: [s.p.id, m.p.id] } },
  });
  expect(corridas).toHaveLength(2);
  expect(corridas.map((c) => c.estado)).toEqual(['lista', 'lista']);
  // Un envío por destinatario con la plantilla del reporte (de noche espera a las 07:00).
  const destinos = [...s.p.destinatarios, ...m.p.destinatarios];
  const envios = await bd().envioMensaje.findMany({
    where: { destino: { in: destinos }, plantilla: { clave: 'reporte_programado' } },
    select: { destino: true },
  });
  expect(envios.map((x) => x.destino).sort()).toEqual([...destinos].sort());
  // La próxima corrida queda para el siguiente lunes y el siguiente día 1.
  const siguientes = await bd().reporteProgramado.findMany({
    where: { id: { in: [s.p.id, m.p.id] } },
  });
  for (const p of siguientes) {
    expect(p.proxima_ejecucion.getTime()).toBeGreaterThan(new Date(hora).getTime());
  }
});

// ── CP-REP-02 · Destinatarios inválidos (RN-REP-02) ───────────────────────────

Dado('el formulario «Programar envío» por correo', async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, await maria(mundo));
  await abrirReportes(page);
  await page.getByRole('button', { name: 'Programar envío', exact: true }).click();
  const dialogo = page.getByRole('dialog', { name: 'Programar envío automático' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('radio', { name: 'Correo' })).toBeChecked();
});

async function guardarCon(page: Page, mundo: Mundo, destinatarios: string): Promise<void> {
  const e = avance(mundo);
  const dialogo = page.getByRole('dialog', { name: 'Programar envío automático' });
  await dialogo.getByLabel('Destinatarios').fill(destinatarios);
  const respuesta = page.waitForResponse(
    (r) => r.url().endsWith('/v1/reportes/programados') && r.request().method() === 'POST',
  );
  await dialogo.getByRole('button', { name: 'Activar envío automático' }).click();
  const r = await respuesta;
  e.respuestas.push({
    estado: r.status(),
    cuerpo: (await r.json()) as Record<string, unknown>,
    cookies: {},
  });
  const alerta = dialogo.getByRole('alert');
  await expect(alerta).not.toBeEmpty();
  e.mensajes.push((await alerta.innerText()).trim());
}

Cuando('Guarda sin destinatarios', async ({ page, mundo }) => {
  await guardarCon(page, mundo, '');
});

Cuando('Guarda con 11 destinatarios', async ({ page, mundo }) => {
  const lista = Array.from({ length: 11 }, (_, k) => `persona${k}@andina.pe`).join(', ');
  await guardarCon(page, mundo, lista);
});

Cuando('Guarda con el destinatario «maria@»', async ({ page, mundo }) => {
  await guardarCon(page, mundo, 'maria@');
});

Entonces('Las tres veces responde 422 y no se programa nada', async ({ page, mundo }) => {
  const e = avance(mundo);
  expect(e.respuestas.map((r) => r.estado)).toEqual([422, 422, 422]);
  expect(e.mensajes).toEqual([
    'Agrega al menos un destinatario.',
    'Puedes agregar hasta 10 destinatarios.',
    'maria@ no es un correo válido.',
  ]);
  expect(
    await bd().reporteProgramado.count({ where: { empresa_id: exigir(e.empresa, 'la empresa') } }),
  ).toBe(0);
  // El diálogo sigue abierto y la lista de envíos automáticos no aparece.
  await expect(page.getByRole('heading', { name: /Envíos automáticos activos/ })).toHaveCount(0);
});

// ── CP-REP-07 · «⬇ PDF» del Tablero abre el reporte de avance (P-101) ────────

Dado('la admin de Empresa Andina en el Tablero', async ({ page, mundo }) => {
  const e = avance(mundo);
  const a = await andina(mundo);
  const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
  const plan = ['vigente', 'vigente', 'por_vencer', 'vencido'] as const;
  for (const [i, situacion] of plan.entries()) {
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, a.sedes.lima, `Trabajador ${i}`),
      sst.id,
      situacion,
    );
  }
  await iniciarSesionEnNavegador(page, a.maria);
  await abrirTablero(page);
  e.tablero = await valorIndicador(page, 'Cumplimiento general');
});

Cuando('Pulsa «⬇ PDF»', async ({ page }) => {
  await page.getByRole('link', { name: 'PDF', exact: true }).click();
  // El Tablero de la consola (CP-REP-12, T-69 #410) abre el «Consolidado» con ?desde=consola.
  await expect(page).toHaveURL(/\/admin\/reportes\/avance\/imprimir(\?desde=consola)?$/);
  await expect(page.getByRole('heading', { name: '1. Indicadores clave (KPIs)' })).toBeVisible({
    timeout: 20_000,
  });
});

Entonces(
  'Se abre el reporte de avance de Empresa Andina con la marca FeSeguros',
  async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: 'Empresa Andina S.A.C.', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('Reporte de avance de capacitación', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByRole('img', { name: 'FeSeguros' })).toBeVisible();
    await expect(page.getByText('Escuela de Prevención').first()).toBeVisible();
    await expect(
      page.locator('article footer').getByText('Plataforma operada por NOVIT Learning'),
    ).toBeVisible();
  },
);

Entonces('Su cumplimiento coincide con el del Tablero', async ({ page, mundo }) => {
  expect(await valorIndicador(page, 'Cumplimiento general')).toBe(
    exigir(avance(mundo).tablero, 'el Tablero'),
  );
});

Entonces('Se puede guardar con Imprimir → Guardar como PDF', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Imprimir / Guardar como PDF' })).toBeEnabled();
  // Al imprimir se ocultan la barra y el botón; el documento entra en A4.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: 'Imprimir / Guardar como PDF' })).toBeHidden();
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await page.emulateMedia({ media: 'screen' });
});

Entonces('La pantalla funciona en 360 px de ancho', async ({ page, mundo }) => {
  // CP-PRO-15 (cursos-trabajador.ts, T-53 #372) usa el mismo paso con su propia revisión.
  const propia = mundo.revisar360 as ((p: typeof page) => Promise<void>) | undefined;
  if (propia !== undefined) {
    await propia(page);
    return;
  }
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByRole('button', { name: 'Imprimir / Guardar como PDF' })).toBeVisible();
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(360);
});

// ── CP-REP-06 · Tablero según el alcance (P-99, P-108) ───────────────────────

interface TableroAlcance {
  alcance: string;
  empresa: { id: string } | null;
  cumplimiento: Cumplimiento;
  por_sede: (Cumplimiento & {
    sede_id: string | null;
    nombre: string;
    empresa_id: string | null;
  })[];
}

interface EstadoAlcance {
  semilla?: { empresa: string; aseguradora: string; lima: string };
  cuentas?: Record<'admin' | 'supervisora' | 'aseguradora' | 'trabajador', string>;
  tableros?: Partial<Record<string, RespuestaApi>>;
  otraAseguradora?: RespuestaApi;
}

const alcance = (mundo: Mundo): EstadoAlcance => mundo;

const tableroDe = (r: RespuestaApi | undefined): TableroAlcance => {
  expect(r?.estado, JSON.stringify(r?.cuerpo)).toBe(200);
  return r?.cuerpo as unknown as TableroAlcance;
};

Dado(
  'la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros y un trabajador',
  async ({ mundo }) => {
    const e = alcance(mundo);
    const admin = await adminDeLaSemilla(mundo);
    const empresa = exigir(avance(mundo).empresa, 'la empresa');
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
    const lima = await bd().sede.findFirstOrThrow({
      where: { empresa_id: empresa, nombre: 'Planta Lima' },
      select: { id: true },
    });
    const cuenta = (nombres: string, roles: { clave: string; sede?: string }[]) =>
      crearUsuario(empresa, {
        nombres,
        paterno: 'Prueba',
        email: correoUnico(nombres.toLowerCase()),
        verificado: true,
        clave: CLAVE_E2E,
        roles,
      });
    const supervisora = await cuenta('Rosa', [{ clave: 'supervisor', sede: lima.id }]);
    const trabajador = await cuenta('Norma', [{ clave: 'trabajador' }]);
    // El admin de FeSeguros es una cuenta de la aseguradora, sin empresa (decisión #58).
    const deAseguradora = await cuenta('Valeria', [{ clave: 'admin_aseguradora' }]);
    await bd().usuario.update({
      where: { id: deAseguradora },
      data: { empresa_id: null, sede_id: null, aseguradora_id },
    });
    e.semilla = { empresa, aseguradora: aseguradora_id, lima: lima.id };
    e.cuentas = { admin, supervisora, aseguradora: deAseguradora, trabajador };
  },
);

Cuando(exacto('Cada uno llama a GET /v1/tablero'), async ({ mundo }) => {
  const e = alcance(mundo);
  e.tableros = {};
  for (const [quien, id] of Object.entries(exigir(e.cuentas, 'las cuentas'))) {
    e.tableros[quien] = await api('GET', '/tablero', { token: await tokenDe(id) });
  }
});

Cuando(
  'El admin de FeSeguros lo pide con el empresa_id de una empresa de otra aseguradora',
  async ({ mundo }) => {
    const e = alcance(mundo);
    // crearEmpresa crea la empresa en una aseguradora nueva.
    const otra = await crearEmpresa('Minera del Sur S.A.');
    const token = await tokenDe(exigir(e.cuentas, 'las cuentas').aseguradora);
    e.otraAseguradora = await api('GET', `/tablero?empresa_id=${otra}`, { token });
  },
);

Entonces(
  'La admin ve los indicadores de toda su empresa y el avance de sus 4 sedes',
  ({ mundo }) => {
    const e = alcance(mundo);
    const t = tableroDe(e.tableros?.admin);
    expect(t.alcance).toBe('empresa');
    expect(t.empresa?.id).toBe(exigir(e.semilla, 'la semilla').empresa);
    expect(t.cumplimiento.asignados).toBeGreaterThan(0);
    expect(t.por_sede.map((s) => s.nombre).sort()).toEqual(
      ['Administración', 'Planta Lima', 'Sede Arequipa', 'Unidad Minera Sur'].sort(),
    );
    // Toda la empresa: las sedes suman el cumplimiento general.
    const suma = (k: 'asignados' | 'cumplen') => t.por_sede.reduce((n, s) => n + s[k], 0);
    expect([suma('asignados'), suma('cumplen')]).toEqual([
      t.cumplimiento.asignados,
      t.cumplimiento.cumplen,
    ]);
  },
);

Entonces('La supervisora ve los de Planta Lima', ({ mundo }) => {
  const e = alcance(mundo);
  const t = tableroDe(e.tableros?.supervisora);
  expect(t.alcance).toBe('sede');
  const lima = exigir(e.semilla, 'la semilla').lima;
  expect(t.por_sede.map((s) => s.sede_id)).toEqual([lima]);
  const deLaAdmin = tableroDe(e.tableros?.admin).por_sede.find((s) => s.sede_id === lima);
  const { asignados, cumplen, porcentaje } = t.cumplimiento;
  expect({ asignados, cumplen, porcentaje }).toEqual({
    asignados: deLaAdmin?.asignados,
    cumplen: deLaAdmin?.cumplen,
    porcentaje: deLaAdmin?.porcentaje,
  });
});

Entonces('El admin de FeSeguros ve el consolidado de sus empresas', async ({ mundo }) => {
  const e = alcance(mundo);
  const t = tableroDe(e.tableros?.aseguradora);
  expect(t.alcance).toBe('aseguradora');
  expect(t.empresa).toBeNull();
  // El consolidado incluye a Empresa Andina y a las demás empresas activas de FeSeguros.
  const admin = tableroDe(e.tableros?.admin);
  expect(t.cumplimiento.asignados).toBeGreaterThanOrEqual(admin.cumplimiento.asignados);
  const empresas = new Set(t.por_sede.map((s) => s.empresa_id));
  expect(empresas.has(exigir(e.semilla, 'la semilla').empresa)).toBe(true);
  const ajenas = await bd().empresa.count({
    where: {
      id: { in: [...empresas].filter((x): x is string => typeof x === 'string') },
      aseguradora_id: { not: exigir(e.semilla, 'la semilla').aseguradora },
    },
  });
  expect(ajenas).toBe(0);
});

// El mismo texto está en CP-CAL-08 (calificaciones.ts): este vale solo para CP-REP-06.
Entonces('El trabajador recibe 403 SIN_PERMISO', { tags: '@CP-REP-06' }, ({ mundo }) => {
  const r = alcance(mundo).tableros?.trabajador;
  expect(r?.estado).toBe(403);
  expect((r?.cuerpo.error as { codigo?: string } | undefined)?.codigo).toBe('SIN_PERMISO');
});

Entonces('La empresa de otra aseguradora responde 404 NO_ENCONTRADO', ({ mundo }) => {
  const r = alcance(mundo).otraAseguradora;
  expect(r?.estado).toBe(404);
  expect((r?.cuerpo.error as { codigo?: string } | undefined)?.codigo).toBe('NO_ENCONTRADO');
});

// ── CP-REP-08 · Contenido del reporte de avance (P-100) ──────────────────────

/**
 * Cursos obligatorios asignados en la empresa (universo de RN-REP-04): con matrícula no cerrada de
 * un usuario que no está inactivo ni eliminado.
 */
async function obligatoriosAsignados(empresa: string): Promise<Set<string>> {
  const filas = await bd().matricula.findMany({
    where: {
      empresa_id: empresa,
      estado: { not: 'cerrado' },
      curso: { obligatorio: true },
      usuario: { estado: { not: 'inactivo' }, eliminado_en: null },
    },
    distinct: ['curso_id'],
    select: { curso_id: true },
  });
  return new Set(filas.map((f) => f.curso_id));
}

Dado('la semilla de Empresa Andina', async ({ mundo }) => {
  await adminDeLaSemilla(mundo);
});

Cuando('La admin abre el reporte de avance', async ({ page, mundo }) => {
  const e = avance(mundo);
  const admin = await adminDeLaSemilla(mundo);
  const r = await api('GET', '/reportes/avance', { token: await tokenDe(admin) });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  e.reporte = r.cuerpo as unknown as ReporteApi;
  await iniciarSesionEnNavegador(page, admin);
  await abrirImprimible(page);
});

Entonces(
  'Muestra la razón social, el RUC 20512345671, el periodo y la fecha de emisión',
  async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: 'Empresa Andina S.A.C.', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText(
        /^Periodo: \d\d \w{3} \d{4} – \d\d \w{3} \d{4} · Emitido: \d\d \w{3} \d{4} · RUC 20512345671$/,
      ),
    ).toBeVisible();
  },
);

Entonces(
  'Muestra cumplimiento general, trabajadores al día «X de N», con cursos vencidos, certificados por vencer, horas de capacitación, nota promedio, cursos activos y certificados vigentes',
  async ({ page, mundo }) => {
    const r = exigir(avance(mundo).reporte, 'el reporte');
    for (const titulo of [
      'Cumplimiento general',
      'Trabajadores al día',
      'Con cursos vencidos',
      'Cert. por vencer',
      'Horas de capacitación',
      'Nota promedio',
      'Cursos activos',
      'Certificados vigentes',
    ]) {
      await expect(indicador(page, titulo)).toBeVisible();
    }
    const t = r.indicadores.trabajadores;
    expect(await valorIndicador(page, 'Trabajadores al día')).toBe(String(t.al_dia));
    await expect(indicador(page, 'Trabajadores al día')).toContainText(`de ${t.trabajadores}`);
  },
);

Entonces('No muestra «vs mes anterior»', async ({ page }) => {
  await expect(page.getByText(/vs mes anterior/i)).toHaveCount(0);
});

Entonces(
  exacto(
    'Trae cumplimiento por área, ranking de las 4 sedes, los cursos críticos (hasta 5, los obligatorios con menor cumplimiento) y los 10 trabajadores con menor cumplimiento',
  ),
  async ({ page, mundo }) => {
    const r = exigir(avance(mundo).reporte, 'el reporte');
    const filas = (seccion: string) =>
      page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: seccion }) })
        .locator('tbody tr');
    await expect(filas('2. Cumplimiento por área')).not.toHaveCount(0);
    await expect(filas('3. Ranking de sedes')).toHaveCount(4);
    // Los cursos críticos son hasta 5, los obligatorios con menor cumplimiento (RN-REP-04): con menos
    // de 5 obligatorios asignados, son todos. La semilla tiene 3, así que el reporte trae 3 (#95 B8;
    // texto del caso aprobado en P-131, #248).
    const obligatorios = await obligatoriosAsignados(exigir(avance(mundo).empresa, 'la empresa'));
    expect(r.cursos_criticos).toHaveLength(Math.min(5, obligatorios.size));
    for (const c of r.cursos_criticos) expect(obligatorios.has(c.curso_id)).toBe(true);
    const deCriticos = r.cursos_criticos.map((c) => c.porcentaje ?? 0);
    expect(deCriticos).toEqual([...deCriticos].sort((x, y) => x - y));
    await expect(filas('4. Cursos más críticos')).toHaveCount(r.cursos_criticos.length);
    await expect(filas('5. Detalle por trabajador (muestra)')).toHaveCount(10);
    expect(r.por_sede).toHaveLength(4);
    // Los 10 de la muestra son los de menor cumplimiento.
    const porcentajes = r.trabajadores.map((t) => t.avance.porcentaje ?? 0);
    expect(porcentajes).toEqual([...porcentajes].sort((x, y) => x - y));
    await expect(
      page.getByText(
        `Muestra de 10 de ${r.trabajadores.length} trabajadores. El detalle completo va en el Excel.`,
      ),
    ).toBeVisible();
  },
);

Entonces('El pie dice «Plataforma operada por NOVIT Learning»', async ({ page }) => {
  await expect(
    page.locator('article footer').getByText('Plataforma operada por NOVIT Learning'),
  ).toBeVisible();
});

Entonces(exacto('Cada cifra de cumplimiento coincide con GET /v1/tablero'), async ({ mundo }) => {
  const e = avance(mundo);
  const r = exigir(e.reporte, 'el reporte');
  const t = await api('GET', '/tablero', {
    token: await tokenDe(exigir(e.admin, 'la admin')),
  });
  expect(t.estado).toBe(200);
  const tablero = t.cuerpo as unknown as TableroApi;
  expect(r.indicadores.cumplimiento).toEqual(tablero.cumplimiento);
  expect(r.indicadores.trabajadores).toEqual(tablero.trabajadores);
  expect(r.indicadores.vencimientos).toEqual(tablero.vencimientos);
  const sedes = (g: (Cumplimiento & { id?: string | null; sede_id?: string | null })[]) =>
    g.map((s) => [s.id ?? s.sede_id, s.cumplen, s.asignados, s.porcentaje]);
  expect(sedes(r.por_sede)).toEqual(sedes(tablero.por_sede));
  const cursos = (g: (Cumplimiento & { curso_id: string })[]) =>
    g.map((c) => [c.curso_id, c.cumplen, c.asignados, c.porcentaje]);
  expect(cursos(r.cursos_criticos)).toEqual(cursos(tablero.cursos_criticos));
});

// ── CP-REP-09 · Excel del reporte de avance (P-101) ──────────────────────────

Cuando(
  exacto('La admin pulsa «⬇ Excel» en Reportes (POST /v1/reportes/avance/excel)'),
  async ({ page, mundo }) => {
    const e = avance(mundo);
    await iniciarSesionEnNavegador(page, await adminDeLaSemilla(mundo));
    await abrirReportes(page);
    const respuesta = page.waitForResponse(
      (r) => r.url().endsWith('/v1/reportes/avance/excel') && r.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Excel', exact: true }).click();
    const r = await respuesta;
    expect(r.status()).toBe(202);
    const cuerpo = (await r.json()) as { id: string; expira_en: string; estado: string };
    expect(cuerpo.estado).toBe('pendiente');
    e.exportacion = {
      id: cuerpo.id,
      archivo: Buffer.alloc(0),
      expira_en: cuerpo.expira_en,
      creado_en: Date.now(),
    };
  },
);

Cuando('Consulta la exportación hasta que esté lista', async ({ page, mundo }) => {
  const e = avance(mundo);
  const x = exigir(e.exportacion, 'la exportación');
  const token = await tokenDe(exigir(e.admin, 'la admin'));
  let url = '';
  await expect
    .poll(
      async () => {
        const r = await api('GET', `/exportaciones/${x.id}`, { token });
        url = typeof r.cuerpo.url === 'string' ? r.cuerpo.url : '';
        return r.cuerpo.estado;
      },
      { timeout: 60_000 },
    )
    .toBe('lista');
  // La pantalla también muestra el enlace.
  await expect(page.getByRole('link', { name: /^Descargar reporte-avance-/ })).toBeVisible({
    timeout: 30_000,
  });
  const descarga = await page.request.get(url);
  expect(descarga.status()).toBe(200);
  x.archivo = await descarga.body();
});

Entonces('El archivo tiene las hojas «Indicadores» y «Trabajadores»', async ({ mundo }) => {
  const x = exigir(avance(mundo).exportacion, 'la exportación');
  const libro = new (excel().Workbook)();
  await libro.xlsx.load(new Uint8Array(x.archivo).buffer);
  expect(libro.worksheets.map((h) => h.name)).toEqual(['Indicadores', 'Trabajadores']);
});

Entonces(
  exacto(
    '«Trabajadores» trae los 48 trabajadores, con su avance, por vencer, nota promedio y estado (Al día, Atrasado o Vencido)',
  ),
  async ({ mundo }) => {
    const x = exigir(avance(mundo).exportacion, 'la exportación');
    const libro = new (excel().Workbook)();
    await libro.xlsx.load(new Uint8Array(x.archivo).buffer);
    const hoja = exigir(libro.getWorksheet('Trabajadores'), 'la hoja Trabajadores');
    expect(hoja.getRow(1).values).toEqual([
      undefined,
      'DNI',
      'Trabajador',
      'Cargo',
      'Sede',
      'Área',
      'Cumplidos',
      'Asignados',
      'Avance %',
      'Por vencer',
      'Nota promedio',
      'Estado',
    ]);
    expect(hoja.actualRowCount - 1).toBe(48);
    const estados = new Set<string>();
    hoja.eachRow((fila, n) => {
      if (n > 1) estados.add(fila.getCell(11).text);
    });
    expect([...estados].every((s) => ['Al día', 'Atrasado', 'Vencido'].includes(s))).toBe(true);
  },
);

Entonces('El enlace de descarga vence a las 24 horas', ({ mundo }) => {
  const x = exigir(avance(mundo).exportacion, 'la exportación');
  const horas = (new Date(x.expira_en).getTime() - x.creado_en) / HORA_MS;
  expect(horas).toBeGreaterThan(23.9);
  expect(horas).toBeLessThanOrEqual(24.01);
});

// ── CP-REP-10 · Programado por WhatsApp solo a quien aceptó (RN-NOT-05, P-102) ──

/** La integración de WhatsApp de la plataforma (aseguradora_id nulo). */
async function integracionWhatsapp(activa: boolean): Promise<void> {
  const datos = { activa, estado: activa ? ('conectada' as const) : ('desactivada' as const) };
  const fila = await bd().integracion.findFirst({
    where: { tipo: 'whatsapp', aseguradora_id: null },
  });
  if (fila === null) {
    await bd().integracion.create({
      data: { tipo: 'whatsapp', config: {}, secretos_cifrados: Buffer.from(''), ...datos },
    });
  } else {
    await bd().integracion.update({ where: { id: fila.id }, data: datos });
  }
}

const celularUnico = (): string => `9${String(randomInt(10_000_000, 99_999_999))}`;

Dado(
  'la integración de WhatsApp conectada, Norma con acepta_whatsapp = true y otro trabajador con acepta_whatsapp = false',
  async ({ mundo, bloquear }) => {
    // La integración es de toda la plataforma: un escenario a la vez la cambia.
    await bloquear('integracion-whatsapp');
    const e = avance(mundo);
    const a = await andina(mundo);
    await maria(mundo);
    const fila = await bd().integracion.findFirst({
      where: { tipo: 'whatsapp', aseguradora_id: null },
    });
    e.integracionPrevia = fila && { id: fila.id, activa: fila.activa, estado: fila.estado };
    await integracionWhatsapp(true);
    const norma = {
      id: await crearTrabajador(a.empresa, a.sedes.lima, 'Norma'),
      celular: celularUnico(),
    };
    const otro = {
      id: await crearTrabajador(a.empresa, a.sedes.lima, 'Óscar'),
      celular: celularUnico(),
    };
    await bd().usuario.update({
      where: { id: norma.id },
      data: { celular: `+51${norma.celular}`, acepta_whatsapp: true },
    });
    await bd().usuario.update({
      where: { id: otro.id },
      data: { celular: `+51${otro.celular}`, acepta_whatsapp: false },
    });
    e.norma = norma;
    e.otro = otro;
  },
);

Cuando(
  'La admin programa el reporte semanal por WhatsApp al celular de Norma',
  async ({ mundo }) => {
    const e = avance(mundo);
    const { antes, r } = await programar(await maria(mundo), {
      canal: 'whatsapp',
      destinatarios: [exigir(e.norma, 'Norma').celular],
    });
    e.respuestas.push(r);
    if (r.estado === 201) e.semanal = { antes, p: r.cuerpo as unknown as Programado };
  },
);

Cuando('Programa otro al celular del otro trabajador', async ({ mundo }) => {
  const e = avance(mundo);
  const { r } = await programar(await maria(mundo), {
    canal: 'whatsapp',
    destinatarios: [exigir(e.otro, 'el otro trabajador').celular],
  });
  e.respuestas.push(r);
});

Cuando('Programa uno de tipo calificaciones por correo', async ({ mundo }) => {
  const e = avance(mundo);
  const { r } = await programar(await maria(mundo), {
    tipo: 'calificaciones',
    destinatarios: [correoUnico('gerencia')],
  });
  e.respuestas.push(r);
});

Cuando('Desactivan la integración de WhatsApp y programa otro por WhatsApp', async ({ mundo }) => {
  const e = avance(mundo);
  await integracionWhatsapp(false);
  const { r } = await programar(await maria(mundo), {
    canal: 'whatsapp',
    destinatarios: [exigir(e.norma, 'Norma').celular],
  });
  e.respuestas.push(r);
  // Deja la integración como estaba (en la semilla, desactivada).
  const previa = e.integracionPrevia;
  if (previa) {
    await bd().integracion.update({
      where: { id: previa.id },
      data: { activa: previa.activa, estado: previa.estado as 'desactivada' },
    });
  }
});

Entonces('El primero se guarda para el próximo lunes a las 08:00, hora de Lima', ({ mundo }) => {
  const e = avance(mundo);
  expect(e.respuestas[0]?.estado, JSON.stringify(e.respuestas[0]?.cuerpo)).toBe(201);
  const s = exigir(e.semanal, 'el programado');
  expect(s.p.destinatarios).toEqual([`+51${exigir(e.norma, 'Norma').celular}`]);
  expect(s.p.proxima_ejecucion).toBe(proximaEsperada('semanal', s.antes).toISOString());
});

Entonces(
  exacto('El segundo responde 422 con «{celular} no aceptó recibir WhatsApp de la plataforma.»'),
  ({ mundo }) => {
    const e = avance(mundo);
    const r = exigir(e.respuestas[1], 'la segunda respuesta');
    expect(r.estado).toBe(422);
    const error = r.cuerpo.error as { fields: { mensaje: string }[] };
    expect(error.fields[0]?.mensaje).toBe(
      `${exigir(e.otro, 'el otro').celular} no aceptó recibir WhatsApp de la plataforma.`,
    );
  },
);

Entonces(
  'El de calificaciones responde 422 «Por ahora solo se programa el reporte de avance.»',
  ({ mundo }) => {
    const r = exigir(avance(mundo).respuestas[2], 'la tercera respuesta');
    expect(r.estado).toBe(422);
    const error = r.cuerpo.error as { fields: { mensaje: string }[] };
    expect(error.fields[0]?.mensaje).toBe('Por ahora solo se programa el reporte de avance.');
  },
);

Entonces(
  'Con la integración desactivada responde 409 «WhatsApp no está activo en la plataforma.»',
  ({ mundo }) => {
    const r = exigir(avance(mundo).respuestas[3], 'la cuarta respuesta');
    expect(r.estado).toBe(409);
    expect(mensajeError(r)).toBe('WhatsApp no está activo en la plataforma.');
  },
);

// ── CP-REP-11 · Quién ve y quién exporta (RN-REP-01, P-99, P-101) ────────────

Dado(
  'un trabajador, la supervisora de Planta Lima, la admin de Empresa Andina y el admin de FeSeguros',
  async ({ mundo }) => {
    const e = avance(mundo);
    const a = await andina(mundo);
    const callao = await crearSede(a.empresa, 'Planta Callao');
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, a.sedes.lima, 'Rosa'),
      sst.id,
      'vigente',
    );
    await conCertificado(
      a.empresa,
      await crearTrabajador(a.empresa, callao, 'Elena'),
      sst.id,
      'vencido',
    );
    const cuenta = (nombres: string, roles: { clave: string; sede?: string }[]) =>
      crearUsuario(a.empresa, {
        nombres,
        paterno: 'Prueba',
        sede: a.sedes.lima,
        email: correoUnico(nombres.toLowerCase()),
        verificado: true,
        clave: CLAVE_E2E,
        roles,
      });
    const aseguradora = await cuenta('Valeria', [{ clave: 'admin_aseguradora' }]);
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: a.empresa } });
    await bd().usuario.update({
      where: { id: aseguradora },
      data: { empresa_id: null, sede_id: null, aseguradora_id },
    });
    e.empresa = a.empresa;
    e.roles = {
      trabajador: await cuenta('Norma', [{ clave: 'trabajador' }]),
      supervisora: await cuenta('Pilar', [
        { clave: 'supervisor', sede: a.sedes.lima },
        { clave: 'trabajador' },
      ]),
      admin: a.maria,
      aseguradora,
    };
  },
);

const conEmpresaSiEsAseguradora = (rol: string, empresa: string) =>
  rol === 'aseguradora' ? `?empresa_id=${empresa}` : '';

Cuando(exacto('Cada uno llama a GET /v1/reportes/avance'), async ({ mundo }) => {
  const e = avance(mundo);
  const empresa = exigir(e.empresa, 'la empresa');
  e.vistas = {};
  for (const [rol, id] of Object.entries(exigir(e.roles, 'las cuentas'))) {
    e.vistas[rol] = await api('GET', `/reportes/avance${conEmpresaSiEsAseguradora(rol, empresa)}`, {
      token: await tokenDe(id),
    });
  }
});

Cuando(exacto('Cada uno pide el Excel (POST /v1/reportes/avance/excel)'), async ({ mundo }) => {
  const e = avance(mundo);
  const empresa = exigir(e.empresa, 'la empresa');
  e.excels = {};
  for (const [rol, id] of Object.entries(exigir(e.roles, 'las cuentas'))) {
    e.excels[rol] = await api('POST', '/reportes/avance/excel', {
      token: await tokenDe(id),
      cuerpo: rol === 'aseguradora' ? { empresa_id: empresa } : {},
    });
  }
});

Cuando('La supervisora pide programar un envío', async ({ mundo }) => {
  const e = avance(mundo);
  const { r } = await programar(exigir(e.roles, 'las cuentas').supervisora, {
    destinatarios: [correoUnico('gerencia')],
  });
  e.programarSupervisora = r;
});

Entonces('El trabajador recibe 403 en todo', async ({ mundo }) => {
  const e = avance(mundo);
  expect(e.vistas?.trabajador?.estado).toBe(403);
  expect(e.excels?.trabajador?.estado).toBe(403);
  const token = await tokenDe(exigir(e.roles, 'las cuentas').trabajador);
  expect((await api('GET', '/reportes/programados', { token })).estado).toBe(403);
  expect((await api('POST', '/reportes/avance/pdf', { token, cuerpo: {} })).estado).toBe(403);
});

Entonces(
  'La supervisora ve el reporte de Planta Lima, y el Excel y la programación le responden 403',
  ({ mundo }) => {
    const e = avance(mundo);
    const vista = exigir(e.vistas?.supervisora, 'la vista de la supervisora');
    expect(vista.estado).toBe(200);
    const r = vista.cuerpo as unknown as ReporteApi & { alcance: string };
    expect(r.alcance).toBe('sede');
    expect(r.por_sede.map((s) => s.nombre)).toEqual(['Planta Lima']);
    expect(r.indicadores.cumplimiento).toEqual({ asignados: 1, cumplen: 1, porcentaje: 100 });
    expect(e.excels?.supervisora?.estado).toBe(403);
    expect(e.programarSupervisora?.estado).toBe(403);
  },
);

Entonces(
  exacto('La admin y el admin de FeSeguros (con empresa_id) ven el reporte y generan el Excel'),
  async ({ mundo }) => {
    const e = avance(mundo);
    for (const rol of ['admin', 'aseguradora']) {
      const vista = exigir(e.vistas?.[rol], `la vista de ${rol}`);
      expect(vista.estado, JSON.stringify(vista.cuerpo)).toBe(200);
      const r = vista.cuerpo as unknown as ReporteApi;
      expect(r.empresa?.razon_social).toBe('Empresa Andina S.A.C.');
      expect(r.indicadores.cumplimiento).toEqual({ asignados: 2, cumplen: 1, porcentaje: 50 });
      const x = exigir(e.excels?.[rol], `el Excel de ${rol}`);
      expect(x.estado, JSON.stringify(x.cuerpo)).toBe(202);
      expect(x.cuerpo.tipo).toBe('reporte_avance_xlsx');
      const token = await tokenDe(exigir(e.roles, 'las cuentas')[rol as 'admin']);
      await expect
        .poll(
          async () =>
            (await api('GET', `/exportaciones/${String(x.cuerpo.id)}`, { token })).cuerpo.estado,
          { timeout: 60_000 },
        )
        .toBe('lista');
    }
    // Sin empresa_id, el admin de FeSeguros recibe 422 «Elige la empresa.».
    const sin = await api('POST', '/reportes/avance/excel', {
      token: await tokenDe(exigir(e.roles, 'las cuentas').aseguradora),
      cuerpo: {},
    });
    expect(sin.estado).toBe(422);
    expect((sin.cuerpo.error as { fields: { mensaje: string }[] }).fields[0]?.mensaje).toBe(
      'Elige la empresa.',
    );
  },
);
