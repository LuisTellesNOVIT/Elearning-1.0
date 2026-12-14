import { Module } from '@nestjs/common';

/**
 * Activación por DNI sin sesión (`/public/activacion/…`, HU-T14 #85): enlace, búsqueda por documento,
 * identidad, correo, código y PIN (RN-ACT-02 a RN-ACT-09). Lee con las funciones SECURITY DEFINER de la
 * migración de la etapa 3 y escribe con el contexto de la empresa del enlace y el camino público.
 * Se registra vacío en T-25 (#223).
 */
@Module({})
export class ActivacionPublicoModule {}
