import { Module } from '@nestjs/common';
import { AccesoModule } from '../../acceso/acceso.module.js';
import {
  ActivacionPublicoController,
  RecuperacionPinController,
} from './activacion-publico.controller.js';
import { ActivacionPublicoService } from './activacion-publico.service.js';
import { RecuperacionPinService } from './recuperacion-pin.service.js';

/**
 * Activación por DNI sin sesión (`/public/activacion/…`, HU-T14 #77): enlace, búsqueda por documento,
 * identidad, correo, código y PIN (RN-ACT-02 a RN-ACT-10), y «Olvidé mi PIN» (`/auth/pin/…`,
 * RN-ACT-07). Lee con las funciones SECURITY DEFINER de la etapa 3 y escribe con el contexto de la
 * empresa del enlace y el camino público.
 */
@Module({
  imports: [AccesoModule],
  controllers: [ActivacionPublicoController, RecuperacionPinController],
  providers: [ActivacionPublicoService, RecuperacionPinService],
  exports: [ActivacionPublicoService],
})
export class ActivacionPublicoModule {}
