import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { SesionUsuario, SolicitudConSesion } from '../seguridad/sesion.js';
import { AccesoService } from './acceso.service.js';
import type { ReclamosAcceso } from './criptografia.js';

/**
 * Comprueba en cada solicitud que un token de acceso bien firmado sigue valiendo (#143, B1): la
 * cuenta, su empresa y la familia de la sesión. La implementación real es AccesoService; las pruebas
 * sin base de datos la reemplazan.
 */
export interface VigenciaSesion {
  sesionVigente(reclamos: ReclamosAcceso): Promise<SesionUsuario | null>;
}

export const VIGENCIA_SESION = Symbol('VIGENCIA_SESION');

/**
 * Lee el token de acceso del encabezado `Authorization: Bearer …` y deja la sesión en
 * `request.sesion` antes de que corra el guard de alcance (#52). Un token ausente, inválido,
 * vencido o ya sin vigencia (usuario desactivado, sesión cerrada, empresa suspendida) no deja
 * sesión: las rutas no públicas responden 401 NO_AUTENTICADO (RN-SEG-09). Los roles salen de la
 * base, no del token: quitar un rol vale desde la siguiente solicitud (#143, B1).
 */
@Injectable()
export class MiddlewareSesion implements NestMiddleware {
  constructor(
    private readonly acceso: AccesoService,
    @Inject(VIGENCIA_SESION) private readonly vigencia: VigenciaSesion,
  ) {}

  use(req: SolicitudConSesion, _res: Response, siguiente: NextFunction): void {
    const encabezado = req.headers.authorization;
    if (typeof encabezado !== 'string' || !encabezado.startsWith('Bearer ')) {
      siguiente();
      return;
    }
    const reclamos = this.acceso.reclamosDeToken(encabezado.slice(7).trim());
    if (reclamos === null) {
      siguiente();
      return;
    }
    this.vigencia
      .sesionVigente(reclamos)
      .then((sesion) => {
        if (sesion !== null) req.sesion = sesion;
        siguiente();
      })
      // Un error de la base no es «sin sesión»: responde 500 con request_id.
      .catch(siguiente);
  }
}
