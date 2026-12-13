/**
 * Pasos de acceso-y-seguridad.feature: CP-SEG-01 a CP-SEG-08 (HU-T01, #59). CP-SEG-09 y CP-SEG-10
 * son de #52 y siguen pendientes hasta que existan /usuarios y Calificaciones.
 *
 * Cada escenario crea sus datos en la base (DATABASE_URL) con una empresa propia y lee los
 * correos que la API guarda como JSON en CARPETA_CORREOS.
 */
import { randomInt } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { crearClientePrisma, type PrismaClient } from '@novit/db';
import { expect, type Page, type Response } from '@playwright/test';
import { CARPETA_CORREOS } from '../rutas.js';
import { Cuando, Dado, Entonces } from './bdd.js';

const URL_API = process.env.E2E_URL_API ?? 'http://localhost:4000';
const BLOQUEO = 'Demasiados intentos. Vuelve a intentar en 15 minutos.';
const GENERICO = 'Usuario o contraseña incorrectos.';

let cliente: PrismaClient | null = null;
function bd(): PrismaClient {
  cliente ??= crearClientePrisma(process.env.DATABASE_URL);
  return cliente;
}

/** Paso con el texto exacto del .feature (sin expresiones de Cucumber: el texto trae «()» y «/»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const digitos = (n: number): string => Array.from({ length: n }, () => randomInt(0, 10)).join('');

interface Cuenta {
  id: string;
  dni: string;
  email: string;
  password: string;
}

/** Lo que los pasos de un escenario se pasan entre sí. */
interface Estado {
  cuenta: Cuenta;
  llamadas: string[];
  estados: number[];
  estado: number;
  bloqueo_desde: number;
  correo: string;
  login: Record<string, unknown>;
  codigo: string;
  desafio: string;
  hash_anterior: string;
  correos_antes: number;
  mensajes: string[];
}

type Contexto = Map<string, unknown>;
function leer<K extends keyof Estado>(contexto: Contexto, clave: K): Estado[K] {
  if (!contexto.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return contexto.get(clave) as Estado[K];
}

async function crearCuenta(
  rol: 'trabajador' | 'admin_empresa',
  opciones: { dni?: string; password?: string; nombres?: string; apellido?: string } = {},
): Promise<Cuenta> {
  const sufijo = digitos(9);
  const aseguradora = await bd().aseguradora.create({
    data: {
      razon_social: 'FeSeguros S.A.',
      ruc: `20${sufijo}`,
      nombre_portal: 'Escuela de Prevención',
      dominio: `e2e-${sufijo}.prueba.pe`,
      logo_url: '/marca/feseguros-logo.png',
      color_primario: '#287DA1',
      estado: 'activa',
    },
  });
  const empresa = await bd().empresa.create({
    data: {
      aseguradora_id: aseguradora.id,
      razon_social: 'Empresa Andina S.A.C.',
      ruc: `10${digitos(9)}`,
      rubro: 'mineria',
      origen: 'manual',
      estado: 'activa',
    },
  });
  const dni = opciones.dni ?? `6${digitos(7)}`;
  const password = opciones.password ?? 'Planta2026';
  const nombres = opciones.nombres ?? 'Carlos';
  const apellido = opciones.apellido ?? 'Ramos';
  const email = `${nombres.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')}.${dni}.${digitos(4)}@andina.pe`;
  const usuario = await bd().usuario.create({
    data: {
      empresa_id: empresa.id,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres,
      apellido_paterno: apellido,
      email,
      password_hash: await hash(password),
      debe_cambiar_password: false,
      estado: 'activo',
      origen: 'manual',
    },
  });
  const r = await bd().rol.findUniqueOrThrow({ where: { clave: rol } });
  await bd().usuarioRol.create({ data: { usuario_id: usuario.id, rol_id: r.id } });
  return { id: usuario.id, dni, email, password };
}

/** Correos guardados por la API para `email`, del más antiguo al más reciente. */
async function correosDe(email: string): Promise<{ asunto: string; texto: string }[]> {
  const archivos = await readdir(CARPETA_CORREOS).catch(() => [] as string[]);
  const mensajes = await Promise.all(
    archivos
      .filter((a) => a.endsWith('.json'))
      .map(async (a) => {
        const datos = JSON.parse(await readFile(join(CARPETA_CORREOS, a), 'utf8')) as {
          fecha: string;
          para: string[];
          asunto: string;
          texto?: string;
        };
        return datos;
      }),
  );
  return mensajes
    .filter((m) => m.para.includes(email))
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((m) => ({ asunto: m.asunto, texto: m.texto ?? '' }));
}

async function ultimoCodigo(email: string, cantidadMinima = 1): Promise<string> {
  let codigo: string | undefined;
  await expect
    .poll(async () => {
      const lista = await correosDe(email);
      codigo = lista.at(-1)?.texto.match(/\b(\d{6})\b/)?.[1];
      return lista.length >= cantidadMinima && codigo !== undefined;
    })
    .toBe(true);
  return codigo ?? '';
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
  contexto.set('codigo', await ultimoCodigo(cuenta.email));
}

// ── CP-SEG-01 ────────────────────────────────────────────────────────────────

Dado(
  /^un trabajador activo con DNI (\d{8}) y contraseña «(.+)»$/,
  async ({ contexto }, capturado: string | number, password: string) => {
    const dni = String(capturado);
    // El DNI del caso es fijo: las cuentas de ejecuciones anteriores se dan de baja para que el
    // login no muestre el selector de empresa (decisión #4).
    await bd().usuario.updateMany({
      where: { nro_documento: dni, eliminado_en: null },
      data: { eliminado_en: new Date(), estado: 'inactivo' },
    });
    contexto.set('cuenta', await crearCuenta('trabajador', { dni, password }));
  },
);

Cuando(exacto('Abre el login del portal FeSeguros'), async ({ page }) => {
  await page.goto('/ingresar');
  await expect(page.getByRole('img', { name: 'FeSeguros' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bienvenido de nuevo' })).toBeVisible();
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
    expect(usuario.ultimo_acceso).not.toBeNull();
    const auditoria = await bd().registroAuditoria.count({
      where: { usuario_id: cuenta.id, accion: 'login', entidad: 'usuario' },
    });
    expect(auditoria).toBe(1);
  },
);

// ── CP-SEG-02 ────────────────────────────────────────────────────────────────

Dado(exacto('el login abierto'), { tags: '@CP-SEG-02' }, async ({ page, contexto }) => {
  const llamadas: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(`${URL_API}/v1/auth/`)) llamadas.push(r.url());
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

Entonces(
  exacto('El tiempo de respuesta es similar en ambos casos'),
  async ({ request, contexto }) => {
    const medir = async (identificador: string) => {
      const tiempos: number[] = [];
      for (let i = 0; i < 3; i++) {
        const inicio = performance.now();
        const r = await request.post(`${URL_API}/v1/auth/login`, {
          data: { identificador, clave: 'Errada2026' },
        });
        tiempos.push(performance.now() - inicio);
        expect(r.status()).toBe(401);
      }
      return tiempos.sort((a, b) => a - b)[1] ?? 0;
    };
    const inexistente = await medir(leer(contexto, 'correo'));
    const errada = await medir(leer(contexto, 'cuenta').email);
    // Las dos verifican un hash argon2id: ninguna tarda una fracción de la otra.
    expect(Math.min(inexistente, errada) / Math.max(inexistente, errada)).toBeGreaterThan(0.25);
  },
);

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
  contexto.set('codigo', await ultimoCodigo(leer(contexto, 'cuenta').email));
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
  await page.getByRole('button', { name: 'Cerrar sesión' }).first().click();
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
