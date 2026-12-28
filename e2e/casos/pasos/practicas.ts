/**
 * Pasos de practicas.feature (T-170 #621): CP-PRA-01 a CP-PRA-03 y CP-PRA-06 a CP-PRA-10 (RN-PRA-01 a
 * RN-PRA-10). El plazo, la vigencia y el aviso de los lunes (CP-PRA-04, CP-PRA-05 y CP-PRA-11) se prueban
 * con el reloj fijo en apps/api/test/practicas.integracion.test.ts y avisos-programados.integracion.test.ts.
 */
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import {
  api,
  iniciarSesionEnNavegador,
  mensajeError,
  type RespuestaApi,
  tokenDe,
  tokenSuperadmin,
} from '../datos-acceso.js';
import { adminDeAseguradora, tokenAseguradora } from '../datos-aseguradora.js';
import { certificarEn, matriculaAprobada } from '../datos-certificados.js';
import { enDias } from '../datos-reportes.js';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const DIA_MS = 86_400_000;
const LOTO = 'LOTO';
/** Los de la lista del curso (RN-PRA-03). */
const PASOS = [
  { id: 'prepara', titulo: 'Se prepara' },
  { id: 'apaga', titulo: 'Apaga' },
  { id: 'aisla', titulo: 'Aísla' },
  { id: 'bloquea', titulo: 'Bloquea y etiqueta' },
  { id: 'libera', titulo: 'Libera' },
  { id: 'verifica', titulo: 'Verifica' },
];
const AVISO =
  'Este registro no cambia tu nota ni tu certificado, y no te autoriza a operar equipos.';
const NOTA = 'Antes de tocar, descarga el condensador y espera.';
const VALORES = {
  activa: true,
  cursos: [LOTO],
  plazo_dias: 30,
  quien_registra: 'supervisor_y_admin',
  repeticion_dias: 7,
  vigencia: 'certificado',
  avisar_correo: true,
};

type Persona = 'rosa' | 'pedro' | 'carlos' | 'elena';
interface Escenario {
  andina: Andina;
  otra?: Andina;
  aseguradora?: string;
  personas: Partial<Record<Persona, string>>;
  antes?: unknown;
  clave?: string;
  respuestas: Record<string, RespuestaApi>;
}
const escenario = (mundo: Mundo): Escenario => {
  const e = mundo.practicas as Escenario | undefined;
  if (e === undefined) throw new Error('Falta el escenario de las prácticas.');
  return e;
};
async function nuevo(mundo: Mundo): Promise<Escenario> {
  const e: Escenario = { andina: await crearAndina(), personas: {}, respuestas: {} };
  mundo.practicas = e;
  return e;
}
const de = (e: Escenario, p: Persona): string => {
  const id = e.personas[p];
  if (id === undefined) throw new Error(`Falta ${p} en el escenario.`);
  return id;
};
const respuesta = (e: Escenario, nombre: string): RespuestaApi => {
  const r = e.respuestas[nombre];
  if (r === undefined) throw new Error(`Falta la respuesta «${nombre}».`);
  return r;
};

/** El curso con lista de pasos es del catálogo general: lo trae la semilla y, si no, se crea. */
async function cursoLoto(): Promise<string> {
  const leer = () =>
    bd().curso.findFirst({ where: { codigo: LOTO, empresa_id: null }, select: { id: true } });
  const hay = await leer();
  if (hay !== null) return hay.id;
  const categoria = await bd().categoria.findFirstOrThrow({ select: { id: true } });
  try {
    const nuevoCurso = await bd().curso.create({
      data: {
        categoria_id: categoria.id,
        codigo: LOTO,
        titulo: 'Riesgo eléctrico y bloqueo LOTO',
        descripcion: 'Curso de prueba.',
        portada_url: '/cursos/loto.webp',
        duracion_min: 60,
        obligatorio: false,
        alto_riesgo: true,
        nivel: 'basico',
        estado: 'publicado',
      },
      select: { id: true },
    });
    return nuevoCurso.id;
  } catch (error) {
    // Otro escenario lo creó a la vez.
    const otro = await leer();
    if (otro === null) throw error;
    return otro.id;
  }
}

/** Deja a la persona con Bloqueo y etiquetado aprobado y su certificado vigente. */
async function aprobar(empresa: string, usuario: string, haceDias = 0): Promise<void> {
  const matricula = await matriculaAprobada({ empresa, usuario, curso: await cursoLoto() });
  await certificarEn(matricula, {
    estado: 'vigente',
    // Día de Lima, como la API (P-103): con el día UTC fallaba de 19:00 a 24:00.
    emitido: enDias(-haceDias),
  });
}

async function persona(
  e: Escenario,
  clave: Persona,
  o: { sede?: string; empresa?: string; supervisor?: boolean; aprobo?: boolean } = {},
): Promise<string> {
  const empresa = o.empresa ?? e.andina.empresa;
  const sede = o.sede ?? e.andina.sedes.lima;
  const nombres = { rosa: 'Rosa', pedro: 'Pedro', carlos: 'Carlos', elena: 'Elena' }[clave];
  const id = await crearUsuario(empresa, {
    nombres,
    paterno: 'Ramos',
    sede,
    email: correoUnico(clave),
    verificado: true,
    clave: CLAVE_E2E,
    roles:
      o.supervisor === true
        ? [{ clave: 'supervisor', sede }, { clave: 'trabajador' }]
        : [{ clave: 'trabajador' }],
  });
  if (o.aprobo !== false) await aprobar(empresa, id);
  e.personas[clave] = id;
  return id;
}

const marcas = (mal: readonly string[] = []) =>
  PASOS.map((p) => ({ id: p.id, bien: !mal.includes(p.id) }));

async function registrar(
  token: string,
  usuario: string,
  o: { clave?: string; pasos?: { id: string; bien: boolean }[] } = {},
): Promise<RespuestaApi> {
  return api('POST', '/practicas', {
    token,
    cuerpo: {
      usuario_id: usuario,
      curso: LOTO,
      clave: o.clave ?? randomUUID(),
      pasos: o.pasos ?? marcas(),
    },
  });
}
const practicasDe = (usuario: string) =>
  bd().practica.findMany({ where: { usuario_id: usuario }, orderBy: { creado_en: 'asc' } });
const loSuyo = async (usuario: string) => ({
  matriculas: await bd().matricula.findMany({ where: { usuario_id: usuario } }),
  certificados: await bd().certificado.findMany({ where: { usuario_id: usuario } }),
  puntos: await bd().registroPuntos.count({ where: { usuario_id: usuario } }),
});

async function abrirPracticas(page: Page, usuario: string): Promise<void> {
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto('/admin/practicas');
  await expect(page.getByRole('heading', { level: 1, name: 'Prácticas' })).toBeVisible({
    timeout: 30_000,
  });
}
const paso = (page: Page, id: string) => {
  const p = PASOS.find((x) => x.id === id);
  if (p === undefined) throw new Error(`No hay un paso «${id}».`);
  return page.getByRole('group', { name: new RegExp(`\\. ${p.titulo}`) });
};
async function marcarTodos(page: Page, mal: readonly string[] = []): Promise<void> {
  for (const p of PASOS) {
    await paso(page, p.id)
      .getByRole('button', { name: mal.includes(p.id) ? 'A reforzar' : 'Lo hizo bien' })
      .click();
  }
}

// ── CP-PRA-01 a CP-PRA-03 · Registrar en el puesto ───────────────────────────

Dado(
  exacto('Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro'),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    const rosa = await persona(e, 'rosa');
    await persona(e, 'pedro', { supervisor: true, aprobo: false });
    e.antes = await loSuyo(rosa);
  },
);
async function abrirRosa(page: Page, e: Escenario): Promise<void> {
  await abrirPracticas(page, de(e, 'pedro'));
  await page
    .getByRole('list', { name: 'Trabajadores' })
    .getByRole('button', { name: /Rosa/ })
    .click();
  await expect(page.getByRole('heading', { level: 2, name: /Rosa/ })).toBeVisible();
}
Cuando(exacto('Pedro abre Prácticas y elige a Rosa'), async ({ mundo, page }) => {
  await abrirRosa(page, escenario(mundo));
  const boton = page.getByRole('button', { name: 'Faltan 6 pasos' });
  await expect(boton).toBeDisabled();
  await expect(
    page.getByText(/no te autoriza a operar equipos|no autoriza a operar/),
  ).toBeVisible();
  escenario(mundo).clave = 'boton revisado';
});
Cuando(exacto('Marca «Lo hizo bien» en los seis pasos y guarda'), async ({ page }) => {
  await marcarTodos(page);
  await page.getByRole('button', { name: 'Guardar práctica' }).click();
});
Entonces(
  exacto('Antes de marcar, el botón dice «Faltan 6 pasos» y no se puede pulsar'),
  ({ mundo }) => {
    // Se comprobó al abrir la lista: ahora ya está guardada.
    expect(escenario(mundo).clave).toBe('boton revisado');
  },
);
Entonces(exacto('Al guardar ve que Rosa demostró la tarea'), async ({ page }) => {
  await expect(page.getByRole('heading', { name: /Rosa.* demostró la tarea/ })).toBeVisible();
});
Entonces(
  exacto('La nota, el certificado, la matrícula y los puntos de Rosa no cambian'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(await loSuyo(de(e, 'rosa'))).toEqual(e.antes);
  },
);
const seccionPropia = (page: Page) =>
  page.getByRole('region', { name: 'Tu práctica en el puesto' });
Entonces(
  exacto('Rosa ve «Demostrada» en Inicio, con el aviso de que no la autoriza a operar equipos'),
  async ({ mundo, page }) => {
    await iniciarSesionEnNavegador(page, de(escenario(mundo), 'rosa'));
    await page.goto('/inicio');
    await expect(seccionPropia(page).getByText('Demostrada', { exact: true })).toBeVisible();
    await expect(seccionPropia(page).getByText(AVISO)).toBeVisible();
  },
);

Cuando(
  exacto('Pedro marca «A reforzar» en Libera y «Lo hizo bien» en los demás'),
  async ({ mundo, page }) => {
    await abrirRosa(page, escenario(mundo));
    await marcarTodos(page, ['libera']);
    await expect(page.getByRole('alert').filter({ hasText: 'Detén la tarea.' })).toHaveText(
      'Detén la tarea. Corrijan este paso antes de seguir.',
    );
    escenario(mundo).clave = 'alto visto';
  },
);
Cuando(exacto('Escribe qué debe mejorar y guarda'), async ({ page }) => {
  await page.getByLabel('¿Qué debe mejorar?').fill(NOTA);
  await page.getByRole('button', { name: 'Guardar práctica' }).click();
  await expect(page.getByRole('heading', { name: /Rosa.* debe reforzar/ })).toBeVisible();
});
Cuando(exacto('Rosa abre Inicio y Mi perfil'), async ({ mundo, page }) => {
  // Las dos pantallas se revisan en los resultados; aquí queda lo que vio Pedro.
  const e = escenario(mundo);
  const [p] = await practicasDe(de(e, 'rosa'));
  const proxima = p?.proxima_en?.toISOString().slice(0, 10) ?? '';
  const enLima = new Date(Date.now() - 5 * 3_600_000 + 7 * DIA_MS).toISOString().slice(0, 10);
  expect(proxima).toBe(enLima);
  const [, mes = '', dia = ''] = proxima.split('-');
  e.antes = `${dia}/${mes}`;
  await expect(page.getByText(`La próxima práctica es el ${dia}/${mes}.`)).toBeVisible();
});
Entonces(
  exacto('Al marcar Libera ve «Detén la tarea. Corrijan este paso antes de seguir.»'),
  ({ mundo }) => {
    expect(escenario(mundo).clave).toBe('alto visto');
  },
);
Entonces(
  exacto('Pedro ve que Rosa debe reforzar y que la próxima práctica es en 7 días'),
  async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Rosa.* debe reforzar/ })).toBeVisible();
  },
);
Entonces(
  exacto(
    'Rosa ve en los dos lugares el paso por reforzar, la nota de Pedro, la próxima fecha y «Repasar la lección»',
  ),
  async ({ mundo, page }) => {
    const e = escenario(mundo);
    await iniciarSesionEnNavegador(page, de(e, 'rosa'));
    for (const ruta of ['/inicio', '/perfil']) {
      await page.goto(ruta);
      const s = seccionPropia(page);
      await expect(s.getByText('Por reforzar', { exact: true })).toBeVisible();
      await expect(s.getByText('Vas bien. Te falta reforzar: Libera')).toBeVisible();
      await expect(s.getByText(new RegExp(`Pedro.* te dice: «${NOTA}»`))).toBeVisible();
      await expect(s.getByText(`Tu próxima práctica es el ${String(e.antes)}.`)).toBeVisible();
      await expect(s.getByRole('link', { name: /Repasar la lección/ })).toBeVisible();
      await expect(s.getByText(AVISO)).toBeVisible();
    }
  },
);

Cuando(
  exacto('Pedro marca los seis pasos y se corta la conexión al guardar'),
  async ({ mundo, page }) => {
    await abrirRosa(page, escenario(mundo));
    await marcarTodos(page);
    await page.context().setOffline(true);
    await page.getByRole('button', { name: 'Guardar práctica' }).click();
    await expect(page.getByText(/^No hay conexión\. Lo que marcaste sigue aquí/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lo hizo bien', pressed: true })).toHaveCount(6);
    escenario(mundo).antes = 'seis marcados';
    expect(await practicasDe(de(escenario(mundo), 'rosa'))).toHaveLength(0);
  },
);
Cuando(exacto('Vuelve la conexión y guarda de nuevo'), async ({ page }) => {
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Guardar práctica' }).click();
  await expect(page.getByRole('heading', { name: /Rosa.* demostró la tarea/ })).toBeVisible();
});
Cuando(exacto('La misma práctica se envía otras dos veces a la vez'), async ({ mundo }) => {
  const e = escenario(mundo);
  const rosa = de(e, 'rosa');
  const token = await tokenDe(de(e, 'pedro'));
  const clave = (await practicasDe(rosa))[0]?.clave ?? '';
  const dos = await Promise.all([1, 2].map(() => registrar(token, rosa, { clave })));
  for (const r of dos) {
    expect(r.estado, JSON.stringify(r.cuerpo)).toBeLessThan(300);
    expect(r.cuerpo.resultado).toBe('demostrada');
  }
});
Cuando(exacto('Se envía otra práctica sin un paso'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.incompleta = await registrar(await tokenDe(de(e, 'pedro')), de(e, 'rosa'), {
    pasos: marcas().slice(1),
  });
});
Entonces(exacto('Sin conexión, la pantalla conserva los seis pasos marcados'), ({ mundo }) => {
  expect(escenario(mundo).antes).toBe('seis marcados');
});
Entonces(exacto('Queda una sola práctica registrada'), async ({ mundo }) => {
  expect(await practicasDe(de(escenario(mundo), 'rosa'))).toHaveLength(1);
});
Entonces(
  exacto('La práctica incompleta responde 422 «Marca todos los pasos antes de guardar.»'),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'incompleta');
    expect(r.estado).toBe(422);
    expect(JSON.stringify(r.cuerpo)).toContain('Marca todos los pasos antes de guardar.');
  },
);

// ── CP-PRA-06 · Nadie registra la suya ───────────────────────────────────────

Dado(
  exacto(
    'Pedro, supervisor de Lima, y María, admin de empresa, que aprobaron Bloqueo y etiquetado',
  ),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    await persona(e, 'pedro', { supervisor: true });
    await aprobar(e.andina.empresa, e.andina.maria);
  },
);
Cuando(exacto('Pedro intenta registrar la suya'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  await abrirPracticas(page, de(e, 'pedro'));
  await expect(
    page.getByRole('list', { name: 'Trabajadores' }).getByRole('button', { name: /Pedro/ }),
  ).toBeDisabled();
  e.respuestas.pedro = await registrar(await tokenDe(de(e, 'pedro')), de(e, 'pedro'));
});
Cuando(exacto('María intenta registrar la suya'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.maria = await registrar(await tokenDe(e.andina.maria), e.andina.maria);
});
Cuando(exacto('María registra la de Pedro'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await registrar(await tokenDe(e.andina.maria), de(e, 'pedro'));
  expect(r.estado, JSON.stringify(r.cuerpo)).toBeLessThan(300);
});
const NO_LA_SUYA = 'Nadie registra su propia práctica.';
Entonces(
  exacto(`Pedro ve la suya sin poder abrirla y la API responde 403 «${NO_LA_SUYA}»`),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'pedro');
    expect([r.estado, mensajeError(r)]).toEqual([403, NO_LA_SUYA]);
  },
);
Entonces(exacto('María recibe el mismo 403'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'maria');
  expect([r.estado, mensajeError(r)]).toEqual([403, NO_LA_SUYA]);
});
Entonces(exacto('La de Pedro queda demostrada'), async ({ mundo }) => {
  const e = escenario(mundo);
  const [p, ...mas] = await practicasDe(de(e, 'pedro'));
  expect(mas).toHaveLength(0);
  expect(p).toMatchObject({ resultado: 'demostrada', registrado_por: e.andina.maria });
});

// ── CP-PRA-07 · Cada uno en su alcance ───────────────────────────────────────

const sedeCallao = async (e: Escenario): Promise<string> =>
  (await bd().sede.create({ data: { empresa_id: e.andina.empresa, nombre: 'Planta Callao' } })).id;
const aseguradoraDe = async (empresa: string): Promise<string> =>
  (
    await bd().empresa.findUniqueOrThrow({
      where: { id: empresa },
      select: { aseguradora_id: true },
    })
  ).aseguradora_id;

Dado(
  exacto('trabajadores de Lima, de Callao y de otra empresa que aprobaron Bloqueo y etiquetado'),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    e.otra = await crearAndina();
    await persona(e, 'rosa');
    await persona(e, 'carlos', { sede: await sedeCallao(e) });
    await persona(e, 'elena', { empresa: e.otra.empresa, sede: e.otra.sedes.lima });
    await persona(e, 'pedro', { supervisor: true, aprobo: false });
  },
);
Cuando(exacto('El supervisor de Lima abre Prácticas'), async ({ mundo, page }) => {
  await abrirPracticas(page, de(escenario(mundo), 'pedro'));
});
Cuando(exacto('Intenta registrar al de Callao y al de otra empresa'), async ({ mundo }) => {
  const e = escenario(mundo);
  const token = await tokenDe(de(e, 'pedro'));
  e.respuestas.callao = await registrar(token, de(e, 'carlos'));
  e.respuestas.ajena = await registrar(token, de(e, 'elena'));
});
Cuando(
  exacto('Lo intentan un trabajador, el admin de aseguradora y el superadmin'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const rosa = de(e, 'rosa');
    e.respuestas.trabajador = await registrar(await tokenDe(de(e, 'carlos')), rosa);
    e.respuestas.aseguradora = await registrar(
      await tokenAseguradora(await adminDeAseguradora(await aseguradoraDe(e.andina.empresa))),
      rosa,
    );
    e.respuestas.superadmin = await registrar(await tokenSuperadmin(), rosa);
  },
);
Entonces(exacto('Solo ve a los de Lima'), async ({ page }) => {
  const lista = page.getByRole('list', { name: 'Trabajadores' });
  await expect(lista.getByRole('listitem')).toHaveCount(1);
  await expect(lista).toContainText('Rosa');
});
Entonces(exacto('Recibe 404 en los dos casos y no se guarda nada'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(respuesta(e, 'callao').estado).toBe(404);
  expect(respuesta(e, 'ajena').estado).toBe(404);
  const ids = [de(e, 'rosa'), de(e, 'carlos'), de(e, 'elena')];
  expect(await bd().practica.count({ where: { usuario_id: { in: ids } } })).toBe(0);
});
Entonces(exacto('Los tres reciben 403 SIN_PERMISO'), ({ mundo }) => {
  const e = escenario(mundo);
  for (const quien of ['trabajador', 'aseguradora', 'superadmin']) {
    const r = respuesta(e, quien);
    expect(r.estado, quien).toBe(403);
    expect(r.cuerpo.error, quien).toMatchObject({ codigo: 'SIN_PERMISO' });
  }
});

// ── CP-PRA-08 · Configuración general y de la empresa ────────────────────────

async function leerConfiguracion(e: Escenario, cuando: string): Promise<void> {
  for (const [nombre, a] of [
    ['andina', e.andina],
    ['otra', e.otra],
  ] as const) {
    if (a === undefined) continue;
    e.respuestas[`${nombre} ${cuando}`] = await api('GET', '/practicas/configuracion', {
      token: await tokenDe(a.maria),
    });
  }
}
Dado(
  exacto('la configuración inicial de la práctica en una aseguradora con dos empresas'),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    e.otra = await crearAndina();
    const aseguradora_id = await aseguradoraDe(e.andina.empresa);
    await bd().empresa.update({ where: { id: e.otra.empresa }, data: { aseguradora_id } });
    e.aseguradora = await tokenAseguradora(await adminDeAseguradora(aseguradora_id));
    await persona(e, 'rosa');
    await persona(e, 'elena', { empresa: e.otra.empresa, sede: e.otra.sedes.lima });
    await persona(e, 'pedro', { supervisor: true, aprobo: false });
    await leerConfiguracion(e, 'antes');
  },
);
Cuando(
  exacto('El admin de aseguradora guarda la general con 60 días de plazo'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const r = await api('PUT', '/practicas/configuracion', {
      token: e.aseguradora ?? '',
      cuerpo: { ...VALORES, plazo_dias: 60 },
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  },
);
Cuando(exacto('María, admin de Andina, desactiva la suya'), async ({ mundo, page }) => {
  const e = escenario(mundo);
  await abrirPracticas(page, e.andina.maria);
  await page.getByRole('tab', { name: 'Configuración' }).click();
  await expect(page.getByText('Tu empresa sigue la configuración general.')).toBeVisible();
  await page.getByRole('switch', { name: 'Práctica activada' }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('button', { name: 'Usar la general' })).toBeVisible();
  await leerConfiguracion(e, 'propia');
  for (const p of ['rosa', 'elena'] as const) {
    e.respuestas[`${p} propia`] = await api('GET', '/me/practicas', {
      token: await tokenDe(de(e, p)),
    });
  }
});
Cuando(exacto('María vuelve a la general'), async ({ mundo, page }) => {
  await page.getByRole('button', { name: 'Usar la general' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Usar la general' }).click();
  await expect(page.getByText('Listo: desde ahora vale la general.')).toBeVisible();
  await leerConfiguracion(escenario(mundo), 'final');
});
Entonces(
  exacto('Antes de guardar, las dos empresas ven 30 días y Bloqueo y etiquetado'),
  ({ mundo }) => {
    for (const quien of ['andina', 'otra']) {
      expect(respuesta(escenario(mundo), `${quien} antes`).cuerpo, quien).toMatchObject(VALORES);
    }
  },
);
Entonces(
  exacto(
    'Con la suya, los trabajadores de Andina no tienen práctica y los de la otra empresa tienen 60 días',
  ),
  ({ mundo }) => {
    const e = escenario(mundo);
    expect(respuesta(e, 'andina propia').cuerpo).toMatchObject({
      activa: false,
      origen: 'empresa',
    });
    expect(respuesta(e, 'otra propia').cuerpo).toMatchObject({ activa: true, plazo_dias: 60 });
    expect(respuesta(e, 'rosa propia').cuerpo.datos).toEqual([]);
    const [p] = respuesta(e, 'elena propia').cuerpo.datos as { estado: string; hasta: string }[];
    expect(p?.estado).toBe('pendiente');
    const dias = Math.round((Date.parse(p?.hasta ?? '') - Date.now()) / DIA_MS);
    expect(dias).toBeGreaterThanOrEqual(59);
  },
);
Entonces(exacto('Al volver a la general, Andina tiene 60 días'), ({ mundo }) => {
  expect(respuesta(escenario(mundo), 'andina final').cuerpo).toMatchObject({
    activa: true,
    plazo_dias: 60,
    origen: 'aseguradora',
  });
});
Entonces(
  exacto('El supervisor recibe 403 SIN_PERMISO al pedir la configuración de la práctica'),
  async ({ mundo }) => {
    const r = await api('GET', '/practicas/configuracion', {
      token: await tokenDe(de(escenario(mundo), 'pedro')),
    });
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
  },
);

// ── CP-PRA-09 · Solo registra el supervisor ──────────────────────────────────

Dado(exacto('la configuración de Andina con «Solo supervisor»'), async ({ mundo }) => {
  const e = await nuevo(mundo);
  await persona(e, 'rosa');
  await persona(e, 'pedro', { supervisor: true });
  const r = await api('PUT', '/practicas/configuracion', {
    token: await tokenDe(e.andina.maria),
    cuerpo: { ...VALORES, quien_registra: 'supervisor' },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});
Cuando(exacto('María intenta registrar a Rosa'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.rosa = await registrar(await tokenDe(e.andina.maria), de(e, 'rosa'));
});
Cuando(exacto('María registra a Pedro, que es supervisor'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.pedro = await registrar(await tokenDe(e.andina.maria), de(e, 'pedro'));
});
Cuando(
  exacto('María guarda la configuración sin cursos y con 20 días de plazo'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.respuestas.invalida = await api('PUT', '/practicas/configuracion', {
      token: await tokenDe(e.andina.maria),
      cuerpo: { ...VALORES, cursos: [], plazo_dias: 20 },
    });
  },
);
Entonces(
  exacto('Recibe 403 «En tu empresa, la práctica la registra el supervisor de la sede.»'),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'rosa');
    expect([r.estado, mensajeError(r)]).toEqual([
      403,
      'En tu empresa, la práctica la registra el supervisor de la sede.',
    ]);
  },
);
Entonces(exacto('La de Pedro se guarda'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(respuesta(e, 'pedro').estado).toBeLessThan(300);
  expect(await practicasDe(de(e, 'pedro'))).toHaveLength(1);
  expect(await practicasDe(de(e, 'rosa'))).toHaveLength(0);
});
Entonces(
  exacto('Responde 422 con «Elige al menos un curso.» y «Elige un plazo de 7, 15, 30 o 60 días.»'),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'invalida');
    expect(r.estado).toBe(422);
    const cuerpo = JSON.stringify(r.cuerpo);
    expect(cuerpo).toContain('Elige al menos un curso.');
    expect(cuerpo).toContain('Elige un plazo de 7, 15, 30 o 60 días.');
  },
);

// ── CP-PRA-10 · Dónde reforzar ───────────────────────────────────────────────

Dado(
  exacto('prácticas registradas en Lima y en Callao, con Libera por reforzar en Callao'),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    await persona(e, 'rosa');
    await persona(e, 'carlos', { sede: await sedeCallao(e) });
    await persona(e, 'pedro', { supervisor: true, aprobo: false });
    const token = await tokenDe(e.andina.maria);
    for (const r of [
      await registrar(token, de(e, 'rosa')),
      await registrar(token, de(e, 'carlos'), { pasos: marcas(['libera']) }),
    ]) {
      expect(r.estado, JSON.stringify(r.cuerpo)).toBeLessThan(300);
    }
  },
);
const resultados = (page: Page) => page.getByRole('region', { name: /LOTO|[Bb]loqueo/ });
const sedesVistas = (page: Page) =>
  resultados(page).getByRole('listitem').filter({ hasText: '% demostrada' });
Cuando(exacto('María abre los resultados de Prácticas'), async ({ mundo, page }) => {
  await abrirPracticas(page, escenario(mundo).andina.maria);
  await page.getByRole('tab', { name: 'Resultados' }).click();
  await expect(sedesVistas(page)).toHaveCount(2);
  await expect(sedesVistas(page).first()).toContainText('Planta Callao');
  await expect(sedesVistas(page).last()).toContainText('100 % demostrada');
  await expect(resultados(page)).toContainText('El paso que más se refuerza: «Libera');
  escenario(mundo).antes = 'visto por María';
});
Cuando(exacto('El supervisor de Lima abre los suyos'), async ({ mundo, page }) => {
  await abrirPracticas(page, de(escenario(mundo), 'pedro'));
  await page.getByRole('tab', { name: 'Resultados' }).click();
});
Cuando(exacto('El admin de aseguradora pide el reporte'), async ({ mundo }) => {
  const e = escenario(mundo);
  const cuenta = await adminDeAseguradora(await aseguradoraDe(e.andina.empresa));
  e.respuestas.reporte = await api('GET', '/practicas/reporte', {
    token: await tokenAseguradora(cuenta),
  });
});
Entonces(
  exacto(
    'María ve las dos sedes, primero la que tiene menos demostradas, y que Libera es el paso que más se refuerza',
  ),
  ({ mundo }) => {
    expect(escenario(mundo).antes).toBe('visto por María');
  },
);
Entonces(exacto('El supervisor ve solo Lima'), async ({ page }) => {
  await expect(sedesVistas(page)).toHaveCount(1);
  await expect(sedesVistas(page)).toContainText('Planta Lima');
  await expect(page.getByRole('tab', { name: 'Configuración' })).toHaveCount(0);
});
Entonces(
  exacto(
    'El admin de aseguradora ve también la empresa de cada sede y ningún nombre de trabajador',
  ),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'reporte');
    expect(r.estado).toBe(200);
    const cuerpo = JSON.stringify(r.cuerpo);
    expect(cuerpo).toContain('Empresa Andina S.A.C.');
    expect(cuerpo).toContain('Planta Callao');
    expect(cuerpo).not.toMatch(/Rosa|Carlos|Ramos/);
  },
);
