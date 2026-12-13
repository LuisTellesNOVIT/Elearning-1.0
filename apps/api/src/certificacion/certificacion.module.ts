import { Module } from '@nestjs/common';
import { CalificacionesModule } from './calificaciones/calificaciones.module.js';
import { CertificadosModule } from './certificados/certificados.module.js';

/**
 * Módulo «Calificaciones y certificación» del modelo de datos (03 §4.6), con dos submódulos, como
 * cursos/catalogo y cursos/gestion: certificados (HU-T08, HU-A09) y calificaciones (HU-A06). T-23
 * (#192).
 */
@Module({
  imports: [CertificadosModule, CalificacionesModule],
})
export class CertificacionModule {}
