/**
 * Pasos de HU-A09 · Certificados (admin) (#73) en calificaciones-y-certificados.feature: CP-CER-06,
 * CP-CER-15, CP-CER-16 y CP-CER-17, con las respuestas de P-97 (#195) y P-98 (#196).
 *
 * - CP-CER-06 empieza con «un certificado vigente», el paso de CP-CER-09 (certificados.ts), que deja
 *   el certificado en `mundo.cert` y la empresa en `mundo.andina`. El código del .feature
 *   (FS-SST-2026-7KQ2M9XA) es de ejemplo: se abre /verificar con el código de ese certificado.
 * - El superadmin revoca en Consola › Clientes › Certificados (T-71 #412, decisión #45): entra por el
 *   detalle del cliente, prueba sin motivo y luego con motivo. El 422 sin motivo se comprueba
 *   también por la API, porque la pantalla no llega a enviarlo.
 * - El reenvío es un aviso (RN-NOT-02): de 21:00 a 07:00 de Lima espera en la cola. El contenido del
 *   correo (asunto, PDF adjunto y enlace) se comprueba aquí si ya salió y siempre en la integración
 *   (apps/api/test/certificados-admin.integracion.test.ts).
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { type Andina, bd, CLAVE_E2E, correoUnico, crearAndina, crearUsuario } from '../datos.js';
import {
  api,
  crearEmpresa,
  iniciarSesionEnNavegador,
  type RespuestaApi,
  tokenDe,
  tokenSuperadmin,
} from '../datos-acceso.js';
import {
  certificarEn,
  codigoCertificado,
  matriculaAprobada,
  sumarDias,
} from '../datos-certificados.js';
import { crearCursoReporte, type CursoReporte, hoyLima } from '../datos-reportes.js';
import { superadminEnNavegador } from '../datos-integraciones.js';
import { CARPETA_CORREOS } from '../rutas.js';
import { Cuando, Dado, Entonces, type Mundo } from './bdd.js';

/** Paso con el texto exacto del .feature (paréntesis, llaves y barras incluidos). */
const exacto = (texto: string): RegExp =>
  new RegExp(`^${texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}$`);

const MOTIVO = 'Emitido por error en la carga';
const DNI_BUSCADO = '43097281';

interface Certificado {
  id: string;
  codigo: string;
}

interface Estado {
  andina?: Andina;
  cert?: Certificado;
  // CP-CER-06
  tokenSa?: string;
  revocacionAe?: RespuestaApi;
  sinMotivo?: RespuestaApi;
  sinMotivoUi?: string;
  conMotivo?: RespuestaApi;
  // CP-CER-15
  supervisora?: string;
  otroAdmin?: string;
  esperados?: { codigo: string; vence: string; dni: string; estado: string }[];
  vistos?: string[];
  busquedas?: { q: string; vistos: string[] }[];
  deSupervisora?: RespuestaApi;
  deOtraEmpresa?: RespuestaApi;
  // CP-CER-16
  norma?: string;
  emailNorma?: string;
  sst?: Certificado & { curso: CursoReporte };
  sinCorreo?: Certificado;
  reenvioUi?: string;
  reenvios?: RespuestaApi[];
  reenvioSinCorreo?: RespuestaApi;
  // CP-CER-17
  alt?: Certificado;
  matriculaSst?: string;
  cumplenAntes?: number;
  revocacionAlt?: RespuestaApi;
  calificaciones?: { estado: string; revocado: boolean; requiereAccion: boolean };
  cumplimiento?: { cumplen: number; porcentaje: number | null; pantalla: string };
  misCertificados?: { etiqueta: string; descargas: number };
  pdfNorma?: RespuestaApi;
  rematricula?: RespuestaApi;
}

const estado = (mundo: Mundo): Estado => mundo;

function exigir<T>(valor: T | undefined, que: string): T {
  if (valor === undefined) throw new Error(`Falta ${que} en el escenario.`);
  return valor;
}

async function andina(mundo: Mundo): Promise<Andina> {
  const e = estado(mundo);
  e.andina ??= await crearAndina();
  return e.andina;
}

async function superadmin(mundo: Mundo): Promise<string> {
  const e = estado(mundo);
  e.tokenSa ??= await tokenSuperadmin();
  return e.tokenSa;
}

const codigoError = (r: RespuestaApi | undefined) =>
  (r?.cuerpo.error as { codigo?: string } | undefined)?.codigo;

/** Trabajador con cuenta y clave (para ingresar con el login real). */
const trabajadorConClave = (empresa: string, nombres: string, paterno: string) =>
  crearUsuario(empresa, {
    nombres,
    paterno,
    email: correoUnico(nombres.toLowerCase()),
    verificado: true,
    clave: CLAVE_E2E,
  });

/** Matrícula aprobada (o vencida) y su certificado, con el código y el vencimiento indicados. */
async function certificadoDe(
  empresa: string,
  usuario: string,
  curso: CursoReporte,
  d: { estado: 'vigente' | 'por_vencer' | 'vencido'; vence: Date; prefijo?: string },
): Promise<Certificado & { matricula: string }> {
  const matricula = await matriculaAprobada({
    empresa,
    usuario,
    curso: curso.id,
    estado: d.estado === 'vencido' ? 'vencido' : 'aprobado',
  });
  const emitido = sumarDias(d.vence, -365);
  const cert = await certificarEn(matricula, {
    estado: d.estado,
    emitido,
    vence: d.vence,
    ...(d.prefijo !== undefined
      ? { codigo: codigoCertificado(d.prefijo, emitido.getUTCFullYear()) }
      : {}),
  });
  return { ...cert, matricula };
}

const filaCertificado = (page: Page, codigo: string) =>
  page.locator(`tr[data-certificado="${codigo}"]`);

async function abrirCertificados(page: Page, usuario: string): Promise<void> {
  await iniciarSesionEnNavegador(page, usuario);
  await page.goto('/admin/certificados');
  await expect(page.getByRole('heading', { name: 'Certificados', level: 1 })).toBeVisible();
  await expect(
    page.getByRole('group', { name: 'Estado' }).getByRole('button').first(),
  ).toBeVisible();
}

async function codigosVisibles(page: Page): Promise<string[]> {
  return page
    .locator('tr[data-certificado]')
    .evaluateAll((filas) => filas.map((f) => f.getAttribute('data-certificado') ?? ''));
}

// ── CP-CER-06 · Revocar un certificado (RN-CER-06) ───────────────────────────

Cuando(exacto('Un admin de empresa intenta revocarlo'), async ({ mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  e.revocacionAe = await api(
    'POST',
    `/certificados/${exigir(e.cert, 'el certificado').id}/revocar`,
    {
      token: await tokenDe(a.maria),
      cuerpo: { motivo: MOTIVO },
    },
  );
});

Cuando(exacto('El superadmin lo revoca sin escribir el motivo'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const cert = exigir(e.cert, 'el certificado');
  e.sinMotivo = await api('POST', `/certificados/${cert.id}/revocar`, {
    token: await superadmin(mundo),
    cuerpo: {},
  });
  // T-71 (#412): Consola › Clientes › detalle › «Certificados» › «Revocar».
  // Entra ya con la compañía de Andina: si la consola la cambia sola, recarga y pierde el clic.
  const { empresa } = await andina(mundo);
  await superadminEnNavegador(page, empresa);
  await page.goto(`/consola/clientes/${empresa}`);
  await page.getByRole('link', { name: 'Certificados', exact: true }).click();
  await expect(page).toHaveURL(/\/consola\/clientes\/[^/]+\/certificados(\?|$)/);
  const fila = filaCertificado(page, cert.codigo);
  await fila
    .getByRole('button', { name: `Revocar el certificado ${cert.codigo}`, exact: false })
    .click();
  await page.getByRole('button', { name: 'Confirmar revocación' }).click();
  const error = page.getByText('Escribe el motivo de la revocación.');
  await expect(error).toBeVisible();
  e.sinMotivoUi = (await error.textContent()) ?? '';
});

Cuando(exacto('El superadmin lo revoca con motivo'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const cert = exigir(e.cert, 'el certificado');
  await page.getByLabel('Motivo *').fill(MOTIVO);
  const [respuesta] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith(`/certificados/${cert.id}/revocar`) && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Confirmar revocación' }).click(),
  ]);
  e.conMotivo = {
    estado: respuesta.status(),
    cuerpo: (await respuesta.json()) as Record<string, unknown>,
    cookies: {},
  };
  await expect(page.getByText(`Revocamos el certificado ${cert.codigo}.`)).toBeVisible();
  await expect(
    filaCertificado(page, cert.codigo).getByText('Revocado', { exact: true }),
  ).toBeVisible();
  await expect(
    filaCertificado(page, cert.codigo).getByRole('button', { name: /^Revocar/ }),
  ).toHaveCount(0);
});

Cuando(exacto('Se abre /verificar/FS-SST-2026-7KQ2M9XA'), async ({ page, mundo }) => {
  await page.goto(`/verificar/${exigir(estado(mundo).cert, 'el certificado').codigo}`);
  await expect(
    page.getByRole('heading', { name: 'Verificación de certificado', level: 1 }),
  ).toBeVisible();
});

Entonces(exacto('El admin de empresa recibe 403 SIN_PERMISO'), ({ mundo }) => {
  const r = estado(mundo).revocacionAe;
  expect(r?.estado).toBe(403);
  expect(codigoError(r)).toBe('SIN_PERMISO');
});

Entonces(exacto('Sin motivo no se revoca'), ({ mundo }) => {
  expect(estado(mundo).sinMotivoUi).toBe('Escribe el motivo de la revocación.');
  const r = estado(mundo).sinMotivo;
  expect(r?.estado).toBe(422);
  expect(r?.cuerpo.error).toMatchObject({
    codigo: 'VALIDACION',
    fields: [{ campo: 'motivo', mensaje: 'Escribe el motivo de la revocación.' }],
  });
});

Entonces(exacto('Con motivo queda revocado y auditado, con actor y motivo'), async ({ mundo }) => {
  const e = estado(mundo);
  const cert = exigir(e.cert, 'el certificado');
  expect(e.conMotivo?.estado).toBe(200);
  expect(e.conMotivo?.cuerpo).toMatchObject({ estado: { codigo: 'revocado' } });
  expect((await bd().certificado.findUniqueOrThrow({ where: { id: cert.id } })).estado).toBe(
    'revocado',
  );
  const auditoria = await bd().registroAuditoria.findMany({
    where: { accion: 'certificado.revocar', entidad_id: cert.id },
    include: { usuario: { include: { roles: { include: { rol: true } } } } },
  });
  expect(auditoria).toHaveLength(1);
  const [registro] = auditoria;
  expect(registro?.usuario?.roles.map((r) => r.rol.clave)).toContain('superadmin');
  expect(registro?.antes).toEqual({ estado: 'vigente' });
  expect(registro?.despues).toEqual({ estado: 'revocado', motivo: MOTIVO });
});

Entonces(exacto('La verificación pública muestra «Revocado»'), async ({ page }) => {
  await expect(page.getByText('Revocado', { exact: true })).toBeVisible();
  await expect(page.getByText('Vigente hasta')).toHaveCount(0);
});

// ── CP-CER-15 · Lista de certificados del admin (P-98) ───────────────────────

Dado(
  exacto(
    'la admin de Empresa Andina, la supervisora de Planta Lima y el admin de otra empresa con sesión iniciada',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    e.supervisora = await crearUsuario(a.empresa, {
      nombres: 'Rosa',
      paterno: 'Salazar',
      sede: a.sedes.lima,
      email: correoUnico('rosa.salazar'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'supervisor', sede: a.sedes.lima }, { clave: 'trabajador' }],
    });
    const otra = await crearEmpresa('Constructora Arequipa S.A.');
    e.otroAdmin = await crearUsuario(otra, {
      nombres: 'Luis',
      paterno: 'Cárdenas',
      email: correoUnico('luis.cardenas'),
      verificado: true,
      clave: CLAVE_E2E,
      roles: [{ clave: 'admin_empresa' }],
    });

    // 14 certificados por vencer (4 de RCP), 3 vigentes y 1 vencido. El trabajador con DNI
    // 43097281 tiene uno por vencer y uno vigente.
    const hoy = hoyLima();
    const rcp = await crearCursoReporte(a.empresa, 'Primeros auxilios y RCP');
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo');
    const epp = await crearCursoReporte(a.empresa, 'Uso correcto de EPP');
    const buscado = await crearUsuario(a.empresa, {
      nombres: 'Julio',
      paterno: 'Huamán',
      nroDocumento: DNI_BUSCADO,
    });
    e.esperados = [];
    const nombres = ['Ana', 'Beto', 'Carla', 'Darío', 'Elena', 'Félix', 'Gina'];
    for (let i = 0; i < 14; i++) {
      const usuario =
        i === 13
          ? buscado
          : await crearUsuario(a.empresa, { nombres: nombres[i % 7] ?? 'Ana', paterno: 'Quispe' });
      const curso = i < 4 ? rcp : i % 2 === 0 ? sst : epp;
      // Vencimientos desordenados respecto del orden de creación.
      const vence = sumarDias(hoy, 1 + ((i * 7) % 29));
      const c = await certificadoDe(a.empresa, usuario, curso, {
        estado: 'por_vencer',
        vence,
        ...(i < 4 ? { prefijo: 'RCP' } : {}),
      });
      const dni = (await bd().usuario.findUniqueOrThrow({ where: { id: usuario } })).nro_documento;
      e.esperados.push({ codigo: c.codigo, vence: vence.toISOString(), dni, estado: 'por_vencer' });
    }
    for (const [i, est] of (['vigente', 'vigente', 'vigente', 'vencido'] as const).entries()) {
      const usuario =
        i === 0 ? buscado : await crearUsuario(a.empresa, { nombres: 'Hugo', paterno: 'Pari' });
      const vence = sumarDias(hoy, est === 'vencido' ? -5 : 200 + i);
      const c = await certificadoDe(a.empresa, usuario, i === 1 ? rcp : sst, {
        estado: est,
        vence,
        ...(i === 1 ? { prefijo: 'RCP' } : {}),
      });
      const dni = (await bd().usuario.findUniqueOrThrow({ where: { id: usuario } })).nro_documento;
      e.esperados.push({ codigo: c.codigo, vence: vence.toISOString(), dni, estado: est });
    }
    // Las cuentas inician sesión (login real con 2FA si su rol lo pide).
    await tokenDe(a.maria);
    await tokenDe(e.supervisora);
    await tokenDe(e.otroAdmin);
  },
);

Cuando(exacto('La admin abre Certificados y filtra «Por vencer»'), async ({ page, mundo }) => {
  const e = estado(mundo);
  await abrirCertificados(page, (await andina(mundo)).maria);
  const lista = page.waitForResponse(
    (r) => r.url().includes('/v1/certificados?') && r.url().includes('estado=por_vencer'),
  );
  await page.getByRole('button', { name: 'Por vencer · 14' }).click();
  expect((await lista).status()).toBe(200);
  await expect(page.locator('tr[data-certificado]')).toHaveCount(14);
  e.vistos = await codigosVisibles(page);
});

Cuando(exacto('Busca «FS-RCP» y luego «43097281»'), async ({ page, mundo }) => {
  const e = estado(mundo);
  e.busquedas = [];
  const buscar = page.getByRole('searchbox', { name: 'Buscar por nombre, documento o código' });
  for (const q of ['FS-RCP', DNI_BUSCADO]) {
    const lista = page.waitForResponse(
      (r) => r.url().includes('/v1/certificados?') && r.url().includes(`q=${q}`),
    );
    await buscar.fill(q);
    expect((await lista).status()).toBe(200);
    const esperados = exigir(e.esperados, 'los certificados').filter(
      (c) => c.estado === 'por_vencer' && (c.codigo.startsWith(q) || c.dni === q),
    );
    await expect(page.locator('tr[data-certificado]')).toHaveCount(esperados.length);
    e.busquedas.push({ q, vistos: await codigosVisibles(page) });
  }
});

Cuando(exacto('La supervisora llama a GET /v1/certificados'), async ({ mundo }) => {
  const e = estado(mundo);
  e.deSupervisora = await api('GET', '/certificados', {
    token: await tokenDe(exigir(e.supervisora, 'la supervisora')),
  });
});

Cuando(
  exacto('El admin de la otra empresa pide un certificado de Empresa Andina'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const [primero] = exigir(e.esperados, 'los certificados');
    const cert = await bd().certificado.findUniqueOrThrow({
      where: { codigo: exigir(primero, 'un certificado').codigo },
    });
    e.deOtraEmpresa = await api('GET', `/certificados/${cert.id}/pdf`, {
      token: await tokenDe(exigir(e.otroAdmin, 'el otro admin')),
    });
  },
);

Entonces(
  exacto('La admin ve 14 certificados por vencer, ordenados por vencimiento'),
  ({ mundo }) => {
    const e = estado(mundo);
    const esperados = exigir(e.esperados, 'los certificados')
      .filter((c) => c.estado === 'por_vencer')
      .sort((x, y) => x.vence.localeCompare(y.vence) || x.codigo.localeCompare(y.codigo))
      .map((c) => c.codigo);
    expect(e.vistos).toEqual(esperados);
  },
);

Entonces(
  exacto('Cada búsqueda trae los certificados que coinciden con el código o el documento'),
  ({ mundo }) => {
    const e = estado(mundo);
    const [porCodigo, porDni] = exigir(e.busquedas, 'las búsquedas');
    const esperados = exigir(e.esperados, 'los certificados').filter(
      (c) => c.estado === 'por_vencer',
    );
    expect(porCodigo?.vistos.sort()).toEqual(
      esperados
        .filter((c) => c.codigo.startsWith('FS-RCP-'))
        .map((c) => c.codigo)
        .sort(),
    );
    expect(porCodigo?.vistos).toHaveLength(4);
    expect(porDni?.vistos).toEqual(
      esperados.filter((c) => c.dni === DNI_BUSCADO).map((c) => c.codigo),
    );
    expect(porDni?.vistos).toHaveLength(1);
  },
);

Entonces(exacto('La supervisora recibe 403 SIN_PERMISO'), ({ mundo }) => {
  const r = estado(mundo).deSupervisora;
  expect(r?.estado).toBe(403);
  expect(codigoError(r)).toBe('SIN_PERMISO');
});

Entonces(exacto('El admin de la otra empresa recibe 404 NO_ENCONTRADO'), ({ mundo }) => {
  const r = estado(mundo).deOtraEmpresa;
  expect(r?.estado).toBe(404);
  expect(codigoError(r)).toBe('NO_ENCONTRADO');
});

// ── CP-CER-16 · Reenviar un certificado (P-98) ───────────────────────────────

Dado(
  exacto(
    'el certificado vigente de SST de Norma, que tiene correo, y uno de un trabajador sin correo ni WhatsApp',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    const curso = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
    e.emailNorma = correoUnico('norma.quispe');
    e.norma = await crearUsuario(a.empresa, {
      nombres: 'Norma',
      paterno: 'Quispe',
      email: e.emailNorma,
      verificado: true,
    });
    const sst = await certificadoDe(a.empresa, e.norma, curso, {
      estado: 'vigente',
      vence: sumarDias(hoyLima(), 300),
    });
    e.sst = { id: sst.id, codigo: sst.codigo, curso };
    const sinCorreo = await crearUsuario(a.empresa, { nombres: 'Julián', paterno: 'Mamani' });
    e.sinCorreo = await certificadoDe(a.empresa, sinCorreo, curso, {
      estado: 'vigente',
      vence: sumarDias(hoyLima(), 300),
    });
  },
);

Cuando(exacto('La admin pulsa «Reenviar» en el de Norma'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.sst, 'el certificado de Norma');
  await abrirCertificados(page, (await andina(mundo)).maria);
  const fila = filaCertificado(page, sst.codigo);
  await expect(fila).toContainText('Norma Quispe');
  const reenvio = page.waitForResponse((r) => r.url().endsWith(`/certificados/${sst.id}/reenviar`));
  await fila.getByRole('button', { name: /^Reenviar el certificado/ }).click();
  expect((await reenvio).status()).toBe(202);
  const aviso = page.getByText(/^Reenviamos el certificado a Norma Quispe/);
  await expect(aviso).toBeVisible();
  e.reenvioUi = await aviso.innerText();
});

Cuando(exacto('Lo reenvía tres veces más el mismo día'), async ({ mundo }) => {
  const e = estado(mundo);
  const token = await tokenDe((await andina(mundo)).maria);
  e.reenvios = [];
  for (let i = 0; i < 3; i++) {
    e.reenvios.push(
      await api('POST', `/certificados/${exigir(e.sst, 'el certificado').id}/reenviar`, { token }),
    );
  }
});

Cuando(exacto('Reenvía el del trabajador sin correo'), async ({ mundo }) => {
  const e = estado(mundo);
  e.reenvioSinCorreo = await api(
    'POST',
    `/certificados/${exigir(e.sinCorreo, 'el certificado sin correo').id}/reenviar`,
    { token: await tokenDe((await andina(mundo)).maria) },
  );
});

/** Correos guardados por la API local para `email`, con sus adjuntos. */
async function correosConAdjuntos(email: string) {
  const archivos = await readdir(CARPETA_CORREOS).catch(() => [] as string[]);
  const leidos = await Promise.all(
    archivos
      .filter((a) => a.endsWith('.json'))
      .map(async (a) => {
        try {
          return JSON.parse(await readFile(join(CARPETA_CORREOS, a), 'utf8')) as {
            para: string[];
            asunto: string;
            texto?: string;
            adjuntos?: { nombre: string; tipoContenido: string; bytes: number }[];
          };
        } catch {
          return null;
        }
      }),
  );
  return leidos.filter((m) => m !== null && m.para.includes(email));
}

Entonces(
  exacto(
    'Norma recibe «Tu certificado de Seguridad y Salud en el Trabajo (SST)» con el PDF adjunto y el enlace de verificación',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const sst = exigir(e.sst, 'el certificado');
    const email = exigir(e.emailNorma, 'el correo de Norma');
    expect(e.reenvioUi).toContain('Norma Quispe');
    const envios = await bd().envioMensaje.findMany({
      where: { usuario_id: e.norma, plantilla: { clave: 'certificado_reenvio' } },
      orderBy: { creado_en: 'asc' },
    });
    // El de la pantalla y dos de los tres de la API (el cuarto responde 429).
    expect(envios).toHaveLength(3);
    expect(envios.every((x) => x.canal === 'correo' && x.destino === email)).toBe(true);
    const plantilla = await bd().plantillaMensaje.findUniqueOrThrow({
      where: { clave_canal: { clave: 'certificado_reenvio', canal: 'correo' } },
    });
    expect(plantilla.asunto).toBe('Tu certificado de {{curso}}');
    // De 07:00 a 21:00 de Lima el aviso sale enseguida (RN-NOT-02): el correo trae el asunto, el
    // PDF adjunto y el enlace. De noche espera en la cola hasta las 07:00.
    const horaLima = (new Date().getUTCHours() + 19) % 24;
    if (horaLima >= 7 && horaLima < 21) {
      await expect
        .poll(async () => (await correosConAdjuntos(email)).length, { timeout: 15_000 })
        .toBe(3);
      const [correo] = await correosConAdjuntos(email);
      expect(correo?.asunto).toBe(`Tu certificado de ${sst.curso.titulo}`);
      expect(
        correo?.asunto.startsWith('Tu certificado de Seguridad y Salud en el Trabajo (SST)'),
      ).toBe(true);
      expect(correo?.texto).toContain(`/verificar/${sst.codigo}`);
      expect(correo?.adjuntos?.[0]).toMatchObject({
        nombre: `Certificado-${sst.codigo}.pdf`,
        tipoContenido: 'application/pdf',
      });
      expect(correo?.adjuntos?.[0]?.bytes).toBeGreaterThan(1000);
    }
  },
);

Entonces(exacto('El envío queda en la bitácora'), async ({ mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.sst, 'el certificado');
  expect(
    await bd().registroAuditoria.count({
      where: { accion: 'certificado.reenviar', entidad_id: sst.id },
    }),
  ).toBe(3);
  expect(
    await bd().envioMensaje.count({
      where: { usuario_id: e.norma, plantilla: { clave: 'certificado_reenvio' } },
    }),
  ).toBe(3);
});

Entonces(exacto('El cuarto reenvío del día responde 429 LIMITE'), ({ mundo }) => {
  const r = exigir(estado(mundo).reenvios, 'los reenvíos');
  expect(r.map((x) => x.estado)).toEqual([202, 202, 429]);
  expect(codigoError(r[2])).toBe('LIMITE');
});

Entonces(
  exacto(
    'El del trabajador sin correo responde 409 «El trabajador no tiene correo ni WhatsApp registrado.»',
  ),
  ({ mundo }) => {
    const r = estado(mundo).reenvioSinCorreo;
    expect(r?.estado).toBe(409);
    expect(r?.cuerpo.error).toMatchObject({
      codigo: 'CONFLICTO',
      mensaje: 'El trabajador no tiene correo ni WhatsApp registrado.',
    });
  },
);

// ── CP-CER-17 · Efectos de revocar un certificado (P-97) ─────────────────────

Dado(
  exacto(
    'el certificado vigente de SST de Norma, su matrícula aprobado y el certificado vencido de ALT',
  ),
  async ({ mundo }) => {
    const e = estado(mundo);
    const a = await andina(mundo);
    e.norma = await trabajadorConClave(a.empresa, 'Norma', 'Quispe');
    const sst = await crearCursoReporte(a.empresa, 'Seguridad y Salud en el Trabajo (SST)');
    const alt = await crearCursoReporte(a.empresa, 'Trabajos en altura');
    const hoy = hoyLima();
    const c = await certificadoDe(a.empresa, e.norma, sst, {
      estado: 'vigente',
      vence: sumarDias(hoy, 250),
    });
    e.sst = { id: c.id, codigo: c.codigo, curso: sst };
    e.matriculaSst = c.matricula;
    e.alt = await certificadoDe(a.empresa, e.norma, alt, {
      estado: 'vencido',
      vence: sumarDias(hoy, -20),
    });
    const tablero = await api('GET', '/tablero', { token: await tokenDe(a.maria) });
    e.cumplenAntes = (tablero.cuerpo.cumplimiento as { cumplen: number }).cumplen;
    expect(e.cumplenAntes).toBe(1);
  },
);

Cuando(
  exacto('El superadmin revoca el de SST con el motivo «Emitido por error en la carga»'),
  async ({ mundo }) => {
    const e = estado(mundo);
    const r = await api('POST', `/certificados/${exigir(e.sst, 'SST').id}/revocar`, {
      token: await superadmin(mundo),
      cuerpo: { motivo: MOTIVO },
    });
    expect(r.estado).toBe(200);
  },
);

Cuando(exacto('Intenta revocar el de ALT'), async ({ mundo }) => {
  const e = estado(mundo);
  e.revocacionAlt = await api('POST', `/certificados/${exigir(e.alt, 'ALT').id}/revocar`, {
    token: await superadmin(mundo),
    cuerpo: { motivo: MOTIVO },
  });
});

Cuando(exacto('La admin abre Calificaciones y el Tablero'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const a = await andina(mundo);
  const sst = exigir(e.sst, 'SST');
  await iniciarSesionEnNavegador(page, a.maria);
  await page.goto('/admin/calificaciones');
  await page.getByRole('button', { name: /^Requieren acción · \d+$/ }).click();
  await page.getByRole('button', { name: 'Detalle' }).click();
  const fila = page.getByRole('row').filter({ hasText: 'Norma Quispe' }).filter({
    hasText: sst.curso.titulo,
  });
  await expect(fila).toHaveCount(1);
  const estadoFila = fila.locator('td[data-etiqueta="Estado"]');
  e.calificaciones = {
    estado: (await estadoFila.locator('.fs-etiqueta').innerText()).trim(),
    revocado: (await estadoFila.getByText('Revocado', { exact: true }).count()) === 1,
    requiereAccion: true,
  };

  await page.goto('/admin/tablero');
  const tarjeta = page
    .getByRole('listitem')
    .filter({ has: page.getByText('Cumplimiento general', { exact: true }) });
  await expect(tarjeta).toBeVisible();
  const tablero = await api('GET', '/tablero', { token: await tokenDe(a.maria) });
  const cumplimiento = tablero.cuerpo.cumplimiento as {
    cumplen: number;
    porcentaje: number | null;
  };
  e.cumplimiento = {
    ...cumplimiento,
    pantalla: (await tarjeta.locator('span').nth(1).innerText()).trim(),
  };
});

Cuando(exacto('Norma abre Mis certificados y pide el PDF de SST'), async ({ page, mundo }) => {
  const e = estado(mundo);
  const sst = exigir(e.sst, 'SST');
  const norma = exigir(e.norma, 'Norma');
  await page.context().clearCookies();
  await iniciarSesionEnNavegador(page, norma);
  await page.goto('/certificados');
  const tarjeta = page.locator(`[data-certificado="${sst.codigo}"]`);
  await expect(tarjeta).toBeVisible();
  e.misCertificados = {
    etiqueta: (await tarjeta.locator('.fs-etiqueta').innerText()).trim(),
    descargas: await tarjeta.getByRole('button', { name: /^Descargar PDF/ }).count(),
  };
  e.pdfNorma = await api('GET', `/certificados/${sst.id}/pdf`, { token: await tokenDe(norma) });
});

Cuando(exacto('La admin matricula otra vez a Norma en SST'), async ({ mundo }) => {
  const e = estado(mundo);
  e.rematricula = await api('POST', '/matriculas', {
    token: await tokenDe((await andina(mundo)).maria),
    cuerpo: { curso_id: exigir(e.sst, 'SST').curso.id, usuario_ids: [exigir(e.norma, 'Norma')] },
  });
});

Entonces(exacto('La matrícula de SST sigue en aprobado'), async ({ mundo }) => {
  const m = await bd().matricula.findUniqueOrThrow({
    where: { id: exigir(estado(mundo).matriculaSst, 'la matrícula') },
  });
  expect(m.estado).toBe('aprobado');
});

Entonces(exacto('La revocación de ALT responde 409 TRANSICION_INVALIDA'), ({ mundo }) => {
  const r = estado(mundo).revocacionAlt;
  expect(r?.estado).toBe(409);
  expect(codigoError(r)).toBe('TRANSICION_INVALIDA');
});

Entonces(
  exacto(
    'En Calificaciones, SST de Norma figura «Vencido», con «Revocado» en Certificado, y entra en «Requieren acción»',
  ),
  ({ mundo }) => {
    expect(estado(mundo).calificaciones).toEqual({
      estado: 'Vencido',
      revocado: true,
      requiereAccion: true,
    });
  },
);

Entonces(exacto('El cumplimiento ya no cuenta SST de Norma'), ({ mundo }) => {
  const e = estado(mundo);
  expect(e.cumplenAntes).toBe(1);
  expect(e.cumplimiento?.cumplen).toBe(0);
  expect(e.cumplimiento?.porcentaje).toBe(0);
  expect(e.cumplimiento?.pantalla).toBe('0 %');
});

Entonces(exacto('Norma ve SST «Revocado» sin descarga, y el PDF responde 409'), ({ mundo }) => {
  const e = estado(mundo);
  expect(e.misCertificados).toEqual({ etiqueta: 'Revocado', descargas: 0 });
  expect(e.pdfNorma?.estado).toBe(409);
  expect(e.pdfNorma?.cuerpo.error).toMatchObject({ mensaje: 'El certificado fue revocado.' });
});

Entonces(exacto('La nueva matrícula se crea'), async ({ mundo }) => {
  const e = estado(mundo);
  expect(e.rematricula?.estado).toBe(201);
  expect(e.rematricula?.cuerpo.creadas).toBe(1);
  const abiertas = await bd().matricula.findMany({
    where: { usuario_id: e.norma, curso_id: exigir(e.sst, 'SST').curso.id, estado: 'no_iniciado' },
  });
  expect(abiertas).toHaveLength(1);
});
