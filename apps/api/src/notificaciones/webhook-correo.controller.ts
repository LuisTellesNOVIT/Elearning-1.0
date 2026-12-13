import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { Publico } from '../seguridad/decoradores.js';
import { firmaValida } from './firma-webhook.js';
import { RELOJ_NOTIFICACIONES, type RelojNotificaciones } from './notificaciones.service.js';
import { type EventoCorreo, WebhookCorreoService } from './webhook-correo.service.js';

export const MENSAJE_FIRMA_INVALIDA = 'La firma del aviso no es válida.';

/**
 * Webhook del proveedor de correo (P-106 #204, punto 5; RN-NOT-03). Sin sesión y fuera del alcance
 * por empresa: lo autentica la firma del proveedor (Resend, con Svix) y el secreto
 * CORREO_WEBHOOK_SECRETO. Una firma inválida responde 401 y no cambia nada.
 */
@ApiTags('webhooks')
@Controller('webhooks')
export class WebhookCorreoController {
  private readonly logger = new Logger(WebhookCorreoController.name);

  constructor(
    private readonly servicio: WebhookCorreoService,
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  @Post('correo')
  @Publico()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Avisos del proveedor de correo: el rebote permanente deja el envío rebotado y marca el correo como no válido (RN-NOT-03, P-104 #202); la entrega lo deja entregado. Un aviso repetido no cambia nada (P-106 #204).',
  })
  @ApiHeader({ name: 'svix-id', required: true })
  @ApiHeader({ name: 'svix-timestamp', required: true })
  @ApiHeader({ name: 'svix-signature', required: true })
  @ApiNoContentResponse({ description: 'Aviso recibido.' })
  @ApiUnauthorizedResponse({ description: `NO_AUTENTICADO: «${MENSAJE_FIRMA_INVALIDA}»` })
  async recibir(
    @Req() req: RawBodyRequest<Request>,
    @Headers('svix-id') id: string | undefined,
    @Headers('svix-timestamp') sello: string | undefined,
    @Headers('svix-signature') firma: string | undefined,
    @Body() evento: EventoCorreo,
  ): Promise<void> {
    const secreto = this.config.CORREO_WEBHOOK_SECRETO;
    if (secreto === undefined) {
      this.logger.warn('Llegó un aviso del proveedor de correo sin CORREO_WEBHOOK_SECRETO.');
    }
    const cuerpo = req.rawBody;
    if (
      secreto === undefined ||
      cuerpo === undefined ||
      !firmaValida(secreto, { id, sello, firma }, cuerpo, this.reloj.ahora())
    ) {
      throw new ErrorApi('NO_AUTENTICADO', MENSAJE_FIRMA_INVALIDA, HttpStatus.UNAUTHORIZED);
    }
    await this.servicio.registrar(evento);
  }
}
