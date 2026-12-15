/**
 * Datos de los casos de la API de Emifast (HU-E01, #76). Cada escenario crea su propia aseguradora
 * con su integración Emifast conectada (client_id, client_secret y URL de retorno propios) y su curso
 * base, así no depende de la semilla ni de otros escenarios. Los números fijos del .feature que son
 * únicos en toda la plataforma (RUC 20512345671, póliza SCTR-2026-004512, código ANDINA) ya los usa
 * la semilla: el escenario usa los suyos y conserva el resto (razón social, DNI, nombres).
 *
 * Los retornos a Emifast se guardan como JSON en CARPETA_EMIFAST (EMIFAST_DRIVER=local). Las tareas
 * de las 23:59 y de cada 6 horas se corren a mano con `tarea-emifast` (apps/api), con `--ahora` y
 * limitadas a la integración del escenario.
 */
import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect } from '@playwright/test';
import { api, crearEmpresa, JWT_SECRETO_E2E, type RespuestaApi } from './datos-acceso.js';
import { crearCategoria, crearCurso, type CursoE2e } from './datos-cursos.js';
import { CLAVE_CIFRADO_E2E, guardarSecretosDe } from './datos-integraciones.js';
import { DIRECTORIO_ARCHIVOS } from './datos-reproductor.js';
import { bd } from './datos.js';
import { ARCHIVO_DNS, CARPETA_CORREOS, CARPETA_EMIFAST, CARPETA_WHATSAPP } from './rutas.js';

const URL_WEB = process.env.E2E_URL_WEB ?? 'http://localhost:3000';
const TAREA = resolve(import.meta.dirname, '../../apps/api/dist/tarea-emifast.js');

export interface Emifast {
  aseguradora: string;
  integracion: string;
  clientId: string;
  secreto: string;
  token: string;
  /** URL de retorno propia del escenario: separa sus envíos de los de otros. */
  webhook: string;
  /** Curso base de la aseguradora (SST en el piloto, decisión #16). */
  cursoBase: CursoE2e;
  categoria: string;
}

/** RUC válido (RN-ORG-01, módulo 11 de SUNAT) que no choca con otros escenarios. */
export function rucAleatorio(): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  for (;;) {
    const base = `20${String(randomInt(10_000_000, 99_999_999))}`;
    const suma = pesos.reduce((s, p, i) => s + p * Number(base.charAt(i)), 0);
    const resto = 11 - (suma % 11);
    const verificador = resto === 10 ? 0 : resto === 11 ? 1 : resto;
    return `${base}${String(verificador)}`;
  }
}

export const polizaAleatoria = (): string => `SCTR-E2E-${randomUUID().slice(0, 12)}`;
export const dniAleatorio = (): string => String(randomInt(10_000_000, 99_999_999));

/** Aseguradora nueva con su Emifast conectado, su curso base SST y un token vigente. */
export async function prepararEmifast(): Promise<Emifast> {
  const empresa = await crearEmpresa('Empresa Semilla S.A.C.');
  const { aseguradora_id: aseguradora } = await bd().empresa.update({
    where: { id: empresa },
    data: { estado: 'suspendida' },
  });
  const categoria = await crearCategoria('SST');
  const cursoBase = await crearCurso({
    titulo: `Seguridad y Salud en el Trabajo ${randomUUID().slice(0, 6)}`,
    categoria: categoria.id,
    empresa: null,
    obligatorio: true,
  });
  await bd().aseguradora.update({
    where: { id: aseguradora },
    data: { curso_base_id: cursoBase.id },
  });
  const clientId = `emifast-${randomUUID().slice(0, 8)}`;
  const secreto = randomBytes(24).toString('base64url');
  const webhook = `https://retorno.emifast.test/${randomUUID()}`;
  const fila = await bd().integracion.create({
    data: {
      tipo: 'emifast',
      aseguradora_id: aseguradora,
      activa: true,
      estado: 'conectada',
      config: {
        url_base: 'https://api.emifast.test/v1',
        client_id: clientId,
        webhook_url: webhook,
        hora_retorno: '23:59',
      },
      secretos_cifrados: new Uint8Array(0),
    },
  });
  await guardarSecretosDe(fila.id, { client_secret: secreto });
  const token = await pedirToken(clientId, secreto);
  expect(token.estado, JSON.stringify(token.cuerpo)).toBe(200);
  return {
    aseguradora,
    integracion: fila.id,
    clientId,
    secreto,
    token: String(token.cuerpo.access_token),
    webhook,
    cursoBase,
    categoria: categoria.id,
  };
}

export const pedirToken = (clientId: string, secreto: string): Promise<RespuestaApi> =>
  api('POST', '/oauth/token', {
    cuerpo: { grant_type: 'client_credentials', client_id: clientId, client_secret: secreto },
  });

export const firmar = (secreto: string, cuerpo: string): string =>
  createHmac('sha256', secreto).update(cuerpo).digest('hex');

/** Llamada firmada a /v1/emifast (X-Firma e Idempotency-Key). */
export async function emifast(
  e: Emifast,
  metodo: 'GET' | 'PUT' | 'POST',
  ruta: string,
  cuerpo?: unknown,
  opciones: { clave?: string; firma?: string; token?: string } = {},
): Promise<RespuestaApi> {
  const texto = cuerpo === undefined ? '' : JSON.stringify(cuerpo);
  const cabeceras: Record<string, string> = {
    authorization: `Bearer ${opciones.token ?? e.token}`,
  };
  if (metodo !== 'GET') {
    cabeceras['content-type'] = 'application/json';
    cabeceras['x-firma'] = opciones.firma ?? firmar(e.secreto, texto);
    cabeceras['idempotency-key'] = opciones.clave ?? randomUUID();
  }
  const r = await fetch(`${process.env.E2E_URL_API ?? 'http://localhost:4000'}/v1/emifast${ruta}`, {
    method: metodo,
    headers: cabeceras,
    ...(metodo === 'GET' ? {} : { body: texto }),
  });
  const respuesta = await r.text();
  return {
    estado: r.status,
    cuerpo: respuesta === '' ? {} : (JSON.parse(respuesta) as Record<string, unknown>),
    cookies: {},
  };
}

/** Cuerpo del PUT de una empresa con su póliza y su admin. */
export function cuerpoEmpresa(
  poliza: string,
  admin: Record<string, unknown> | null = {
    nro_documento: dniAleatorio(),
    nombres: 'María',
    apellido_paterno: 'Fuentes',
    apellido_materno: 'Ríos',
    email: `maria.fuentes.${randomUUID().slice(0, 6)}@andina.test`,
  },
  vigencia: { desde: string; hasta: string } = { desde: '2026-01-01', hasta: '2026-12-31' },
): Record<string, unknown> {
  return {
    razon_social: 'Empresa Andina S.A.C.',
    rubro: 'mineria',
    emifast_id: `EMP-${randomUUID().slice(0, 6)}`,
    poliza_sctr: { numero: poliza, vigencia_desde: vigencia.desde, vigencia_hasta: vigencia.hasta },
    ...(admin === null ? {} : { admin }),
    sedes: ['Planta Lima', 'Unidad Minera Sur'],
  };
}

export interface EmpresaEmifast {
  ruc: string;
  poliza: string;
  empresa: string;
  admin: string | null;
}

/** Crea la empresa por PUT /emifast/empresas/{ruc}. */
export async function crearEmpresaEmifast(
  e: Emifast,
  admin?: Record<string, unknown> | null,
): Promise<EmpresaEmifast> {
  const ruc = rucAleatorio();
  const poliza = polizaAleatoria();
  const r = await emifast(e, 'PUT', `/empresas/${ruc}`, cuerpoEmpresa(poliza, admin));
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(200);
  const empresa = String(r.cuerpo.empresa_id);
  const a = await bd().usuario.findFirst({
    where: { empresa_id: empresa, roles: { some: { rol: { clave: 'admin_empresa' } } } },
    select: { id: true },
  });
  return { ruc, poliza, empresa, admin: a?.id ?? null };
}

/** Espera a que el lote salga de la cola y devuelve su resultado (GET /emifast/lotes/{id}). */
export async function esperarLote(e: Emifast, loteId: string): Promise<Record<string, unknown>> {
  let lote: Record<string, unknown> = {};
  await expect
    .poll(
      async () => {
        const r = await emifast(e, 'GET', `/lotes/${loteId}`);
        lote = r.cuerpo;
        return String(r.cuerpo.estado);
      },
      { timeout: 30_000 },
    )
    .toMatch(/^procesado/);
  return lote;
}

/** Envía la planilla, espera el lote y devuelve su id. */
export async function enviarPlanilla(
  e: Emifast,
  destino: { ruc: string; poliza: string },
  trabajadores: unknown[],
): Promise<string> {
  const r = await emifast(e, 'POST', `/empresas/${destino.ruc}/trabajadores`, {
    poliza_numero: destino.poliza,
    trabajadores,
  });
  expect(r.estado, JSON.stringify(r.cuerpo)).toBe(202);
  const id = String(r.cuerpo.lote_id);
  await esperarLote(e, id);
  return id;
}

export const trabajador = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  nro_documento: dniAleatorio(),
  nombres: 'Norma',
  apellido_paterno: 'Quispe',
  apellido_materno: 'Huamán',
  ...extra,
});

export interface EnvioEmifast {
  url: string;
  evento: string;
  idempotencyKey: string;
  datos: Record<string, unknown>;
  firma: string;
  cuerpo: string;
}

/** Envíos a la URL de retorno del escenario, del más antiguo al más reciente. */
export async function enviosAEmifast(e: Emifast): Promise<EnvioEmifast[]> {
  const archivos = await readdir(CARPETA_EMIFAST).catch(() => [] as string[]);
  const leidos = await Promise.all(
    archivos
      .filter((a) => a.endsWith('.json'))
      .sort()
      .map(async (a) => {
        try {
          return JSON.parse(await readFile(join(CARPETA_EMIFAST, a), 'utf8')) as EnvioEmifast;
        } catch {
          return null;
        }
      }),
  );
  return leidos.filter((x) => x !== null && x.url === e.webhook) as EnvioEmifast[];
}

/** Corre `tarea-emifast` (sincronización de 6 horas o retorno de las 23:59) para el escenario. */
export async function correrTareaEmifast(
  e: Emifast,
  tarea: 'sincronizar' | 'retorno',
  ahora: Date,
): Promise<Record<string, unknown>[]> {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [TAREA, `--${tarea}`, `--integracion=${e.integracion}`, `--ahora=${ahora.toISOString()}`],
    {
      cwd: resolve(import.meta.dirname, '../../apps/api'),
      env: {
        ...process.env,
        APP_ENTORNO: 'local',
        COLAS_DRIVER: 'local',
        ARCHIVOS_DRIVER: 'local',
        ARCHIVOS_LOCAL_DIRECTORIO: DIRECTORIO_ARCHIVOS,
        CORREO_DRIVER: 'local',
        CORREO_LOCAL_DIRECTORIO: CARPETA_CORREOS,
        JWT_SECRETO: JWT_SECRETO_E2E,
        WEB_ORIGEN: URL_WEB,
        SECRETOS_CLAVE_CIFRADO: CLAVE_CIFRADO_E2E,
        WHATSAPP_DRIVER: 'local',
        WHATSAPP_LOCAL_DIRECTORIO: CARPETA_WHATSAPP,
        DNS_DRIVER: 'local',
        DNS_LOCAL_ARCHIVO: ARCHIVO_DNS,
        EMIFAST_DRIVER: 'local',
        EMIFAST_LOCAL_DIRECTORIO: CARPETA_EMIFAST,
      },
      timeout: 90_000,
    },
  );
  return JSON.parse(stdout.trim().split('\n').at(-1) ?? '[]') as Record<string, unknown>[];
}

export interface UsuarioEmifast {
  id: string;
  estado: string;
  origen: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string | null;
  email: string | null;
  celular: string | null;
  puesto_id: string | null;
  roles: { rol: { clave: string } }[];
  matriculas: { id: string; curso_id: string; estado: string; origen: string }[];
}

/** Usuario de la empresa por DNI, con sus roles y matrículas. */
export async function usuarioPorDni(empresa: string, dni: string): Promise<UsuarioEmifast> {
  const u = await bd().usuario.findFirstOrThrow({
    where: { empresa_id: empresa, nro_documento: dni },
    include: {
      roles: { include: { rol: { select: { clave: true } } } },
      matriculas: { select: { id: true, curso_id: true, estado: true, origen: true } },
    },
  });
  return {
    id: u.id,
    estado: u.estado,
    origen: u.origen,
    nombres: u.nombres,
    apellido_paterno: u.apellido_paterno,
    apellido_materno: u.apellido_materno,
    email: u.email,
    celular: u.celular,
    puesto_id: u.puesto_id,
    roles: u.roles.map((r) => ({ rol: { clave: r.rol.clave } })),
    matriculas: u.matriculas.map((m) => ({ ...m })),
  };
}

/** Envíos de correo o WhatsApp (envio_mensaje) del usuario, con su plantilla y su canal. */
export async function enviosDe(usuario: string): Promise<{ plantilla: string; canal: string }[]> {
  const filas = await bd().envioMensaje.findMany({
    where: { usuario_id: usuario },
    orderBy: { creado_en: 'asc' },
    include: { plantilla: { select: { clave: true } } },
  });
  return filas.map((f) => ({ plantilla: f.plantilla.clave, canal: f.canal }));
}

/** Admin de la aseguradora (sin empresa), activo y con correo: recibe los avisos de RN-USR-09. */
export async function crearAdminAseguradora(aseguradora: string): Promise<string> {
  const u = await bd().usuario.create({
    data: {
      aseguradora_id: aseguradora,
      empresa_id: null,
      tipo_documento: 'dni',
      nro_documento: dniAleatorio(),
      nombres: 'Lucía',
      apellido_paterno: 'Paredes',
      email: `lucia.paredes.${randomUUID().slice(0, 8)}@feseguros.test`,
      debe_cambiar_password: false,
      estado: 'activo',
      origen: 'manual',
    },
  });
  const rol = await bd().rol.findUniqueOrThrow({ where: { clave: 'admin_aseguradora' } });
  await bd().usuarioRol.create({ data: { usuario_id: u.id, rol_id: rol.id } });
  return u.id;
}
