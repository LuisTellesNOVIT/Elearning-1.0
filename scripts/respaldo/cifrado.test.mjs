// Pruebas del cifrado de las copias (T-62 #381). Corren con `node --test scripts/` en la CI.

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  cifrarArchivo,
  descifrarArchivo,
  ErrorRespaldo,
  LARGO_CABECERA,
  MAGIA,
} from './cifrado.mjs';

const CLAVE = 'clave-de-prueba-solo-para-test-0123456789';

describe('T-62 cifrado de las copias de seguridad', () => {
  let carpeta;
  let original;
  before(async () => {
    carpeta = await mkdtemp(join(tmpdir(), 't62-cifrado-'));
    // Más de un bloque de lectura (64 KiB) para probar el cifrado por partes.
    original = join(carpeta, 'base.tar');
    await writeFile(original, randomBytes(300 * 1024));
  });
  after(async () => {
    await rm(carpeta, { recursive: true, force: true });
  });

  it('cifra y descifra sin cambiar un byte', async () => {
    const cifrado = join(carpeta, 'ida.enc');
    const vuelta = join(carpeta, 'vuelta.tar');
    await cifrarArchivo(original, cifrado, CLAVE);
    await descifrarArchivo(cifrado, vuelta, CLAVE);
    assert.deepEqual(await readFile(vuelta), await readFile(original));
  });

  it('el archivo cifrado no contiene el texto original y empieza con la cabecera', async () => {
    const texto = join(carpeta, 'texto.sql');
    await writeFile(texto, 'INSERT INTO usuario VALUES (45392423, Planta2026);\n'.repeat(50));
    const cifrado = join(carpeta, 'texto.enc');
    await cifrarArchivo(texto, cifrado, CLAVE);
    const bytes = await readFile(cifrado);
    assert.ok(bytes.subarray(0, MAGIA.length).equals(MAGIA));
    assert.equal(bytes.includes(Buffer.from('45392423')), false);
    assert.equal(bytes.includes(Buffer.from('Planta2026')), false);
  });

  it('dos cifrados del mismo archivo son distintos (sal e IV aleatorios)', async () => {
    const a = join(carpeta, 'a.enc');
    const b = join(carpeta, 'b.enc');
    await cifrarArchivo(original, a, CLAVE);
    await cifrarArchivo(original, b, CLAVE);
    assert.notDeepEqual(await readFile(a), await readFile(b));
  });

  it('con otra clave no descifra y no deja archivo de salida', async () => {
    const cifrado = join(carpeta, 'clave.enc');
    const salida = join(carpeta, 'clave.tar');
    await cifrarArchivo(original, cifrado, CLAVE);
    await assert.rejects(
      descifrarArchivo(cifrado, salida, `${CLAVE}-otra`),
      (e) =>
        e instanceof ErrorRespaldo &&
        /no es la que la cifró o el archivo está alterado/.test(e.message),
    );
    assert.equal(existsSync(salida), false);
    assert.equal(existsSync(`${salida}.parcial`), false);
  });

  for (const [caso, alterar] of [
    ['un byte de los datos', (b) => (b[LARGO_CABECERA + 100] ^= 0x01)],
    ['un byte de la etiqueta', (b) => (b[b.length - 1] ^= 0x01)],
    ['un byte de la sal (cabecera autenticada)', (b) => (b[MAGIA.length] ^= 0x01)],
  ]) {
    it(`rechaza un archivo con ${caso} alterado`, async () => {
      const cifrado = join(carpeta, 'alterado.enc');
      const salida = join(carpeta, 'alterado.tar');
      await cifrarArchivo(original, cifrado, CLAVE);
      const bytes = await readFile(cifrado);
      alterar(bytes);
      await writeFile(cifrado, bytes);
      await assert.rejects(descifrarArchivo(cifrado, salida, CLAVE), ErrorRespaldo);
      assert.equal(existsSync(salida), false);
    });
  }

  it('rechaza un archivo truncado', async () => {
    const cifrado = join(carpeta, 'truncado.enc');
    await cifrarArchivo(original, cifrado, CLAVE);
    const bytes = await readFile(cifrado);
    await writeFile(cifrado, bytes.subarray(0, bytes.length - 1000));
    await assert.rejects(descifrarArchivo(cifrado, join(carpeta, 't.tar'), CLAVE), ErrorRespaldo);
  });

  it('rechaza un archivo que no es una copia de NOVIT Learning', async () => {
    const ajeno = join(carpeta, 'ajeno.enc');
    await writeFile(ajeno, randomBytes(200));
    await assert.rejects(
      descifrarArchivo(ajeno, join(carpeta, 'ajeno.tar'), CLAVE),
      /no es una copia cifrada de NOVIT Learning/,
    );
  });

  it('sin RESPALDO_CLAVE o con una clave corta no cifra, y el mensaje no muestra la clave', async () => {
    await assert.rejects(
      cifrarArchivo(original, join(carpeta, 'x.enc'), undefined),
      /Falta RESPALDO_CLAVE/,
    );
    await assert.rejects(
      cifrarArchivo(original, join(carpeta, 'x.enc'), 'corta-123'),
      (e) => /al menos 32 caracteres/.test(e.message) && !e.message.includes('corta-123'),
    );
    assert.equal(existsSync(join(carpeta, 'x.enc')), false);
  });
});
