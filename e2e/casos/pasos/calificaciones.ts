/**
 * Pasos de HU-A06 · Calificaciones (#72): CP-CAL-01 a 07 (calificaciones-y-certificados.feature).
 * CP-CAL-01 a 05 usan la semilla de Empresa Andina (48 trabajadores, 247 calificaciones, Silvia
 * Ponce con DNI 47706962) con una admin de empresa nueva; CP-CAL-06 y 07 crean su propia empresa.
 * La parte «Requieren acción» de CP-EVA-05 está en evaluacion-rendir.ts.
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';
import type ExcelJS from 'exceljs';
import type JSZip from 'jszip';
import {
  type Andina,
  bd,
  CLAVE_E2E,
  correoUnico,
  correosPara,
  crearAndina,
  crearUsuario,
  credencialesDe,
} from '../datos.js';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { certificarEn, sumarMeses } from '../datos-certificados.js';
import { crearCategoria, crearCurso } from '../datos-cursos.js';
import {
  enviar,
  fechaYHoraLima,
  HORA,
  iniciar,
  matricularCompleto,
  prepararRendicion,
  type Rendicion,
  rendir,
  responder,
  trabajadorDe,
} from '../datos-evaluacion.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature (paréntesis, llaves y barras incluidos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

/** RN-CER-08: columnas del Excel y del CSV, en este orden. */
const COLUMNAS = [
  'DNI',
  'Trabajador',
  'Cargo',
  'Sede',
  'Curso',
  'Obligatorio',
  'Avance %',
  'Nota final (0-20)',
  'Intentos',
  'Estado',
  'Fecha de evaluación',
  'Vence recertificación',
  'Días para vencer',
  'Certificado',
];

const RUC_ANDINA_SEMILLA = '20512345671';
const RUTA = '/admin/calificaciones';

/** exceljs se carga con require (ver datos.ts: el cargador ESM de playwright-bdd falla). */
const excel = (): typeof ExcelJS => createRequire(import.meta.url)('exceljs') as typeof ExcelJS;
const zip = (): typeof JSZip => createRequire(import.meta.url)('jszip') as typeof JSZip;

/**
 * Valor guardado (`<v>`) de cada celda de la columna `columna` de la primera hoja, por fila. exceljs
 * pierde al leer el resultado 0 de una fórmula, aunque el archivo lo trae; aquí se lee del XML.
 */
async function valoresGuardados(archivo: Buffer, columna: string): Promise<Map<number, string>> {
  const libro = await zip().loadAsync(archivo);
  const xml = await exigir(libro.file('xl/worksheets/sheet1.xml') ?? undefined, 'la hoja').async(
    'string',
  );
  const valores = new Map<number, string>();
  // Celdas con contenido (no las vacías `<c r=".." s=".."/>`), con o sin atributos.
  const patron = new RegExp(`<c r="${columna}(\\d+)"([^>/]*)>(.*?)</c>`, 'g');
  for (const [, fila, , contenido] of xml.matchAll(patron)) {
    const v = /<v>([^<]*)<\/v>/.exec(contenido ?? '')?.[1];
    if (v !== undefined) valores.set(Number(fila), v);
  }
  return valores;
}

interface Resumen {
  indicadores: {
    promedio: number | null;
    evaluaciones: number;
    aprobacion_pct: number | null;
    desaprobados: number;
    recertificacion: { total: number };
    pendientes: { total: number };
  };
  por_curso: { id: string; nombre: string }[];
  por_sede: { id: string; nombre: string }[];
  filas_filtradas: number;
  filas_total: number;
}

interface Estado {
  admin?: string;
  empresa?: string;
  andina?: Andina;
  primero?: Rendicion;
  segundo?: string;
  enviadoEn?: Date;
  resumen?: Resumen;
  cursos?: number;
  archivo?: Buffer;
  nombre?: string;
  alcances?: Alcances;
  cursoId?: string;
  recertificacion?: EstadoRecertificacion;
}

const estado = (mundo: Mundo): Estado => mundo;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

/** Admin de empresa nueva en la Empresa Andina de la semilla (no tiene matrículas). */
async function adminDeLaSemilla(mundo: Mundo): Promise<string> {
  const e = estado(mundo);
  if (e.admin !== undefined) return e.admin;
  const empresa = await bd().empresa.findUnique({
    where: { ruc: RUC_ANDINA_SEMILLA },
    select: { id: true },
  });
  if (empresa === null) throw new Error('Falta la semilla de Empresa Andina (pnpm semilla).');
  e.empresa = empresa.id;
  e.admin = await crearUsuario(empresa.id, {
    nombres: 'Rocío',
    paterno: 'Salas',
    email: correoUnico('rocio.salas'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
  return e.admin;
}

async function resumenApi(usuario: string, consulta = ''): Promise<Resumen> {
  const r = await api('GET', `/calificaciones/resumen${consulta}`, {
    token: await tokenDe(usuario),
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as unknown as Resumen;
}

async function abrir(page: Page, usuario: string): Promise<void> {
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto(RUTA);
  await expect(page.getByRole('heading', { name: 'Distribución de notas' })).toBeVisible({
    // Con la CI cargada, el primer resumen puede tardar unos segundos.
    timeout: 20_000,
  });
}

/** Pide la exportación con el botón, espera el enlace «Descargar» y baja el archivo. */
async function descargar(page: Page, boton: RegExp): Promise<{ archivo: Buffer; nombre: string }> {
  await page.getByRole('button', { name: boton }).click();
  const enlace = page.getByRole('link', { name: /^Descargar / });
  await expect(enlace).toBeVisible({ timeout: 60_000 });
  const url = exigir((await enlace.getAttribute('href')) ?? undefined, 'el enlace');
  const nombre = ((await enlace.textContent()) ?? '').replace(/^Descargar /, '');
  const r = await page.request.get(url);
  expect(r.status()).toBe(200);
  return { archivo: await r.body(), nombre };
}

async function hojaDe(archivo: Buffer): Promise<ExcelJS.Worksheet> {
  const libro = new (excel().Workbook)();
  await libro.xlsx.load(new Uint8Array(archivo).buffer);
  return exigir(libro.getWorksheet('Calificaciones'), 'la hoja Calificaciones');
}

/** Filas de datos del Excel (desde la fila 6) como texto, por DNI. */
async function filasExcel(archivo: Buffer): Promise<Map<string, string[][]>> {
  const hoja = await hojaDe(archivo);
  const filas = new Map<string, string[][]>();
  hoja.eachRow((fila, n) => {
    if (n <= 5) return;
    const valores = COLUMNAS.map((_, i) => fila.getCell(i + 1).text);
    const dni = valores[0] ?? '';
    filas.set(dni, [...(filas.get(dni) ?? []), valores]);
  });
  return filas;
}

// ── CP-CAL-01 · Dashboard de calificaciones ───────────────────────────────────

Dado(exacto('48 trabajadores y 247 calificaciones (datos de prueba)'), async ({ mundo }) => {
  const admin = await adminDeLaSemilla(mundo);
  const resumen = await resumenApi(admin);
  expect(resumen.filas_total).toBe(247);
  const r = await api('GET', '/calificaciones?vista=trabajador', { token: await tokenDe(admin) });
  expect(r.cuerpo.total).toBe(48);
  estado(mundo).resumen = resumen;
});

Cuando(exacto('Abre Calificaciones'), async ({ page, mundo }) => {
  await abrir(page, await adminDeLaSemilla(mundo));
});

Entonces(
  exacto('KPIs: promedio general, % aprobación, desaprobados, recertificación, pendientes'),
  async ({ page, mundo }) => {
    const i = exigir(estado(mundo).resumen, 'el resumen').indicadores;
    const kpis = page.getByRole('list', { name: 'Indicadores' });
    const valor = (titulo: string) =>
      kpis.getByRole('listitem').filter({ hasText: titulo }).locator('strong');
    await expect(valor('Promedio general')).toHaveText(i.promedio?.toFixed(1) ?? '—');
    await expect(valor('Aprobación')).toHaveText(`${i.aprobacion_pct ?? '—'}%`);
    await expect(valor('Desaprobados')).toHaveText(String(i.desaprobados));
    await expect(valor('Recertificación')).toHaveText(String(i.recertificacion.total));
    await expect(valor('Pendientes')).toHaveText(String(i.pendientes.total));
  },
);

Entonces(
  exacto('Gráficos de distribución y aprobación por curso y sede'),
  async ({ page, mundo }) => {
    const r = exigir(estado(mundo).resumen, 'el resumen');
    await expect(page.getByRole('heading', { name: 'Distribución de notas' })).toBeVisible();
    const porCurso = page.getByRole('region', { name: 'Aprobación por curso' });
    const porSede = page.getByRole('region', { name: 'Aprobación por sede' });
    await expect(porCurso.getByRole('button')).toHaveCount(r.por_curso.length);
    await expect(porSede.getByRole('button')).toHaveCount(r.por_sede.length);
  },
);

Entonces(
  exacto('Lista por trabajador ordenada: primero los que requieren acción'),
  async ({ page, mundo }) => {
    const admin = await adminDeLaSemilla(mundo);
    const r = await api('GET', '/calificaciones?vista=trabajador', { token: await tokenDe(admin) });
    const datos = r.cuerpo.datos as { usuario: { nombre: string }; requiere_accion: boolean }[];
    const primeroSin = datos.findIndex((t) => !t.requiere_accion);
    expect(primeroSin).toBeGreaterThan(0);
    expect(datos.slice(primeroSin).some((t) => t.requiere_accion)).toBe(false);
    await expect(
      page.getByText('48 trabajadores · primero los que requieren acción'),
    ).toBeVisible();
    // La pantalla muestra el mismo orden que la API.
    const filas = page
      .getByRole('list', { name: 'Trabajadores' })
      .getByRole('button', { expanded: false });
    for (const [k, t] of datos.slice(0, 5).entries()) {
      await expect(filas.nth(k)).toContainText(t.usuario.nombre);
    }
  },
);

// ── CP-CAL-02 · Filtro por gráfico ────────────────────────────────────────────

Dado(exacto('el dashboard abierto'), async ({ page, mundo }) => {
  const admin = await adminDeLaSemilla(mundo);
  estado(mundo).resumen = await resumenApi(admin);
  await abrir(page, admin);
});

Cuando(exacto('Pulsa «Trabajos en altura» en el gráfico por curso'), async ({ page, mundo }) => {
  const porCurso = page.getByRole('region', { name: 'Aprobación por curso' });
  estado(mundo).cursos = await porCurso.getByRole('button').count();
  await porCurso.getByRole('button', { name: /^Trabajos en altura/ }).click();
});

Entonces(exacto('Toda la pantalla se filtra por ese curso'), async ({ page, mundo }) => {
  const r = exigir(estado(mundo).resumen, 'el resumen');
  const curso = exigir(
    r.por_curso.find((c) => c.nombre === 'Trabajos en altura'),
    'el curso Trabajos en altura',
  );
  await expect(page.getByLabel('Curso', { exact: true })).toHaveValue(curso.id);
  const filtrado = await resumenApi(await adminDeLaSemilla(mundo), `?curso_id=${curso.id}`);
  await expect(
    page
      .getByRole('list', { name: 'Indicadores' })
      .getByText(`de 20 · ${filtrado.indicadores.evaluaciones} evaluaciones`),
  ).toBeVisible();
  // La lista (vista detalle) solo trae filas de ese curso.
  await page.getByRole('button', { name: 'Detalle' }).click();
  const celdas = page.locator('td[data-etiqueta="Curso"]');
  await expect(celdas.first()).toBeVisible();
  for (const texto of await celdas.allTextContents()) expect(texto).toBe('Trabajos en altura');
});

Entonces(
  exacto('El gráfico por curso sigue mostrando todos los cursos'),
  async ({ page, mundo }) => {
    const porCurso = page.getByRole('region', { name: 'Aprobación por curso' });
    await expect(porCurso.getByRole('button')).toHaveCount(
      exigir(estado(mundo).cursos, 'los cursos'),
    );
    await expect(porCurso.getByRole('button', { name: /^Trabajos en altura/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
);

// ── CP-CAL-03 · Buscar por DNI ────────────────────────────────────────────────

Cuando(exacto('Escribe 47706962 en el buscador'), async ({ page }) => {
  await page.getByRole('searchbox', { name: 'Buscar por nombre o DNI' }).fill('47706962');
});

Entonces(exacto('Aparece solo Silvia Ponce'), async ({ page }) => {
  await expect(page.getByText('1 trabajador · primero los que requieren acción')).toBeVisible();
  const filas = page
    .getByRole('list', { name: 'Trabajadores' })
    .getByRole('button', { expanded: false });
  await expect(filas).toHaveCount(1);
  await expect(filas.first()).toContainText('Silvia Ponce');
  await expect(filas.first()).toContainText('DNI 47706962');
});

// ── CP-CAL-04 · Exportar Excel completo (RN-CER-08) ───────────────────────────

Dado(exacto('filtros activos (curso = Trabajos en altura)'), async ({ page, mundo }) => {
  const admin = await adminDeLaSemilla(mundo);
  const r = await resumenApi(admin);
  estado(mundo).resumen = r;
  await abrir(page, admin);
  const curso = exigir(
    r.por_curso.find((c) => c.nombre === 'Trabajos en altura'),
    'el curso',
  );
  await page.getByLabel('Curso', { exact: true }).selectOption(curso.id);
  await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
});

Cuando(exacto('Pulsa «Exportar Excel · todas las calificaciones»'), async ({ page, mundo }) => {
  const { archivo, nombre } = await descargar(page, /^⬇ Exportar Excel · todas las calificaciones/);
  estado(mundo).archivo = archivo;
  estado(mundo).nombre = nombre;
});

Entonces(
  exacto('El Excel trae todas las filas (247), no solo las filtradas'),
  async ({ mundo }) => {
    const e = estado(mundo);
    expect(e.nombre).toMatch(/^calificaciones-empresa-andina-s-a-c-\d{4}-\d{2}-\d{2}\.xlsx$/);
    const hoja = await hojaDe(exigir(e.archivo, 'el Excel'));
    expect(hoja.rowCount - 5).toBe(247);
    expect(hoja.getCell('A4').text).toMatch(/^247 registros · 48 trabajadores/);
  },
);

Entonces(exacto('Columnas en el orden de RN-CER-08'), async ({ mundo }) => {
  const hoja = await hojaDe(exigir(estado(mundo).archivo, 'el Excel'));
  expect(COLUMNAS.map((_, i) => hoja.getRow(5).getCell(i + 1).text)).toEqual(COLUMNAS);
});

Entonces(
  exacto('Notas < 14 en rojo; encabezado fijo; filtros en encabezado'),
  async ({ mundo }) => {
    const hoja = await hojaDe(exigir(estado(mundo).archivo, 'el Excel'));
    let bajas = 0;
    hoja.eachRow((fila, n) => {
      const nota = fila.getCell(8).value;
      if (n <= 5 || typeof nota !== 'number') return;
      const color = fila.getCell(8).font.color?.argb;
      if (nota < 14) {
        bajas++;
        expect(color).toBe('FFB42318');
      } else {
        expect(color).not.toBe('FFB42318');
      }
    });
    expect(bajas).toBeGreaterThan(0);
    expect(hoja.views[0]).toMatchObject({ state: 'frozen', ySplit: 5 });
    expect(hoja.autoFilter).toBe('A5:N252');
  },
);

Entonces(exacto('«Días para vencer» calculado con la fecha de corte'), async ({ mundo }) => {
  const archivo = exigir(estado(mundo).archivo, 'el Excel');
  const hoja = await hojaDe(archivo);
  const guardados = await valoresGuardados(archivo, 'M');
  expect(hoja.getCell('A3').text).toBe('Fecha de corte (editable)');
  const corte = hoja.getCell('C3').value as Date;
  let revisadas = 0;
  hoja.eachRow((fila, n) => {
    const vence = fila.getCell(12).value;
    if (n <= 5 || !(vence instanceof Date)) return;
    const dias = fila.getCell(13).value as { formula: string };
    expect(dias.formula).toBe(`IF(L${n}="","",L${n}-$C$3)`);
    // Incluye el 0 del certificado que vence el mismo día del corte.
    expect(Number(guardados.get(n))).toBe(
      Math.round((vence.getTime() - corte.getTime()) / (24 * HORA)),
    );
    revisadas++;
  });
  expect(revisadas).toBeGreaterThan(0);
});

// ── CP-CAL-05 · Exportar solo lo filtrado ─────────────────────────────────────

Dado(exacto('filtro «Requieren acción» activo'), async ({ page, mundo }) => {
  const admin = await adminDeLaSemilla(mundo);
  await abrir(page, admin);
  await page.getByRole('button', { name: /^Requieren acción · \d+$/ }).click();
  estado(mundo).resumen = await resumenApi(admin, '?estado=requieren_accion');
});

Cuando(exacto('Pulsa «Exportar solo lo filtrado»'), async ({ page, mundo }) => {
  const { archivo, nombre } = await descargar(page, /^⬇ Exportar solo lo filtrado/);
  estado(mundo).archivo = archivo;
  estado(mundo).nombre = nombre;
});

Entonces(exacto('Descarga CSV con separador ; y tildes correctas (UTF-8 con BOM)'), ({ mundo }) => {
  const e = estado(mundo);
  expect(e.nombre).toMatch(/\.csv$/);
  const archivo = exigir(e.archivo, 'el CSV');
  expect([...archivo.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const texto = archivo.toString('utf8').slice(1);
  expect(texto.split('\r\n')[0]).toBe(COLUMNAS.map((c) => `"${c}"`).join(';'));
  expect(texto).toContain('Fecha de evaluación');
});

Entonces(exacto('Mismo número de filas que la vista'), async ({ page, mundo }) => {
  const r = exigir(estado(mundo).resumen, 'el resumen');
  const lineas = exigir(estado(mundo).archivo, 'el CSV').toString('utf8').trimEnd().split('\r\n');
  expect(lineas.length - 1).toBe(r.filas_filtradas);
  await expect(
    page.getByRole('button', { name: `Requieren acción · ${r.filas_filtradas}` }),
  ).toBeVisible();
});

// ── CP-CAL-06 · Exportación grande en cola (RN-CER-09) ────────────────────────

Dado(exacto('más de 5,000 calificaciones'), async ({ mundo }) => {
  const andina = await crearAndina();
  estado(mundo).andina = andina;
  const categoria = await crearCategoria(`Grande ${correoUnico('c').slice(0, 8)}`);
  const cursos: string[] = [];
  for (let k = 1; k <= 6; k++) {
    const c = await crearCurso({
      titulo: `Curso grande ${k}`,
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 1,
    });
    cursos.push(c.id);
  }
  const usuarios = Array.from({ length: 840 }, (_, k) => ({
    id: randomUUID(),
    empresa_id: andina.empresa,
    sede_id: andina.sedes.lima,
    tipo_documento: 'dni' as const,
    nro_documento: String(60_000_000 + k),
    nombres: 'Trabajador',
    apellido_paterno: `Número ${k + 1}`,
    estado: 'activo' as const,
    origen: 'manual' as const,
    debe_cambiar_password: false,
  }));
  await bd().usuario.createMany({ data: usuarios });
  await bd().matricula.createMany({
    data: usuarios.flatMap((u) =>
      cursos.map((curso) => ({
        empresa_id: andina.empresa,
        usuario_id: u.id,
        curso_id: curso,
        origen: 'admin' as const,
        estado: 'no_iniciado' as const,
        nota_minima: 14,
        version_curso: 1,
      })),
    ),
  });
});

Cuando(exacto('Exporta'), async ({ page, mundo }) => {
  const andina = exigir(estado(mundo).andina, 'la empresa');
  await abrir(page, andina.maria);
  await page
    .getByRole('button', { name: /^⬇ Exportar Excel · todas las calificaciones \(5040\)$/ })
    .click();
});

Entonces(exacto('Mensaje «Te enviaremos el archivo por correo»'), async ({ page }) => {
  await expect(page.getByText(/^Te enviaremos el archivo por correo/)).toBeVisible({
    timeout: 60_000,
  });
});

/** RN-NOT-02: de 21:00 a 07:00 de Lima los avisos esperan a las 07:00 en la cola (T-24, #193). */
function esDeNocheEnLima(): boolean {
  const hora = Number(
    new Intl.DateTimeFormat('es-PE', {
      timeZone: 'America/Lima',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
  return hora >= 21 || hora < 7;
}

Entonces(exacto('Correo con enlace que vence en 24 h'), async ({ mundo }) => {
  const andina = exigir(estado(mundo).andina, 'la empresa');
  const { email } = credencialesDe(andina.maria);
  // El aviso queda en la campana con el enlace a la exportación, y el correo en la bitácora.
  await expect
    .poll(
      async () =>
        (
          await bd().notificacion.findFirst({
            where: { usuario_id: andina.maria, tipo: 'exportacion' },
            select: { enlace: true },
          })
        )?.enlace ?? '',
      { timeout: 120_000 },
    )
    .toMatch(/^\/exportaciones\/[0-9a-f-]{36}$/);
  const envio = await bd().envioMensaje.findFirstOrThrow({
    where: { usuario_id: andina.maria, plantilla: { clave: 'exportacion_lista' } },
    select: { estado: true },
  });
  if (esDeNocheEnLima()) {
    // De noche el correo espera a las 07:00 (RN-NOT-02): queda en cola.
    expect(['en_cola', 'enviado']).toContain(envio.estado);
  } else {
    await expect
      .poll(
        async () =>
          (await correosPara(email)).filter((c) => c.asunto === 'Tu exportación está lista').length,
        { timeout: 120_000 },
      )
      .toBe(1);
    const [correo] = (await correosPara(email)).filter(
      (c) => c.asunto === 'Tu exportación está lista',
    );
    const texto = exigir(correo, 'el correo').texto;
    expect(texto).toMatch(/\/exportaciones\/[0-9a-f-]{36}/);
    expect(texto).toContain('vence en 24 horas');
  }
  // Las 5,040 filas no se quedan en la base: los consolidados de otros escenarios las leerían.
  await bd().matricula.deleteMany({ where: { empresa_id: andina.empresa } });
  await bd().usuario.deleteMany({ where: { empresa_id: andina.empresa, email: null } });
});

// ── CP-CAL-07 · «Desaprobado» con intentos disponibles (RN-CER-07) ────────────

Dado(
  exacto(
    'un trabajador con avance 100 %, un intento con nota 12.0 y 2 intentos disponibles, y otro con avance 100 % sin intentos',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    e.andina = await crearAndina();
    const r = await prepararRendicion(e.andina, { nombres: 'Rosa', paterno: 'Quispe' });
    const intento = await iniciar(r.usuario, r.matricula);
    await responder(r.usuario, intento, 6);
    const enviado = await enviar(r.usuario, intento.id);
    expect(enviado.resultado?.nota).toBe(12);
    e.primero = r;
    const uno = await bd().intento.findFirstOrThrow({
      where: { matricula_id: r.matricula },
      select: { enviado_en: true },
    });
    e.enviadoEn = exigir(uno.enviado_en ?? undefined, 'el envío');
    e.segundo = await trabajadorDe(e.andina.empresa, 'Óscar', 'Benites');
    await matricularCompleto(e.andina.empresa, e.segundo, r.curso);
  },
);

Cuando(exacto('Abre Calificaciones y filtra «Requieren acción»'), async ({ page, mundo }) => {
  await abrir(page, exigir(estado(mundo).andina, 'la empresa').maria);
  await page.getByRole('button', { name: 'Detalle' }).click();
  await page.getByRole('button', { name: /^Requieren acción · \d+$/ }).click();
});

Cuando(exacto('Exporta el Excel'), async ({ page, mundo }) => {
  const { archivo } = await descargar(page, /^⬇ Exportar Excel · todas las calificaciones/);
  estado(mundo).archivo = archivo;
});

const textoPuedeRendir = (mundo: Mundo): string => {
  const desde = new Date(exigir(estado(mundo).enviadoEn, 'el envío').getTime() + 24 * HORA);
  return `Puede volver a rendir el ${fechaYHoraLima(desde).fecha}`;
};

Entonces(
  exacto('El primero aparece como Desaprobado, con «Puede volver a rendir el {fecha}»'),
  async ({ page, mundo }) => {
    const fila = page.getByRole('row').filter({ hasText: 'Rosa Quispe' });
    await expect(fila).toHaveCount(1);
    await expect(fila.locator('td[data-etiqueta="Estado"]')).toContainText('Desaprobado');
    await expect(fila.locator('td[data-etiqueta="Estado"]')).toContainText(textoPuedeRendir(mundo));
    await expect(fila.locator('td[data-etiqueta="Nota"]')).toHaveText('12.0');
  },
);

Entonces(exacto('El segundo figura En curso y no está en «Requieren acción»'), async ({ page }) => {
  await expect(page.getByRole('row').filter({ hasText: 'Óscar Benites' })).toHaveCount(0);
  await page.getByRole('button', { name: /^En curso · \d+$/ }).click();
  const fila = page.getByRole('row').filter({ hasText: 'Óscar Benites' });
  await expect(fila.locator('td[data-etiqueta="Estado"]')).toContainText('En curso');
});

Entonces(exacto('El Excel muestra lo mismo'), async ({ mundo }) => {
  const e = estado(mundo);
  const filas = await filasExcel(exigir(e.archivo, 'el Excel'));
  const dni = async (id: string) =>
    (await bd().usuario.findUniqueOrThrow({ where: { id }, select: { nro_documento: true } }))
      .nro_documento;
  const [rosa] = filas.get(await dni(exigir(e.primero, 'el primero').usuario)) ?? [];
  expect(rosa?.[9]).toBe(`Desaprobado · ${textoPuedeRendir(mundo)}`);
  expect(rosa?.[7]).toBe('12');
  const [oscar] = filas.get(await dni(exigir(e.segundo, 'el segundo'))) ?? [];
  expect(oscar?.[9]).toBe('En curso');
});

Entonces(exacto('La matrícula del primero sigue en completado'), async ({ mundo }) => {
  const m = await bd().matricula.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).primero, 'el primero').matricula },
    select: { estado: true },
  });
  expect(m.estado).toBe('completado');
});

// ── CP-CAL-08 · Calificaciones según el alcance (RN-SEG-08; P-99, P-107) ──────

interface Alcances {
  admin: string;
  supervisora: string;
  feseguros: string;
  trabajador: string;
  otra: string;
  respuestas: Record<string, { lista: RespuestaApi; resumen: RespuestaApi }>;
  exportaSupervisora?: RespuestaApi;
  sinEmpresa?: RespuestaApi;
  conEmpresa?: RespuestaApi;
}

const alcances = (mundo: Mundo): Alcances => exigir(estado(mundo).alcances, 'las cuentas');

Dado(
  exacto(
    'la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros, un trabajador y el admin de otra empresa',
  ),
  async ({ mundo }) => {
    const admin = await adminDeLaSemilla(mundo);
    const empresa = exigir(estado(mundo).empresa, 'la empresa');
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
    const lima = await bd().sede.findFirstOrThrow({
      where: { empresa_id: empresa, nombre: 'Planta Lima' },
      select: { id: true },
    });
    const cuenta = (nombres: string, paterno: string, roles: { clave: string; sede?: string }[]) =>
      crearUsuario(empresa, {
        nombres,
        paterno,
        sede: roles.some((r) => r.clave === 'supervisor') ? lima.id : null,
        email: correoUnico(nombres.toLowerCase()),
        verificado: true,
        clave: CLAVE_E2E,
        roles,
      });
    const supervisora = await cuenta('Carla', 'Núñez', [{ clave: 'supervisor', sede: lima.id }]);
    // Sin matrículas: no cambia las 247 calificaciones de la semilla.
    const trabajador = await cuenta('Hugo', 'Llanos', [{ clave: 'trabajador' }]);
    // Admin de la aseguradora: cuenta sin empresa (decisión #58).
    const feseguros = await cuenta('Valeria', 'Rojas', [{ clave: 'admin_aseguradora' }]);
    await bd().usuario.update({
      where: { id: feseguros },
      data: { empresa_id: null, sede_id: null, aseguradora_id },
    });
    const otra = (await crearAndina()).maria;
    estado(mundo).alcances = { admin, supervisora, feseguros, trabajador, otra, respuestas: {} };
  },
);

Cuando(
  exacto('Cada uno llama a GET /v1/calificaciones y a GET /v1/calificaciones/resumen'),
  async ({ mundo }) => {
    const a = alcances(mundo);
    for (const usuario of [a.admin, a.supervisora, a.feseguros, a.trabajador, a.otra]) {
      const token = await tokenDe(usuario);
      a.respuestas[usuario] = {
        lista: await api('GET', '/calificaciones?vista=detalle', { token }),
        resumen: await api('GET', '/calificaciones/resumen', { token }),
      };
    }
  },
);

Cuando(
  exacto('La supervisora pide exportar (POST /v1/calificaciones/exportaciones)'),
  async ({ mundo }) => {
    const a = alcances(mundo);
    a.exportaSupervisora = await api('POST', '/calificaciones/exportaciones', {
      token: await tokenDe(a.supervisora),
      cuerpo: { tipo: 'calificaciones_xlsx' },
      cabeceras: { 'Idempotency-Key': randomUUID() },
    });
  },
);

Cuando(
  exacto('El admin de FeSeguros exporta sin empresa_id y luego con la de Empresa Andina'),
  async ({ mundo }) => {
    const a = alcances(mundo);
    const token = await tokenDe(a.feseguros);
    a.sinEmpresa = await api('POST', '/calificaciones/exportaciones', {
      token,
      cuerpo: { tipo: 'calificaciones_xlsx' },
      cabeceras: { 'Idempotency-Key': randomUUID() },
    });
    a.conEmpresa = await api('POST', '/calificaciones/exportaciones', {
      token,
      cuerpo: { tipo: 'calificaciones_xlsx', empresa_id: estado(mundo).empresa },
      cabeceras: { 'Idempotency-Key': randomUUID() },
    });
  },
);

const respuestasDe = (mundo: Mundo, usuario: string) =>
  exigir(alcances(mundo).respuestas[usuario], 'la respuesta');

interface FilaApi {
  empresa: { id: string };
  usuario: { sede: { nombre: string } | null };
}

Entonces(exacto('La admin ve las 247 filas de su empresa'), ({ mundo }) => {
  const { lista, resumen } = respuestasDe(mundo, alcances(mundo).admin);
  expect(lista.estado).toBe(200);
  expect(lista.cuerpo.total).toBe(247);
  expect(resumen.cuerpo.filas_total).toBe(247);
});

Entonces(
  exacto('La supervisora ve solo las filas de Planta Lima, y su exportación responde 403'),
  async ({ mundo }) => {
    const a = alcances(mundo);
    const { lista, resumen } = respuestasDe(mundo, a.supervisora);
    expect(lista.estado).toBe(200);
    const enLima = await bd().matricula.groupBy({
      by: ['usuario_id', 'curso_id'],
      where: {
        empresa_id: estado(mundo).empresa,
        estado: { not: 'cerrado' },
        usuario: { eliminado_en: null, sede: { nombre: 'Planta Lima' } },
      },
    });
    expect(lista.cuerpo.total).toBe(enLima.length);
    expect(resumen.cuerpo.filas_total).toBe(enLima.length);
    const filas = lista.cuerpo.datos as FilaApi[];
    expect(filas.every((f) => f.usuario.sede?.nombre === 'Planta Lima')).toBe(true);
    expect(exigir(a.exportaSupervisora, 'la exportación').estado).toBe(403);
  },
);

Entonces(
  exacto(
    'El admin de FeSeguros ve sus empresas; sin empresa_id la exportación responde 422 «Elige la empresa.» y con ella se genera',
  ),
  async ({ mundo }) => {
    const a = alcances(mundo);
    const { lista } = respuestasDe(mundo, a.feseguros);
    expect(lista.estado).toBe(200);
    const empresa = exigir(estado(mundo).empresa, 'la empresa');
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
    const suyas = new Set(
      (await bd().empresa.findMany({ where: { aseguradora_id }, select: { id: true } })).map(
        (e) => e.id,
      ),
    );
    expect(lista.cuerpo.total).toBeGreaterThanOrEqual(247);
    for (const f of lista.cuerpo.datos as FilaApi[]) expect(suyas.has(f.empresa.id)).toBe(true);
    const sin = exigir(a.sinEmpresa, 'la exportación sin empresa');
    expect(sin.estado).toBe(422);
    expect(sin.cuerpo.error).toMatchObject({
      fields: [{ campo: 'empresa_id', mensaje: 'Elige la empresa.' }],
    });
    const con = exigir(a.conEmpresa, 'la exportación con empresa');
    expect(con.estado, JSON.stringify(con.cuerpo)).toBe(202);
    expect(con.cuerpo.filas).toBe(247);
  },
);

Entonces(exacto('El trabajador recibe 403 SIN_PERMISO'), ({ mundo }) => {
  const { lista, resumen } = respuestasDe(mundo, alcances(mundo).trabajador);
  for (const r of [lista, resumen]) {
    expect(r.estado).toBe(403);
    expect((r.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
  }
});

Entonces(
  exacto('El admin de la otra empresa no ve ninguna fila de Empresa Andina'),
  async ({ mundo }) => {
    const a = alcances(mundo);
    const { lista, resumen } = respuestasDe(mundo, a.otra);
    expect(lista.estado).toBe(200);
    expect(lista.cuerpo.total).toBe(0);
    expect(resumen.cuerpo.filas_total).toBe(0);
    const pedida = await api(
      'GET',
      `/calificaciones?empresa_id=${exigir(estado(mundo).empresa, 'la empresa')}`,
      { token: await tokenDe(a.otra) },
    );
    expect(pedida.estado).toBe(404);
  },
);

// ── CP-CAL-10 · Indicadores con notas decimales y nota mínima propia (P-107) ──

Dado(
  exacto(
    'cuatro filas con nota 10.5, 13.9, 14.0 y 17.0, todas con nota mínima 14.0, y una quinta con nota 15.0 y nota mínima 16.0',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    estado(mundo).andina = andina;
    const categoria = await crearCategoria(`Notas ${correoUnico('c').slice(0, 8)}`);
    const curso = await crearCurso({
      titulo: 'Trabajos en altura',
      categoria: categoria.id,
      empresa: andina.empresa,
      lecciones: 1,
    });
    estado(mundo).cursoId = curso.id;
    const filas: [number, number][] = [
      [10.5, 14],
      [13.9, 14],
      [14.0, 14],
      [17.0, 14],
      [15.0, 16],
    ];
    for (const [k, [nota, minima]] of filas.entries()) {
      const usuario = await trabajadorDe(andina.empresa, 'Trabajador', `Nota ${k + 1}`);
      await bd().matricula.create({
        data: {
          empresa_id: andina.empresa,
          usuario_id: usuario,
          curso_id: curso.id,
          origen: 'admin',
          estado: 'completado',
          avance_pct: 100,
          nota_final: nota,
          nota_minima: minima,
          intentos_usados: 1,
          version_curso: 1,
        },
      });
    }
  },
);

Cuando(exacto('La admin abre Calificaciones filtrada por esas filas'), async ({ page, mundo }) => {
  await abrir(page, exigir(estado(mundo).andina, 'la empresa').maria);
  await page
    .getByLabel('Curso', { exact: true })
    .selectOption(exigir(estado(mundo).cursoId, 'el curso'));
  await expect(page.getByRole('button', { name: 'Limpiar filtros' })).toBeVisible();
});

Entonces(
  exacto('La distribución cuenta 1 en 0–10, 1 en 11–13, 2 en 14–16 y 1 en 17–20'),
  async ({ page }) => {
    const barras = page
      .getByRole('region', { name: 'Distribución de notas' })
      .getByRole('listitem');
    for (const texto of ['0–10: 1', '11–13: 1', '14–16: 2', '17–20: 1']) {
      await expect(barras.and(page.getByLabel(texto, { exact: true }))).toHaveCount(1);
    }
  },
);

const kpi = (page: Page, titulo: string) =>
  page.getByRole('list', { name: 'Indicadores' }).getByRole('listitem').filter({ hasText: titulo });

Entonces(exacto('La aprobación es 40 % (2 de 5)'), async ({ page }) => {
  await expect(kpi(page, 'Aprobación').locator('strong')).toHaveText('40%');
  await expect(kpi(page, 'Aprobación')).toContainText('2 de 5 aprobaron');
});

Entonces(exacto('El promedio general es 14.1'), async ({ page }) => {
  await expect(kpi(page, 'Promedio general').locator('strong')).toHaveText('14.1');
  await expect(kpi(page, 'Promedio general')).toContainText('de 20 · 5 evaluaciones');
});

// ── CP-CAL-09 · Una fila por trabajador y curso con recertificación (P-96) ────
//
// Con datos propios (#95 B7): el escenario cambia la recertificación de David y CP-CAL-01 a 05 leen
// la semilla en paralelo. La empresa del escenario reproduce lo que importa de la semilla: David
// Pari con RCP por vencer y su recertificación al 40 %, y 247 calificaciones en total.

interface EstadoRecertificacion {
  andina: Andina;
  david: Rendicion;
  dni: string;
  anterior: string;
  recert: string;
  antes?: { excel: Map<string, string[][]>; filas: number; vista: string };
  despues?: { excel: Map<string, string[][]>; filas: number };
}

const recertificacion = (mundo: Mundo): EstadoRecertificacion =>
  exigir(estado(mundo).recertificacion, 'el escenario de David');

/** Abre Calificaciones como la admin y baja el Excel completo. */
async function abrirYExportar(page: Page, e: EstadoRecertificacion) {
  await abrir(page, e.andina.maria);
  const { archivo } = await descargar(page, /^⬇ Exportar Excel · todas las calificaciones/);
  const hoja = await hojaDe(archivo);
  return { excel: await filasExcel(archivo), filas: hoja.rowCount - 5 };
}

Dado(
  exacto(
    'David Pari con RCP por vencer (nota 15.0, 1 intento) y su matrícula de recertificación en_curso al 40 %',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const david = await prepararRendicion(andina, {
      titulo: 'Primeros auxilios y RCP',
      nombres: 'David',
      paterno: 'Pari',
    });
    await bd().matricula.update({
      where: { id: david.matricula },
      data: { estado: 'aprobado', avance_pct: 100, nota_final: 15, intentos_usados: 1 },
    });
    const hoy = new Date(`${new Date(Date.now() - 5 * HORA).toISOString().slice(0, 10)}T00:00:00Z`);
    const vence = new Date(hoy.getTime() + 10 * 24 * HORA);
    const anterior = await certificarEn(david.matricula, {
      estado: 'por_vencer',
      emitido: sumarMeses(vence, -12),
      vence,
      nota: 15,
    });
    const recert = await bd().matricula.create({
      data: {
        empresa_id: andina.empresa,
        usuario_id: david.usuario,
        curso_id: david.curso,
        origen: 'recertificacion',
        estado: 'en_curso',
        avance_pct: 40,
        nota_minima: 14,
        version_curso: 1,
      },
    });
    await bd().recertificacion.create({
      data: {
        certificado_anterior_id: anterior.id,
        matricula_nueva_id: recert.id,
        generada_en: new Date(),
      },
    });
    // 246 calificaciones más (82 trabajadores × 3 cursos): 247 con la de David, como la semilla.
    const cursos: string[] = [];
    const categoria = await crearCategoria(`Recertificación ${correoUnico('c').slice(0, 8)}`);
    for (const titulo of ['Uso correcto de EPP', 'Trabajos en altura', 'Prevención de incendios']) {
      cursos.push(
        (
          await crearCurso({
            titulo,
            categoria: categoria.id,
            empresa: andina.empresa,
            lecciones: 1,
          })
        ).id,
      );
    }
    const base = 50_000_000 + Math.floor(Math.random() * 40_000_000);
    const usuarios = Array.from({ length: 82 }, (_, k) => ({
      id: randomUUID(),
      empresa_id: andina.empresa,
      sede_id: andina.sedes.lima,
      tipo_documento: 'dni' as const,
      nro_documento: String(base + k),
      nombres: 'Trabajador',
      apellido_paterno: `Número ${k + 1}`,
      estado: 'activo' as const,
      origen: 'manual' as const,
      debe_cambiar_password: false,
    }));
    await bd().usuario.createMany({ data: usuarios });
    await bd().matricula.createMany({
      data: usuarios.flatMap((u) =>
        cursos.map((curso) => ({
          empresa_id: andina.empresa,
          usuario_id: u.id,
          curso_id: curso,
          origen: 'admin' as const,
          estado: 'no_iniciado' as const,
          nota_minima: 14,
          version_curso: 1,
        })),
      ),
    });
    const { nro_documento } = await bd().usuario.findUniqueOrThrow({
      where: { id: david.usuario },
    });
    estado(mundo).recertificacion = {
      andina,
      david,
      dni: nro_documento,
      anterior: anterior.codigo,
      recert: recert.id,
    };
  },
);

Cuando(exacto('La admin abre Calificaciones y exporta el Excel'), async ({ page, mundo }) => {
  const e = recertificacion(mundo);
  const { excel, filas } = await abrirYExportar(page, e);
  // La vista por trabajador, con la fila de David expandida.
  const fila = page
    .getByRole('list', { name: 'Trabajadores' })
    .getByRole('button', { expanded: false })
    .filter({ hasText: 'David Pari' });
  await fila.click();
  const vista = page.getByText(/^Recertificación: /);
  await expect(vista).toBeVisible();
  e.antes = { excel, filas, vista: (await vista.textContent()) ?? '' };
});

Cuando(exacto('David aprueba la recertificación con 18.0'), async ({ mundo }) => {
  const e = recertificacion(mundo);
  // Termina las lecciones (RN-PRO-05) y aprueba con 9 de 10: nota 18.0.
  await bd().matricula.update({
    where: { id: e.recert },
    data: { estado: 'completado', avance_pct: 100 },
  });
  const r = await rendir({ ...e.david, matricula: e.recert }, 9);
  expect(r.resultado).toMatchObject({ aprobado: true, nota: 18 });
});

Cuando(exacto('La admin vuelve a abrir Calificaciones'), async ({ page, mundo }) => {
  const e = recertificacion(mundo);
  await page.context().clearCookies();
  e.despues = await abrirYExportar(page, e);
});

Entonces(
  exacto(
    'Hay una sola fila de David en RCP: «Por vencer», avance 100 %, nota 15.0, 1 intento y el certificado anterior',
  ),
  ({ mundo }) => {
    const e = recertificacion(mundo);
    const filas = exigir(e.antes, 'la primera apertura').excel.get(e.dni) ?? [];
    expect(filas).toHaveLength(1);
    const [fila] = filas;
    const col = (nombre: string) => fila?.[COLUMNAS.indexOf(nombre)];
    expect(col('Curso')).toMatch(/^Primeros auxilios y RCP/);
    expect(col('Estado')).toBe('Por vencer');
    // El Excel guarda el avance como fracción con formato de porcentaje: 1 = 100 %.
    expect(Number(col('Avance %'))).toBe(1);
    // Número con formato «0.0» en el Excel.
    expect(Number(col('Nota final (0-20)'))).toBe(15);
    expect(Number(col('Intentos'))).toBe(1);
    expect(col('Certificado')).toBe(e.anterior);
  },
);

Entonces(
  exacto('La vista por trabajador muestra «Recertificación: En curso · 40 %»'),
  ({ mundo }) => {
    expect(exigir(recertificacion(mundo).antes, 'la primera apertura').vista.trim()).toBe(
      'Recertificación: En curso · 40 %',
    );
  },
);

Entonces(exacto('El Excel sigue con 247 filas'), ({ mundo }) => {
  const e = recertificacion(mundo);
  expect(exigir(e.antes, 'la primera apertura').filas).toBe(247);
  expect(exigir(e.despues, 'la segunda apertura').filas).toBe(247);
});

Entonces(
  exacto('Después de aprobar, la fila muestra «Aprobado», nota 18.0 y el certificado nuevo'),
  async ({ mundo }) => {
    const e = recertificacion(mundo);
    const nuevo = await bd().certificado.findUniqueOrThrow({ where: { matricula_id: e.recert } });
    const filas = exigir(e.despues, 'la segunda apertura').excel.get(e.dni) ?? [];
    expect(filas).toHaveLength(1);
    const [fila] = filas;
    const col = (nombre: string) => fila?.[COLUMNAS.indexOf(nombre)];
    expect(col('Estado')).toBe('Aprobado');
    expect(Number(col('Nota final (0-20)'))).toBe(18);
    expect(col('Certificado')).toBe(nuevo.codigo);
    expect(nuevo.codigo).not.toBe(e.anterior);
    // Las 246 calificaciones de relleno no se quedan en la base: los consolidados de otros
    // escenarios las leerían (como CP-CAL-06).
    await bd().matricula.deleteMany({
      where: { empresa_id: e.andina.empresa, usuario: { email: null } },
    });
    await bd().usuario.deleteMany({ where: { empresa_id: e.andina.empresa, email: null } });
  },
);
