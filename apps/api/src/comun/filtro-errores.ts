import { randomUUID } from 'node:crypto';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { requestIdActual } from './contexto-solicitud.js';
import { type CuerpoError, ErrorApi } from './error-api.js';

const SOLICITUD_INVALIDA = { codigo: 'VALIDACION', mensaje: 'La solicitud no es válida.' };

/** Código de la especificación para cada estado HTTP genérico. */
const CODIGO_POR_ESTADO: Record<number, { codigo: string; mensaje: string }> = {
  400: SOLICITUD_INVALIDA,
  401: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
  403: { codigo: 'SIN_PERMISO', mensaje: 'No tienes permiso para realizar esta acción.' },
  404: { codigo: 'NO_ENCONTRADO', mensaje: 'El recurso no existe.' },
  409: { codigo: 'CONFLICTO', mensaje: 'La acción entra en conflicto con el estado actual.' },
  410: { codigo: 'ENLACE_VENCIDO', mensaje: 'El enlace venció.' },
  413: { codigo: 'ARCHIVO_GRANDE', mensaje: 'El archivo supera el tamaño permitido.' },
  422: { codigo: 'VALIDACION', mensaje: 'Hay campos inválidos.' },
  423: { codigo: 'BLOQUEADO', mensaje: 'La cuenta está bloqueada temporalmente.' },
  429: { codigo: 'LIMITE', mensaje: 'Demasiadas solicitudes. Inténtalo más tarde.' },
};

/** Estado HTTP de la excepción, o 500 si no es un error HTTP. */
function estadoHttp(excepcion: unknown): number {
  const estado = excepcion instanceof HttpException ? excepcion.getStatus() : 500;
  return estado >= 400 ? estado : 500;
}

/**
 * Convierte cualquier excepción al formato de error de `07-api-rest.md`.
 * Los errores no controlados responden 500 ERROR_INTERNO con el request_id de la solicitud
 * (el mismo de la cabecera X-Request-Id y de los registros), sin exponer detalles internos.
 */
@Catch()
export class FiltroErrores implements ExceptionFilter {
  private readonly logger = new Logger(FiltroErrores.name);

  catch(excepcion: unknown, host: ArgumentsHost): void {
    const respuesta = host.switchToHttp().getResponse<Response>();
    const { estado, cuerpo } = this.traducir(excepcion);
    if (excepcion instanceof ErrorApi && excepcion.encabezados !== undefined) {
      respuesta.set(excepcion.encabezados);
    }
    respuesta.status(estado).json(cuerpo);
  }

  traducir(excepcion: unknown): { estado: number; cuerpo: CuerpoError } {
    if (excepcion instanceof ErrorApi) {
      return {
        estado: excepcion.getStatus(),
        cuerpo: {
          error: {
            codigo: excepcion.codigo,
            mensaje: excepcion.message,
            ...(excepcion.campos ? { fields: excepcion.campos } : {}),
          },
        },
      };
    }
    const estado = estadoHttp(excepcion);
    if (estado >= 400 && estado < 500) {
      // La especificación solo define VALIDACION con 422 (p. ej. JSON mal formado llega como 400).
      // Los 4xx sin código propio (405, 415…) conservan su estado con el mensaje genérico.
      return {
        estado: estado === 400 ? 422 : estado,
        cuerpo: { error: { ...(CODIGO_POR_ESTADO[estado] ?? SOLICITUD_INVALIDA) } },
      };
    }
    const requestId = requestIdActual() ?? randomUUID();
    this.logger.error(
      `Error interno (request_id=${requestId})`,
      excepcion instanceof Error ? excepcion.stack : String(excepcion),
    );
    return {
      estado,
      cuerpo: {
        error: {
          codigo: 'ERROR_INTERNO',
          mensaje: 'Ocurrió un error inesperado. Comunica este código a soporte.',
          request_id: requestId,
        },
      },
    };
  }
}
