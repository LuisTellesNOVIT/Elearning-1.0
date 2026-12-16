import { Controller, Get, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AlcanceActual, RequierePermiso } from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import { ConsultaPaquetesScormDto, ListaPaquetesScormRespuesta } from './paquetes-scorm.dto.js';
import { PaquetesScormService } from './paquetes-scorm.service.js';

/** «Contenido SCORM» del admin (T-49 #340, P-161 #339): AE su empresa, SA todo (RN-SEG-08). */
@ApiTags('cursos')
@Controller()
export class PaquetesScormController {
  constructor(private readonly paquetes: PaquetesScormService) {}

  @Get('gestion/scorm')
  @RequierePermiso('curso.gestionar')
  @ApiOperation({
    summary:
      'Paquetes SCORM de las lecciones de los cursos de la empresa, con curso, lección, versión, tamaño, fecha y estado del procesamiento (solo lectura; P-161).',
  })
  @ApiOkResponse({ type: ListaPaquetesScormRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: curso_id fuera del alcance o eliminado.' })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() consulta: ConsultaPaquetesScormDto) {
    return this.paquetes.listar(alcance, consulta);
  }
}
