/**
 * Cliente de certificados (HU-T08, #70): Mis certificados (GET /me/certificados), descarga del PDF
 * (GET /certificados/{id}/pdf) y verificación pública (GET /verificar/{codigo}, sin sesión).
 */
import { llamarApi, type Respuesta, tokenVigente } from './sesion';

export type EstadoCertificado = 'vigente' | 'por_vencer' | 'vencido' | 'revocado';

export interface CertificadoPropio {
  id: string;
  codigo: string;
  estado: { codigo: EstadoCertificado; etiqueta: string };
  curso: { id: string; codigo: string; titulo: string };
  nota: number;
  emitido_en: string;
  vence_en: string | null;
  descargable: boolean;
  enlace_verificacion: string;
  recertificacion: { matricula_id: string; curso_id: string; estado: string } | null;
}

export interface Verificacion {
  codigo: string;
  estado: { codigo: EstadoCertificado; etiqueta: string };
  trabajador: string;
  curso: string;
  emitido_en: string;
  vence_en: string | null;
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

export async function misCertificados(): Promise<Respuesta<{ datos: CertificadoPropio[] }>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi('/me/certificados', { metodo: 'GET', token: sesion.token });
}

/** Verificación pública: no envía token (RN-CER-04). */
export function verificar(codigo: string): Promise<Respuesta<Verificacion>> {
  return llamarApi(`/verificar/${encodeURIComponent(codigo)}`, { metodo: 'GET' });
}

/** Descarga el PDF con el token de la sesión. Devuelve el mensaje de error si la API lo rechaza. */
export async function descargarPdf(
  c: Pick<CertificadoPropio, 'id' | 'codigo'>,
): Promise<string | null> {
  const sesion = await tokenVigente();
  if (!sesion) return 'Debes iniciar sesión.';
  try {
    const r = await fetch(`/v1/certificados/${c.id}/pdf`, {
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${sesion.token}` },
    });
    if (!r.ok) {
      const cuerpo = (await r.json().catch(() => null)) as { error?: { mensaje?: string } } | null;
      return cuerpo?.error?.mensaje ?? 'No pudimos descargar el certificado.';
    }
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `Certificado-${c.codigo}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
    return null;
  } catch {
    return 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.';
  }
}

/** Tono de la etiqueta de cada estado del certificado. */
export function tonoCertificado(
  e: EstadoCertificado,
): 'exito' | 'advertencia' | 'error' | 'neutro' {
  switch (e) {
    case 'vigente':
      return 'exito';
    case 'por_vencer':
      return 'advertencia';
    case 'vencido':
      return 'error';
    case 'revocado':
      return 'neutro';
  }
}
