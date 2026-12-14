import { Module } from '@nestjs/common';
import { EmpresasController } from './empresas.controller.js';
import { EmpresasService } from './empresas.service.js';
import { OrganizacionController } from './organizacion.controller.js';
import { OrganizacionService } from './organizacion.service.js';

/**
 * Módulo «Organización e identidad» (03 §4.1): sedes, áreas y puestos (HU-A02, #60) y la
 * personalización de la empresa (HU-A13, #83).
 */
@Module({
  controllers: [OrganizacionController, EmpresasController],
  providers: [OrganizacionService, EmpresasService],
})
export class OrganizacionModule {}
