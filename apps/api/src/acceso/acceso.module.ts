import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { AccesoController, MiPerfilController, PerfilController } from './acceso.controller.js';
import { AccesoService } from './acceso.service.js';
import { PerfilService } from './perfil.service.js';
import { DosPasosReciente } from './dos-pasos-reciente.js';
import { MiddlewareSesion, VIGENCIA_SESION } from './middleware-sesion.js';
import { crearSecretosAcceso, SECRETOS_ACCESO } from './secretos.js';

/**
 * Acceso e inicio de sesión (HU-T01, #59; 07-api-rest.md, sección 1). Su middleware deja la sesión
 * del token en `request.sesion` en todas las rutas, antes del guard de alcance (#52).
 */
@Module({
  controllers: [AccesoController, PerfilController, MiPerfilController],
  providers: [
    AccesoService,
    // «Mi perfil» (HU-T12 #89).
    PerfilService,
    // RN-SEG-11: 2FA reciente para «Mostrar» una credencial de integración (HU-S04 #75).
    DosPasosReciente,
    MiddlewareSesion,
    // Vigencia del token en cada solicitud (#143, B1). Las pruebas sin base la reemplazan.
    { provide: VIGENCIA_SESION, useExisting: AccesoService },
    {
      provide: SECRETOS_ACCESO,
      inject: [CONFIGURACION],
      useFactory: (config: Configuracion) => crearSecretosAcceso(config),
    },
  ],
  exports: [AccesoService, DosPasosReciente, SECRETOS_ACCESO],
})
export class AccesoModule implements NestModule {
  configure(consumidor: MiddlewareConsumer): void {
    consumidor.apply(MiddlewareSesion).forRoutes({ path: '*ruta', method: RequestMethod.ALL });
  }
}
