import { randomInt, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { api, conCompania, type RespuestaApi, tokenDe, tokenSuperadmin } from '../datos-acceso.js';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  tokenAseguradora,
} from '../datos-aseguradora.js';
import { emifastSemilla, superadminEnNavegador } from '../datos-integraciones.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

// HU-S02 · Catálogo global de cursos (#91; P-139 #260): CP-CUR-15, CP-CUR-16 y CP-CUR-17 de
// cursos-y-progreso.feature. El superadmin trabaja en Consola › Catálogo global con las mismas
// pantallas del editor, del banco y de la evaluación del portal del admin.

/** Paso con el texto exacto del .feature (trae «/», «(», «.» y «»»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const AVISO =
  'Este cambio aplica a todas las empresas. Quien ya está cursando conserva su versión.';
const MENSAJE_CURSO_BASE =
  'Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.';
const GENERALES_SEMILLA = ['SST', 'EPP', 'ALT', 'LOTO', 'INC', 'RCP'] as const;

interface CursoGlobal {
  id: string;
  empresa_id: string | null;
  codigo: string;
  titulo: string;
  estado: string;
  version: number;
  empresas_con_matriculas: number;
  matriculados: number;
  finalizacion_pct: number | null;
}

interface Estado {
  maria?: string;
  trabajadores: string[];
  aseguradora?: string;
  oyl?: string;
  catalogos: RespuestaApi[];
  listaAdmin?: RespuestaApi;
  bancoAdmin?: RespuestaApi;
  sst?: string;
  intentos: RespuestaApi[];
  epp?: string;
  listaSa?: CursoGlobal[];
  /** Mensaje que la consola mostró al guardar el banco de EPP. */
  avisoAlGuardar?: string;
}

function estado(mundo: Mundo): Estado {
  mundo.trabajadores ??= [];
  mundo.catalogos ??= [];
  mundo.intentos ??= [];
  return mundo as unknown as Estado;
}

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

const trabajador = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'trabajador' }],
  });

const codigoAleatorio = () =>
  `X${Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(0, 31)]).join('')}`;

async function categoria(): Promise<string> {
  const existente = await bd().categoria.findFirst({ orderBy: { orden: 'asc' } });
  if (existente !== null) return existente.id;
  return (
    await bd().categoria.upsert({
      where: { nombre: 'Seguridad' },
      update: {},
      create: { nombre: 'Seguridad', orden: 1 },
    })
  ).id;
}

/** Curso general publicado de la semilla; si la base no la tiene, se crea igual. */
async function generalPublicado(codigo: string, titulo: string): Promise<string> {
  const existente = await bd().curso.findFirst({
    where: { empresa_id: null, codigo, eliminado_en: null },
  });
  if (existente !== null) {
    if (existente.estado !== 'publicado') {
      await bd().curso.update({ where: { id: existente.id }, data: { estado: 'publicado' } });
    }
    return existente.id;
  }
  const curso = await bd().curso.create({
    data: {
      codigo,
      titulo: `${titulo} ${randomUUID().slice(0, 6)}`,
      categoria_id: await categoria(),
      descripcion: 'Curso general.',
      portada_url: '',
      duracion_min: 30,
      nivel: 'basico',
      obligatorio: false,
      alto_riesgo: false,
      estado: 'publicado',
      publicado_en: new Date(),
    },
  });
  await bd().bancoPreguntas.create({
    data: { empresa_id: null, curso_id: curso.id, nombre: titulo },
  });
  return curso.id;
}

const llamar = async (
  token: string,
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  ruta: string,
  cuerpo?: unknown,
) => api(metodo, ruta, { token, ...(cuerpo === undefined ? {} : { cuerpo }) });

const pregunta = (n: number) => ({
  tipo: 'unica',
  dificultad: 'facil',
  enunciado: `¿Qué se hace primero al ordenar el área de trabajo? (${String(n)}) ${randomUUID().slice(0, 6)}`,
  retroalimentacion: 'Primero se separa lo que no sirve.',
  alternativas: [
    { texto: 'Separar lo que no sirve', es_correcta: true },
    { texto: 'Pintar el piso', es_correcta: false },
    { texto: 'Esperar al supervisor', es_correcta: false },
  ],
});

async function abrirCatalogoGlobal(page: Page): Promise<void> {
  await page.goto('/consola/catalogo-global');
  await expect(page.getByRole('heading', { level: 1, name: 'Catálogo global' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('table', { name: 'Cursos del catálogo global' })).toBeVisible({
    timeout: 30_000,
  });
}

// ── CP-CUR-15 · Un curso del catálogo global llega a todas las empresas ──────────

Dado('Empresa Andina y otra empresa de FeSeguros', { tags: '@CP-CUR-15' }, async ({ mundo }) => {
  const e = estado(mundo);
  const andina = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
    select: { aseguradora_id: true },
  });
  const otra = await bd().empresa.create({
    data: {
      aseguradora_id,
      razon_social: 'Constructora Arequipa S.A.',
      ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
      rubro: 'construccion',
      origen: 'manual',
      estado: 'activa',
    },
  });
  e.maria = andina.maria;
  e.aseguradora = aseguradora_id;
  e.trabajadores = [
    await trabajador(andina.empresa, 'Norma', 'Quispe'),
    await trabajador(otra.id, 'José', 'Mamani'),
  ];
});

Cuando(
  'El superadmin crea en Catálogo global el curso «Orden y limpieza» con código OYL, su banco y su evaluación, y lo publica',
  async ({ page, mundo, $testInfo }) => {
    $testInfo.setTimeout($testInfo.timeout + 60_000);
    const e = estado(mundo);
    // El código y el título son únicos en el catálogo general: una ejecución anterior los libera.
    const previos = await bd().curso.findMany({
      where: { empresa_id: null, OR: [{ codigo: 'OYL' }, { titulo: 'Orden y limpieza' }] },
    });
    for (const p of previos) {
      await bd().curso.update({
        where: { id: p.id },
        data: { codigo: codigoAleatorio(), titulo: `Orden y limpieza ${randomUUID().slice(0, 8)}` },
      });
    }

    // Alta en la pantalla de la consola: sin empresa, queda en el catálogo general.
    await superadminEnNavegador(page, exigir(e.aseguradora, 'FeSeguros'));
    await abrirCatalogoGlobal(page);
    await page.getByRole('button', { name: '+ Crear curso' }).click();
    await page.getByLabel('Título').fill('Orden y limpieza');
    await page.getByLabel('Código').fill('OYL');
    await page.getByLabel('Categoría').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Crear curso', exact: true }).click();
    await page.waitForURL(/\/consola\/catalogo-global\/[0-9a-f-]{36}(\?|$)/, { timeout: 30_000 });
    const id = exigir(new URL(page.url()).pathname.split('/').pop(), 'el id del curso');
    await expect(page.getByRole('link', { name: '← Catálogo global' })).toBeVisible();
    e.oyl = id;
    const curso = await bd().curso.findUniqueOrThrow({
      where: { id },
      include: { banco: true },
    });
    expect(curso).toMatchObject({ empresa_id: null, codigo: 'OYL', estado: 'borrador' });

    // Contenido, banco, evaluación y publicación por la API, con otra sesión de superadmin.
    const sa = await tokenSuperadmin();
    const editar = await llamar(sa, 'PATCH', `/cursos/${id}`, {
      descripcion: 'Orden y limpieza en planta: clasificar, ordenar y mantener el área de trabajo.',
    });
    expect(editar.estado, JSON.stringify(editar.cuerpo)).toBe(200);
    const modulo = await llamar(sa, 'POST', `/cursos/${id}/modulos`, { titulo: 'Las 5S' });
    expect(modulo.estado, JSON.stringify(modulo.cuerpo)).toBe(201);
    const leccion = await llamar(
      sa,
      'POST',
      `/modulos/${(modulo.cuerpo.modulo as { id: string }).id}/lecciones`,
      {
        titulo: 'Clasificar y ordenar',
        tipo: 'texto',
        duracion_min: 10,
        contenido_texto: '<p>Separa lo que no sirve y ordena lo que usas cada día.</p>',
      },
    );
    expect(leccion.estado, JSON.stringify(leccion.cuerpo)).toBe(201);
    await bd().curso.update({ where: { id }, data: { portada_url: '/muestra/cursos/alt.jpg' } });
    const banco = exigir(curso.banco?.id, 'el banco de OYL');
    for (let n = 1; n <= 5; n++) {
      const r = await llamar(sa, 'POST', `/bancos/${banco}/preguntas`, pregunta(n));
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    }
    const evaluacion = await llamar(sa, 'PUT', `/cursos/${id}/evaluacion`, { cantidad_sorteo: 5 });
    expect(evaluacion.estado, JSON.stringify(evaluacion.cuerpo)).toBe(200);
    const publicar = await llamar(sa, 'POST', `/cursos/${id}/publicar`);
    expect(publicar.estado, JSON.stringify(publicar.cuerpo)).toBe(200);
  },
);

Cuando('Un trabajador de cada empresa abre el catálogo', async ({ mundo }) => {
  const e = estado(mundo);
  for (const id of e.trabajadores) {
    e.catalogos.push(await llamar(await tokenDe(id), 'GET', '/cursos?q=OYL'));
  }
});

Cuando('Un admin de Andina abre la lista de cursos y el banco de OYL', async ({ mundo }) => {
  const e = estado(mundo);
  const token = await tokenDe(exigir(e.maria, 'María'));
  const oyl = exigir(e.oyl, 'el curso OYL');
  e.listaAdmin = await llamar(token, 'GET', '/gestion/cursos?q=OYL');
  const banco = await bd().bancoPreguntas.findUniqueOrThrow({ where: { curso_id: oyl } });
  e.bancoAdmin = await llamar(token, 'POST', `/bancos/${banco.id}/preguntas`, pregunta(9));
});

Entonces('Los dos trabajadores ven OYL', ({ mundo }) => {
  const e = estado(mundo);
  expect(e.catalogos).toHaveLength(2);
  for (const r of e.catalogos) {
    expect(r.estado).toBe(200);
    const datos = (r.cuerpo as { datos: { id: string }[] }).datos;
    expect(datos.map((c) => c.id)).toContain(exigir(e.oyl, 'el curso OYL'));
  }
});

Entonces(
  'El admin de Andina lo ve solo de lectura y editar su banco responde 403 SIN_PERMISO',
  async ({ mundo }) => {
    const e = estado(mundo);
    const lista = exigir(e.listaAdmin, 'la lista del admin');
    expect(lista.estado).toBe(200);
    const fila = (lista.cuerpo as unknown as { id: string; editable: boolean }[]).find(
      (c) => c.id === e.oyl,
    );
    expect(fila?.editable).toBe(false);
    const banco = exigir(e.bancoAdmin, 'la edición del banco');
    expect(banco.estado).toBe(403);
    expect(banco.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
    const preguntas = await bd().pregunta.count({
      where: { banco: { curso_id: exigir(e.oyl, 'el curso OYL') }, eliminado_en: null },
    });
    expect(preguntas).toBe(5);
  },
);

Entonces(
  'Catálogo global no aparece en el menú del admin de aseguradora',
  async ({ page, mundo }) => {
    const e = estado(mundo);
    const admin = await adminDeAseguradora(exigir(e.aseguradora, 'la aseguradora'));
    await aseguradoraEnNavegador(page, admin);
    await page.goto('/consola');
    const menu = page.getByRole('navigation', { name: 'Menú principal' });
    await expect(menu.getByRole('link', { name: 'Activación' })).toBeVisible({ timeout: 30_000 });
    await expect(menu.getByRole('link', { name: 'Catálogo global' })).toHaveCount(0);
    // Tampoco por la API: catalogo=general es solo del superadmin (RN-SEG-08).
    const r = await llamar(
      await tokenAseguradora(admin),
      'GET',
      '/gestion/cursos?catalogo=general',
    );
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
  },
);

// ── CP-CUR-16 · El curso base de la aseguradora no se archiva ─────────────────────

Dado('el curso SST, que es el curso base de FeSeguros', async ({ mundo }) => {
  const e = estado(mundo);
  const andina = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
    select: { aseguradora_id: true },
  });
  e.sst = await generalPublicado('SST', 'Seguridad y Salud en el Trabajo (SST)');
  await bd().aseguradora.update({
    where: { id: aseguradora_id },
    data: { curso_base_id: e.sst },
  });
});

Cuando('El superadmin intenta archivarlo y eliminarlo', async ({ mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.sst, 'el curso SST');
  const sa = await tokenSuperadmin();
  e.intentos.push(await llamar(sa, 'POST', `/cursos/${sst}/archivar`));
  e.intentos.push(await llamar(sa, 'DELETE', `/cursos/${sst}`));
});

Entonces(exacto(`Responde 409 «${MENSAJE_CURSO_BASE}»`), ({ mundo }) => {
  const e = estado(mundo);
  expect(e.intentos).toHaveLength(2);
  for (const r of e.intentos) {
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({ codigo: 'CONFLICTO', mensaje: MENSAJE_CURSO_BASE });
  }
});

Entonces('SST sigue publicado', async ({ mundo }) => {
  const curso = await bd().curso.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).sst, 'el curso SST') },
  });
  expect(curso).toMatchObject({ estado: 'publicado', eliminado_en: null });
});

// ── CP-CUR-17 · Lista del catálogo global con su uso ──────────────────────────────

Dado(
  'los 6 cursos generales de la semilla y el curso propio AND1 de Empresa Andina',
  async ({ mundo }) => {
    const e = estado(mundo);
    for (const codigo of GENERALES_SEMILLA) await generalPublicado(codigo, `Curso ${codigo}`);
    e.epp = await generalPublicado('EPP', 'Uso correcto de EPP');
    const andina = await crearAndina();
    const r = await llamar(await tokenDe(andina.maria), 'POST', '/cursos', {
      codigo: 'AND1',
      titulo: `Inducción Andina ${randomUUID().slice(0, 6)}`,
      categoria_id: await categoria(),
      descripcion: 'Curso propio de Empresa Andina.',
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    // El banco de EPP necesita al menos una pregunta para editarla.
    const banco = await bd().bancoPreguntas.findUniqueOrThrow({ where: { curso_id: e.epp } });
    if ((await bd().pregunta.count({ where: { banco_id: banco.id, eliminado_en: null } })) === 0) {
      const sa = await tokenSuperadmin();
      const creada = await llamar(sa, 'POST', `/bancos/${banco.id}/preguntas`, pregunta(1));
      expect(creada.estado, JSON.stringify(creada.cuerpo)).toBe(201);
    }
  },
);

Cuando('El superadmin abre Catálogo global', async ({ page, mundo }) => {
  const e = estado(mundo);
  await superadminEnNavegador(page);
  await abrirCatalogoGlobal(page);
  const r = await api('GET', '/gestion/cursos?catalogo=general', {
    token: await tokenSuperadmin(),
    cabeceras: await conCompania((await emifastSemilla()).aseguradora_id ?? ''),
  });
  expect(r.estado).toBe(200);
  e.listaSa = r.cuerpo as unknown as CursoGlobal[];
});

Cuando('Edita el banco de EPP', async ({ page, mundo }) => {
  const e = estado(mundo);
  const epp = exigir(e.epp, 'el curso EPP');
  const banco = await bd().bancoPreguntas.findUniqueOrThrow({ where: { curso_id: epp } });
  await page.goto(`/consola/catalogo-global/${epp}/banco`);
  // Abre el banco del curso elegido (P-139: las mismas pantallas del portal del admin).
  await expect(page.getByRole('heading', { level: 2, name: banco.nombre })).toBeVisible({
    timeout: 30_000,
  });
  const primera = page
    .getByRole('list', { name: 'Preguntas del banco' })
    .getByRole('listitem')
    .first();
  await primera.getByRole('button').first().click();
  await primera.getByRole('button', { name: 'Editar' }).click();
  const formulario = page.getByRole('form', { name: /pregunta/ });
  await expect(formulario).toBeVisible();
  // Antes de guardar, la consola ya advierte que el cambio llega a todas las empresas.
  await expect(page.getByText(AVISO)).toBeVisible();
  await formulario.getByRole('button', { name: 'Guardar pregunta' }).click();
  const exito = page.getByText(/^Pregunta actualizada\./);
  await expect(exito).toBeVisible({ timeout: 30_000 });
  e.avisoAlGuardar = (await exito.textContent()) ?? '';
});

Entonces(
  'Ve solo los 6 cursos generales con código, título, estado, versión, empresas con matrículas, matriculados y % aprobado',
  async ({ page, mundo }) => {
    const lista = exigir(estado(mundo).listaSa, 'la lista del superadmin');
    // La base de la CI la comparten otros casos que crean cursos generales: se exige que la lista
    // tenga los 6 de la semilla y solo cursos generales (ninguno propio, como AND1).
    expect(lista.every((c) => c.empresa_id === null)).toBe(true);
    expect(lista.some((c) => c.codigo === 'AND1')).toBe(false);
    for (const codigo of GENERALES_SEMILLA) {
      const fila = lista.find((c) => c.codigo === codigo);
      expect(fila, codigo).toMatchObject({
        titulo: expect.any(String),
        estado: expect.any(String),
        version: expect.any(Number),
        empresas_con_matriculas: expect.any(Number),
        matriculados: expect.any(Number),
      });
    }
    await page.goto('/consola/catalogo-global');
    const tabla = page.getByRole('table', { name: 'Cursos del catálogo global' });
    await expect(tabla).toBeVisible({ timeout: 30_000 });
    for (const columna of [
      'Código',
      'Curso',
      'Estado',
      'Versión',
      'Empresas con matrículas',
      'Matriculados',
      '% aprobado',
    ]) {
      await expect(tabla.getByRole('columnheader', { name: columna, exact: true })).toBeAttached();
    }
    for (const codigo of GENERALES_SEMILLA) {
      await expect(tabla.getByRole('cell', { name: codigo, exact: true })).toBeVisible();
    }
    await expect(tabla.getByRole('cell', { name: 'AND1', exact: true })).toHaveCount(0);
  },
);

Entonces(exacto(`Al guardar el banco ve «${AVISO}»`), ({ mundo }) => {
  expect(exigir(estado(mundo).avisoAlGuardar, 'el mensaje al guardar')).toBe(
    `Pregunta actualizada. ${AVISO}`,
  );
});
