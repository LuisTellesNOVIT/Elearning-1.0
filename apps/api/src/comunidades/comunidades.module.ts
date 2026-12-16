import { Global, Module } from '@nestjs/common';
import { MembresiaComunidades } from './membresia.service.js';

/**
 * Comunidades (03 §4.8; T-33 #262): comunidades, miembros, publicaciones, comentarios, reacciones,
 * votos, asistencias, lecturas y reportes. Los endpoints los agrega HU-T09 (#87). Por ahora expone
 * la membresía de RN-COM-09, que usan usuarios, matrícula, activación y el job diario de logros.
 * Es global (HU-T09 #87) para que esos módulos la usen sin importarlo uno por uno.
 */
@Global()
@Module({
  providers: [MembresiaComunidades],
  exports: [MembresiaComunidades],
})
export class ComunidadesModule {}
