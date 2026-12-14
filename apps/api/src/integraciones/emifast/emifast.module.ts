import { Module } from '@nestjs/common';

/**
 * API de Emifast (03 §4.14 sincronizacion_emifast, sincronizacion_error y lote_emifast; HU-E01 #81):
 * token, empresas, trabajadores, bajas y retorno de certificados (RN-INT-08 a RN-INT-19), con el contexto
 * de RLS acotado a la aseguradora de su integración (decisión #133). Se registra vacío en T-25 (#223).
 */
@Module({})
export class EmifastModule {}
