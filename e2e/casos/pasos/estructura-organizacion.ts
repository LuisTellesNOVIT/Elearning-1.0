/**
 * Pasos de sedes, áreas y puestos (organizacion-y-empresas.feature), T-54 (#373):
 * - CP-ORG-04 (RN-ORG-04): nombre repetido sin mayúsculas ni tildes, solo dentro de la empresa.
 * - CP-ORG-05 (RN-ORG-04): largo del nombre de 2 a 80 caracteres.
 * - CP-ORG-06 (RN-ORG-05): no se elimina con trabajadores asignados que no están inactivos.
 *
 * Las acciones van por la pestaña «Sedes, áreas y puestos» de /admin/usuarios con el login real
 * (#139). El campo de la pantalla no deja escribir más de 80 caracteres (maxlength): el nombre de
 * 81 se envía por la API, que es la que lo rechaza.
 */
import { expect, type Page } from '@playwright/test';
import {
  api,
  crearEmpresa,
  iniciarSesionEnNavegador,
  type RespuestaApi,
  tokenDe,
} from '../datos-acceso.js';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

type Tipo = 'sedes' | 'areas' | 'puestos';

const CAMPOS: Record<Tipo, RegExp> = {
  sedes: /^Nombre de la sede/,
  areas: /^Nombre del área/,
  puestos: /^Nombre del puesto/,
};

const TABLAS = {
  sedes: (empresa: string, nombre: string) =>
    bd().sede.count({ where: { empresa_id: empresa, nombre } }),
  areas: (empresa: string, nombre: string) =>
    bd().area.count({ where: { empresa_id: empresa, nombre } }),
  puestos: (empresa: string, nombre: string) =>
    bd().puesto.count({ where: { empresa_id: empresa, nombre } }),
} as const;

interface Resultado {
  estado: number;
  cuerpo: Record<string, unknown>;
}

/** Lo que guarda cada escenario en el `mundo`. */
interface Estado {
  org04: Org04;
  org05: Org05;
  org06: Org06;
}

function leer<K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] {
  if (!(clave in mundo)) throw new Error(`El escenario no definió «${clave}».`);
  return mundo[clave] as Estado[K];
}

/** Páginas que ya tienen abierta la pestaña (cada escenario usa su propia página). */
const abiertas = new WeakSet<Page>();

/** Abre la pestaña «Sedes, áreas y puestos» como María (admin de la empresa). */
async function abrirEstructura(page: Page, maria: string): Promise<void> {
  if (abiertas.has(page)) return;
  abiertas.add(page);
  await iniciarSesionEnNavegador(page, maria);
  await page.goto('/admin/usuarios');
  await page.getByRole('tab', { name: 'Sedes, áreas y puestos' }).click();
  await page.getByLabel(CAMPOS.sedes).waitFor();
}

/** Escribe el nombre en el formulario del bloque y pulsa «Agregar». */
async function agregar(page: Page, tipo: Tipo, nombre: string): Promise<Resultado> {
  const campo = page.getByLabel(CAMPOS[tipo]);
  const formulario = page.locator('form').filter({ has: campo });
  await campo.fill(nombre);
  const [r] = await Promise.all([
    page.waitForResponse((x) => x.url().endsWith(`/v1/${tipo}`) && x.request().method() === 'POST'),
    formulario.getByRole('button', { name: 'Agregar' }).click(),
  ]);
  return { estado: r.status(), cuerpo: (await r.json()) as Record<string, unknown> };
}

/** Pulsa «Eliminar» en la fila, acepta la confirmación y devuelve la respuesta y el aviso. */
async function eliminar(
  page: Page,
  tipo: Tipo,
  nombre: string,
): Promise<Resultado & { aviso: string }> {
  page.once('dialog', (dialogo) => {
    void dialogo.accept();
  });
  const [r] = await Promise.all([
    page.waitForResponse(
      (x) => x.url().includes(`/v1/${tipo}/`) && x.request().method() === 'DELETE',
    ),
    page.getByRole('button', { name: `Eliminar ${nombre}`, exact: true }).click(),
  ]);
  const texto = await r.text();
  const cuerpo = texto === '' ? {} : (JSON.parse(texto) as Record<string, unknown>);
  const aviso =
    r.status() === 204
      ? `Se eliminó «${nombre}».`
      : ((cuerpo.error as { mensaje?: string } | undefined)?.mensaje ?? '');
  await expect(page.getByText(aviso, { exact: true })).toBeVisible();
  return { estado: r.status(), cuerpo, aviso };
}

const errorDe = (r: Resultado) => r.cuerpo.error as { codigo: string; mensaje: string };

// ── CP-ORG-04 · Nombre repetido de sede, área o puesto (RN-ORG-04) ───────────────────────────────

interface Org04 {
  andina: Andina;
  antes: { sedes: number; areas: number; puestos: number };
  repetidos: Record<Tipo, Resultado>;
  otra?: { empresa: string; r: RespuestaApi };
}

const conteos = async (empresa: string) => ({
  sedes: await bd().sede.count({ where: { empresa_id: empresa } }),
  areas: await bd().area.count({ where: { empresa_id: empresa } }),
  puestos: await bd().puesto.count({ where: { empresa_id: empresa } }),
});

Dado(
  exacto(
    'Empresa Andina tiene la sede «Planta Lima», el área «Operaciones» y el puesto «Soldador»',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    mundo.org04 = {
      andina,
      antes: await conteos(andina.empresa),
      repetidos: {} as Org04['repetidos'],
    } satisfies Org04;
  },
);

const repetir =
  (tipo: Tipo, nombre: string) =>
  async ({ page, mundo }: { page: Page; mundo: Mundo }) => {
    const e = leer(mundo, 'org04');
    await abrirEstructura(page, e.andina.maria);
    e.repetidos[tipo] = await agregar(page, tipo, nombre);
  };

Cuando(exacto('Crea la sede «PLANTA LÍMA»'), repetir('sedes', 'PLANTA LÍMA'));
Cuando(exacto('Crea el área «operaciones»'), repetir('areas', 'operaciones'));
Cuando(exacto('Crea el puesto «SOLDADOR»'), repetir('puestos', 'SOLDADOR'));

Cuando(exacto('El admin de otra empresa crea la sede «Planta Lima»'), async ({ mundo }) => {
  const e = leer(mundo, 'org04');
  const empresa = await crearEmpresa('Constructora Arequipa S.A.');
  const admin = await crearUsuario(empresa, {
    nombres: 'José',
    paterno: 'Ramos',
    email: correoUnico('jose.ramos'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'admin_empresa' }],
  });
  e.otra = {
    empresa,
    r: await api('POST', '/sedes', {
      token: await tokenDe(admin),
      cuerpo: { nombre: 'Planta Lima' },
    }),
  };
});

Entonces(exacto('Las tres primeras responden 409 y no se guardan'), async ({ page, mundo }) => {
  const e = leer(mundo, 'org04');
  const mensajes: Record<Tipo, string> = {
    sedes: 'Ya existe una sede con ese nombre.',
    areas: 'Ya existe un área con ese nombre.',
    puestos: 'Ya existe un puesto con ese nombre.',
  };
  for (const tipo of ['sedes', 'areas', 'puestos'] as const) {
    const r = e.repetidos[tipo];
    expect(r.estado, tipo).toBe(409);
    expect(errorDe(r)).toEqual({ codigo: 'CONFLICTO', mensaje: mensajes[tipo] });
    await expect(page.getByRole('alert').filter({ hasText: mensajes[tipo] })).toBeVisible();
  }
  expect(await conteos(e.andina.empresa)).toEqual(e.antes);
});

Entonces(exacto('La sede de la otra empresa sí se crea'), async ({ mundo }) => {
  const otra = leer(mundo, 'org04').otra;
  if (otra === undefined) throw new Error('Falta la otra empresa.');
  expect(otra.r.estado, JSON.stringify(otra.r.cuerpo)).toBe(201);
  expect(otra.r.cuerpo).toMatchObject({ nombre: 'Planta Lima', empresa_id: otra.empresa });
  expect(await TABLAS.sedes(otra.empresa, 'Planta Lima')).toBe(1);
});

// ── CP-ORG-05 · Largo del nombre de sede, área o puesto (RN-ORG-04) ─────────────────────────────

interface Intento {
  tipo: Tipo;
  nombre: string;
  r: Resultado;
}

interface Org05 {
  andina: Andina;
  invalidos: Intento[];
  validos: Intento[];
  maxlength: Partial<Record<Tipo, string | null>>;
  errorEnPantalla: Partial<Record<Tipo, boolean>>;
}

/** Nombres de prueba por tipo: 1, 2, 80 y 81 caracteres, distintos entre tipos. */
const NOMBRES: Record<Tipo, { uno: string; dos: string; ochenta: string; ochentaYUno: string }> = {
  sedes: {
    uno: 'A',
    dos: 'Ta',
    ochenta: 'Sede '.padEnd(80, 'l'),
    ochentaYUno: 'Sede '.padEnd(81, 'x'),
  },
  areas: {
    uno: 'B',
    dos: 'TI',
    ochenta: 'Área '.padEnd(80, 'o'),
    ochentaYUno: 'Área '.padEnd(81, 'x'),
  },
  puestos: {
    uno: 'C',
    dos: 'Op',
    ochenta: 'Puesto '.padEnd(80, 'r'),
    ochentaYUno: 'Puesto '.padEnd(81, 'x'),
  },
};

const cuerpoDe = (tipo: Tipo, nombre: string) =>
  tipo === 'puestos' ? { nombre, nivel: 'operativo', alto_riesgo: false } : { nombre };

async function invalidos(page: Page, mundo: Mundo, tipo: Tipo): Promise<void> {
  const e = leer(mundo, 'org05');
  const n = NOMBRES[tipo];
  e.invalidos.push({ tipo, nombre: n.uno, r: await agregar(page, tipo, n.uno) });
  // La pantalla muestra el error junto al campo (se borra con el siguiente guardado).
  const formulario = page.locator('form').filter({ has: page.getByLabel(CAMPOS[tipo]) });
  await formulario.getByText('Ingresa un nombre de 2 a 80 caracteres.').waitFor();
  e.errorEnPantalla[tipo] = true;
  e.maxlength[tipo] = await page.getByLabel(CAMPOS[tipo]).getAttribute('maxlength');
  const r = await api('POST', `/${tipo}`, {
    token: await tokenDe(e.andina.maria),
    cuerpo: cuerpoDe(tipo, n.ochentaYUno),
  });
  e.invalidos.push({ tipo, nombre: n.ochentaYUno, r });
}

async function validos(page: Page, mundo: Mundo, tipo: Tipo): Promise<void> {
  const e = leer(mundo, 'org05');
  const n = NOMBRES[tipo];
  for (const nombre of [n.dos, n.ochenta]) {
    e.validos.push({ tipo, nombre, r: await agregar(page, tipo, nombre) });
  }
}

Dado(exacto('el formulario de una sede nueva'), async ({ page, mundo }) => {
  const andina = await crearAndina();
  mundo.org05 = {
    andina,
    invalidos: [],
    validos: [],
    maxlength: {},
    errorEnPantalla: {},
  } satisfies Org05;
  await abrirEstructura(page, andina.maria);
});

Cuando(exacto('Guarda nombres de 1 y de 81 caracteres'), async ({ page, mundo }) => {
  await invalidos(page, mundo, 'sedes');
});

Cuando(exacto('Guarda nombres de 2 y de 80 caracteres'), async ({ page, mundo }) => {
  await validos(page, mundo, 'sedes');
});

Cuando(exacto('Repite en áreas y en puestos'), async ({ page, mundo }) => {
  for (const tipo of ['areas', 'puestos'] as const) {
    await invalidos(page, mundo, tipo);
    await validos(page, mundo, tipo);
  }
});

Entonces(exacto('Con 1 y 81 responde 422 VALIDACION y no guarda'), async ({ mundo }) => {
  const e = leer(mundo, 'org05');
  expect(e.invalidos.map((i) => [i.tipo, i.nombre.length])).toEqual([
    ['sedes', 1],
    ['sedes', 81],
    ['areas', 1],
    ['areas', 81],
    ['puestos', 1],
    ['puestos', 81],
  ]);
  for (const { tipo, nombre, r } of e.invalidos) {
    expect(r.estado, `${tipo} de ${String(nombre.length)}`).toBe(422);
    expect(r.cuerpo).toMatchObject({
      error: {
        codigo: 'VALIDACION',
        fields: [{ campo: 'nombre', mensaje: 'Ingresa un nombre de 2 a 80 caracteres.' }],
      },
    });
    expect(await TABLAS[tipo](e.andina.empresa, nombre)).toBe(0);
  }
  // La pantalla muestra el error junto al campo y no deja escribir más de 80 caracteres.
  for (const tipo of ['sedes', 'areas', 'puestos'] as const) {
    expect(e.maxlength[tipo]).toBe('80');
    expect(e.errorEnPantalla[tipo]).toBe(true);
  }
});

Entonces(exacto('Con 2 y 80 guarda'), async ({ page, mundo }) => {
  const e = leer(mundo, 'org05');
  expect(e.validos.map((i) => [i.tipo, i.nombre.length])).toEqual([
    ['sedes', 2],
    ['sedes', 80],
    ['areas', 2],
    ['areas', 80],
    ['puestos', 2],
    ['puestos', 80],
  ]);
  for (const { tipo, nombre, r } of e.validos) {
    expect(r.estado, `${tipo} de ${String(nombre.length)}`).toBe(201);
    expect(await TABLAS[tipo](e.andina.empresa, nombre)).toBe(1);
    await expect(
      page
        .getByRole('tabpanel', { name: 'Sedes, áreas y puestos' })
        .locator('.usuarios-persona__nombre')
        .getByText(nombre, { exact: true }),
    ).toBeVisible();
  }
});

// ── CP-ORG-06 · Eliminar una sede con trabajadores asignados (RN-ORG-05) ─────────────────────────

interface Org06 {
  andina: Andina;
  callao: string;
  trabajadores: Record<
    'activo' | 'invitado' | 'pre_matriculado' | 'bloqueado' | 'inactivo',
    string
  >;
  area: { id: string; nombre: string };
  puesto: { id: string; nombre: string };
  primera?: Resultado & { aviso: string };
  reasignados: number[];
  segunda?: Resultado & { aviso: string };
  area409?: Resultado & { aviso: string };
  puesto409?: Resultado & { aviso: string };
}

Dado(
  exacto(
    'la sede «Planta Lima» con 5 trabajadores asignados: uno activo, uno invitado, uno pre_matriculado, uno bloqueado y uno inactivo',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    // María (la admin) no cuenta entre los 5: queda sin sede.
    await bd().usuario.update({ where: { id: andina.maria }, data: { sede_id: null } });
    const callao = (
      await bd().sede.create({ data: { empresa_id: andina.empresa, nombre: 'Planta Callao' } })
    ).id;
    const trabajador = async (
      nombres: string,
      paterno: string,
      estado: keyof Org06['trabajadores'],
    ): Promise<string> => {
      const id = await crearUsuario(andina.empresa, {
        nombres,
        paterno,
        sede: andina.sedes.lima,
        puesto: andina.puestos.soldador,
        estado: estado === 'invitado' ? 'invitado' : 'activo',
      });
      await bd().usuario.update({
        where: { id },
        data: {
          celular: '+51987001001',
          ...(estado === 'invitado' || estado === 'activo' ? {} : { estado }),
        },
      });
      return id;
    };
    const trabajadores: Org06['trabajadores'] = {
      activo: await trabajador('Juan', 'Quispe', 'activo'),
      invitado: await trabajador('Rosa', 'Mamani', 'invitado'),
      pre_matriculado: await trabajador('Pedro', 'Huamán', 'pre_matriculado'),
      bloqueado: await trabajador('Lucía', 'Torres', 'bloqueado'),
      inactivo: await trabajador('Carlos', 'Ramos', 'inactivo'),
    };
    // Área y puesto con un trabajador invitado (en otra sede).
    const area = await bd().area.create({
      data: { empresa_id: andina.empresa, nombre: 'Mantenimiento' },
    });
    const puesto = await bd().puesto.create({
      data: {
        empresa_id: andina.empresa,
        nombre: 'Electricista',
        nivel: 'operativo',
        alto_riesgo: true,
      },
    });
    const invitado = await crearUsuario(andina.empresa, {
      nombres: 'Ana',
      paterno: 'Ccori',
      sede: callao,
      puesto: puesto.id,
      estado: 'invitado',
    });
    await bd().usuario.update({
      where: { id: invitado },
      data: { area_id: area.id, celular: '+51987001002' },
    });
    mundo.org06 = {
      andina,
      callao,
      trabajadores,
      area: { id: area.id, nombre: area.nombre },
      puesto: { id: puesto.id, nombre: puesto.nombre },
      reasignados: [],
    } satisfies Org06;
  },
);

Cuando(exacto('Elimina la sede'), async ({ page, mundo }) => {
  const e = leer(mundo, 'org06');
  await abrirEstructura(page, e.andina.maria);
  e.primera = await eliminar(page, 'sedes', 'Planta Lima');
});

Cuando(exacto('Reasigna a los 4 trabajadores que no están inactivos'), async ({ mundo }) => {
  const e = leer(mundo, 'org06');
  const token = await tokenDe(e.andina.maria);
  const { activo, invitado, pre_matriculado, bloqueado } = e.trabajadores;
  for (const id of [activo, invitado, pre_matriculado, bloqueado]) {
    const r = await api('PATCH', `/usuarios/${id}`, { token, cuerpo: { sede_id: e.callao } });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    e.reasignados.push(r.estado);
  }
});

Cuando(exacto('Vuelve a eliminar la sede'), async ({ page, mundo }) => {
  const e = leer(mundo, 'org06');
  // La lista de la pantalla se recarga al reasignar por la API: se vuelve a abrir la pestaña.
  await page.reload();
  await page.getByRole('tab', { name: 'Sedes, áreas y puestos' }).click();
  await page.getByLabel(CAMPOS.sedes).waitFor();
  e.segunda = await eliminar(page, 'sedes', 'Planta Lima');
});

Cuando(
  exacto('Repite con un área y con un puesto que tengan un trabajador invitado'),
  async ({ page, mundo }) => {
    const e = leer(mundo, 'org06');
    e.area409 = await eliminar(page, 'areas', e.area.nombre);
    e.puesto409 = await eliminar(page, 'puestos', e.puesto.nombre);
  },
);

Entonces(
  exacto(
    'La primera vez responde 409 «Hay 4 trabajadores en esta sede. Reasígnalos antes de eliminarla.»',
  ),
  ({ mundo }) => {
    const r = leer(mundo, 'org06').primera;
    if (r === undefined) throw new Error('Falta la primera eliminación.');
    const mensaje = 'Hay 4 trabajadores en esta sede. Reasígnalos antes de eliminarla.';
    expect(r.estado).toBe(409);
    expect(errorDe(r)).toEqual({ codigo: 'CONFLICTO', mensaje });
    // La pantalla mostró el mismo mensaje (lo comprueba `eliminar`).
    expect(r.aviso).toBe(mensaje);
  },
);

Entonces(
  exacto('Tras reasignarlos, la sede se elimina aunque siga el trabajador inactivo'),
  async ({ mundo }) => {
    const e = leer(mundo, 'org06');
    expect(e.reasignados).toEqual([200, 200, 200, 200]);
    expect(e.segunda?.estado).toBe(204);
    const sede = await bd().sede.findUniqueOrThrow({ where: { id: e.andina.sedes.lima } });
    expect(sede.eliminado_en).not.toBeNull();
    const inactivo = await bd().usuario.findUniqueOrThrow({
      where: { id: e.trabajadores.inactivo },
    });
    expect(inactivo).toMatchObject({ estado: 'inactivo', sede_id: e.andina.sedes.lima });
  },
);

Entonces(exacto('El área y el puesto también responden 409'), async ({ mundo }) => {
  const e = leer(mundo, 'org06');
  expect(e.area409?.estado).toBe(409);
  expect(e.area409 && errorDe(e.area409)).toEqual({
    codigo: 'CONFLICTO',
    mensaje: 'Hay 1 trabajador en esta área. Reasígnalo antes de eliminarla.',
  });
  expect(e.puesto409?.estado).toBe(409);
  expect(e.puesto409 && errorDe(e.puesto409)).toEqual({
    codigo: 'CONFLICTO',
    mensaje: 'Hay 1 trabajador en este puesto. Reasígnalo antes de eliminarlo.',
  });
  expect(await bd().area.count({ where: { id: e.area.id } })).toBe(1);
  expect(await bd().puesto.count({ where: { id: e.puesto.id } })).toBe(1);
});
