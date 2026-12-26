import { Module } from '@nestjs/common';
import { MatriculaModule } from '../matricula/matricula.module.js';
import { PracticasModule } from '../practicas/practicas.module.js';
import { InicioController } from './inicio.controller.js';
import { InicioService } from './inicio.service.js';

/** Inicio del trabajador (HU-T02, #62): solo lectura sobre matrícula y progreso_leccion. */
@Module({
  imports: [MatriculaModule, PracticasModule],
  controllers: [InicioController],
  providers: [InicioService],
})
export class InicioModule {}
