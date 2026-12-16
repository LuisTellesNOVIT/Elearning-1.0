import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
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
import type { Request } from 'express';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import {
  AdminInicialDto,
  AdminNombradoRespuesta,
  ClienteCreadoRespuesta,
  ConsultaClientesDto,
  CrearClienteDto,
  ListaClientesRespuesta,
  SuspenderClienteDto,
  SuspensionRespuesta,
} from './clientes.dto.js';
import { ClientesService } from './clientes.service.js';
import {
  ConfigurarEmpresaDto,
  EmpresaConfiguracionRespuesta,
  EmpresaDetalleRespuesta,
} from './empresas.dto.js';
import { EmpresasService } from './empresas.service.js';

/**
 * Empresas (07 §2): consola de clientes (HU-S01 #90), detalle y personalización (HU-A13, #83).
 */
@ApiTags('organización')
@Controller('empresas')
export class EmpresasController {
  constructor(
    private readonly servicio: EmpresasService,
    private readonly clientes: ClientesService,
  ) {}

  @Get()
  @RequierePermiso('empresa.listar')
  @ApiOperation({
    summary:
      'Consola de clientes (HU-S01, P-136 #257): empresas del alcance (AA sus empresas, SA todas; RN-ORG-02) con razón social y RUC, origen, estado, usuarios activos, % que ingresó en 30 días, % de cumplimiento (RN-REP-04, la función del Tablero) y fecha de alta. Indicadores: clientes activos, usuarios activos, ingreso en 30 días y cumplimiento consolidado. Filtros estado, rubro y origen; búsqueda por razón social o RUC sin mayúsculas ni tildes; orden por razón social; 50 por página, hasta 100. Sin planes, pagos, almacenamiento ni «Entrar como soporte» (decisión #45).',
  })
  @ApiOkResponse({ type: ListaClientesRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo admin de aseguradora y superadmin.' })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() consulta: ConsultaClientesDto) {
    return this.clientes.listar(alcance, consulta);
  }

  @Post()
  @RequierePermiso('empresa.crear')
  @ApiOperation({
    summary:
      'Alta manual (RN-ORG-08, decisión #101): RUC (RN-ORG-01), razón social, rubro y el admin inicial, que queda invitado con el enlace de 7 días por correo (RN-USR-05). Nace activa, origen manual, con nota mínima 14.0, vigencia 12 meses y alerta 30 días. Aseguradora: la del admin de aseguradora; para el superadmin, la única activa (o aseguradora_id si hay varias). Queda auditada.',
  })
  @ApiCreatedResponse({ type: ClienteCreadoRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: «El RUC no es válido.» (RN-ORG-01), sin admin inicial o con sus datos inválidos (RN-USR-01 a RN-USR-04), razón social o rubro.',
  })
  @ApiConflictResponse({
    description:
      'CONFLICTO «Ya existe una empresa con ese RUC.» (RN-ORG-01) · CORREO_LIMITE «Este correo ya está en 2 cuentas. Usa otro correo.» (RN-ACT-05).',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearClienteDto,
    @Req() req: Request,
  ) {
    return this.clientes.crear(alcance, dto, req.ip ?? null);
  }

  @Post(':id/suspender')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('empresa.suspender')
  @ApiOperation({
    summary:
      'Suspende o reactiva (RN-ORG-03, P-136 #257). Solo el superadmin (decisión #58). accion = suspender exige motivo de 5 a 300 caracteres; 08 empresa.estado: activa ⇄ suspendida. Queda en la auditoría con el motivo y no se avisa a la empresa.',
  })
  @ApiOkResponse({ type: SuspensionRespuesta })
  @ApiForbiddenResponse({ description: 'SIN_PERMISO: solo el superadmin (CP-ORG-11).' })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: motivo fuera de 5 a 300 caracteres.',
  })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA: suspender una ya suspendida o reactivar una activa (CP-ORG-17).',
  })
  suspender(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: SuspenderClienteDto,
    @Req() req: Request,
  ) {
    return this.clientes.suspender(alcance, id, dto, req.ip ?? null);
  }

  @Post(':id/admin')
  @RequierePermiso('empresa.crear')
  @ApiOperation({
    summary:
      '«Nombrar admin» (P-156 #320, P-160 #330): solo si la empresa no tiene un admin_empresa activo o invitado. Con los datos del admin inicial. Persona nueva: se crea invitada. Ya tiene cuenta en la empresa sin contraseña (pre_matriculado o con PIN): recibe el rol admin_empresa en su misma cuenta, que conserva su estado, y un enlace de invitación de 7 días para definir su contraseña (POST /auth/activar). Ya tiene contraseña: solo el rol y un aviso por correo. Al aceptar la invitación se le envía el Kit de arranque (RN-ACT-16). Queda auditado.',
  })
  @ApiCreatedResponse({ type: AdminNombradoRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: empresa fuera del alcance (RN-ORG-02).' })
  @ApiConflictResponse({
    description:
      'CONFLICTO «La empresa ya tiene un admin.» (CP-ORG-18) · CONFLICTO «Ya existe un usuario con ese correo en la empresa.» · CORREO_LIMITE (RN-ACT-05) · CONFLICTO si la persona está dada de baja.',
  })
  nombrarAdmin(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: AdminInicialDto,
    @Req() req: Request,
  ) {
    return this.clientes.nombrarAdmin(alcance, id, dto, req.ip ?? null);
  }

  @Get(':id')
  @RequierePermiso('empresa.ver')
  @ApiOperation({
    summary:
      'Datos y configuración de la empresa (nota mínima, vigencia, días de alerta, nombre visible y URL firmada del logo, 15 minutos) y el detalle de «Clientes» (HU-S01, P-136 #257): indicadores de uso y cumplimiento (RN-REP-04), admins con su contacto, póliza SCTR vigente y si se puede «Nombrar admin» (P-156 #320). AE su empresa, AA las de su aseguradora, SA todas; otra responde 404.',
  })
  @ApiOkResponse({ type: EmpresaDetalleRespuesta })
  leer(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.leer(alcance, id);
  }

  @Patch(':id')
  @RequierePermiso('empresa.configurar')
  @ApiOperation({
    summary:
      'Personalización (RN-ORG-06, RN-ORG-07): nota mínima, vigencia, días de alerta, nombre visible del portal y logo (clave del archivo subido con POST /recursos/subidas; null lo quita). No cambia colores, logo ni nombre de la aseguradora. Queda auditado (P-117, #216).',
  })
  @ApiOkResponse({ type: EmpresaConfiguracionRespuesta })
  @ApiUnprocessableEntityResponse({
    description:
      'VALIDACION: parámetros fuera de rango (RN-ORG-06), nombre de más de 60 caracteres, logo inválido o un campo no permitido (RN-ORG-07).',
  })
  configurar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ConfigurarEmpresaDto,
    @Req() req: Request,
  ) {
    return this.servicio.configurar(alcance, id, dto, req.ip ?? null);
  }
}
