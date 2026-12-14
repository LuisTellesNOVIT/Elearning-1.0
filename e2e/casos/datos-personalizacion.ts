/**
 * Datos de HU-A13 · Personalización (#83): un PNG real (el navegador lo dibuja) y la pantalla.
 */
import { deflateSync } from 'node:zlib';
import { expect, type Page } from '@playwright/test';

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (const byte of b) c = (TABLA_CRC[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo: string, datos: Buffer): Buffer {
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/**
 * PNG RGB de un color con las dimensiones pedidas. `relleno` agrega un bloque auxiliar (tEXt) para
 * llegar a un peso sin cambiar la imagen.
 */
export function pngReal(ancho: number, alto: number, relleno = 0): Buffer {
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera.set([8, 2, 0, 0, 0], 8);
  const fila = Buffer.alloc(1 + ancho * 3);
  for (let x = 0; x < ancho; x++) fila.set([0x0e, 0x7a, 0x56], 1 + x * 3);
  const crudo = Buffer.concat(Array.from({ length: alto }, () => fila));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', cabecera),
    ...(relleno > 0 ? [bloque('tEXt', Buffer.alloc(relleno, 0x61))] : []),
    bloque('IDAT', deflateSync(crudo)),
    bloque('IEND', Buffer.alloc(0)),
  ]);
}

/** Abre Personalización del portal y espera a que cargue la configuración. */
export async function abrirPersonalizacion(page: Page): Promise<void> {
  await page.goto('/admin/personalizacion');
  await expect(page.getByLabel('Nota mínima aprobatoria')).toBeVisible();
}

/** Elige el logo en la pantalla y espera la confirmación de la subida; devuelve su estado. */
export async function elegirLogo(
  page: Page,
  archivo: { name: string; mimeType: string; buffer: Buffer },
): Promise<number> {
  const subida = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      (/\/v1\/recursos\/[^/]+\/confirmar$/.test(r.url()) ||
        r.url().endsWith('/v1/recursos/subidas')) &&
      (r.status() !== 201 || r.url().endsWith('/confirmar')),
  );
  await page.getByLabel('Logo de la empresa').setInputFiles(archivo);
  return (await subida).status();
}

/** Pulsa «Guardar cambios» y devuelve el estado del PATCH /empresas/{id}. */
export async function guardarCambios(page: Page): Promise<number> {
  const respuesta = page.waitForResponse(
    (r) => r.request().method() === 'PATCH' && /\/v1\/empresas\/[^/]+$/.test(r.url()),
  );
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  const estado = (await respuesta).status();
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeEnabled();
  return estado;
}
