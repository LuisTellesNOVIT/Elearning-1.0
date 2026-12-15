import { Module } from '@nestjs/common';
import { RutasModule } from '../rutas/rutas.module.js';
import { ImportacionesService } from './importaciones.service.js';
import { Invitaciones } from './invitaciones.js';
import {
  CatalogoAccesoController,
  ImportacionesController,
  UsuariosController,
} from './usuarios.controller.js';
import { UsuariosService } from './usuarios.service.js';

/** Usuarios y roles (07 §3, HU-A02 #60). ImportacionesController va primero (orden de rutas). */
@Module({
  imports: [RutasModule],
  controllers: [ImportacionesController, UsuariosController, CatalogoAccesoController],
  providers: [UsuariosService, ImportacionesService, Invitaciones],
  exports: [UsuariosService],
})
export class UsuariosModule {}
