import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AccesoService } from '../acceso/acceso.service.js';
import { ponerRefresh } from '../acceso/cookies.js';
import { ErrorApi } from '../comun/error-api.js';
import { CONFIGURACION, type Configuracion } from '../configuracion/configuracion.js';
import { MENSAJE_CUENTA_NO_REGISTRADA, type ProveedorSso } from './dominio.js';
import { IngresoSsoService } from './ingreso-sso.service.js';

/** Cuenta existente que pasó RN-SEG-10 (dominio permitido + usuario de la empresa). */
export interface CuentaSso {
  usuario_id: string;
  empresa_id: string;
  /** usuario.estado */
  estado: string;
  /** empresa.estado */
  empresa_estado: string;
}

export interface IngresoSsoValidado {
  proveedor: ProveedorSso;
  email: string;
  /** Una por empresa; más de una → se elige la empresa (RN-SEG-01, decisiones #4 y #116). */
  cuentas: CuentaSso[];
  /** Empresa que la persona eligió en el selector antes de volver al proveedor; si no, null. */
  empresa_id: string | null;
  /** Cookie del dispositivo recordado (RN-SEG-07). */
  dispositivo: string | null;
  ip: string | undefined;
  agente: string | undefined;
}

/**
 * Lo que pasa después de RN-SEG-10 es del inicio de sesión (HU-T01, #59): estado del usuario y de
 * la empresa, selector de empresa, 2FA según RN-SEG-04 con dispositivo recordado (RN-SEG-07,
 * decisión #99), auditoría del ingreso (RN-SEG-12) y tokens. Responde al navegador (#139).
 */
export interface IniciadorSesionSso {
  continuar(ingreso: IngresoSsoValidado, respuesta: Response): Promise<void>;
}

export const INICIADOR_SESION_SSO = Symbol('INICIADOR_SESION_SSO');

/** Pantalla de la web que recibe al navegador después del SSO (#139). */
export const RUTA_WEB_RETORNO_SSO = '/ingresar/sso';

/** RN-SEG-10: 403 con el mensaje exacto de la regla. */
export const cuentaNoRegistrada = (): ErrorApi =>
  new ErrorApi('SIN_PERMISO', MENSAJE_CUENTA_NO_REGISTRADA, HttpStatus.FORBIDDEN);

/** URL de la pantalla de retorno de la web, con los datos del paso siguiente en el fragmento. */
export function urlRetornoWeb(webOrigen: string, fragmento?: URLSearchParams): string {
  const url = new URL(RUTA_WEB_RETORNO_SSO, `${webOrigen.replace(/\/$/, '')}/`);
  // En el fragmento (#…) no viaja al servidor ni queda en los registros ni en el Referer.
  if (fragmento !== undefined && fragmento.size > 0) url.hash = fragmento.toString();
  return url.toString();
}

/**
 * Inicio de sesión después del SSO (#139). El navegador vuelve a la web (WEB_ORIGEN) con 302:
 *
 * - Sin 2FA o con dispositivo recordado: el refresh queda en su cookie httpOnly (RN-SEG-09) y la
 *   web pide el token de acceso con POST /auth/refresh. Ningún token viaja en la URL.
 * - Con 2FA: la web muestra el paso del código con el desafío (`#desafio=…&canal=correo`). Hasta
 *   escribir el código no hay tokens (decisión #99, CP-SEG-18).
 * - Con cuentas en varias empresas: la web muestra el selector (`#proveedor=…&empresas=…`); al
 *   elegir, vuelve a `GET /auth/sso/{proveedor}?empresa_id=…` y el ingreso sigue con esa cuenta.
 */
@Injectable()
export class IniciadorSesionSsoAcceso implements IniciadorSesionSso {
  constructor(
    @Inject(CONFIGURACION) private readonly config: Configuracion,
    private readonly acceso: AccesoService,
    private readonly ingreso: IngresoSsoService,
  ) {}

  async continuar(ingreso: IngresoSsoValidado, res: Response): Promise<void> {
    const resultado = await this.acceso.ingresarConSso(
      {
        proveedor: ingreso.proveedor,
        usuarios: ingreso.cuentas.map((c) => c.usuario_id),
        empresa_id: ingreso.empresa_id,
      },
      {
        ip: ingreso.ip ?? null,
        userAgent: ingreso.agente ?? null,
        dispositivo: ingreso.dispositivo,
      },
    );
    if (resultado === null) {
      // Cuenta inactiva, pendiente de activar o de una empresa suspendida: el mismo 403 que
      // RN-SEG-10, sin revelar por qué (como el 401 genérico del login, RN-SEG-01).
      await this.ingreso.auditarRechazo(ingreso.proveedor, ingreso.email, ingreso.ip);
      throw cuentaNoRegistrada();
    }
    const { cuerpo, refresh } = resultado;
    const web = this.config.WEB_ORIGEN;
    if (refresh !== undefined) {
      ponerRefresh(res, this.config, refresh);
      res.redirect(HttpStatus.FOUND, urlRetornoWeb(web));
      return;
    }
    if (cuerpo.requiere_empresa === true && cuerpo.empresas !== undefined) {
      const empresas = Buffer.from(JSON.stringify(cuerpo.empresas)).toString('base64url');
      res.redirect(
        HttpStatus.FOUND,
        urlRetornoWeb(web, new URLSearchParams({ proveedor: ingreso.proveedor, empresas })),
      );
      return;
    }
    if (cuerpo.requiere_2fa === true && cuerpo.desafio_id !== undefined && cuerpo.canal) {
      res.redirect(
        HttpStatus.FOUND,
        urlRetornoWeb(
          web,
          new URLSearchParams({ desafio: cuerpo.desafio_id, canal: cuerpo.canal }),
        ),
      );
      return;
    }
    throw new Error('Resultado del ingreso con SSO sin paso siguiente.');
  }
}
