import { Module } from '@nestjs/common';
import { OrganizacionController } from './organizacion.controller.js';
import { OrganizacionService } from './organizacion.service.js';

/** Módulo «Organización e identidad» (03 §4.1): sedes, áreas y puestos (HU-A02, #60). */
@Module({ controllers: [OrganizacionController], providers: [OrganizacionService] })
export class OrganizacionModule {}
