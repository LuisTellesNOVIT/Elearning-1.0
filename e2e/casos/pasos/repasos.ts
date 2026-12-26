/**
 * Pasos de repasos.feature (T-160 #601): CP-RPS-01 a CP-RPS-05 (RN-RPS-01, RN-RPS-02 y RN-RPS-04 a
 * RN-RPS-07). La creación a los días configurados (CP-RPS-06 y CP-RPS-07) se prueba con el reloj fijo
 * en apps/api/test/repasos.integracion.test.ts; aquí los repasos se crean en la base.
 */
import { expect, type Page } from '@playwright/test';
import {
  api,
  iniciarSesionEnNavegador,
  mensajeError,
  type RespuestaApi,
  tokenDe,
} from '../datos-acceso.js';
import { adminDeAseguradora, tokenAseguradora } from '../datos-aseguradora.js';
import { crearCursoConBanco } from '../datos-banco.js';
import { certificarEn, matriculaAprobada } from '../datos-certificados.js';
import { trabajadorDe } from '../datos-evaluacion.js';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const DIA_MS = 86_400_000;
const CALIENTE = '¿Qué haces antes de soldar?';
const SALIDA = '¿Qué haces con la salida bloqueada?';
const VALORES = {
  activo: true,
  dias: [7, 30, 90],
  preguntas: 3,
  alcance: 'todos',
  curso_ids: [],
  plazo_dias: 7,
  avisar_correo: true,
};

interface Escenario {
  andina: Andina;
  otra?: Andina;
  aseguradora?: string;
  norma?: string;
  carlos?: string;
  supervisor?: string;
  repaso?: string;
  curso?: string;
  antes?: unknown;
  respuestas: Record<string, RespuestaApi>;
}
const escenario = (mundo: Mundo): Escenario => {
  const e = mundo.repasos as Escenario | undefined;
  if (e === undefined) throw new Error('Falta el escenario de los repasos.');
  return e;
};
const exigir = <T>(valor: T | undefined, que: string): T => {
  if (valor === undefined) throw new Error(`Falta ${que} del escenario.`);
  return valor;
};
async function nuevo(mundo: Mundo): Promise<Escenario> {
  const e: Escenario = { andina: await crearAndina(), respuestas: {} };
  mundo.repasos = e;
  return e;
}
const respuesta = (e: Escenario, nombre: string): RespuestaApi =>
  exigir(e.respuestas[nombre], `la respuesta «${nombre}»`);

/** Curso con dos preguntas; en las dos la correcta es «Bloquear y etiquetar». */
async function curso(e: Escenario): Promise<string> {
  const c = await crearCursoConBanco({
    empresa: e.andina.empresa,
    titulo: 'Trabajos en caliente',
    preguntas: [{ enunciado: CALIENTE }, { enunciado: SALIDA }],
  });
  await bd().curso.update({ where: { id: c.curso }, data: { estado: 'publicado' } });
  await bd().modulo.create({
    data: {
      curso_id: c.curso,
      orden: 1,
      titulo: 'Lo esencial',
      lecciones: {
        create: {
          orden: 1,
          titulo: 'Guía de trabajos en caliente',
          tipo: 'texto',
          duracion_min: 5,
          permite_offline: true,
          hash_contenido: 'a'.repeat(64),
        },
      },
    },
  });
  e.curso = c.curso;
  return c.curso;
}

/** Repaso de 2 preguntas de quien aprobó hace 7 días; `aciertos` lo deja respondido. */
async function repaso(
  e: Escenario,
  usuario: string,
  o: { vence?: Date; aciertos?: readonly [boolean, boolean] } = {},
): Promise<string> {
  const cursoId = exigir(e.curso, 'el curso');
  const matricula = await matriculaAprobada({
    empresa: e.andina.empresa,
    usuario,
    curso: cursoId,
  });
  await certificarEn(matricula, {
    estado: 'vigente',
    emitido: new Date(Date.now() - 7 * DIA_MS),
  });
  const preguntas = await bd().pregunta.findMany({
    where: { banco: { curso_id: cursoId } },
    orderBy: { enunciado: 'asc' },
    include: { alternativas: { orderBy: { letra: 'asc' } } },
  });
  const sorteadas = preguntas.map((p) => ({
    pregunta_id: p.id,
    tipo: p.tipo,
    enunciado: p.enunciado,
    retroalimentacion: p.retroalimentacion,
    alternativas: p.alternativas.map((a) => ({
      id: a.id,
      letra: a.letra,
      texto: a.texto,
      es_correcta: a.es_correcta,
    })),
  }));
  const respuestas = (o.aciertos ?? []).map((correcta, i) => ({
    pregunta_id: sorteadas[i]?.pregunta_id ?? '',
    marcadas: [sorteadas[i]?.alternativas[correcta ? 0 : 2]?.id ?? ''],
    correcta,
  }));
  const r = await bd().repaso.create({
    data: {
      empresa_id: e.andina.empresa,
      usuario_id: usuario,
      curso_id: cursoId,
      matricula_id: matricula,
      dia: 7,
      preguntas: sorteadas,
      respuestas,
      estado: o.aciertos === undefined ? 'pendiente' : 'respondido',
      respondido_en: o.aciertos === undefined ? null : new Date(),
      avisar_correo: false,
      vence_en: o.vence ?? new Date(Date.now() + 5 * DIA_MS),
    },
    select: { id: true },
  });
  return r.id;
}

const pantallaRepasos = async (page: Page, usuario: string) => {
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto('/admin/repasos');
  await expect(page.getByRole('heading', { level: 1, name: 'Repasos' })).toBeVisible({
    timeout: 30_000,
  });
};

// ── CP-RPS-01 · Configuración general y de la empresa ────────────────────────

Dado(
  exacto('la configuración inicial del repaso en una aseguradora con dos empresas'),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    e.otra = await crearAndina();
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: e.andina.empresa },
      select: { aseguradora_id: true },
    });
    await bd().empresa.update({ where: { id: e.otra.empresa }, data: { aseguradora_id } });
    e.aseguradora = await tokenAseguradora(await adminDeAseguradora(aseguradora_id));
    e.supervisor = await crearUsuario(e.andina.empresa, {
      nombres: 'Pedro',
      paterno: 'Ramos',
      sede: e.andina.sedes.lima,
      email: correoUnico('pedro'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }, { clave: 'trabajador' }],
    });
    await leerLasDos(e, 'antes');
  },
);
async function leerLasDos(e: Escenario, cuando: string): Promise<void> {
  const token = async (a: Andina) => tokenDe(a.maria);
  e.respuestas[`andina ${cuando}`] = await api('GET', '/repasos/configuracion', {
    token: await token(e.andina),
  });
  e.respuestas[`otra ${cuando}`] = await api('GET', '/repasos/configuracion', {
    token: await token(exigir(e.otra, 'la otra empresa')),
  });
}
Cuando(
  exacto('El admin de aseguradora guarda la general con 10 y 45 días y 2 preguntas'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const r = await api('PUT', '/repasos/configuracion', {
      token: exigir(e.aseguradora, 'el admin de aseguradora'),
      cuerpo: { ...VALORES, dias: [10, 45], preguntas: 2 },
    });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  },
);
Cuando(
  exacto('María, admin de Andina, guarda la suya con 5 preguntas'),
  async ({ mundo, page }) => {
    const e = escenario(mundo);
    await pantallaRepasos(page, e.andina.maria);
    await expect(page.getByText('Tu empresa sigue la configuración general.')).toBeVisible();
    await page
      .getByRole('group', { name: 'Preguntas por repaso' })
      .getByRole('button', { name: '5' })
      .click();
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Tu empresa tiene su propia configuración.')).toBeVisible();
    await leerLasDos(e, 'propia');
  },
);
Cuando(exacto('María elige «Usar la general»'), async ({ mundo, page }) => {
  await page.getByRole('button', { name: 'Usar la general' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Usar la general' }).click();
  await expect(page.getByText('Tu empresa sigue la configuración general.').first()).toBeVisible();
  await leerLasDos(escenario(mundo), 'general');
});
Entonces(
  exacto('Antes de guardar, las dos empresas ven 7, 30 y 90 días y 3 preguntas'),
  ({ mundo }) => {
    for (const empresa of ['andina', 'otra'])
      expect(respuesta(escenario(mundo), `${empresa} antes`).cuerpo).toMatchObject({
        dias: [7, 30, 90],
        preguntas: 3,
        origen: 'inicial',
      });
  },
);
Entonces(
  exacto('Con la suya, Andina ve 5 preguntas y la otra empresa sigue la general'),
  ({ mundo }) => {
    const e = escenario(mundo);
    expect(respuesta(e, 'andina propia').cuerpo).toMatchObject({ preguntas: 5, origen: 'empresa' });
    expect(respuesta(e, 'otra propia').cuerpo).toMatchObject({
      dias: [10, 45],
      preguntas: 2,
      origen: 'aseguradora',
    });
  },
);
Entonces(exacto('Al volver a la general, Andina ve 10 y 45 días y 2 preguntas'), ({ mundo }) => {
  expect(respuesta(escenario(mundo), 'andina general').cuerpo).toMatchObject({
    dias: [10, 45],
    preguntas: 2,
    origen: 'aseguradora',
  });
});
Entonces(
  exacto('El supervisor recibe 403 SIN_PERMISO al pedir la configuración'),
  async ({ mundo }) => {
    const token = await tokenDe(exigir(escenario(mundo).supervisor, 'el supervisor'));
    const r = await api('GET', '/repasos/configuracion', { token });
    expect(r.estado).toBe(403);
    expect(r.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
  },
);

// ── CP-RPS-02 · Valores que no se aceptan ────────────────────────────────────

/** Mensajes que mostró la pantalla en cada paso. */
const visto = (mundo: Mundo): string[] => (mundo.mensajesRepaso ??= []) as string[];
const anotarAlerta = async (page: Page, mundo: Mundo) => {
  visto(mundo).push(await page.locator('main').getByRole('alert').last().innerText());
};
const agregarDia = async (page: Page, dia: string) => {
  await page.getByLabel('Días del nuevo repaso').fill(dia);
  await page.getByRole('button', { name: 'Agregar' }).click();
};

Dado(exacto('la pantalla Repasos de María'), async ({ mundo, page }) => {
  const e = await nuevo(mundo);
  await pantallaRepasos(page, e.andina.maria);
});
Cuando(exacto('Agrega el día 366'), async ({ mundo, page }) => {
  await agregarDia(page, '366');
  await anotarAlerta(page, mundo);
});
Cuando(exacto('Agrega el día 7, que ya está'), async ({ mundo, page }) => {
  await agregarDia(page, '7');
  await anotarAlerta(page, mundo);
});
Cuando(exacto('Quita los días hasta dejar uno e intenta quitar ese'), async ({ mundo, page }) => {
  for (const d of ['7', '30', '90'])
    await page.getByRole('button', { name: `Quitar ${d} días` }).click();
  await anotarAlerta(page, mundo);
});
Cuando(
  exacto('Elige «Los que elija» sin marcar ningún curso y guarda'),
  async ({ mundo, page }) => {
    await page.getByRole('button', { name: 'Los que elija' }).click();
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await expect(page.getByText('Elige al menos un curso.')).toBeVisible();
    visto(mundo).push('Elige al menos un curso.');
  },
);
for (const [i, mensaje] of [
  'Escribe un número de 1 a 365.',
  'Ese día ya está en la lista.',
  'Debe quedar al menos un repaso. Para no enviar ninguno, desactívalo arriba.',
].entries()) {
  Entonces(exacto(`Muestra «${mensaje}»`), { tags: '@CP-RPS-02' }, ({ mundo }) => {
    expect(visto(mundo)[i]).toBe(mensaje);
  });
}
Entonces(exacto('Muestra «Elige al menos un curso.» y no se guarda nada'), async ({ mundo }) => {
  expect(visto(mundo)[3]).toBe('Elige al menos un curso.');
  const { empresa } = escenario(mundo).andina;
  expect(await bd().repasoConfig.count({ where: { empresa_id: empresa } })).toBe(0);
});

// ── CP-RPS-03 · Responder el repaso ──────────────────────────────────────────

const resultadosDe = async (usuario: string) => ({
  matriculas: await bd().matricula.findMany({ where: { usuario_id: usuario } }),
  certificados: await bd().certificado.findMany({ where: { usuario_id: usuario } }),
  puntos: await bd().registroPuntos.count({ where: { usuario_id: usuario } }),
});

Dado(exacto('Norma con un repaso de 2 preguntas por responder'), async ({ mundo }) => {
  const e = await nuevo(mundo);
  await curso(e);
  e.norma = await trabajadorDe(e.andina.empresa, 'Norma', 'Quispe');
  e.repaso = await repaso(e, e.norma);
  e.antes = await resultadosDe(e.norma);
});
Cuando(exacto('Ingresa a Inicio y pulsa «Responder» en su repaso'), async ({ mundo, page }) => {
  await iniciarSesionEnNavegador(page, exigir(escenario(mundo).norma, 'Norma'));
  await page.goto('/inicio');
  await page
    .getByRole('region', { name: '¿Te acuerdas?' })
    .getByRole('link', { name: 'Responder el repaso de Trabajos en caliente' })
    .click();
  await expect(page.getByText('Repaso · 1 de 2')).toBeVisible();
});
Cuando(exacto('Falla la primera pregunta'), async ({ page }) => {
  await page.getByRole('button', { name: 'Seguir trabajando' }).click();
  await expect(page.getByText('No era esa.')).toBeVisible();
});
Entonces(
  exacto('Al fallar ve la respuesta correcta, la explicación y el enlace a la lectura'),
  ({ mundo }) => {
    expect(mundo.correccionRepaso).toBe(true);
  },
);
Cuando(exacto('Acierta la segunda y termina'), async ({ mundo, page }) => {
  // La corrección de la primera solo se ve antes de seguir.
  await expect(page.getByRole('button', { name: /Bloquear y etiquetar.*Correcta/ })).toBeVisible();
  await expect(page.getByText('El bloqueo protege a quien interviene el equipo.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Guía de trabajos en caliente' })).toBeVisible();
  mundo.correccionRepaso = true;

  await page.getByRole('button', { name: 'Siguiente pregunta' }).click();
  await page.getByRole('button', { name: 'Bloquear y etiquetar' }).click();
  await expect(page.getByText('¡Correcto!')).toBeVisible();
  await page.getByRole('button', { name: 'Terminar repaso' }).click();
});
Entonces(exacto('Al terminar ve «Recordaste 1 de 2»'), async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Terminaste tu repaso' })).toBeVisible();
  await expect(page.getByText('Recordaste 1 de 2')).toBeVisible();
});
Entonces(exacto('Inicio ya no muestra el repaso'), async ({ page }) => {
  await page.getByRole('link', { name: 'Volver a Inicio' }).click();
  await expect(page.getByRole('heading', { name: 'Hola, Norma' })).toBeVisible();
  await expect(page.getByRole('region', { name: '¿Te acuerdas?' })).toHaveCount(0);
});
Entonces(exacto('Su nota, su certificado y sus puntos no cambian'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(await resultadosDe(exigir(e.norma, 'Norma'))).toEqual(e.antes);
});

// ── CP-RPS-04 · Repaso vencido o de otra persona ─────────────────────────────

Dado(exacto('Norma con un repaso cuyo plazo terminó ayer'), async ({ mundo }) => {
  const e = await nuevo(mundo);
  await curso(e);
  e.norma = await trabajadorDe(e.andina.empresa, 'Norma', 'Quispe');
  e.carlos = await trabajadorDe(e.andina.empresa, 'Carlos', 'Huamán');
  e.repaso = await repaso(e, e.norma, { vence: new Date(Date.now() - DIA_MS) });
});
Cuando(exacto('Norma responde una pregunta de ese repaso'), async ({ mundo }) => {
  const e = escenario(mundo);
  const id = exigir(e.repaso, 'el repaso');
  const token = await tokenDe(exigir(e.norma, 'Norma'));
  const p = await bd().pregunta.findFirstOrThrow({
    where: { banco: { curso_id: exigir(e.curso, 'el curso') } },
    include: { alternativas: true },
  });
  e.respuestas.tarde = await api('POST', `/me/repasos/${id}/respuestas`, {
    token,
    cuerpo: { pregunta_id: p.id, alternativas: [p.alternativas[0]?.id] },
  });
});
Cuando(exacto('Carlos abre el repaso de Norma'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.ajeno = await api('GET', `/me/repasos/${exigir(e.repaso, 'el repaso')}`, {
    token: await tokenDe(exigir(e.carlos, 'Carlos')),
  });
});
Entonces(exacto('Responde 410 «El plazo para responder este repaso terminó.»'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'tarde');
  expect(r.estado).toBe(410);
  expect(mensajeError(r)).toBe('El plazo para responder este repaso terminó.');
});
Entonces(exacto('Carlos recibe 404 NO_ENCONTRADO'), { tags: '@CP-RPS-04' }, ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'ajeno');
  expect(r.estado).toBe(404);
  expect(r.cuerpo.error).toMatchObject({ codigo: 'NO_ENCONTRADO' });
});

// ── CP-RPS-05 · El supervisor ve qué reforzar ────────────────────────────────

Dado(
  exacto('dos trabajadores de Lima y uno de Callao que respondieron su repaso'),
  async ({ mundo }) => {
    const e = await nuevo(mundo);
    await curso(e);
    const callao = await bd().sede.create({
      data: { empresa_id: e.andina.empresa, nombre: 'Planta Callao' },
    });
    const gente: [string, string, readonly [boolean, boolean]][] = [
      ['Norma', e.andina.sedes.lima, [true, false]],
      ['Carlos', e.andina.sedes.lima, [false, false]],
      ['Elena', callao.id, [false, true]],
    ];
    for (const [nombres, sede, aciertos] of gente) {
      const id = await trabajadorDe(e.andina.empresa, nombres, 'Quispe');
      await bd().usuario.update({ where: { id }, data: { sede_id: sede } });
      await repaso(e, id, { aciertos });
    }
    e.supervisor = await crearUsuario(e.andina.empresa, {
      nombres: 'Pedro',
      paterno: 'Ramos',
      sede: e.andina.sedes.lima,
      email: correoUnico('pedro'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }],
    });
  },
);
Cuando(exacto('El supervisor de Lima abre Repasos'), async ({ mundo, page }) => {
  await pantallaRepasos(page, exigir(escenario(mundo).supervisor, 'el supervisor'));
});
Entonces(exacto('Ve «2 de 2» respondidos, sin contar el de Callao'), async ({ page }) => {
  await expect(page.getByText('Respondieron 2 de 2')).toBeVisible();
});
Entonces(
  exacto('Ve primero la pregunta que más fallaron, con su explicación'),
  async ({ page }) => {
    const primera = page
      .getByRole('region', { name: 'Para reforzar en la charla' })
      .getByRole('listitem')
      .first();
    // Las preguntas del repaso van por orden alfabético: primero la de soldar y luego la de la salida.
    await expect(primera).toContainText(SALIDA);
    await expect(primera).toContainText('Fallaron 2 de 2');
    await expect(primera).toContainText('El bloqueo protege a quien interviene el equipo.');
  },
);
Entonces(exacto('No ve la configuración ni nombres de trabajadores'), async ({ page }) => {
  await expect(page.getByRole('tab', { name: 'Configuración' })).toHaveCount(0);
  await expect(page.locator('main').getByText(/Norma|Carlos|Elena/)).toHaveCount(0);
});
