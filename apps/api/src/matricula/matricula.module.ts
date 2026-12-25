import { Module } from '@nestjs/common';
import { MatriculaService } from './matricula.service.js';
import { MatriculasController } from './matriculas.controller.js';
import { MisMatriculasController } from './mis-matriculas.controller.js';
import { ReinicioPruebaService } from './reinicio-prueba.service.js';

/** Matrícula y progreso (03 §4.4, 07 §6). HU-T03 (#63) crea la base: Mis cursos y autoinscripción;
 * T-26 (#233) agrega la matrícula por la empresa (POST /matriculas). */
@Module({
  controllers: [MisMatriculasController, MatriculasController],
  providers: [MatriculaService, ReinicioPruebaService],
  exports: [MatriculaService],
})
export class MatriculaModule {}
