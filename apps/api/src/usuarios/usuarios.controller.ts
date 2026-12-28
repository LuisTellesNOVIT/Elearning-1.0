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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { IdPipe } from '../comun/id-pipe.js';
import { AlcanceActual, RequierePermiso, RequiereRol, SinMarca } from '../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../seguridad/sesion.js';
import { ImportacionesService } from './importaciones.service.js';
import {
  AltaUsuarioRespuesta,
  CatalogoPermisoRespuesta,
  CatalogoRolRespuesta,
  CrearUsuarioDto,
  EditarUsuarioDto,
  FiltroUsuariosDto,
  ImportarUsuariosDto,
  InvitacionRespuesta,
  ListaUsuariosRespuesta,
  PerfilUsuarioRespuesta,
  ReenviarInvitacionDto,
  UsuarioRespuesta,
} from './usuarios.dto.js';
import { UsuariosService } from './usuarios.service.js';

/** 10 MB: holgado para 5,000 filas de la plantilla (RN-USR-07). Más grande → 413 ARCHIVO_GRANDE. */
const TAMANO_MAXIMO_EXCEL = 10 * 1024 * 1024;

const ip = (req: Request): string | null => req.ip ?? null;

/**
 * Importaciones (07 §3). Va en su propio controlador, registrado antes que UsuariosController, para
 * que `/usuarios/importaciones/{id}` no lo tome `/usuarios/{id}`.
 */
@ApiTags('usuarios')
@Controller('usuarios/importaciones')
export class ImportacionesController {
  constructor(private readonly servicio: ImportacionesService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('usuario.importar')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: TAMANO_MAXIMO_EXCEL, files: 1 } }),
  )
  @ApiOperation({
    summary:
      'Sube el .xlsx de usuarios con la plantilla oficial; las filas se validan en cola (RN-USR-07, decisión #11).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['archivo'],
      properties: {
        archivo: { type: 'string', format: 'binary' },
        empresa_id: { type: 'string', format: 'uuid', description: 'Solo superadmin.' },
      },
    },
  })
  @ApiAcceptedResponse({ description: 'Importación en estado «validando».' })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: no es la plantilla oficial o pasa de 5,000 filas.',
  })
  @ApiPayloadTooLargeResponse({ description: 'ARCHIVO_GRANDE' })
  iniciar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @UploadedFile() archivo: { originalname: string; buffer: Buffer } | undefined,
    @Body() dto: ImportarUsuariosDto,
    @Req() req: Request,
  ) {
    return this.servicio.iniciar(alcance, archivo, dto.empresa_id, ip(req));
  }

  @Get(':id')
  @RequierePermiso('usuario.importar')
  @ApiOperation({
    summary: 'Resultado por fila y enlace firmado (15 min) al Excel de errores (RN-USR-07).',
  })
  @ApiOkResponse({ description: 'Resultado de la importación.' })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.obtener(alcance, id);
  }
}

@ApiTags('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly servicio: UsuariosService) {}

  @Get()
  @RequierePermiso('usuario.ver')
  @ApiOperation({
    summary:
      'Lista con búsqueda (nombre, documento) y filtros sede, área, puesto, estado y rol, con el avance de cada usuario (RN-SEG-08, P-178 #433).',
  })
  @ApiOkResponse({ type: ListaUsuariosRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud, @Query() filtro: FiltroUsuariosDto) {
    return this.servicio.listar(alcance, filtro);
  }

  @Get(':id')
  @RequierePermiso('usuario.ver')
  @ApiOperation({
    summary:
      '«Ver perfil»: datos, matrículas y avance, solo lectura (P-178 #433); fuera del alcance responde 404 (RN-SEG-08, CP-SEG-09, decisión #9).',
  })
  @ApiOkResponse({ type: PerfilUsuarioRespuesta })
  obtener(@AlcanceActual() alcance: AlcanceSolicitud, @Param('id', IdPipe) id: string) {
    return this.servicio.perfil(alcance, id);
  }

  @Post()
  @RequierePermiso('usuario.gestionar')
  @ApiOperation({
    summary:
      'Alta individual: queda invitado; la invitación sale por correo o, sin correo, el admin copia el enlace (RN-USR-01..05, decisión #12).',
  })
  @ApiCreatedResponse({ type: AltaUsuarioRespuesta })
  @ApiUnprocessableEntityResponse({ description: 'VALIDACION por campo (RN-USR-01 a RN-USR-04).' })
  @ApiConflictResponse({
    description:
      'CONFLICTO: documento o correo repetido en la empresa (RN-USR-01, #116). CORREO_LIMITE: el correo ya está en 2 cuentas (#117).',
  })
  crear(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Body() dto: CrearUsuarioDto,
    @Req() req: Request,
  ) {
    return this.servicio.crear(alcance, dto, ip(req));
  }

  @Patch(':id')
  @RequierePermiso('usuario.gestionar')
  @ApiOperation({
    summary:
      'Edita datos, puesto, sede y roles (RN-USR-08: no el propio; RN-USR-09: deja al menos un admin activo).',
  })
  @ApiOkResponse({ type: UsuarioRespuesta })
  @ApiConflictResponse({
    description: 'CONFLICTO: último admin activo (RN-USR-09) o correo repetido.',
  })
  editar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: EditarUsuarioDto,
    @Req() req: Request,
  ) {
    return this.servicio.editar(alcance, id, dto, ip(req));
  }

  @Post(':id/desactivar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('usuario.gestionar')
  @ApiOperation({
    summary: 'Baja lógica: pasa a inactivo y conserva el historial (RN-USR-06, RN-USR-09).',
  })
  @ApiOkResponse({ type: UsuarioRespuesta })
  @ApiConflictResponse({
    description: 'TRANSICION_INVALIDA (ya inactivo) o CONFLICTO (último admin).',
  })
  desactivar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ) {
    return this.servicio.desactivar(alcance, id, ip(req));
  }

  @Post(':id/reenviar-invitacion')
  @HttpCode(HttpStatus.OK)
  // P-168 (#368): AE y SA como en usuario.gestionar; el AA, solo a los admins de sus empresas
  // (Clientes → detalle). Un {id} de otro rol responde 404 al AA.
  @RequiereRol('admin_empresa', 'admin_aseguradora', 'superadmin')
  @ApiOperation({
    summary:
      'Emite un enlace nuevo de 7 días y anula el anterior; por correo o para copiar. Uno por hora (RN-USR-05, decisión #115). Al invitado y al admin_empresa activo sin contraseña (P-168 #368); a otro, 409 CONFLICTO. AE su empresa, SA todas, AA solo los admin_empresa de sus empresas (otro usuario: 404). Queda auditado.',
  })
  @ApiOkResponse({ type: InvitacionRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»: no está invitado ni es un admin_empresa activo sin contraseña.',
  })
  @ApiTooManyRequestsResponse({ description: 'LIMITE, con Retry-After.' })
  reenviar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: ReenviarInvitacionDto,
    @Req() req: Request,
  ) {
    return this.servicio.reenviarInvitacion(alcance, id, dto, { auditar: { ip: ip(req) } });
  }
}

@ApiTags('usuarios')
@Controller()
export class CatalogoAccesoController {
  constructor(private readonly servicio: UsuariosService) {}

  @SinMarca()
  @Get('roles')
  @RequierePermiso('usuario.gestionar')
  @ApiOperation({
    summary: 'Catálogo de roles del sistema con sus permisos (decisiones #6 y #58).',
  })
  @ApiOkResponse({ type: [CatalogoRolRespuesta] })
  roles(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.servicio.roles(alcance);
  }

  @SinMarca()
  @Get('permisos')
  @RequierePermiso('usuario.gestionar')
  @ApiOperation({ summary: 'Catálogo de permisos (05, sección 4).' })
  @ApiOkResponse({ type: [CatalogoPermisoRespuesta] })
  permisos(@AlcanceActual() alcance: AlcanceSolicitud) {
    return this.servicio.permisos(alcance);
  }
}
