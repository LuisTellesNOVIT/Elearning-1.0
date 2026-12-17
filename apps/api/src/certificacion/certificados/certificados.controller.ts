import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ipDeSolicitud } from '../../auditoria/auditoria.service.js';
import { ErrorApi } from '../../comun/error-api.js';
import { IdPipe } from '../../comun/id-pipe.js';
import {
  AlcanceActual,
  Publico,
  RequierePermiso,
  RequiereRol,
} from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
import {
  ConsultaCertificadosDto,
  ListaCertificadosAdminRespuesta,
  ReenvioCertificadoRespuesta,
  RevocacionCertificadoRespuesta,
  RevocarCertificadoDto,
} from './certificados-admin.dto.js';
import { CertificadosAdminService } from './certificados-admin.service.js';
import { ListaCertificadosPropiosRespuesta, VerificacionRespuesta } from './certificados.dto.js';
import { CertificadosService } from './certificados.service.js';
import { LimiteVerificacion } from './limite-verificacion.js';

/** Mis certificados (07 §9, HU-T08 #70). Solo el rol trabajador y solo lo propio (RN-SEG-08). */
@ApiTags('certificados')
@Controller('me/certificados')
@RequiereRol('trabajador')
export class MisCertificadosController {
  constructor(private readonly servicio: CertificadosService) {}

  @Get()
  @ApiOperation({
    summary:
      'Mis certificados: estado (vigente, por vencer, vencido o revocado), código, curso, emisión y vencimiento; solo los del trabajador de la sesión (RN-SEG-08, P-103 #201, P-97 #195).',
  })
  @ApiOkResponse({ type: ListaCertificadosPropiosRespuesta })
  listar(@AlcanceActual() alcance: AlcanceSolicitud): Promise<ListaCertificadosPropiosRespuesta> {
    return this.servicio.misCertificados(alcance);
  }
}

/**
 * Certificados (07 §9): PDF (TR lo propio, AE su empresa y SA todo, permiso certificado.ver; HU-T08
 * #70) y, del admin (HU-A09 #73, P-98 #196), lista y reenvío para AE y SA, y revocación solo para
 * SA (certificado.revocar, RN-CER-06).
 */
@ApiTags('certificados')
@Controller('certificados')
export class CertificadosController {
  constructor(
    private readonly servicio: CertificadosService,
    private readonly admin: CertificadosAdminService,
  ) {}

  @Get()
  @RequierePermiso('certificado.ver')
  @ApiOperation({
    summary:
      'Certificados del alcance (AE su empresa, SA todo), por vence_en ascendente y de a 50; filtros estado, curso_id, sede_id y q (nombre, documento o código, sin mayúsculas ni tildes), con el conteo por estado para los chips (P-98, #196; RN-CER-04, RN-SEG-08). El superadmin acepta empresa_id para ver una empresa desde la consola (T-71, #412); una empresa fuera del alcance o inexistente responde 404. El trabajador, el supervisor y el admin de aseguradora reciben 403.',
  })
  @ApiOkResponse({ type: ListaCertificadosAdminRespuesta })
  listar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() consulta: ConsultaCertificadosDto,
  ): Promise<ListaCertificadosAdminRespuesta> {
    return this.admin.listar(alcance, consulta);
  }

  @Post(':id/reenviar')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequierePermiso('certificado.ver')
  @ApiOperation({
    summary:
      'Reenvía al trabajador «Tu certificado de {curso}» con el PDF adjunto y el enlace de verificación, por el canal de RN-NOT-01; queda en la bitácora de envíos (RN-CER-01, P-98 #196). AE y SA.',
  })
  @ApiAcceptedResponse({ type: ReenvioCertificadoRespuesta })
  @ApiConflictResponse({
    description:
      'CONFLICTO: «El trabajador no tiene correo ni WhatsApp registrado.» o «El certificado fue revocado.».',
  })
  @ApiTooManyRequestsResponse({
    description: 'LIMITE: más de 3 reenvíos del mismo certificado en un día; con Retry-After.',
  })
  reenviar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Req() req: Request,
  ): Promise<ReenvioCertificadoRespuesta> {
    return this.admin.reenviar(alcance, id, ipDeSolicitud(req));
  }

  @Post(':id/revocar')
  @HttpCode(HttpStatus.OK)
  @RequierePermiso('certificado.revocar')
  @ApiOperation({
    summary:
      'Revoca el certificado con motivo (RN-CER-06, P-97 #195). Solo el superadmin. vigente o por_vencer pasan a revocado; la matrícula sigue en aprobado. Queda auditado con el actor, el motivo y el antes y después (RN-SEG-12).',
  })
  @ApiOkResponse({ type: RevocacionCertificadoRespuesta })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: «Escribe el motivo de la revocación.» (de 10 a 500 caracteres).',
  })
  @ApiConflictResponse({
    description: 'TRANSICION_INVALIDA: el certificado está vencido o revocado.',
  })
  revocar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Body() dto: RevocarCertificadoDto,
    @Req() req: Request,
  ): Promise<RevocacionCertificadoRespuesta> {
    return this.admin.revocar(alcance, id, dto.motivo, ipDeSolicitud(req));
  }

  @Get(':id/pdf')
  @RequierePermiso('certificado.ver')
  @ApiOperation({
    summary:
      'PDF del certificado (RN-CER-01, RN-REP-03). El de otro trabajador, aunque sea de la misma empresa, responde 404 (RN-SEG-08). Si el PDF aún no se generó en la cola, se genera al pedirlo (P-103).',
  })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'El PDF (A4 horizontal).' })
  @ApiConflictResponse({ description: 'CONFLICTO: «El certificado fue revocado.» (P-97).' })
  async pdf(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('id', IdPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { nombre, bytes } = await this.servicio.pdf(alcance, id);
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(bytes, {
      type: 'application/pdf',
      disposition: `attachment; filename="${nombre}"`,
      length: bytes.length,
    });
  }
}

/** Verificación pública por QR (07 §9; RN-CER-01, RN-CER-03, decisión #27). Sin sesión. */
@ApiTags('certificados')
@Controller('verificar')
export class VerificacionController {
  private readonly limite = new LimiteVerificacion();

  constructor(private readonly servicio: CertificadosService) {}

  @Get(':codigo')
  @Publico()
  @ApiOperation({
    summary:
      'Verificación pública de un código: nombre, curso, fecha, vigencia y estado; nunca el documento. Máximo 30 consultas por minuto por IP (RN-CER-03).',
  })
  @ApiOkResponse({ type: VerificacionRespuesta })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: el código no existe o no tiene el formato.' })
  @ApiTooManyRequestsResponse({ description: 'LIMITE, con el encabezado Retry-After.' })
  verificar(
    @Param('codigo') codigo: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerificacionRespuesta> {
    const turno = this.limite.registrar(req.ip ?? req.socket.remoteAddress ?? 'desconocida');
    if (!turno.admitida) {
      res.setHeader('Retry-After', String(turno.esperaSegundos));
      throw new ErrorApi(
        'LIMITE',
        'Demasiadas solicitudes. Inténtalo más tarde.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    res.setHeader('Cache-Control', 'no-store');
    return this.servicio.verificar(codigo);
  }
}
