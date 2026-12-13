import { Module } from '@nestjs/common';
import {
  CertificadosController,
  MisCertificadosController,
  VerificacionController,
} from './certificados.controller.js';
import { CertificadosAdminService } from './certificados-admin.service.js';
import { CertificadosService } from './certificados.service.js';
import { VencimientosService } from './vencimientos.service.js';
import { VencimientosTarea } from './vencimientos.tarea.js';

/**
 * Certificados (03 §4.6 certificado y recertificacion): Mis certificados, PDF, verificación pública,
 * emisión al aprobar y job diario de vencimientos (HU-T08 #70); lista del admin, reenvío y
 * revocación (HU-A09 #73). Las reglas compartidas están en @novit/reglas (RN-CER-02 a RN-CER-04 y RN-CER-07).
 * Exporta CertificadosService para que la evaluación encole el PDF del certificado que emite.
 */
@Module({
  controllers: [MisCertificadosController, CertificadosController, VerificacionController],
  providers: [
    CertificadosService,
    CertificadosAdminService,
    VencimientosService,
    VencimientosTarea,
  ],
  exports: [CertificadosService, VencimientosService],
})
export class CertificadosModule {}
