import { ConsoleLogger, type ConsoleLoggerOptions, type LogLevel } from '@nestjs/common';
import { requestIdActual } from './contexto-solicitud.js';
import { depurarValor } from './depurar-registro.js';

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
 * Registro de la API. Agrega el `request_id` de la solicitud en curso a cada línea (en los trabajos
 * de cola, el id del trabajo; T-61 #380). En Vercel (y en cualquier ambiente que no sea local)
 * escribe una línea JSON por registro, que el visor de Runtime Logs permite filtrar por
 * `request_id`; en local, texto legible. Todo mensaje y pila pasa por depurarValor: sin correos,
 * celulares, documentos, tokens ni claves (T-61 #380).
 */
export class RegistroApi extends ConsoleLogger {
  override log(message: unknown, ...resto: unknown[]): void {
    super.log(depurarValor(message), ...resto.map((v) => depurarValor(v)));
  }

  override error(message: unknown, ...resto: unknown[]): void {
    super.error(depurarValor(message), ...resto.map((v) => depurarValor(v)));
  }

  override warn(message: unknown, ...resto: unknown[]): void {
    super.warn(depurarValor(message), ...resto.map((v) => depurarValor(v)));
  }

  override debug(message: unknown, ...resto: unknown[]): void {
    super.debug(depurarValor(message), ...resto.map((v) => depurarValor(v)));
  }

  override verbose(message: unknown, ...resto: unknown[]): void {
    super.verbose(depurarValor(message), ...resto.map((v) => depurarValor(v)));
  }

  override fatal(message: unknown, ...resto: unknown[]): void {
    super.fatal(depurarValor(message), ...resto.map((v) => depurarValor(v)));
  }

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
