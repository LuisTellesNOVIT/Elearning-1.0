import { randomUUID } from 'node:crypto';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ServicioAlertas } from '../observabilidad/alertas.service.js';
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

const UUID_EN_RUTA = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Ruta con que se agrupan las alertas de 5xx (T-61 #380): sin la consulta y con los UUID, los
 * números y los tokens largos como «:id», así «GET /v1/cursos/:id» es una sola alerta.
 */
export function rutaDeAlerta(req: Pick<Request, 'originalUrl' | 'url'>): string {
  const ruta = (req.originalUrl || req.url).split('?')[0] ?? '';
  return ruta
    .replace(UUID_EN_RUTA, ':id')
    .split('/')
    .map((parte) => (/^\d+$/.test(parte) || /^[A-Za-z0-9_-]{24,}$/.test(parte) ? ':id' : parte))
    .join('/')
    .slice(0, 150);
}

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

  /** `alertas`: avisa cada 5xx al equipo NOVIT con su request_id (T-61 #380). */
  constructor(private readonly alertas?: Pick<ServicioAlertas, 'avisar'>) {}

  catch(excepcion: unknown, host: ArgumentsHost): Promise<void> | void {
    const http = host.switchToHttp();
    const respuesta = http.getResponse<Response>();
    const { estado, cuerpo } = this.traducir(excepcion);
    if (excepcion instanceof ErrorApi && excepcion.encabezados !== undefined) {
      respuesta.set(excepcion.encabezados);
    }
    const responder = () => {
      if (!respuesta.headersSent) respuesta.status(estado).json(cuerpo);
    };
    if (estado < 500 || this.alertas === undefined) {
      responder();
      return;
    }
    // La alerta sale antes de responder: en Vercel la función puede congelarse al terminar la
    // respuesta. ServicioAlertas nunca lanza y espera como máximo unos segundos.
    return this.alertar(excepcion, estado, cuerpo, http.getRequest<Request>()).finally(responder);
  }

  private async alertar(
    excepcion: unknown,
    estado: number,
    cuerpo: CuerpoError,
    req: Request,
  ): Promise<void> {
    const requestId = cuerpo.error.request_id ?? requestIdActual() ?? 'sin request_id';
    const ruta = rutaDeAlerta(req);
    await this.alertas?.avisar({
      tipo: 'error_5xx',
      clave: `error_5xx:${estado}:${req.method} ${ruta}`,
      titulo: `Error ${estado} en ${req.method} ${ruta}`,
      detalle: {
        request_id: requestId,
        Estado: estado,
        Solicitud: `${req.method} ${ruta}`,
        Error:
          excepcion instanceof Error
            ? `${excepcion.name}: ${excepcion.message}`.slice(0, 300)
            : 'desconocido',
      },
    });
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
