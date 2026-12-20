/**
 * Pasos de notificaciones.feature para T-79 · Recordatorios manuales (#434): CP-NOT-16 a CP-NOT-18
 * (RN-NOT-07; P-178 #433 punto 1; propuesta de P-180 #443).
 *
 * La API de la e2e corre con el reloj real: si la prueba corre de 21:00 a 07:00 de Lima, el
 * recordatorio queda en la cola hasta las 07:00 (RN-NOT-02) y la pantalla lo dice. Por eso los
 * pasos revisan el canal del envío en envio_mensaje (RN-NOT-01), que se decide al pedirlo, y no la
 * entrega.
 */
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { api, iniciarSesionEnNavegador, tokenDe } from '../datos-acceso.js';
import {
  crearCategoria,
  crearCurso,
  crearMatricula,
  type EstadoMatricula,
} from '../datos-cursos.js';
import { conectarWhatsappEnBase } from '../datos-integraciones.js';
import {
  abrirReportes,
  conCertificado,
  crearCursoReporte,
  enDias,
  matricular,
} from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const CAMPANA = 'Tu empresa te recuerda completar tus cursos pendientes.';
const ACCION = 'usuario.recordatorio';

interface Escenario {
  andina: Andina;
  personas: Record<string, string>;
  /** Respuestas de la API de CP-NOT-17. */
  respuestas: Record<string, { estado: number; cuerpo: Record<string, unknown> }>;
  /** Pedidos POST /v1/recordatorios que hizo la pantalla, con sus usuario_ids. */
  pedidos: string[][];
}

function escenario(mundo: Mundo): Escenario {
  const e = mundo.recordatorios as Escenario | undefined;
  if (e === undefined) throw new Error('Falta el escenario de los recordatorios.');
  return e;
}

const persona = (e: Escenario, nombre: string): string => {
  const id = e.personas[nombre];
  if (id === undefined) throw new Error(`Falta ${nombre} en el escenario.`);
  return id;
};

async function nuevoEscenario(mundo: Mundo): Promise<Escenario> {
  const e: Escenario = { andina: await crearAndina(), personas: {}, respuestas: {}, pedidos: [] };
  mundo.recordatorios = e;
  return e;
}

/** Trabajador de Andina con correo (salvo que se pida otra cosa) y, si se pide, WhatsApp. */
async function trabajador(
  e: Escenario,
  nombres: string,
  d: { email?: boolean; whatsapp?: boolean; estado?: 'activo' | 'pre_matriculado' } = {},
): Promise<string> {
  const id = await crearUsuario(e.andina.empresa, {
    nombres,
    paterno: 'Quispe',
    sede: e.andina.sedes.lima,
    email: d.email === false ? null : correoUnico(nombres.toLowerCase()),
    verificado: d.email !== false,
  });
  await bd().usuario.update({
    where: { id },
    data: {
      estado: d.estado ?? 'activo',
      ...(d.whatsapp === true
        ? {
            celular: `9${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
            acepta_whatsapp: true,
            fecha_aceptacion_whatsapp: new Date(),
            whatsapp_registrado_por: e.andina.maria,
          }
        : {}),
    },
  });
  e.personas[nombres] = id;
  return id;
}

async function conCurso(e: Escenario, usuario: string, estado: EstadoMatricula): Promise<void> {
  const categoria = await crearCategoria('Recordatorios');
  const curso = await crearCurso({
    titulo: `Uso correcto de EPP ${categoria.nombre.slice(-6)}`,
    categoria: categoria.id,
    empresa: e.andina.empresa,
    lecciones: 1,
  });
  await crearMatricula({ empresa: e.andina.empresa, usuario, curso: curso.id, estado });
}

/** Registra los POST /v1/recordatorios de la pantalla y acepta cada confirmación. */
function seguirPedidos(page: Page, e: Escenario, preguntas: string[]): void {
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/v1/recordatorios') {
      e.pedidos.push((r.postDataJSON() as { usuario_ids: string[] }).usuario_ids);
    }
  });
  page.on('dialog', (d) => {
    preguntas.push(d.message());
    void d.accept();
  });
}

const enviosDe = (usuario: string) =>
  bd().envioMensaje.findMany({
    where: { usuario_id: usuario, plantilla: { clave: 'recordatorio_manual' } },
    select: { canal: true, estado: true },
  });
const campanasDe = (usuario: string) =>
  bd().notificacion.findMany({
    where: { usuario_id: usuario, tipo: 'recordatorio' },
    select: { titulo: true },
  });
const auditoriaDe = (usuario: string) =>
  bd().registroAuditoria.count({ where: { accion: ACCION, entidad_id: usuario } });

/** El aviso de la pantalla con el resultado (puede añadir «Saldrá a las 07:00…» de noche). */
const aviso = (page: Page, titulo: string) =>
  page.getByRole('status').filter({ hasText: titulo }).first();

// ── CP-NOT-16 · Recordatorio manual desde Usuarios ───────────────────────────

Dado(
  exacto(
    'María, admin de Empresa Andina, con WhatsApp conectado y la plantilla recordatorio_manual aprobada; Juan aceptó WhatsApp y tiene un curso en curso, Rosa solo tiene correo y un curso sin iniciar, Norma está pre-matriculada con WhatsApp aceptado y un curso sin iniciar, y Carlos tiene todos sus cursos aprobados',
  ),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await conectarWhatsappEnBase();
    // El fixture `integraciones` deja las plantillas de WhatsApp como estaban al terminar.
    await bd().plantillaMensaje.update({
      where: { clave_canal: { clave: 'recordatorio_manual', canal: 'whatsapp' } },
      data: { activa: true, meta_template: 'novit_recordatorio_manual' },
    });
    const e = await nuevoEscenario(mundo);
    await conCurso(e, await trabajador(e, 'Juan', { whatsapp: true }), 'en_curso');
    await conCurso(e, await trabajador(e, 'Rosa'), 'no_iniciado');
    await conCurso(
      e,
      await trabajador(e, 'Norma', { whatsapp: true, estado: 'pre_matriculado' }),
      'no_iniciado',
    );
    await conCurso(e, await trabajador(e, 'Carlos'), 'aprobado');
  },
);

async function elegirYRecordar(page: Page, nombres: string[]): Promise<void> {
  for (const n of nombres) {
    await page.getByLabel(`Seleccionar a ${n} Quispe`).check();
  }
  await page
    .getByRole('region', { name: 'Usuarios seleccionados' })
    .getByRole('button', { name: 'Enviar recordatorio' })
    .click();
}

Cuando(
  exacto('En Usuarios elige a Juan, Rosa, Norma y Carlos, pulsa «Enviar recordatorio» y confirma'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    const preguntas: string[] = [];
    seguirPedidos(page, e, preguntas);
    mundo.preguntas = preguntas;
    await iniciarSesionEnNavegador(page, e.andina.maria);
    await page.goto('/admin/usuarios');
    await expect(page.getByLabel('Seleccionar a Juan Quispe')).toBeVisible({ timeout: 20_000 });
    await elegirYRecordar(page, ['Juan', 'Rosa', 'Norma', 'Carlos']);
    await expect(aviso(page, 'Enviamos el recordatorio a 2 trabajadores.')).toBeVisible();
    expect(preguntas).toEqual([
      '¿Enviar un recordatorio a 4 trabajadores? Les recordará completar sus cursos pendientes.',
    ]);
  },
);

Cuando(
  exacto('Elige otra vez a Juan y pulsa «Enviar recordatorio» el mismo día'),
  async ({ page }) => {
    await elegirYRecordar(page, ['Juan']);
    await expect(aviso(page, 'No se envió ningún recordatorio.')).toBeVisible();
  },
);

Entonces(
  exacto(
    'Ve «Enviamos el recordatorio a 2 trabajadores.» y, en «No se envió a:», «Norma Quispe: Aún no activa su cuenta.» y «Carlos Quispe: No tiene cursos pendientes.»',
  ),
  async ({ mundo }) => {
    // El primer aviso se reemplazó con el del segundo envío: se revisa la respuesta de la API.
    const e = escenario(mundo);
    expect(e.pedidos[0]?.toSorted()).toEqual(
      ['Juan', 'Rosa', 'Norma', 'Carlos'].map((n) => persona(e, n)).toSorted(),
    );
    const omitidos = await bd().registroAuditoria.count({
      where: {
        accion: ACCION,
        entidad_id: { in: [persona(e, 'Norma'), persona(e, 'Carlos')] },
      },
    });
    expect(omitidos).toBe(0);
    // Repite el pedido por la API, ya enviados Juan y Rosa: los motivos son los de la pantalla.
    const r = await api('POST', '/recordatorios', {
      token: await tokenDe(e.andina.maria),
      cuerpo: { usuario_ids: [persona(e, 'Norma'), persona(e, 'Carlos')] },
    });
    expect(r.estado).toBe(202);
    expect(r.cuerpo.omitidos).toEqual([
      {
        usuario_id: persona(e, 'Norma'),
        nombre: 'Norma Quispe',
        motivo: 'Aún no activa su cuenta.',
      },
      {
        usuario_id: persona(e, 'Carlos'),
        nombre: 'Carlos Quispe',
        motivo: 'No tiene cursos pendientes.',
      },
    ]);
  },
);

Entonces(
  exacto(
    'A Juan le sale el recordatorio por WhatsApp y a Rosa por correo, con el mensaje fijo recordatorio_manual, y los dos ven «Tu empresa te recuerda completar tus cursos pendientes.» en la campana',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const juan = await enviosDe(persona(e, 'Juan'));
    const rosa = await enviosDe(persona(e, 'Rosa'));
    expect(juan.map((x) => x.canal)).toEqual(['whatsapp']);
    expect(rosa.map((x) => x.canal)).toEqual(['correo']);
    for (const x of [...juan, ...rosa]) expect(['en_cola', 'enviado']).toContain(x.estado);
    for (const n of ['Juan', 'Rosa']) {
      expect(await campanasDe(persona(e, n))).toEqual([{ titulo: CAMPANA }]);
    }
  },
);

Entonces(
  exacto('Norma no recibe ningún WhatsApp, correo ni aviso en la campana'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(await enviosDe(persona(e, 'Norma'))).toEqual([]);
    expect(await bd().envioMensaje.count({ where: { usuario_id: persona(e, 'Norma') } })).toBe(0);
    expect(await campanasDe(persona(e, 'Norma'))).toEqual([]);
  },
);

Entonces(
  exacto(
    'El segundo envío muestra «No se envió ningún recordatorio.» con «Juan Quispe: Ya recibió un recordatorio hoy.» y no sale otro mensaje',
  ),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    await expect(
      aviso(page, 'No se envió ningún recordatorio.').getByText(
        'Juan Quispe: Ya recibió un recordatorio hoy.',
      ),
    ).toBeVisible();
    expect(e.pedidos[1]).toEqual([persona(e, 'Juan')]);
    expect(await enviosDe(persona(e, 'Juan'))).toHaveLength(1);
    expect(await campanasDe(persona(e, 'Juan'))).toHaveLength(1);
  },
);

Entonces(
  exacto('Cada recordatorio enviado queda en registro_auditoria como usuario.recordatorio'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    for (const n of ['Juan', 'Rosa']) {
      const filas = await bd().registroAuditoria.findMany({
        where: { accion: ACCION, entidad_id: persona(e, n) },
        select: { usuario_id: true, empresa_id: true, entidad: true },
      });
      expect(filas).toEqual([
        { usuario_id: e.andina.maria, empresa_id: e.andina.empresa, entidad: 'usuario' },
      ]);
    }
    for (const n of ['Norma', 'Carlos']) expect(await auditoriaDe(persona(e, n))).toBe(0);
  },
);

// ── CP-NOT-17 · Solo la propia empresa y quien puede enviarlos ──────────────

Dado(
  exacto(
    'Rosa de Empresa Andina con un curso pendiente, José de otra empresa con un curso pendiente y un supervisor de Andina',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    await conCurso(e, await trabajador(e, 'Rosa'), 'en_curso');
    const otra = await crearAndina();
    const jose = await crearUsuario(otra.empresa, {
      nombres: 'José',
      paterno: 'Quispe',
      sede: otra.sedes.lima,
      email: correoUnico('jose'),
      verificado: true,
    });
    const categoria = await crearCategoria('Recordatorios');
    const curso = await crearCurso({
      titulo: `Uso correcto de EPP ${categoria.nombre.slice(-6)}`,
      categoria: categoria.id,
      empresa: otra.empresa,
      lecciones: 1,
    });
    await crearMatricula({
      empresa: otra.empresa,
      usuario: jose,
      curso: curso.id,
      estado: 'en_curso',
    });
    e.personas['José'] = jose;
    e.personas.supervisor = await crearUsuario(e.andina.empresa, {
      nombres: 'Raúl',
      paterno: 'Supervisor',
      sede: e.andina.sedes.lima,
      email: correoUnico('raul.supervisor'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }, { clave: 'trabajador' }],
    });
  },
);

Cuando(exacto('María pide POST /v1/recordatorios con Rosa y José'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.otra = await api('POST', '/recordatorios', {
    token: await tokenDe(e.andina.maria),
    cuerpo: { usuario_ids: [persona(e, 'Rosa'), persona(e, 'José')] },
  });
});

Cuando(exacto('María pide POST /v1/recordatorios con una lista vacía'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.vacia = await api('POST', '/recordatorios', {
    token: await tokenDe(e.andina.maria),
    cuerpo: { usuario_ids: [] },
  });
});

Cuando(exacto('El supervisor pide POST /v1/recordatorios con Rosa'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.supervisor = await api('POST', '/recordatorios', {
    token: await tokenDe(persona(e, 'supervisor')),
    cuerpo: { usuario_ids: [persona(e, 'Rosa')] },
  });
});

const codigo = (r: { cuerpo: Record<string, unknown> }): string =>
  (r.cuerpo.error as { codigo: string }).codigo;

Entonces(
  exacto('El primer pedido responde 404 NO_ENCONTRADO y no se envía a nadie, tampoco a Rosa'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const r = e.respuestas.otra;
    expect(r?.estado).toBe(404);
    expect(codigo(r ?? { cuerpo: {} })).toBe('NO_ENCONTRADO');
    for (const n of ['Rosa', 'José']) {
      expect(await enviosDe(persona(e, n))).toEqual([]);
      expect(await campanasDe(persona(e, n))).toEqual([]);
      expect(await auditoriaDe(persona(e, n))).toBe(0);
    }
  },
);

Entonces(
  exacto('El segundo responde 422 VALIDACION «Elige al menos un trabajador.»'),
  ({ mundo }) => {
    const r = escenario(mundo).respuestas.vacia;
    expect(r?.estado).toBe(422);
    expect(codigo(r ?? { cuerpo: {} })).toBe('VALIDACION');
    const campos = (r?.cuerpo.error as { fields: { campo: string; mensaje: string }[] }).fields;
    expect(campos).toEqual([
      expect.objectContaining({ campo: 'usuario_ids', mensaje: 'Elige al menos un trabajador.' }),
    ]);
  },
);

Entonces(exacto('El supervisor recibe 403 SIN_PERMISO'), { tags: '@CP-NOT-17' }, ({ mundo }) => {
  const r = escenario(mundo).respuestas.supervisor;
  expect(r?.estado).toBe(403);
  expect(codigo(r ?? { cuerpo: {} })).toBe('SIN_PERMISO');
});

// ── CP-NOT-18 · Recordar desde Reportes y Certificados ──────────────────────

Dado(
  exacto(
    'Empresa Andina con el curso obligatorio «Uso correcto de EPP»: Juan lo tiene desaprobado, Rosa en curso con la fecha límite vencida, Pedro aprobado con su certificado vigente y Elena con su certificado por vencer y su recertificación sin iniciar',
  ),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    const empresa = e.andina.empresa;
    const curso = await crearCursoReporte(empresa, 'Uso correcto de EPP');
    const juan = await trabajador(e, 'Juan');
    await matricular({ empresa, usuario: juan, curso: curso.id, estado: 'desaprobado' });
    const rosa = await trabajador(e, 'Rosa');
    await matricular({
      empresa,
      usuario: rosa,
      curso: curso.id,
      estado: 'en_curso',
      fecha_limite: enDias(-3),
    });
    const pedro = await trabajador(e, 'Pedro');
    await conCertificado(empresa, pedro, curso.id, 'vigente');
    const elena = await trabajador(e, 'Elena');
    await conCertificado(empresa, elena, curso.id, 'por_vencer');
    await matricular({
      empresa,
      usuario: elena,
      curso: curso.id,
      estado: 'no_iniciado',
      origen: 'recertificacion',
    });
  },
);

Cuando(
  exacto('María abre Reportes, pulsa «Recordar a todos» y confirma'),
  async ({ page, mundo }) => {
    const e = escenario(mundo);
    const preguntas: string[] = [];
    seguirPedidos(page, e, preguntas);
    mundo.preguntas = preguntas;
    await iniciarSesionEnNavegador(page, e.andina.maria);
    await abrirReportes(page);
    await page.getByRole('button', { name: 'Recordar a todos' }).click();
    await expect(aviso(page, 'Enviamos el recordatorio a 2 trabajadores.')).toBeVisible();
  },
);

Cuando(exacto('Pulsa 💬 en la fila de Pedro y confirma'), async ({ page }) => {
  await page.getByRole('button', { name: 'Enviar recordatorio a Pedro Quispe' }).click();
  await expect(
    aviso(page, 'No se envió ningún recordatorio.').getByText(
      'Pedro Quispe: No tiene cursos pendientes.',
    ),
  ).toBeVisible();
});

Cuando(
  exacto('Abre Certificados, pulsa «Recordar a los pendientes» y confirma'),
  async ({ page }) => {
    await page.goto('/admin/certificados');
    await expect(page.getByText('Elena Quispe').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Recordar a los pendientes' }).click();
    await expect(aviso(page, 'Enviamos el recordatorio a 1 trabajador.')).toBeVisible();
  },
);

/** Revisión de 360 px de CP-NOT-18: Certificados y Reportes con sus botones, sin desborde. */
async function recordatoriosEn360(page: Page): Promise<void> {
  const antes = page.viewportSize();
  await page.setViewportSize({ width: 360, height: 740 });
  try {
    const sinDesborde = async () =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    await page.goto('/admin/certificados');
    await expect(page.getByRole('button', { name: 'Recordar a los pendientes' })).toBeVisible({
      timeout: 20_000,
    });
    expect(await sinDesborde()).toBe(true);
    await abrirReportes(page);
    await expect(page.getByRole('button', { name: 'Recordar a todos' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Enviar recordatorio a Juan Quispe' }),
    ).toBeAttached();
    expect(await sinDesborde()).toBe(true);
  } finally {
    if (antes) await page.setViewportSize(antes);
  }
}

Entonces(
  exacto(
    '«Recordar a todos» pregunta por 2 trabajadores atrasados o vencidos y envía el recordatorio a Juan y Rosa',
  ),
  ({ mundo }) => {
    const e = escenario(mundo);
    mundo.revisar360 = recordatoriosEn360;
    expect((mundo.preguntas as string[])[0]).toBe(
      '¿Enviar un recordatorio a 2 trabajadores atrasados o vencidos? Les recordará completar sus cursos pendientes.',
    );
    expect(e.pedidos[0]?.toSorted()).toEqual([persona(e, 'Juan'), persona(e, 'Rosa')].toSorted());
  },
);

Entonces(
  exacto('💬 en la fila de Pedro muestra «Pedro Quispe: No tiene cursos pendientes.»'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(e.pedidos[1]).toEqual([persona(e, 'Pedro')]);
    expect(await enviosDe(persona(e, 'Pedro'))).toEqual([]);
    expect(await auditoriaDe(persona(e, 'Pedro'))).toBe(0);
  },
);

Entonces(
  exacto('«Recordar a los pendientes» envía el recordatorio solo a Elena'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(e.pedidos[2]).toEqual([persona(e, 'Elena')]);
    expect(await auditoriaDe(persona(e, 'Elena'))).toBe(1);
    expect(await campanasDe(persona(e, 'Elena'))).toEqual([{ titulo: CAMPANA }]);
    expect(await auditoriaDe(persona(e, 'Pedro'))).toBe(0);
  },
);
