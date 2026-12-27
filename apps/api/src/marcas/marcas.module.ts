import { Module } from '@nestjs/common';
import { MarcasController } from './marcas.controller.js';
import { MarcasService } from './marcas.service.js';

/** Más de una aseguradora («marca») en la misma base (T-172 #625). */
@Module({ controllers: [MarcasController], providers: [MarcasService] })
export class MarcasModule {}
