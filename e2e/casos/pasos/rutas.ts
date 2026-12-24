/**
 * CP-RUT-01 a CP-RUT-11 (cursos-y-progreso.feature): rutas de aprendizaje del lado admin
 * (HU-A07, #80). RN-RUT-01 a RN-RUT-04, RN-PRO-01, P-109 (#208), P-110 (#209), P-111 (#210) y la
 * propuesta de P-143 (#276). Al final, CP-RUT-12 y CP-RUT-13: Mis rutas del trabajador (HU-T11, #85),
 * y CP-RUT-14: avance promedio en la lista del admin (T-82, #437).
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import { certificarEn } from '../datos-certificados.js';
import { bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario, dniAleatorio } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MENSAJE_PRERREQUISITO = 'El prerrequisito debe ser un curso anterior de la ruta.';

interface Respuesta {
  estado: number;
  cuerpo: Record<string, unknown>;
}

interface Escena {
  empresa: string;
  maria: string;
  puestos: Record<string, string>;
  cursos: Record<string, CursoE2e>;
  usuarios: Record<string, string>;
  ruta?: string;
  asignacion?: string;
  respuestas: Respuesta[];
  extra: Record<string, unknown>;
}

const escena = (mundo: Mundo): Escena => {
  const e = mundo.rutas as Escena | undefined;
  if (e === undefined) throw new Error('El escenario no preparó la ruta.');
  return e;
};

async function prepararAndina(mundo: Mundo, cursos: string[]): Promise<Escena> {
  const andina = await crearAndina();
  const categoria = await crearCategoria('Seguridad');
  const e: Escena = {
    empresa: andina.empresa,
    maria: andina.maria,
    puestos: { ...andina.puestos },
    cursos: {},
    usuarios: {},
    respuestas: [],
    extra: { lima: andina.sedes.lima },
  };
  for (const c of cursos) {
    e.cursos[c] = await crearCurso({
      titulo: `${TITULOS[c] ?? c} ${randomUUID().slice(0, 4)}`,
      categoria: categoria.id,
      // Cursos propios de Andina: no llenan el catálogo general que ven los demás escenarios.
      empresa: andina.empresa,
      modulos: [1],
      conEvaluacion: true,
    });
  }
  mundo.rutas = e;
  return e;
}

const TITULOS: Record<string, string> = {
  SST: 'Seguridad y Salud en el Trabajo',
  ALT: 'Trabajos en altura',
  LOTO: 'Bloqueo y etiquetado',
};

async function puesto(e: Escena, nombre: string): Promise<string> {
  const id = (
    await bd().puesto.create({
      data: { empresa_id: e.empresa, nombre, nivel: 'operativo', alto_riesgo: true },
    })
  ).id;
  e.puestos[nombre] = id;
  return id;
}

/** Trabajador de Andina con rol trabajador; `clave` le permite ingresar por el navegador. */
async function trabajador(
  e: Escena,
  clave: string,
  d: {
    puesto: string;
    estado?: 'activo' | 'inactivo' | 'pre_matriculado' | 'invitado';
    sede?: string;
    area?: string;
    conClave?: boolean;
  },
): Promise<string> {
  let id: string;
  if (d.conClave === true) {
    id = await crearUsuario(e.empresa, {
      nombres: clave,
      paterno: 'Quispe',
      puesto: d.puesto,
      email: correoUnico(clave.toLowerCase()),
      verificado: true,
      clave: CLAVE_E2E,
    });
  } else {
    const u = await bd().usuario.create({
      data: {
        empresa_id: e.empresa,
        sede_id: d.sede ?? null,
        area_id: d.area ?? null,
        puesto_id: d.puesto,
        tipo_documento: 'dni',
        nro_documento: dniAleatorio(),
        nombres: clave,
        apellido_paterno: 'Prueba',
        celular: `+519${dniAleatorio()}`,
        estado: d.estado ?? 'activo',
        origen: d.estado === 'pre_matriculado' ? 'emifast' : 'manual',
        debe_cambiar_password: false,
      },
    });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
    id = u.id;
  }
  e.usuarios[clave] = id;
  return id;
}

const deMaria = async (e: Escena) => tokenDe(e.maria);

/** Crea la ruta por la API (y la activa si se pide). */
async function crearRuta(
  e: Escena,
  nombre: string,
  cursos: { curso_id: string; prerrequisito_curso_id?: string | null }[],
  activa = true,
): Promise<string> {
  const token = await deMaria(e);
  const r = await api('POST', '/rutas', { token, cuerpo: { nombre, cursos } });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  const id = String(r.cuerpo.id);
  if (activa) {
    const a = await api('PATCH', `/rutas/${id}`, { token, cuerpo: { estado: 'activa' } });
    expect(a.estado, JSON.stringify(a.cuerpo)).toBe(200);
  }
  e.ruta = id;
  return id;
}

const ids = (e: Escena, ...claves: string[]) =>
  claves.map((c) => ({ curso_id: (e.cursos[c] as CursoE2e).id }));

async function asignar(
  e: Escena,
  cuerpo: { tipo: string; objetivo_id: string; plazo_dias?: number | null },
): Promise<Respuesta> {
  const r = await api('POST', `/rutas/${e.ruta ?? ''}/asignaciones`, {
    token: await deMaria(e),
    cuerpo,
  });
  e.respuestas.push(r);
  if (r.estado === 201) e.asignacion = String(r.cuerpo.id);
  return r;
}

interface Asignacion {
  id: string;
  tipo: string;
  proceso: string;
  matriculas_creadas: number;
  matriculas_omitidas: number;
  omitidas: { usuario_id: string; regla: string; motivo: string; curso: string }[];
}

/** Espera a que la cola termine todas las asignaciones de la ruta (P-143: GET informa el proceso). */
async function esperarCola(e: Escena): Promise<Asignacion[]> {
  const token = await deMaria(e);
  let lista: Asignacion[] = [];
  await expect
    .poll(
      async () => {
        const r = await api('GET', `/rutas/${e.ruta ?? ''}/asignaciones`, { token });
        lista = r.cuerpo.datos as Asignacion[];
        return lista.every((a) => a.proceso === 'procesada');
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return lista;
}

/** Espera a que el usuario tenga `n` matrículas de ruta (los eventos de usuario van en cola). */
async function esperarMatriculas(usuario: string, n: number): Promise<void> {
  await expect
    .poll(() => bd().matricula.count({ where: { usuario_id: usuario, origen: 'ruta' } }), {
      timeout: 20_000,
    })
    .toBe(n);
}

const matriculasDeRuta = (usuarios: string[]) =>
  bd().matricula.findMany({
    where: { usuario_id: { in: usuarios } },
    select: {
      usuario_id: true,
      curso_id: true,
      origen: true,
      estado: true,
      fecha_limite: true,
      creado_en: true,
    },
  });

const diaLima = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(d);

// ── CP-RUT-01 ─────────────────────────────────────────────────────────────────

Dado(exacto('el editor de rutas'), async ({ mundo }) => {
  const e = await prepararAndina(mundo, ['SST']);
  const categoria = await crearCategoria('Operaciones');
  for (let i = 1; i <= 31; i += 1) {
    e.cursos[`C${String(i)}`] = await crearCurso({
      titulo: `Curso ${String(i)} de la ruta`,
      categoria: categoria.id,
      empresa: e.empresa,
    });
  }
  e.extra.antes = await bd().ruta.count({ where: { empresa_id: e.empresa } });
});

const guardarRuta = async (e: Escena, nombre: string, cursos: { curso_id: string }[]) => {
  const r = await api('POST', '/rutas', { token: await deMaria(e), cuerpo: { nombre, cursos } });
  e.respuestas.push(r);
  return r;
};

const treintaYUno = (e: Escena) =>
  Array.from({ length: 31 }, (_, i) => ({
    curso_id: (e.cursos[`C${String(i + 1)}`] as CursoE2e).id,
  }));

Cuando(exacto('Guarda una ruta sin cursos'), async ({ page, mundo }) => {
  const e = escena(mundo);
  // En la pantalla: «Tu ruta está vacía» y el mensaje de RN-RUT-01 al guardar.
  await iniciarSesionEnNavegador(page, e.maria);
  await page.goto('/admin/rutas/nueva');
  await expect(page.getByText('Tu ruta está vacía')).toBeVisible();
  await page.getByLabel('Nombre de la ruta').fill('Ruta vacía');
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/v1/rutas'),
  );
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  const r = await respuesta;
  e.respuestas.push({ estado: r.status(), cuerpo: (await r.json()) as Record<string, unknown> });
  await expect(page.getByText('Agrega al menos un curso a la ruta.')).toBeVisible();
});

Cuando(exacto('Guarda una ruta con 31 cursos'), async ({ mundo }) => {
  const e = escena(mundo);
  await guardarRuta(e, 'Ruta de 31', treintaYUno(e));
});

Cuando(exacto('Guarda una ruta con el curso SST dos veces'), async ({ mundo }) => {
  const e = escena(mundo);
  await guardarRuta(e, 'SST repetido', ids(e, 'SST', 'SST'));
});

Cuando(exacto('Guarda una ruta con 1 curso y otra con 30'), async ({ page, mundo }) => {
  const e = escena(mundo);
  // La de 1 curso, desde el catálogo de la pantalla.
  await page.goto('/admin/rutas/nueva');
  await page.getByLabel('Nombre de la ruta').fill('Ruta de 1 curso');
  const sst = e.cursos.SST as CursoE2e;
  await page.getByLabel('Buscar curso').fill(sst.codigo);
  await page.getByRole('button', { name: `Agregar ${sst.titulo}` }).click();
  await expect(page.getByRole('list', { name: 'Cursos de la ruta' })).toContainText(sst.titulo);
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/v1/rutas'),
  );
  await page.getByRole('button', { name: 'Guardar borrador' }).click();
  const r = await respuesta;
  e.respuestas.push({ estado: r.status(), cuerpo: (await r.json()) as Record<string, unknown> });
  await expect(page.getByText('Ruta guardada en borrador.')).toBeVisible();
  await guardarRuta(e, 'Ruta de 30', treintaYUno(e).slice(0, 30));
});

Entonces(exacto('Las tres primeras responden 422 y no se guardan'), ({ mundo }) => {
  const e = escena(mundo);
  const mensajes = [
    'Agrega al menos un curso a la ruta.',
    'Una ruta tiene como máximo 30 cursos.',
    'Un curso no puede repetirse en la ruta.',
  ];
  for (const [i, mensaje] of mensajes.entries()) {
    const r = e.respuestas[i] as Respuesta;
    expect(r.estado).toBe(422);
    expect(r.cuerpo.error).toMatchObject({
      codigo: 'VALIDACION',
      fields: [{ campo: 'cursos', codigo: 'RN-RUT-01', mensaje }],
    });
  }
});

Entonces(exacto('Las dos últimas se guardan'), async ({ mundo }) => {
  const e = escena(mundo);
  expect(e.respuestas.slice(3).map((r) => r.estado)).toEqual([201, 201]);
  const rutas = await bd().ruta.findMany({
    where: { empresa_id: e.empresa },
    select: { nombre: true, estado: true, _count: { select: { cursos: true } } },
    orderBy: { nombre: 'asc' },
  });
  expect(rutas).toEqual([
    { nombre: 'Ruta de 1 curso', estado: 'borrador', _count: { cursos: 1 } },
    { nombre: 'Ruta de 30', estado: 'borrador', _count: { cursos: 30 } },
  ]);
  expect(rutas.length).toBe((e.extra.antes as number) + 2);
});

// ── CP-RUT-02 ─────────────────────────────────────────────────────────────────

Dado(
  exacto(
    'el puesto Electricista con 3 trabajadores activos y 1 inactivo, y una ruta activa con 2 cursos que ninguno ha llevado',
  ),
  async ({ mundo }) => {
    const e = await prepararAndina(mundo, ['SST', 'ALT']);
    const p = await puesto(e, 'Electricista');
    for (const n of ['Ana', 'Beto', 'Carla']) await trabajador(e, n, { puesto: p });
    await trabajador(e, 'Dante', { puesto: p, estado: 'inactivo' });
    await crearRuta(e, 'Inducción operativa', ids(e, 'SST', 'ALT'));
  },
);

Cuando(exacto('Asigna la ruta al puesto Electricista'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await iniciarSesionEnNavegador(page, e.maria);
  await page.goto(`/admin/rutas/${e.ruta ?? ''}`);
  const form = page.getByRole('form', { name: 'Asignar la ruta' });
  await form.getByLabel('Asignar a').selectOption('puesto');
  await form.getByLabel('Puesto', { exact: true }).selectOption({ label: 'Electricista' });
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'POST' && r.url().endsWith('/asignaciones'),
  );
  await form.getByRole('button', { name: 'Asignar' }).click();
  const r = await respuesta;
  e.respuestas.push({ estado: r.status(), cuerpo: (await r.json()) as Record<string, unknown> });
  await expect(page.getByText('Ruta asignada a Electricista.', { exact: false })).toBeVisible();
});

Cuando(exacto('Termina el proceso en cola'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await esperarCola(e);
  if (page.url().includes('/admin/rutas/')) {
    await expect(
      page.getByRole('list', { name: 'Asignaciones de la ruta' }).getByText('matrículas creadas'),
    ).toBeVisible({ timeout: 10_000 });
  }
});

Entonces(
  exacto('Los 3 activos quedan matriculados en los 2 cursos, con origen ruta'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const activos = ['Ana', 'Beto', 'Carla'].map((n) => e.usuarios[n] as string);
    const filas = await matriculasDeRuta(activos);
    expect(filas).toHaveLength(6);
    expect(filas.every((f) => f.origen === 'ruta' && f.estado === 'no_iniciado')).toBe(true);
    expect(e.respuestas[0]).toMatchObject({ estado: 201, cuerpo: { proceso: 'en_cola' } });
  },
);

Entonces(exacto('El inactivo no se matricula'), async ({ mundo }) => {
  const e = escena(mundo);
  expect(await matriculasDeRuta([e.usuarios.Dante as string])).toEqual([]);
});

// ── CP-RUT-03 ─────────────────────────────────────────────────────────────────

Dado(exacto('la ruta ya asignada al puesto Electricista'), async ({ mundo }) => {
  const e = await prepararAndina(mundo, ['SST', 'ALT']);
  const p = await puesto(e, 'Electricista');
  await trabajador(e, 'Edgar', { puesto: e.puestos.soldador as string });
  await crearRuta(e, 'Inducción operativa', ids(e, 'SST', 'ALT'));
  expect((await asignar(e, { tipo: 'puesto', objetivo_id: p })).estado).toBe(201);
  await esperarCola(e);
});

Cuando(
  exacto('Cambia a un trabajador activo del puesto Soldador a Electricista'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const r = await api('PATCH', `/usuarios/${e.usuarios.Edgar as string}`, {
      token: await deMaria(e),
      cuerpo: { puesto_id: e.puestos.Electricista },
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  },
);

Cuando(
  exacto('Crea un trabajador nuevo con el puesto Electricista y este activa su cuenta'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const alta = await api('POST', '/usuarios', {
      token: await deMaria(e),
      cuerpo: {
        tipo_documento: 'dni',
        nro_documento: dniAleatorio(),
        nombres: 'Flor',
        apellido_paterno: 'Nueva',
        apellido_materno: 'Llegada',
        celular: `9${dniAleatorio()}`,
        sede_id: e.extra.lima,
        puesto_id: e.puestos.Electricista,
      },
    });
    expect(alta.estado, JSON.stringify(alta.cuerpo)).toBe(201);
    const nuevo = (alta.cuerpo.usuario as { id: string }).id;
    e.usuarios.Flor = nuevo;
    // P-110 (#209): la matrícula sale del alta, sin esperar a la activación. Que active su cuenta
    // (HU-T14, #77) no la cambia.
    await bd().usuario.update({ where: { id: nuevo }, data: { estado: 'activo' } });
  },
);

Entonces(
  exacto('El evento usuario.puesto_cambiado matricula al primero en los cursos de la ruta'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const edgar = e.usuarios.Edgar as string;
    await esperarMatriculas(edgar, 2);
    const filas = await matriculasDeRuta([edgar]);
    expect(filas.map((f) => f.curso_id).sort()).toEqual(
      ids(e, 'SST', 'ALT')
        .map((c) => c.curso_id)
        .sort(),
    );
    const registros = await bd().registroAuditoria.findMany({
      where: { accion: 'ruta.asignacion_matricular', entidad_id: e.asignacion ?? '' },
    });
    expect(registros.map((r) => r.despues)).toContainEqual(
      expect.objectContaining({ evento: 'usuario.puesto_cambiado', creadas: 2 }),
    );
  },
);

Entonces(exacto('El segundo también queda matriculado'), async ({ mundo }) => {
  const e = escena(mundo);
  await esperarMatriculas(e.usuarios.Flor as string, 2);
});

// ── CP-RUT-04 ─────────────────────────────────────────────────────────────────

Dado(
  exacto('una ruta donde ALT exige aprobar SST, y un trabajador que no aprobó SST'),
  async ({ mundo }) => {
    const e = await prepararAndina(mundo, ['SST', 'ALT']);
    const p = await puesto(e, 'Electricista');
    await trabajador(e, 'Juan', { puesto: p, conClave: true });
    const sst = e.cursos.SST as CursoE2e;
    const alt = e.cursos.ALT as CursoE2e;
    await crearRuta(e, 'Inducción operativa', [
      { curso_id: sst.id },
      { curso_id: alt.id, prerrequisito_curso_id: sst.id },
    ]);
    await asignar(e, { tipo: 'puesto', objetivo_id: p });
    await esperarCola(e);
  },
);

const mensajeBloqueo = (e: Escena) => `Primero aprueba ${(e.cursos.SST as CursoE2e).titulo}.`;

async function verMisCursos(page: Page, e: Escena) {
  await iniciarSesionEnNavegador(page, e.usuarios.Juan as string);
  await page.goto('/mis-cursos');
  await expect(page.getByRole('list', { name: 'Mis cursos' })).toBeVisible();
}

Cuando(exacto('Abre Mis cursos'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await verMisCursos(page, e);
  // Lo que ve antes de aprobar SST (el «Entonces» lo comprueba después de los demás pasos).
  const alt = page.locator(`article[data-curso="${(e.cursos.ALT as CursoE2e).id}"]`);
  await expect(alt).toBeVisible();
  e.extra.tarjetaAlt = await alt.innerText();
  e.extra.tarjetaSst = await page
    .locator(`article[data-curso="${(e.cursos.SST as CursoE2e).id}"]`)
    .innerText();
});

Cuando(exacto('Intenta abrir ALT por enlace directo'), async ({ page, mundo }) => {
  const e = escena(mundo);
  const alt = e.cursos.ALT as CursoE2e;
  const token = await tokenDe(e.usuarios.Juan as string);
  e.extra.directo = await api('GET', `/lecciones/${alt.lecciones[0] as string}/reproducir`, {
    token,
  });
  const [m] = await bd().matricula.findMany({
    where: { usuario_id: e.usuarios.Juan, curso_id: alt.id },
  });
  e.extra.intento = await api('POST', `/matriculas/${m?.id ?? ''}/intentos`, { token });
  // El detalle del curso no ofrece avanzar ni rendir mientras siga bloqueado.
  await page.goto(`/cursos/${alt.id}`);
  await expect(page.getByRole('heading', { name: alt.titulo })).toBeVisible();
  e.extra.detalle = {
    mensaje: await page.getByText(mensajeBloqueo(e)).count(),
    rendir: await page.getByRole('link', { name: 'Rendir evaluación' }).count(),
    continuar: await page.getByRole('link', { name: 'Continuar curso' }).count(),
  };
});

Cuando(exacto('Aprueba SST y vuelve a abrir ALT'), async ({ page, mundo }) => {
  const e = escena(mundo);
  const sst = e.cursos.SST as CursoE2e;
  const alt = e.cursos.ALT as CursoE2e;
  await bd().matricula.updateMany({
    where: { usuario_id: e.usuarios.Juan, curso_id: sst.id },
    data: { estado: 'aprobado', nota_final: 18, avance_pct: 100 },
  });
  e.extra.despues = await api('GET', `/lecciones/${alt.lecciones[0] as string}/reproducir`, {
    token: await tokenDe(e.usuarios.Juan as string),
  });
  await page.goto(`/cursos/${alt.id}`);
});

Entonces(
  exacto(
    'ALT aparece con candado y un texto con el formato «Primero aprueba X», donde X es el curso SST',
  ),
  ({ mundo }) => {
    const e = escena(mundo);
    expect(e.extra.tarjetaAlt).toContain(`🔒 ${mensajeBloqueo(e)}`);
    expect(e.extra.tarjetaSst).not.toContain('🔒');
    expect(e.extra.detalle).toEqual({ mensaje: 1, rendir: 0, continuar: 0 });
  },
);

Entonces(exacto('El acceso directo responde 409'), ({ mundo }) => {
  const e = escena(mundo);
  for (const r of [e.extra.directo, e.extra.intento] as Respuesta[]) {
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({ codigo: 'CONFLICTO', mensaje: mensajeBloqueo(e) });
  }
});

Entonces(exacto('Después de aprobar SST, ALT se abre'), async ({ page, mundo }) => {
  const e = escena(mundo);
  expect((e.extra.despues as Respuesta).estado).toBe(200);
  await expect(page.getByText(mensajeBloqueo(e))).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Rendir evaluación' })).toBeVisible();
});

// ── CP-RUT-05 ─────────────────────────────────────────────────────────────────

Dado(
  exacto('la ruta activa «Inducción operativa» con SST y ALT, y ninguna asignación'),
  async ({ mundo }) => {
    const e = await prepararAndina(mundo, ['SST', 'ALT']);
    const operario = await puesto(e, 'Operario');
    const area = (
      await bd().area.create({ data: { empresa_id: e.empresa, nombre: 'Mantenimiento' } })
    ).id;
    const sede = (
      await bd().sede.create({ data: { empresa_id: e.empresa, nombre: 'Unidad Minera Sur' } })
    ).id;
    e.extra.area = area;
    e.extra.sede = sede;
    await trabajador(e, 'Gina', { puesto: operario, area });
    await trabajador(e, 'Hugo', { puesto: operario, area, sede });
    await trabajador(e, 'Iris', { puesto: operario, sede });
    await trabajador(e, 'Jorge', { puesto: operario, sede, estado: 'inactivo' });
    await trabajador(e, 'Juan', { puesto: operario });
    await trabajador(e, 'Karen', { puesto: operario });
    await crearRuta(e, 'Inducción operativa', ids(e, 'SST', 'ALT'));
  },
);

Cuando(
  exacto('María asigna la ruta al área Mantenimiento, a la sede Unidad Minera Sur y a Juan Quispe'),
  async ({ mundo }) => {
    const e = escena(mundo);
    for (const cuerpo of [
      { tipo: 'area', objetivo_id: e.extra.area as string },
      { tipo: 'sede', objetivo_id: e.extra.sede as string },
      { tipo: 'usuario', objetivo_id: e.usuarios.Juan as string },
    ]) {
      const r = await asignar(e, cuerpo);
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
      // Una tras otra, para que la segunda vea lo que creó la primera.
      await esperarCola(e);
    }
  },
);

Entonces(
  exacto(
    'Quedan matriculados en SST y ALT, con origen ruta, los trabajadores no inactivos de esa área, de esa sede y Juan',
  ),
  async ({ mundo }) => {
    const e = escena(mundo);
    for (const n of ['Gina', 'Hugo', 'Iris', 'Juan']) {
      const filas = await matriculasDeRuta([e.usuarios[n] as string]);
      expect(filas.map((f) => f.origen)).toEqual(['ruta', 'ruta']);
    }
    expect(await matriculasDeRuta([e.usuarios.Karen as string])).toEqual([]);
  },
);

Entonces(
  exacto('Quien coincide con dos asignaciones tiene una sola matrícula por curso'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const hugo = await matriculasDeRuta([e.usuarios.Hugo as string]);
    expect(new Set(hugo.map((m) => m.curso_id)).size).toBe(2);
    expect(hugo).toHaveLength(2);
    const lista = await esperarCola(e);
    const sede = lista.find((a) => a.tipo === 'sede');
    expect(sede?.omitidas.map((o) => [o.usuario_id, o.regla])).toEqual([
      [e.usuarios.Hugo, 'RN-PRO-01'],
      [e.usuarios.Hugo, 'RN-PRO-01'],
    ]);
  },
);

Entonces(exacto('Los inactivos no se matriculan'), async ({ mundo }) => {
  const e = escena(mundo);
  expect(await matriculasDeRuta([e.usuarios.Jorge as string])).toEqual([]);
});

// ── CP-RUT-06 ─────────────────────────────────────────────────────────────────

Dado(
  exacto('un Electricista con SST aprobado y certificado vigente, y otro con SST vencido'),
  async ({ mundo }) => {
    const e = await prepararAndina(mundo, ['SST', 'ALT']);
    const p = await puesto(e, 'Electricista');
    const sst = e.cursos.SST as CursoE2e;
    for (const [n, estado] of [
      ['Lucía', 'aprobado'],
      ['Mario', 'vencido'],
    ] as const) {
      const u = await trabajador(e, n, { puesto: p });
      await crearMatricula({
        empresa: e.empresa,
        usuario: u,
        curso: sst.id,
        estado,
        nota_final: 17,
      });
    }
  },
);

Cuando(
  exacto('Se asigna al puesto Electricista una ruta activa con SST y ALT'),
  async ({ mundo }) => {
    const e = escena(mundo);
    await crearRuta(e, 'Inducción operativa', ids(e, 'SST', 'ALT'));
    expect(
      (await asignar(e, { tipo: 'puesto', objetivo_id: e.puestos.Electricista as string })).estado,
    ).toBe(201);
    e.extra.lista = await esperarCola(e);
  },
);

Entonces(exacto('El primero queda matriculado solo en ALT'), async ({ mundo }) => {
  const e = escena(mundo);
  const filas = (await matriculasDeRuta([e.usuarios.Lucía as string])).filter(
    (f) => f.origen === 'ruta',
  );
  expect(filas.map((f) => f.curso_id)).toEqual([(e.cursos.ALT as CursoE2e).id]);
});

Entonces(exacto('El segundo queda matriculado en SST y en ALT'), async ({ mundo }) => {
  const e = escena(mundo);
  const filas = (await matriculasDeRuta([e.usuarios.Mario as string])).filter(
    (f) => f.origen === 'ruta',
  );
  expect(filas.map((f) => f.curso_id).sort()).toEqual(
    ids(e, 'SST', 'ALT')
      .map((c) => c.curso_id)
      .sort(),
  );
});

Entonces(
  exacto(
    'La respuesta de la asignación informa cuántas matrículas creó y cuántas omitió, con el motivo',
  ),
  async ({ page, mundo }) => {
    const e = escena(mundo);
    const [a] = e.extra.lista as Asignacion[];
    expect(a).toMatchObject({ matriculas_creadas: 3, matriculas_omitidas: 1 });
    expect(a?.omitidas).toEqual([
      expect.objectContaining({
        usuario_id: e.usuarios.Lucía,
        regla: 'RN-RUT-03',
        motivo: 'Ya aprobó este curso y sigue vigente.',
      }),
    ]);
    // La pantalla de la ruta lo muestra igual.
    await iniciarSesionEnNavegador(page, e.maria);
    await page.goto(`/admin/rutas/${e.ruta ?? ''}`);
    const fila = page.getByRole('list', { name: 'Asignaciones de la ruta' });
    await expect(fila).toContainText('3 matrículas creadas · 1 omitida');
    await fila.getByText('Ver omitidas').click();
    await expect(fila).toContainText('Ya aprobó este curso y sigue vigente.');
  },
);

// ── CP-RUT-07 ─────────────────────────────────────────────────────────────────

Dado(exacto('la ruta «Inducción operativa» activa'), async ({ mundo }) => {
  const e = await prepararAndina(mundo, ['SST']);
  await trabajador(e, 'Nora', { puesto: e.puestos.soldador as string });
  await crearRuta(e, 'Inducción operativa', ids(e, 'SST'));
});

Cuando(
  exacto('María la asigna al puesto Soldador con plazo de 30 días el 05/01/2027'),
  async ({ mundo }) => {
    const e = escena(mundo);
    // La API toma la fecha del servidor: se asigna hoy y se comprueba la misma cuenta (día de la
    // matrícula en Lima + 30). El 05/01/2027 → 04/02/2027 exacto está en la prueba de la regla
    // (packages/reglas/src/rutas/editor.test.ts, CP-RUT-07).
    const r = await asignar(e, {
      tipo: 'puesto',
      objetivo_id: e.puestos.soldador as string,
      plazo_dias: 30,
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    expect(r.cuerpo.plazo_dias).toBe(30);
    await esperarCola(e);
  },
);

Entonces(
  exacto('Las matrículas creadas ese día tienen fecha límite 04/02/2027'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const [m] = await matriculasDeRuta([e.usuarios.Nora as string]);
    if (m === undefined) throw new Error('No se creó la matrícula.');
    const dia = new Date(`${diaLima(m.creado_en)}T00:00:00Z`);
    const esperada = new Date(dia.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);
    expect(m.fecha_limite?.toISOString().slice(0, 10)).toBe(esperada);
    // Misma cuenta que con el 05/01/2027.
    const ejemplo = new Date(Date.UTC(2027, 0, 5) + 30 * 86_400_000);
    expect(ejemplo.toISOString().slice(0, 10)).toBe('2027-02-04');
  },
);

Entonces(exacto('Una asignación sin plazo crea matrículas sin fecha límite'), async ({ mundo }) => {
  const e = escena(mundo);
  const gerente = await trabajador(e, 'Óscar', { puesto: e.puestos.gerente as string });
  await asignar(e, { tipo: 'puesto', objetivo_id: e.puestos.gerente as string });
  await esperarCola(e);
  const [m] = await matriculasDeRuta([gerente]);
  expect(m?.fecha_limite).toBeNull();
});

// ── CP-RUT-08 ─────────────────────────────────────────────────────────────────

Dado(exacto('el editor de una ruta con SST (orden 1) y ALT (orden 2)'), async ({ mundo }) => {
  const e = await prepararAndina(mundo, ['SST', 'ALT', 'LOTO']);
  await crearRuta(e, 'Prerrequisitos', ids(e, 'SST', 'ALT'), false);
});

const guardarPrerrequisito = async (
  e: Escena,
  cursos: { curso_id: string; prerrequisito_curso_id?: string }[],
) => {
  const r = await api('PATCH', `/rutas/${e.ruta ?? ''}`, {
    token: await deMaria(e),
    cuerpo: { cursos },
  });
  e.respuestas.push(r);
};

const id = (e: Escena, c: string) => (e.cursos[c] as CursoE2e).id;

Cuando(exacto('Guarda SST con prerrequisito ALT'), async ({ mundo }) => {
  const e = escena(mundo);
  await guardarPrerrequisito(e, [
    { curso_id: id(e, 'SST'), prerrequisito_curso_id: id(e, 'ALT') },
    { curso_id: id(e, 'ALT') },
  ]);
});

Cuando(exacto('Guarda ALT con prerrequisito LOTO, que no está en la ruta'), async ({ mundo }) => {
  const e = escena(mundo);
  await guardarPrerrequisito(e, [
    { curso_id: id(e, 'SST') },
    { curso_id: id(e, 'ALT'), prerrequisito_curso_id: id(e, 'LOTO') },
  ]);
});

Cuando(exacto('Guarda ALT con prerrequisito SST'), async ({ page, mundo }) => {
  const e = escena(mundo);
  // En la pantalla: el prerrequisito solo ofrece cursos anteriores.
  await iniciarSesionEnNavegador(page, e.maria);
  await page.goto(`/admin/rutas/${e.ruta ?? ''}`);
  const alt = e.cursos.ALT as CursoE2e;
  const sst = e.cursos.SST as CursoE2e;
  const selector = page.getByLabel(`Prerrequisito de ${alt.titulo}`);
  await expect(selector.locator('option')).toHaveCount(2);
  await selector.selectOption(sst.id);
  const respuesta = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  const r = await respuesta;
  e.respuestas.push({ estado: r.status(), cuerpo: (await r.json()) as Record<string, unknown> });
  await expect(page.getByText('Cambios guardados.')).toBeVisible();
});

Entonces(
  exacto(
    'Las dos primeras responden 422 «El prerrequisito debe ser un curso anterior de la ruta.»',
  ),
  ({ mundo }) => {
    const e = escena(mundo);
    for (const r of e.respuestas.slice(0, 2)) {
      expect(r.estado).toBe(422);
      expect(r.cuerpo.error).toMatchObject({
        codigo: 'VALIDACION',
        fields: [{ campo: 'cursos', codigo: 'RN-RUT-04', mensaje: MENSAJE_PRERREQUISITO }],
      });
    }
  },
);

Entonces(exacto('La tercera se guarda'), async ({ mundo }) => {
  const e = escena(mundo);
  expect(e.respuestas[2]?.estado).toBe(200);
  const alt = await bd().rutaCurso.findFirstOrThrow({
    where: { ruta_id: e.ruta, curso_id: id(e, 'ALT') },
  });
  expect(alt).toMatchObject({ orden: 2, prerrequisito_curso_id: id(e, 'SST') });
});

// ── CP-RUT-09 ─────────────────────────────────────────────────────────────────

Dado(
  exacto('la ruta asignada al puesto Electricista, con 3 matrículas en curso'),
  async ({ mundo }) => {
    const e = await prepararAndina(mundo, ['SST']);
    const p = await puesto(e, 'Electricista');
    for (const n of ['Pía', 'Quique', 'Raúl']) await trabajador(e, n, { puesto: p });
    await crearRuta(e, 'Inducción operativa', ids(e, 'SST'));
    await asignar(e, { tipo: 'puesto', objetivo_id: p });
    await esperarCola(e);
    await bd().matricula.updateMany({
      where: { usuario_id: { in: Object.values(e.usuarios) } },
      data: { estado: 'en_curso', avance_pct: 40 },
    });
  },
);

Cuando(exacto('María quita la asignación del puesto'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await iniciarSesionEnNavegador(page, e.maria);
  await page.goto(`/admin/rutas/${e.ruta ?? ''}`);
  await page.getByRole('button', { name: 'Quitar la asignación a Electricista' }).click();
  await expect(page.getByText('Todavía no asignaste esta ruta.')).toBeVisible();
});

Cuando(exacto('Llega un Electricista nuevo'), async ({ mundo }) => {
  const e = escena(mundo);
  const alta = await api('POST', '/usuarios', {
    token: await deMaria(e),
    cuerpo: {
      tipo_documento: 'dni',
      nro_documento: dniAleatorio(),
      nombres: 'Sara',
      apellido_paterno: 'Nueva',
      apellido_materno: 'Llegada',
      celular: `9${dniAleatorio()}`,
      sede_id: e.extra.lima,
      puesto_id: e.puestos.Electricista,
    },
  });
  expect(alta.estado, JSON.stringify(alta.cuerpo)).toBe(201);
  e.usuarios.Sara = (alta.cuerpo.usuario as { id: string }).id;
});

Cuando(exacto('María archiva la ruta e intenta asignarla de nuevo'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await page.getByRole('button', { name: 'Archivar ruta' }).click();
  await expect(page.getByText('Ruta archivada', { exact: false })).toBeVisible();
  await asignar(e, { tipo: 'puesto', objetivo_id: e.puestos.Electricista as string });
});

Entonces(exacto('Las 3 matrículas siguen en curso'), async ({ mundo }) => {
  const e = escena(mundo);
  const filas = await matriculasDeRuta(
    ['Pía', 'Quique', 'Raúl'].map((n) => e.usuarios[n] as string),
  );
  expect(filas.map((f) => f.estado)).toEqual(['en_curso', 'en_curso', 'en_curso']);
});

Entonces(exacto('El Electricista nuevo no se matricula por esa ruta'), async ({ mundo }) => {
  const e = escena(mundo);
  expect(await matriculasDeRuta([e.usuarios.Sara as string])).toEqual([]);
});

Entonces(
  exacto('Asignar la ruta archivada responde 409 «Activa la ruta antes de asignarla.»'),
  ({ mundo }) => {
    const e = escena(mundo);
    const r = e.respuestas.at(-1) as Respuesta;
    expect(r.estado).toBe(409);
    expect(r.cuerpo.error).toMatchObject({ mensaje: 'Activa la ruta antes de asignarla.' });
  },
);

// ── CP-RUT-10 ─────────────────────────────────────────────────────────────────

Dado(
  exacto(
    'el puesto Electricista con 1 trabajador activo, 1 pre_matriculado de Emifast y 1 invitado',
  ),
  async ({ mundo }) => {
    const e = await prepararAndina(mundo, ['SST', 'ALT']);
    const p = await puesto(e, 'Electricista');
    await trabajador(e, 'Tito', { puesto: p });
    await trabajador(e, 'Úrsula', { puesto: p, estado: 'pre_matriculado' });
    await trabajador(e, 'Vania', { puesto: p, estado: 'invitado' });
  },
);

Cuando(exacto('Se le asigna una ruta activa con 2 cursos'), async ({ mundo }) => {
  const e = escena(mundo);
  await crearRuta(e, 'Inducción operativa', ids(e, 'SST', 'ALT'));
  expect(
    (await asignar(e, { tipo: 'puesto', objetivo_id: e.puestos.Electricista as string })).estado,
  ).toBe(201);
});

Entonces(
  exacto(
    'Los 3 quedan matriculados en los 2 cursos al terminar la cola, sin esperar a que se activen',
  ),
  async ({ mundo }) => {
    const e = escena(mundo);
    await esperarCola(e);
    const usuarios = ['Tito', 'Úrsula', 'Vania'].map((n) => e.usuarios[n] as string);
    const filas = await matriculasDeRuta(usuarios);
    expect(filas).toHaveLength(6);
    const estados = await bd().usuario.findMany({
      where: { id: { in: usuarios } },
      select: { estado: true },
      orderBy: { nombres: 'asc' },
    });
    expect(estados.map((u) => u.estado).sort()).toEqual(['activo', 'invitado', 'pre_matriculado']);
  },
);

// ── CP-RUT-11 ─────────────────────────────────────────────────────────────────

Dado(exacto('una ruta de otra empresa'), async ({ mundo }) => {
  const e = await prepararAndina(mundo, ['SST']);
  const otra = await crearAndina();
  const propio = await crearCurso({
    titulo: 'Curso de la otra empresa',
    categoria: (await crearCategoria('Seguridad')).id,
    empresa: otra.empresa,
  });
  const token = await tokenDe(otra.maria);
  const r = await api('POST', '/rutas', {
    token,
    cuerpo: { nombre: 'Ruta de otra empresa', cursos: [{ curso_id: propio.id }] },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  const ajena = r.cuerpo.id as string;
  e.extra.ajena = ajena;
  await api('PATCH', `/rutas/${ajena}`, { token, cuerpo: { estado: 'activa' } });
  e.usuarios.supervisor = await crearUsuario(e.empresa, {
    nombres: 'Sergio',
    paterno: 'Supervisor',
    email: correoUnico('sergio'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'supervisor', sede: e.extra.lima as string }],
  });
  e.usuarios.trabajador = await crearUsuario(e.empresa, {
    nombres: 'Rosa',
    paterno: 'Quispe',
    email: correoUnico('rosa'),
    verificado: true,
    clave: CLAVE_E2E,
  });
});

Cuando(
  exacto('María pide GET /v1/rutas, la abre por su id y la asigna a un puesto de Andina'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const token = await deMaria(e);
    const ajena = e.extra.ajena as string;
    e.extra.lista = await api('GET', '/rutas', { token });
    e.extra.porId = [
      await api('GET', `/rutas/${ajena}`, { token }),
      await api('PATCH', `/rutas/${ajena}`, { token, cuerpo: { nombre: 'Mía' } }),
      await api('GET', `/rutas/${ajena}/asignaciones`, { token }),
      await api('POST', `/rutas/${ajena}/asignaciones`, {
        token,
        cuerpo: { tipo: 'puesto', objetivo_id: e.puestos.soldador },
      }),
    ];
  },
);

Cuando(
  exacto('Un supervisor y un trabajador de Andina llaman a POST /v1/rutas'),
  async ({ mundo }) => {
    const e = escena(mundo);
    mundo.sinPermiso = [
      await api('POST', '/rutas', {
        token: await tokenDe(e.usuarios.supervisor as string),
        cuerpo: { nombre: 'X', cursos: ids(e, 'SST') },
      }),
      await api('POST', '/rutas', {
        token: await tokenDe(e.usuarios.trabajador as string),
        cuerpo: { nombre: 'X', cursos: ids(e, 'SST') },
      }),
    ];
  },
);

Entonces(
  exacto('La lista no la trae y las llamadas por id responden 404 NO_ENCONTRADO'),
  ({ mundo }) => {
    const e = escena(mundo);
    const lista = e.extra.lista as Respuesta;
    expect(lista.estado).toBe(200);
    expect((lista.cuerpo.datos as { id: string }[]).map((r) => r.id)).not.toContain(e.extra.ajena);
    for (const r of e.extra.porId as Respuesta[]) {
      expect(r.estado).toBe(404);
      expect(r.cuerpo.error).toMatchObject({ codigo: 'NO_ENCONTRADO' });
    }
  },
);

// «El supervisor y el trabajador reciben 403 SIN_PERMISO» es el paso de organizacion-y-empresas.ts,
// que lee mundo.sinPermiso.

// ── CP-RUT-12 y CP-RUT-13 · Mis rutas, lado trabajador (HU-T11, #85) ──────────

const MOVIL = { width: 360, height: 740 };

interface MiRutaApi {
  id: string;
  nombre: string;
  avance_pct: number;
  cursos: { id: string; estado_visible: { etiqueta: string }; bloqueo: { bloqueado: boolean } }[];
}

Dado(
  exacto(
    'Juan Quispe con la ruta «Inducción operativa» (SST aprobado y ALT no iniciado, ALT con prerrequisito SST) y una ruta archivada',
  ),
  async ({ mundo, $testInfo }) => {
    // Prepara tres rutas y espera la cola de la que se mira: más tiempo que un caso de una ruta.
    $testInfo.setTimeout($testInfo.timeout + 30_000);
    const e = await prepararAndina(mundo, ['SST', 'ALT', 'LOTO']);
    const p = await puesto(e, 'Electricista');
    await trabajador(e, 'Juan', { puesto: p, conClave: true });
    // Otro trabajador de Andina con su propia ruta: Juan no debe verla.
    const otro = await puesto(e, 'Pintor');
    await trabajador(e, 'Rosa', { puesto: otro });
    const sst = e.cursos.SST as CursoE2e;
    const alt = e.cursos.ALT as CursoE2e;
    const loto = e.cursos.LOTO as CursoE2e;
    e.extra.deRosa = await crearRuta(e, 'Ruta de soldadura', [{ curso_id: loto.id }]);
    // Juan no está en ese puesto: no hace falta esperar su cola.
    await asignar(e, { tipo: 'puesto', objetivo_id: otro });

    e.extra.archivada = await crearRuta(e, 'Ruta archivada', [{ curso_id: loto.id }]);
    await asignar(e, { tipo: 'usuario', objetivo_id: e.usuarios.Juan as string });
    const token = await deMaria(e);
    const a = await api('PATCH', `/rutas/${String(e.extra.archivada)}`, {
      token,
      cuerpo: { estado: 'archivada' },
    });
    expect(a.estado, JSON.stringify(a.cuerpo)).toBe(200);

    e.extra.induccion = await crearRuta(e, 'Inducción operativa', [
      { curso_id: sst.id },
      { curso_id: alt.id, prerrequisito_curso_id: sst.id },
    ]);
    await asignar(e, { tipo: 'puesto', objetivo_id: p });
    await esperarCola(e);
    await bd().matricula.updateMany({
      where: { usuario_id: e.usuarios.Juan, curso_id: sst.id },
      data: { estado: 'aprobado', nota_final: 18, avance_pct: 100 },
    });
  },
);

Cuando(exacto('Abre «Mis rutas» en un celular de 360 px'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await page.setViewportSize(MOVIL);
  await iniciarSesionEnNavegador(page, e.usuarios.Juan as string);
  await page.goto('/rutas');
  await expect(page.getByRole('list', { name: 'Mis rutas' })).toBeVisible();
});

Entonces(
  exacto(
    'Ve solo «Inducción operativa», con avance 50 % y los cursos en orden: SST «Aprobado» y ALT «No iniciado», sin candado',
  ),
  async ({ page, mundo }) => {
    const e = escena(mundo);
    const sst = e.cursos.SST as CursoE2e;
    const alt = e.cursos.ALT as CursoE2e;
    const rutas = page.getByRole('list', { name: 'Mis rutas' }).locator('article');
    await expect(rutas).toHaveCount(1);
    const ruta = rutas.first();
    await expect(ruta.getByRole('heading', { name: 'Inducción operativa' })).toBeVisible();
    await expect(ruta.getByText('50 % completado')).toBeVisible();
    await expect(ruta.getByText('1 de 2 cursos')).toBeVisible();
    const cursos = ruta
      .getByRole('list', { name: 'Cursos de Inducción operativa' })
      .locator('[data-curso]');
    await expect(cursos).toHaveCount(2);
    await expect(cursos.nth(0)).toHaveAttribute('data-curso', sst.id);
    await expect(cursos.nth(0)).toContainText('Aprobado');
    await expect(cursos.nth(1)).toHaveAttribute('data-curso', alt.id);
    await expect(cursos.nth(1)).toContainText('No iniciado');
    await expect(ruta.getByText(/Primero aprueba/)).toHaveCount(0);
    await expect(cursos.nth(1)).toHaveAttribute('data-bloqueado', 'no');
    // ALT ya no tiene candado: lleva a su curso.
    await expect(cursos.nth(1).getByRole('link', { name: alt.titulo })).toHaveAttribute(
      'href',
      `/cursos/${alt.id}`,
    );
    // 360 px: nada se sale de la pantalla.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      MOVIL.width,
    );
  },
);

Entonces(exacto('No ve la ruta archivada'), async ({ page, mundo }) => {
  const e = escena(mundo);
  // En la campana sí queda «Tienes una ruta nueva: Ruta archivada», de cuando se la asignaron (#562).
  await expect(page.getByRole('main').getByText('Ruta archivada')).toHaveCount(0);
  await expect(page.locator(`[data-ruta="${String(e.extra.archivada)}"]`)).toHaveCount(0);
});

Entonces(exacto('GET /v1/me/rutas no trae rutas de otros trabajadores'), async ({ mundo }) => {
  const e = escena(mundo);
  const r = await api('GET', '/me/rutas', { token: await tokenDe(e.usuarios.Juan as string) });
  expect(r.estado).toBe(200);
  const datos = r.cuerpo.datos as MiRutaApi[];
  expect(datos.map((d) => d.id)).toEqual([e.extra.induccion]);
  expect(datos[0]?.avance_pct).toBe(50);
  expect(datos[0]?.cursos.map((c) => [c.estado_visible.etiqueta, c.bloqueo.bloqueado])).toEqual([
    ['Aprobado', false],
    ['No iniciado', false],
  ]);
  expect(datos.map((d) => d.id)).not.toContain(e.extra.deRosa);
});

Dado(exacto('un trabajador sin rutas asignadas'), async ({ mundo }) => {
  const e = await prepararAndina(mundo, []);
  await trabajador(e, 'Juan', { puesto: await puesto(e, 'Almacenero'), conClave: true });
});

Cuando(exacto('Abre «Mis rutas»'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await iniciarSesionEnNavegador(page, e.usuarios.Juan as string);
  await page.goto('/rutas');
});

Entonces(
  exacto('Ve el mensaje «Todavía no tienes rutas asignadas.» y el enlace a Mis cursos'),
  async ({ page }) => {
    await expect(page.getByText('Todavía no tienes rutas asignadas.')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Mis cursos' })).toHaveAttribute(
      'href',
      '/mis-cursos',
    );
  },
);

// ── CP-RUT-14 · Avance promedio en la lista del admin (T-82 #437, P-178 #433) ─

/** Abre Rutas y devuelve lo que muestra «Avance» en cada ruta de la empresa. */
async function avancesDeLaLista(page: Page): Promise<Record<string, string>> {
  await page.goto('/admin/rutas');
  await expect(page.locator('tr[data-ruta]')).toHaveCount(2);
  const avances: Record<string, string> = {};
  for (const nombre of ['Inducción operativa', 'Ruta nueva']) {
    const celda = page.locator(`tr[data-ruta="${nombre}"] td[data-etiqueta="Avance"]`);
    avances[nombre] = (await celda.locator('[aria-hidden="true"]').innerText()).trim();
  }
  return avances;
}

Dado(
  exacto(
    'María, admin de Empresa Andina, con la ruta activa «Inducción operativa» (SST y ALT) asignada al puesto Electricista: Juan aprobó los dos cursos, Rosa solo SST, Norma está pre-matriculada y Luis está inactivo; y la ruta en borrador «Ruta nueva»',
  ),
  async ({ mundo, $testInfo }) => {
    $testInfo.setTimeout($testInfo.timeout + 30_000);
    const e = await prepararAndina(mundo, ['SST', 'ALT']);
    const p = await puesto(e, 'Electricista');
    await trabajador(e, 'Juan', { puesto: p, conClave: true });
    await trabajador(e, 'Rosa', { puesto: p, conClave: true });
    await trabajador(e, 'Norma', { puesto: p, estado: 'pre_matriculado' });
    await trabajador(e, 'Luis', { puesto: p, estado: 'inactivo' });
    await crearRuta(e, 'Ruta nueva', ids(e, 'SST'), false);
    await crearRuta(e, 'Inducción operativa', ids(e, 'SST', 'ALT'));
    await asignar(e, { tipo: 'puesto', objetivo_id: p });
    await esperarCola(e);
    for (const [nombre, curso] of [
      ['Juan', 'SST'],
      ['Juan', 'ALT'],
      ['Rosa', 'SST'],
    ] as const) {
      const m = await bd().matricula.findFirstOrThrow({
        where: { usuario_id: e.usuarios[nombre], curso_id: (e.cursos[curso] as CursoE2e).id },
      });
      await bd().matricula.update({
        where: { id: m.id },
        data: { estado: 'aprobado', nota_final: 18, avance_pct: 100 },
      });
      await certificarEn(m.id, { estado: 'vigente', emitido: new Date('2026-06-01T00:00:00Z') });
    }
  },
);

Cuando(exacto('María abre Rutas'), async ({ page, mundo }) => {
  const e = escena(mundo);
  await iniciarSesionEnNavegador(page, e.maria);
  e.extra.primera = await avancesDeLaLista(page);
});

Cuando(
  exacto('El certificado de SST de Juan pasa a vencido y María vuelve a abrir Rutas'),
  async ({ page, mundo }) => {
    const e = escena(mundo);
    const deSst = { usuario_id: e.usuarios.Juan, curso_id: (e.cursos.SST as CursoE2e).id };
    await bd().certificado.updateMany({ where: deSst, data: { estado: 'vencido' } });
    await bd().matricula.updateMany({ where: deSst, data: { estado: 'vencido' } });
    e.extra.segunda = await avancesDeLaLista(page);
    mundo.revisar360 = async (pagina: Page) => {
      await pagina.setViewportSize(MOVIL);
      await expect(
        pagina.getByRole('progressbar', { name: 'Avance promedio de Inducción operativa' }),
      ).toBeVisible();
      expect(await pagina.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        MOVIL.width,
      );
      // Junto al menú lateral, «Avance» no empuja «Editar» fuera de la tarjeta, que recorta lo que sobra.
      for (const width of [800, 1024]) {
        await pagina.setViewportSize({ width, height: 740 });
        const editar = await pagina
          .getByRole('link', { name: 'Editar Inducción operativa' })
          .boundingBox();
        const tarjeta = await pagina.getByRole('region', { name: 'Rutas' }).boundingBox();
        expect(editar).not.toBeNull();
        expect((editar?.x ?? 0) + (editar?.width ?? 0)).toBeLessThanOrEqual(
          (tarjeta?.x ?? 0) + (tarjeta?.width ?? 0),
        );
      }
    };
  },
);

Entonces(
  exacto(
    'La primera vez, «Inducción operativa» muestra «75 %» en la columna «Avance», el promedio de Juan (100 %) y Rosa (50 %)',
  ),
  async ({ page, mundo }) => {
    const primera = escena(mundo).extra.primera as Record<string, string>;
    expect(primera['Inducción operativa']).toBe('75 %');
    await expect(page.getByRole('columnheader', { name: 'Avance' })).toBeVisible();
  },
);

Entonces(
  exacto('La segunda vez muestra «50 %», el promedio de lo que Juan y Rosa ven en «Mis rutas»'),
  async ({ mundo }) => {
    const e = escena(mundo);
    expect((e.extra.segunda as Record<string, string>)['Inducción operativa']).toBe('50 %');
    for (const nombre of ['Juan', 'Rosa']) {
      const r = await api('GET', '/me/rutas', {
        token: await tokenDe(e.usuarios[nombre] as string),
      });
      expect((r.cuerpo.datos as MiRutaApi[]).map((d) => d.avance_pct)).toEqual([50]);
    }
  },
);

Entonces(exacto('«Ruta nueva» muestra «—»'), ({ mundo }) => {
  const e = escena(mundo);
  expect((e.extra.primera as Record<string, string>)['Ruta nueva']).toBe('—');
  expect((e.extra.segunda as Record<string, string>)['Ruta nueva']).toBe('—');
});
