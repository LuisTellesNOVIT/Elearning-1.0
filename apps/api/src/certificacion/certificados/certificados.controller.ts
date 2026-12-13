import { Controller, Get, HttpStatus, Param, Req, Res, StreamableFile } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ErrorApi } from '../../comun/error-api.js';
import { IdPipe } from '../../comun/id-pipe.js';
import {
  AlcanceActual,
  Publico,
  RequierePermiso,
  RequiereRol,
} from '../../seguridad/decoradores.js';
import type { AlcanceSolicitud } from '../../seguridad/sesion.js';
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

/** PDF del certificado (07 §9): TR lo propio, AE su empresa y SA todo (permiso certificado.ver). */
@ApiTags('certificados')
@Controller('certificados')
export class CertificadosController {
  constructor(private readonly servicio: CertificadosService) {}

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
