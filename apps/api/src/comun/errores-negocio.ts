import { HttpStatus } from '@nestjs/common';
import type { ErrorDeRegla } from '@novit/reglas';
import { ErrorApi, type ErrorDeCampo } from './error-api.js';

/** Estado HTTP de cada código de error de 07-api-rest.md, «Códigos de error». */
const ESTADO_POR_CODIGO: Record<string, number> = {
  VALIDACION: HttpStatus.UNPROCESSABLE_ENTITY,
  CONFLICTO: HttpStatus.CONFLICT,
  CORREO_LIMITE: HttpStatus.CONFLICT,
  TRANSICION_INVALIDA: HttpStatus.CONFLICT,
  SIN_PERMISO: HttpStatus.FORBIDDEN,
  NO_ENCONTRADO: HttpStatus.NOT_FOUND,
  ENLACE_VENCIDO: HttpStatus.GONE,
  ARCHIVO_GRANDE: HttpStatus.PAYLOAD_TOO_LARGE,
  LIMITE: HttpStatus.TOO_MANY_REQUESTS,
};

/** 422 VALIDACION con los errores por campo. */
export function errorValidacion(campos: ErrorDeCampo[]): ErrorApi {
  return new ErrorApi(
    'VALIDACION',
    'Hay campos inválidos.',
    HttpStatus.UNPROCESSABLE_ENTITY,
    campos,
  );
}

/**
 * Convierte el error de una regla (RN-…) en la respuesta de la API con su código y mensaje exactos.
 * Los de VALIDACION van en `fields` del campo indicado; los demás llevan el mensaje en el cuerpo.
 */
export function errorDeRegla(error: ErrorDeRegla, campo?: string): ErrorApi {
  if (error.codigo === 'VALIDACION' && campo !== undefined) {
    return errorValidacion([{ campo, codigo: error.regla, mensaje: error.mensaje }]);
  }
  return new ErrorApi(
    error.codigo,
    error.mensaje,
    ESTADO_POR_CODIGO[error.codigo] ?? HttpStatus.UNPROCESSABLE_ENTITY,
  );
}

/** 409 con código y mensaje propios. */
export function conflicto(mensaje: string, codigo = 'CONFLICTO'): ErrorApi {
  return new ErrorApi(codigo, mensaje, HttpStatus.CONFLICT);
}

/** ¿El error es una violación de un índice único de PostgreSQL (Prisma P2002 o SQLSTATE 23505)? */
export function esViolacionUnica(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const e = error as { code?: unknown; meta?: { code?: unknown }; cause?: unknown };
  if (e.code === 'P2002' || e.code === '23505' || e.meta?.code === '23505') return true;
  return e.cause !== undefined && e.cause !== error && esViolacionUnica(e.cause);
}
