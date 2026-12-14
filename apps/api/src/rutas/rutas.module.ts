import { Module } from '@nestjs/common';
import { MatriculaRutasService } from './matricula-rutas.service.js';
import { RutasController } from './rutas.controller.js';
import { RutasService } from './rutas.service.js';

/**
 * Rutas de aprendizaje (03 §4.3 ruta, ruta_curso y ruta_asignacion; 07 §5).
 *
 * - HU-A07 (#80): editor y asignaciones (RutasService) y la matrícula por ruta en cola
 *   (MatriculaRutasService, RN-RUT-02). Usuarios, Emifast y Activación llaman a
 *   `MatriculaRutasService.alCambiarUsuario` o `matricularUsuarioEnTransaccion` al crear un
 *   trabajador o cambiarle el puesto, el área o la sede.
 * - El bloqueo por prerrequisito (RN-RUT-04) está en `prerrequisitos.ts`, sin inyección: lo usan la
 *   matrícula, el catálogo, el progreso y la evaluación, y Mis rutas (HU-T11, #85) con
 *   `rutasActivasDe` y `bloqueosDe`.
 */
@Module({
  controllers: [RutasController],
  providers: [RutasService, MatriculaRutasService],
  exports: [MatriculaRutasService],
})
export class RutasModule {}
