import { Module } from '@nestjs/common';
import { CalificacionesModule } from '../certificacion/calificaciones/calificaciones.module.js';
import { RutasModule } from '../rutas/rutas.module.js';
import { EquipoController } from './equipo.controller.js';
import { EquipoService } from './equipo.service.js';
import { ImportacionesService } from './importaciones.service.js';
import { Invitaciones } from './invitaciones.js';
import {
  CatalogoAccesoController,
  ImportacionesController,
  UsuariosController,
} from './usuarios.controller.js';
import { UsuariosService } from './usuarios.service.js';

/** Usuarios y roles (07 §3, HU-A02 #60) y «Equipo» de la consola (HU-S06 #325). ImportacionesController va primero (orden de rutas). */
@Module({
  imports: [RutasModule, CalificacionesModule],
  controllers: [
    ImportacionesController,
    UsuariosController,
    CatalogoAccesoController,
    EquipoController,
  ],
  providers: [UsuariosService, ImportacionesService, Invitaciones, EquipoService],
  exports: [UsuariosService],
})
export class UsuariosModule {}
