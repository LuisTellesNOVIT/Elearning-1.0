import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cargarConfiguracion, type Configuracion } from '../src/configuracion/configuracion.js';

export function directorioTemporal(prefijo: string): string {
  return mkdtempSync(join(tmpdir(), `novit-${prefijo}-`));
}

/** Configuración local aislada: solo lo que se pasa, sin leer el .env de la máquina. */
export function configuracionDePrueba(extra: Record<string, string> = {}): Configuracion {
  return cargarConfiguracion({
    APP_ENTORNO: 'local',
    ARCHIVOS_LOCAL_DIRECTORIO: directorioTemporal('archivos'),
    ARCHIVOS_LOCAL_SECRETO: 'secreto-de-prueba',
    CORREO_LOCAL_DIRECTORIO: directorioTemporal('correos'),
    JWT_SECRETO: 'secreto-jwt-de-prueba-con-32-caracteres-o-mas',
    TOTP_CLAVE_CIFRADO: 'clave-totp-de-prueba-con-32-caracteres-o-mas',
    ...extra,
  });
}
