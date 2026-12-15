/**
 * Pasos de activacion-por-dni.feature (HU-T14, #77): CP-ACT-03, 04, 05, 06, 07, 08, 09, 10, 20, 21,
 * 23, 25, 26, 27 y 28. Los flujos del trabajador van por la pantalla (/a/{codigo}, /a/enlace/{token});
 * los límites, tiempos y bloqueos, contra la API. Cada escenario crea su Empresa Andina con su
 * póliza vigente y su propio código de enlace (como ANDINA), y sus trabajadores.
 *
 * Siguen pendientes: CP-ACT-18 y 19 (Emifast, HU-E01 #76); 11, 13, 14, 22 y 29 a 34 (panel y
 * charlas, HU-A14 #78). CP-ACT-01, 02 y 17 están en emifast.ts; 12, 15, 24 y 35 a 37 (aseguradora,
 * HU-S05 #79), en activacion-aseguradora.ts. CP-ACT-16 se prueba en la integración de la API
 * mientras no estén la aprobación y el job del lunes.
 */
import { randomInt } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { api, correosDe, mensajeError, type RespuestaApi } from '../datos-acceso.js';
import {
  Celular,
  codigoDe,
  crearAprobado,
  crearEmpresaConEnlace,
  crearPrematriculado,
  documentoLibre,
  type EmpresaActivacion,
  enlaceAprobadoDe,
  enviosDe,
  hastaCorreo,
  hastaPin,
  PIN,
  PIN_NUEVO,
  type Trabajador,
} from '../datos-activacion.js';
import { bd, correoUnico } from '../datos.js';
import { crearCategoria, crearCurso, crearMatricula } from '../datos-cursos.js';
import { Cuando, Dado, Entonces } from './bdd.js';

/** Los escenarios que recorren la pantalla completa (5 pasos, correo y argon2) necesitan más tiempo. */
const LARGO = 60_000;

const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MODO_CHARLA =
  'Este correo ya activó 2 cuentas. Usa tu propio correo o pide a tu supervisor el modo charla.';
const PIN_TRIVIAL = 'Ese PIN es muy fácil de adivinar. Elige otro.';
const ENLACE_VENCIDO = 'Este enlace venció. Pide uno nuevo desde el QR de tu empresa.';
const REENVIO_202 =
  'Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.';

interface Estado {
  e: EmpresaActivacion;
  t: Trabajador;
  email: string;
  cel: Celular;
  desafio: string;
  curso: string;
  respuestas: RespuestaApi[];
  tiempos: number[];
  alerta: string;
  vistoMascara: boolean;
  apellidoAceptado: boolean;
  dniPorDefecto: string;
  ceCorto: string;
  login: number;
  token: string;
  tokenNuevo: string;
  pinDirecto: boolean;
  enlaceUsado: string;
  estadoAntes: { estado: string; origen: string };
  sesiones: string[];
  correosAntes: number;
  inexistente: string;
  activos: Trabajador[];
}

type Contexto = Map<string, unknown>;
function leer<K extends keyof Estado>(c: Contexto, clave: K): Estado[K] {
  if (!c.has(clave)) throw new Error(`El escenario no definió «${clave}».`);
  return c.get(clave) as Estado[K];
}
function guardar<K extends keyof Estado>(c: Contexto, clave: K, valor: Estado[K]): void {
  c.set(clave, valor);
}

// ── Pantalla ─────────────────────────────────────────────────────────────────

async function abrir(page: Page, e: EmpresaActivacion, o?: string): Promise<void> {
  await page.goto(`/a/${e.codigo}${o ? `?o=${o}` : ''}`);
  await expect(page.getByRole('heading', { name: /Activa tu cuenta/ })).toBeVisible();
}

async function buscarEnPantalla(page: Page, documento: string): Promise<void> {
  await page.getByLabel(/Número de (DNI|documento)/).fill(documento);
  await page.getByRole('button', { name: 'Continuar' }).click();
}

async function correoYCodigo(page: Page, email: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Tu correo' })).toBeVisible();
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByRole('button', { name: 'Enviarme el código' }).click();
  await expect(page.getByRole('heading', { name: 'Ingresa el código' })).toBeVisible();
  await page.getByLabel('Código de 6 dígitos').fill(await codigoDe(email));
  await page.getByRole('button', { name: 'Verificar' }).click();
}

async function crearPinEnPantalla(page: Page, pin: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Crea tu PIN' })).toBeVisible();
  await page.getByLabel('PIN de 6 dígitos').fill(pin);
  await page.getByLabel('Repite tu PIN').fill(pin);
  await page.getByLabel('Acepto la política de privacidad').check();
  await page.getByRole('button', { name: 'Activar mi cuenta' }).click();
  await expect(page.getByRole('heading', { name: '¡Listo!' })).toBeVisible();
}

// ── CP-ACT-03 · Activación completa ──────────────────────────────────────────

Dado(
  exacto('Juan pre_matriculado y el enlace /a/ANDINA?o=qr_constancia'),
  async ({ contexto, $testInfo }) => {
    $testInfo.setTimeout($testInfo.timeout + LARGO);
    const e = await crearEmpresaConEnlace();
    const t = await crearPrematriculado(e);
    const categoria = await crearCategoria('Seguridad');
    const sst = await crearCurso({
      titulo: `Seguridad y Salud en el Trabajo ${randomInt(1000, 9999)}`,
      categoria: categoria.id,
      empresa: null,
      lecciones: 1,
    });
    await bd().aseguradora.update({
      where: { id: e.aseguradora },
      data: { curso_base_id: sst.id },
    });
    await crearMatricula({
      empresa: e.empresa,
      usuario: t.id,
      curso: sst.id,
      estado: 'no_iniciado',
    });
    guardar(contexto, 'e', e);
    guardar(contexto, 't', t);
    guardar(contexto, 'curso', sst.id);
    guardar(contexto, 'email', correoUnico('juan.quispe'));
  },
);

Cuando(exacto('Abre el enlace y escribe su DNI'), async ({ page, contexto }) => {
  await abrir(page, leer(contexto, 'e'), 'qr_constancia');
  await buscarEnPantalla(page, leer(contexto, 't').documento);
});

Cuando(exacto('Confirma «Sí, soy yo»'), async ({ page, contexto }) => {
  await expect(page.getByRole('heading', { name: '¿Eres tú?' })).toBeVisible();
  const visto =
    (await page.getByText('JUAN A. Q. M.', { exact: true }).isVisible()) &&
    (await page.getByText(/Mamani|Quispe|Alberto/).count()) === 0;
  guardar(contexto, 'vistoMascara', visto);
  await page.getByRole('button', { name: 'Sí, soy yo' }).click();
});

Cuando(exacto('Escribe «mámani» como segundo apellido'), async ({ page, contexto }) => {
  await page.getByLabel('Segundo apellido').fill('mámani');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('heading', { name: 'Tu correo' })).toBeVisible();
  guardar(contexto, 'apellidoAceptado', true);
});

Cuando(
  exacto('Registra el correo juan.quispe@example.com y recibe el código por correo'),
  async ({ page, contexto }) => {
    const email = leer(contexto, 'email');
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByRole('button', { name: 'Enviarme el código' }).click();
    await expect(page.getByRole('heading', { name: 'Ingresa el código' })).toBeVisible();
    await codigoDe(email);
  },
);

Cuando(exacto('Escribe el código'), async ({ page, contexto }) => {
  await page.getByLabel('Código de 6 dígitos').fill(await codigoDe(leer(contexto, 'email')));
  await page.getByRole('button', { name: 'Verificar' }).click();
});

Cuando(exacto('Crea el PIN 274915'), async ({ page }) => {
  await crearPinEnPantalla(page, PIN);
});

Entonces(exacto('Antes de verificar solo ve «JUAN A. Q. M.»'), ({ contexto }) => {
  expect(leer(contexto, 'vistoMascara')).toBe(true);
});

Entonces(exacto('Acepta el apellido sin importar tildes ni mayúsculas'), ({ contexto }) => {
  expect(leer(contexto, 'apellidoAceptado')).toBe(true);
});

Entonces(
  exacto('La cuenta pasa a activo con correo_verificado_en y canal_origen qr_constancia'),
  async ({ contexto }) => {
    const u = await bd().usuario.findUniqueOrThrow({
      where: { id: leer(contexto, 't').id },
      include: { activacion: true },
    });
    expect(u.estado).toBe('activo');
    expect(u.email).toBe(leer(contexto, 'email'));
    expect(u.correo_verificado_en).not.toBeNull();
    expect(u.activacion?.canal_origen).toBe('qr_constancia');
  },
);

Entonces(
  exacto('Entra al curso base (SST en el piloto, decisión #16)'),
  async ({ page, contexto }) => {
    await page.getByRole('button', { name: 'Empezar mi primer curso' }).click();
    await expect(page).toHaveURL(new RegExp(`/cursos/${leer(contexto, 'curso')}$`));
  },
);

Entonces(exacto('Puede volver a ingresar con DNI + PIN'), async ({ contexto }) => {
  const r = await api('POST', '/auth/login', {
    cuerpo: { identificador: leer(contexto, 't').documento, clave: PIN },
  });
  expect(r.estado).toBe(200);
  expect(r.cuerpo.access_token).toBeTruthy();
});

// ── CP-ACT-04 y CP-ACT-05 · Identidad ────────────────────────────────────────

Dado(exacto('Juan en el paso de identidad'), async ({ contexto }) => {
  const e = await crearEmpresaConEnlace();
  const t = await crearPrematriculado(e);
  const cel = new Celular();
  const b = await cel.post(`/${e.codigo}/buscar`, {
    tipo_documento: 'dni',
    nro_documento: t.documento,
  });
  expect(b.cuerpo.resultado).toBe('encontrado');
  guardar(contexto, 'e', e);
  guardar(contexto, 't', t);
  guardar(contexto, 'cel', cel);
  guardar(contexto, 'desafio', b.cuerpo.desafio_id as string);
});

Cuando(exacto('Escribe «Mendoza» tres veces'), async ({ contexto }) => {
  const cel = leer(contexto, 'cel');
  const respuestas: RespuestaApi[] = [];
  for (let i = 0; i < 3; i++) {
    respuestas.push(
      await cel.post(`/${leer(contexto, 'desafio')}/identidad`, { segundo_apellido: 'Mendoza' }),
    );
  }
  guardar(contexto, 'respuestas', respuestas);
  guardar(contexto, 'alerta', 'activacion_alerta_identidad');
});

Entonces(exacto('Los dos primeros muestran «Te quedan N intentos»'), ({ contexto }) => {
  const [a, b] = leer(contexto, 'respuestas');
  expect(a?.estado).toBe(401);
  expect(mensajeError(a as RespuestaApi)).toBe('El apellido no coincide. Te quedan 2 intentos.');
  expect(mensajeError(b as RespuestaApi)).toBe('El apellido no coincide. Te quedan 1 intentos.');
});

Entonces(exacto('Al 3.º la activación queda bloqueada 30 min'), async ({ contexto }) => {
  const tercero = leer(contexto, 'respuestas')[2] as RespuestaApi;
  expect(tercero.estado).toBe(423);
  expect((tercero.cuerpo.error as { codigo: string }).codigo).toBe('ACTIVACION_BLOQUEADA');
  const a = await bd().activacion.findUniqueOrThrow({ where: { id: leer(contexto, 'desafio') } });
  expect(a.paso).toBe('bloqueada');
  const minutos = ((a.bloqueado_hasta?.getTime() ?? 0) - Date.now()) / 60_000;
  expect(minutos).toBeGreaterThan(29);
  expect(minutos).toBeLessThanOrEqual(30);
});

Entonces(exacto('El admin de la empresa recibe la alerta'), async ({ contexto }) => {
  const envios = await enviosDe(leer(contexto, 'e').maria, leer(contexto, 'alerta'));
  expect(envios.map((x) => x.canal)).toEqual(['correo']);
});

Dado(exacto('el paso «¿Eres tú?»'), async ({ page, contexto }) => {
  const e = await crearEmpresaConEnlace();
  const t = await crearPrematriculado(e);
  guardar(contexto, 'e', e);
  guardar(contexto, 't', t);
  await abrir(page, e);
  await buscarEnPantalla(page, t.documento);
  await expect(page.getByRole('heading', { name: '¿Eres tú?' })).toBeVisible();
});

Cuando(exacto('Pulsa «No soy yo»'), async ({ page }) => {
  await page.getByRole('button', { name: 'No soy yo' }).click();
});

Entonces(
  exacto('Se detiene la activación y se alerta al admin de la empresa'),
  async ({ page, contexto }) => {
    await expect(page.getByRole('heading', { name: 'Activación bloqueada' })).toBeVisible();
    await expect(page.getByText('Detuvimos la activación y avisamos a tu empresa.')).toBeVisible();
    const a = await bd().activacion.findUniqueOrThrow({
      where: { usuario_id: leer(contexto, 't').id },
    });
    expect(a.paso).toBe('bloqueada');
    const envios = await enviosDe(leer(contexto, 'e').maria, 'activacion_alerta_identidad');
    expect(envios.map((x) => x.canal)).toEqual(['correo']);
  },
);

// ── CP-ACT-06 · Correo en 2 cuentas ──────────────────────────────────────────

Dado(
  exacto('el correo cuadrilla.andina@example.com ya verificado en 2 cuentas'),
  async ({ contexto }) => {
    const e = await crearEmpresaConEnlace();
    const otra = await crearEmpresaConEnlace();
    const cuadrilla = correoUnico('cuadrilla.andina');
    for (const empresa of [e, otra]) {
      const t = await crearPrematriculado(empresa);
      await bd().usuario.update({
        where: { id: t.id },
        data: {
          estado: 'activo',
          email: cuadrilla,
          correo_verificado_en: new Date(),
          pin_hash: 'x',
        },
      });
    }
    guardar(contexto, 'e', e);
    guardar(contexto, 'email', cuadrilla);
  },
);

Cuando(exacto('Intenta registrarlo en una tercera'), async ({ contexto }) => {
  const e = leer(contexto, 'e');
  const t = await crearPrematriculado(e);
  const cel = new Celular();
  const d = await hastaCorreo(cel, e, t);
  guardar(contexto, 'respuestas', [
    await cel.post(`/${d}/correo`, { correo: leer(contexto, 'email') }),
  ]);
  guardar(contexto, 'alerta', 'activacion_correo_limite');
});

Entonces(exacto('409 CORREO_LIMITE con el mensaje de modo charla'), async ({ contexto }) => {
  const r = leer(contexto, 'respuestas')[0] as RespuestaApi;
  expect(r.estado).toBe(409);
  expect(r.cuerpo.error).toMatchObject({ codigo: 'CORREO_LIMITE', mensaje: MODO_CHARLA });
  expect(await correosDe(leer(contexto, 'email'))).toHaveLength(0);
});

// ── CP-ACT-07 · Código vencido y reenvíos ────────────────────────────────────

Dado(exacto('un código emitido hace 11 min'), async ({ contexto }) => {
  const e = await crearEmpresaConEnlace();
  const t = await crearPrematriculado(e);
  const cel = new Celular();
  const email = correoUnico('juan.quispe');
  const d = await hastaCorreo(cel, e, t);
  expect((await cel.post(`/${d}/correo`, { correo: email })).estado).toBe(200);
  const codigo = await codigoDe(email);
  // Emitido hace 11 minutos: venció hace 1 (RN-ACT-06, 10 minutos).
  await bd().activacion.update({
    where: { id: d },
    data: { otp_expira_en: new Date(Date.now() - 60_000) },
  });
  guardar(contexto, 'cel', cel);
  guardar(contexto, 'desafio', d);
  guardar(contexto, 'email', email);
  guardar(contexto, 'token', codigo);
  // «Escribe ese código» es el mismo texto que CP-SEG-06; su paso (acceso-y-seguridad.ts) llama a esta
  // acción cuando el escenario la deja.
  contexto.set('escribir_ese_codigo', async () => {
    const r = await cel.post(`/${d}/codigo`, { codigo });
    guardar(contexto, 'respuestas', [r]);
  });
});

Cuando(exacto('Pide 4 reenvíos en la misma hora'), async ({ contexto }) => {
  const cel = leer(contexto, 'cel');
  for (let i = 0; i < 4; i++) {
    leer(contexto, 'respuestas').push(
      await cel.post(`/${leer(contexto, 'desafio')}/correo`, { correo: leer(contexto, 'email') }),
    );
  }
});

Entonces(exacto('El código vencido se rechaza'), ({ contexto }) => {
  const r = leer(contexto, 'respuestas')[0] as RespuestaApi;
  expect(r.estado).toBe(401);
  expect(mensajeError(r)).toBe('Código incorrecto. Revisa tu correo (también Spam).');
});

Entonces(exacto('El 4.º reenvío responde 429'), ({ contexto }) => {
  const [, ...reenvios] = leer(contexto, 'respuestas');
  expect(reenvios.map((r) => r.estado)).toEqual([200, 200, 200, 429]);
  expect(mensajeError(reenvios[3] as RespuestaApi)).toBe('Ya pediste 3 códigos. Espera una hora.');
});

// ── CP-ACT-08 · PIN trivial ──────────────────────────────────────────────────

Dado(exacto('el paso PIN'), async ({ contexto }) => {
  const e = await crearEmpresaConEnlace();
  const t = await crearPrematriculado(e, { documento: '45781236' });
  const cel = new Celular();
  guardar(contexto, 't', t);
  guardar(contexto, 'cel', cel);
  guardar(contexto, 'desafio', await hastaPin(cel, e, t));
});

Cuando(
  exacto('Prueba 123456, 111111 y 578123 (contiene 4 dígitos seguidos del DNI 45781236)'),
  async ({ contexto }) => {
    const respuestas: RespuestaApi[] = [];
    for (const pin of ['123456', '111111', '578123']) {
      respuestas.push(
        await leer(contexto, 'cel').post(`/${leer(contexto, 'desafio')}/pin`, {
          pin,
          acepta_privacidad: true,
        }),
      );
    }
    guardar(contexto, 'respuestas', respuestas);
  },
);

Entonces(exacto('Los tres se rechazan con el mensaje correspondiente'), async ({ contexto }) => {
  for (const r of leer(contexto, 'respuestas')) {
    expect(r.estado).toBe(422);
    expect(mensajeError(r)).toBe(PIN_TRIVIAL);
  }
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: leer(contexto, 't').id } });
  expect(u.estado).toBe('pre_matriculado');
});

// ── CP-ACT-09 · Documento ya activo ──────────────────────────────────────────

Dado(exacto('Rosa Díaz ya activada'), async ({ contexto }) => {
  const e = await crearEmpresaConEnlace();
  const t = await crearPrematriculado(e, {
    nombres: 'Rosa Elena',
    paterno: 'Díaz',
    materno: 'Torres',
  });
  await bd().usuario.update({
    where: { id: t.id },
    data: {
      estado: 'activo',
      pin_hash: 'x',
      email: correoUnico('rosa.diaz'),
      correo_verificado_en: new Date(),
    },
  });
  guardar(contexto, 'e', e);
  guardar(contexto, 't', t);
});

Cuando(exacto('Escribe su DNI en el enlace'), async ({ page, contexto }) => {
  await abrir(page, leer(contexto, 'e'));
  await buscarEnPantalla(page, leer(contexto, 't').documento);
});

Entonces(exacto('Indica que ingrese con DNI + PIN y ofrece «Olvidé mi PIN»'), async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Ya tienes tu cuenta' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ingresar con DNI + PIN' })).toHaveAttribute(
    'href',
    '/ingresar',
  );
  await page.getByRole('link', { name: 'Olvidé mi PIN' }).click();
  await expect(page.getByRole('heading', { name: 'Olvidé mi PIN' })).toBeVisible();
});

// ── CP-ACT-10 y CP-ACT-23 · Solicitud de acceso ──────────────────────────────

async function verificarCorreoSolicitud(
  cel: Celular,
  e: EmpresaActivacion,
  documento: string,
  email: string,
): Promise<{ verificacion_id: string; codigo: string }> {
  const antes = (await correosDe(email)).length;
  const v = await cel.post(`/${e.codigo}/solicitudes/correo`, {
    tipo_documento: 'dni',
    nro_documento: documento,
    correo: email,
  });
  expect(v.estado).toBe(200);
  return {
    verificacion_id: v.cuerpo.verificacion_id as string,
    codigo: await codigoDe(email, antes + 1),
  };
}

const datosSolicitud = (
  documento: string,
  sede: string | null,
  v: { verificacion_id: string; codigo: string },
) => ({
  tipo_documento: 'dni',
  nro_documento: documento,
  nombres: 'Carla',
  apellido_paterno: 'Rojas',
  apellido_materno: 'Vega',
  cargo: 'Operario',
  ...(sede ? { sede_id: sede } : {}),
  ...v,
});

Dado(exacto('el DNI 70123456 no está en la planilla'), async ({ contexto, $testInfo }) => {
  $testInfo.setTimeout($testInfo.timeout + LARGO);
  guardar(contexto, 'e', await crearEmpresaConEnlace());
  guardar(contexto, 't', { id: '', documento: '70123456', tipo: 'dni' });
  guardar(contexto, 'email', correoUnico('carla.rojas'));
});

Cuando(exacto('Escribe su DNI'), async ({ page, contexto }) => {
  await abrir(page, leer(contexto, 'e'));
  await buscarEnPantalla(page, leer(contexto, 't').documento);
  await expect(
    page.getByRole('heading', { name: 'No te encontramos en la planilla' }),
  ).toBeVisible();
});

Cuando(
  exacto('Completa nombres, cargo, sede y correo y verifica el código (decisión #58)'),
  async ({ page, contexto }) => {
    const email = leer(contexto, 'email');
    await page.getByLabel('Nombres').fill('Carla');
    await page.getByLabel('Primer apellido').fill('Rojas');
    await page.getByLabel('Segundo apellido').fill('Vega');
    await page.getByLabel('Cargo').selectOption('Operario');
    await page.getByLabel('Sede').selectOption({ label: 'Planta Lima' });
    await page.getByLabel('Correo electrónico').fill(email);
    await page.getByRole('button', { name: 'Enviarme el código' }).click();
    await page.getByLabel(/Código enviado a/).fill(await codigoDe(email));
  },
);

Cuando(exacto('Envía la solicitud'), async ({ page }) => {
  await page.getByRole('button', { name: 'Pedir acceso' }).click();
  await expect(page.getByRole('heading', { name: 'Solicitud enviada' })).toBeVisible();
});

Cuando(exacto('Intenta enviar otra'), async ({ contexto }) => {
  const e = leer(contexto, 'e');
  const cel = new Celular();
  const v = await verificarCorreoSolicitud(cel, e, '70123456', leer(contexto, 'email'));
  guardar(contexto, 'respuestas', [
    await cel.post(`/${e.codigo}/solicitudes`, datosSolicitud('70123456', e.sede, v)),
  ]);
});

Entonces(
  exacto('Se crea una solicitud pendiente y el admin recibe un correo con aprobar/rechazar'),
  async ({ contexto }) => {
    const e = leer(contexto, 'e');
    const s = await bd().solicitudAcceso.findMany({ where: { empresa_id: e.empresa } });
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({
      estado: 'pendiente',
      nro_documento: '70123456',
      cargo: 'Operario',
    });
    const envios = await enviosDe(e.maria, 'solicitud_recibida');
    expect(envios.map((x) => x.canal)).toEqual(['correo']);
  },
);

Entonces(
  exacto('La segunda responde 409 «Ya tienes una solicitud en revisión.»'),
  ({ contexto }) => {
    const r = leer(contexto, 'respuestas')[0] as RespuestaApi;
    expect(r.estado).toBe(409);
    expect(mensajeError(r)).toBe('Ya tienes una solicitud en revisión.');
  },
);

Dado(
  exacto('el DNI 70123456 fuera de la planilla y el correo ya verificado'),
  async ({ contexto }) => {
    const e = await crearEmpresaConEnlace();
    const cel = new Celular();
    const v = await verificarCorreoSolicitud(cel, e, '70123456', correoUnico('carla.rojas'));
    guardar(contexto, 'e', e);
    guardar(contexto, 'cel', cel);
    guardar(contexto, 'token', JSON.stringify(v));
    guardar(contexto, 'respuestas', []);
  },
);

Cuando(exacto('Envía la solicitud sin elegir sede'), async ({ contexto }) => {
  const e = leer(contexto, 'e');
  const v = JSON.parse(leer(contexto, 'token')) as { verificacion_id: string; codigo: string };
  leer(contexto, 'respuestas').push(
    await leer(contexto, 'cel').post(
      `/${e.codigo}/solicitudes`,
      datosSolicitud('70123456', null, v),
    ),
  );
});

Cuando(exacto('La envía con la sede Planta Lima'), async ({ contexto }) => {
  const e = leer(contexto, 'e');
  const v = JSON.parse(leer(contexto, 'token')) as { verificacion_id: string; codigo: string };
  leer(contexto, 'respuestas').push(
    await leer(contexto, 'cel').post(
      `/${e.codigo}/solicitudes`,
      datosSolicitud('70123456', e.sede, v),
    ),
  );
});

Entonces(exacto('Sin sede responde 422 VALIDACION'), ({ contexto }) => {
  const r = leer(contexto, 'respuestas')[0] as RespuestaApi;
  expect(r.estado).toBe(422);
  const error = r.cuerpo.error as { codigo: string; fields: { campo: string }[] };
  expect(error.codigo).toBe('VALIDACION');
  expect(error.fields.map((f) => f.campo)).toContain('sede_id');
});

Entonces(exacto('Con sede se crea pendiente y guarda Planta Lima'), async ({ contexto }) => {
  const r = leer(contexto, 'respuestas')[1] as RespuestaApi;
  expect(r.estado).toBe(201);
  const s = await bd().solicitudAcceso.findUniqueOrThrow({
    where: { id: r.cuerpo.id as string },
    include: { sede: true },
  });
  expect(s.estado).toBe('pendiente');
  expect(s.sede.nombre).toBe('Planta Lima');
});

// ── CP-ACT-20 y CP-ACT-25 · Aprobado por solicitud ───────────────────────────

Dado(
  exacto('la solicitud del DNI 70123456 recién aprobada, con su correo ya verificado'),
  async ({ contexto, $testInfo }) => {
    $testInfo.setTimeout($testInfo.timeout + LARGO);
    const e = await crearEmpresaConEnlace();
    const a = await crearAprobado(e, '70123456');
    guardar(contexto, 'e', e);
    guardar(contexto, 't', a);
    guardar(contexto, 'email', a.email);
    guardar(contexto, 'token', a.token);
  },
);

Cuando(exacto('Revisa su estado'), async ({ contexto }) => {
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: leer(contexto, 't').id } });
  guardar(contexto, 'estadoAntes', { estado: u.estado, origen: u.origen });
});

Cuando(
  exacto(
    'Escribe su DNI en el QR de la empresa y pide «Reenviar enlace a mi correo» 4 veces en una hora',
  ),
  async ({ contexto }) => {
    const e = leer(contexto, 'e');
    const cel = new Celular();
    const b = await cel.post(`/${e.codigo}/buscar`, {
      tipo_documento: 'dni',
      nro_documento: '70123456',
    });
    expect(b.cuerpo.resultado).toBe('aprobado_por_solicitud');
    const respuestas: RespuestaApi[] = [];
    for (let i = 0; i < 4; i++) {
      respuestas.push(
        await cel.post(`/${e.codigo}/reenviar-enlace`, {
          tipo_documento: 'dni',
          nro_documento: '70123456',
        }),
      );
    }
    guardar(contexto, 'respuestas', respuestas);
  },
);

Cuando(exacto('Abre el último enlace y crea su PIN'), async ({ page, contexto }) => {
  const token = await enlaceAprobadoDe(leer(contexto, 'email'), 3);
  guardar(contexto, 'tokenNuevo', token);
  await page.goto(`/a/enlace/${token}`);
  await expect(page.getByRole('heading', { name: 'Crea tu PIN' })).toBeVisible();
  guardar(
    contexto,
    'pinDirecto',
    !(await page.getByLabel(/Número de (DNI|documento)/).isVisible()),
  );
  await crearPinEnPantalla(page, PIN);
});

Cuando(exacto('Vuelve a abrir ese enlace'), async ({ page, contexto }) => {
  await page.goto(`/a/enlace/${leer(contexto, 'tokenNuevo')}`);
  await expect(page.getByRole('heading', { name: 'No podemos activar tu cuenta' })).toBeVisible();
  const aviso = page.getByText(ENLACE_VENCIDO);
  await expect(aviso).toBeVisible();
  guardar(contexto, 'enlaceUsado', (await aviso.textContent()) ?? '');
});

Entonces(exacto('Está pre_matriculado, con origen solicitud'), ({ contexto }) => {
  expect(leer(contexto, 'estadoAntes')).toEqual({ estado: 'pre_matriculado', origen: 'solicitud' });
});

Entonces(exacto('La cuarta vez responde 429'), ({ contexto }) => {
  const estados = leer(contexto, 'respuestas').map((r) => r.estado);
  expect(estados).toEqual([202, 202, 202, 429]);
  expect(mensajeError(leer(contexto, 'respuestas')[3] as RespuestaApi)).toBe(
    'Ya pediste 3 enlaces. Espera una hora.',
  );
});

Entonces(
  exacto('El enlace lleva directo a crear el PIN, sin repetir los otros pasos'),
  ({ contexto }) => {
    expect(leer(contexto, 'pinDirecto')).toBe(true);
  },
);

Entonces(exacto('La cuenta pasa a activo'), async ({ contexto }) => {
  const u = await bd().usuario.findUniqueOrThrow({ where: { id: leer(contexto, 't').id } });
  expect(u.estado).toBe('activo');
  expect(u.pin_hash).not.toBeNull();
});

Entonces(exacto('El enlace usado ya no sirve'), ({ contexto }) => {
  expect(leer(contexto, 'enlaceUsado')).toContain(ENLACE_VENCIDO);
});

Dado(
  exacto(
    'la solicitud del DNI 70123456 aprobada, con su correo ya verificado y el enlace del correo de aprobación sin usar',
  ),
  async ({ contexto }) => {
    const e = await crearEmpresaConEnlace();
    const a = await crearAprobado(e, '70123456');
    guardar(contexto, 'e', e);
    guardar(contexto, 't', a);
    guardar(contexto, 'email', a.email);
    guardar(contexto, 'token', a.token);
    guardar(contexto, 'cel', new Celular());
    guardar(contexto, 'respuestas', []);
    guardar(contexto, 'tiempos', []);
    guardar(contexto, 'inexistente', documentoLibre('7', 8));
  },
);

Cuando(exacto('Escribe su DNI en el QR de la empresa'), async ({ contexto }) => {
  const b = await leer(contexto, 'cel').post(`/${leer(contexto, 'e').codigo}/buscar`, {
    tipo_documento: 'dni',
    nro_documento: '70123456',
  });
  leer(contexto, 'respuestas').push(b);
});

async function reenvio(contexto: Contexto, documento: string): Promise<void> {
  const inicio = Date.now();
  const r = await leer(contexto, 'cel').post(`/${leer(contexto, 'e').codigo}/reenviar-enlace`, {
    tipo_documento: 'dni',
    nro_documento: documento,
  });
  leer(contexto, 'tiempos').push(Date.now() - inicio);
  leer(contexto, 'respuestas').push(r);
}

Cuando(exacto('Pide «Reenviar enlace a mi correo»'), async ({ contexto }) => {
  await reenvio(contexto, '70123456');
});

Cuando(
  exacto('Pide el reenvío con un DNI que no está en la planilla ni fue aprobado'),
  async ({ contexto }) => {
    await reenvio(contexto, leer(contexto, 'inexistente'));
  },
);

Cuando(exacto('Abre el enlace del correo de aprobación'), async ({ contexto }) => {
  leer(contexto, 'respuestas').push(
    await leer(contexto, 'cel').get(`/enlace/${leer(contexto, 'token')}`),
  );
});

Cuando(exacto('Abre el enlace reenviado'), async ({ contexto }) => {
  const token = await enlaceAprobadoDe(leer(contexto, 'email'));
  guardar(contexto, 'tokenNuevo', token);
  leer(contexto, 'respuestas').push(await leer(contexto, 'cel').get(`/enlace/${token}`));
});

Entonces(
  exacto('La búsqueda responde aprobado_por_solicitud, con el nombre enmascarado y sin desafio_id'),
  ({ contexto }) => {
    expect(leer(contexto, 'respuestas')[0]?.cuerpo).toEqual({
      resultado: 'aprobado_por_solicitud',
      nombre_enmascarado: 'CARLA R. V.',
    });
  },
);

Entonces(
  exacto(
    'Los dos reenvíos responden 202 «Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.», en tiempo constante',
  ),
  ({ contexto }) => {
    const [, a, b] = leer(contexto, 'respuestas');
    expect([a?.estado, b?.estado]).toEqual([202, 202]);
    expect(a?.cuerpo).toEqual({ mensaje: REENVIO_202 });
    expect(b?.cuerpo).toEqual(a?.cuerpo);
    for (const ms of leer(contexto, 'tiempos')) expect(ms).toBeGreaterThanOrEqual(990);
  },
);

Entonces(
  exacto('Solo el DNI aprobado recibe un correo, con un enlace nuevo de 7 días'),
  async ({ contexto }) => {
    const correos = await correosDe(leer(contexto, 'email'));
    expect(correos).toHaveLength(1);
    const t = await bd().tokenAcceso.findMany({
      where: { usuario_id: leer(contexto, 't').id, anulado_en: null, usado_en: null },
    });
    expect(t).toHaveLength(1);
    const dias = ((t[0]?.expira_en.getTime() ?? 0) - Date.now()) / 86_400_000;
    expect(dias).toBeGreaterThan(6.9);
    expect(dias).toBeLessThanOrEqual(7);
    // El documento que no existe no generó ningún usuario ni enlace.
    expect(
      await bd().usuario.count({
        where: {
          nro_documento: leer(contexto, 'inexistente'),
          empresa_id: leer(contexto, 'e').empresa,
        },
      }),
    ).toBe(0);
  },
);

Entonces(
  exacto(
    'El enlace de la aprobación quedó anulado: responde 410 ENLACE_VENCIDO «Este enlace venció. Pide uno nuevo desde el QR de tu empresa.»',
  ),
  ({ contexto }) => {
    const r = leer(contexto, 'respuestas')[3] as RespuestaApi;
    expect(r.estado).toBe(410);
    expect(r.cuerpo.error).toMatchObject({ codigo: 'ENLACE_VENCIDO', mensaje: ENLACE_VENCIDO });
  },
);

Entonces(
  exacto(
    'El enlace reenviado devuelve desafio_id y el nombre enmascarado, y lleva al paso del PIN',
  ),
  async ({ page, contexto }) => {
    const r = leer(contexto, 'respuestas')[4] as RespuestaApi;
    expect(r.estado).toBe(200);
    expect(r.cuerpo).toMatchObject({ nombre_enmascarado: 'CARLA R. V.' });
    expect(typeof r.cuerpo.desafio_id).toBe('string');
    await page.goto(`/a/enlace/${leer(contexto, 'tokenNuevo')}`);
    await expect(page.getByRole('heading', { name: 'Crea tu PIN' })).toBeVisible();
  },
);

// ── CP-ACT-21 · CE o pasaporte ───────────────────────────────────────────────

Dado(exacto('un trabajador de la planilla con CE 001234567'), async ({ contexto, $testInfo }) => {
  $testInfo.setTimeout($testInfo.timeout + LARGO);
  const e = await crearEmpresaConEnlace();
  // CE numérico de 9 dígitos como 001234567, único por escenario para que el ingreso no choque.
  const t = await crearPrematriculado(e, { tipo: 'ce', documento: documentoLibre('00', 9) });
  guardar(contexto, 'e', e);
  guardar(contexto, 't', t);
  guardar(contexto, 'email', correoUnico('pedro.nahui'));
});

Cuando(exacto('Abre el QR y elige CE en el tipo de documento'), async ({ page, contexto }) => {
  await abrir(page, leer(contexto, 'e'), 'qr_constancia');
  const tipo = page.getByLabel('Tipo de documento');
  guardar(contexto, 'dniPorDefecto', await tipo.inputValue());
  await tipo.selectOption('ce');
});

Cuando(exacto('Escribe un CE de 8 caracteres y luego el correcto'), async ({ page, contexto }) => {
  await buscarEnPantalla(page, '00123456');
  const error = page.getByText('Ingresa un carné de extranjería de 9 a 12 letras o números.');
  await expect(error).toBeVisible();
  guardar(contexto, 'ceCorto', (await error.textContent()) ?? '');
  await buscarEnPantalla(page, leer(contexto, 't').documento);
  await expect(page.getByRole('heading', { name: '¿Eres tú?' })).toBeVisible();
});

Cuando(exacto('Completa la activación'), async ({ page, contexto }) => {
  await page.getByRole('button', { name: 'Sí, soy yo' }).click();
  await page.getByLabel('Segundo apellido').fill('Mamani');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await correoYCodigo(page, leer(contexto, 'email'));
  await crearPinEnPantalla(page, PIN);
});

Cuando(exacto('Ingresa con su CE y su PIN'), async ({ contexto }) => {
  const r = await api('POST', '/auth/login', {
    cuerpo: { identificador: leer(contexto, 't').documento, clave: PIN },
  });
  guardar(contexto, 'login', r.estado);
});

Entonces(exacto('DNI viene elegido por defecto'), ({ contexto }) => {
  expect(leer(contexto, 'dniPorDefecto')).toBe('dni');
});

Entonces(exacto('El CE de 8 caracteres se rechaza'), ({ contexto }) => {
  expect(leer(contexto, 'ceCorto')).toContain('carné de extranjería');
});

Entonces(exacto('Puede ingresar'), ({ contexto }) => {
  expect(leer(contexto, 'login')).toBe(200);
});

// ── CP-ACT-26 · Búsqueda sin fuga y con límite ───────────────────────────────

Dado(exacto('el enlace ANDINA'), async ({ contexto }) => {
  const e = await crearEmpresaConEnlace();
  const juan = await crearPrematriculado(e);
  const activo = await crearPrematriculado(e, {
    nombres: 'Rosa Elena',
    paterno: 'Díaz',
    materno: 'Torres',
  });
  await bd().usuario.update({
    where: { id: activo.id },
    data: { estado: 'activo', pin_hash: 'x' },
  });
  // Otra empresa de la misma aseguradora (FeSeguros), con su propia planilla.
  const otra = await bd().empresa.create({
    data: {
      aseguradora_id: e.aseguradora,
      razon_social: 'Constructora Arequipa S.A.',
      ruc: `20${String(randomInt(0, 1_000_000_000)).padStart(9, '0')}`,
      rubro: 'construccion',
      origen: 'manual',
      estado: 'activa',
    },
  });
  const deOtra = await bd().usuario.create({
    data: {
      empresa_id: otra.id,
      tipo_documento: 'dni',
      nro_documento: documentoLibre('4', 8),
      nombres: 'Pedro Luis',
      apellido_paterno: 'Ñahui',
      apellido_materno: 'Gutiérrez',
      estado: 'pre_matriculado',
      origen: 'emifast',
      debe_cambiar_password: false,
    },
  });
  guardar(contexto, 'e', e);
  guardar(contexto, 'activos', [
    juan,
    activo,
    { id: '', documento: documentoLibre('4', 8), tipo: 'dni' },
    { id: deOtra.id, documento: deOtra.nro_documento, tipo: 'dni' },
  ]);
  guardar(contexto, 'cel', new Celular());
  guardar(contexto, 'respuestas', []);
  guardar(contexto, 'tiempos', []);
});

async function buscarApi(contexto: Contexto, documento: string): Promise<void> {
  const inicio = Date.now();
  const r = await leer(contexto, 'cel').post(`/${leer(contexto, 'e').codigo}/buscar`, {
    tipo_documento: 'dni',
    nro_documento: documento,
  });
  leer(contexto, 'tiempos').push(Date.now() - inicio);
  leer(contexto, 'respuestas').push(r);
}

Cuando(
  exacto(
    'Busca un DNI de la planilla, uno activo, uno fuera de la planilla y uno de otra empresa de FeSeguros',
  ),
  async ({ contexto }) => {
    for (const t of leer(contexto, 'activos')) await buscarApi(contexto, t.documento);
  },
);

Cuando(exacto('Hace 11 búsquedas en 10 minutos desde el mismo celular'), async ({ contexto }) => {
  // Ya hizo 4: siete más llegan a 11.
  for (let i = 0; i < 7; i++) await buscarApi(contexto, documentoLibre('4', 8));
});

Entonces(
  exacto(
    'Las respuestas tardan lo mismo y solo la primera trae el nombre enmascarado «JUAN A. Q. M.»',
  ),
  ({ contexto }) => {
    const [a, b, c, d] = leer(contexto, 'respuestas');
    expect(a?.cuerpo).toMatchObject({
      resultado: 'encontrado',
      nombre_enmascarado: 'JUAN A. Q. M.',
    });
    for (const r of [b, c, d]) expect(r?.cuerpo.nombre_enmascarado).toBeUndefined();
    for (const ms of leer(contexto, 'tiempos').slice(0, 4)) expect(ms).toBeGreaterThanOrEqual(790);
  },
);

Entonces(
  exacto('El DNI de otra empresa responde igual que uno fuera de la planilla'),
  ({ contexto }) => {
    const r = leer(contexto, 'respuestas');
    expect(r[3]?.cuerpo).toEqual({ resultado: 'no_en_planilla' });
    expect(r[3]?.cuerpo).toEqual(r[2]?.cuerpo);
  },
);

Entonces(
  exacto('Ninguna respuesta trae el apellido materno ni el nombre completo'),
  ({ contexto }) => {
    for (const r of leer(contexto, 'respuestas')) {
      expect(JSON.stringify(r.cuerpo)).not.toMatch(
        /Mamani|Torres|Gutiérrez|Alberto|Elena|Quispe|Díaz/,
      );
    }
  },
);

Entonces(
  exacto('La búsqueda 11 responde 429 «Demasiados intentos. Espera unos minutos.»'),
  ({ contexto }) => {
    const r = leer(contexto, 'respuestas');
    expect(r.slice(0, 10).map((x) => x.estado)).toEqual(Array(10).fill(200));
    expect(r[10]?.estado).toBe(429);
    expect(mensajeError(r[10] as RespuestaApi)).toBe('Demasiados intentos. Espera unos minutos.');
  },
);

// ── CP-ACT-27 · Olvidé mi PIN ────────────────────────────────────────────────

Dado(
  exacto('Juan Quispe activado con PIN y correo verificado, bloqueado por 5 PIN incorrectos'),
  async ({ contexto, $testInfo }) => {
    $testInfo.setTimeout($testInfo.timeout + LARGO);
    const e = await crearEmpresaConEnlace();
    const t = await crearPrematriculado(e);
    const email = correoUnico('juan.quispe');
    const cel = new Celular();
    const d = await hastaPin(cel, e, t, email);
    expect((await cel.post(`/${d}/pin`, { pin: PIN, acepta_privacidad: true })).estado).toBe(200);
    for (let i = 0; i < 5; i++) {
      await api('POST', '/auth/login', { cuerpo: { identificador: t.documento, clave: '902817' } });
    }
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: t.id } });
    expect(u.estado).toBe('bloqueado');
    const sesiones = await bd().sesionAcceso.findMany({
      where: { usuario_id: t.id, revocada_en: null },
      select: { id: true },
    });
    expect(sesiones.length).toBeGreaterThan(0);
    guardar(contexto, 't', t);
    guardar(contexto, 'email', email);
    guardar(
      contexto,
      'sesiones',
      sesiones.map((s) => s.id),
    );
    guardar(contexto, 'correosAntes', (await correosDe(email)).length);
    guardar(contexto, 'respuestas', []);
  },
);

Cuando(
  exacto('Pide «Olvidé mi PIN» con su DNI y con un DNI que no existe'),
  async ({ contexto }) => {
    const t = leer(contexto, 't');
    for (const documento of [t.documento, documentoLibre('4', 8)]) {
      leer(contexto, 'respuestas').push(
        await api('POST', '/auth/pin/recuperar', {
          cuerpo: { tipo_documento: 'dni', nro_documento: documento },
        }),
      );
    }
  },
);

Cuando(
  exacto('Escribe el código que llegó a su correo y crea el PIN 583920'),
  async ({ page, contexto }) => {
    const t = leer(contexto, 't');
    // El código del primer pedido llegó; en la pantalla «Olvidé mi PIN» pide otro y lo usa.
    await codigoDe(leer(contexto, 'email'), leer(contexto, 'correosAntes') + 1);
    await page.goto('/olvide-mi-pin');
    await page.getByLabel('Número de documento').fill(t.documento);
    await page.getByRole('button', { name: 'Enviarme un código' }).click();
    const nuevo = await codigoDe(leer(contexto, 'email'), leer(contexto, 'correosAntes') + 2);
    await page.getByLabel('Código de 6 dígitos').fill(nuevo);
    await page.getByLabel('PIN nuevo de 6 dígitos').fill(PIN_NUEVO);
    await page.getByLabel('Repite tu PIN').fill(PIN_NUEVO);
    await page.getByRole('button', { name: 'Guardar mi PIN nuevo' }).click();
    await expect(page.getByRole('heading', { name: 'Listo, tu PIN cambió' })).toBeVisible();
  },
);

Cuando(exacto('Pide un cuarto código en la misma hora'), async ({ contexto }) => {
  // Ya pidió 2 (la API y la pantalla): el tercero se admite y el cuarto no.
  const t = leer(contexto, 't');
  for (let i = 0; i < 2; i++) {
    leer(contexto, 'respuestas').push(
      await api('POST', '/auth/pin/recuperar', {
        cuerpo: { tipo_documento: 'dni', nro_documento: t.documento },
      }),
    );
  }
});

Entonces(exacto('Las dos primeras respuestas son 202 e iguales'), ({ contexto }) => {
  const [a, b] = leer(contexto, 'respuestas');
  expect([a?.estado, b?.estado]).toEqual([202, 202]);
  expect(a?.cuerpo).toEqual({
    mensaje: 'Si tus datos son correctos, te enviamos un código a tu correo. Revisa también Spam.',
  });
  expect(b?.cuerpo).toEqual(a?.cuerpo);
});

Entonces(exacto('Solo Juan recibe un correo, y ningún WhatsApp'), async ({ contexto }) => {
  const t = leer(contexto, 't');
  expect((await correosDe(leer(contexto, 'email'))).length).toBeGreaterThan(
    leer(contexto, 'correosAntes'),
  );
  const envios = await bd().envioMensaje.findMany({
    where: { plantilla: { clave: 'pin_recuperacion' }, usuario_id: t.id },
    select: { canal: true },
  });
  expect(envios.length).toBeGreaterThan(0);
  expect(envios.every((x) => x.canal === 'correo')).toBe(true);
  expect(await bd().envioMensaje.count({ where: { usuario_id: t.id, canal: 'whatsapp' } })).toBe(0);
});

Entonces(
  exacto('Con el PIN nuevo ingresa, aunque estaba bloqueado, y sus otras sesiones se cierran'),
  async ({ contexto }) => {
    const t = leer(contexto, 't');
    const previas = await bd().sesionAcceso.findMany({
      where: { id: { in: leer(contexto, 'sesiones') } },
    });
    expect(previas.every((s) => s.revocada_en !== null)).toBe(true);
    const r = await api('POST', '/auth/login', {
      cuerpo: { identificador: t.documento, clave: PIN_NUEVO },
    });
    expect(r.estado).toBe(200);
  },
);

Entonces(exacto('El cuarto pedido responde 429'), ({ contexto }) => {
  // 2 de la API (uno con un DNI que no existe), 1 de la pantalla y 2 más: el cuarto de Juan es el último.
  const ultimo = leer(contexto, 'respuestas').at(-1) as RespuestaApi;
  expect(ultimo.estado).toBe(429);
  expect(mensajeError(ultimo)).toBe('Ya pediste 3 códigos. Espera una hora.');
});

// ── CP-ACT-28 · Canal de origen y privacidad ─────────────────────────────────

Dado(exacto('tres trabajadores pre_matriculados de Andina'), async ({ contexto, $testInfo }) => {
  $testInfo.setTimeout($testInfo.timeout + LARGO);
  const e = await crearEmpresaConEnlace();
  guardar(contexto, 'e', e);
  guardar(contexto, 'activos', [
    await crearPrematriculado(e),
    await crearPrematriculado(e),
    await crearPrematriculado(e),
  ]);
});

Cuando(
  exacto(
    'El primero se activa desde /a/ANDINA?o=qr_constancia, el segundo desde /a/ANDINA?o=afiche y el tercero desde /a/ANDINA sin o=',
  ),
  async ({ page, contexto }) => {
    const e = leer(contexto, 'e');
    const [uno, dos, tres] = leer(contexto, 'activos');
    // El primero por la pantalla; los otros dos por la API, cada uno desde su celular.
    await abrir(page, e, 'qr_constancia');
    await buscarEnPantalla(page, (uno as Trabajador).documento);
    await page.getByRole('button', { name: 'Sí, soy yo' }).click();
    await page.getByLabel('Segundo apellido').fill('Mamani');
    await page.getByRole('button', { name: 'Continuar' }).click();
    await correoYCodigo(page, correoUnico('trabajador.uno'));
    await crearPinEnPantalla(page, PIN);
    for (const [t, o] of [
      [dos, 'afiche'],
      [tres, undefined],
    ] as const) {
      const cel = new Celular();
      const b = await cel.post(`/${e.codigo}/buscar${o ? `?o=${o}` : ''}`, {
        tipo_documento: 'dni',
        nro_documento: (t as Trabajador).documento,
      });
      const d = b.cuerpo.desafio_id as string;
      await cel.post(`/${d}/identidad`, { segundo_apellido: 'Mamani' });
      const email = correoUnico('trabajador');
      await cel.post(`/${d}/correo`, { correo: email });
      await cel.post(`/${d}/codigo`, { codigo: await codigoDe(email) });
      expect((await cel.post(`/${d}/pin`, { pin: PIN, acepta_privacidad: true })).estado).toBe(200);
    }
  },
);

Cuando(
  exacto('Un cuarto intenta crear el PIN sin aceptar la política de privacidad'),
  async ({ contexto }) => {
    const e = leer(contexto, 'e');
    const t = await crearPrematriculado(e);
    const cel = new Celular();
    const d = await hastaPin(cel, e, t);
    guardar(contexto, 't', t);
    guardar(contexto, 'respuestas', [
      await cel.post(`/${d}/pin`, { pin: PIN, acepta_privacidad: false }),
    ]);
  },
);

Entonces(
  exacto('Los canales de origen quedan qr_constancia, afiche y directo'),
  async ({ contexto }) => {
    const canales = [];
    for (const t of leer(contexto, 'activos')) {
      const a = await bd().activacion.findUniqueOrThrow({ where: { usuario_id: t.id } });
      canales.push(a.canal_origen);
    }
    expect(canales).toEqual(['qr_constancia', 'afiche', 'directo']);
  },
);

Entonces(
  exacto(
    'Los tres tienen la fecha y la versión de la política aceptada, y la activación queda en la auditoría',
  ),
  async ({ contexto }) => {
    for (const t of leer(contexto, 'activos')) {
      const u = await bd().usuario.findUniqueOrThrow({ where: { id: t.id } });
      expect(u.privacidad_aceptada_en).not.toBeNull();
      expect(u.privacidad_version).toBe('1.0');
      expect(
        await bd().registroAuditoria.count({
          where: { entidad_id: t.id, accion: 'activacion.completar' },
        }),
      ).toBe(1);
    }
  },
);

Entonces(
  exacto('El cuarto recibe 422 «Debes aceptar la política de privacidad para continuar.»'),
  async ({ contexto }) => {
    const r = leer(contexto, 'respuestas')[0] as RespuestaApi;
    expect(r.estado).toBe(422);
    expect(mensajeError(r)).toBe('Debes aceptar la política de privacidad para continuar.');
    const u = await bd().usuario.findUniqueOrThrow({ where: { id: leer(contexto, 't').id } });
    expect(u.estado).toBe('pre_matriculado');
  },
);
