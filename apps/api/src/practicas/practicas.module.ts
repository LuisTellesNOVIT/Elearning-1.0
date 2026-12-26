import { Module } from '@nestjs/common';
import { ConfiguracionPracticaService } from './configuracion-practica.service.js';
import { MisPracticasService } from './mis-practicas.service.js';
import { MisPracticasController, PracticasController } from './practicas.controller.js';
import { PracticasService } from './practicas.service.js';
import { ReportePracticasService } from './reporte-practicas.service.js';

/** Práctica en el puesto (T-170 #621, RN-PRA-01 a RN-PRA-10). El aviso de los lunes: avisos-programados. */
@Module({
  controllers: [PracticasController, MisPracticasController],
  providers: [
    ConfiguracionPracticaService,
    MisPracticasService,
    PracticasService,
    ReportePracticasService,
  ],
  // Inicio muestra las del trabajador (GET /me/inicio).
  exports: [MisPracticasService],
})
export class PracticasModule {}
