import { Module } from '@nestjs/common';

/**
 * Leads (03 §4.12; T-33 #262): lead y lead_nota. Los endpoints los agrega HU-S03 (#92):
 * POST /public/leads va por la función lead_publico_crear (RN-LEA-01, RN-LEA-02) y «Convertir» usa el
 * alta de empresa con su admin inicial de organizacion/alta-empresa.ts (RN-LEA-04, RN-ORG-08).
 */
@Module({})
export class LeadsModule {}
