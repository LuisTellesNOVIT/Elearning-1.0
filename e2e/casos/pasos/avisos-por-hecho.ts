/**
 * Pasos de notificaciones.feature para los avisos por hecho de T-135 (#562): CP-NOT-26 a CP-NOT-32
 * (RN-NOT-08). El hecho ocurre en la API controlada con el reloj de día (RN-NOT-02): así el correo
 * sale a cualquier hora real, y `esperar()` asegura que la cola terminó antes de contar.
 */
import { expect } from '@playwright/test';
import type { ApiControlada } from '../api-controlada.js';
import {
  type Andina,
  bd,
  correosPara,
  correoUnico,
  crearAndina,
  crearUsuario,
  dniAleatorio,
  plantillaConFilas,
} from '../datos.js';
import { api, type RespuestaApi, tokenDe, tokenSuperadmin } from '../datos-acceso.js';
import {
  Celular,
  crearEmpresaConEnlace,
  crearPrematriculado,
  type EmpresaActivacion,
  hastaPin,
  PIN,
  type Trabajador,
} from '../datos-activacion.js';
import { correrAutomatizaciones, momentoDeDia } from '../datos-automatizaciones.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import {
  iniciar,
  prepararRendicion,
  type Rendicion,
  rendir,
  responder,
  retroceder,
} from '../datos-evaluacion.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Persona {
  id: string;
  email: string;
}
interface Escena {
  andina: Andina;
  controlada?: ApiControlada;
  activacion?: EmpresaActivacion;
  preMatriculado?: Trabajador;
  juan?: Persona;
  rendicion?: Rendicion;
  ruta?: string;
  supervisorLima?: Persona;
  supervisorCallao?: Persona;
  otroAdmin?: Persona;
  excel?: Buffer;
  flujos?: Flujo[];
  respuesta?: RespuestaApi;
}
interface Flujo {
  clave: string;
  activo: boolean;
  editable: boolean;
}

const exigir = <T>(valor: T | undefined, que: string): T => {
  if (valor === undefined) throw new Error(`Falta ${que} del escenario.`);
  return valor;
};
const escena = (mundo: Mundo): Escena =>
  exigir(mundo.avisosPorHecho as Escena | undefined, 'la escena de avisos');

async function nueva(
  mundo: Mundo,
  abrir?: (extra?: Record<string, string>) => Promise<ApiControlada>,
): Promise<Escena> {
  const e: Escena = { andina: await crearAndina() };
  if (abrir !== undefined) {
    e.controlada = await abrir();
    await e.controlada.reloj(momentoDeDia());
  }
  mundo.avisosPorHecho = e;
  return e;
}
async function persona(
  e: Escena,
  nombres: string,
  rol: 'trabajador' | 'supervisor' | 'admin_empresa' = 'trabajador',
  sede = e.andina.sedes.lima,
): Promise<Persona> {
  const email = correoUnico(nombres.toLowerCase());
  const id = await crearUsuario(e.andina.empresa, {
    nombres,
    paterno: 'Quispe',
    sede,
    puesto: e.andina.puestos.soldador,
    email,
    verificado: true,
    roles: [rol === 'supervisor' ? { clave: rol, sede } : { clave: rol }],
  });
  return { id, email };
}
const correoDe = async (usuario: string): Promise<string> =>
  (await bd().usuario.findUniqueOrThrow({ where: { id: usuario }, select: { email: true } }))
    .email ?? '';
/** El único correo de esa persona cuyo asunto cumple. */
async function unico(email: string, asunto: RegExp): Promise<{ asunto: string; texto: string }> {
  const todos = await correosPara(email);
  const suyos = todos.filter((c) => asunto.test(c.asunto));
  expect(suyos, `Correos de ${email}: ${todos.map((c) => c.asunto).join(' | ')}`).toHaveLength(1);
  return exigir(suyos[0], 'el correo');
}
const campanas = async (usuario: string): Promise<string[]> =>
  (
    await bd().notificacion.findMany({ where: { usuario_id: usuario }, select: { titulo: true } })
  ).map((x) => x.titulo);

async function cursoDeAndina(e: Escena, nombre: string): Promise<string> {
  const categoria = await crearCategoria('Avisos');
  return (
    await crearCurso({
      titulo: `${nombre} ${categoria.nombre.slice(-6)}`,
      categoria: categoria.id,
      empresa: e.andina.empresa,
      lecciones: 1,
    })
  ).id;
}
async function rutaActiva(e: Escena, cursos: string[]): Promise<string> {
  const token = await tokenDe(e.andina.maria);
  const r = await api('POST', '/rutas', {
    token,
    cuerpo: { nombre: 'Inducción de planta', cursos: cursos.map((curso_id) => ({ curso_id })) },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  const id = String(r.cuerpo.id);
  const a = await api('PATCH', `/rutas/${id}`, { token, cuerpo: { estado: 'activa' } });
  expect(a.estado, JSON.stringify(a.cuerpo)).toBe(200);
  return id;
}
/** Rinde con `correctas` y envía el intento por la API controlada: ahí ocurre el hecho. */
async function rendirEnControlada(e: Escena, correctas: number): Promise<void> {
  const controlada = exigir(e.controlada, 'la API controlada');
  const r = exigir(e.rendicion, 'la rendición');
  const intento = await iniciar(r.usuario, r.matricula);
  await responder(r.usuario, intento, correctas);
  const enviado = await api('POST', `/intentos/${intento.id}/enviar`, {
    base: controlada.url,
    token: await tokenDe(r.usuario),
  });
  expect(enviado.estado, JSON.stringify(enviado.cuerpo)).toBe(200);
  await controlada.esperar();
}
async function juanPorRendir(e: Escena): Promise<Rendicion> {
  const r = await prepararRendicion(e.andina, { nombres: 'Juan', paterno: 'Quispe' });
  await bd().usuario.update({
    where: { id: r.usuario },
    data: { sede_id: e.andina.sedes.lima },
  });
  e.rendicion = r;
  e.juan = { id: r.usuario, email: await correoDe(r.usuario) };
  return r;
}

// ── CP-NOT-26 · Bienvenida ───────────────────────────────────────────────────

Dado(
  exacto('Juan, pre-matriculado en Empresa Andina, con 2 cursos pendientes'),
  async ({ mundo, apiControlada }) => {
    const e = await nueva(mundo, apiControlada);
    e.activacion = await crearEmpresaConEnlace(e.andina);
    const t = await crearPrematriculado(e.activacion, { nombres: 'Juan' });
    const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'trabajador' } });
    await bd().usuarioRol.upsert({
      where: {
        id:
          (await bd().usuarioRol.findFirst({ where: { usuario_id: t.id, rol_id: rol.id } }))?.id ??
          '00000000-0000-4000-8000-000000000000',
      },
      create: { usuario_id: t.id, rol_id: rol.id },
      update: {},
    });
    for (const nombre of ['Trabajo en altura', 'Uso de EPP']) {
      await crearMatricula({
        empresa: e.andina.empresa,
        usuario: t.id,
        curso: await cursoDeAndina(e, nombre),
        estado: 'no_iniciado',
      });
    }
    e.preMatriculado = t;
  },
);
Cuando(exacto('Juan activa su cuenta con el código de su correo y su PIN'), async ({ mundo }) => {
  const e = escena(mundo);
  const controlada = exigir(e.controlada, 'la API controlada');
  const t = exigir(e.preMatriculado, 'Juan');
  const cel = new Celular(controlada.url);
  const email = correoUnico('juan');
  const desafio = await hastaPin(cel, exigir(e.activacion, 'el enlace'), t, email);
  const r = await cel.post(`/${desafio}/pin`, { pin: PIN, acepta_privacidad: true });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  await controlada.esperar();
  e.juan = { id: t.id, email };
});
Entonces(
  exacto(
    'Juan recibe un solo correo «¡Bienvenido a la Escuela de Prevención, Juan!», con sus 2 cursos y el enlace a /mis-cursos',
  ),
  async ({ mundo }) => {
    const { email } = exigir(escena(mundo).juan, 'Juan');
    const c = await unico(email, /^¡Bienvenido a la Escuela de Prevención, Juan!$/);
    expect(c.texto).toContain('Tienes 2 cursos');
    expect(c.texto).toMatch(/https?:\/\/\S+\/mis-cursos\s/);
  },
);
Entonces(exacto('El mismo aviso queda en su campana'), async ({ mundo }) => {
  expect(await campanas(exigir(escena(mundo).juan, 'Juan').id)).toEqual([
    '¡Bienvenido a la Escuela de Prevención, Juan!',
  ]);
});

// ── CP-NOT-27 · Una ruta, un solo correo ─────────────────────────────────────

Dado(
  exacto('Juan, activo en Empresa Andina, y una ruta activa con 2 cursos que él no tiene'),
  async ({ mundo, apiControlada }) => {
    const e = await nueva(mundo, apiControlada);
    e.juan = await persona(e, 'Juan');
    e.ruta = await rutaActiva(e, [
      await cursoDeAndina(e, 'Trabajo en altura'),
      await cursoDeAndina(e, 'Uso de EPP'),
    ]);
    // Las automatizaciones de la empresa ya están en marcha antes de asignar.
    await correrAutomatizaciones({
      ahora: new Date(Date.now() - 3_600_000),
      empresas: [e.andina.empresa],
    });
  },
);
Cuando(exacto('María asigna la ruta al puesto de Juan'), async ({ mundo }) => {
  const e = escena(mundo);
  const controlada = exigir(e.controlada, 'la API controlada');
  const r = await api('POST', `/rutas/${exigir(e.ruta, 'la ruta')}/asignaciones`, {
    base: controlada.url,
    token: await tokenDe(e.andina.maria),
    cuerpo: { tipo: 'puesto', objetivo_id: e.andina.puestos.soldador },
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(201);
  await controlada.esperar();
});
Cuando(exacto('Corre la evaluación diaria después de la asignación'), async ({ mundo }) => {
  const e = escena(mundo);
  const resumen = await correrAutomatizaciones({
    ahora: new Date(momentoDeDia().getTime() + 60_000),
    empresas: [e.andina.empresa],
  });
  expect(resumen).toMatchObject({ fallidos: 0 });
});
Entonces(
  exacto(
    'Juan queda matriculado en los 2 cursos y recibe un solo correo, «Tienes una ruta nueva», con el enlace a la ruta',
  ),
  async ({ mundo }) => {
    const e = escena(mundo);
    const juan = exigir(e.juan, 'Juan');
    expect(await bd().matricula.count({ where: { usuario_id: juan.id, origen: 'ruta' } })).toBe(2);
    const c = await unico(juan.email, /^Tienes una ruta nueva: Inducción de planta/);
    expect(c.texto).toContain(`/rutas#ruta-${exigir(e.ruta, 'la ruta')}`);
  },
);
Entonces(exacto('No recibe ningún correo de curso asignado por esos cursos'), async ({ mundo }) => {
  expect(await correosPara(exigir(escena(mundo).juan, 'Juan').email)).toHaveLength(1);
});

// ── CP-NOT-28 y CP-NOT-29 · Curso aprobado y ruta completada ─────────────────

Dado(
  exacto('Juan, de Empresa Andina, con la evaluación final de un curso por rendir'),
  async ({ mundo, apiControlada }) => {
    await juanPorRendir(await nueva(mundo, apiControlada));
  },
);
Dado(
  exacto('Juan, de Empresa Andina, con una ruta de 2 cursos y solo el primero aprobado'),
  async ({ mundo, apiControlada }) => {
    const e = await nueva(mundo, apiControlada);
    const r = await juanPorRendir(e);
    const primero = await cursoDeAndina(e, 'Trabajo en altura');
    await crearMatricula({
      empresa: e.andina.empresa,
      usuario: r.usuario,
      curso: primero,
      estado: 'aprobado',
    });
    e.ruta = await rutaActiva(e, [primero, r.curso]);
    await bd().rutaAsignacion.create({
      data: { ruta_id: e.ruta, tipo: 'usuario', objetivo_id: r.usuario },
    });
  },
);
Cuando(exacto('Juan aprueba la evaluación'), async ({ mundo }) => {
  await rendirEnControlada(escena(mundo), 10);
});
Entonces(
  exacto(
    'Juan recibe un solo correo «¡Aprobaste …!», con su nota, el vencimiento del certificado y el enlace a /certificados',
  ),
  async ({ mundo }) => {
    const juan = exigir(escena(mundo).juan, 'Juan');
    const c = await unico(juan.email, /^¡Aprobaste Bloqueo y etiquetado/);
    const { vence_en } = await bd().certificado.findFirstOrThrow({
      where: { usuario_id: juan.id },
      select: { vence_en: true },
    });
    const [anio, mes, dia] = vence_en.toISOString().slice(0, 10).split('-');
    expect(c.texto).toContain('con nota 20');
    expect(c.texto).toContain(`${dia ?? ''}/${mes ?? ''}/${anio ?? ''}`);
    expect(c.texto).toMatch(/https?:\/\/\S+\/certificados\s/);
  },
);
Entonces(
  exacto('En la campana hay un solo aviso de ese curso: «Ya tienes tu certificado de …»'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const { titulo } = await bd().curso.findUniqueOrThrow({
      where: { id: exigir(e.rendicion, 'la rendición').curso },
      select: { titulo: true },
    });
    const suyas = (await campanas(exigir(e.juan, 'Juan').id)).filter((t) => t.includes(titulo));
    expect(suyas).toEqual([`Ya tienes tu certificado de ${titulo}`]);
  },
);
Entonces(
  exacto('Juan recibe un solo correo «¡Completaste la ruta …!», con el enlace a /logros'),
  async ({ mundo }) => {
    const c = await unico(
      exigir(escena(mundo).juan, 'Juan').email,
      /^¡Completaste la ruta Inducción de planta!$/,
    );
    expect(c.texto).toMatch(/https?:\/\/\S+\/logros\s/);
  },
);

// ── CP-NOT-30 · Sin más intentos ─────────────────────────────────────────────

Dado(
  exacto(
    'Juan, de Planta Lima, con 2 intentos desaprobados, y un supervisor en Planta Lima y otro en Planta Callao',
  ),
  async ({ mundo, apiControlada }) => {
    const e = await nueva(mundo, apiControlada);
    const callao = await bd().sede.create({
      data: { empresa_id: e.andina.empresa, nombre: 'Planta Callao' },
    });
    e.supervisorLima = await persona(e, 'Pedro', 'supervisor');
    e.supervisorCallao = await persona(e, 'Elena', 'supervisor', callao.id);
    const r = await juanPorRendir(e);
    for (let k = 0; k < 2; k++) {
      await rendir(r, 3);
      await retroceder(r.matricula, 25);
    }
  },
);
Cuando(exacto('Juan desaprueba su tercer intento'), async ({ mundo }) => {
  await rendirEnControlada(escena(mundo), 3);
});
Entonces(
  exacto('El supervisor de Planta Lima recibe un solo correo, con el enlace a la ficha de Juan'),
  async ({ mundo }) => {
    const e = escena(mundo);
    const c = await unico(
      exigir(e.supervisorLima, 'el supervisor').email,
      /^Juan Quispe.* necesita ayuda con /,
    );
    expect(c.texto).toContain(`/admin/usuarios/${exigir(e.juan, 'Juan').id}`);
  },
);
Entonces(
  exacto(
    'María, admin de la empresa, recibe un solo correo, con el enlace a los matriculados del curso',
  ),
  async ({ mundo }) => {
    const e = escena(mundo);
    const c = await unico(
      await correoDe(e.andina.maria),
      /^Juan Quispe.* ya no tiene intentos en /,
    );
    expect(c.texto).toContain(
      `/admin/cursos/${exigir(e.rendicion, 'la rendición').curso}/matriculados`,
    );
  },
);
Entonces(exacto('El supervisor de Planta Callao no recibe nada'), async ({ mundo }) => {
  const elena = exigir(escena(mundo).supervisorCallao, 'la supervisora de Callao');
  expect(await correosPara(elena.email)).toEqual([]);
  expect(await campanas(elena.id)).toEqual([]);
});

// ── CP-NOT-31 · Importación terminada ────────────────────────────────────────

Dado(
  exacto('María con un Excel de 3 trabajadores, uno de ellos con una sede que no existe'),
  async ({ mundo, apiControlada }) => {
    const e = await nueva(mundo, apiControlada);
    e.otroAdmin = await persona(e, 'Carla', 'admin_empresa');
    const fila = (sede: string) => [
      'DNI',
      dniAleatorio(),
      'Luis',
      'Ccori',
      'Paucar',
      '987654321',
      '',
      sede,
      '',
      'Soldador',
      'No',
    ];
    e.excel = await plantillaConFilas([
      fila('Planta Lima'),
      fila('Planta Lima'),
      fila('Planta Marte'),
    ]);
  },
);
Cuando(exacto('María importa el Excel'), async ({ mundo }) => {
  const e = escena(mundo);
  const controlada = exigir(e.controlada, 'la API controlada');
  const formulario = new FormData();
  formulario.append(
    'archivo',
    new Blob([new Uint8Array(exigir(e.excel, 'el Excel'))], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    'usuarios.xlsx',
  );
  const r = await fetch(`${controlada.url}/v1/usuarios/importaciones`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await tokenDe(e.andina.maria)}` },
    body: formulario,
  });
  expect(r.status, await r.text()).toBe(202);
  await controlada.esperar();
});
Entonces(
  exacto(
    'María recibe un solo correo «Tu importación terminó: 2 trabajadores cargados», que dice que 1 fila tiene errores, con el enlace a /admin/usuarios',
  ),
  async ({ mundo }) => {
    const c = await unico(
      await correoDe(escena(mundo).andina.maria),
      /^Tu importación terminó: 2 trabajadores cargados$/,
    );
    expect(c.texto).toMatch(/1 filas? tienen? errores/);
    expect(c.texto).toMatch(/https?:\/\/\S+\/admin\/usuarios\s/);
  },
);
Entonces(exacto('Otro admin de la empresa no recibe ese correo'), async ({ mundo }) => {
  expect(await correosPara(exigir(escena(mundo).otroAdmin, 'la otra admin').email)).toEqual([]);
});

// ── CP-NOT-32 · Los correos fijos no se apagan en Integraciones ──────────────

const FIJO = 'correo.recuperacion_password';
const FIJOS = [
  'activacion_enlace',
  'activacion_codigo',
  'pin_recuperacion',
  'solicitud_codigo',
  'solicitud_aprobada',
  'solicitud_reenvio_enlace',
  'activacion_alerta_identidad',
  'invitacion',
  'codigo_2fa',
  'recuperacion_password',
  'correo_cambio_codigo',
  'correo_cambio_aviso',
].map((clave) => `correo.${clave}`);
async function flujosDelCorreo(): Promise<Flujo[]> {
  const r = await api('GET', '/integraciones', { token: await tokenSuperadmin() });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const filas = (Array.isArray(r.cuerpo) ? r.cuerpo : r.cuerpo.datos) as {
    tipo: string;
    flujos: Flujo[];
  }[];
  return exigir(
    filas.find((f) => f.tipo === 'correo'),
    'la integración de correo',
  ).flujos;
}
Dado(
  exacto('la integración de correo de la plataforma, con su interruptor por mensaje'),
  async ({ mundo, integraciones }) => {
    expect(integraciones).toBe('bloqueadas');
    await nueva(mundo);
  },
);
Cuando(exacto('El superadmin abre los mensajes de la integración de correo'), async ({ mundo }) => {
  escena(mundo).flujos = await flujosDelCorreo();
});
Cuando(exacto('Intenta apagar ahí «Restablecer contraseña»'), async ({ mundo }) => {
  escena(mundo).respuesta = await api('PATCH', '/integraciones/correo', {
    token: await tokenSuperadmin(),
    cuerpo: { flujos: [{ clave: FIJO, activo: false }] },
  });
});
Entonces(exacto('Los 12 correos fijos figuran siempre activos y sin interruptor'), ({ mundo }) => {
  const fijos = exigir(escena(mundo).flujos, 'los mensajes').filter((f) => FIJOS.includes(f.clave));
  expect(fijos.map((f) => f.clave).sort()).toEqual([...FIJOS].sort());
  for (const f of fijos) expect(f).toMatchObject({ activo: true, editable: false });
});
Entonces(exacto('Apagarlo responde 422 VALIDACION y sigue activo'), async ({ mundo }) => {
  const r = exigir(escena(mundo).respuesta, 'la respuesta');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(422);
  expect(r.cuerpo.error).toMatchObject({ codigo: 'VALIDACION' });
  expect((await flujosDelCorreo()).find((f) => f.clave === FIJO)?.activo).toBe(true);
});
