import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

/** Cabecera con la que la API devuelve el identificador de cada solicitud. */
export const CABECERA_REQUEST_ID = 'X-Request-Id';

/**
 * Identificador que se acepta de afuera: corto y sin espacios ni saltos de línea, para que
 * nadie pueda inyectar texto en los registros.
 */
const ID_VALIDO = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

interface ContextoSolicitud {
  requestId: string;
}

const almacen = new AsyncLocalStorage<ContextoSolicitud>();

/** request_id de la solicitud en curso, o undefined fuera de una solicitud (arranque, trabajos). */
export function requestIdActual(): string | undefined {
  return almacen.getStore()?.requestId;
}

/** Ejecuta `fn` con el request_id dado (para trabajos de cola y pruebas). */
export function conRequestId<T>(requestId: string, fn: () => T): T {
  return almacen.run({ requestId }, fn);
}

function primerValor(valor: string | string[] | undefined): string | undefined {
  const texto = Array.isArray(valor) ? valor[0] : valor;
  const limpio = texto?.trim();
  return limpio && ID_VALIDO.test(limpio) ? limpio : undefined;
}

/**
 * Elige el request_id: el que pone Vercel (`x-vercel-id`, el mismo de sus registros), si no el
 * `x-request-id` que manda el cliente y, si ninguno es válido, uno nuevo.
 */
export function obtenerRequestId(cabeceras: Request['headers']): string {
  return (
    primerValor(cabeceras['x-vercel-id']) ?? primerValor(cabeceras['x-request-id']) ?? randomUUID()
  );
}

const registroHttp = new Logger('HTTP');

/**
 * Middleware de Express: asigna el request_id, lo devuelve en `X-Request-Id`, lo deja disponible
 * para todos los registros de la solicitud y registra una línea al terminarla.
 * La ruta se registra sin la consulta (`?…`), que puede traer tokens o datos personales.
 */
export function middlewareRequestId(req: Request, res: Response, next: NextFunction): void {
  const requestId = obtenerRequestId(req.headers);
  const inicio = performance.now();
  res.setHeader(CABECERA_REQUEST_ID, requestId);
  res.on('finish', () => {
    const ruta = (req.originalUrl || req.url).split('?')[0] ?? '';
    const ms = Math.round(performance.now() - inicio);
    conRequestId(requestId, () => {
      registroHttp.log(`${req.method} ${ruta} ${res.statusCode} ${ms} ms`);
    });
  });
  almacen.run({ requestId }, next);
}
