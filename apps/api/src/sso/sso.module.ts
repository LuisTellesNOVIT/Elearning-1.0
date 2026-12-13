import { Module } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { AutenticacionSsoController } from './autenticacion-sso.controller.js';
import { ConexionesSsoController } from './conexiones-sso.controller.js';
import { ConexionesSsoService } from './conexiones-sso.service.js';
import { INICIADOR_SESION_SSO, IniciadorSesionSsoPendiente } from './iniciador-sesion-sso.js';
import { IngresoSsoService } from './ingreso-sso.service.js';
import { crearProveedoresIdentidad } from './proveedores/oidc.js';
import { PROVEEDORES_IDENTIDAD } from './proveedores/proveedor-identidad.js';

/**
 * Integraciones de la empresa (HU-A12, #61): conexiones SSO (`/sso`) e ingreso con Microsoft o
 * Google (`/auth/sso/{proveedor}`), RN-SEG-10. Corresponde a `conexion_sso` (4.14 del modelo).
 */
@Module({
  controllers: [ConexionesSsoController, AutenticacionSsoController],
  providers: [
    ConexionesSsoService,
    IngresoSsoService,
    {
      provide: PROVEEDORES_IDENTIDAD,
      useFactory: (config: Configuracion) => crearProveedoresIdentidad(config),
      inject: [CONFIGURACION],
    },
    { provide: INICIADOR_SESION_SSO, useClass: IniciadorSesionSsoPendiente },
  ],
  exports: [IngresoSsoService, INICIADOR_SESION_SSO],
})
export class SsoModule {}
