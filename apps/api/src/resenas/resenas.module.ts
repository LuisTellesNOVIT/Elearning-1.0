import { Module } from '@nestjs/common';
import { ResenasController } from './resenas.controller.js';
import { ResenasService } from './resenas.service.js';

/** Reseñas del curso (03 §4.4 resena_curso, HU-T04 #64). La moderación llega en otra etapa. */
@Module({
  controllers: [ResenasController],
  providers: [ResenasService],
})
export class ResenasModule {}
