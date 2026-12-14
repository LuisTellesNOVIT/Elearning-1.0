import { Module } from '@nestjs/common';

/**
 * Encuestas de satisfacción (03 §4.7): configuración y resultados de la empresa (HU-A11 #80) y la
 * respuesta del trabajador por enlace o en la plataforma (HU-T07 #78), con el promedio por categoría y
 * el NPS de @novit/reglas (RN-ENC-09, RN-ENC-10). Se registra vacío en T-25 (#223).
 */
@Module({})
export class EncuestasModule {}
