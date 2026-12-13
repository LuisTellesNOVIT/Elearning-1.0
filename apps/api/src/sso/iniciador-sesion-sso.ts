import { HttpStatus, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { ErrorApi } from '../comun/error-api.js';
import type { ProveedorSso } from './dominio.js';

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
  ip: string | undefined;
  agente: string | undefined;
}

/**
 * Lo que pasa después de RN-SEG-10 es del inicio de sesión (HU-T01, #59): aplicar el estado del
 * usuario y de la empresa (RN-ORG-03, RN-SEG-03; solo «activo» ingresa), elegir la empresa si hay
 * varias, pedir el 2FA según RN-SEG-04 con recordar dispositivo (RN-SEG-07, decisión #99),
 * auditar el ingreso (RN-SEG-12) y emitir los tokens. #59 reemplaza este proveedor.
 */
export interface IniciadorSesionSso {
  continuar(ingreso: IngresoSsoValidado, respuesta: Response): Promise<unknown>;
}

export const INICIADOR_SESION_SSO = Symbol('INICIADOR_SESION_SSO');

/**
 * Provisional hasta #59: no emite sesión. Responde 501 para que nadie entre sin el 2FA que exige
 * la decisión #99.
 */
@Injectable()
export class IniciadorSesionSsoPendiente implements IniciadorSesionSso {
  continuar(): Promise<never> {
    return Promise.reject(
      new ErrorApi(
        'NO_IMPLEMENTADO',
        'El ingreso con Microsoft o Google todavía no está disponible.',
        HttpStatus.NOT_IMPLEMENTED,
      ),
    );
  }
}
