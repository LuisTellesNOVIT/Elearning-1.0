import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { SolicitudConSesion } from '../seguridad/sesion.js';
import { AccesoService } from './acceso.service.js';

/**
 * Lee el token de acceso del encabezado `Authorization: Bearer …` y deja la sesión en
 * `request.sesion` antes de que corra el guard de alcance (#52). Un token ausente, inválido o
 * vencido no deja sesión: las rutas no públicas responden 401 NO_AUTENTICADO (RN-SEG-09).
 */
@Injectable()
export class MiddlewareSesion implements NestMiddleware {
  constructor(private readonly acceso: AccesoService) {}

  use(req: SolicitudConSesion, _res: Response, siguiente: NextFunction): void {
    const encabezado = req.headers.authorization;
    if (typeof encabezado === 'string' && encabezado.startsWith('Bearer ')) {
      const sesion = this.acceso.sesionDeToken(encabezado.slice(7).trim());
      if (sesion !== null) req.sesion = sesion;
    }
    siguiente();
  }
}
