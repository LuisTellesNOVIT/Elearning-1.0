/**
 * Pasos de organizacion-y-empresas.feature: CP-ORG-03 (RN-ORG-03; #143, hallazgo A3) y, al final,
 * los de HU-A13 · Personalización (#83).
 *
 * En la etapa 0 la empresa se suspende y se reactiva con datos de prueba: la pantalla para hacerlo
 * es de HU-S01 (etapa 4, CP-ORG-11), como dice la nota del caso. El escenario crea su propia
 * «Empresa Andina S.A.C.» con un trabajador de DNI 45392423 (el dato del caso) y una clave propia;
 * se turna con CP-SEG-01 y CP-SEG-19, que usan el mismo DNI.
 *
 * «Envío de mensajes»: en la etapa 0 los únicos mensajes a los usuarios de una empresa son el
 * enlace de recuperación, el código 2FA y la invitación (decisión #3, solo correo). El paso pide
 * los dos primeros para el trabajador y la admin de la empresa suspendida; ninguno debe salir.
 */
import { expect, type Page } from '@playwright/test';
import {
  api,
  bd,
  codigoTotp,
  correosDe,
  crearCuenta,
  crearEmpresa,
  type Cuenta,
  digitos,
  DNI_NORMA,
  iniciarSesionEnNavegador,
  type RespuestaApi,
  tokenDe,
} from '../datos-acceso.js';
import { type Andina, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  abrirPersonalizacion,
  elegirLogo,
  guardarCambios,
  pngReal,
} from '../datos-personalizacion.js';
import { crearEmpresaConEnlace } from '../datos-activacion.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

const SUSPENDIDA = 'Tu empresa no tiene acceso activo. Contacta a tu administrador.';

/** Paso con el texto exacto del .feature (el texto trae «.», «=» y «»»). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

interface Ingreso {
  estado: number;
  cuerpo: Record<string, unknown>;
  alerta: string | null;
  url: string;
}

interface Estado {
  empresa: string;
  trabajador: Cuenta;
  admin: Cuenta;
  datos_antes: Record<string, unknown>;
  ingreso_suspendida: Ingreso;
  ingreso_reactivada: Ingreso;
  superadmin: RespuestaApi;
  mensajes: { estados: number[]; correos: number };
}

type Contexto = Map<string, unknown>;
function leer<K extends keyof Estado>(contexto: Contexto, clave: K): Estado[K] {
  if (!contexto.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return contexto.get(clave) as Estado[K];
}

/** Datos del trabajador que la suspensión no debe tocar. */
async function datosDe(usuarioId: string): Promise<Record<string, unknown>> {
  const u = await bd().usuario.findUniqueOrThrow({
    where: { id: usuarioId },
    include: { roles: { include: { rol: { select: { clave: true } } } } },
  });
  return {
    empresa_id: u.empresa_id,
    nro_documento: u.nro_documento,
    nombres: u.nombres,
    apellido_paterno: u.apellido_paterno,
    email: u.email,
    password_hash: u.password_hash,
    eliminado_en: u.eliminado_en,
    roles: u.roles.map((r) => r.rol.clave),
  };
}

/** Ingresa por la pantalla de login con DNI y clave; devuelve lo que respondió y mostró. */
async function ingresarPorPantalla(page: Page, cuenta: Cuenta): Promise<Ingreso> {
  await page.goto('/ingresar');
  await page.getByLabel('Correo o DNI').fill(cuenta.dni);
  await page.getByLabel('Contraseña o PIN').fill(cuenta.password);
  const respuesta = page.waitForResponse((r) => r.url().endsWith('/v1/auth/login'));
  await page.getByRole('button', { name: 'Ingresar' }).click();
  const r = await respuesta;
  const cuerpo = (await r.json()) as Record<string, unknown>;
  let alerta: string | null = null;
  if (!r.ok()) {
    const caja = page.locator('.fs-alerta[role="alert"]');
    await expect(caja).toBeVisible();
    alerta = (await caja.textContent())?.trim() ?? null;
  } else {
    await expect(page).toHaveURL(/\/inicio$/);
  }
  return { estado: r.status(), cuerpo, alerta, url: page.url() };
}

Dado(
  exacto('Empresa Andina con empresa.estado = suspendida y un trabajador activo'),
  async ({ contexto, bloquear }) => {
    // CP-SEG-01 y CP-SEG-19 usan el mismo DNI: los casos se turnan.
    await bloquear(`dni-${DNI_NORMA}`);
    const empresa = await crearEmpresa('Empresa Andina S.A.C.');
    const trabajador = await crearCuenta('trabajador', {
      empresa_id: empresa,
      dni: DNI_NORMA,
      // Clave propia: solo esta cuenta coincide, aunque la semilla tenga otra Norma Quispe.
      password: `Andina${digitos(6)}`,
      nombres: 'Norma',
      apellido: 'Quispe',
    });
    const admin = await crearCuenta('admin_empresa', {
      empresa_id: empresa,
      nombres: 'María',
      apellido: 'Fuentes',
    });
    await bd().empresa.update({ where: { id: empresa }, data: { estado: 'suspendida' } });
    contexto.set('empresa', empresa);
    contexto.set('trabajador', trabajador);
    contexto.set('admin', admin);
    contexto.set('datos_antes', await datosDe(trabajador.id));
  },
);

Cuando(
  exacto('El trabajador ingresa con sus credenciales correctas'),
  async ({ page, contexto }) => {
    contexto.set(
      'ingreso_suspendida',
      await ingresarPorPantalla(page, leer(contexto, 'trabajador')),
    );
  },
);

Cuando(exacto('Un superadmin ingresa con sus credenciales y su 2FA'), async ({ contexto }) => {
  const sa = await crearCuenta('superadmin', { nombres: 'Soporte', apellido: 'NOVIT' });
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: sa.email, clave: sa.password },
  });
  expect(login.estado).toBe(200);
  expect(login.cuerpo).toMatchObject({ requiere_2fa: true, canal: 'app' });
  // Primer ingreso: registra la app autenticadora con el QR y escribe su código (decisión #7).
  const registro = login.cuerpo.registro_app as { secreto: string };
  contexto.set(
    'superadmin',
    await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: login.cuerpo.desafio_id, codigo: codigoTotp(registro.secreto) },
    }),
  );
});

Cuando(
  exacto('Se ejecuta un envío de mensajes para usuarios de Empresa Andina'),
  async ({ contexto }) => {
    const trabajador = leer(contexto, 'trabajador');
    const admin = leer(contexto, 'admin');
    const recuperar = async (correo: string) =>
      (await api('POST', '/auth/recuperar', { cuerpo: { correo } })).estado;
    const estados = [
      // Enlace de recuperación (RN-SEG-14): responde 202 igual, pero no debe salir.
      await recuperar(trabajador.email),
      await recuperar(admin.email),
      // Código 2FA de la admin (RN-SEG-04): su login responde 403 antes de emitirlo.
      (
        await api('POST', '/auth/login', {
          cuerpo: { identificador: admin.email, clave: admin.password },
        })
      ).estado,
    ];
    // El correo de recuperación se encola (#143, B6): se da tiempo a que salga, si saliera.
    await new Promise((r) => setTimeout(r, 1_500));
    const correos =
      (await correosDe(trabajador.email)).length + (await correosDe(admin.email)).length;
    contexto.set('mensajes', { estados, correos });
  },
);

Cuando(
  exacto('Se reactiva la empresa y el trabajador vuelve a ingresar'),
  async ({ page, contexto }) => {
    await bd().empresa.update({
      where: { id: leer(contexto, 'empresa') },
      data: { estado: 'activa' },
    });
    contexto.set(
      'ingreso_reactivada',
      await ingresarPorPantalla(page, leer(contexto, 'trabajador')),
    );
  },
);

Entonces(exacto(`El trabajador recibe 403 «${SUSPENDIDA}»`), ({ contexto }) => {
  const ingreso = leer(contexto, 'ingreso_suspendida');
  expect(ingreso.estado).toBe(403);
  expect(ingreso.cuerpo).toEqual({ error: { codigo: 'SIN_PERMISO', mensaje: SUSPENDIDA } });
  expect(ingreso.alerta).toBe(SUSPENDIDA);
});

Entonces(exacto('El superadmin ingresa'), ({ contexto }) => {
  const r = leer(contexto, 'superadmin');
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  expect(r.cuerpo).toMatchObject({ portal: 'consola', token_type: 'Bearer' });
});

Entonces(exacto('No sale ningún mensaje a los usuarios de la empresa'), ({ contexto }) => {
  const { estados, correos } = leer(contexto, 'mensajes');
  expect(estados).toEqual([202, 202, 403]);
  expect(correos).toBe(0);
});

Entonces(
  exacto('Al reactivarla, el trabajador ingresa y sus datos siguen completos'),
  async ({ contexto }) => {
    const ingreso = leer(contexto, 'ingreso_reactivada');
    expect(ingreso.estado).toBe(200);
    expect(ingreso.url).toMatch(/\/inicio$/);
    expect(ingreso.cuerpo).toMatchObject({ portal: 'trabajador' });
    const trabajador = leer(contexto, 'trabajador');
    expect(await datosDe(trabajador.id)).toEqual(leer(contexto, 'datos_antes'));
    // Deja el DNI de la semilla como estaba para CP-SEG-01 y CP-SEG-19.
    await bd().usuario.update({
      where: { id: trabajador.id },
      data: { eliminado_en: new Date(), estado: 'inactivo' },
    });
  },
);

// ── HU-A13 · Personalización (#83): CP-ORG-07, CP-ORG-08, CP-ORG-09 y CP-ORG-14 ─────────────────
// RN-ORG-06 y RN-ORG-07 con los textos de P-141 (#269). CP-ORG-13 lo activó HU-T14 (#77) con la
// activación por DNI (abajo); pruebas/personalizacion.spec.ts lo repite en 360 px.

const NOTA = 'Nota mínima aprobatoria';
const VIGENCIA = 'Vigencia del certificado (meses)';
const ALERTA = 'Días de alerta antes del vencimiento';

interface Parametros {
  nota_minima: number;
  vigencia_certificado_meses: number;
  alerta_vencimiento_dias: number;
  nombre_portal: string | null;
  logo_url: string | null;
}

interface Guardado {
  campo: string;
  valor: string;
  estado: number;
  error: string | null;
  despues: Parametros;
}

interface Personalizacion {
  andina: Andina;
  inicial: Parametros;
  fuera: Guardado[];
  limites: Guardado[];
  nombreSinNombre: string;
  sesenta: string;
  guardaSesenta: number;
  marcaSesenta: { titulo: string; subtitulo: string; tituloArriba: boolean };
  maxlength: string | null;
  sesentaYUno: RespuestaApi;
  logoEstado: number;
  logoGuardado: number;
  rechazos: { estado: number; error: string; logo: string | null }[];
  controles: { colores: number; tipografia: number; archivos: number; feseguros: number };
  aseguradoraAntes: unknown;
  color: RespuestaApi;
}

const per = (mundo: Mundo): Partial<Personalizacion> => {
  mundo.personalizacion ??= {};
  return mundo.personalizacion as Partial<Personalizacion>;
};
function dato<K extends keyof Personalizacion>(mundo: Mundo, clave: K): Personalizacion[K] {
  const valor = per(mundo)[clave];
  if (valor === undefined) throw new Error(`El escenario no definió «${clave}».`);
  return valor;
}

async function parametros(empresa: string): Promise<Parametros> {
  const e = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
  return {
    nota_minima: Number(e.nota_minima),
    vigencia_certificado_meses: e.vigencia_certificado_meses,
    alerta_vencimiento_dias: e.alerta_vencimiento_dias,
    nombre_portal: e.nombre_portal,
    logo_url: e.logo_url,
  };
}

/** Mensaje de error que la pantalla muestra bajo un campo, o null. */
async function errorDe(page: Page, etiqueta: string): Promise<string | null> {
  const campo = page.getByLabel(etiqueta);
  const ids = ((await campo.getAttribute('aria-describedby')) ?? '').split(' ').filter(Boolean);
  for (const id of ids) {
    const nodo = page.locator(`[id="${id}"].fs-campo__error`);
    if ((await nodo.count()) > 0) return (await nodo.textContent())?.trim() ?? null;
  }
  return null;
}

/** Escribe los tres parámetros y guarda; devuelve lo que respondió y mostró la pantalla. */
async function guardarParametros(
  page: Page,
  mundo: Mundo,
  valores: { nota: string; vigencia: string; alerta: string },
  campo: string,
): Promise<Guardado> {
  await page.getByLabel(NOTA).fill(valores.nota);
  await page.getByLabel(VIGENCIA).fill(valores.vigencia);
  await page.getByLabel(ALERTA).fill(valores.alerta);
  const estado = await guardarCambios(page);
  const valor =
    campo === NOTA ? valores.nota : campo === VIGENCIA ? valores.vigencia : valores.alerta;
  return {
    campo,
    valor,
    estado,
    error: await errorDe(page, campo),
    despues: await parametros(dato(mundo, 'andina').empresa),
  };
}

/** Los valores válidos de la empresa, como texto, para dejar los otros campos bien. */
const validos = (p: Parametros) => ({
  nota: p.nota_minima.toFixed(1),
  vigencia: String(p.vigencia_certificado_meses),
  alerta: String(p.alerta_vencimiento_dias),
});

async function abrirComoMaria(page: Page, mundo: Mundo): Promise<void> {
  const andina = await crearAndina();
  per(mundo).andina = andina;
  per(mundo).inicial = await parametros(andina.empresa);
  await iniciarSesionEnNavegador(page, andina.maria);
  await abrirPersonalizacion(page);
}

Dado('la pantalla Personalización de Empresa Andina', async ({ page, mundo }) => {
  await abrirComoMaria(page, mundo);
});

Cuando('Guarda una nota mínima de 10.9 y luego de 20.1', async ({ page, mundo }) => {
  const base = validos(dato(mundo, 'inicial'));
  const fuera = (per(mundo).fuera ??= []);
  for (const nota of ['10.9', '20.1']) {
    fuera.push(await guardarParametros(page, mundo, { ...base, nota }, NOTA));
  }
});

Cuando('Guarda una vigencia de 5 y luego de 37 meses', async ({ page, mundo }) => {
  const base = validos(dato(mundo, 'inicial'));
  const fuera = (per(mundo).fuera ??= []);
  for (const vigencia of ['5', '37']) {
    fuera.push(await guardarParametros(page, mundo, { ...base, vigencia }, VIGENCIA));
  }
});

Cuando('Guarda una alerta de 6 y luego de 91 días', async ({ page, mundo }) => {
  const base = validos(dato(mundo, 'inicial'));
  const fuera = (per(mundo).fuera ??= []);
  for (const alerta of ['6', '91']) {
    fuera.push(await guardarParametros(page, mundo, { ...base, alerta }, ALERTA));
  }
});

Cuando('Guarda los límites: 11.0 y 20.0, 6 y 36, 7 y 90', async ({ page, mundo }) => {
  per(mundo).limites = [
    await guardarParametros(page, mundo, { nota: '11.0', vigencia: '6', alerta: '7' }, NOTA),
    await guardarParametros(page, mundo, { nota: '20.0', vigencia: '36', alerta: '90' }, NOTA),
  ];
});

Entonces('Los valores fuera de rango responden 422 y no cambian nada', ({ mundo }) => {
  const mensajes: Record<string, string> = {
    [NOTA]: 'La nota mínima debe estar entre 11.0 y 20.0, con un decimal como máximo.',
    [VIGENCIA]: 'La vigencia del certificado debe ser de 6 a 36 meses.',
    [ALERTA]: 'Los días de alerta deben ser de 7 a 90.',
  };
  const fuera = dato(mundo, 'fuera');
  expect(fuera).toHaveLength(6);
  for (const g of fuera) {
    expect(g.estado, `${g.campo} = ${g.valor}`).toBe(422);
    expect(g.error, `${g.campo} = ${g.valor}`).toBe(mensajes[g.campo]);
    expect(g.despues).toEqual(dato(mundo, 'inicial'));
  }
});

Entonces('Los valores límite se guardan', ({ mundo }) => {
  const [minimos, maximos] = dato(mundo, 'limites');
  expect(minimos).toMatchObject({ estado: 200, error: null });
  expect(minimos?.despues).toMatchObject({
    nota_minima: 11,
    vigencia_certificado_meses: 6,
    alerta_vencimiento_dias: 7,
  });
  expect(maximos).toMatchObject({ estado: 200, error: null });
  expect(maximos?.despues).toMatchObject({
    nota_minima: 20,
    vigencia_certificado_meses: 36,
    alerta_vencimiento_dias: 90,
  });
});

// ── CP-ORG-08 ────────────────────────────────────────────────────────────────

Dado('Empresa Andina en el portal de FeSeguros', async ({ page, mundo }) => {
  await abrirComoMaria(page, mundo);
});

Cuando('Sube el logo de la empresa', async ({ page, mundo }) => {
  per(mundo).logoEstado = await elegirLogo(page, {
    name: 'logo-andina.png',
    mimeType: 'image/png',
    buffer: pngReal(300, 120),
  });
  per(mundo).logoGuardado = await guardarCambios(page);
});

Cuando(
  'Busca en Personalización dónde cambiar colores o el logo de FeSeguros',
  async ({ page, mundo }) => {
    const contenido = page.locator('#contenido');
    per(mundo).controles = {
      colores:
        (await contenido.locator('input[type="color"]').count()) +
        (await contenido.getByLabel(/color/i).count()),
      tipografia: await contenido.getByLabel(/tipograf/i).count(),
      // Solo el logo de la empresa se puede elegir.
      archivos: await contenido.locator('input[type="file"]').count(),
      feseguros: await contenido.getByRole('button', { name: /FeSeguros/i }).count(),
    };
  },
);

Cuando(exacto('Envía a PATCH /v1/empresas/{id} un color distinto'), async ({ mundo }) => {
  const andina = dato(mundo, 'andina');
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
  });
  per(mundo).aseguradoraAntes = await bd().aseguradora.findUniqueOrThrow({
    where: { id: aseguradora_id },
  });
  per(mundo).color = await api('PATCH', `/empresas/${andina.empresa}`, {
    token: await tokenDe(andina.maria),
    cuerpo: { color_primario: '#C03840' },
  });
});

Entonces('El logo de la empresa aparece junto al de FeSeguros', async ({ page, mundo }) => {
  expect(dato(mundo, 'logoEstado')).toBe(200);
  expect(dato(mundo, 'logoGuardado')).toBe(200);
  // T-100 (#489, P-187 #491): va en el cuadro de la ficha, bajo el logo de FeSeguros y más pequeño.
  const empresa = await logoEnLaFicha(page, 'Logo de Empresa Andina S.A.C.');
  await expect
    .poll(() => empresa.evaluate((i) => (i as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
});

Entonces('La pantalla no ofrece esos cambios', async ({ page, mundo }) => {
  expect(dato(mundo, 'controles')).toEqual({
    colores: 0,
    tipografia: 0,
    archivos: 1,
    feseguros: 0,
  });
  await expect(page.getByText(/los define FeSeguros y no se cambian desde aquí/)).toBeVisible();
});

Entonces('El color y el logo de FeSeguros no cambian', async ({ page, mundo }) => {
  const color = dato(mundo, 'color');
  expect(color.estado).toBe(422);
  expect(color.cuerpo.error).toMatchObject({
    codigo: 'VALIDACION',
    fields: [
      expect.objectContaining({
        campo: 'color_primario',
        mensaje: 'Este campo no está permitido.',
      }),
    ],
  });
  const antes = dato(mundo, 'aseguradoraAntes') as { id: string };
  expect(await bd().aseguradora.findUniqueOrThrow({ where: { id: antes.id } })).toEqual(antes);
  // El logo de FeSeguros en su copia para pantalla (bug #400); el original es el de los PDF. Desde
  // la renovación visual (T-92 #470) el menú lateral va en azul noche y usa la copia blanca.
  await expect(page.locator('.fs-marca img.fs-logo').first()).toHaveAttribute(
    'src',
    '/marca/feseguros-logo-blanco-pantalla.png',
  );
});

// ── CP-ORG-09 ────────────────────────────────────────────────────────────────

const marcaDelMenu = async (page: Page) => {
  const marca = page.locator('.fs-marca').first();
  const titulo = marca.locator('.fs-marca__titulo');
  const subtitulo = marca.locator('.fs-marca__subtitulo');
  await expect(subtitulo).toBeVisible();
  const [cajaT, cajaS] = [await titulo.boundingBox(), await subtitulo.boundingBox()];
  return {
    titulo: (await titulo.textContent())?.trim() ?? '',
    subtitulo: (await subtitulo.textContent())?.trim() ?? '',
    tituloArriba: cajaT !== null && cajaS !== null && cajaT.y < cajaS.y,
  };
};

Dado(
  'la pantalla Personalización de Empresa Andina, sin nombre de portal',
  async ({ page, mundo }) => {
    await abrirComoMaria(page, mundo);
    expect(dato(mundo, 'inicial').nombre_portal).toBeNull();
  },
);

Cuando('Abre el portal', async ({ page, mundo }) => {
  await page.goto('/admin/tablero');
  per(mundo).nombreSinNombre = (await marcaDelMenu(page)).titulo;
  await abrirPersonalizacion(page);
});

Cuando('Guarda un nombre de 60 caracteres', async ({ page, mundo }) => {
  const sesenta = 'Escuela de Prevención de Empresa Andina · Planta Lima y Callao'.slice(0, 60);
  per(mundo).sesenta = sesenta;
  await page.getByLabel('Nombre visible del portal').fill(sesenta);
  per(mundo).guardaSesenta = await guardarCambios(page);
  await page.goto('/admin/tablero');
  per(mundo).marcaSesenta = await marcaDelMenu(page);
});

Cuando('Intenta guardar uno de 61', async ({ page, mundo }) => {
  await abrirPersonalizacion(page);
  // La pantalla no deja escribir más de 60; la API lo rechaza igual (RN-ORG-07).
  per(mundo).maxlength = await page
    .getByLabel('Nombre visible del portal')
    .getAttribute('maxlength');
  const andina = dato(mundo, 'andina');
  per(mundo).sesentaYUno = await api('PATCH', `/empresas/${andina.empresa}`, {
    token: await tokenDe(andina.maria),
    cuerpo: { nombre_portal: `${dato(mundo, 'sesenta')}x` },
  });
});

Entonces('Sin nombre se ve la razón social', ({ mundo }) => {
  expect(dato(mundo, 'nombreSinNombre')).toBe('Empresa Andina S.A.C.');
});

Entonces(
  exacto(
    'El de 60 se muestra en negrita en la ficha del menú lateral, sobre «Escuela de Prevención»',
  ),
  ({ mundo }) => {
    expect(dato(mundo, 'guardaSesenta')).toBe(200);
    // T-100 (#489, muestra aprobada; P-187 #491): el nombre visible va en negrita en la ficha del
    // menú y «Escuela de Prevención» debajo, como texto de apoyo.
    expect(dato(mundo, 'marcaSesenta')).toEqual({
      titulo: dato(mundo, 'sesenta'),
      subtitulo: 'Escuela de Prevención',
      tituloArriba: true,
    });
  },
);

Entonces('El de 61 responde 422', async ({ mundo }) => {
  expect(dato(mundo, 'maxlength')).toBe('60');
  const r = dato(mundo, 'sesentaYUno');
  expect(r.estado).toBe(422);
  expect(r.cuerpo.error).toMatchObject({
    fields: [{ campo: 'nombre_portal', codigo: 'RN-ORG-07', mensaje: 'Usa hasta 60 caracteres.' }],
  });
  expect((await parametros(dato(mundo, 'andina').empresa)).nombre_portal).toBe(
    dato(mundo, 'sesenta'),
  );
});

// ── CP-ORG-14 ────────────────────────────────────────────────────────────────

interface Quienes {
  andina: Andina;
  otra: string;
  supervisor: string;
  trabajador: string;
  feseguros: string;
  respuestas: Record<string, RespuestaApi>;
}
const quienes = (mundo: Mundo): Quienes => {
  if (mundo.quienes === undefined) throw new Error('El escenario no definió las cuentas.');
  return mundo.quienes as Quienes;
};

Dado('Empresa Andina y otra empresa de FeSeguros', { tags: '@CP-ORG-14' }, async ({ mundo }) => {
  const andina = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
  });
  const otra = (
    await bd().empresa.create({
      data: {
        aseguradora_id,
        razon_social: 'Constructora Arequipa S.A.',
        ruc: `20${digitos(9)}`,
        rubro: 'construccion',
        origen: 'manual',
        estado: 'activa',
      },
    })
  ).id;
  const cuenta = (nombres: string, paterno: string, roles: { clave: string; sede?: string }[]) =>
    crearUsuario(andina.empresa, {
      nombres,
      paterno,
      sede: andina.sedes.lima,
      email: correoUnico(nombres.toLowerCase()),
      verificado: true,
      clave: CLAVE_E2E,
      roles,
    });
  const supervisor = await cuenta('Pedro', 'Salazar', [
    { clave: 'supervisor', sede: andina.sedes.lima },
  ]);
  const trabajador = await cuenta('Rosa', 'Quispe', [{ clave: 'trabajador' }]);
  // Admin de FeSeguros: cuenta de la aseguradora, sin empresa (decisión #58).
  const feseguros = await cuenta('Ana', 'Torres', [{ clave: 'admin_aseguradora' }]);
  await bd().usuario.update({
    where: { id: feseguros },
    data: { empresa_id: null, sede_id: null, aseguradora_id },
  });
  mundo.quienes = { andina, otra, supervisor, trabajador, feseguros, respuestas: {} };
});

Cuando(
  exacto('Un supervisor y un trabajador de Andina envían PATCH /v1/empresas/{id} de Andina'),
  async ({ mundo }) => {
    const q = quienes(mundo);
    for (const [quien, id] of [
      ['supervisor', q.supervisor],
      ['trabajador', q.trabajador],
    ] as const) {
      q.respuestas[quien] = await api('PATCH', `/empresas/${q.andina.empresa}`, {
        token: await tokenDe(id),
        cuerpo: { nota_minima: 12.0 },
      });
    }
  },
);

Cuando(
  exacto('María (admin de Andina) envía PATCH /v1/empresas/{id} de la otra empresa'),
  async ({ mundo }) => {
    const q = quienes(mundo);
    q.respuestas.maria = await api('PATCH', `/empresas/${q.otra}`, {
      token: await tokenDe(q.andina.maria),
      cuerpo: { nota_minima: 12.0 },
    });
  },
);

Cuando('Un admin de FeSeguros cambia la nota mínima de Andina a 15.0', async ({ mundo }) => {
  const q = quienes(mundo);
  q.respuestas.feseguros = await api('PATCH', `/empresas/${q.andina.empresa}`, {
    token: await tokenDe(q.feseguros),
    cuerpo: { nota_minima: 15.0 },
  });
});

Entonces('El supervisor y el trabajador reciben 403 SIN_PERMISO', async ({ mundo }) => {
  // El mismo paso cierra CP-RUT-11 (rutas.ts, HU-A07 #80): sus llamadas quedan en
  // mundo.sinPermiso.
  const otras = mundo.sinPermiso as
    { estado: number; cuerpo: Record<string, unknown> }[] | undefined;
  if (otras !== undefined) {
    expect(otras).toHaveLength(2);
    for (const r of otras) {
      expect(r.estado).toBe(403);
      expect(r.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
    }
    return;
  }
  const q = quienes(mundo);
  for (const quien of ['supervisor', 'trabajador']) {
    expect(q.respuestas[quien]?.estado, quien).toBe(403);
    expect(q.respuestas[quien]?.cuerpo.error).toMatchObject({ codigo: 'SIN_PERMISO' });
  }
  expect((await parametros(q.andina.empresa)).nota_minima).not.toBe(12);
});

Entonces('María recibe 404 NO_ENCONTRADO', async ({ mundo }) => {
  const q = quienes(mundo);
  expect(q.respuestas.maria?.estado).toBe(404);
  expect(q.respuestas.maria?.cuerpo.error).toMatchObject({ codigo: 'NO_ENCONTRADO' });
  expect((await parametros(q.otra)).nota_minima).toBe(14);
});

Entonces(
  'El cambio del admin de FeSeguros se guarda y queda en la auditoría',
  async ({ mundo }) => {
    const q = quienes(mundo);
    expect(q.respuestas.feseguros?.estado, JSON.stringify(q.respuestas.feseguros?.cuerpo)).toBe(
      200,
    );
    expect(q.respuestas.feseguros?.cuerpo).toMatchObject({ nota_minima: 15 });
    expect((await parametros(q.andina.empresa)).nota_minima).toBe(15);
    const registro = await bd().registroAuditoria.findFirst({
      where: {
        accion: 'empresa.configurar',
        entidad_id: q.andina.empresa,
        usuario_id: q.feseguros,
      },
    });
    expect(registro).toMatchObject({
      empresa_id: q.andina.empresa,
      entidad: 'empresa',
      antes: { nota_minima: 14 },
      despues: { nota_minima: 15 },
    });
  },
);

// ── CP-ORG-13 (HU-A13 #83 y HU-T14 #77, P-141 #269) ──────────────────────────

const errorDelLogo = (page: Page) => page.locator('.fs-campo__error[role="alert"]');

Cuando(
  'Sube un SVG, un PNG de 1.2 MB, un PNG de 40 × 40 px y un archivo .png que en realidad es un PDF',
  async ({ page, mundo }) => {
    const empresa = dato(mundo, 'andina').empresa;
    const logo = async () =>
      (await bd().empresa.findUniqueOrThrow({ where: { id: empresa } })).logo_url;
    const rechazos: Personalizacion['rechazos'] = [];
    // SVG y PNG de 1.2 MB: los frena el navegador con el mismo texto de la API (422).
    const input = page.getByLabel('Logo de la empresa');
    for (const archivo of [
      {
        name: 'logo.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      },
      {
        name: 'logo.png',
        mimeType: 'image/png',
        buffer: pngReal(300, 120, Math.round(1.2 * 1024 * 1024)),
      },
    ]) {
      await input.setInputFiles(archivo);
      await expect(errorDelLogo(page)).toBeVisible();
      rechazos.push({
        estado: 422,
        error: (await errorDelLogo(page).textContent())?.trim() ?? '',
        logo: await logo(),
      });
    }
    // 40 × 40 px y un PDF con nombre .png: los rechaza la API al confirmar.
    for (const archivo of [
      { name: 'chico.png', mimeType: 'image/png', buffer: pngReal(40, 40) },
      {
        name: 'falso.png',
        mimeType: 'image/png',
        buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n'),
      },
    ]) {
      const estado = await elegirLogo(page, archivo);
      await expect(errorDelLogo(page)).toBeVisible();
      rechazos.push({
        estado,
        error: (await errorDelLogo(page).textContent())?.trim() ?? '',
        logo: await logo(),
      });
    }
    per(mundo).rechazos = rechazos;
  },
);

Cuando('Sube un PNG de 300 × 120 px y 200 KB', async ({ page, mundo }) => {
  per(mundo).logoEstado = await elegirLogo(page, {
    name: 'logo-andina.png',
    mimeType: 'image/png',
    buffer: pngReal(300, 120, 200 * 1024),
  });
  per(mundo).logoGuardado = await guardarCambios(page);
});

Entonces('Los cuatro primeros responden 422 con su mensaje y no cambian el logo', ({ mundo }) => {
  expect(dato(mundo, 'rechazos')).toEqual([
    { estado: 422, error: 'Sube un PNG, JPG o WebP.', logo: null },
    { estado: 422, error: 'El logo debe pesar hasta 1 MB.', logo: null },
    { estado: 422, error: 'El logo debe medir entre 64 y 2,000 píxeles por lado.', logo: null },
    { estado: 422, error: 'Sube un PNG, JPG o WebP.', logo: null },
  ]);
});

/** El logo de la empresa cargó y va a la derecha del de FeSeguros, más pequeño (P-117 #216). */
/**
 * T-100 (#489, P-187 #491): en el menú lateral, el logo de la empresa va en el cuadro de 32 px de la
 * ficha, bajo el logo de FeSeguros y más pequeño que él.
 */
async function logoEnLaFicha(page: Page, nombre: string) {
  const marca = page.locator('.fs-marca').filter({ visible: true }).first();
  const empresa = marca.locator('.fs-marca__cuadro').getByRole('img', { name: nombre });
  await expect(empresa).toBeVisible();
  const fe = await marca.getByRole('img', { name: 'FeSeguros' }).boundingBox();
  const propio = await empresa.boundingBox();
  expect(propio && fe && propio.y >= fe.y + fe.height - 1).toBe(true);
  expect(propio && fe && propio.height < fe.height).toBe(true);
  expect(propio && propio.width <= 32 && propio.height <= 32).toBe(true);
  return empresa;
}

async function logoJuntoAFeSeguros(page: Page, nombre: string, contenedor: string) {
  const zona = page.locator(contenedor).filter({ visible: true }).first();
  const empresa = zona.getByRole('img', { name: nombre });
  await expect(empresa).toBeVisible();
  await expect.poll(() => empresa.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(300);
  const fe = await zona.getByRole('img', { name: 'FeSeguros' }).boundingBox();
  const propio = await empresa.boundingBox();
  expect(propio && fe && propio.x >= fe.x + fe.width - 1).toBe(true);
  expect(propio && fe && propio.height <= fe.height).toBe(true);
  return empresa;
}

Entonces(
  'El último se guarda y aparece en la ficha del menú lateral, a la derecha del logo de FeSeguros en la barra superior del celular y en la activación por DNI de Andina',
  async ({ page, mundo }) => {
    expect(dato(mundo, 'logoEstado')).toBe(200);
    expect(dato(mundo, 'logoGuardado')).toBe(200);
    const andina = dato(mundo, 'andina');
    const { logo_url } = await bd().empresa.findUniqueOrThrow({ where: { id: andina.empresa } });
    expect(logo_url).toMatch(new RegExp(`^empresas/${andina.empresa}/logo/`));
    // Cabecera del portal, tras recargar con la sesión.
    await page.reload();
    await expect(page.getByLabel(NOTA)).toBeVisible();
    const enFicha = await logoEnLaFicha(page, 'Logo de Empresa Andina S.A.C.');
    await expect
      .poll(() => enFicha.evaluate((i) => (i as HTMLImageElement).naturalWidth))
      .toBe(300);
    // Barra superior del celular: a la derecha del logo de FeSeguros y más pequeño (P-187 #491).
    const tamano = page.viewportSize();
    await page.setViewportSize({ width: 360, height: 740 });
    await logoJuntoAFeSeguros(page, 'Logo de Empresa Andina S.A.C.', '.fs-marco__logo-movil');
    if (tamano) await page.setViewportSize(tamano);
    // Activación por DNI de Andina (/a/{codigo}), en otra pestaña.
    const enlace = await crearEmpresaConEnlace(andina);
    const activacion = await page.context().newPage();
    try {
      await activacion.goto(new URL(`/a/${enlace.codigo}`, page.url()).toString());
      const img = await logoJuntoAFeSeguros(activacion, 'Logo de Empresa Andina S.A.C.', 'header');
      mundo.urlsLogo = [
        (await page
          .locator('.fs-marca__cuadro')
          .filter({ visible: true })
          .first()
          .getByRole('img', { name: 'Logo de Empresa Andina S.A.C.' })
          .getAttribute('src')) ?? '',
        (await img.getAttribute('src')) ?? '',
      ];
    } finally {
      await activacion.close();
    }
  },
);

Entonces('La URL del logo es firmada y vence a los 15 minutos', ({ mundo }) => {
  const urls = mundo.urlsLogo as string[];
  expect(urls).toHaveLength(2);
  for (const url of urls) {
    const enlace = new URL(url);
    const vence = Number(enlace.searchParams.get('expira')) - Date.now() / 1000;
    expect(vence).toBeGreaterThan(14 * 60);
    expect(vence).toBeLessThanOrEqual(15 * 60 + 5);
    expect(enlace.searchParams.get('firma')).toBeTruthy();
  }
});
