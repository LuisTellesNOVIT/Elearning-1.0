import { createHmac, timingSafeEqual } from 'node:crypto';

/** Tolerancia del sello de tiempo del aviso: 5 minutos (evita que se repita uno viejo). */
export const TOLERANCIA_FIRMA_SEGUNDOS = 5 * 60;

export interface CabecerasFirma {
  id: string | undefined;
  sello: string | undefined;
  firma: string | undefined;
}

/**
 * Firma de los webhooks de Resend, que firma con Svix: HMAC-SHA256 en base64 de
 * «{svix-id}.{svix-timestamp}.{cuerpo}» con el secreto «whsec_<base64>». La cabecera svix-signature
 * trae una o más firmas «v1,<base64>» separadas por espacios (rotación del secreto). Escrita contra la
 * documentación de Resend y Svix («Verify webhooks manually»).
 *
 * NO PROBADA CONTRA EL SERVICIO REAL: no hay cuenta ni dominio verificado (#141).
 */
export function firmaValida(
  secreto: string,
  cabeceras: CabecerasFirma,
  cuerpo: Buffer,
  ahora: Date,
): boolean {
  const { id, sello, firma } = cabeceras;
  if (!id || !sello || !firma || !/^\d{1,12}$/.test(sello)) return false;
  if (Math.abs(ahora.getTime() / 1000 - Number(sello)) > TOLERANCIA_FIRMA_SEGUNDOS) return false;
  const clave = Buffer.from(secreto.replace(/^whsec_/, ''), 'base64');
  if (clave.length === 0) return false;
  const esperada = createHmac('sha256', clave).update(`${id}.${sello}.`).update(cuerpo).digest();
  return firma.split(' ').some((parte) => {
    const [version, valor] = parte.split(',', 2);
    if (version !== 'v1' || valor === undefined) return false;
    const recibida = Buffer.from(valor, 'base64');
    return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
  });
}

/** Firma un aviso como lo hace el proveedor (para las pruebas). */
export function firmarAviso(secreto: string, id: string, sello: string, cuerpo: string): string {
  const clave = Buffer.from(secreto.replace(/^whsec_/, ''), 'base64');
  const firma = createHmac('sha256', clave).update(`${id}.${sello}.${cuerpo}`).digest('base64');
  return `v1,${firma}`;
}
