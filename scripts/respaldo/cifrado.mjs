// Cifrado de las copias de seguridad (T-62 #381).
//
// Las copias se guardan como artefactos de GitHub Actions de un repositorio público (P-172 #392):
// cualquiera con cuenta de GitHub puede descargarlas, así que nunca salen sin cifrar. Se usa
// AES-256-GCM (cifra y autentica: un archivo alterado o una clave errada no se descifran) con una
// clave derivada por scrypt de RESPALDO_CLAVE, que solo existe como secret de GitHub.
//
// Formato del archivo: «NVRESP01» (8 bytes) · sal (16) · IV (12) · datos cifrados · etiqueta GCM (16).
// La cabecera completa va como datos autenticados adicionales (AAD).
//
// Uso: RESPALDO_CLAVE=… node scripts/respaldo/cifrado.mjs cifrar|descifrar <entrada> <salida>
// Solo usa módulos de Node: corre en la CI y en la Mac de NOVIT sin instalar nada.

import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { open, rename, rm, stat } from 'node:fs/promises';
import { finished, pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

export const MAGIA = Buffer.from('NVRESP01', 'ascii');
const LARGO_SAL = 16;
const LARGO_IV = 12;
const LARGO_ETIQUETA = 16;
export const LARGO_CABECERA = MAGIA.length + LARGO_SAL + LARGO_IV;
/** Mínimo de caracteres de RESPALDO_CLAVE. `openssl rand -base64 48` da 64. */
export const LARGO_MINIMO_CLAVE = 32;
// scrypt con 128 MiB de memoria: caro de probar por fuerza bruta, rápido para una sola copia.
const SCRYPT = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 };

export class ErrorRespaldo extends Error {}

/** Rechaza claves vacías o cortas con un mensaje que nombra la variable, nunca su valor. */
export function validarClave(clave) {
  if (typeof clave !== 'string' || clave.length === 0) {
    throw new ErrorRespaldo(
      'Falta RESPALDO_CLAVE: la clave con la que se cifran las copias (secret de GitHub, README «Copia de seguridad»).',
    );
  }
  if (clave.length < LARGO_MINIMO_CLAVE) {
    throw new ErrorRespaldo(
      `RESPALDO_CLAVE debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres. Genera una con «openssl rand -base64 48».`,
    );
  }
}

function derivarLlave(clave, sal) {
  return new Promise((resolver, rechazar) => {
    scrypt(clave, sal, 32, SCRYPT, (error, llave) => (error ? rechazar(error) : resolver(llave)));
  });
}

/** Escribe en `<salida>.parcial` y solo renombra si todo salió bien: nunca queda un archivo a medias. */
async function escribirSeguro(salida, escribir) {
  const parcial = `${salida}.parcial`;
  try {
    await escribir(parcial);
    await rename(parcial, salida);
  } catch (error) {
    await rm(parcial, { force: true });
    throw error;
  }
}

export async function cifrarArchivo(entrada, salida, clave) {
  validarClave(clave);
  const sal = randomBytes(LARGO_SAL);
  const iv = randomBytes(LARGO_IV);
  const cabecera = Buffer.concat([MAGIA, sal, iv]);
  const cifrador = createCipheriv('aes-256-gcm', await derivarLlave(clave, sal), iv);
  cifrador.setAAD(cabecera);
  await escribirSeguro(salida, async (parcial) => {
    const destino = createWriteStream(parcial, { mode: 0o600 });
    destino.write(cabecera);
    await pipeline(createReadStream(entrada), cifrador, destino, { end: false });
    destino.end(cifrador.getAuthTag());
    await finished(destino);
  });
}

export async function descifrarArchivo(entrada, salida, clave) {
  validarClave(clave);
  const { size } = await stat(entrada);
  if (size < LARGO_CABECERA + LARGO_ETIQUETA) {
    throw new ErrorRespaldo(
      'El archivo es demasiado corto para ser una copia cifrada de NOVIT Learning.',
    );
  }
  const archivo = await open(entrada, 'r');
  let cabecera;
  const etiqueta = Buffer.alloc(LARGO_ETIQUETA);
  try {
    cabecera = Buffer.alloc(LARGO_CABECERA);
    await archivo.read(cabecera, 0, LARGO_CABECERA, 0);
    await archivo.read(etiqueta, 0, LARGO_ETIQUETA, size - LARGO_ETIQUETA);
  } finally {
    await archivo.close();
  }
  if (!cabecera.subarray(0, MAGIA.length).equals(MAGIA)) {
    throw new ErrorRespaldo(
      'El archivo no es una copia cifrada de NOVIT Learning (cabecera desconocida).',
    );
  }
  const sal = cabecera.subarray(MAGIA.length, MAGIA.length + LARGO_SAL);
  const iv = cabecera.subarray(MAGIA.length + LARGO_SAL);
  const descifrador = createDecipheriv('aes-256-gcm', await derivarLlave(clave, sal), iv);
  descifrador.setAAD(cabecera);
  descifrador.setAuthTag(etiqueta);
  await escribirSeguro(salida, async (parcial) => {
    try {
      await pipeline(
        createReadStream(entrada, { start: LARGO_CABECERA, end: size - LARGO_ETIQUETA - 1 }),
        descifrador,
        createWriteStream(parcial, { mode: 0o600 }),
      );
    } catch (error) {
      // GCM solo comprueba la etiqueta al final: clave errada y archivo alterado se ven igual.
      if (error instanceof Error && /authenticate/i.test(error.message)) {
        throw new ErrorRespaldo(
          'No se pudo descifrar la copia: la clave RESPALDO_CLAVE no es la que la cifró o el archivo está alterado.',
        );
      }
      throw error;
    }
  });
}

async function principal(argv) {
  const [accion, entrada, salida] = argv;
  if (!['cifrar', 'descifrar'].includes(accion ?? '') || !entrada || !salida) {
    throw new ErrorRespaldo(
      'Uso: node scripts/respaldo/cifrado.mjs cifrar|descifrar <entrada> <salida>',
    );
  }
  const clave = process.env.RESPALDO_CLAVE;
  if (accion === 'cifrar') await cifrarArchivo(entrada, salida, clave);
  else await descifrarArchivo(entrada, salida, clave);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  principal(process.argv.slice(2)).catch((error) => {
    process.stderr.write(`${error instanceof ErrorRespaldo ? error.message : String(error)}\n`);
    process.exit(1);
  });
}
