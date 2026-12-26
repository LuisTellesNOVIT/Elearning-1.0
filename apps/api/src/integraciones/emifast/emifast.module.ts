import { Module } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../../configuracion/configuracion.js';
import { RutasModule } from '../../rutas/rutas.module.js';
import { AvisosEmifast } from './avisos-emifast.js';
import { CLIENTE_EMIFAST, crearClienteEmifast } from './cliente-emifast.js';
import { EmifastController, OauthEmifastController } from './emifast.controller.js';
import { EmpresasEmifastService } from './empresas-emifast.service.js';
import { GuardEmifast } from './guard-emifast.js';
import { IntegracionesEmifast } from './integracion-emifast.js';
import { LotesEmifastService } from './lotes-emifast.service.js';
import { PlanillaExcelController } from './planilla-excel.controller.js';
import { PlanillaExcelService } from './planilla-excel.service.js';
import { SincronizacionEmifastService } from './sincronizacion-emifast.service.js';
import { CLAVE_TOKEN_EMIFAST, crearClaveTokenEmifast } from './token-emifast.js';

/**
 * API de Emifast (03 §4.14 sincronizacion_emifast, sincronizacion_error y lote_emifast; HU-E01 #76):
 * token client_credentials, empresas, trabajadores, enlace de activación, bajas, cumplimiento y el
 * retorno de certificados (RN-INT-10 a RN-INT-20), con el contexto de RLS acotado a la aseguradora de
 * su integración (decisión #133). La consola (IntegracionesService) usa la sincronización.
 */
@Module({
  // T-40 (#290): la planilla matricula por ruta con MatriculaRutasService (HU-A07, #80).
  imports: [RutasModule],
  controllers: [OauthEmifastController, EmifastController, PlanillaExcelController],
  providers: [
    IntegracionesEmifast,
    AvisosEmifast,
    LotesEmifastService,
    EmpresasEmifastService,
    SincronizacionEmifastService,
    PlanillaExcelService,
    GuardEmifast,
    {
      provide: CLAVE_TOKEN_EMIFAST,
      inject: [CONFIGURACION],
      useFactory: (config: Configuracion) => crearClaveTokenEmifast(config),
    },
    {
      provide: CLIENTE_EMIFAST,
      inject: [CONFIGURACION],
      useFactory: (config: Configuracion) => crearClienteEmifast(config),
    },
  ],
  exports: [SincronizacionEmifastService, CLIENTE_EMIFAST],
})
export class EmifastModule {}
