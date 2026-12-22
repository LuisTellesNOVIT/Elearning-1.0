/**
 * Pasos de acceso-y-seguridad.feature (HU-T01, #59): CP-SEG-01 a CP-SEG-08 por la pantalla, y
 * CP-SEG-11, 12, 13, 19, 20 y 21 contra la API (con la pantalla donde el caso la usa).
 *
 * CP-SEG-09 es de HU-A02 (#60). CP-SEG-14, 15 y 18 (SSO, RN-SEG-10) están en
 * acceso-y-seguridad-sso.ts (T-56 #375); CP-SEG-10 en alcance-supervisor.ts y CP-SEG-16 en
 * auditoria.ts (T-54 #373). CP-SEG-22 (GET /me/matriculas) es de HU-T03 (#63).
 *
 * Cada escenario crea sus datos en la base (DATABASE_URL), con una empresa propia, y lee los
 * correos que la API guarda como JSON. CP-SEG-01 y CP-SEG-19 usan el DNI 45392423 de la semilla y
 * se turnan con un bloqueo.
 */
import { readFile } from 'node:fs/promises';
import { ejecutarConAlcance } from '@novit/db';
import { expect, type Page, type Response } from '@playwright/test';
import {
  api,
  bd,
  codigoTotp,
  cantidadCodigos2fa,
  correosDe,
  crearCuenta,
  type Cuenta,
  digitos,
  DNI_NORMA,
  type Galleta,
  mensajeError,
  prepararNorma,
  reclamosDe,
  type RespuestaApi,
  tokenDe,
  tokenEmitidoHace,
  ultimoCodigo,
  ultimoCodigo2fa,
  ultimoEnlace,
  URL_API,
} from '../datos-acceso.js';
import { CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import { ARCHIVO_LOG_API } from '../rutas.js';
import { Cuando, Dado, Entonces } from './bdd.js';
import { cerrarSesionDesdeMenu } from '../menu-cuenta.js';

const BLOQUEO = 'Demasiados intentos. Vuelve a intentar en 15 minutos.';
const GENERICO = 'Usuario o contraseña incorrectos.';
const PASSWORD_DEBIL = 'La contraseña debe tener al menos 8 caracteres, con letras y números.';

/** Paso con el texto exacto del .feature (sin expresiones de Cucumber: el texto trae «()» y «/»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

/** Lo que los pasos de un escenario se pasan entre sí. */
interface Estado {
  cuenta: Cuenta;
  otra: Cuenta;
  antes: { ultimo_acceso: number | null; logins: number };
  llamadas: string[];
  estados: number[];
  estado: number;
  bloqueo_desde: number;
  correo: string;
  login: Record<string, unknown>;
  perfil: { id: string; empresa: { id: string } | null };
  codigo: string;
  desafio: string;
  hash_anterior: string;
  correos_antes: number;
  mensajes: string[];
  respuestas: Record<string, RespuestaApi>;
  dispositivos: Record<string, number>;
  token: string;
  galleta: Galleta;
  refresh_anterior: string;
  secreto: string;
  codigos_recuperacion: string[];
}

type Contexto = Map<string, unknown>;
function leer<K extends keyof Estado>(contexto: Contexto, clave: K): Estado[K] {
  if (!contexto.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return contexto.get(clave) as Estado[K];
}

/** Alerta de error de @novit/ui (no el anunciador de rutas de Next.js, que también es «alert»). */
const alerta = (page: Page) => page.locator('.fs-alerta[role="alert"]');

/** Llena el login y pulsa «Ingresar»; devuelve la respuesta de POST /auth/login. */
async function ingresar(page: Page, identificador: string, clave: string): Promise<Response> {
  if (!page.url().endsWith('/ingresar')) await page.goto('/ingresar');
  await page.getByLabel('Correo o DNI').fill(identificador);
  await page.getByLabel('Contraseña o PIN').fill(clave);
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/v1/auth/login'));
  await page.getByRole('button', { name: 'Ingresar' }).click();
  return respuesta;
}

async function escribirCodigo(page: Page, codigo: string): Promise<Response> {
  await page.getByLabel('Código de verificación').fill(codigo);
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/v1/auth/2fa/verificar'));
  await page.getByRole('button', { name: 'Verificar' }).click();
  return respuesta;
}

/** Admin en el paso del código: deja la cuenta, el desafío y el código en el contexto. */
async function llegarAlCodigo(page: Page, contexto: Contexto): Promise<void> {
  const cuenta = await crearCuenta('admin_empresa', { nombres: 'María', apellido: 'Fuentes' });
  const r = await ingresar(page, cuenta.email, cuenta.password);
  const cuerpo = (await r.json()) as { desafio_id: string };
  await expect(page.getByLabel('Código de verificación')).toBeVisible();
  contexto.set('cuenta', cuenta);
  contexto.set('desafio', cuerpo.desafio_id);
  contexto.set('codigo', await ultimoCodigo2fa(cuenta.email));
}

/** Guarda una respuesta con nombre para revisarla en los pasos «Entonces». */
function anotar(contexto: Contexto, nombre: string, r: RespuestaApi): RespuestaApi {
  const respuestas = (contexto.get('respuestas') ?? {}) as Record<string, RespuestaApi>;
  respuestas[nombre] = r;
  contexto.set('respuestas', respuestas);
  return r;
}

function respuesta(contexto: Contexto, nombre: string): RespuestaApi {
  const r = leer(contexto, 'respuestas')[nombre];
  if (r === undefined) throw new Error(`El escenario no hizo la llamada «${nombre}».`);
  return r;
}

/** Mensaje del primer campo inválido de un 422. */
function mensajeCampo(r: RespuestaApi): string | undefined {
  const error = r.cuerpo.error as { fields?: { mensaje: string }[] } | undefined;
  return error?.fields?.[0]?.mensaje;
}

/** Dispositivos recordados vigentes: revocar uno lo deja vencido (expira_en = ahora). */
const contarDispositivos = (usuarioId: string) =>
  bd().dispositivoConfiable.count({
    where: { usuario_id: usuarioId, expira_en: { gt: new Date() } },
  });

const contarLogins = (usuarioId: string) =>
  bd().registroAuditoria.count({
    where: { usuario_id: usuarioId, accion: 'login', entidad: 'usuario' },
  });

/** Login por la API de una cuenta sin 2FA (trabajador): deja token y cookies en el contexto. */
async function sesionPorApi(contexto: Contexto, cuenta: Cuenta): Promise<void> {
  const galleta: Galleta = {};
  const r = await api('POST', '/auth/login', {
    cuerpo: { identificador: cuenta.email, clave: cuenta.password },
    galleta,
  });
  expect(r.estado).toBe(200);
  expect(galleta.novit_refresh).toBeTruthy();
  contexto.set('cuenta', cuenta);
  contexto.set('galleta', galleta);
  contexto.set('token', r.cuerpo.access_token);
}

// ── CP-SEG-01 ────────────────────────────────────────────────────────────────

Dado(
  /^un trabajador activo con DNI (\d{8}) y contraseña «(.+)»$/,
  async ({ contexto, bloquear }, capturado: string | number, password: string) => {
    expect(String(capturado)).toBe(DNI_NORMA);
    // CP-SEG-19 crea una segunda cuenta con este DNI: los dos casos se turnan.
    await bloquear(`dni-${DNI_NORMA}`);
    contexto.set('cuenta', await prepararNorma(password));
    // Lo de antes del ingreso: la cuenta de la semilla puede traer accesos de otras ejecuciones.
    const cuenta = leer(contexto, 'cuenta');
    const usuario = await bd().usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    contexto.set('antes', {
      ultimo_acceso: usuario.ultimo_acceso?.getTime() ?? null,
      logins: await contarLogins(cuenta.id),
    });
  },
);

Cuando(exacto('Abre el login del portal FeSeguros'), async ({ page }) => {
  await page.goto('/ingresar');
  await expect(page.getByRole('img', { name: 'FeSeguros' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ingresar', level: 1 })).toBeVisible();
});

Cuando(/^Escribe (\S+) en «Correo o DNI»$/, async ({ page }, valor: string | number) => {
  await page.getByLabel('Correo o DNI').fill(String(valor));
});

Cuando(exacto('Escribe la contraseña y pulsa «Ingresar»'), async ({ page, contexto }) => {
  await page.getByLabel('Contraseña o PIN').fill(leer(contexto, 'cuenta').password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
});

Entonces(exacto('Entra a su Inicio'), async ({ page }) => {
  await expect(page).toHaveURL(/\/inicio$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Inicio' })).toBeVisible();
});

Entonces(
  exacto('Se registra ultimo_acceso y un registro de auditoría «login»'),
  async ({ contexto }) => {
    const cuenta = leer(contexto, 'cuenta');
    const usuario = await bd().usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    const antes = leer(contexto, 'antes');
    expect(usuario.ultimo_acceso).not.toBeNull();
    expect(usuario.ultimo_acceso?.getTime()).not.toBe(antes.ultimo_acceso);
    expect(await contarLogins(cuenta.id)).toBe(antes.logins + 1);
  },
);

// ── CP-SEG-02 ────────────────────────────────────────────────────────────────

Dado(exacto('el login abierto'), { tags: '@CP-SEG-02' }, async ({ page, contexto }) => {
  const llamadas: string[] = [];
  page.on('request', (r) => {
    const ruta = new URL(r.url()).pathname;
    // GET /v1/salud despierta la API al abrir el login (T-115 #523): no lleva datos de la persona.
    if (ruta.startsWith('/v1/') && ruta !== '/v1/salud') llamadas.push(r.url());
  });
  contexto.set('llamadas', llamadas);
  await page.goto('/ingresar');
});

Cuando(/^Escribe (\d+) y una contraseña$/, async ({ page }, dni: string | number) => {
  // playwright-bdd convierte a número una captura de solo dígitos.
  await page.getByLabel('Correo o DNI').fill(String(dni));
  await page.getByLabel('Contraseña o PIN').fill('Planta2026');
});

Cuando(exacto('Pulsa «Ingresar»'), { tags: '@CP-SEG-02' }, async ({ page }) => {
  await page.getByRole('button', { name: 'Ingresar' }).click();
});

Entonces(/^Muestra «([^»]+)»$/, { tags: '@CP-SEG-02' }, async ({ page }, mensaje: string) => {
  await expect(page.getByText(mensaje, { exact: true })).toBeVisible();
});

Entonces(exacto('No se llama a la API'), ({ contexto }) => {
  expect(leer(contexto, 'llamadas')).toEqual([]);
});

// ── CP-SEG-03 ────────────────────────────────────────────────────────────────

Dado(exacto('un usuario activo'), { tags: '@CP-SEG-03' }, async ({ contexto }) => {
  contexto.set('cuenta', await crearCuenta('trabajador'));
});

Cuando(exacto('Ingresa 5 veces una contraseña incorrecta'), async ({ page, contexto }) => {
  const cuenta = leer(contexto, 'cuenta');
  const estados: number[] = [];
  for (let i = 1; i <= 5; i++) {
    const r = await ingresar(page, cuenta.dni, 'Errada2026');
    estados.push(r.status());
    await expect(alerta(page)).toContainText(i < 5 ? GENERICO : BLOQUEO);
  }
  contexto.set('estados', estados);
  contexto.set('bloqueo_desde', Date.now());
});

Entonces(
  exacto('El 5.º intento responde 423 «Demasiados intentos. Vuelve a intentar en 15 minutos.»'),
  async ({ page, contexto }) => {
    expect(leer(contexto, 'estados')).toEqual([401, 401, 401, 401, 423]);
    await expect(alerta(page)).toHaveText(BLOQUEO);
  },
);

Entonces(
  exacto('usuario.estado = bloqueado y bloqueado_hasta = ahora + 15 min'),
  async ({ contexto }) => {
    const cuenta = leer(contexto, 'cuenta');
    const usuario = await bd().usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(usuario.estado).toBe('bloqueado');
    const esperado = leer(contexto, 'bloqueo_desde') + 15 * 60_000;
    expect(Math.abs((usuario.bloqueado_hasta?.getTime() ?? 0) - esperado)).toBeLessThan(30_000);
  },
);

Entonces(
  exacto('Con la contraseña correcta antes de 15 min sigue bloqueado'),
  async ({ page, contexto }) => {
    const cuenta = leer(contexto, 'cuenta');
    const r = await ingresar(page, cuenta.dni, cuenta.password);
    expect(r.status()).toBe(423);
    await expect(alerta(page)).toHaveText(BLOQUEO);
    await expect(page).toHaveURL(/\/ingresar$/);
  },
);

// ── CP-SEG-04 ────────────────────────────────────────────────────────────────

Dado(exacto('un correo que no existe'), ({ contexto }) => {
  contexto.set('correo', `nadie.${digitos(8)}@andina.pe`);
});

Cuando(exacto('Intenta ingresar con ese correo'), async ({ page, contexto }) => {
  const r = await ingresar(page, leer(contexto, 'correo'), 'Errada2026');
  expect(r.status()).toBe(401);
});

Entonces(
  exacto('Muestra «Usuario o contraseña incorrectos.» igual que con contraseña errada'),
  async ({ page, contexto }) => {
    await expect(alerta(page)).toHaveText(GENERICO);
    const cuenta = await crearCuenta('trabajador');
    contexto.set('cuenta', cuenta);
    const r = await ingresar(page, cuenta.email, 'Errada2026');
    expect(r.status()).toBe(401);
    await expect(alerta(page)).toHaveText(GENERICO);
  },
);

Entonces(exacto('El tiempo de respuesta es similar en ambos casos'), async ({ contexto }) => {
  const medir = async (identificador: string) => {
    const tiempos: number[] = [];
    for (let i = 0; i < 3; i++) {
      const inicio = performance.now();
      const r = await api('POST', '/auth/login', {
        cuerpo: { identificador, clave: 'Errada2026' },
      });
      tiempos.push(performance.now() - inicio);
      expect(r.estado).toBe(401);
    }
    return tiempos.sort((a, b) => a - b)[1] ?? 0;
  };
  const inexistente = await medir(leer(contexto, 'correo'));
  const errada = await medir(leer(contexto, 'cuenta').email);
  // Las dos verifican un hash argon2id: ninguna tarda una fracción de la otra.
  expect(Math.min(inexistente, errada) / Math.max(inexistente, errada)).toBeGreaterThan(0.25);
});

// ── CP-SEG-05 ────────────────────────────────────────────────────────────────

Dado(exacto('María Fuentes (admin_empresa) sin dispositivo recordado'), async ({ contexto }) => {
  contexto.set(
    'cuenta',
    await crearCuenta('admin_empresa', { nombres: 'María', apellido: 'Fuentes' }),
  );
});

Cuando(exacto('Ingresa correo y contraseña'), async ({ page, contexto }) => {
  const cuenta = leer(contexto, 'cuenta');
  const r = await ingresar(page, cuenta.email, cuenta.password);
  contexto.set('login', await r.json());
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
});

Cuando(exacto('Recibe el código por correo'), { tags: '@CP-SEG-05' }, async ({ contexto }) => {
  contexto.set('codigo', await ultimoCodigo2fa(leer(contexto, 'cuenta').email));
});

Cuando(exacto('Escribe el código'), { tags: '@CP-SEG-05' }, async ({ page, contexto }) => {
  const r = await escribirCodigo(page, leer(contexto, 'codigo'));
  expect(r.status()).toBe(200);
});

Entonces(exacto('Antes del código no recibe tokens (requiere_2fa = true)'), ({ contexto }) => {
  const login = leer(contexto, 'login');
  expect(login.requiere_2fa).toBe(true);
  expect(login).not.toHaveProperty('access_token');
});

Entonces(exacto('Con el código correcto entra al Tablero'), async ({ page }) => {
  await expect(page).toHaveURL(/\/admin\/tablero$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero de control' })).toBeVisible();
});

Entonces(
  exacto(
    'En la etapa 0 el código llega solo por correo; la variante por WhatsApp se prueba desde la etapa 2 (decisión #3)',
  ),
  async ({ contexto }) => {
    expect(leer(contexto, 'login').canal).toBe('correo');
    const correos = await correosDe(leer(contexto, 'cuenta').email);
    expect(correos.map((c) => c.asunto)).toContain(
      'Tu código para ingresar a la Escuela de Prevención',
    );
  },
);

// ── CP-SEG-06 ────────────────────────────────────────────────────────────────

Dado(exacto('un código emitido hace 6 minutos'), async ({ page, contexto }) => {
  await llegarAlCodigo(page, contexto);
  const desafio = leer(contexto, 'desafio');
  // Emitido hace 6 minutos: venció hace 1 (RN-SEG-05).
  await bd().codigoVerificacion.update({
    where: { id: desafio },
    data: { expira_en: new Date(Date.now() - 60_000) },
  });
  const antes = await bd().codigoVerificacion.findUniqueOrThrow({ where: { id: desafio } });
  contexto.set('hash_anterior', antes.codigo_hash);
  contexto.set('correos_antes', (await correosDe(leer(contexto, 'cuenta').email)).length);
});

Cuando(exacto('Escribe ese código'), async ({ page, contexto }) => {
  // CP-ACT-07 (activacion-por-dni.feature, #77) usa el mismo texto: su «Dado» deja su propia acción.
  const propia = contexto.get('escribir_ese_codigo') as (() => Promise<void>) | undefined;
  if (propia) {
    await propia();
    return;
  }
  const r = await escribirCodigo(page, leer(contexto, 'codigo'));
  contexto.set('estado', r.status());
});

Entonces(
  exacto('Responde 401 «El código venció. Te enviamos uno nuevo.»'),
  async ({ page, contexto }) => {
    expect(leer(contexto, 'estado')).toBe(401);
    await expect(alerta(page)).toHaveText('El código venció. Te enviamos uno nuevo.');
  },
);

Entonces(
  exacto('Se emite un código nuevo y el anterior queda inválido'),
  async ({ page, contexto }) => {
    const cuenta = leer(contexto, 'cuenta');
    const nuevo = await ultimoCodigo(cuenta.email, leer(contexto, 'correos_antes') + 1);
    const desafio = await bd().codigoVerificacion.findUniqueOrThrow({
      where: { id: leer(contexto, 'desafio') },
    });
    expect(desafio.codigo_hash).not.toBe(leer(contexto, 'hash_anterior'));
    expect(desafio.expira_en.getTime()).toBeGreaterThan(Date.now());
    const anterior = leer(contexto, 'codigo');
    if (anterior !== nuevo) {
      const r = await escribirCodigo(page, anterior);
      expect(r.status()).toBe(401);
    }
    const ok = await escribirCodigo(page, nuevo);
    expect(ok.status()).toBe(200);
    await expect(page).toHaveURL(/\/admin\/tablero$/);
  },
);

// ── CP-SEG-07 ────────────────────────────────────────────────────────────────

Dado(exacto('un desafío 2FA activo'), async ({ page, contexto }) => {
  await llegarAlCodigo(page, contexto);
});

Cuando(exacto('Escribe 3 códigos incorrectos'), async ({ page, contexto }) => {
  const correcto = leer(contexto, 'codigo');
  const errado = correcto === '000000' ? '111111' : '000000';
  const mensajes: string[] = [];
  const estados: number[] = [];
  for (let i = 0; i < 3; i++) {
    const r = await escribirCodigo(page, errado);
    estados.push(r.status());
    // Espera a que la pantalla muestre el mensaje de esta respuesta, distinto del anterior.
    const previo = mensajes.at(-1) ?? '';
    await expect.poll(async () => (await alerta(page).textContent()) ?? '').not.toBe(previo);
    mensajes.push((await alerta(page).textContent()) ?? '');
  }
  contexto.set('mensajes', mensajes);
  contexto.set('estados', estados);
});

Entonces(exacto('Tras el 3.º, bloqueo de 15 minutos'), async ({ contexto }) => {
  expect(leer(contexto, 'estados')).toEqual([401, 401, 423]);
  expect(leer(contexto, 'mensajes')[2]).toBe(BLOQUEO);
  const usuario = await bd().usuario.findUniqueOrThrow({
    where: { id: leer(contexto, 'cuenta').id },
  });
  expect(usuario.estado).toBe('bloqueado');
  const resta = (usuario.bloqueado_hasta?.getTime() ?? 0) - Date.now();
  expect(resta).toBeGreaterThan(14 * 60_000);
  expect(resta).toBeLessThanOrEqual(15 * 60_000);
});

Entonces(
  exacto('El contador muestra «Te quedan N intentos» en los dos primeros'),
  ({ contexto }) => {
    expect(leer(contexto, 'mensajes').slice(0, 2)).toEqual([
      'Código incorrecto. Te quedan 2 intentos.',
      'Código incorrecto. Te quedan 1 intentos.',
    ]);
  },
);

// ── CP-SEG-08 ────────────────────────────────────────────────────────────────

Dado(exacto('un ingreso con «Recordar dispositivo» marcado'), async ({ page, contexto }) => {
  await llegarAlCodigo(page, contexto);
  await page.getByLabel('Recordar este dispositivo por 30 días').check();
  const r = await escribirCodigo(page, leer(contexto, 'codigo'));
  expect(r.status()).toBe(200);
  await expect(page).toHaveURL(/\/admin\/tablero$/);
});

async function cerrarSesion(page: Page): Promise<void> {
  await cerrarSesionDesdeMenu(page);
  await expect(page).toHaveURL(/\/ingresar$/);
}

Cuando(
  exacto('Cierra sesión y vuelve a ingresar desde el mismo navegador'),
  async ({ page, contexto }) => {
    await cerrarSesion(page);
    const cuenta = leer(contexto, 'cuenta');
    const r = await ingresar(page, cuenta.email, cuenta.password);
    contexto.set('login', await r.json());
  },
);

Entonces(exacto('No pide código'), async ({ page, contexto }) => {
  expect(leer(contexto, 'login')).toHaveProperty('access_token');
  await expect(page).toHaveURL(/\/admin\/tablero$/);
  await expect(page.getByLabel('Código de verificación')).toHaveCount(0);
});

Entonces(exacto('Tras cambiar la contraseña vuelve a pedir código'), async ({ page, contexto }) => {
  const cuenta = leer(contexto, 'cuenta');
  await page.goto('/cambiar-contrasena');
  await page.getByLabel('Contraseña actual').fill(cuenta.password);
  await page.getByLabel(/^Contraseña nueva/).fill('Nueva2026x');
  await page.getByLabel('Repite la contraseña nueva').fill('Nueva2026x');
  await page.getByRole('button', { name: 'Guardar y continuar' }).click();
  await expect(page).toHaveURL(/\/admin\/tablero$/);
  await cerrarSesion(page);
  const r = await ingresar(page, cuenta.email, 'Nueva2026x');
  expect(((await r.json()) as Record<string, unknown>).requiere_2fa).toBe(true);
  await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
});

// ── CP-SEG-11 ────────────────────────────────────────────────────────────────

Dado(exacto('un trabajador con CE AB1234567 que define su contraseña'), async ({ contexto }) => {
  // Primer ingreso con una clave temporal: debe definir la suya con POST /me/password (#3, #8).
  const cuenta = await crearCuenta('trabajador', {
    tipo_documento: 'ce',
    dni: 'AB1234567',
    password: `Temporal${digitos(4)}`,
    debe_cambiar_password: true,
  });
  await sesionPorApi(contexto, cuenta);
  expect(reclamosDe(leer(contexto, 'token')).debe_cambiar_password).toBe(true);
});

async function probarPassword(contexto: Contexto, nueva: string): Promise<void> {
  anotar(
    contexto,
    nueva,
    await api('POST', '/me/password', {
      token: leer(contexto, 'token'),
      cuerpo: { password_actual: leer(contexto, 'cuenta').password, password_nueva: nueva },
    }),
  );
}

Cuando(exacto('Prueba «Plan1» (5 caracteres)'), async ({ contexto }) => {
  await probarPassword(contexto, 'Plan1');
});

Cuando(exacto('Prueba «solamenteletras» y «1234567890»'), async ({ contexto }) => {
  await probarPassword(contexto, 'solamenteletras');
  await probarPassword(contexto, '1234567890');
});

Cuando(exacto('Prueba «AB1234567», igual a su documento'), async ({ contexto }) => {
  await probarPassword(contexto, 'AB1234567');
});

Cuando(exacto('Prueba «Planta2026»'), async ({ contexto }) => {
  await probarPassword(contexto, 'Planta2026');
});

Entonces(
  exacto(
    'Las cuatro primeras responden 422 «La contraseña debe tener al menos 8 caracteres, con letras y números.»',
  ),
  ({ contexto }) => {
    for (const intento of ['Plan1', 'solamenteletras', '1234567890', 'AB1234567']) {
      const r = respuesta(contexto, intento);
      expect(r.estado, intento).toBe(422);
      expect(mensajeCampo(r), intento).toBe(PASSWORD_DEBIL);
    }
  },
);

Entonces(exacto('«Planta2026» se acepta'), async ({ contexto }) => {
  expect(respuesta(contexto, 'Planta2026').estado).toBe(204);
  const cuenta = leer(contexto, 'cuenta');
  const r = await api('POST', '/auth/login', {
    cuerpo: { identificador: cuenta.email, clave: 'Planta2026' },
  });
  expect(r.estado).toBe(200);
  expect(r.cuerpo.debe_cambiar_password).toBe(false);
});

Entonces(
  exacto(
    'password_hash empieza con «$argon2id$» y la contraseña no aparece en claro en la base ni en los logs',
  ),
  async ({ contexto }) => {
    const cuenta = leer(contexto, 'cuenta');
    const usuario = await bd().usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
    expect(usuario.password_hash).toMatch(/^\$argon2id\$/);
    // Todas las filas de la cuenta, en texto: usuario, auditoría, sesiones y tokens.
    const filas = await bd().$queryRaw<{ texto: string }[]>`
      SELECT row_to_json(u)::text AS texto FROM usuario u WHERE u.id = ${cuenta.id}::uuid
      UNION ALL SELECT row_to_json(a)::text FROM registro_auditoria a WHERE a.usuario_id = ${cuenta.id}::uuid
      UNION ALL SELECT row_to_json(s)::text FROM sesion_acceso s WHERE s.usuario_id = ${cuenta.id}::uuid
      UNION ALL SELECT row_to_json(t)::text FROM token_acceso t WHERE t.usuario_id = ${cuenta.id}::uuid`;
    const base = filas.map((f) => f.texto).join('\n');
    const logs = await readFile(ARCHIVO_LOG_API, 'utf8');
    for (const clave of ['Planta2026', 'solamenteletras', cuenta.password]) {
      expect(base, `«${clave}» en la base`).not.toContain(clave);
      expect(logs, `«${clave}» en los logs de la API`).not.toContain(clave);
    }
  },
);

// ── CP-SEG-12 y CP-SEG-13 ────────────────────────────────────────────────────

Dado(exacto('un usuario con sesión iniciada'), async ({ contexto }) => {
  await sesionPorApi(contexto, await crearCuenta('trabajador'));
});

Cuando(
  exacto('Llama a GET /v1/me con un token de acceso emitido hace 16 minutos'),
  async ({ contexto }) => {
    const token = leer(contexto, 'token');
    // Control: el mismo token, vigente, sí sirve.
    expect((await api('GET', '/me', { token })).estado).toBe(200);
    anotar(contexto, 'vencido', await api('GET', '/me', { token: tokenEmitidoHace(token, 16) }));
  },
);

Cuando(exacto('Llama a POST /v1/auth/refresh'), async ({ contexto }) => {
  const galleta = leer(contexto, 'galleta');
  contexto.set('refresh_anterior', galleta.novit_refresh ?? '');
  anotar(contexto, 'refresh', await api('POST', '/auth/refresh', { galleta }));
});

Cuando(exacto('Vuelve a usar el refresh anterior'), async ({ contexto }) => {
  const galleta = { novit_refresh: leer(contexto, 'refresh_anterior') };
  anotar(contexto, 'reuso', await api('POST', '/auth/refresh', { galleta }));
});

Cuando(exacto('Usa un refresh emitido hace 31 días'), async ({ contexto }) => {
  // Sesión nueva (el reúso revocó las anteriores), con fechas de hace 31 días.
  await sesionPorApi(contexto, leer(contexto, 'cuenta'));
  const sid = reclamosDe(leer(contexto, 'token')).sid as string;
  const hace31 = new Date(Date.now() - 31 * 24 * 3600_000);
  await bd().sesionAcceso.update({
    where: { id: sid },
    data: { creado_en: hace31, expira_en: new Date(hace31.getTime() + 30 * 24 * 3600_000) },
  });
  const galleta = { novit_refresh: leer(contexto, 'galleta').novit_refresh ?? '' };
  anotar(contexto, 'antiguo', await api('POST', '/auth/refresh', { galleta }));
});

Entonces(exacto('El token vencido responde 401'), ({ contexto }) => {
  const r = respuesta(contexto, 'vencido');
  expect(r.estado).toBe(401);
  expect((r.cuerpo.error as { codigo: string }).codigo).toBe('NO_AUTENTICADO');
});

Entonces(exacto('El refresh entrega un token de acceso y un refresh nuevos'), ({ contexto }) => {
  const r = respuesta(contexto, 'refresh');
  expect(r.estado).toBe(200);
  expect(r.cuerpo.access_token).toEqual(expect.any(String));
  expect(r.cuerpo.access_token).not.toBe(leer(contexto, 'token'));
  expect(r.cuerpo.expira_en).toBe(900);
  expect(r.cookies.novit_refresh).toBeTruthy();
  expect(r.cookies.novit_refresh).not.toBe(leer(contexto, 'refresh_anterior'));
});

Entonces(exacto('El refresh anterior responde 401'), ({ contexto }) => {
  expect(respuesta(contexto, 'reuso').estado).toBe(401);
});

Entonces(exacto('El refresh de 31 días responde 401'), ({ contexto }) => {
  expect(respuesta(contexto, 'antiguo').estado).toBe(401);
});

Cuando(exacto('Cierra sesión'), async ({ contexto }) => {
  const galleta = leer(contexto, 'galleta');
  contexto.set('refresh_anterior', galleta.novit_refresh ?? '');
  const r = await api('POST', '/auth/logout', { token: leer(contexto, 'token'), galleta });
  expect(r.estado).toBe(204);
});

Cuando(exacto('Usa el refresh de esa sesión en POST /v1/auth/refresh'), async ({ contexto }) => {
  const galleta = { novit_refresh: leer(contexto, 'refresh_anterior') };
  anotar(contexto, 'tras_logout', await api('POST', '/auth/refresh', { galleta }));
});

Entonces(exacto('sesion_acceso.revocada_en queda con fecha'), async ({ contexto }) => {
  const sid = reclamosDe(leer(contexto, 'token')).sid as string;
  const sesion = await bd().sesionAcceso.findUniqueOrThrow({ where: { id: sid } });
  expect(sesion.revocada_en).toBeInstanceOf(Date);
});

Entonces(exacto('El refresh responde 401'), ({ contexto }) => {
  expect(respuesta(contexto, 'tras_logout').estado).toBe(401);
});

// ── CP-SEG-19 ────────────────────────────────────────────────────────────────

Dado(
  exacto(
    'el DNI 45392423 con una cuenta activa en Empresa Andina y otra en otra empresa de FeSeguros, las dos con la misma contraseña',
  ),
  async ({ contexto, bloquear }) => {
    await bloquear(`dni-${DNI_NORMA}`);
    const norma = await prepararNorma('Planta2026');
    // La otra empresa es de la misma aseguradora que Empresa Andina.
    const andina = await bd().empresa.findUniqueOrThrow({ where: { id: norma.empresa_id ?? '' } });
    const otraEmpresa = await bd().empresa.create({
      data: {
        aseguradora_id: andina.aseguradora_id,
        razon_social: 'Constructora Los Andes S.A.C.',
        ruc: `10${digitos(9)}`,
        rubro: 'construccion',
        origen: 'manual',
        estado: 'activa',
      },
    });
    const otra = await crearCuenta('trabajador', {
      dni: DNI_NORMA,
      password: 'Planta2026',
      nombres: 'Norma',
      apellido: 'Quispe',
      empresa_id: otraEmpresa.id,
    });
    contexto.set('cuenta', norma);
    contexto.set('otra', otra);
  },
);

Cuando(exacto('Ingresa con el DNI y una contraseña incorrecta'), async ({ page, contexto }) => {
  const r = await ingresar(page, DNI_NORMA, 'Errada2026');
  contexto.set('login', (await r.json()) as Record<string, unknown>);
  contexto.set('estado', r.status());
  await expect(alerta(page)).toHaveText(GENERICO);
  await expect(page.getByRole('heading', { name: 'Elige la empresa' })).toHaveCount(0);
});

Cuando(exacto('Ingresa con el DNI y la contraseña correcta'), async ({ page }) => {
  await ingresar(page, DNI_NORMA, 'Planta2026');
  await expect(page.getByRole('heading', { name: 'Elige la empresa' })).toBeVisible();
});

Cuando(exacto('Elige Empresa Andina'), async ({ page, contexto }) => {
  const perfil = page.waitForResponse(
    (r) => new URL(r.url()).pathname === '/v1/me' && r.request().method() === 'GET',
  );
  await page.getByRole('button', { name: 'Empresa Andina S.A.C.' }).click();
  contexto.set('perfil', (await (await perfil).json()) as Estado['perfil']);
});

Entonces(
  exacto('Con la contraseña incorrecta ve «Usuario o contraseña incorrectos.» y ninguna empresa'),
  ({ contexto }) => {
    expect(leer(contexto, 'estado')).toBe(401);
    const login = leer(contexto, 'login');
    expect(login).not.toHaveProperty('empresas');
    expect(JSON.stringify(login)).not.toContain('Andina');
  },
);

Entonces(exacto('Con la correcta aparece el selector con las 2 empresas'), async ({ page }) => {
  await page.goto('/ingresar');
  await ingresar(page, DNI_NORMA, 'Planta2026');
  const opciones = page.locator('.acceso__empresas button');
  await expect(opciones).toHaveCount(2);
  const nombres = (await opciones.allInnerTexts()).map((t) => t.trim()).sort();
  expect(nombres).toEqual(['Constructora Los Andes S.A.C.', 'Empresa Andina S.A.C.']);
});

Entonces(
  exacto('Entra a Empresa Andina y solo ve los datos de esa cuenta'),
  async ({ page, contexto }) => {
    // El perfil que cargó el portal tras elegir Empresa Andina (paso «Elige Empresa Andina»).
    const perfil = leer(contexto, 'perfil');
    const norma = leer(contexto, 'cuenta');
    expect(perfil.id).toBe(norma.id);
    expect(perfil.id).not.toBe(leer(contexto, 'otra').id);
    expect(perfil.empresa?.id).toBe(norma.empresa_id);
    await page.getByRole('button', { name: 'Empresa Andina S.A.C.' }).click();
    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByText('Empresa Andina S.A.C.').first()).toBeVisible();
    await expect(page.getByText('Constructora Los Andes S.A.C.')).toHaveCount(0);
  },
);

// ── CP-SEG-20 ────────────────────────────────────────────────────────────────

Dado(exacto('un superadmin recién creado que nunca ingresó'), async ({ contexto }) => {
  const cuenta = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  const usuario = await bd().usuario.findUniqueOrThrow({ where: { id: cuenta.id } });
  expect(usuario.totp_secreto).toBeNull();
  contexto.set('cuenta', cuenta);
});

async function loginSuperadmin(contexto: Contexto, nombre: string): Promise<RespuestaApi> {
  const cuenta = leer(contexto, 'cuenta');
  return anotar(
    contexto,
    nombre,
    await api('POST', '/auth/login', {
      cuerpo: { identificador: cuenta.email, clave: cuenta.password },
    }),
  );
}

Cuando(exacto('Ingresa su correo y contraseña'), async ({ contexto }) => {
  const r = await loginSuperadmin(contexto, 'login_registro');
  const registro = r.cuerpo.registro_app as { secreto: string } | undefined;
  contexto.set('secreto', registro?.secreto ?? '');
});

Cuando(exacto('Escanea el QR con su app y escribe el código'), async ({ contexto }) => {
  const r = await api('POST', '/auth/2fa/verificar', {
    cuerpo: {
      desafio_id: respuesta(contexto, 'login_registro').cuerpo.desafio_id,
      codigo: codigoTotp(leer(contexto, 'secreto')),
    },
  });
  anotar(contexto, 'registro', r);
  contexto.set('codigos_recuperacion', r.cuerpo.codigos_recuperacion ?? []);
});

async function usarCodigoRecuperacion(contexto: Contexto, nombre: string): Promise<void> {
  const login = await loginSuperadmin(contexto, `login_${nombre}`);
  expect(login.cuerpo.requiere_2fa).toBe(true);
  expect(login.cuerpo.canal).toBe('app');
  expect(login.cuerpo).not.toHaveProperty('registro_app');
  const [codigo = ''] = leer(contexto, 'codigos_recuperacion');
  anotar(
    contexto,
    nombre,
    await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo },
    }),
  );
}

Cuando(exacto('En otro ingreso usa un código de recuperación'), async ({ contexto }) => {
  await usarCodigoRecuperacion(contexto, 'recuperacion_1');
});

Cuando(exacto('Vuelve a usar ese mismo código de recuperación'), async ({ contexto }) => {
  await usarCodigoRecuperacion(contexto, 'recuperacion_2');
});

Entonces(exacto('No recibe tokens hasta registrar la app'), ({ contexto }) => {
  const login = respuesta(contexto, 'login_registro');
  expect(login.estado).toBe(200);
  expect(login.cuerpo.requiere_2fa).toBe(true);
  expect(login.cuerpo.canal).toBe('app');
  expect(login.cuerpo).not.toHaveProperty('access_token');
  expect(login.cookies).not.toHaveProperty('novit_refresh');
  const registro = login.cuerpo.registro_app as { otpauth_url: string; qr_svg: string };
  expect(registro.otpauth_url).toContain(`secret=${leer(contexto, 'secreto')}`);
  expect(registro.qr_svg).toMatch(/^<svg/);
  expect(respuesta(contexto, 'registro').cuerpo.access_token).toEqual(expect.any(String));
});

Entonces(exacto('Recibe 10 códigos de recuperación'), async ({ contexto }) => {
  const codigos = leer(contexto, 'codigos_recuperacion');
  expect(codigos).toHaveLength(10);
  expect(new Set(codigos).size).toBe(10);
  for (const c of codigos) expect(c).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  // La base guarda el secreto cifrado y los códigos con hash, nunca en claro.
  const usuario = await bd().usuario.findUniqueOrThrow({
    where: { id: leer(contexto, 'cuenta').id },
  });
  expect(usuario.totp_secreto).not.toContain(leer(contexto, 'secreto'));
  expect(JSON.stringify(usuario.codigos_recuperacion)).not.toContain(codigos[0] ?? '-');
});

Entonces(exacto('El código de recuperación funciona una vez'), ({ contexto }) => {
  const r = respuesta(contexto, 'recuperacion_1');
  expect(r.estado).toBe(200);
  expect(r.cuerpo.access_token).toEqual(expect.any(String));
});

Entonces(exacto('La segunda vez se rechaza'), ({ contexto }) => {
  const r = respuesta(contexto, 'recuperacion_2');
  expect(r.estado).toBe(401);
  expect(r.cuerpo).not.toHaveProperty('access_token');
});

// ── CP-SEG-21 ────────────────────────────────────────────────────────────────

/** Login de un admin por la API con su código por correo; opcionalmente recuerda el dispositivo. */
async function loginAdminPorApi(
  contexto: Contexto,
  clave: string,
  recordar: boolean,
): Promise<RespuestaApi> {
  const cuenta = leer(contexto, 'cuenta');
  const galleta = leer(contexto, 'galleta');
  const correos = await cantidadCodigos2fa(cuenta.email);
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: cuenta.email, clave },
    galleta,
  });
  if (login.estado !== 200 || login.cuerpo.requiere_2fa !== true) return login;
  const codigo = await ultimoCodigo2fa(cuenta.email, correos + 1);
  const r = await api('POST', '/auth/2fa/verificar', {
    cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo, recordar_dispositivo: recordar },
    galleta,
  });
  expect(r.estado).toBe(200);
  contexto.set('token', r.cuerpo.access_token);
  return login;
}

Dado(
  exacto('un usuario activo con correo, contraseña y un dispositivo recordado'),
  async ({ contexto }) => {
    const cuenta = await crearCuenta('admin_empresa', { nombres: 'María', apellido: 'Fuentes' });
    contexto.set('cuenta', cuenta);
    contexto.set('galleta', {});
    contexto.set('dispositivos', {});
    await loginAdminPorApi(contexto, cuenta.password, true);
    expect(leer(contexto, 'galleta').novit_dispositivo).toBeTruthy();
    expect(await contarDispositivos(cuenta.id)).toBe(1);
    // Con el dispositivo recordado, el siguiente ingreso no pide código.
    const sinCodigo = await api('POST', '/auth/login', {
      cuerpo: { identificador: cuenta.email, clave: cuenta.password },
      galleta: leer(contexto, 'galleta'),
    });
    expect(sinCodigo.cuerpo.access_token).toEqual(expect.any(String));
  },
);

Cuando(exacto('Pide recuperar su contraseña'), async ({ page, contexto }) => {
  await page.goto('/recuperar');
  await page.getByLabel('Correo').fill(leer(contexto, 'cuenta').email);
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(
    page.getByText('Si los datos son correctos, te enviamos un enlace a tu correo.', {
      exact: false,
    }),
  ).toBeVisible();
});

Cuando(
  exacto('Abre el enlace del correo y define una nueva con POST /v1/auth/restablecer'),
  async ({ page, contexto }) => {
    const enlace = new URL(await ultimoEnlace(leer(contexto, 'cuenta').email));
    await page.goto(`${enlace.pathname}${enlace.search}`);
    await page.getByLabel(/^Contraseña nueva/).fill('Restablecida2026');
    await page.getByLabel(/^Repite la contraseña/).fill('Restablecida2026');
    const r = page.waitForResponse((x) => x.url().endsWith('/v1/auth/restablecer'));
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();
    expect((await r).status()).toBe(204);
    leer(contexto, 'dispositivos').restablecer = await contarDispositivos(
      leer(contexto, 'cuenta').id,
    );
  },
);

Cuando(exacto('Ingresa con la nueva'), async ({ contexto }) => {
  const cuenta = leer(contexto, 'cuenta');
  anotar(
    contexto,
    'anterior',
    await api('POST', '/auth/login', {
      cuerpo: { identificador: cuenta.email, clave: cuenta.password },
    }),
  );
  // Con la cookie del dispositivo que se recordó antes del cambio.
  const login = await loginAdminPorApi(contexto, 'Restablecida2026', true);
  anotar(contexto, 'nueva', login);
  leer(contexto, 'dispositivos').reingreso = await contarDispositivos(cuenta.id);
});

Cuando(exacto('La cambia con POST /v1/me/password'), async ({ contexto }) => {
  const r = await api('POST', '/me/password', {
    token: leer(contexto, 'token'),
    cuerpo: { password_actual: 'Restablecida2026', password_nueva: 'Cambiada2026' },
  });
  expect(r.estado).toBe(204);
  leer(contexto, 'dispositivos').cambio = await contarDispositivos(leer(contexto, 'cuenta').id);
});

Entonces(exacto('El enlace llega por correo'), async ({ contexto }) => {
  const correos = await correosDe(leer(contexto, 'cuenta').email);
  const recuperacion = correos.filter(
    (c) => c.asunto === 'Restablece tu contraseña · Escuela de Prevención',
  );
  expect(recuperacion).toHaveLength(1);
  expect(recuperacion[0]?.texto).toMatch(/\/restablecer\?token=[\w-]{20,}/);
});

Entonces(exacto('La contraseña anterior deja de funcionar'), async ({ contexto }) => {
  const anterior = respuesta(contexto, 'anterior');
  expect(anterior.estado).toBe(401);
  expect(mensajeError(anterior)).toBe(GENERICO);
  const cuenta = leer(contexto, 'cuenta');
  const r = await api('POST', '/auth/login', {
    cuerpo: { identificador: cuenta.email, clave: 'Restablecida2026' },
  });
  expect(r.estado).toBe(401);
});

Entonces(exacto('El dispositivo recordado queda revocado con cada cambio'), ({ contexto }) => {
  const dispositivos = leer(contexto, 'dispositivos');
  // Restablecer revoca el dispositivo: el ingreso con la nueva vuelve a pedir el código.
  expect(dispositivos.restablecer).toBe(0);
  expect(respuesta(contexto, 'nueva').cuerpo.requiere_2fa).toBe(true);
  // Ese ingreso recordó el dispositivo otra vez, y el cambio con /me/password lo revoca.
  expect(dispositivos.reingreso).toBe(1);
  expect(dispositivos.cambio).toBe(0);
});

// ── CP-SEG-09 ────────────────────────────────────────────────────────────────

// Decisión #9, #52): aislamiento entre empresas en GET /v1/usuarios/{id} (HU-A02, #60).

interface EstadoSeg {
  admin: string;
  empresa: string;
  ajeno: string;
  estado: number;
  cuerpo: unknown;
  cuerpoInexistente: unknown;
}

Dado('admin de Empresa Andina con token válido', async ({ mundo }) => {
  const andina = await crearAndina();
  const otra = await crearAndina();
  Object.assign(mundo, { admin: andina.maria, empresa: andina.empresa, ajeno: otra.maria });
});

Cuando(
  /^Llama GET \/v1\/usuarios\/\{id\} con el id de un usuario de otra empresa$/,
  async ({ request, mundo }) => {
    const e = mundo as unknown as EstadoSeg;
    const headers = { authorization: `Bearer ${await tokenDe(e.admin)}` };
    const r = await request.get(`${URL_API}/v1/usuarios/${e.ajeno}`, { headers });
    const inexistente = await request.get(
      `${URL_API}/v1/usuarios/00000000-0000-4000-8000-000000000000`,
      { headers },
    );
    Object.assign(mundo, {
      estado: r.status(),
      cuerpo: (await r.json()) as unknown,
      cuerpoInexistente: (await inexistente.json()) as unknown,
    });
  },
);

Entonces(/^Responde 404 \(no revela que existe\)$/, ({ mundo }) => {
  const e = mundo as unknown as EstadoSeg;
  expect(e.estado).toBe(404);
  expect(e.cuerpo).toEqual({
    error: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
  });
  expect(e.cuerpo).toEqual(e.cuerpoInexistente);
});

Entonces(
  /^La consulta directa en BD con el rol de la app tampoco lo devuelve \(RLS\)$/,
  async ({ mundo }) => {
    const e = mundo as unknown as EstadoSeg;
    const contexto = { nivel: 'empresa', empresaId: e.empresa, usuarioId: e.admin } as const;
    const ajeno = await ejecutarConAlcance(bd(), contexto, (tx) =>
      tx.usuario.findFirst({ where: { id: e.ajeno } }),
    );
    expect(ajeno).toBeNull();
    const propio = await ejecutarConAlcance(bd(), contexto, (tx) =>
      tx.usuario.findFirst({ where: { id: e.admin } }),
    );
    expect(propio?.id).toBe(e.admin);
  },
);

// ── CP-SEG-22 · Dos roles en una misma cuenta (HU-T03 #63: GET /me/matriculas) ──────────────

interface EstadoDosRoles {
  rosa: string;
  carlos: string;
  callao: string;
  supervisor: string;
  matricula: string;
  usuarios: RespuestaApi;
  misCursos: RespuestaApi;
  soloSupervisor: RespuestaApi;
}

function dosRoles(contexto: Contexto): EstadoDosRoles {
  const e = contexto.get('dosRoles') as EstadoDosRoles | undefined;
  if (e === undefined) throw new Error('El escenario no definió a Rosa Díaz.');
  return e;
}

Dado(
  exacto('Rosa Díaz con los roles supervisor (Planta Lima) y trabajador'),
  async ({ contexto }) => {
    const andina = await crearAndina();
    const lima = andina.sedes.lima;
    const callao = (
      await bd().sede.create({ data: { empresa_id: andina.empresa, nombre: 'Planta Callao' } })
    ).id;
    const conClave = (
      nombres: string,
      paterno: string,
      roles: { clave: string; sede?: string }[],
    ) =>
      crearUsuario(andina.empresa, {
        nombres,
        paterno,
        sede: lima,
        email: correoUnico(nombres.toLowerCase()),
        verificado: true,
        clave: CLAVE_E2E,
        roles,
      });
    const rosa = await conClave('Rosa', 'Díaz', [
      { clave: 'supervisor', sede: lima },
      { clave: 'trabajador' },
    ]);
    const supervisor = await conClave('Luis', 'Rojas', [{ clave: 'supervisor', sede: lima }]);
    const carlos = await crearUsuario(andina.empresa, {
      nombres: 'Carlos',
      paterno: 'Ramos',
      sede: lima,
    });
    const deCallao = await crearUsuario(andina.empresa, {
      nombres: 'Elena',
      paterno: 'Ccori',
      sede: callao,
    });
    const categoria = await crearCategoria('Seguridad');
    const curso = await crearCurso({
      titulo: 'Seguridad y Salud en el Trabajo (SST)',
      categoria: categoria.id,
      empresa: andina.empresa,
    });
    const matricula = await crearMatricula({
      empresa: andina.empresa,
      usuario: rosa,
      curso: curso.id,
      estado: 'en_curso',
      avance: 30,
    });
    // Carlos también cursa SST: Rosa no debe ver su matrícula entre sus cursos.
    await crearMatricula({
      empresa: andina.empresa,
      usuario: carlos,
      curso: curso.id,
      estado: 'en_curso',
    });
    contexto.set('dosRoles', { rosa, carlos, callao: deCallao, supervisor, matricula });
  },
);

Cuando(exacto('Consulta los usuarios de su sede'), async ({ contexto }) => {
  const e = dosRoles(contexto);
  e.usuarios = await api('GET', '/usuarios?por_pagina=100', { token: await tokenDe(e.rosa) });
});

Cuando(exacto('Consulta GET /v1/me/matriculas'), async ({ contexto }) => {
  const e = dosRoles(contexto);
  e.misCursos = await api('GET', '/me/matriculas', { token: await tokenDe(e.rosa) });
});

Cuando(
  exacto('Un supervisor sin el rol trabajador consulta GET /v1/me/matriculas'),
  async ({ contexto }) => {
    const e = dosRoles(contexto);
    e.soloSupervisor = await api('GET', '/me/matriculas', { token: await tokenDe(e.supervisor) });
  },
);

Entonces(exacto('Rosa ve a los trabajadores de Planta Lima'), ({ contexto }) => {
  const e = dosRoles(contexto);
  expect(e.usuarios.estado, JSON.stringify(e.usuarios.cuerpo)).toBe(200);
  const ids = (e.usuarios.cuerpo.datos as { id: string }[]).map((u) => u.id);
  expect(ids).toContain(e.carlos);
  expect(ids).not.toContain(e.callao);
});

Entonces(exacto('Rosa ve sus propios cursos'), ({ contexto }) => {
  const e = dosRoles(contexto);
  expect(e.misCursos.estado, JSON.stringify(e.misCursos.cuerpo)).toBe(200);
  const datos = e.misCursos.cuerpo.datos as { id: string; estado_visible: { etiqueta: string } }[];
  expect(datos.map((m) => m.id)).toEqual([e.matricula]);
  expect(datos[0]?.estado_visible.etiqueta).toBe('En curso');
});

Entonces(exacto('El supervisor sin rol trabajador recibe 403'), ({ contexto }) => {
  const e = dosRoles(contexto);
  expect(e.soloSupervisor.estado).toBe(403);
  expect(e.soloSupervisor.cuerpo).toEqual({
    error: { codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' },
  });
});
