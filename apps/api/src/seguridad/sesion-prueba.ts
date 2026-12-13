import { Injectable, type MiddlewareConsumer, Module, type NestMiddleware } from '@nestjs/common';
import { ROLES, type RolAsignado, type RolSistema } from '@novit/reglas';
import type { NextFunction, Response } from 'express';
import { BaseDatos } from '../base-datos/base-datos.js';
import type { SesionUsuario, SolicitudConSesion } from './sesion.js';

export const CABECERA_SESION_PRUEBA = 'x-sesion-prueba';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Sesión de pruebas (#60): mientras no exista el inicio de sesión (HU-T01, #59), las pruebas e2e y
 * el desarrollo local entran como un usuario activo con la cabecera `x-sesion-prueba: <usuario_id>`.
 * La sesión sale de la base (empresa, aseguradora y roles reales), así que el guard de alcance y la
 * RLS se prueban igual que con el JWT. Solo se registra con SESION_PRUEBAS=habilitada, que la
 * configuración rechaza en producción y en Vercel. Si la solicitud ya trae sesión, no la cambia.
 */
@Injectable()
export class SesionPruebaMiddleware implements NestMiddleware {
  constructor(private readonly bd: BaseDatos) {}

  async use(req: SolicitudConSesion, _res: Response, next: NextFunction): Promise<void> {
    const cabecera = req.headers[CABECERA_SESION_PRUEBA];
    if (req.sesion === undefined && typeof cabecera === 'string' && UUID.test(cabecera)) {
      req.sesion = (await this.cargar(cabecera)) ?? undefined;
    }
    next();
  }

  private cargar(usuarioId: string): Promise<SesionUsuario | null> {
    return this.bd.conSistema(async (tx) => {
      const usuario = await tx.usuario.findFirst({
        where: { id: usuarioId, estado: 'activo', eliminado_en: null },
        include: { roles: { include: { rol: true } } },
      });
      if (usuario === null) return null;
      const roles: RolAsignado[] = usuario.roles
        .filter((r) => (ROLES as readonly string[]).includes(r.rol.clave))
        .map((r) => ({
          clave: r.rol.clave as RolSistema,
          sede_id: r.sede_id,
          aprueba_activacion: r.aprueba_activacion,
        }));
      return {
        usuario_id: usuario.id,
        empresa_id: usuario.empresa_id,
        aseguradora_id: usuario.aseguradora_id,
        roles,
      };
    });
  }
}

/** Se importa en AppModule solo con SESION_PRUEBAS=habilitada. */
@Module({ providers: [SesionPruebaMiddleware] })
export class SesionPruebaModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(SesionPruebaMiddleware).forRoutes('*');
  }
}
