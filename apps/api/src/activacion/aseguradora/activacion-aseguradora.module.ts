import { Module } from '@nestjs/common';

/**
 * Activación vista por la aseguradora (HU-S05 #82): % por empresa, bandeja de inclusión SCTR
 * (RN-ACT-11) y «sin arranque» (RN-ACT-15). Se registra vacío en T-25 (#223).
 */
@Module({})
export class ActivacionAseguradoraModule {}
