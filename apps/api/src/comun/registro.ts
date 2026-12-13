import { ConsoleLogger, type ConsoleLoggerOptions, type LogLevel } from '@nestjs/common';
import { requestIdActual } from './contexto-solicitud.js';

/** Opciones de `ConsoleLogger.getJsonLogObject` (protegido, por eso no se puede indexar su tipo). */
interface OpcionesJson {
  context: string;
  logLevel: LogLevel;
  writeStreamType?: 'stdout' | 'stderr';
  errorStack?: unknown;
  params?: Record<string, unknown>;
  error?: Error;
}

type ObjetoJson = Record<string, unknown> & {
  level: LogLevel;
  pid: number;
  timestamp: number;
  message: unknown;
};

/**
 * Registro de la API. Agrega el `request_id` de la solicitud en curso a cada línea.
 * En Vercel (y en cualquier ambiente que no sea local) escribe una línea JSON por registro,
 * que el visor de Runtime Logs permite filtrar por `request_id`; en local, texto legible.
 */
export class RegistroApi extends ConsoleLogger {
  protected override getJsonLogObject(message: unknown, options: OpcionesJson): ObjetoJson {
    const objeto = super.getJsonLogObject(message, options);
    const requestId = requestIdActual();
    return requestId ? { ...objeto, request_id: requestId } : objeto;
  }

  protected override formatContext(context: string): string {
    const requestId = requestIdActual();
    return super.formatContext(context) + (requestId ? `request_id=${requestId} ` : '');
  }
}

const NIVELES_PRODUCCION: LogLevel[] = ['error', 'warn', 'log'];

export function crearRegistro(entorno: 'local' | 'pruebas' | 'produccion'): RegistroApi {
  const opciones: ConsoleLoggerOptions = { json: entorno !== 'local' };
  if (entorno === 'produccion') opciones.logLevels = NIVELES_PRODUCCION;
  return new RegistroApi(opciones);
}
