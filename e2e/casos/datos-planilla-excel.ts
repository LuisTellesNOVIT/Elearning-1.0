/**
 * Datos de «Cargar por Excel» (RN-INT-21, T-167 #614): se llena la misma plantilla que descarga la
 * persona desde la consola, con una aseguradora propia y sin conexión con Emifast.
 */
import { randomInt, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import type ExcelJS from 'exceljs';
import { URL_API } from './datos-acceso.js';
import {
  adminDeAseguradora,
  aseguradoraEnNavegador,
  type CuentaAseguradora,
} from './datos-aseguradora.js';
import { bd, crearAndina, dniAleatorio } from './datos.js';

// exceljs es CommonJS: se carga con require, como en los demás pasos.
const Excel = createRequire(import.meta.url)('exceljs') as typeof ExcelJS;
export const libroNuevo = (): ExcelJS.Workbook => new Excel.Workbook();

const PLANTILLAS = resolve(import.meta.dirname, '../../apps/web/public/plantillas');
export const PLANTILLA = resolve(PLANTILLAS, 'plantilla-cliente-y-usuarios.xlsx');
export const EJEMPLO = resolve(PLANTILLAS, 'ejemplo-cliente-y-usuarios.xlsx');

export type Fila = [
  tipo: string,
  documento: string,
  nombres: string,
  apellido: string,
  ...string[],
];

/** Aseguradora propia, sin integración Emifast, con su admin y su curso obligatorio. */
export async function aseguradoraSinEmifast(): Promise<{
  aseguradora: string;
  lucia: CuentaAseguradora;
}> {
  const { empresa } = await crearAndina();
  const { aseguradora_id } = await bd().empresa.findUniqueOrThrow({ where: { id: empresa } });
  return { aseguradora: aseguradora_id, lucia: await adminDeAseguradora(aseguradora_id) };
}

function rucNuevo(): string {
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const base = `20${String(randomInt(10_000_000, 99_999_999))}`;
  const suma = pesos.reduce((s, p, i) => s + p * Number(base[i]), 0);
  return `${base}${String((11 - (suma % 11)) % 10)}`;
}

const dia = (dias: number) =>
  new Date(Date.now() - 5 * 3_600_000 + dias * 86_400_000)
    .toISOString()
    .slice(0, 10)
    .split('-')
    .reverse()
    .join('/');

export interface ClienteExcel {
  ruc: string;
  razon: string;
  poliza: string;
  correoAdmin: string;
}

export const clienteNuevo = (): ClienteExcel => ({
  ruc: rucNuevo(),
  razon: 'Constructora Prueba S.A.C.',
  poliza: `SCTR-E2E-${randomUUID().slice(0, 8)}`,
  correoAdmin: `maria.${randomUUID().slice(0, 8)}@example.com`,
});

export const persona = (nombres: string, apellido: string, correo = ''): Fila => [
  'DNI',
  dniAleatorio(),
  nombres,
  apellido,
  '',
  correo,
];

/** La plantilla oficial llena con el cliente, su admin y sus usuarios. */
export async function llenarPlantilla(c: ClienteExcel, usuarios: Fila[]): Promise<Buffer> {
  const libro = libroNuevo();
  await libro.xlsx.readFile(PLANTILLA);
  const datos: Record<string, string> = {
    RUC: c.ruc,
    'Razón social': c.razon,
    Rubro: 'Construcción',
    'Número de póliza SCTR': c.poliza,
    'Vigencia desde': dia(-5),
    'Vigencia hasta': dia(300),
    'Admin: número de documento': dniAleatorio(),
    'Admin: nombres': 'María',
    'Admin: apellido paterno': 'Fuentes',
    'Admin: correo': c.correoAdmin,
  };
  const cliente = libro.getWorksheet('Cliente');
  const hoja = libro.getWorksheet('Usuarios');
  if (!cliente || !hoja) throw new Error('La plantilla no tiene sus hojas.');
  const pendientes = new Set(Object.keys(datos));
  cliente.eachRow((fila) => {
    const etiqueta = fila.getCell(1).text.replace('*', '').trim();
    if (!pendientes.delete(etiqueta)) return;
    fila.getCell(2).value = datos[etiqueta] ?? '';
  });
  if (pendientes.size > 0) throw new Error(`Faltan datos: ${[...pendientes].join(', ')}`);
  usuarios.forEach((u, i) => {
    u.forEach((valor, j) => {
      hoja.getCell(i + 2, j + 1).value = valor;
    });
  });
  return Buffer.from(await libro.xlsx.writeBuffer());
}

/** POST /aseguradora/planilla-excel/revision (o la confirmación) contra la API. */
export async function subirPlanilla(
  token: string,
  archivo: Buffer,
  confirmacion?: string,
): Promise<{ estado: number; cuerpo: Record<string, unknown> }> {
  const datos = new FormData();
  if (confirmacion !== undefined) datos.set('confirmacion_id', confirmacion);
  datos.set('archivo', new Blob([new Uint8Array(archivo)]), 'planilla.xlsx');
  const r = await fetch(
    `${URL_API}/v1/aseguradora/planilla-excel${confirmacion === undefined ? '/revision' : ''}`,
    { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: datos },
  );
  return { estado: r.status, cuerpo: (await r.json()) as Record<string, unknown> };
}

/** Consola › Activación › «Cargar por Excel», con el login real. */
export async function abrirCargaExcel(page: Page, cuenta: CuentaAseguradora): Promise<void> {
  await aseguradoraEnNavegador(page, cuenta);
  await page.goto('/consola/activacion');
  await page.getByRole('button', { name: 'Cargar por Excel' }).click({ timeout: 30_000 });
}

export async function revisarEnPantalla(
  page: Page,
  archivo: string | { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  await page.getByLabel('Archivo de Excel lleno (.xlsx)').setInputFiles(archivo);
  await page.getByRole('button', { name: 'Revisar archivo' }).click();
}

export const comoArchivo = (buffer: Buffer) => ({
  name: 'planilla.xlsx',
  mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  buffer,
});
