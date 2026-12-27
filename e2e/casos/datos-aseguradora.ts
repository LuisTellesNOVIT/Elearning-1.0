/**
 * Datos de Activación por empresa (HU-S05, #79): admin de aseguradora con login real (2FA por
 * correo), empresas con planilla y % de activación, inclusiones SCTR (RN-ACT-11) y la revisión de
 * «sin arranque» (RN-ACT-15) corrida a mano con `--ahora` y `--empresa`, como las demás tareas.
 * Se escribe como dueño de las tablas (sin RLS), igual que la semilla (#54).
 */
import { execFile } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { hash } from '@node-rs/argon2';
import { expect, type Page } from '@playwright/test';
import { api, conCompania, cantidadCodigos2fa, ultimoCodigo2fa } from './datos-acceso.js';
import { crearEmpresaConEnlace, type EmpresaActivacion } from './datos-activacion.js';
import { momentoDeDia } from './datos-automatizaciones.js';
import { entornoTareas } from './datos-certificados.js';
import { bd, CLAVE_E2E, crearAndina, dniAleatorio } from './datos.js';

const TAREA = resolve(import.meta.dirname, '../../apps/api/dist/tarea-sin-arranque.js');
const DIA_MS = 86_400_000;

export interface CuentaAseguradora {
  id: string;
  email: string;
}

/** Admin de la aseguradora (sin empresa), activo, con correo y clave para el login real. */
export async function adminDeAseguradora(
  aseguradora: string,
  nombres = 'Lucía',
): Promise<CuentaAseguradora> {
  const email = `${nombres.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')}.paredes.${randomUUID().slice(0, 8)}@feseguros.test`;
  const u = await bd().usuario.create({
    data: {
      aseguradora_id: aseguradora,
      empresa_id: null,
      tipo_documento: 'dni',
      nro_documento: dniAleatorio(),
      nombres,
      apellido_paterno: 'Paredes',
      email,
      correo_verificado_en: new Date(),
      password_hash: await hash(CLAVE_E2E),
      debe_cambiar_password: false,
      estado: 'activo',
      origen: 'manual',
    },
  });
  const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'admin_aseguradora' } });
  await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
  return { id: u.id, email };
}

/** Token del admin de aseguradora: login y código 2FA por correo (RN-SEG-03). */
export async function tokenAseguradora(c: CuentaAseguradora): Promise<string> {
  const antes = await cantidadCodigos2fa(c.email);
  const login = await api('POST', '/auth/login', {
    cuerpo: { identificador: c.email, clave: CLAVE_E2E },
  });
  expect(login.estado, JSON.stringify(login.cuerpo)).toBe(200);
  let cuerpo = login.cuerpo;
  if (cuerpo.requiere_2fa === true) {
    const verificado = await api('POST', '/auth/2fa/verificar', {
      cuerpo: { desafio_id: cuerpo.desafio_id, codigo: await ultimoCodigo2fa(c.email, antes + 1) },
    });
    expect(verificado.estado, JSON.stringify(verificado.cuerpo)).toBe(200);
    cuerpo = verificado.cuerpo;
  }
  return String(cuerpo.access_token);
}

/** Inicia sesión en el navegador con el login real (la cookie del refresh queda en la página). */
export async function aseguradoraEnNavegador(page: Page, c: CuentaAseguradora): Promise<void> {
  const antes = await cantidadCodigos2fa(c.email);
  const login = await page.request.post('/v1/auth/login', {
    data: { identificador: c.email, clave: CLAVE_E2E },
  });
  expect(login.status()).toBe(200);
  const cuerpo = (await login.json()) as { requiere_2fa?: boolean; desafio_id?: string };
  if (cuerpo.requiere_2fa === true) {
    const verificado = await page.request.post('/v1/auth/2fa/verificar', {
      data: { desafio_id: cuerpo.desafio_id, codigo: await ultimoCodigo2fa(c.email, antes + 1) },
    });
    expect(verificado.status()).toBe(200);
  }
}

/** Fecha (00:00 UTC) de hoy en Lima más `dias`. Las columnas de póliza son fechas sin hora. */
export function diaLima(dias: number): Date {
  const lima = new Date(Date.now() - 5 * 3_600_000);
  return new Date(
    Date.UTC(lima.getUTCFullYear(), lima.getUTCMonth(), lima.getUTCDate()) + dias * DIA_MS,
  );
}

/**
 * Empresa con su póliza vigente, su enlace y `total` trabajadores en la planilla, `activos` de
 * ellos con su cuenta activada (RN-ACT-13). `emitida`: días desde emitida_en (null = no llegó y
 * cuenta vigencia_desde, decisión #41).
 */
export async function empresaConPlanilla(
  aseguradora: string,
  o: { nombre: string; total: number; activos: number; emitida: number | null; vigencia?: number },
): Promise<EmpresaActivacion & { razon: string; numero: string }> {
  const andina = await crearAndina();
  await bd().empresa.update({
    where: { id: andina.empresa },
    data: { aseguradora_id: aseguradora, razon_social: o.nombre },
  });
  const e = await crearEmpresaConEnlace(andina);
  const poliza = await bd().polizaSctr.update({
    where: { id: e.poliza },
    data: {
      emitida_en: o.emitida === null ? null : diaLima(-o.emitida),
      vigencia_desde: diaLima(-(o.vigencia ?? 30)),
      trabajadores_planilla: o.total,
    },
  });
  for (let i = 0; i < o.total; i += 1) {
    const u = await bd().usuario.create({
      data: {
        empresa_id: e.empresa,
        sede_id: e.sede,
        tipo_documento: 'dni',
        nro_documento: dniAleatorio(),
        nombres: 'Trabajador',
        apellido_paterno: `Planilla ${String(i + 1)}`,
        estado: i < o.activos ? 'activo' : 'pre_matriculado',
        origen: 'emifast',
        debe_cambiar_password: false,
      },
    });
    await bd().planillaTrabajador.create({
      data: { poliza_id: e.poliza, usuario_id: u.id, alta_en: diaLima(-30) },
    });
  }
  return { ...e, aseguradora, razon: o.nombre, numero: poliza.numero };
}

export interface InclusionE2e {
  id: string;
  dni: string;
  usuario: string;
  nombres: string;
}

/** Solicitud aprobada fuera de planilla, con su cuenta activa y su inclusión (RN-ACT-10, 11). */
export async function crearInclusion(
  e: { empresa: string; enlace: string; sede: string },
  estado: 'pendiente' | 'enviada_emifast',
  nombres = 'Carla',
): Promise<InclusionE2e> {
  const dni = String(randomInt(40_000_000, 49_999_999));
  const correo = `${nombres.toLowerCase()}.rojas.${dni}@andina.test`;
  const u = await bd().usuario.create({
    data: {
      empresa_id: e.empresa,
      sede_id: e.sede,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres,
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      email: correo,
      correo_verificado_en: new Date(),
      estado: 'activo',
      origen: 'solicitud',
      debe_cambiar_password: false,
    },
  });
  const s = await bd().solicitudAcceso.create({
    data: {
      empresa_id: e.empresa,
      enlace_id: e.enlace,
      tipo_documento: 'dni',
      nro_documento: dni,
      nombres,
      apellido_paterno: 'Rojas',
      apellido_materno: 'Vega',
      cargo: 'Operaria',
      sede_id: e.sede,
      correo,
      estado: 'aprobada',
      resuelto_en: new Date(),
      usuario_id: u.id,
      inclusion_sctr: estado,
    },
  });
  return { id: s.id, dni, usuario: u.id, nombres };
}

/** Enlace y sede de una empresa creada por Emifast (PUT /emifast/empresas crea ambos). */
export async function enlaceYSede(empresa: string): Promise<{ enlace: string; sede: string }> {
  const enlace = await bd().enlaceActivacion.findFirstOrThrow({
    where: { empresa_id: empresa },
    select: { id: true },
  });
  const sede = await bd().sede.findFirstOrThrow({
    where: { empresa_id: empresa },
    select: { id: true },
  });
  return { enlace: enlace.id, sede: sede.id };
}

export interface FilaEmpresa {
  empresa_id: string;
  razon_social: string;
  trabajadores_planilla: number;
  activados: number;
  porcentaje: number;
  fuera_de_planilla: number;
  estado: string;
  aseguradora: { id: string };
}

export interface ResumenAseguradora {
  empresas: FilaEmpresa[];
  inclusiones: { id: string; empresa_id: string; estado: string }[];
}

/** GET /aseguradora/activacion con el token dado. */
export async function resumenAseguradora(
  token: string,
  /** El superadmin elige la compañía (T-173 #626). */
  compania?: string,
): Promise<ResumenAseguradora> {
  const r = await api('GET', '/aseguradora/activacion', {
    token,
    ...(compania === undefined ? {} : { cabeceras: await conCompania(compania) }),
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  return r.cuerpo as unknown as ResumenAseguradora;
}

export interface ResumenSinArranque {
  revisadas: number;
  sin_arranque: number;
  avisos: number;
}

/**
 * Corre la revisión diaria de «sin arranque» (dist/tarea-sin-arranque.js) limitada a las empresas
 * del escenario. Corre de día en Lima: de noche los correos esperan a las 07:00 (RN-NOT-02).
 */
export async function correrSinArranque(empresas: string[]): Promise<ResumenSinArranque> {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [TAREA, `--ahora=${momentoDeDia().toISOString()}`, ...empresas.map((e) => `--empresa=${e}`)],
    { cwd: resolve(import.meta.dirname, '../../apps/api'), env: entornoTareas(), timeout: 90_000 },
  );
  return JSON.parse(stdout.trim().split('\n').at(-1) ?? '{}') as ResumenSinArranque;
}
