/**
 * Pasos de notificaciones.feature para HU-A08 · Automatizaciones (#81): CP-NOT-10 a CP-NOT-15
 * (P-125 #237; reglas de P-112 #211 y P-113 #212).
 *
 * La evaluación diaria de las 07:00 y la segunda entrega de un evento corren a mano con
 * `tarea-automatizaciones` (datos-automatizaciones.ts), con el momento del escenario (`--ahora`): el
 * reloj de las notificaciones de esa corrida parte de ese momento, así «a las 22:30» y «a las 07:00»
 * son exactos (RN-NOT-02). La API de la e2e corre con el reloj real: la primera entrega del evento
 * de CP-NOT-10 sale de ella y, si la prueba corre de noche, su envío espera en la cola; la segunda
 * entrega (la tarea, de día) lo hace salir sin duplicarlo.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import {
  type Andina,
  bd,
  CLAVE_E2E,
  correoUnico,
  correosPara,
  crearAndina,
  crearUsuario,
} from '../datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import {
  campanasDe,
  correrAutomatizaciones,
  crearAutomatizacion,
  enviosDe,
  momentoDeDia,
  type ResumenAutomatizaciones,
  ultimoAvance,
} from '../datos-automatizaciones.js';
import { conectarWhatsappEnBase } from '../datos-integraciones.js';
import { crearCategoria, crearCurso, crearMatricula, type CursoE2e } from '../datos-cursos.js';
import { CARPETA_WHATSAPP } from '../rutas.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const DIA_MS = 86_400_000;

interface Trabajador {
  id: string;
  email: string | null;
}

interface Escenario {
  andina: Andina;
  automatizacion: string;
  curso?: CursoE2e;
  juan?: Trabajador;
  rosa?: Trabajador;
  pedro?: Trabajador;
  matriculas: Record<string, string>;
  /** Momento de la evaluación diaria del escenario. */
  job?: Date;
  resumenes: ResumenAutomatizaciones[];
  respuestas: number[];
  otra?: { empresa: string; automatizacion: string; trabajador: string };
  supervisor?: string;
}

function escenario(mundo: Mundo): Escenario {
  const e = mundo.automatizaciones as Escenario | undefined;
  if (e === undefined) throw new Error('Falta la automatización del escenario.');
  return e;
}

const exigir = <T>(valor: T | undefined, que: string): T => {
  if (valor === undefined) throw new Error(`Falta ${que} del escenario.`);
  return valor;
};

async function nuevoEscenario(
  mundo: Mundo,
  automatizacion: (andina: Andina) => Promise<string>,
): Promise<Escenario> {
  const andina = await crearAndina();
  const e: Escenario = {
    andina,
    automatizacion: await automatizacion(andina),
    matriculas: {},
    resumenes: [],
    respuestas: [],
  };
  mundo.automatizaciones = e;
  return e;
}

/** Trabajador activo de Andina; con correo salvo que se pida lo contrario. */
async function trabajador(
  andina: Andina,
  nombres: string,
  d: { email?: boolean; whatsapp?: boolean } = {},
): Promise<Trabajador> {
  const email = d.email === false ? null : correoUnico(nombres.toLowerCase());
  const id = await crearUsuario(andina.empresa, {
    nombres,
    paterno: 'Quispe',
    sede: andina.sedes.lima,
    email,
    verificado: email !== null,
  });
  if (d.whatsapp === true) {
    await bd().usuario.update({
      where: { id },
      data: {
        celular: `9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
        acepta_whatsapp: true,
        fecha_aceptacion_whatsapp: new Date(),
        whatsapp_registrado_por: andina.maria,
      },
    });
  }
  return { id, email };
}

async function cursoDe(andina: Andina, titulo: string, conEvaluacion = false): Promise<CursoE2e> {
  const categoria = await crearCategoria('Automatizaciones');
  return crearCurso({
    titulo: `${titulo} ${categoria.nombre.slice(-6)}`,
    categoria: categoria.id,
    empresa: andina.empresa,
    lecciones: 2,
    conEvaluacion,
  });
}

/** 07:00 de Lima del día de hoy (12:00 UTC). */
function hoyA0700(): Date {
  const lima = new Date(Date.now() - 5 * 3_600_000);
  return new Date(Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate(), 12));
}

async function abrirAutomatizaciones(page: Page, maria: string): Promise<void> {
  await iniciarSesionEnNavegador(page, maria);
  await page.goto('/admin/automatizaciones');
  await expect(page.getByRole('heading', { name: 'Crear nueva regla' })).toBeVisible();
}

// ── CP-NOT-10 · Matrícula creada, una sola vez ──────────────────────────────

Dado(
  exacto(
    'la automatización activa «Bienvenida al curso» de Andina, evento matricula_creada con 0 días',
  ),
  async ({ mundo }) => {
    await nuevoEscenario(mundo, async (andina) => {
      // Por la API, como la crea María (P-113): el mensaje del catálogo del evento.
      const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
        where: { clave_canal: { clave: 'automatizacion_matricula_creada', canal: 'correo' } },
      });
      const r = await api('POST', '/automatizaciones', {
        token: await tokenDe(andina.maria),
        cuerpo: {
          nombre: 'Bienvenida al curso',
          evento: 'matricula_creada',
          dias: 0,
          plantilla_id: plantilla.id,
        },
      });
      expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
      return String(r.cuerpo.id);
    });
  },
);

Cuando(
  exacto('María matricula a Juan Quispe (activo, con correo y sin WhatsApp) en EPP a las 10:00'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.juan = await trabajador(e.andina, 'Juan');
    e.curso = await cursoDe(e.andina, 'Uso correcto de EPP');
    // La API de la e2e corre con el reloj real («a las 10:00» lo fija la segunda entrega).
    const r = await api('POST', '/matriculas', {
      token: await tokenDe(e.andina.maria),
      cuerpo: { curso_id: e.curso.id, usuario_ids: [e.juan.id] },
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
    const [m] = await bd().matricula.findMany({
      where: { usuario_id: e.juan.id, curso_id: e.curso.id },
      select: { id: true },
    });
    e.matriculas.juan = exigir(m, 'la matrícula de Juan').id;
  },
);

Cuando(exacto('La cola entrega el evento dos veces'), async ({ mundo }) => {
  const e = escenario(mundo);
  const juan = exigir(e.juan, 'Juan');
  // Primera entrega: la cola de la API, al matricular. Se espera a que pida el mensaje.
  await expect
    .poll(async () => (await enviosDe(e.automatizacion, juan.id)).length, { timeout: 15_000 })
    .toBe(1);
  // Segunda entrega del mismo evento, de día.
  e.resumenes.push(
    await correrAutomatizaciones({
      ahora: momentoDeDia(),
      evento: { nombre: 'matricula_creada', matriculas: [exigir(e.matriculas.juan, 'Juan')] },
    }),
  );
});

Entonces(exacto('Juan recibe un solo correo con la plantilla de ese evento'), async ({ mundo }) => {
  const e = escenario(mundo);
  const juan = exigir(e.juan, 'Juan');
  const curso = exigir(e.curso, 'el curso');
  await expect
    .poll(async () => (await enviosDe(e.automatizacion, juan.id)).map((x) => x.estado))
    .toEqual(['enviado']);
  const correos = (await correosPara(exigir(juan.email ?? undefined, 'el correo'))).filter(
    (c) => c.asunto === `Tienes un curso nuevo: ${curso.titulo}`,
  );
  expect(correos).toHaveLength(1);
  expect(correos[0]?.texto).toContain(`/cursos/${curso.id}`);
  expect(await campanasDe(juan.id)).toBe(1);
});

Entonces(
  exacto('La bitácora de envíos muestra un envío «enviado» por correo'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    await abrirAutomatizaciones(page, e.andina.maria);
    const bitacora = page.getByRole('region', { name: 'Bitácora de envíos' });
    const fila = bitacora.getByRole('row').filter({ hasText: 'Juan Quispe' });
    await expect(fila).toHaveCount(1);
    await expect(fila).toContainText('Bienvenida al curso');
    await expect(fila).toContainText('Correo');
    await expect(fila).toContainText('Enviado');
    // El destino va enmascarado (RN-SEG-08).
    await expect(fila).toContainText(/ju•••@andina\.test/);
    // La regla cuenta su envío.
    const regla = page.locator('tr[data-automatizacion="Bienvenida al curso"]');
    await expect(regla.getByRole('cell').nth(2)).toHaveText('1');
    // A 360 px la pantalla no se desborda: la tabla pasa a una tarjeta por fila.
    await page.setViewportSize({ width: 360, height: 740 });
    await expect(fila).toContainText('Enviado');
    await expect(page.getByRole('button', { name: '+ Crear regla' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
  },
);

Entonces(
  exacto('Una matrícula de un trabajador pre_matriculado no genera envío'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const curso = exigir(e.curso, 'el curso');
    const pre = await trabajador(e.andina, 'Pedro');
    await bd().usuario.update({ where: { id: pre.id }, data: { estado: 'pre_matriculado' } });
    const m = await crearMatricula({
      empresa: e.andina.empresa,
      usuario: pre.id,
      curso: curso.id,
      estado: 'no_iniciado',
    });
    const r = await correrAutomatizaciones({
      ahora: momentoDeDia(),
      evento: { nombre: 'matricula_creada', matriculas: [m] },
    });
    expect(r.pedidos).toBe(0);
    expect(await enviosDe(e.automatizacion, pre.id)).toHaveLength(0);
    expect(await campanasDe(pre.id)).toBe(0);
  },
);

// ── CP-NOT-11 · Inactividad después de N días ───────────────────────────────

Dado(
  exacto('la automatización activa «Te extrañamos», evento inactividad con 7 días'),
  async ({ mundo }) => {
    await nuevoEscenario(mundo, (andina) =>
      crearAutomatizacion({
        empresa: andina.empresa,
        nombre: 'Te extrañamos',
        evento: 'inactividad',
        dias: 7,
      }),
    );
  },
);

Dado(
  exacto(
    'Juan con EPP en curso y su último avance hace 7 días, y Rosa con su último avance hace 6 días',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.job = hoyA0700();
    e.curso = await cursoDe(e.andina, 'Uso correcto de EPP');
    const leccion = exigir(e.curso.lecciones[0], 'la lección');
    for (const [clave, nombres, dias] of [
      ['juan', 'Juan', 7],
      ['rosa', 'Rosa', 6],
    ] as const) {
      const t = await trabajador(e.andina, nombres);
      e[clave] = t;
      const m = await crearMatricula({
        empresa: e.andina.empresa,
        usuario: t.id,
        curso: e.curso.id,
        estado: 'en_curso',
      });
      await bd().matricula.update({
        where: { id: m },
        data: { creado_en: new Date(e.job.getTime() - 20 * DIA_MS) },
      });
      // A las 10:00 de Lima de hace N días.
      await ultimoAvance(m, leccion, new Date(e.job.getTime() - dias * DIA_MS + 3 * 3_600_000));
      e.matriculas[clave] = m;
    }
  },
);

Cuando(exacto('Corre el job de las 07:00'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.resumenes.push(
    await correrAutomatizaciones({ ahora: exigir(e.job, 'el job'), empresas: [e.andina.empresa] }),
  );
});

Cuando(exacto('Vuelve a correr al día siguiente sin que Juan avance'), async ({ mundo }) => {
  const e = escenario(mundo);
  const job = exigir(e.job, 'el job');
  // Rosa sí avanzó la tarde anterior: al día siguiente sigue sin cumplir los 7 días (P-125).
  await ultimoAvance(
    exigir(e.matriculas.rosa, 'la matrícula de Rosa'),
    exigir(e.curso?.lecciones[0], 'la lección'),
    new Date(job.getTime() + 8 * 3_600_000),
  );
  e.resumenes.push(
    await correrAutomatizaciones({
      ahora: new Date(job.getTime() + DIA_MS),
      empresas: [e.andina.empresa],
    }),
  );
});

Entonces(exacto('Juan recibe un solo mensaje y Rosa ninguno'), async ({ mundo }) => {
  const e = escenario(mundo);
  const juan = exigir(e.juan, 'Juan');
  const rosa = exigir(e.rosa, 'Rosa');
  expect(e.resumenes.map((r) => r.pedidos)).toEqual([1, 0]);
  const envios = await enviosDe(e.automatizacion, juan.id);
  expect(envios.map((x) => [x.canal, x.estado])).toEqual([['correo', 'enviado']]);
  const correos = await correosPara(exigir(juan.email ?? undefined, 'el correo'));
  expect(correos.filter((c) => c.texto.includes('Hace 7 días que no avanzas'))).toHaveLength(1);
  expect(await campanasDe(juan.id)).toBe(1);
  expect(await enviosDe(e.automatizacion, rosa.id)).toHaveLength(0);
  expect(await campanasDe(rosa.id)).toBe(0);
});

// ── CP-NOT-12 · Curso por vencer según la fecha límite ──────────────────────

Dado(exacto('la automatización activa evento curso_por_vencer con 3 días'), async ({ mundo }) => {
  await nuevoEscenario(mundo, (andina) =>
    crearAutomatizacion({
      empresa: andina.empresa,
      nombre: 'Tu curso vence pronto',
      evento: 'curso_por_vencer',
      dias: 3,
    }),
  );
});

Dado(
  exacto(
    'Juan con SST en curso y fecha límite 15/01/2027, y Rosa con SST aprobado y la misma fecha límite',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.curso = await cursoDe(e.andina, 'Seguridad y Salud en el Trabajo');
    for (const [clave, nombres, estado] of [
      ['juan', 'Juan', 'en_curso'],
      ['rosa', 'Rosa', 'aprobado'],
    ] as const) {
      const t = await trabajador(e.andina, nombres);
      e[clave] = t;
      const m = await crearMatricula({
        empresa: e.andina.empresa,
        usuario: t.id,
        curso: e.curso.id,
        estado,
      });
      await bd().matricula.update({
        where: { id: m },
        data: { fecha_limite: new Date('2027-01-15T00:00:00Z') },
      });
      e.matriculas[clave] = m;
    }
  },
);

Cuando(exacto('Corre el job del 12/01/2027 a las 07:00'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.resumenes.push(
    await correrAutomatizaciones({
      ahora: new Date('2027-01-12T12:00:00Z'),
      empresas: [e.andina.empresa],
    }),
  );
});

Entonces(exacto('Juan recibe el recordatorio y Rosa no'), async ({ mundo }) => {
  const e = escenario(mundo);
  const juan = exigir(e.juan, 'Juan');
  const curso = exigir(e.curso, 'el curso');
  expect(e.resumenes[0]?.pedidos).toBe(1);
  expect(
    (await enviosDe(e.automatizacion, juan.id)).map((x) => [x.canal, x.estado, x.referencia_id]),
  ).toEqual([['correo', 'enviado', e.matriculas.juan]]);
  const correos = (await correosPara(exigir(juan.email ?? undefined, 'el correo'))).filter(
    (c) => c.asunto === `Tu curso ${curso.titulo} vence pronto`,
  );
  expect(correos).toHaveLength(1);
  expect(correos[0]?.texto).toContain('vence el 15/01/2027');
  expect(await enviosDe(e.automatizacion, exigir(e.rosa, 'Rosa').id)).toHaveLength(0);
});

// ── CP-NOT-13 · Validaciones y desactivación ────────────────────────────────

Dado(exacto('el editor de automatizaciones de Andina'), async ({ page, mundo }) => {
  const e = await nuevoEscenario(mundo, (andina) =>
    crearAutomatizacion({
      empresa: andina.empresa,
      nombre: 'Te extrañamos',
      evento: 'inactividad',
      dias: 7,
    }),
  );
  // Juan lleva 10 días sin avanzar: con la regla activa recibiría el mensaje.
  e.job = momentoDeDia();
  e.curso = await cursoDe(e.andina, 'Uso correcto de EPP');
  e.juan = await trabajador(e.andina, 'Juan');
  const m = await crearMatricula({
    empresa: e.andina.empresa,
    usuario: e.juan.id,
    curso: e.curso.id,
    estado: 'en_curso',
  });
  await bd().matricula.update({
    where: { id: m },
    data: { creado_en: new Date(e.job.getTime() - 20 * DIA_MS) },
  });
  await ultimoAvance(
    m,
    exigir(e.curso.lecciones[0], 'la lección'),
    new Date(e.job.getTime() - 10 * DIA_MS),
  );
  await abrirAutomatizaciones(page, e.andina.maria);
});

async function guardarInactividad(page: Page, dias: string): Promise<number> {
  const editor = page.getByRole('region', { name: 'Crear nueva regla' });
  await editor.getByLabel('Nombre de la regla').fill('Recordatorio de avance');
  await editor.getByLabel('Evento').selectOption('inactividad');
  await editor.getByLabel('Días', { exact: true }).fill(dias);
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/automatizaciones') && r.request().method() === 'POST',
    ),
    editor.getByRole('button', { name: '+ Crear regla' }).click(),
  ]);
  return respuesta.status();
}

Cuando(
  exacto('Guarda una automatización de inactividad sin días y otra con 91 días'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    const editor = page.getByRole('region', { name: 'Crear nueva regla' });
    e.respuestas.push(await guardarInactividad(page, ''));
    await expect(editor.getByText('Indica los días: de 1 a 90.')).toBeVisible();
    e.respuestas.push(await guardarInactividad(page, '91'));
    await expect(editor.getByText('Los días van de 1 a 90.')).toBeVisible();
  },
);

Cuando(exacto('Desactiva «Te extrañamos» y corre el job'), async ({ page, mundo }) => {
  const e = escenario(mundo);
  const regla = page.locator('tr[data-automatizacion="Te extrañamos"]');
  await regla.getByRole('button', { name: 'Pausar «Te extrañamos»' }).click();
  await expect(regla).toContainText('Pausada');
  await expect(regla.getByRole('button', { name: 'Activar «Te extrañamos»' })).toBeVisible();
  e.resumenes.push(
    await correrAutomatizaciones({ ahora: exigir(e.job, 'el job'), empresas: [e.andina.empresa] }),
  );
});

Entonces(exacto('Las dos primeras responden 422'), async ({ page, mundo }) => {
  const e = escenario(mundo);
  expect(e.respuestas).toEqual([422, 422]);
  // Ninguna de las dos quedó guardada.
  await expect(page.locator('tr[data-automatizacion="Recordatorio de avance"]')).toHaveCount(0);
  expect(
    await bd().automatizacion.count({
      where: { empresa_id: e.andina.empresa, nombre: 'Recordatorio de avance' },
    }),
  ).toBe(0);
});

Entonces(exacto('La automatización desactivada no envía nada'), async ({ mundo }) => {
  const e = escenario(mundo);
  const juan = exigir(e.juan, 'Juan');
  // Las de base de los otros eventos sí se evalúan (RN-NOT-09), pero no piden nada.
  expect(e.resumenes[0]).toMatchObject({ pedidos: 0 });
  expect(await enviosDe(e.automatizacion, juan.id)).toHaveLength(0);
  expect(await campanasDe(juan.id)).toBe(0);
});

// ── CP-NOT-14 · Solo la propia empresa ──────────────────────────────────────

Dado(exacto('una automatización y envíos de otra empresa'), async ({ mundo }) => {
  const otra = await crearAndina();
  const automatizacion = await crearAutomatizacion({
    empresa: otra.empresa,
    nombre: 'Bienvenida de la otra empresa',
    evento: 'matricula_creada',
    dias: 0,
  });
  const t = await trabajador(otra, 'Jose');
  const curso = await cursoDe(otra, 'Uso correcto de EPP');
  const m = await crearMatricula({
    empresa: otra.empresa,
    usuario: t.id,
    curso: curso.id,
    estado: 'no_iniciado',
  });
  const r = await correrAutomatizaciones({
    ahora: momentoDeDia(),
    evento: { nombre: 'matricula_creada', matriculas: [m] },
  });
  expect(r.pedidos).toBe(1);
  const e = await nuevoEscenario(mundo, (andina) =>
    crearAutomatizacion({
      empresa: andina.empresa,
      nombre: 'Te extrañamos',
      evento: 'inactividad',
      dias: 7,
    }),
  );
  e.otra = { empresa: otra.empresa, automatizacion, trabajador: t.id };
});

Cuando(
  exacto(
    'María pide GET /v1/automatizaciones, GET /v1/envios y PATCH /v1/automatizaciones/{id} de la otra empresa',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const otra = exigir(e.otra, 'la otra empresa');
    const token = await tokenDe(e.andina.maria);
    const lista = await api('GET', '/automatizaciones', { token });
    const envios = await api('GET', `/envios?automatizacion_id=${otra.automatizacion}`, { token });
    const todos = await api('GET', '/envios', { token });
    const patch = await api('PATCH', `/automatizaciones/${otra.automatizacion}`, {
      token,
      cuerpo: { activa: false },
    });
    mundo.respuestasCp14 = { lista, envios, todos, patch };
  },
);

Cuando(exacto('Un supervisor de Andina pide GET /v1/automatizaciones'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.supervisor = await crearUsuario(e.andina.empresa, {
    nombres: 'Raúl',
    paterno: 'Supervisor',
    sede: e.andina.sedes.lima,
    email: correoUnico('raul.supervisor'),
    verificado: true,
    clave: CLAVE_E2E,
    roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }, { clave: 'trabajador' }],
  });
  mundo.respuestaSupervisor = await api('GET', '/automatizaciones', {
    token: await tokenDe(e.supervisor),
  });
});

type Respuesta = Awaited<ReturnType<typeof api>>;

Entonces(
  exacto('María no ve nada de la otra empresa y el PATCH responde 404 NO_ENCONTRADO'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const otra = exigir(e.otra, 'la otra empresa');
    const r = mundo.respuestasCp14 as Record<'lista' | 'envios' | 'todos' | 'patch', Respuesta>;
    expect(r.lista.estado).toBe(200);
    const datos = r.lista.cuerpo.datos as { id: string; empresa_id: string }[];
    expect(datos.map((a) => a.id)).toEqual([e.automatizacion]);
    expect(r.envios.estado).toBe(200);
    expect(r.envios.cuerpo.total).toBe(0);
    // La bitácora trae los envíos de Andina (p. ej. el código de ingreso de María), nunca los de la
    // otra empresa.
    expect(r.todos.estado).toBe(200);
    const todos = r.todos.cuerpo.datos as {
      destinatario: string | null;
      automatizacion: unknown;
    }[];
    expect(todos.some((x) => x.destinatario === 'Jose Quispe')).toBe(false);
    expect(todos.every((x) => x.automatizacion === null)).toBe(true);
    expect(r.patch.estado).toBe(404);
    expect((r.patch.cuerpo.error as { codigo: string }).codigo).toBe('NO_ENCONTRADO');
    const sigue = await bd().automatizacion.findUniqueOrThrow({
      where: { id: otra.automatizacion },
    });
    expect(sigue.activa).toBe(true);
  },
);

Entonces(exacto('El supervisor recibe 403 SIN_PERMISO'), { tags: '@CP-NOT-14' }, ({ mundo }) => {
  const r = mundo.respuestaSupervisor as Respuesta;
  expect(r.estado).toBe(403);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('SIN_PERMISO');
});

// ── CP-NOT-15 · El canal sale del consentimiento (RN-NOT-01, RN-NOT-02) ─────

Dado(
  exacto(
    'la automatización activa evento curso_desaprobado con 0 días, con su plantilla de WhatsApp aprobada y activa',
  ),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await conectarWhatsappEnBase();
    // El fixture `integraciones` deja las plantillas de WhatsApp como estaban al terminar.
    await bd().plantillaMensaje.update({
      where: { clave_canal: { clave: 'automatizacion_curso_desaprobado', canal: 'whatsapp' } },
      data: { activa: true, meta_template: 'novit_automatizacion_curso_desaprobado' },
    });
    await nuevoEscenario(mundo, (andina) =>
      crearAutomatizacion({
        empresa: andina.empresa,
        nombre: 'Vuelve a intentarlo',
        evento: 'curso_desaprobado',
        dias: 0,
      }),
    );
  },
);

Dado(
  exacto('Juan aceptó WhatsApp, Rosa solo tiene correo y Pedro no tiene correo ni WhatsApp'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.juan = await trabajador(e.andina, 'Juan', { whatsapp: true });
    e.rosa = await trabajador(e.andina, 'Rosa');
    e.pedro = await trabajador(e.andina, 'Pedro', { email: false });
  },
);

Cuando(exacto('Los tres quedan desaprobados a las 22:30'), async ({ mundo }) => {
  const e = escenario(mundo);
  // 22:30 de Lima de mañana (03:30 UTC del día siguiente).
  const noche = new Date(hoyA0700().getTime() + DIA_MS + 15.5 * 3_600_000);
  e.job = new Date(noche.getTime() + 8.5 * 3_600_000);
  e.curso = await cursoDe(e.andina, 'Trabajos en altura', true);
  const evaluacion = exigir(e.curso.evaluacion ?? undefined, 'la evaluación');
  for (const clave of ['juan', 'rosa', 'pedro'] as const) {
    const m = await crearMatricula({
      empresa: e.andina.empresa,
      usuario: exigir(e[clave], clave).id,
      curso: e.curso.id,
      estado: 'desaprobado',
      nota_final: 10,
    });
    await bd().intento.create({
      data: {
        evaluacion_id: evaluacion,
        matricula_id: m,
        nro: 3,
        preguntas_sorteadas: [],
        estado: 'enviado',
        iniciado_en: new Date(noche.getTime() - 20 * 60_000),
        enviado_en: noche,
        nota: 10,
        aprobado: false,
      },
    });
    e.matriculas[clave] = m;
  }
  e.resumenes.push(
    await correrAutomatizaciones({
      ahora: noche,
      evento: { nombre: 'curso_desaprobado', matriculas: Object.values(e.matriculas) },
    }),
  );
  // RN-NOT-02: de noche nada sale; los envíos esperan en la cola y Pedro ya tiene su campana.
  const juan = await enviosDe(e.automatizacion, exigir(e.juan, 'Juan').id);
  const rosa = await enviosDe(e.automatizacion, exigir(e.rosa, 'Rosa').id);
  expect(juan.map((x) => [x.canal, x.estado])).toEqual([['whatsapp', 'en_cola']]);
  expect(rosa.map((x) => [x.canal, x.estado])).toEqual([['correo', 'en_cola']]);
});

Entonces(
  exacto(
    'A las 07:00 Juan recibe un WhatsApp, Rosa un correo y Pedro solo la notificación en la app',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const juan = exigir(e.juan, 'Juan');
    const rosa = exigir(e.rosa, 'Rosa');
    const pedro = exigir(e.pedro, 'Pedro');
    const curso = exigir(e.curso, 'el curso');
    // La evaluación de las 07:00 hace salir lo que esperaba, sin pedir mensajes nuevos.
    const r = await correrAutomatizaciones({
      ahora: exigir(e.job, 'el job'),
      empresas: [e.andina.empresa],
    });
    expect(r).toMatchObject({ pedidos: 0, reencolados: 2, fallidos: 0 });

    const [wa] = await enviosDe(e.automatizacion, juan.id);
    expect(wa).toMatchObject({ canal: 'whatsapp', estado: 'enviado' });
    const mensaje = JSON.parse(
      await readFile(join(CARPETA_WHATSAPP, `${wa?.proveedor_id ?? ''}.json`), 'utf8'),
    ) as { plantilla: string };
    expect(mensaje.plantilla).toBe('novit_automatizacion_curso_desaprobado');
    expect(
      (await correosPara(exigir(juan.email ?? undefined, 'el correo de Juan'))).filter((c) =>
        c.asunto.includes(curso.titulo),
      ),
    ).toHaveLength(0);

    const [correo] = await enviosDe(e.automatizacion, rosa.id);
    expect(correo).toMatchObject({ canal: 'correo', estado: 'enviado' });
    const correos = (await correosPara(exigir(rosa.email ?? undefined, 'el correo'))).filter(
      (c) => c.asunto === `Puedes volver a intentar ${curso.titulo}`,
    );
    expect(correos).toHaveLength(1);

    expect(await enviosDe(e.automatizacion, pedro.id)).toHaveLength(0);
    expect(await campanasDe(pedro.id)).toBe(1);
    for (const t of [juan, rosa]) expect(await campanasDe(t.id)).toBe(1);
  },
);
