import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  type RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  ALCANCE_EMIFAST,
  MENSAJES_EMIFAST,
  secretoVigente,
  VIGENCIA_TOKEN_EMIFAST_SEGUNDOS,
} from '@novit/reglas';
import type { Request } from 'express';
import { igualesEnTiempoConstante } from '../../acceso/criptografia.js';
import { ErrorApi } from '../../comun/error-api.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../../notificaciones/notificaciones.service.js';
import { Publico } from '../../seguridad/decoradores.js';
import {
  ActivacionEmifastDto,
  BajasEntradaDto,
  CumplimientoEmifastDto,
  EmpresaEmifastDto,
  EmpresaEntradaDto,
  LoteEmifastDto,
  LoteRecibidoDto,
  PlanillaEntradaDto,
  SolicitudTokenDto,
  TokenEmifastDto,
} from './emifast.dto.js';
import {
  type ActivacionEmifastRespuesta,
  type CumplimientoEmifastRespuesta,
  type EmpresaEmifastRespuesta,
  EmpresasEmifastService,
} from './empresas-emifast.service.js';
import { Emifast, ExigeIdempotencia, GuardEmifast, noAutenticado } from './guard-emifast.js';
import { IntegracionesEmifast, type LlamadaEmifast } from './integracion-emifast.js';
import { LotesEmifastService, type ResultadoLoteDto } from './lotes-emifast.service.js';
import { CLAVE_TOKEN_EMIFAST, firmarTokenEmifast } from './token-emifast.js';

type SolicitudCruda = RawBodyRequest<Request>;
const crudo = (req: SolicitudCruda): Buffer => req.rawBody ?? Buffer.alloc(0);

/** Cabecera X-Firma: HMAC-SHA256 del cuerpo con el client_secret (RN-INT-17). */
const ConFirma = (): MethodDecorator & ClassDecorator =>
  ApiHeader({ name: 'X-Firma', required: true, description: 'HMAC-SHA256 del cuerpo, en hex.' });

/**
 * POST /oauth/token (07 §17, RN-INT-17): client_credentials de Emifast → token de 1 hora con alcance
 * emifast:write. Un client_id que no existe y un secreto incorrecto responden el mismo 401: la
 * respuesta no revela si el client_id existe (CP-EMI-18).
 */
@ApiTags('emifast')
@Controller('oauth')
export class OauthEmifastController {
  constructor(
    private readonly integraciones: IntegracionesEmifast,
    @Inject(CLAVE_TOKEN_EMIFAST) private readonly clave: string,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  @Post('token')
  @Publico()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Token client_credentials de Emifast (1 hora, alcance emifast:write). Acepta client_id y client_secret en el cuerpo (JSON o formulario) o en Authorization: Basic (RN-INT-17).',
  })
  @ApiBody({ type: SolicitudTokenDto })
  @ApiOkResponse({ type: TokenEmifastDto })
  @ApiUnauthorizedResponse({
    description: `NO_AUTENTICADO: «${MENSAJES_EMIFAST.credencialesInvalidas}»`,
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: grant_type no es client_credentials.',
  })
  async token(
    @Body() cuerpo: Record<string, unknown>,
    @Headers('authorization') autorizacion: string | undefined,
  ): Promise<TokenEmifastDto> {
    // Sin cuerpo o con uno que no es objeto, Express deja {} o el valor tal cual.
    const c: Record<string, unknown> = typeof cuerpo === 'object' ? cuerpo : {};
    if (c.grant_type !== 'client_credentials') {
      throw new ErrorApi('VALIDACION', 'grant_type debe ser client_credentials.', 422, [
        {
          campo: 'grant_type',
          codigo: 'RN-INT-17',
          mensaje: 'grant_type debe ser client_credentials.',
        },
      ]);
    }
    let clientId = typeof c.client_id === 'string' ? c.client_id : '';
    let secreto = typeof c.client_secret === 'string' ? c.client_secret : '';
    if (typeof autorizacion === 'string' && autorizacion.startsWith('Basic ')) {
      const [id, ...resto] = Buffer.from(autorizacion.slice(6).trim(), 'base64')
        .toString('utf8')
        .split(':');
      clientId = decodeURIComponent(id ?? '');
      secreto = decodeURIComponent(resto.join(':'));
    }
    const ahora = this.reloj.ahora();
    const integracion =
      clientId === '' ? null : await this.integraciones.porClientId(clientId, ahora);
    // Se compara siempre, también si el client_id no existe: el tiempo no lo revela.
    const valido = secretoVigente(
      secreto,
      integracion?.secretosVigentes[0] ?? 'sin-integracion-emifast',
      (integracion?.secretosVigentes.slice(1) ?? []).map((valor) => ({
        valor,
        vence_en: new Date(ahora.getTime() + 60_000).toISOString(),
      })),
      ahora,
      igualesEnTiempoConstante,
    );
    if (
      integracion === null ||
      !integracion.activa ||
      integracion.secretosVigentes.length === 0 ||
      !valido ||
      secreto === ''
    ) {
      throw noAutenticado(MENSAJES_EMIFAST.credencialesInvalidas);
    }
    const { token } = firmarTokenEmifast(
      this.clave,
      { integracionId: integracion.id, aseguradoraId: integracion.aseguradoraId },
      ahora,
    );
    return {
      access_token: token,
      token_type: 'Bearer',
      expires_in: VIGENCIA_TOKEN_EMIFAST_SEGUNDOS,
      scope: ALCANCE_EMIFAST,
    };
  }
}

/**
 * API de entrada para Emifast (07 §17, HU-E01 #76). Servidor a servidor: sin sesión de usuario, con
 * el token de Emifast, X-Firma e Idempotency-Key (GuardEmifast). Cada integración solo ve las
 * empresas de su aseguradora (decisión #133): las de otra responden 404 (CP-EMI-21).
 */
@ApiTags('emifast')
@ApiBearerAuth()
@Publico()
@UseGuards(GuardEmifast)
@ApiUnauthorizedResponse({
  description: `NO_AUTENTICADO: token de Emifast inválido o vencido, o «${MENSAJES_EMIFAST.firmaInvalida}»`,
})
@Controller('emifast')
export class EmifastController {
  constructor(
    private readonly empresas: EmpresasEmifastService,
    private readonly lotes: LotesEmifastService,
  ) {}

  @Put('empresas/:ruc')
  @ExigeIdempotencia()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Crea o actualiza la empresa cliente con su póliza SCTR (upsert por RUC). Empresa nueva: admin inicial invitado; sin correo o con CORREO_LIMITE se crea sin admin y la respuesta lo dice. No reactiva una empresa suspendida ni dada de baja. El Kit de arranque sale con la primera póliza y al renovar después de un hueco (RN-INT-10, RN-ORG-01, RN-ORG-08, RN-ACT-16, P-122 #221).',
  })
  @ConFirma()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID por envío.' })
  @ApiBody({ type: EmpresaEntradaDto })
  @ApiOkResponse({ type: EmpresaEmifastDto })
  @ApiConflictResponse({
    description: `CONFLICTO: «Ya existe una empresa con ese RUC.» (otra aseguradora), Idempotency-Key usada o flujo desactivado.`,
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: RUC (RN-ORG-01), razón social, rubro o póliza.',
  })
  empresa(
    @Emifast() llamada: LlamadaEmifast,
    @Param('ruc') ruc: string,
    @Req() req: SolicitudCruda,
    @Body() cuerpo: Record<string, unknown>,
  ): Promise<EmpresaEmifastRespuesta> {
    return this.empresas.upsert(llamada, ruc, crudo(req), cuerpo);
  }

  @Post('empresas/:ruc/trabajadores')
  @ExigeIdempotencia()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Planilla de una póliza (poliza_numero obligatorio, hasta 1,000): crea o actualiza a cada trabajador por documento (pre_matriculado sin correo; invitado con correo), lo deja en la planilla y lo matricula en el curso base, en sus cursos y en las rutas de su puesto, área o sede. Solo agrega o actualiza. Corre en cola (RN-INT-11, RN-INT-18, RN-INT-19, RN-ACT-01, RN-RUT-02).',
  })
  @ConFirma()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID por lote.' })
  @ApiBody({ type: PlanillaEntradaDto })
  @ApiAcceptedResponse({ type: LoteRecibidoDto })
  @ApiNotFoundResponse({
    description: 'EMPRESA_NO_EXISTE (RN-INT-20) o POLIZA_NO_EXISTE (decisión #34).',
  })
  @ApiPayloadTooLargeResponse({
    description: 'ARCHIVO_GRANDE: más de 1,000 trabajadores (RN-INT-18).',
  })
  @ApiUnprocessableEntityResponse({
    description: 'VALIDACION: falta poliza_numero o trabajadores.',
  })
  @ApiConflictResponse({
    description: 'CONFLICTO: Idempotency-Key usada en otro envío o flujo desactivado.',
  })
  trabajadores(
    @Emifast() llamada: LlamadaEmifast,
    @Param('ruc') ruc: string,
    @Req() req: SolicitudCruda,
    @Body() cuerpo: Record<string, unknown>,
  ): Promise<{ lote_id: string; recibidos: number }> {
    return this.lotes.recibirTrabajadores(llamada, ruc, crudo(req), cuerpo);
  }

  @Post('polizas/:numero/activacion')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Enlace corto y QR (PNG en base64 y SVG) de la empresa de la póliza, para la constancia SCTR. Idempotente: siempre el mismo enlace, también al renovar (RN-ACT-02, decisión #35).',
  })
  @ConFirma()
  @ApiOkResponse({ type: ActivacionEmifastDto })
  @ApiNotFoundResponse({ description: 'POLIZA_NO_EXISTE.' })
  activacion(
    @Emifast() llamada: LlamadaEmifast,
    @Param('numero') numero: string,
  ): Promise<ActivacionEmifastRespuesta> {
    return this.empresas.activacion(llamada, numero);
  }

  @Post('empresas/:ruc/bajas')
  @ExigeIdempotencia()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Da de baja trabajadores por documento: inactivo, sin sesiones, matrículas abiertas cerradas y fuera de la planilla; los certificados se conservan. Si la empresa queda sin admin activo, se aplica igual y se avisa al admin de la aseguradora y a NOVIT (RN-INT-12, RN-USR-06, RN-USR-09).',
  })
  @ConFirma()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID por lote.' })
  @ApiBody({ type: BajasEntradaDto })
  @ApiOkResponse({ type: LoteEmifastDto })
  @ApiNotFoundResponse({ description: 'EMPRESA_NO_EXISTE.' })
  @ApiPayloadTooLargeResponse({ description: 'ARCHIVO_GRANDE: más de 1,000.' })
  bajas(
    @Emifast() llamada: LlamadaEmifast,
    @Param('ruc') ruc: string,
    @Req() req: SolicitudCruda,
    @Body() cuerpo: Record<string, unknown>,
  ): Promise<ResultadoLoteDto> {
    return this.lotes.bajas(llamada, ruc, crudo(req), cuerpo);
  }

  @Get('lotes/:id')
  @ApiOperation({
    summary:
      'Resultado del lote: creados, actualizados, matriculados y errores por fila (RN-INT-15).',
  })
  @ApiOkResponse({ type: LoteEmifastDto })
  @ApiNotFoundResponse({ description: 'NO_ENCONTRADO: no existe o es de otra integración.' })
  lote(@Emifast() llamada: LlamadaEmifast, @Param('id') id: string): Promise<ResultadoLoteDto> {
    return this.lotes.obtener(llamada, id);
  }

  @Get('empresas/:ruc/cumplimiento')
  @ApiOperation({
    summary:
      '% de cumplimiento SST de la empresa y sus certificados por vencer y vencidos, con la misma función del tablero (RN-INT-13, RN-REP-04).',
  })
  @ApiOkResponse({ type: CumplimientoEmifastDto })
  @ApiNotFoundResponse({ description: 'EMPRESA_NO_EXISTE.' })
  cumplimiento(
    @Emifast() llamada: LlamadaEmifast,
    @Param('ruc') ruc: string,
  ): Promise<CumplimientoEmifastRespuesta> {
    return this.empresas.cumplimiento(llamada, ruc);
  }
}
