import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  type PipeTransform,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  esTipoIntegracion,
  MENSAJES_EMIFAST,
  MENSAJES_ACCESO,
  MENSAJES_INTEGRACION,
  type TipoIntegracion,
} from '@novit/reglas';
import type { Request } from 'express';
import {
  AlcanceActual,
  type AlcanceSolicitud,
  noEncontrado,
  RequierePermiso,
  SinMarca,
} from '../seguridad/index.js';
import {
  ActualizarIntegracionDto,
  AseguradoraQuery,
  IntegracionDto,
  ResultadoPruebaDto,
  ResultadoRotarDto,
  RevelarSecretoDto,
  RotarSecretoDto,
  SecretoReveladoDto,
} from './integraciones.dto.js';
import { SincronizacionHistorialDto, SincronizacionManualDto } from './emifast/emifast.dto.js';
import { IntegracionesService } from './integraciones.service.js';

/** Un tipo que no existe responde 404, como un registro inexistente (decisión #9). */
class TipoPipe implements PipeTransform<string, TipoIntegracion> {
  transform(valor: string): TipoIntegracion {
    if (!esTipoIntegracion(valor)) throw noEncontrado();
    return valor;
  }
}

const PARAM_TIPO = {
  name: 'tipo',
  enum: ['correo', 'whatsapp', 'emifast', 'token_2fa'],
} as const;

/**
 * `/integraciones` (07-api-rest.md §16; HU-S04 #75): solo el superadmin, con el permiso
 * integracion.gestionar (RN-INT-01, RN-SEG-08). Los demás roles reciben 403 SIN_PERMISO.
 */
/** T-173 (#626): con una compañía elegida, Emifast es siempre el de esa. */
const aseguradoraPedida = (alcance: AlcanceSolicitud, q: AseguradoraQuery): string | undefined =>
  alcance.marca?.id ?? q.aseguradora_id;

@ApiTags('integraciones')
@RequierePermiso('integracion.gestionar')
@ApiForbiddenResponse({ description: 'SIN_PERMISO: solo el superadmin (RN-INT-01).' })
@SinMarca()
@Controller('integraciones')
export class IntegracionesController {
  constructor(private readonly servicio: IntegracionesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Estado de correo, WhatsApp, Emifast y token de seguridad, con indicadores de 30 días, configuración (claves enmascaradas, RN-SEG-11), flujos y actividad reciente (RN-INT-01).',
  })
  @ApiOkResponse({ type: IntegracionDto, isArray: true })
  listar(@AlcanceActual() alcance: AlcanceSolicitud): Promise<IntegracionDto[]> {
    return this.servicio.listar(alcance);
  }

  @Post('emifast/sincronizar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      '«Sincronizar ahora»: reprocesa los registros con error desde el cuerpo original de su lote y reenvía los certificados y el cumplimiento pendientes. Máximo 1 cada 10 minutos (RN-INT-14, RN-INT-15, P-121 #220).',
  })
  @ApiOkResponse({ type: SincronizacionManualDto })
  @ApiConflictResponse({ description: 'CONFLICTO: la integración Emifast no está activa.' })
  @ApiResponse({
    status: HttpStatus.TOO_MANY_REQUESTS,
    description: `LIMITE: «${MENSAJES_EMIFAST.sincronizarLimite}», con Retry-After.`,
  })
  sincronizar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: AseguradoraQuery,
  ): Promise<SincronizacionManualDto> {
    return this.servicio.sincronizar(aseguradoraPedida(alcance, q));
  }

  @Get('emifast/sincronizaciones')
  @ApiOperation({
    summary: 'Historial de las últimas 20 sincronizaciones con sus errores (RN-INT-15).',
  })
  @ApiOkResponse({ type: SincronizacionHistorialDto, isArray: true })
  sincronizaciones(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Query() q: AseguradoraQuery,
  ): Promise<SincronizacionHistorialDto[]> {
    return this.servicio.sincronizaciones(aseguradoraPedida(alcance, q));
  }

  @Patch(':tipo')
  @ApiParam(PARAM_TIPO)
  @ApiOperation({
    summary:
      'Activa (con la prueba de conexión correcta), desactiva (los mensajes en cola quedan cancelados, RN-INT-04) o edita configuración y flujos. Queda auditado con el antes y el después (RN-INT-01). El correo no se activa sin SPF, DKIM y DMARC (RN-INT-05); el token valida sus rangos (RN-INT-07).',
  })
  @ApiOkResponse({ type: IntegracionDto })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: parámetros fuera de rango, DNS incompleto o prueba fallida.',
  })
  @ApiConflictResponse({
    description:
      'TRANSICION_INVALIDA (08 · Integración) o CONFLICTO (Emifast sin API, token sin interruptor).',
  })
  actualizar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('tipo', new TipoPipe()) tipo: TipoIntegracion,
    @Query() q: AseguradoraQuery,
    @Body() dto: ActualizarIntegracionDto,
    @Req() req: Request,
  ): Promise<IntegracionDto> {
    return this.servicio.actualizar(alcance, tipo, aseguradoraPedida(alcance, q), dto, req.ip);
  }

  @Post(':tipo/probar')
  @HttpCode(HttpStatus.OK)
  @ApiParam(PARAM_TIPO)
  @ApiOperation({
    summary:
      'Prueba la conexión con una llamada real al proveedor y guarda resultado y hora (RN-INT-03). Correo: SPF, DKIM, DMARC y un correo de prueba; WhatsApp: número verificado en Meta (RN-INT-06).',
  })
  @ApiOkResponse({ type: ResultadoPruebaDto })
  @ApiConflictResponse({
    description: 'CONFLICTO: Emifast (hasta HU-E01) y el token no se prueban.',
  })
  probar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('tipo', new TipoPipe()) tipo: TipoIntegracion,
    @Query() q: AseguradoraQuery,
    @Req() req: Request,
  ): Promise<ResultadoPruebaDto> {
    return this.servicio.probar(alcance, tipo, aseguradoraPedida(alcance, q), req.ip);
  }

  @Post(':tipo/rotar')
  @HttpCode(HttpStatus.OK)
  @ApiParam(PARAM_TIPO)
  @ApiOperation({
    summary:
      'Rota una clave (RN-INT-02, decisión #105). Emifast: genera una nueva y la anterior vale 24 horas. Correo y WhatsApp: recibe la clave nueva del proveedor, la prueba y reemplaza la anterior en el momento. Queda auditado, sin las claves.',
  })
  @ApiOkResponse({ type: ResultadoRotarDto })
  @ApiUnprocessableEntityResponse({
    description: `VALIDACION: «${MENSAJES_INTEGRACION.claveRechazada}»`,
  })
  rotar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('tipo', new TipoPipe()) tipo: TipoIntegracion,
    @Query() q: AseguradoraQuery,
    @Body() dto: RotarSecretoDto,
    @Req() req: Request,
  ): Promise<ResultadoRotarDto> {
    return this.servicio.rotar(alcance, tipo, aseguradoraPedida(alcance, q), dto, req.ip);
  }

  @Post(':tipo/revelar')
  @HttpCode(HttpStatus.OK)
  @ApiParam(PARAM_TIPO)
  @ApiOperation({
    summary:
      'Muestra una clave (RN-SEG-11): exige un 2FA de menos de 10 minutos o el código de la app autenticadora en `codigo`. Queda auditado.',
  })
  @ApiOkResponse({ type: SecretoReveladoDto })
  @ApiForbiddenResponse({
    description:
      `SIN_PERMISO: «${MENSAJES_INTEGRACION.dosPasosRequerido}» o, con un código incorrecto, ` +
      '«Código incorrecto. Te quedan N intentos.» (RN-SEG-06).',
  })
  @ApiResponse({
    status: HttpStatus.LOCKED,
    description:
      `BLOQUEADO: «${MENSAJES_ACCESO.bloqueado}» El tercer código incorrecto bloquea la cuenta ` +
      '15 minutos, como el 2FA del login (RN-SEG-06, T-29 #244).',
  })
  revelar(
    @AlcanceActual() alcance: AlcanceSolicitud,
    @Param('tipo', new TipoPipe()) tipo: TipoIntegracion,
    @Query() q: AseguradoraQuery,
    @Body() dto: RevelarSecretoDto,
    @Req() req: Request,
  ): Promise<SecretoReveladoDto> {
    return this.servicio.revelar(alcance, tipo, aseguradoraPedida(alcance, q), dto, req.ip);
  }
}
