/**
 * Datos y ayudas de los casos de HU-T08 · Certificados (#70): certificados con fechas exactas
 * (creados como dueño de las tablas, igual que la semilla), y el job diario de certificados corrido
 * a mano con `tarea-certificados` (apps/api), con el momento fijo (`--ahora`) y limitado a la
 * empresa del escenario (`--empresa`), así no toca los datos de los otros escenarios.
 */
import { execFile } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { bd } from './datos.js';
import { JWT_SECRETO_E2E } from './datos-acceso.js';
import { DIRECTORIO_ARCHIVOS } from './datos-reproductor.js';
import { CLAVE_CIFRADO_E2E } from './datos-integraciones.js';
import { ARCHIVO_DNS, CARPETA_CORREOS, CARPETA_WHATSAPP } from './rutas.js';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const DIA_MS = 86_400_000;
const TAREA = resolve(import.meta.dirname, '../../apps/api/dist/tarea-certificados.js');
const URL_WEB = process.env.E2E_URL_WEB ?? 'http://localhost:3000';

/** «2026-12-05» → la fecha a la medianoche UTC (como las columnas DATE). */
export const dia = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
export const isoDia = (d: Date): string => d.toISOString().slice(0, 10);
export const sumarDias = (d: Date, n: number): Date => new Date(d.getTime() + n * DIA_MS);

/** Misma fecha `meses` después (RN-CER-02); el 29/02 pasa al 28/02. */
export function sumarMeses(d: Date, meses: number): Date {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + meses;
  const ultimo = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), ultimo)));
}

/** 00:05 de Lima de un día (05:05 UTC): la hora del job diario. */
export const a005 = (d: Date): string => `${isoDia(d)}T05:05:00Z`;

/** 07:00 de Lima de un día (12:00 UTC): cuando salen los avisos del job de las 00:05 (RN-NOT-02). */
export const a700 = (d: Date): string => `${isoDia(d)}T12:00:00Z`;

export interface ResumenTarea {
  emitidos: number;
  por_vencer: number;
  vencidos: number;
  recertificaciones: number;
  avisos: number;
}

/**
 * Corre el job diario de certificados (`pnpm --filter @novit/api tarea:certificados`) con la base y
 * las carpetas de la API de la e2e, para las empresas del escenario. `envios` fija el reloj de las
 * notificaciones de la corrida (p. ej. las 07:00 de ese día); sin él, los avisos salen con la hora
 * real y de noche esperan a las 07:00 (RN-NOT-02, #338).
 */
export async function correrTarea(
  empresas: string[],
  ahora?: string,
  envios?: string,
): Promise<ResumenTarea> {
  const argumentos = [
    TAREA,
    ...empresas.map((e) => `--empresa=${e}`),
    ...(ahora === undefined ? [] : [`--ahora=${ahora}`]),
    ...(envios === undefined ? [] : [`--envios=${envios}`]),
  ];
  const { stdout } = await promisify(execFile)(process.execPath, argumentos, {
    cwd: resolve(import.meta.dirname, '../../apps/api'),
    env: entornoTareas(),
    timeout: 90_000,
  });
  const ultima = stdout.trim().split('\n').at(-1) ?? '{}';
  return JSON.parse(ultima) as ResumenTarea;
}

/**
 * Entorno de las tareas de la API corridas a mano (`dist/tarea-*.js`): la base y las carpetas de la
 * API de la e2e. Lo usan también las automatizaciones (HU-A08 #81, datos-automatizaciones.ts).
 */
export function entornoTareas(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    APP_ENTORNO: 'local',
    COLAS_DRIVER: 'local',
    ARCHIVOS_DRIVER: 'local',
    ARCHIVOS_LOCAL_DIRECTORIO: DIRECTORIO_ARCHIVOS,
    CORREO_DRIVER: 'local',
    CORREO_LOCAL_DIRECTORIO: CARPETA_CORREOS,
    JWT_SECRETO: JWT_SECRETO_E2E,
    WEB_ORIGEN: URL_WEB,
    // Como la API de la e2e (playwright.config.ts): los avisos por WhatsApp (#75) leen los
    // secretos cifrados de la integración y se guardan como JSON, sin red (#95 B7).
    SECRETOS_CLAVE_CIFRADO: CLAVE_CIFRADO_E2E,
    WHATSAPP_DRIVER: 'local',
    WHATSAPP_LOCAL_DIRECTORIO: CARPETA_WHATSAPP,
    DNS_DRIVER: 'local',
    DNS_LOCAL_ARCHIVO: ARCHIVO_DNS,
  };
}

export type EstadoCertificado = 'vigente' | 'por_vencer' | 'vencido' | 'revocado';

/** Código de RN-CER-03: FS-<CURSO>-<AÑO>-<8 en base32 Crockford>. */
export function codigoCertificado(curso: string, anio: number): string {
  const sufijo = Array.from({ length: 8 }, () => CROCKFORD[randomInt(0, 32)]).join('');
  return `FS-${curso}-${String(anio)}-${sufijo}`;
}

/** Certificado de la matrícula con fechas exactas. */
export async function certificarEn(
  matricula: string,
  d: { estado: EstadoCertificado; emitido: Date; vence?: Date; codigo?: string; nota?: number },
): Promise<{ id: string; codigo: string }> {
  const m = await bd().matricula.findUniqueOrThrow({
    where: { id: matricula },
    include: { curso: { select: { codigo: true } } },
  });
  const codigo = d.codigo ?? codigoCertificado(m.curso.codigo, d.emitido.getUTCFullYear());
  const c = await bd().certificado.create({
    data: {
      empresa_id: m.empresa_id,
      matricula_id: m.id,
      usuario_id: m.usuario_id,
      curso_id: m.curso_id,
      codigo,
      nota: d.nota ?? 16,
      emitido_en: d.emitido,
      vence_en: d.vence ?? sumarMeses(d.emitido, 12),
      estado: d.estado,
      pdf_key: `certificados/e2e/${codigo}.pdf`,
      hash_verificacion: createHash('sha256').update(codigo).digest('hex'),
    },
  });
  return { id: c.id, codigo };
}

/** Matrícula aprobada (o vencida), con avance 100 % y nota. */
export async function matriculaAprobada(d: {
  empresa: string;
  usuario: string;
  curso: string;
  estado?: 'aprobado' | 'vencido';
  nota?: number;
}): Promise<string> {
  return (
    await bd().matricula.create({
      data: {
        empresa_id: d.empresa,
        usuario_id: d.usuario,
        curso_id: d.curso,
        origen: 'admin',
        estado: d.estado ?? 'aprobado',
        avance_pct: 100,
        nota_final: d.nota ?? 16,
        nota_minima: 14,
        version_curso: 1,
      },
    })
  ).id;
}

/** Avisos por correo (envio_mensaje) del usuario, con la clave de su plantilla. */
export async function avisosDe(usuario: string): Promise<string[]> {
  const envios = await bd().envioMensaje.findMany({
    where: { usuario_id: usuario },
    include: { plantilla: { select: { clave: true } } },
  });
  return envios.map((e) => e.plantilla.clave);
}

export interface PdfLeido {
  texto: string;
  ancho: number;
  alto: number;
  /** Imágenes dibujadas en la página (logo de FeSeguros y, si tiene, el de la empresa). */
  imagenes: number;
  /** Contenido del QR, leído de la página dibujada como lo leería la cámara de un celular. */
  qr: string | null;
}

/** Lee el PDF del certificado con pdf.js: texto, tamaño, imágenes y el QR dibujado (jsQR). */
export async function leerPdfCertificado(bytes: Uint8Array): Promise<PdfLeido> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // jsqr es CommonJS: se carga con require, como exceljs en datos.ts.
  const jsQR = createRequire(import.meta.url)('jsqr') as (
    datos: Uint8ClampedArray,
    ancho: number,
    alto: number,
  ) => { data: string } | null;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  const pagina = await doc.getPage(1);
  const texto = (await pagina.getTextContent()).items
    .map((i) => ('str' in i ? i.str : ''))
    .join('\n');
  const [, , ancho, alto] = pagina.view as [number, number, number, number];
  const operaciones = await pagina.getOperatorList();
  const imagenes = operaciones.fnArray.filter((f) => f === pdfjs.OPS.paintImageXObject).length;
  const vista = pagina.getViewport({ scale: 2 });
  const fabrica = doc.canvasFactory as {
    create: (
      w: number,
      h: number,
    ) => {
      canvas: { width: number; height: number };
      context: {
        getImageData: (x: number, y: number, w: number, h: number) => { data: Uint8ClampedArray };
      };
    };
  };
  const { canvas, context } = fabrica.create(Math.ceil(vista.width), Math.ceil(vista.height));
  await pagina.render({
    canvasContext: context as unknown as CanvasRenderingContext2D,
    canvas: canvas as unknown as HTMLCanvasElement,
    viewport: vista,
  }).promise;
  const imagen = context.getImageData(0, 0, canvas.width, canvas.height);
  const qr = jsQR(imagen.data, canvas.width, canvas.height)?.data ?? null;
  await doc.destroy();
  return { texto, ancho, alto, imagenes, qr };
}
