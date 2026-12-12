import { describe, expect, it } from 'vitest';
import { directorioTemporal } from '../../../test/utilidades.js';
import { validarClave } from './almacen-archivos.js';
import { AlmacenLocal } from './almacen-local.js';

function crear(ahora = () => 1_800_000_000_000): AlmacenLocal {
  return new AlmacenLocal({
    directorio: directorioTemporal('almacen'),
    urlBase: 'http://localhost:4000',
    secreto: 'secreto-de-prueba',
    ahora,
  });
}

describe('AlmacenLocal (archivos en disco)', () => {
  it('guarda, lee, comprueba y elimina un archivo', async () => {
    const almacen = crear();
    const clave = 'empresas/andina/certificados/constancia.pdf';
    expect(await almacen.existe(clave)).toBe(false);
    expect(await almacen.leer(clave)).toBeNull();

    await almacen.guardar(clave, Buffer.from('%PDF-1.7'), 'application/pdf');
    expect(await almacen.existe(clave)).toBe(true);
    expect((await almacen.leer(clave))?.toString()).toBe('%PDF-1.7');
    expect(await almacen.tipoContenido(clave)).toBe('application/pdf');

    await almacen.eliminar(clave);
    expect(await almacen.existe(clave)).toBe(false);
  });

  it('rechaza claves que intentan salir del directorio', async () => {
    const almacen = crear();
    for (const clave of [
      '../fuera.txt',
      'a/../../fuera.txt',
      '/etc/passwd',
      'a//b',
      '',
      'con espacio.txt',
    ]) {
      await expect(almacen.guardar(clave, Buffer.from('x'), 'text/plain')).rejects.toThrow(
        /Clave de archivo inválida/,
      );
    }
    expect(() => {
      validarClave('a/./b');
    }).toThrow(/Clave de archivo inválida/);
  });

  it('firma URLs de 15 minutos por defecto y las verifica', async () => {
    let ahora = 1_800_000_000_000;
    const almacen = crear(() => ahora);
    const url = new URL(await almacen.urlFirmada('pruebas/a.txt'));
    expect(url.pathname).toBe('/v1/archivos-locales');
    const expira = Number(url.searchParams.get('expira'));
    const firma = url.searchParams.get('firma') ?? '';
    expect(expira).toBe(ahora / 1000 + 15 * 60);
    expect(almacen.verificarFirma('pruebas/a.txt', expira, firma)).toBe(true);

    // Otra clave u otra expiración invalidan la firma.
    expect(almacen.verificarFirma('pruebas/b.txt', expira, firma)).toBe(false);
    expect(almacen.verificarFirma('pruebas/a.txt', expira + 1, firma)).toBe(false);

    // Vencida.
    ahora += 15 * 60 * 1000 + 1000;
    expect(almacen.verificarFirma('pruebas/a.txt', expira, firma)).toBe(false);
  });
});
