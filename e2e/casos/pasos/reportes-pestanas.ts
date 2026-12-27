/**
 * Pasos de CP-REP-13 a CP-REP-15 (T-83 #438; P-178 #433, punto 4; P-183 #454): las pestañas «Por
 * curso» y «Certificados y vencimientos» de Reportes, en el portal admin y en la consola por empresa.
 * «La pantalla funciona en 360 px de ancho» es un paso compartido de reportes.ts: cada escenario deja
 * su revisión en `mundo.revisar360`.
 */
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { api, iniciarSesionEnNavegador, type RespuestaApi, tokenDe } from '../datos-acceso.js';
import { superadminEnNavegador } from '../datos-integraciones.js';
import {
  abrirReportes,
  certificar,
  conCertificado,
  crearCursoReporte,
  crearSede,
  crearTrabajador,
  type CursoReporte,
  enDias,
  hoyLima,
  matricular,
  valorIndicador,
} from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

type Pestana = 'Por curso' | 'Certificados y vencimientos';

interface Lectura {
  curso: string[];
  vigentes: string;
}

interface Estado {
  andina?: Andina;
  epp?: CursoReporte;
  rcp?: CursoReporte;
  cuentas?: { supervisora: string; trabajador: string; otroAdmin: string };
  indicadores?: { vigentes: string; porVencer: string };
  lecturas?: Record<string, Lectura>;
  respuestas?: Record<'trabajador' | 'otroAdmin', RespuestaApi[]>;
}

const estado = (mundo: Mundo): Estado => mundo;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

async function elegir(page: Page, pestana: Pestana): Promise<void> {
  await page.getByRole('tab', { name: pestana }).click();
  await expect(
    page.getByRole('heading', {
      name: pestana === 'Por curso' ? /^Avance y aprobación por curso/ : /^Vencimientos por mes/,
    }),
  ).toBeVisible({ timeout: 20_000 });
}

/** Celdas de un curso: inscritos, avance, aprobación y nota promedio. */
const celdas = async (page: Page, curso: string): Promise<string[]> =>
  (await page.getByRole('row').filter({ hasText: curso }).getByRole('cell').allInnerTexts()).map(
    (t) => t.replace(/\s+/g, ' ').trim(),
  );

/** Tarjeta de la pestaña de certificados: «Vigentes», «Por vencer» o «Vencidos». */
const total = async (page: Page, titulo: string): Promise<string> =>
  (
    await page
      .getByRole('tabpanel', { name: 'Certificados y vencimientos' })
      .getByRole('listitem')
      .filter({ has: page.getByText(titulo, { exact: true }) })
      .locator('strong')
      .innerText()
  ).trim();

/** A 360 y a 800 px la página no se desplaza de lado, con la pestaña abierta. */
const revisarAnchos =
  (pestana: Pestana) =>
  async (page: Page): Promise<void> => {
    const antes = page.viewportSize();
    try {
      for (const width of [360, 800]) {
        await page.setViewportSize({ width, height: 800 });
        await abrirReportes(page);
        await elegir(page, pestana);
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width);
      }
    } finally {
      if (antes) await page.setViewportSize(antes);
    }
  };

// ── CP-REP-13 · Por curso (RN-REP-04, RN-CER-07) ─────────────────────────────

Dado(
  exacto(
    'María, admin de Empresa Andina, con el curso obligatorio «Uso correcto de EPP»: Juan y Rosa lo aprobaron con 16 y 18 y tienen su certificado vigente, Pedro lo desaprobó con 10 y Elena no lo inició; y el curso opcional «Primeros auxilios», que Juan tiene en curso',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = (e.andina = await crearAndina());
    const epp = (e.epp = await crearCursoReporte(a.empresa, 'Uso correcto de EPP'));
    const rcp = (e.rcp = await crearCursoReporte(a.empresa, 'Primeros auxilios', {
      obligatorio: false,
    }));
    const trabajador = (nombre: string) => crearTrabajador(a.empresa, a.sedes.lima, nombre);
    const conNota = (id: string, nota_final: number) =>
      bd().matricula.update({ where: { id }, data: { nota_final } });
    const juan = await trabajador('Juan');
    await conNota(await conCertificado(a.empresa, juan, epp.id, 'vigente'), 16);
    const rosa = await trabajador('Rosa');
    await conNota(await conCertificado(a.empresa, rosa, epp.id, 'vigente'), 18);
    await conNota(
      await matricular({
        empresa: a.empresa,
        usuario: await trabajador('Pedro'),
        curso: epp.id,
        estado: 'desaprobado',
      }),
      10,
    );
    await matricular({
      empresa: a.empresa,
      usuario: await trabajador('Elena'),
      curso: epp.id,
      estado: 'no_iniciado',
    });
    await matricular({ empresa: a.empresa, usuario: juan, curso: rcp.id, estado: 'en_curso' });
    mundo.revisar360 = revisarAnchos('Por curso');
  },
);

Cuando('María abre Reportes y elige la pestaña «Por curso»', async ({ page, mundo }) => {
  await iniciarSesionEnNavegador(page, exigir(estado(mundo).andina, 'Empresa Andina').maria);
  await abrirReportes(page);
  await elegir(page, 'Por curso');
});

Entonces(
  exacto(
    '«Uso correcto de EPP» va primero, con 4 inscritos, avance «2/4 · 50 %», aprobación «67 %» y nota promedio «14.7/20»',
  ),
  async ({ page, mundo }) => {
    const epp = exigir(estado(mundo).epp, 'el curso EPP');
    const cursos = page.getByRole('tabpanel', { name: 'Por curso' }).getByRole('rowheader');
    await expect(cursos).toHaveCount(2);
    await expect(cursos.first()).toContainText(epp.titulo);
    expect(await celdas(page, epp.titulo)).toEqual(['4', '2/4 · 50 %', '67 %', '14.7/20']);
  },
);

Entonces(
  exacto(
    '«Primeros auxilios» lleva la etiqueta «Opcional», con 1 inscrito y «—» en avance, aprobación y nota promedio',
  ),
  async ({ page, mundo }) => {
    const { titulo } = exigir(estado(mundo).rcp, 'el curso opcional');
    const fila = page.getByRole('row').filter({ hasText: titulo });
    await expect(fila.getByText('Opcional', { exact: true })).toBeVisible();
    expect(await celdas(page, titulo)).toEqual(['1', '—', '—', '—']);
  },
);

// ── CP-REP-14 · Certificados y vencimientos (RN-CER-04, RN-REP-04) ───────────

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'];
const mes = (d: Date) => `${MESES[d.getUTCMonth()] ?? ''} ${d.getUTCFullYear()}`;
/** Primer día del mes que está `n` meses después del actual (Lima). */
const enMeses = (n: number): Date => {
  const hoy = hoyLima();
  return new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() + n, 1));
};

Dado(
  exacto(
    'María, admin de Empresa Andina, con el certificado de Juan por vencer dentro de 10 días, el de Rosa vigente por unos 6 meses más, el de Elena vigente hasta el mismo mes del próximo año y el de Pedro vencido',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = (e.andina = await crearAndina());
    const epp = await crearCursoReporte(a.empresa, 'Uso correcto de EPP');
    const plan = [
      ['Juan', 'por_vencer', enDias(10)],
      ['Rosa', 'vigente', enMeses(6)],
      ['Elena', 'vigente', enMeses(12)],
      ['Pedro', 'vencido', enDias(-5)],
    ] as const;
    for (const [nombre, situacion, vence_en] of plan) {
      const matricula = await matricular({
        empresa: a.empresa,
        usuario: await crearTrabajador(a.empresa, a.sedes.lima, nombre),
        curso: epp.id,
        estado: situacion === 'vencido' ? 'vencido' : 'aprobado',
      });
      const certificado = await certificar(matricula, situacion);
      await bd().certificado.update({ where: { id: certificado }, data: { vence_en } });
    }
    mundo.revisar360 = revisarAnchos('Certificados y vencimientos');
  },
);

Cuando(
  'María abre Reportes y elige la pestaña «Certificados y vencimientos»',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    await iniciarSesionEnNavegador(page, exigir(e.andina, 'Empresa Andina').maria);
    await abrirReportes(page);
    e.indicadores = {
      vigentes: await valorIndicador(page, 'Certificados vigentes'),
      porVencer: await valorIndicador(page, 'Certificados por vencer'),
    };
    await elegir(page, 'Certificados y vencimientos');
  },
);

Entonces(
  exacto(
    'Ve 3 vigentes, que incluyen el que está por vencer, 1 por vencer y 1 vencido, igual que los indicadores de «Cumplimiento»',
  ),
  async ({ page, mundo }) => {
    expect(await total(page, 'Vigentes')).toBe('3');
    expect(await total(page, 'Por vencer')).toBe('1');
    expect(await total(page, 'Vencidos')).toBe('1');
    expect(estado(mundo).indicadores).toEqual({ vigentes: '3', porVencer: '1' });
  },
);

Entonces(
  exacto(
    'El gráfico trae 12 meses desde el mes en curso, con 1 certificado en el mes de Juan, 1 en el de Rosa y 0 en los demás',
  ),
  async ({ page }) => {
    const conVencimiento = [mes(enDias(10)), mes(enMeses(6))];
    const esperado = Array.from({ length: 12 }, (_, i) => mes(enMeses(i))).map((m) =>
      conVencimiento.includes(m) ? `${m}: 1 certificado` : `${m}: 0 certificados`,
    );
    const meses = page
      .getByRole('tabpanel', { name: 'Certificados y vencimientos' })
      .locator('ol > li');
    await expect(meses).toHaveCount(12);
    const titulos: (string | null)[] = [];
    for (const m of await meses.all()) titulos.push(await m.getAttribute('title'));
    expect(titulos).toEqual(esperado);
  },
);

Entonces(
  exacto('El de Elena se cuenta aparte, como «1 certificado vence después» del último mes'),
  async ({ page }) => {
    await expect(
      page.getByText(`1 certificado vence después de ${mes(enMeses(11))}.`),
    ).toBeVisible();
  },
);

// ── CP-REP-15 · Alcance (RN-REP-01, RN-SEG-08) ───────────────────────────────

Dado(
  exacto(
    'Empresa Andina con «Uso correcto de EPP» asignado a Juan, de Planta Lima, que tiene su certificado vigente, y a Rosa, de Planta Callao, que lo tiene en curso; la supervisora de Planta Lima, el superadmin, un trabajador de Andina y el admin de otra empresa',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = (e.andina = await crearAndina());
    const callao = await crearSede(a.empresa, 'Planta Callao');
    const epp = (e.epp = await crearCursoReporte(a.empresa, 'Uso correcto de EPP'));
    const cuenta = (nombres: string, roles?: { clave: 'supervisor'; sede: string }[]) =>
      crearUsuario(a.empresa, {
        nombres,
        paterno: 'Quispe',
        sede: a.sedes.lima,
        email: correoUnico(nombres.toLowerCase()),
        clave: CLAVE_E2E,
        ...(roles === undefined ? {} : { roles }),
      });
    const juan = await cuenta('Juan');
    await conCertificado(a.empresa, juan, epp.id, 'vigente');
    await matricular({
      empresa: a.empresa,
      usuario: await crearTrabajador(a.empresa, callao, 'Rosa'),
      curso: epp.id,
      estado: 'en_curso',
    });
    e.cuentas = {
      trabajador: juan,
      supervisora: await cuenta('Delia', [{ clave: 'supervisor', sede: a.sedes.lima }]),
      otroAdmin: (await crearAndina()).maria,
    };
    e.lecturas = {};
  },
);

async function leerPestanas(page: Page, curso: string): Promise<Lectura> {
  await elegir(page, 'Por curso');
  const lectura = await celdas(page, curso);
  await elegir(page, 'Certificados y vencimientos');
  return { curso: lectura.slice(0, 2), vigentes: await total(page, 'Vigentes') };
}

Cuando('La supervisora abre las dos pestañas de Reportes', async ({ page, mundo }) => {
  const e = estado(mundo);
  await iniciarSesionEnNavegador(page, exigir(e.cuentas, 'las cuentas').supervisora);
  await abrirReportes(page);
  exigir(e.lecturas, 'las lecturas').supervisora = await leerPestanas(
    page,
    exigir(e.epp, 'el curso').titulo,
  );
});

Cuando(
  'El superadmin abre las dos pestañas de los Reportes de Empresa Andina en la consola',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    await page.context().clearCookies();
    await superadminEnNavegador(page, exigir(e.andina, 'Empresa Andina').empresa);
    await page.goto(`/consola/clientes/${exigir(e.andina, 'Empresa Andina').empresa}/reportes`);
    exigir(e.lecturas, 'las lecturas').superadmin = await leerPestanas(
      page,
      exigir(e.epp, 'el curso').titulo,
    );
  },
);

Cuando(
  exacto(
    'El trabajador y el admin de la otra empresa piden GET /v1/reportes/cursos y GET /v1/reportes/certificados de Empresa Andina',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const cuentas = exigir(e.cuentas, 'las cuentas');
    const { empresa } = exigir(e.andina, 'Empresa Andina');
    const pedir = async (usuario: string) => {
      const token = await tokenDe(usuario);
      return [
        await api('GET', `/reportes/cursos?empresa_id=${empresa}`, { token }),
        await api('GET', `/reportes/certificados?empresa_id=${empresa}`, { token }),
      ];
    };
    e.respuestas = {
      trabajador: await pedir(cuentas.trabajador),
      otroAdmin: await pedir(cuentas.otroAdmin),
    };
  },
);

Entonces(
  exacto(
    'La supervisora ve solo Planta Lima: 1 inscrito con avance «1/1 · 100 %» y 1 certificado vigente',
  ),
  ({ mundo }) => {
    expect(estado(mundo).lecturas?.supervisora).toEqual({
      curso: ['1', '1/1 · 100 %'],
      vigentes: '1',
    });
  },
);

Entonces(
  exacto(
    'El superadmin ve toda Empresa Andina: 2 inscritos con avance «1/2 · 50 %» y 1 certificado vigente',
  ),
  ({ mundo }) => {
    expect(estado(mundo).lecturas?.superadmin).toEqual({
      curso: ['2', '1/2 · 50 %'],
      vigentes: '1',
    });
  },
);

Entonces(
  exacto('El trabajador recibe 403 SIN_PERMISO y el admin de la otra empresa, 404 NO_ENCONTRADO'),
  ({ mundo }) => {
    const resumen = (rs: RespuestaApi[]) =>
      rs.map((r) => [r.estado, (r.cuerpo.error as { codigo: string } | undefined)?.codigo]);
    const r = exigir(estado(mundo).respuestas, 'las respuestas');
    expect(resumen(r.trabajador)).toEqual([
      [403, 'SIN_PERMISO'],
      [403, 'SIN_PERMISO'],
    ]);
    expect(resumen(r.otroAdmin)).toEqual([
      [404, 'NO_ENCONTRADO'],
      [404, 'NO_ENCONTRADO'],
    ]);
  },
);
