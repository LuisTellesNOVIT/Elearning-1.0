/**
 * Pasos de usuarios.feature que faltaban, T-54 (#373). Van en su propio archivo para no tocar
 * usuarios.ts, que comparten otras tareas:
 * - CP-USR-05 (RN-USR-06): la baja desde la lista conserva los certificados y cierra sin nota la
 *   matrícula en curso (corrección de esta tarea en POST /usuarios/{id}/desactivar).
 * - CP-USR-12 (RN-USR-05, decisión #12): alta sin correo, «Copiar enlace» y activación con el
 *   enlace copiado, sin WhatsApp.
 * - CP-USR-17 (RN-USR-07, RN-NOT-05): la importación guarda el consentimiento de WhatsApp y solo
 *   invita por correo.
 * Las cuentas ingresan con el login real (#139).
 */
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { api, iniciarSesionEnNavegador, type RespuestaApi } from '../datos-acceso.js';
import {
  type Andina,
  bd,
  CLAVE_E2E,
  correosPara,
  correoUnico,
  crearAndina,
  crearUsuario,
  dniAleatorio,
  plantillaConFilas,
} from '../datos.js';
import { certificar, crearCursoReporte, hoyLima, matricular } from '../datos-reportes.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature. */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const ASUNTO_INVITACION = 'Tu invitación a la Escuela de Prevención';

/** Lo que guarda cada escenario en el `mundo`. */
interface Estado {
  usuariosSinWhatsapp: string[];
  empresaSinWhatsapp: string;
  usr05: Usr05;
  usr12: Usr12;
  usr17: Usr17;
}

function leer<K extends keyof Estado>(mundo: Mundo, clave: K): Estado[K] {
  if (!(clave in mundo)) throw new Error(`El escenario no definió «${clave}».`);
  return mundo[clave] as Estado[K];
}

async function entrarAUsuarios(page: Page, usuarioId: string): Promise<void> {
  await iniciarSesionEnNavegador(page, usuarioId);
  await page.goto('/admin/usuarios');
  await page.getByRole('tab', { name: 'Usuarios' }).waitFor();
}

/** Celular peruano de 9 dígitos que empieza con 9, distinto en cada escenario. */
const celularAleatorio = (): string => `9${dniAleatorio()}`;

// ── «No sale ningún WhatsApp» (CP-USR-12 y CP-USR-17) ────────────────────────────────────────────

Entonces(exacto('No sale ningún WhatsApp'), async ({ mundo }) => {
  const usuarios = leer(mundo, 'usuariosSinWhatsapp');
  expect(usuarios.length).toBeGreaterThan(0);
  // La bitácora de envíos (envio_mensaje) no tiene ningún WhatsApp para ellos ni para su empresa.
  expect(
    await bd().envioMensaje.count({ where: { usuario_id: { in: usuarios }, canal: 'whatsapp' } }),
  ).toBe(0);
  expect(
    await bd().envioMensaje.count({
      where: { empresa_id: leer(mundo, 'empresaSinWhatsapp'), canal: 'whatsapp' },
    }),
  ).toBe(0);
});

// ── CP-USR-05 · Baja de trabajador conserva certificados (RN-USR-06) ─────────────────────────────

interface Usr05 {
  andina: Andina;
  juan: string;
  email: string;
  certificados: { id: string; codigo: string }[];
  enCurso: string;
  baja?: number;
}

Dado(exacto('un trabajador con 2 certificados y 1 curso en curso'), async ({ mundo, bloquear }) => {
  // La verificación pública tiene límite por IP (CP-CER-09): un escenario a la vez.
  await bloquear('verificacion-publica');
  const andina = await crearAndina();
  const email = correoUnico('juan.perez');
  const juan = await crearUsuario(andina.empresa, {
    nombres: 'Juan',
    paterno: 'Pérez',
    sede: andina.sedes.lima,
    puesto: andina.puestos.soldador,
    email,
    verificado: true,
    clave: CLAVE_E2E,
  });
  const emitido = new Date(hoyLima().getTime() - 30 * 86_400_000);
  const certificados: Usr05['certificados'] = [];
  for (const titulo of ['Seguridad y Salud en el Trabajo', 'Uso de EPP']) {
    const curso = await crearCursoReporte(andina.empresa, titulo);
    const m = await matricular({
      empresa: andina.empresa,
      usuario: juan,
      curso: curso.id,
      estado: 'aprobado',
    });
    const id = await certificar(m, 'vigente', emitido);
    const { codigo } = await bd().certificado.findUniqueOrThrow({ where: { id } });
    certificados.push({ id, codigo });
  }
  const enAltura = await crearCursoReporte(andina.empresa, 'Trabajos en altura');
  const enCurso = await matricular({
    empresa: andina.empresa,
    usuario: juan,
    curso: enAltura.id,
    estado: 'en_curso',
  });
  await bd().matricula.update({ where: { id: enCurso }, data: { avance_pct: 40 } });
  mundo.usr05 = { andina, juan, email, certificados, enCurso } satisfies Usr05;
});

Cuando('Pulsa «Desactivar»', async ({ page, mundo }) => {
  const e = leer(mundo, 'usr05');
  await entrarAUsuarios(page, e.andina.maria);
  const confirmacion = new Promise<string>((listo) => {
    page.once('dialog', (dialogo) => {
      listo(dialogo.message());
      void dialogo.accept();
    });
  });
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith(`/v1/usuarios/${e.juan}/desactivar`) && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Desactivar a Juan Pérez' }).click(),
  ]);
  expect(await confirmacion).toBe(
    '¿Desactivar a Juan Pérez? Ya no podrá ingresar; su historial se conserva.',
  );
  e.baja = respuesta.status();
  await expect(page.getByText('Juan Pérez quedó inactivo.')).toBeVisible();
});

Entonces('Estado inactivo; ya no puede ingresar', async ({ page, mundo }) => {
  const e = leer(mundo, 'usr05');
  expect(e.baja).toBe(200);
  expect((await bd().usuario.findUniqueOrThrow({ where: { id: e.juan } })).estado).toBe('inactivo');
  await expect(page.getByRole('row', { name: /Juan Pérez/ })).toContainText('Inactivo');
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: e.email, clave: CLAVE_E2E },
  });
  expect(login.estado).toBe(401);
  expect(login.cuerpo.access_token).toBeUndefined();
});

Entonces('La matrícula en curso se cierra sin nota', async ({ mundo }) => {
  const e = leer(mundo, 'usr05');
  const m = await bd().matricula.findUniqueOrThrow({ where: { id: e.enCurso } });
  expect(m.estado).toBe('cerrado');
  expect(m.nota_final).toBeNull();
  // Las aprobadas no cambian.
  expect(await bd().matricula.count({ where: { usuario_id: e.juan, estado: 'aprobado' } })).toBe(2);
});

Entonces('Los 2 certificados siguen verificables', async ({ mundo }) => {
  const e = leer(mundo, 'usr05');
  expect(e.certificados).toHaveLength(2);
  for (const c of e.certificados) {
    const r: RespuestaApi = await api('GET', `/verificar/${c.codigo}`);
    expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
    expect(r.cuerpo).toMatchObject({ codigo: c.codigo, estado: { codigo: 'vigente' } });
    expect((await bd().certificado.findUniqueOrThrow({ where: { id: c.id } })).estado).toBe(
      'vigente',
    );
  }
});

// ── CP-USR-12 · Invitar a un trabajador sin correo (RN-USR-05, decisión #12) ─────────────────────

interface Usr12 {
  andina: Andina;
  dni: string;
  usuario?: string;
  estadoTrasGuardar?: string;
  invitacion?: { enlace: string; enviada_por_correo: boolean; expira_en: string };
  copiado?: string;
  valorDelCampo?: string;
  activacion?: number;
}

Dado(
  exacto('el alta de un Soldador (operativo) con celular 987001001 y sin correo'),
  async ({ page, mundo }) => {
    const andina = await crearAndina();
    const dni = dniAleatorio();
    mundo.usr12 = { andina, dni } satisfies Usr12;
    await entrarAUsuarios(page, andina.maria);
    await page.getByRole('button', { name: '+ Crear usuario' }).click();
    const formulario = page.getByRole('form', { name: 'Nuevo usuario' });
    const campo = (nombre: string) => formulario.locator(`[name="${nombre}"]`);
    await campo('nro_documento').fill(dni);
    await campo('nombres').fill('Carlos');
    await campo('apellido_paterno').fill('Ramos');
    await campo('apellido_materno').fill('Quispe');
    await campo('puesto_id').selectOption({ label: 'Soldador (operativo)' });
    await campo('sede_id').selectOption({ label: 'Planta Lima' });
    await campo('celular').fill('987001001');
    await expect(campo('email')).toHaveValue('');
  },
);

Cuando('Guarda el usuario', async ({ page, mundo }) => {
  const e = leer(mundo, 'usr12');
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/usuarios') && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Guardar' }).click(),
  ]);
  expect(respuesta.status()).toBe(201);
  const cuerpo = (await respuesta.json()) as {
    usuario: { id: string };
    invitacion: Usr12['invitacion'];
  };
  e.usuario = cuerpo.usuario.id;
  e.invitacion = cuerpo.invitacion;
  e.estadoTrasGuardar = (
    await bd().usuario.findUniqueOrThrow({ where: { id: cuerpo.usuario.id } })
  ).estado;
  mundo.usuariosSinWhatsapp = [cuerpo.usuario.id];
  mundo.empresaSinWhatsapp = e.andina.empresa;
  await expect(page.getByText('Usuario creado')).toBeVisible();
});

Cuando('Copia el enlace de activación', async ({ page, mundo, baseURL }) => {
  const e = leer(mundo, 'usr12');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(baseURL ?? page.url()).origin,
  });
  const campo = page.getByLabel(/^Enlace de activación/);
  e.valorDelCampo = await campo.inputValue();
  await page.getByRole('button', { name: 'Copiar enlace' }).click();
  await expect(page.getByText('Enlace copiado.')).toBeVisible();
  e.copiado = await page.evaluate(() => navigator.clipboard.readText());
});

Cuando('El trabajador abre el enlace y define su contraseña', async ({ browser, mundo }) => {
  const e = leer(mundo, 'usr12');
  if (e.copiado === undefined) throw new Error('Falta el enlace copiado.');
  // El trabajador usa su propio celular: un navegador sin la sesión del admin.
  const contexto = await browser.newContext({ locale: 'es-PE', timezoneId: 'America/Lima' });
  try {
    const pagina = await contexto.newPage();
    await pagina.goto(e.copiado);
    await pagina.getByRole('heading', { name: 'Activa tu cuenta', level: 1 }).waitFor();
    await pagina.getByLabel(/^Contraseña/).fill(CLAVE_E2E);
    await pagina.getByLabel(/^Repite la contraseña/).fill(CLAVE_E2E);
    const [respuesta] = await Promise.all([
      pagina.waitForResponse((r) => r.url().endsWith('/v1/auth/activar')),
      pagina.getByRole('button', { name: 'Activar mi cuenta' }).click(),
    ]);
    e.activacion = respuesta.status();
  } finally {
    await contexto.close();
  }
});

Entonces('El usuario queda invitado', ({ mundo }) => {
  const e = leer(mundo, 'usr12');
  expect(e.estadoTrasGuardar).toBe('invitado');
  // Sin correo no sale la invitación: el enlace se copia y se entrega (decisión #12).
  expect(e.invitacion?.enviada_por_correo).toBe(false);
});

Entonces('El admin puede copiar el enlace para entregarlo', ({ mundo }) => {
  const e = leer(mundo, 'usr12');
  const enlace = e.invitacion?.enlace;
  expect(enlace).toMatch(/\/activar\/[A-Za-z0-9_-]{43}$/);
  expect(e.valorDelCampo).toBe(enlace);
  expect(e.copiado).toBe(enlace);
});

Entonces('El trabajador queda activo', async ({ mundo }) => {
  const e = leer(mundo, 'usr12');
  expect(e.activacion).toBe(200);
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: e.usuario } });
  expect(u.estado).toBe('activo');
  expect(u.password_hash).not.toBeNull();
  const invitaciones = await bd().tokenAcceso.findMany({
    where: { usuario_id: e.usuario, tipo: 'invitacion' },
  });
  expect(invitaciones.filter((t) => t.usado_en !== null)).toHaveLength(1);
  // Ingresa con su DNI y la contraseña que definió.
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: e.dni, clave: CLAVE_E2E },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
});

// ── CP-USR-17 · El consentimiento se guarda sin enviar WhatsApp (RN-USR-07, RN-NOT-05) ──────────

interface Persona {
  dni: string;
  correo: string;
  celular: string;
}

interface Usr17 {
  andina: Andina;
  archivo: string;
  si: Persona;
  no: Persona;
  inicio?: Date;
  importacion?: { creados: number; con_error: number };
  usuarios?: Record<'si' | 'no', Awaited<ReturnType<typeof usuarioPorDni>>>;
}

const usuarioPorDni = (empresa: string, dni: string) =>
  bd().usuario.findFirstOrThrow({ where: { empresa_id: empresa, nro_documento: dni } });

Dado(
  exacto(
    'la plantilla de importación con dos trabajadores con correo y celular: uno con «acepta WhatsApp» en Sí y otro en No',
  ),
  async ({ mundo }) => {
    const andina = await crearAndina();
    const persona = (nombre: string): Persona => ({
      dni: dniAleatorio(),
      correo: correoUnico(nombre),
      celular: celularAleatorio(),
    });
    const si = persona('juan.quispe');
    const no = persona('rosa.mamani');
    const fila = (p: Persona, nombres: string, paterno: string, acepta: 'Sí' | 'No') => [
      'DNI',
      p.dni,
      nombres,
      paterno,
      'Huamán',
      p.celular,
      p.correo,
      'Planta Lima',
      '',
      'Soldador',
      acepta,
    ];
    const carpeta = await mkdtemp(join(tmpdir(), 'novit-e2e-'));
    const archivo = join(carpeta, 'usuarios.xlsx');
    await writeFile(
      archivo,
      await plantillaConFilas([fila(si, 'Juan', 'Quispe', 'Sí'), fila(no, 'Rosa', 'Mamani', 'No')]),
    );
    mundo.usr17 = { andina, archivo, si, no } satisfies Usr17;
    mundo.empresaSinWhatsapp = andina.empresa;
  },
);

Cuando('Importa el archivo', async ({ page, mundo }) => {
  const e = leer(mundo, 'usr17');
  await entrarAUsuarios(page, e.andina.maria);
  e.inicio = new Date();
  await page.getByRole('button', { name: 'Importar Excel' }).click();
  await page.getByLabel('Archivo .xlsx').setInputFiles(e.archivo);
  const final = page.waitForResponse(
    async (r) =>
      /\/v1\/usuarios\/importaciones\/[0-9a-f-]{36}$/.test(r.url()) &&
      ((await r.json()) as { estado: string }).estado !== 'validando',
    { timeout: 60_000 },
  );
  const [subida] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/v1/usuarios/importaciones') && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Subir archivo' }).click(),
  ]);
  expect(subida.status()).toBe(202);
  e.importacion = (await (await final).json()) as Usr17['importacion'];
  await expect(page.getByText('2 usuarios creados')).toBeVisible();
});

Cuando('Revisa los dos usuarios y la bitácora de envíos', async ({ mundo }) => {
  const e = leer(mundo, 'usr17');
  expect(e.importacion).toMatchObject({ creados: 2, con_error: 0 });
  e.usuarios = {
    si: await usuarioPorDni(e.andina.empresa, e.si.dni),
    no: await usuarioPorDni(e.andina.empresa, e.no.dni),
  };
  mundo.usuariosSinWhatsapp = [e.usuarios.si.id, e.usuarios.no.id];
  // Las invitaciones salen por la cola: se espera a que lleguen los dos correos.
  for (const p of [e.si, e.no]) {
    await expect
      .poll(async () => (await correosPara(p.correo)).map((c) => c.asunto), { timeout: 30_000 })
      .toContain(ASUNTO_INVITACION);
  }
});

Entonces(
  exacto('El primero queda con acepta_whatsapp = true, la fecha y quién lo registró'),
  ({ mundo }) => {
    const e = leer(mundo, 'usr17');
    const u = e.usuarios?.si;
    expect(u).toMatchObject({
      acepta_whatsapp: true,
      whatsapp_registrado_por: e.andina.maria,
      celular: `+51${e.si.celular}`,
      estado: 'invitado',
    });
    const fecha = u?.fecha_aceptacion_whatsapp;
    expect(fecha).toBeInstanceOf(Date);
    expect(fecha?.getTime()).toBeGreaterThanOrEqual((e.inicio?.getTime() ?? 0) - 1000);
  },
);

Entonces(exacto('El segundo queda con acepta_whatsapp = false'), ({ mundo }) => {
  const e = leer(mundo, 'usr17');
  expect(e.usuarios?.no).toMatchObject({
    acepta_whatsapp: false,
    fecha_aceptacion_whatsapp: null,
    estado: 'invitado',
  });
});

Entonces('Los dos reciben la invitación por correo', async ({ mundo }) => {
  const e = leer(mundo, 'usr17');
  for (const p of [e.si, e.no]) {
    const invitaciones = (await correosPara(p.correo)).filter(
      (c) => c.asunto === ASUNTO_INVITACION,
    );
    expect(invitaciones).toHaveLength(1);
    expect(invitaciones[0]?.texto).toMatch(/\/activar\/[A-Za-z0-9_-]{43}/);
  }
});
