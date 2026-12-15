import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import type { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi } from '../../comun/error-api.js';
import type { Configuracion } from '../../configuracion/configuracion.js';
import type { AlmacenArchivos } from '../../infraestructura/archivos/almacen-archivos.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import type { ActivacionEmpresaService } from '../empresa/activacion-empresa.service.js';
import { CharlasService } from './charlas.service.js';

// HU-A14 (#78), hallazgo M4 de calidad (#96): en Vercel la lista firmada de más de 4,5 MB responde
// 413 ARCHIVO_GRANDE antes de tocar la base o el almacenamiento (RN-ACT-12, P-150 #303, 07 §14).

const servicio = (vercel: boolean) =>
  new CharlasService(
    {} as BaseDatos,
    {} as ActivacionEmpresaService,
    {} as AlmacenArchivos,
    { VERCEL: vercel ? '1' : undefined } as Configuracion,
  );

const pdf = (bytes: number) => {
  const b = Buffer.alloc(bytes);
  b.write('%PDF-');
  return { buffer: b, size: bytes };
};

async function error(p: Promise<unknown>): Promise<ErrorApi> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ErrorApi) return e;
    throw e;
  }
  throw new Error('Se esperaba un error.');
}

describe('lista firmada de la charla (RN-ACT-12, P-150 #303)', () => {
  const alcance = {} as AlcanceSolicitud;

  it('RN-ACT-12 · M4: en Vercel, más de 4,5 MB responde 413 ARCHIVO_GRANDE con el mensaje de 4,5 MB', async () => {
    const e = await error(servicio(true).adjuntarLista(alcance, 'x', pdf(4_500_001), null));
    expect(e.getStatus()).toBe(413);
    expect(e.codigo).toBe('ARCHIVO_GRANDE');
    expect(e.message).toBe('El archivo supera el máximo de 4,5 MB.');
  });

  it('RN-ACT-12: fuera de Vercel el máximo sigue siendo 10 MB', async () => {
    const e = await error(
      servicio(false).adjuntarLista(alcance, 'x', pdf(10 * 1024 * 1024 + 1), null),
    );
    expect(e.getStatus()).toBe(413);
    expect(e.codigo).toBe('ARCHIVO_GRANDE');
    expect(e.message).toBe('El archivo supera el máximo de 10 MB.');
  });
});
