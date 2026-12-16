import { createHash, randomBytes, randomInt } from 'node:crypto';
import { expect } from '@playwright/test';
import { api, correosDe, type RespuestaApi } from './datos-acceso.js';
import { type Andina, bd, correoUnico, crearAndina } from './datos.js';

/**
 * Datos de los casos CP de la activación por DNI (HU-T14, #77). Cada escenario crea su propia
 * Empresa Andina con su póliza vigente, su enlace de activación (código único, como ANDINA) y sus
 * trabajadores pre_matriculados, así corren en paralelo sin tocar la semilla.
 */

const letras = (n: number): string =>
  Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[randomInt(0, 24)]).join('');

/** Fecha (UTC, 00:00) a `n` días de hoy en Lima. */
function dias(n: number): Date {
  const lima = new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);
  return new Date(new Date(`${lima}T00:00:00Z`).getTime() + n * 86_400_000);
}

export interface EmpresaActivacion {
  empresa: string;
  sede: string;
  maria: string;
  codigo: string;
  enlace: string;
  poliza: string;
  aseguradora: string;
}

/** Empresa Andina (nueva o la del escenario) con la póliza SCTR vigente y su enlace /a/{codigo}. */
export async function crearEmpresaConEnlace(existente?: Andina): Promise<EmpresaActivacion> {
  const andina = existente ?? (await crearAndina());
  const empresa = await bd().empresa.findUniqueOrThrow({
    where: { id: andina.empresa },
    select: { aseguradora_id: true },
  });
  const poliza = await bd().polizaSctr.create({
    data: {
      empresa_id: andina.empresa,
      numero: `SCTR-E2E-${letras(8)}`,
      vigencia_desde: dias(-30),
      vigencia_hasta: dias(300),
      estado: 'vigente',
      trabajadores_planilla: 0,
    },
  });
  const codigo = `AND-${letras(8)}`;
  const enlace = await bd().enlaceActivacion.create({
    data: {
      empresa_id: andina.empresa,
      poliza_id: poliza.id,
      codigo,
      url: `https://escuela.e2e.test/a/${codigo}`,
      qr_png_key: `qr/${codigo}.png`,
      activo: true,
    },
  });
  return {
    empresa: andina.empresa,
    sede: andina.sedes.lima,
    maria: andina.maria,
    codigo,
    enlace: enlace.id,
    poliza: poliza.id,
    aseguradora: empresa.aseguradora_id,
  };
}

/** PIN de los escenarios (CP-ACT-03) y el nuevo de «Olvidé mi PIN» (CP-ACT-27). */
export const PIN = '274915';
export const PIN_NUEVO = '583920';

/** Documento al azar que no comparte 4 dígitos seguidos con los PIN de prueba (RN-ACT-07). */
export function documentoLibre(prefijo: string, largo: number): string {
  for (;;) {
    const d =
      prefijo +
      String(randomInt(0, 10 ** (largo - prefijo.length))).padStart(largo - prefijo.length, '0');
    const choca = [PIN, PIN_NUEVO].some((p) =>
      [0, 1, 2].some((i) => d.includes(p.slice(i, i + 4))),
    );
    if (!choca) return d;
  }
}

export interface Trabajador {
  id: string;
  documento: string;
  tipo: 'dni' | 'ce';
}

/** Trabajador pre_matriculado en la planilla vigente (como lo deja Emifast, CP-ACT-01). */
export async function crearPrematriculado(
  e: EmpresaActivacion,
  o: {
    documento?: string;
    tipo?: 'dni' | 'ce';
    nombres?: string;
    paterno?: string;
    materno?: string;
  } = {},
): Promise<Trabajador> {
  const documento = o.documento ?? documentoLibre('4', 8);
  const u = await bd().usuario.create({
    data: {
      empresa_id: e.empresa,
      sede_id: e.sede,
      tipo_documento: o.tipo ?? 'dni',
      nro_documento: documento,
      nombres: o.nombres ?? 'Juan Alberto',
      apellido_paterno: o.paterno ?? 'Quispe',
      apellido_materno: o.materno ?? 'Mamani',
      estado: 'pre_matriculado',
      origen: 'emifast',
      debe_cambiar_password: false,
    },
  });
  await bd().planillaTrabajador.create({
    data: { poliza_id: e.poliza, usuario_id: u.id, alta_en: dias(-30) },
  });
  return { id: u.id, documento, tipo: o.tipo ?? 'dni' };
}

/**
 * Solicitud aprobada como la deja HU-A14 (#78; RN-ACT-10): usuario pre_matriculado de origen
 * solicitud con el correo verificado, activación en el paso PIN y el enlace personal del correo de
 * aprobación (token_acceso solicitud_aprobada de 7 días).
 */
export async function crearAprobado(
  e: EmpresaActivacion,
  documento = documentoLibre('7', 8),
): Promise<Trabajador & { email: string; token: string }> {
  const email = correoUnico('carla.rojas');
  const u = await bd().usuario.create({
    data: {
      empresa_id: e.empresa,
      sede_id: e.sede,
      tipo_documento: 'dni',
      nro_documento: documento,
      nombres: 'Carla',
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      email,
      correo_verificado_en: new Date(),
      estado: 'pre_matriculado',
      origen: 'solicitud',
      debe_cambiar_password: false,
    },
  });
  await bd().solicitudAcceso.create({
    data: {
      empresa_id: e.empresa,
      enlace_id: e.enlace,
      tipo_documento: 'dni',
      nro_documento: documento,
      nombres: 'Carla',
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      cargo: 'Operaria',
      sede_id: e.sede,
      correo: email,
      estado: 'aprobada',
      usuario_id: u.id,
      inclusion_sctr: 'pendiente',
    },
  });
  await bd().activacion.create({
    data: { usuario_id: u.id, enlace_id: e.enlace, canal_origen: 'solicitud', paso: 'pin' },
  });
  const token = randomBytes(32).toString('base64url');
  await bd().tokenAcceso.create({
    data: {
      usuario_id: u.id,
      empresa_id: e.empresa,
      tipo: 'solicitud_aprobada',
      token_hash: createHash('sha256').update(token).digest('hex'),
      expira_en: new Date(Date.now() + 7 * 86_400_000),
      creado_en: new Date(Date.now() - 60_000),
    },
  });
  return { id: u.id, documento, tipo: 'dni', email, token };
}

/**
 * Un celular para las llamadas directas a la API: su cookie de dispositivo (RN-ACT-03 limita por IP
 * y dispositivo) y la cookie de la activación que deja el paso 3.
 */
export class Celular {
  readonly galleta: Record<string, string> = {
    novit_activacion_equipo: `e2e${randomBytes(12).toString('hex')}`,
  };

  /** `base`: otra API, p. ej. la API controlada del escenario (T-55 #374). */
  constructor(private readonly base?: string) {}

  async post(ruta: string, cuerpo: unknown = {}): Promise<RespuestaApi> {
    return api('POST', `/public/activacion${ruta}`, {
      cuerpo,
      galleta: this.galleta,
      ...(this.base !== undefined ? { base: this.base } : {}),
    });
  }

  async get(ruta: string): Promise<RespuestaApi> {
    return api('GET', `/public/activacion${ruta}`, {
      galleta: this.galleta,
      ...(this.base !== undefined ? { base: this.base } : {}),
    });
  }
}

/** Pasos 1 a 3 por la API hasta el correo; devuelve el desafío. */
export async function hastaCorreo(
  cel: Celular,
  e: Pick<EmpresaActivacion, 'codigo'>,
  t: Trabajador,
): Promise<string> {
  const b = await cel.post(`/${e.codigo}/buscar`, {
    tipo_documento: t.tipo,
    nro_documento: t.documento,
  });
  expect(b.estado).toBe(200);
  const desafio = b.cuerpo.desafio_id as string;
  const i = await cel.post(`/${desafio}/identidad`, { segundo_apellido: 'Mamani' });
  expect(i.estado).toBe(200);
  return desafio;
}

/** Hasta el paso del PIN por la API. */
export async function hastaPin(
  cel: Celular,
  e: Pick<EmpresaActivacion, 'codigo'>,
  t: Trabajador,
  email = correoUnico('juan.quispe'),
): Promise<string> {
  const desafio = await hastaCorreo(cel, e, t);
  expect((await cel.post(`/${desafio}/correo`, { correo: email })).estado).toBe(200);
  const codigo = await codigoDe(email);
  expect((await cel.post(`/${desafio}/codigo`, { codigo })).estado).toBe(204);
  return desafio;
}

/** Último código de 6 dígitos que llegó a `email`, con al menos `minimo` correos. */
export async function codigoDe(email: string, minimo = 1): Promise<string> {
  let codigo = '';
  await expect
    .poll(async () => {
      const lista = await correosDe(email);
      codigo = lista.at(-1)?.texto.match(/\b(\d{6})\b/)?.[1] ?? '';
      return lista.length >= minimo && codigo !== '';
    })
    .toBe(true);
  return codigo;
}

/** Enlace personal /a/enlace/{token} del último correo de `email`. */
export async function enlaceAprobadoDe(email: string, minimo = 1): Promise<string> {
  let token = '';
  await expect
    .poll(async () => {
      const lista = await correosDe(email);
      token = lista.at(-1)?.texto.match(/\/a\/enlace\/([\w-]+)/)?.[1] ?? '';
      return lista.length >= minimo && token !== '';
    })
    .toBe(true);
  return token;
}

/** Envíos registrados de una plantilla para un usuario (los avisos al admin no salen de noche). */
export async function enviosDe(usuario: string, clave: string): Promise<{ canal: string }[]> {
  return bd().envioMensaje.findMany({
    where: { usuario_id: usuario, plantilla: { clave } },
    select: { canal: true },
  });
}
