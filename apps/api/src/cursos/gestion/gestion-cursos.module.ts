import { type DynamicModule, Module } from '@nestjs/common';
import type { Configuracion } from '../../configuracion/configuracion.js';
import {
  ContenidoScormController,
  crearFirmaContenidoScorm,
  FIRMA_CONTENIDO_SCORM,
} from './contenido-scorm.js';
import { CursosGestionController, RecursosController } from './cursos-gestion.controller.js';
import { CursosGestionService, ENTORNO_MUESTRA } from './cursos-gestion.service.js';
import { EstructuraService } from './estructura.service.js';
import { PaquetesScormController } from './paquetes-scorm.controller.js';
import { PaquetesScormService } from './paquetes-scorm.service.js';
import { RecursosService } from './recursos.service.js';
import { crearSubidasFirmadas, SUBIDAS_FIRMADAS } from './subidas-firmadas.js';
import { SubidasLocalesController } from './subidas-locales.controller.js';
import { TRANSCODIFICADOR, TranscodificadorPrueba } from './transcodificador.js';

/**
 * Escrituras del módulo «Catálogo y contenido» (03 §4.2): editor de cursos, archivos y SCORM
 * (HU-A03, #67). Las lecturas del catálogo van aparte, en `cursos/catalogo` (HU-T03/T04).
 */
@Module({})
export class GestionCursosModule {
  static registrar(config: Configuracion): DynamicModule {
    return {
      module: GestionCursosModule,
      controllers: [
        CursosGestionController,
        RecursosController,
        ContenidoScormController,
        PaquetesScormController,
        ...(config.ARCHIVOS_DRIVER === 'local' ? [SubidasLocalesController] : []),
      ],
      providers: [
        CursosGestionService,
        EstructuraService,
        RecursosService,
        PaquetesScormService,
        { provide: SUBIDAS_FIRMADAS, useFactory: () => crearSubidasFirmadas(config) },
        { provide: FIRMA_CONTENIDO_SCORM, useFactory: () => crearFirmaContenidoScorm(config) },
        // RN-CUR-07: solo la implementación de prueba hasta que NOVIT elija el servicio (#161).
        { provide: TRANSCODIFICADOR, useClass: TranscodificadorPrueba },
        // Decisión #24: APP_ENTORNO de la configuración y CONTENIDO_MUESTRA_PERMITIDO del entorno.
        {
          provide: ENTORNO_MUESTRA,
          useValue: {
            APP_ENTORNO: config.APP_ENTORNO,
            VERCEL_ENV: process.env.VERCEL_ENV,
            CONTENIDO_MUESTRA_PERMITIDO: process.env.CONTENIDO_MUESTRA_PERMITIDO,
          },
        },
      ],
      exports: [FIRMA_CONTENIDO_SCORM, CursosGestionService],
    };
  }
}
