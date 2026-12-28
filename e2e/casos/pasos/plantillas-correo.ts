/**
 * Pasos de notificaciones.feature para T-135 · Plantillas de correo por rol (#562): CP-NOT-19 a
 * CP-NOT-25 (RN-NOT-08 a RN-NOT-10).
 *
 * Todo va por la API: la pantalla llega después. Los recordatorios salen de la API controlada con el
 * reloj a las 10:00 (RN-NOT-02), así el correo sale a cualquier hora real. El buzón de pruebas de
 * CP-NOT-24 es solo de esa API: la base compartida no cambia y los otros escenarios reciben los suyos.
 */
import { expect } from '@playwright/test';
import { type Andina, bd, correosPara, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import type { ApiControlada } from '../api-controlada.js';
import {
  api,
  conCompania,
  mensajeError,
  type RespuestaApi,
  tokenDe,
  tokenSuperadmin,
} from '../datos-acceso.js';
import { adminDeAseguradora, tokenAseguradora } from '../datos-aseguradora.js';
import {
  correrAutomatizaciones,
  momentoDeDia,
  type ResumenAutomatizaciones,
} from '../datos-automatizaciones.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const DIA_MS = 86_400_000;
const RECORDATORIO = 'recordatorio_manual';
const DESAPROBADO = 'automatizacion_curso_desaprobado';
const POR_VENCER = 'automatizacion_curso_por_vencer';
const BUZON = 'pruebas@novit.test';

interface Plantilla {
  clave: string;
  rol: string;
  asunto: string;
  activa: boolean;
  config: { valor?: number } | null;
  original: { asunto: string };
}
interface Persona {
  id: string;
  email: string;
}
interface Escenario {
  andina: Andina;
  otra?: Andina;
  juan?: Persona;
  controlada?: ApiControlada;
  superadmin?: string;
  curso?: string;
  nuevo?: Persona;
  ahora?: Date;
  /** Correos en el buzón de pruebas antes del escenario. */
  enBuzon: number;
  respuestas: Record<string, RespuestaApi>;
  resumenes: ResumenAutomatizaciones[];
  dias?: Record<'andina' | 'otra', (number | null | undefined)[]>;
}

function escenario(mundo: Mundo): Escenario {
  const e = mundo.plantillasCorreo as Escenario | undefined;
  if (e === undefined) throw new Error('Falta el escenario de las plantillas.');
  return e;
}
const exigir = <T>(valor: T | undefined, que: string): T => {
  if (valor === undefined) throw new Error(`Falta ${que} del escenario.`);
  return valor;
};
async function nuevoEscenario(mundo: Mundo): Promise<Escenario> {
  const e: Escenario = {
    andina: await crearAndina(),
    enBuzon: 0,
    respuestas: {},
    resumenes: [],
  };
  mundo.plantillasCorreo = e;
  return e;
}
const novit = async (e: Escenario): Promise<string> => (e.superadmin ??= await tokenSuperadmin());
const respuesta = (e: Escenario, nombre: string): RespuestaApi =>
  exigir(e.respuestas[nombre], `la respuesta «${nombre}»`);
const plantillasDe = (r: RespuestaApi): Plantilla[] => {
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo.plantillas as Plantilla[];
};
const rolesDe = (r: RespuestaApi): string[] =>
  [...new Set(plantillasDe(r).map((p) => p.rol))].sort();

async function trabajador(e: Escenario, nombres: string): Promise<Persona> {
  const email = correoUnico(nombres.toLowerCase());
  const id = await crearUsuario(e.andina.empresa, {
    nombres,
    paterno: 'Quispe',
    sede: e.andina.sedes.lima,
    email,
    verificado: true,
  });
  return { id, email };
}
async function matricular(e: Escenario, usuario: string): Promise<string> {
  if (e.curso === undefined) {
    const categoria = await crearCategoria('Plantillas');
    e.curso = (
      await crearCurso({
        titulo: `Trabajo en altura ${categoria.nombre.slice(-6)}`,
        categoria: categoria.id,
        empresa: e.andina.empresa,
        lecciones: 1,
      })
    ).id;
  }
  return crearMatricula({
    empresa: e.andina.empresa,
    usuario,
    curso: e.curso,
    estado: 'no_iniciado',
  });
}
async function conJuan(e: Escenario): Promise<void> {
  e.juan = await trabajador(e, 'Juan');
  await matricular(e, e.juan.id);
}
/** La API controlada con el reloj a una hora de día. */
async function abrirDeDia(
  e: Escenario,
  abrir: (extra?: Record<string, string>) => Promise<ApiControlada>,
  extra?: Record<string, string>,
): Promise<ApiControlada> {
  e.controlada = await abrir(extra);
  await e.controlada.reloj(momentoDeDia());
  return e.controlada;
}

// ── CP-NOT-19 · Cada rol gestiona sus plantillas ─────────────────────────────

Dado(
  exacto('Empresa Andina y otra empresa de FeSeguros, con las plantillas del catálogo'),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    e.otra = await crearAndina();
  },
);
Cuando(
  exacto(
    'El superadmin, el admin de aseguradora, María (admin de Andina) y un supervisor piden GET /v1/plantillas-correo',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
      where: { id: e.andina.empresa },
      select: { aseguradora_id: true },
    });
    const supervisor = await crearUsuario(e.andina.empresa, {
      nombres: 'Pedro',
      paterno: 'Ramos',
      sede: e.andina.sedes.lima,
      email: correoUnico('pedro'),
      verificado: true,
      clave: 'Planta2026',
      roles: [{ clave: 'supervisor', sede: e.andina.sedes.lima }, { clave: 'trabajador' }],
    });
    const tokens = {
      superadmin: await novit(e),
      aseguradora: await tokenAseguradora(await adminDeAseguradora(aseguradora_id)),
      maria: await tokenDe(e.andina.maria),
      supervisor: await tokenDe(supervisor),
    };
    for (const [quien, token] of Object.entries(tokens)) {
      // Solo cuenta para el superadmin (T-173 #626).
      const cabeceras = await conCompania(aseguradora_id);
      e.respuestas[quien] = await api('GET', '/plantillas-correo', { token, cabeceras });
    }
  },
);
const comoMaria = async (e: Escenario, clave: string, cuerpo: unknown): Promise<RespuestaApi> =>
  api('PATCH', `/plantillas-correo/${clave}`, { token: await tokenDe(e.andina.maria), cuerpo });

Cuando(exacto('María desactiva «Restablecer contraseña», que es fija'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.fija = await comoMaria(e, 'recuperacion_password', { activa: false });
});
Cuando(exacto('María cambia el asunto de «Curso desaprobado»'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.asunto = await comoMaria(e, DESAPROBADO, { asunto: 'Otra oportunidad' });
});
Cuando(exacto('María desactiva «Curso desaprobado»'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.apagar = await comoMaria(e, DESAPROBADO, { activa: false });
});
Entonces(
  exacto(
    'El superadmin recibe 60 plantillas, el admin de aseguradora solo las suyas y las de todos, y María, las del trabajador, el supervisor, las suyas y las de todos',
  ),
  ({ mundo }) => {
    const e = escenario(mundo);
    expect(plantillasDe(respuesta(e, 'superadmin'))).toHaveLength(60);
    expect(rolesDe(respuesta(e, 'aseguradora'))).toEqual(['admin_aseguradora', 'todos']);
    expect(rolesDe(respuesta(e, 'maria'))).toEqual([
      'admin_empresa',
      'supervisor',
      'todos',
      'trabajador',
    ]);
  },
);
Entonces(exacto('El supervisor recibe 403 SIN_PERMISO'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'supervisor');
  expect(r.estado).toBe(403);
  expect(r.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
});
Entonces(
  exacto(
    'Desactivar la fija responde 409 «Este correo es de seguridad y acceso: no se puede desactivar.»',
  ),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'fija');
    expect(r.estado).toBe(409);
    expect(mensajeError(r)).toBe('Este correo es de seguridad y acceso: no se puede desactivar.');
  },
);
Entonces(exacto('Cambiar el asunto responde 403 SIN_PERMISO'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'asunto');
  expect(r.estado).toBe(403);
  expect(r.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
});
Entonces(
  exacto('«Curso desaprobado» queda inactiva solo en Andina: en la otra empresa sigue activa'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(respuesta(e, 'apagar').cuerpo).toMatchObject({ clave: DESAPROBADO, activa: false });
    const otra = plantillasDe(
      await api('GET', '/plantillas-correo', {
        token: await tokenDe(exigir(e.otra, 'la otra empresa').maria),
      }),
    );
    expect(otra.find((p) => p.clave === DESAPROBADO)?.activa).toBe(true);
  },
);

// ── CP-NOT-20 · Correo desactivado: queda la campana ─────────────────────────

Dado(
  exacto(
    'María, admin de Empresa Andina, desactivó el correo «Recordatorio de la empresa» y Juan, con correo, tiene un curso pendiente',
  ),
  async ({ mundo, apiControlada }) => {
    const e = await nuevoEscenario(mundo);
    await conJuan(e);
    await abrirDeDia(e, apiControlada);
    expect((await comoMaria(e, RECORDATORIO, { activa: false })).estado).toBe(200);
  },
);
Cuando(exacto('María envía un recordatorio a Juan'), async ({ mundo }) => {
  const e = escenario(mundo);
  const controlada = exigir(e.controlada, 'la API controlada');
  const r = await api('POST', '/recordatorios', {
    base: controlada.url,
    token: await tokenDe(e.andina.maria),
    cuerpo: { usuario_ids: [exigir(e.juan, 'Juan').id] },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
  expect(r.cuerpo).toMatchObject({ enviados: 1 });
  await controlada.esperar();
});
Entonces(exacto('No sale ningún correo a Juan'), async ({ mundo }) => {
  const juan = exigir(escenario(mundo).juan, 'Juan');
  expect(await correosPara(juan.email)).toEqual([]);
  expect(await bd().envioMensaje.count({ where: { usuario_id: juan.id } })).toBe(0);
});
Entonces(
  exacto('Juan ve «Tu empresa te recuerda completar tus cursos pendientes.» en la campana'),
  async ({ mundo }) => {
    const juan = exigir(escenario(mundo).juan, 'Juan');
    expect(
      await bd().notificacion.findMany({
        where: { usuario_id: juan.id },
        select: { titulo: true },
      }),
    ).toEqual([{ titulo: 'Tu empresa te recuerda completar tus cursos pendientes.' }]);
  },
);

// ── CP-NOT-21 · NOVIT edita el texto ─────────────────────────────────────────

const comoNovit = async (
  e: Escenario,
  metodo: 'GET' | 'POST' | 'PATCH',
  ruta: string,
  cuerpo?: unknown,
): Promise<RespuestaApi> =>
  api(metodo, `/plantillas-correo${ruta}`, {
    token: await novit(e),
    ...(cuerpo === undefined ? {} : { cuerpo }),
  });

Dado(
  exacto(
    'la plantilla «Recordatorio de la empresa» con su texto original y Juan, de Empresa Andina, con un curso pendiente',
  ),
  async ({ mundo, apiControlada, bloquear }) => {
    // El texto de NOVIT vale para toda la plataforma: un escenario a la vez.
    await bloquear('plantilla-recordatorio');
    const e = await nuevoEscenario(mundo);
    await conJuan(e);
    await abrirDeDia(e, apiControlada);
    expect((await comoNovit(e, 'POST', `/${RECORDATORIO}/restablecer`)).estado).toBe(200);
  },
);
Cuando(
  exacto('Guarda un mensaje con {{documento}}, que ese correo no tiene'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    e.respuestas.malo = await comoNovit(e, 'PATCH', `/${RECORDATORIO}`, {
      mensaje: 'Tu documento es {{documento}}.',
    });
  },
);
Cuando(exacto('Guarda el asunto «Retoma tus cursos»'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await comoNovit(e, 'PATCH', `/${RECORDATORIO}`, { asunto: 'Retoma tus cursos' });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
});
Cuando(exacto('Restablece la plantilla y abre el historial'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.restablecer = await comoNovit(e, 'POST', `/${RECORDATORIO}/restablecer`);
  e.respuestas.historial = await comoNovit(e, 'GET', '/historial');
});
Entonces(
  exacto('El mensaje con {{documento}} responde 422 «{{documento}} no existe en este correo.»'),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'malo');
    expect(r.estado).toBe(422);
    expect(JSON.stringify(r.cuerpo)).toContain('{{documento}} no existe en este correo.');
  },
);
Entonces(exacto('El correo de Juan sale con el asunto «Retoma tus cursos»'), async ({ mundo }) => {
  const juan = exigir(escenario(mundo).juan, 'Juan');
  expect((await correosPara(juan.email)).map((c) => c.asunto)).toEqual(['Retoma tus cursos']);
});
Entonces(exacto('La plantilla vuelve a su texto original'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'restablecer');
  expect(r.estado).toBe(200);
  const p = r.cuerpo as unknown as Plantilla;
  expect(p.asunto).toBe(p.original.asunto);
});
Entonces(
  exacto('El historial muestra la edición y el restablecimiento, con quién los hizo'),
  ({ mundo }) => {
    const r = respuesta(escenario(mundo), 'historial');
    expect(r.estado).toBe(200);
    const datos = r.cuerpo.datos as { accion: string; clave: string | null; usuario: string }[];
    const suyos = datos.filter((d) => d.clave === RECORDATORIO).slice(0, 2);
    expect(suyos.map((d) => [d.accion, d.usuario])).toEqual([
      ['plantilla_correo.restablecer', 'Soporte NOVIT'],
      ['plantilla_correo.editar', 'Soporte NOVIT'],
    ]);
  },
);

// ── CP-NOT-22 · Momento de envío ─────────────────────────────────────────────

Dado(exacto('Empresa Andina con sus correos del catálogo'), async ({ mundo }) => {
  await nuevoEscenario(mundo);
});
Cuando(exacto('María pone 91 días en «Curso por vencer»'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.dias91 = await comoMaria(e, POR_VENCER, { config: { valor: 91 } });
});
Cuando(exacto('María pone 5 días en «Curso por vencer»'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.dias5 = await comoMaria(e, POR_VENCER, { config: { valor: 5 } });
});
Cuando(exacto('María pone las 06:30 como hora de su resumen semanal'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.respuestas.hora = await comoMaria(e, 'empresa_resumen', {
    config: { frecuencia: 'semanal', dia: 1, hora: '06:30' },
  });
});
Entonces(exacto('91 días responde 422 «Los días van de 1 a 90.»'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'dias91');
  expect(r.estado).toBe(422);
  expect(JSON.stringify(r.cuerpo)).toContain('Los días van de 1 a 90.');
});
Entonces(
  exacto('Con 5 días se guarda, y su automatización de curso por vencer queda en 5 días'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    expect(respuesta(e, 'dias5').estado).toBe(200);
    expect(respuesta(e, 'dias5').cuerpo.config).toMatchObject({ valor: 5 });
    expect(
      await bd().automatizacion.findMany({
        where: { empresa_id: e.andina.empresa, evento: 'curso_por_vencer' },
        select: { dias: true },
      }),
    ).toEqual([{ dias: 5 }]);
  },
);
Entonces(exacto('Las 06:30 responde 422 «La hora va de 07:00 a 20:00.»'), ({ mundo }) => {
  const r = respuesta(escenario(mundo), 'hora');
  expect(r.estado).toBe(422);
  expect(JSON.stringify(r.cuerpo)).toContain('La hora va de 07:00 a 20:00.');
});

// ── CP-NOT-33 · Una automatización sin cambios sigue a NOVIT ─────────────────

const SEGUNDO_AVISO = 'automatizacion_certificado_por_vencer';

Dado(
  exacto('Empresa Andina y otra empresa, con sus automatizaciones de base sin cambios'),
  async ({ mundo, bloquear }) => {
    // Los días de NOVIT valen para toda la plataforma: un escenario a la vez, y se restablecen.
    await bloquear('plantilla-segundo-aviso');
    const e = await nuevoEscenario(mundo);
    e.otra = await crearAndina();
    expect((await comoNovit(e, 'POST', `/${SEGUNDO_AVISO}/restablecer`)).estado).toBe(200);
    // La evaluación diaria completa las automatizaciones de base (RN-NOT-09).
    await correrAutomatizaciones({
      ahora: new Date(),
      empresas: [e.andina.empresa, e.otra.empresa],
    });
  },
);
Cuando(
  exacto('María, admin de Andina, pone 5 días en «Certificado por vencer (segundo aviso)»'),
  async ({ mundo }) => {
    const r = await comoMaria(escenario(mundo), SEGUNDO_AVISO, { config: { valor: 5 } });
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  },
);
/** Días que ve el admin de esa empresa en Plantillas y en Automatizaciones. */
async function diasQueVe(a: Andina): Promise<(number | null | undefined)[]> {
  const token = await tokenDe(a.maria);
  const plantillas = plantillasDe(await api('GET', '/plantillas-correo', { token }));
  const lista = await api('GET', '/automatizaciones', { token });
  const datos = lista.cuerpo.datos as { evento: string; dias: number | null }[];
  return [
    plantillas.find((p) => p.clave === SEGUNDO_AVISO)?.config?.valor,
    datos.find((d) => d.evento === 'certificado_por_vencer')?.dias,
  ];
}
Cuando(exacto('El superadmin pone 12 días en ese mismo correo'), async ({ mundo }) => {
  const e = escenario(mundo);
  const r = await comoNovit(e, 'PATCH', `/${SEGUNDO_AVISO}`, { config: { valor: 12 } });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  e.dias = {
    andina: await diasQueVe(e.andina),
    otra: await diasQueVe(exigir(e.otra, 'la otra empresa')),
  };
  expect((await comoNovit(e, 'POST', `/${SEGUNDO_AVISO}/restablecer`)).estado).toBe(200);
});
Entonces(exacto('La otra empresa ve 12 días en Plantillas y en Automatizaciones'), ({ mundo }) => {
  expect(escenario(mundo).dias?.otra).toEqual([12, 12]);
});
Entonces(exacto('Andina sigue con los 5 días que eligió'), ({ mundo }) => {
  expect(escenario(mundo).dias?.andina).toEqual([5, 5]);
});

// ── CP-NOT-23 · Automatizaciones de base sin avisos atrasados ────────────────

Dado(
  exacto('una empresa sin automatizaciones, con una matrícula de hace 30 días sin avanzar'),
  async ({ mundo }) => {
    const e = await nuevoEscenario(mundo);
    await conJuan(e);
    await bd().automatizacion.deleteMany({ where: { empresa_id: e.andina.empresa } });
    await bd().matricula.updateMany({
      where: { usuario_id: exigir(e.juan, 'Juan').id },
      data: { creado_en: new Date(Date.now() - 30 * DIA_MS) },
    });
  },
);
Cuando(exacto('Corre la evaluación diaria de las 07:00'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.ahora = momentoDeDia();
  e.resumenes.push(await correrAutomatizaciones({ ahora: e.ahora, empresas: [e.andina.empresa] }));
});
Cuando(exacto('Se matricula a otro trabajador'), async ({ mundo }) => {
  const e = escenario(mundo);
  e.nuevo = await trabajador(e, 'Rosa');
  const matricula = await matricular(e, e.nuevo.id);
  // Después de la primera evaluación, aunque esa corriera con las 07:05 de mañana.
  await bd().matricula.update({
    where: { id: matricula },
    data: { creado_en: new Date(exigir(e.ahora, 'la hora').getTime() + 60_000) },
  });
});
Cuando(exacto('Corre otra vez la evaluación diaria'), async ({ mundo }) => {
  const e = escenario(mundo);
  const manana = exigir(e.ahora, 'la hora').getTime() + DIA_MS;
  for (const ahora of [new Date(manana), new Date(manana + 60_000)]) {
    e.resumenes.push(await correrAutomatizaciones({ ahora, empresas: [e.andina.empresa] }));
  }
});
Entonces(
  exacto('La empresa queda con una automatización por cada uno de los 5 eventos'),
  async ({ mundo }) => {
    const filas = await bd().automatizacion.findMany({
      where: { empresa_id: escenario(mundo).andina.empresa },
      select: { evento: true },
    });
    expect(filas.map((f) => f.evento).sort()).toEqual([
      'certificado_por_vencer',
      'curso_desaprobado',
      'curso_por_vencer',
      'inactividad',
      'matricula_creada',
    ]);
  },
);
Entonces(exacto('No sale ningún mensaje por la matrícula de hace 30 días'), async ({ mundo }) => {
  const e = escenario(mundo);
  expect(e.resumenes[0]).toMatchObject({ pedidos: 0, fallidos: 0 });
  const juan = exigir(e.juan, 'Juan');
  expect(await bd().envioMensaje.count({ where: { usuario_id: juan.id } })).toBe(0);
  expect(await bd().notificacion.count({ where: { usuario_id: juan.id } })).toBe(0);
});
Entonces(
  exacto('El trabajador nuevo recibe su correo de curso asignado una sola vez'),
  async ({ mundo }) => {
    const e = escenario(mundo);
    const correos = await correosPara(exigir(e.nuevo, 'el trabajador nuevo').email);
    expect(correos.map((c) => c.asunto)).toEqual([
      expect.stringMatching(/^Tienes un curso nuevo: Trabajo en altura/),
    ]);
    expect(correos[0]?.texto).toContain(`/cursos/${exigir(e.curso, 'el curso')}`);
  },
);

// ── CP-NOT-24 · Modo de pruebas ──────────────────────────────────────────────

Dado(
  exacto(
    'la plataforma con el modo de pruebas encendido, pruebas@novit.test como buzón y el dominio de correo sin verificar, y Juan con un curso pendiente',
  ),
  async ({ mundo, apiControlada, bloquear }) => {
    await bloquear('plantilla-recordatorio');
    const e = await nuevoEscenario(mundo);
    await conJuan(e);
    await abrirDeDia(e, apiControlada, { CORREO_PRUEBAS: BUZON });
    e.enBuzon = (await correosPara(BUZON)).length;
  },
);
Cuando(exacto('El superadmin intenta apagar el modo de pruebas'), async ({ mundo }) => {
  const e = escenario(mundo);
  const base = exigir(e.controlada, 'la API controlada').url;
  const token = await novit(e);
  e.respuestas.apagar = await api('PATCH', '/plantillas-correo/modo-pruebas', {
    base,
    token,
    cuerpo: { activo: false },
  });
  e.respuestas.lista = await api('GET', '/plantillas-correo', {
    base,
    token,
    cabeceras: await conCompania(e.andina.empresa),
  });
});
Entonces(
  exacto(
    'El correo del recordatorio llega solo a pruebas@novit.test, con su asunto de siempre y la nota «Correo de prueba. En producción le llega a j***@dominio.» al final',
  ),
  async ({ mundo }) => {
    const e = escenario(mundo);
    // Solo la API controlada de este escenario usa ese buzón.
    expect(await correosPara(BUZON)).toHaveLength(e.enBuzon + 1);
    for (const c of await correosPara(BUZON)) {
      expect(c.asunto).not.toContain('PRUEBAS');
      expect(c.texto).toContain('Correo de prueba. En producción le llega a j***@andina.test.');
    }
  },
);
Entonces(exacto('Ningún correo sale a Juan'), async ({ mundo }) => {
  expect(await correosPara(exigir(escenario(mundo).juan, 'Juan').email)).toEqual([]);
});
Entonces(
  exacto(
    'Apagarlo responde 409 «El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.» y sigue encendido',
  ),
  ({ mundo }) => {
    const e = escenario(mundo);
    const r = respuesta(e, 'apagar');
    expect(r.estado).toBe(409);
    expect(mensajeError(r)).toBe(
      'El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.',
    );
    expect(respuesta(e, 'lista').cuerpo.modo_pruebas).toEqual({
      activo: true,
      correo: BUZON,
      se_puede_apagar: false,
    });
  },
);

// ── CP-NOT-25 · El botón lleva a la página de su asunto ──────────────────────

Dado(
  exacto(
    'la plantilla «Curso por vencer», cuyo botón abre un curso, y la de la encuesta, con enlace personal',
  ),
  async ({ mundo }) => {
    await nuevoEscenario(mundo);
  },
);
async function probar(mundo: Mundo, clave: string): Promise<void> {
  const e = escenario(mundo);
  // Como María: su correo es único en el escenario y recibe las dos pruebas.
  const r = await api('POST', `/plantillas-correo/${clave}/prueba`, {
    token: await tokenDe(e.andina.maria),
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
}
async function pruebaDe(mundo: Mundo, asunto: RegExp): Promise<string> {
  const { email } = await bd().usuario.findUniqueOrThrow({
    where: { id: escenario(mundo).andina.maria },
    select: { email: true },
  });
  const correo = (await correosPara(email ?? '')).find((c) => asunto.test(c.asunto));
  return exigir(correo, 'el correo de prueba').texto;
}
Cuando(exacto('Se envía una prueba de «Curso por vencer»'), ({ mundo }) =>
  probar(mundo, POR_VENCER),
);
Cuando(exacto('Se envía una prueba de la encuesta'), ({ mundo }) =>
  probar(mundo, 'encuesta_satisfaccion'),
);
Entonces(
  exacto('El botón de la primera lleva a /mis-cursos, sin inventar un curso'),
  async ({ mundo }) => {
    const texto = await pruebaDe(mundo, /vence pronto/);
    expect(texto).toMatch(/https?:\/\/\S+\/mis-cursos\s/);
    expect(texto).not.toContain('/cursos/');
  },
);
Entonces(
  exacto('La segunda dice que es una muestra y no trae ningún enlace de encuesta'),
  async ({ mundo }) => {
    const texto = await pruebaDe(mundo, /Qué te pareció/);
    expect(texto).toContain('Esta es una muestra');
    expect(texto).not.toContain('/e/');
  },
);
