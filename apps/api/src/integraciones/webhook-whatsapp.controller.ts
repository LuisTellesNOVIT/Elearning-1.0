import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import { Publico, sinPermiso } from '../seguridad/index.js';
import { type EventoWhatsapp, WebhookWhatsappService } from './webhook-whatsapp.service.js';

export const MENSAJE_FIRMA_WHATSAPP = 'La firma del aviso no es válida.';

/**
 * `GET · POST /webhooks/whatsapp` (P-106 #204, punto 5; RN-INT-06). Sin sesión y fuera del alcance
 * por empresa. GET responde la verificación de Meta con el token de verificación de la integración;
 * POST exige X-Hub-Signature-256 con el secreto de la app: una firma inválida responde 401 y no
 * cambia nada.
 */
@ApiTags('webhooks')
@Controller('webhooks')
export class WebhookWhatsappController {
  constructor(private readonly servicio: WebhookWhatsappService) {}

  @Get('whatsapp')
  @Publico()
  @Header('content-type', 'text/plain; charset=utf-8')
  @ApiOperation({ summary: 'Verificación de la suscripción del webhook de Meta.' })
  @ApiQuery({ name: 'hub.mode', required: true })
  @ApiQuery({ name: 'hub.verify_token', required: true })
  @ApiQuery({ name: 'hub.challenge', required: true })
  @ApiOkResponse({ description: 'Devuelve hub.challenge.' })
  @ApiForbiddenResponse({ description: 'El token de verificación no coincide.' })
  async verificar(
    @Query('hub.mode') modo: string | undefined,
    @Query('hub.verify_token') token: string | undefined,
    @Query('hub.challenge') desafio: string | undefined,
  ): Promise<string> {
    const r = await this.servicio.verificarSuscripcion(modo, token, desafio);
    if (r === null) throw sinPermiso();
    return r;
  }

  @Post('whatsapp')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Avisos de Meta: estados de entrega (entregado, leído, fallido) de cada envío y la respuesta «BAJA», que retira el consentimiento (RN-INT-06, RN-NOT-05). Un aviso repetido no cambia nada.',
  })
  @ApiHeader({ name: 'x-hub-signature-256', required: true })
  @ApiOkResponse({ description: 'Aviso recibido.' })
  @ApiUnauthorizedResponse({ description: `NO_AUTENTICADO: «${MENSAJE_FIRMA_WHATSAPP}»` })
  async recibir(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-hub-signature-256') firma: string | undefined,
    @Body() evento: EventoWhatsapp,
  ): Promise<void> {
    if (!(await this.servicio.firmaValida(firma, req.rawBody))) {
      throw new ErrorApi('NO_AUTENTICADO', MENSAJE_FIRMA_WHATSAPP, HttpStatus.UNAUTHORIZED);
    }
    await this.servicio.registrar(evento);
  }
}
