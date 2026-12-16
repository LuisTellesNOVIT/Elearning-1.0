import { Module } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { OrganizacionModule } from '../organizacion/organizacion.module.js';
import { crearVerificadorCaptcha, VERIFICADOR_CAPTCHA } from './captcha.js';
import {
  COTIZACION_EMIFAST,
  CotizacionEmifastSinConexion,
  CotizacionLeads,
} from './cotizacion-emifast.js';
import { crearLimiteLeads, LeadsPublicoService, LIMITE_LEADS } from './leads-publico.service.js';
import { LeadsController, LeadsPublicoController } from './leads.controller.js';
import { LeadsService } from './leads.service.js';

/**
 * Leads FeSeguros (03 §4.12; HU-S03 #92, T-33 #262): el formulario público (POST /public/leads, por la
 * función lead_publico_crear) y la bandeja de la consola. «Convertir» usa el alta de empresa con su
 * admin inicial de la consola de clientes (ClientesService, RN-LEA-04, RN-ORG-08). El captcha y la
 * cotización SCTR van detrás de interfaces (#46, #33).
 */
@Module({
  imports: [OrganizacionModule],
  controllers: [LeadsPublicoController, LeadsController],
  providers: [
    LeadsService,
    LeadsPublicoService,
    CotizacionLeads,
    { provide: COTIZACION_EMIFAST, useClass: CotizacionEmifastSinConexion },
    {
      provide: VERIFICADOR_CAPTCHA,
      inject: [CONFIGURACION],
      useFactory: (config: Configuracion) => crearVerificadorCaptcha(config),
    },
    { provide: LIMITE_LEADS, useFactory: () => crearLimiteLeads() },
  ],
})
export class LeadsModule {}
