import { Module } from '@nestjs/common';

/**
 * Certificados (03 §4.6 certificado y recertificacion): Mis certificados, verificación pública y job
 * diario de vencimientos (HU-T08 #70), y reenvío y revocación (HU-A09 #73). Se registra vacío en T-23
 * (#192) para que las historias de la etapa 2 no choquen en app.module.ts. Las reglas compartidas
 * están en @novit/reglas (RN-CER-02 a RN-CER-04 y RN-CER-07).
 */
@Module({})
export class CertificadosModule {}
