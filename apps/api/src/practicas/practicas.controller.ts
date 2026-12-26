import { Body, Controller, Delete, Get, Param, Post, Put, Query, Req } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { MENSAJES_PRACTICA } from '@novit/reglas';
import type { Request } from 'express';
import { ipDeSolicitud } from '../auditoria/auditoria.service.js';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ConfiguracionPracticaService } from './configuracion-practica.service.js';
import { MisPracticasService } from './mis-practicas.service.js';
import {
  ConfigPracticaRespuesta,
  FiltroPracticasDto,
  GuardarConfigPracticaDto,
  ListaPracticasRespuesta,
  MisPracticasRespuesta,
  PracticaParaRegistrar,
  PracticaRegistrada,
  RegistrarPracticaDto,
  ReportePracticasRespuesta,
} from './practicas.dto.js';
import { PracticasService } from './practicas.service.js';
import { ReportePracticasService } from './reporte-practicas.service.js';

const M = MENSAJES_PRACTICA;
const NO_CONFIGURA =
  'SIN_PERMISO: solo el admin de empresa, el admin de aseguradora y el superadmin (empresa.configurar).';
const NO_REGISTRA =
  'SIN_PERMISO: solo el supervisor y el admin de empresa (practica.registrar, RN-PRA-05).';

/** 07-api-rest.md §8, T-170 (#621): práctica en el puesto. */
@ApiTags('practicas')
@Controller('practicas')
export class PracticasController {
  constructor(
    private readonly configuracion: ConfiguracionPracticaService,
    private readonly practicas: PracticasService,
    private readonly reporte: ReportePracticasService,
  ) {}

  @Get('configuracion')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary:
      'Configuración vigente de la práctica y de quién es (RN-PRA-01): la aseguradora y NOVIT ven la general; la empresa, la suya o la general. Incluye los cursos con lista de pasos.',
  })
  @ApiOkResponse({ type: ConfigPracticaRespuesta })
  @ApiForbiddenResponse({ description: NO_CONFIGURA })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ConfigPracticaRespuesta> {
    return this.configuracion.obtener(alcance);
  }

  @Put('configuracion')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary:
      'Guarda la configuración general o la de la empresa (RN-PRA-02). Lo ya registrado no cambia. Queda auditado.',
  })
  @ApiOkResponse({ type: ConfigPracticaRespuesta })
  @ApiForbiddenResponse({ description: NO_CONFIGURA })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION: «${M.cursos}», «${M.cursoSinLista}», «${M.plazo}» o «${M.repeticion}».`,
  })
  guardar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: GuardarConfigPracticaDto,
    @Req() req: Request,
  ): Promise<ConfigPracticaRespuesta> {
    return this.configuracion.guardar(alcance, dto, ipDeSolicitud(req));
  }

  @Delete('configuracion')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary: 'La empresa quita la suya y vuelve a la general (RN-PRA-01). Queda auditado.',
  })
  @ApiOkResponse({ type: ConfigPracticaRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo el admin de empresa.' })
  usarGeneral(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Req() req: Request,
  ): Promise<ConfigPracticaRespuesta> {
    return this.configuracion.usarGeneral(alcance, ipDeSolicitud(req));
  }

  @Get('reporte')
  @RequierePermiso('reporte.ver')
  @ApiOperation({
    summary:
      'Por curso y por sede: demostradas, por reforzar y pendientes, y el paso que más se refuerza (RN-PRA-09). El supervisor, solo de sus sedes. Sin nombres.',
  })
  @ApiOkResponse({ type: ReportePracticasRespuesta })
  verReporte(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ReportePracticasRespuesta> {
    return this.reporte.obtener(alcance);
  }

  @Get()
  @RequierePermiso('practica.registrar')
  @ApiOperation({
    summary:
      'Trabajadores con un curso con práctica en el alcance de quien consulta (RN-PRA-04): el supervisor, sus sedes; el admin, su empresa. Primero lo más urgente.',
  })
  @ApiOkResponse({ type: ListaPracticasRespuesta })
  @ApiForbiddenResponse({ description: NO_REGISTRA })
  listar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() filtro: FiltroPracticasDto,
  ): Promise<ListaPracticasRespuesta> {
    return this.practicas.listar(alcance, filtro);
  }

  @Get(':usuario_id/:curso')
  @RequierePermiso('practica.registrar')
  @ApiOperation({
    summary: 'La lista de pasos del curso para registrar a un trabajador y su último registro.',
  })
  @ApiOkResponse({ type: PracticaParaRegistrar })
  @ApiForbiddenResponse({ description: NO_REGISTRA })
  @ApiNotFoundResponse({
    description: 'NO_ENCONTRADO: no existe, es de otra sede o empresa, o no tiene esa práctica.',
  })
  abrir(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('usuario_id', IdPipe) usuarioId: string,
    @Param('curso') curso: string,
  ): Promise<PracticaParaRegistrar> {
    return this.practicas.abrir(alcance, usuarioId, curso);
  }

  @Post()
  @RequierePermiso('practica.registrar')
  @ApiOperation({
    summary:
      'Registra la práctica con todos sus pasos (RN-PRA-06 a RN-PRA-08). Repetir la misma clave devuelve la ya guardada. No cambia la nota, el certificado ni los puntos (RN-PRA-10).',
  })
  @ApiCreatedResponse({ type: PracticaRegistrada })
  @ApiForbiddenResponse({
    description: `SIN_PERMISO: «${M.propia}», «${M.deSupervisor}», «${M.soloSupervisor}» o sin el permiso practica.registrar.`,
  })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra sede o empresa.' })
  @ApiConflictResponse({ description: `CONFLICTO: «${M.noDisponible}» o «${M.claveUsada}»` })
  @ApiUnprocessableEntityResponse({ description: `VALIDACION: «${M.faltanPasos}» o «${M.nota}»` })
  registrar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: RegistrarPracticaDto,
    @Req() req: Request,
  ): Promise<PracticaRegistrada> {
    return this.practicas.registrar(alcance, dto, ipDeSolicitud(req));
  }
}

/** 07-api-rest.md §8, T-170 (#621): lo que ve el trabajador. */
@ApiTags('practicas')
@Controller('me/practicas')
@RequiereRol('trabajador')
export class MisPracticasController {
  constructor(private readonly servicio: MisPracticasService) {}

  @Get()
  @ApiOperation({
    summary:
      'Las prácticas propias: estado, pasos por mejorar, nota, próxima fecha y lección para repasar (RN-PRA-09).',
  })
  @ApiOkResponse({ type: MisPracticasRespuesta })
  async mias(@AlcanceActual() alcance: AlcanceSolicitud): Promise<MisPracticasRespuesta> {
    return { datos: await this.servicio.mias(alcance) };
  }
}
