import type { NextFunction, Request, Response } from 'express';
import { HttpStatus } from '@nestjs/common';
import { MENSAJES_EMIFAST } from '@novit/reglas';

/** Una planilla de 1,000 trabajadores (RN-INT-18) cabe con holgura; el resto de la API sigue en 100 KB. */
export const LIMITE_CUERPO_EMIFAST = 2 * 1024 * 1024;

type SolicitudConCuerpo = Request & { rawBody?: Buffer; _body?: boolean };

const responder = (res: Response, status: number, codigo: string, mensaje: string): void => {
  res.status(status).json({ error: { codigo, mensaje } });
};

/**
 * Lee el cuerpo JSON de las rutas /emifast con límite propio (HU-E01 #76) y deja `rawBody` para
 * validar X-Firma. Marca la solicitud como leída: el parser global de Express ya no la toca.
 */
export function cuerpoEmifast(
  req: SolicitudConCuerpo,
  res: Response,
  siguiente: NextFunction,
): void {
  const tipo = req.headers['content-type'] ?? '';
  if (req.method === 'GET' || req.method === 'HEAD' || !tipo.includes('application/json')) {
    siguiente();
    return;
  }
  const declarado = Number(req.headers['content-length'] ?? '0');
  if (declarado > LIMITE_CUERPO_EMIFAST) {
    responder(res, HttpStatus.PAYLOAD_TOO_LARGE, 'ARCHIVO_GRANDE', MENSAJES_EMIFAST.loteGrande);
    return;
  }
  const partes: Buffer[] = [];
  let total = 0;
  let cortado = false;
  req.on('data', (parte: Buffer) => {
    if (cortado) return;
    total += parte.length;
    if (total > LIMITE_CUERPO_EMIFAST) {
      cortado = true;
      responder(res, HttpStatus.PAYLOAD_TOO_LARGE, 'ARCHIVO_GRANDE', MENSAJES_EMIFAST.loteGrande);
      return;
    }
    partes.push(parte);
  });
  req.on('end', () => {
    if (cortado) return;
    const crudo = Buffer.concat(partes);
    req.rawBody = crudo;
    req._body = true;
    try {
      req.body = crudo.length === 0 ? {} : (JSON.parse(crudo.toString('utf8')) as unknown);
    } catch {
      responder(
        res,
        HttpStatus.UNPROCESSABLE_ENTITY,
        'VALIDACION',
        'El cuerpo no es un JSON válido.',
      );
      return;
    }
    siguiente();
  });
  req.on('error', (error) => {
    siguiente(error);
  });
}
