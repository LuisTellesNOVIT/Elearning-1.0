import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MENSAJES_EMIFAST } from '@novit/reglas';
import type { Request } from 'express';
import { ErrorApi } from '../../comun/error-api.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from '../../notificaciones/notificaciones.service.js';
import { IntegracionesEmifast, type LlamadaEmifast } from './integracion-emifast.js';
import { CLAVE_TOKEN_EMIFAST, firmaCuerpoValida, verificarTokenEmifast } from './token-emifast.js';

export const META_IDEMPOTENCIA = 'novit:emifast-idempotencia';

/** La ruta exige Idempotency-Key (UUID por lote, RN-INT-17). */
export const ExigeIdempotencia = (): MethodDecorator => SetMetadata(META_IDEMPOTENCIA, true);

type SolicitudEmifast = Request & { rawBody?: Buffer; emifast?: LlamadaEmifast };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const noAutenticado = (mensaje: string): ErrorApi =>
  new ErrorApi('NO_AUTENTICADO', mensaje, HttpStatus.UNAUTHORIZED);

/**
 * Autenticación de la API de Emifast (RN-INT-17, CP-EMI-05 y CP-EMI-18). En cada llamada:
 * - Bearer con el token client_credentials de Emifast: firmado con su clave propia y vigente (1 h).
 *   Un token de usuario, aunque sea de un superadmin, responde 401.
 * - La integración del token sigue activa (desactivarla corta el acceso en el momento).
 * - X-Firma: HMAC-SHA256 del cuerpo exacto con el client_secret (o el anterior, 24 h tras «Rotar»).
 *   Va en toda solicitud con cuerpo (PUT y POST). Firma inválida: 401 y no se guarda nada.
 * - Idempotency-Key (UUID) en los envíos que crean un lote.
 * Las rutas son @Publico() para el guard de usuarios; este guard las protege.
 */
@Injectable()
export class GuardEmifast implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly integraciones: IntegracionesEmifast,
    @Inject(CLAVE_TOKEN_EMIFAST) private readonly clave: string,
    @Inject(RELOJ_NOTIFICACIONES) private readonly reloj: RelojNotificaciones,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const req = contexto.switchToHttp().getRequest<SolicitudEmifast>();
    const ahora = this.reloj.ahora();
    const encabezado = req.headers.authorization;
    const token =
      typeof encabezado === 'string' && encabezado.startsWith('Bearer ')
        ? encabezado.slice(7).trim()
        : null;
    const reclamos = token === null ? null : verificarTokenEmifast(this.clave, token, ahora);
    if (reclamos === null) throw noAutenticado(MENSAJES_EMIFAST.tokenInvalido);
    const integracion = await this.integraciones.porId(reclamos.sub, ahora);
    if (
      integracion === null ||
      !integracion.activa ||
      integracion.aseguradoraId !== reclamos.aseguradora_id
    ) {
      throw noAutenticado(MENSAJES_EMIFAST.tokenInvalido);
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const cuerpo = req.rawBody ?? Buffer.alloc(0);
      const firma = req.headers['x-firma'];
      if (
        !firmaCuerpoValida(
          integracion.secretosVigentes,
          cuerpo,
          typeof firma === 'string' ? firma : undefined,
        )
      ) {
        throw noAutenticado(MENSAJES_EMIFAST.firmaInvalida);
      }
    }
    const clave = req.headers['idempotency-key'];
    const idempotencyKey =
      typeof clave === 'string' && UUID.test(clave.trim()) ? clave.trim().toLowerCase() : null;
    const exige = this.reflector.get<boolean | undefined>(META_IDEMPOTENCIA, contexto.getHandler());
    if (exige === true && idempotencyKey === null) {
      throw new ErrorApi(
        'VALIDACION',
        MENSAJES_EMIFAST.idempotencyKey,
        HttpStatus.UNPROCESSABLE_ENTITY,
        [
          {
            campo: 'Idempotency-Key',
            codigo: 'RN-INT-17',
            mensaje: MENSAJES_EMIFAST.idempotencyKey,
          },
        ],
      );
    }
    req.emifast = {
      integracionId: integracion.id,
      aseguradoraId: integracion.aseguradoraId,
      idempotencyKey,
    };
    return true;
  }
}

/** La integración Emifast que llama (la deja GuardEmifast). */
export const Emifast = createParamDecorator(
  (_dato: unknown, ctx: ExecutionContext): LlamadaEmifast => {
    const req = ctx.switchToHttp().getRequest<SolicitudEmifast>();
    if (req.emifast === undefined) throw noAutenticado(MENSAJES_EMIFAST.tokenInvalido);
    return req.emifast;
  },
);
