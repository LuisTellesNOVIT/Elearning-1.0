import { Module } from '@nestjs/common';
import { CatalogoController } from './catalogo.controller.js';
import { CatalogoService } from './catalogo.service.js';

/** Catálogo y contenido (03 §4.2): lecturas de cursos. Las escrituras van en cursos/gestion (#67). */
@Module({
  controllers: [CatalogoController],
  providers: [CatalogoService],
})
export class CatalogoModule {}
