/**
 * Cliente de certificados (HU-T08, #70): Mis certificados (GET /me/certificados), descarga del PDF
 * (GET /certificados/{id}/pdf) y verificación pública (GET /verificar/{codigo}, sin sesión).
 */
import { cabeceraCompania } from './compania';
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
  /** Marca que lo emitió (T-172 #625). */
  marca?: string;
}

const SIN_SESION = {
  ok: false as const,
  estado: 401,
  error: { codigo: 'NO_AUTENTICADO', mensaje: 'Debes iniciar sesión.' },
};

/** Mis certificados con ese certificado abierto (T-168 #615). */
export const rutaCertificado = (id: string): string =>
  `/certificados?ver=${encodeURIComponent(id)}`;

export async function misCertificados(): Promise<Respuesta<{ datos: CertificadoPropio[] }>> {
  const sesion = await tokenVigente();
  if (!sesion) return SIN_SESION;
  return llamarApi('/me/certificados', { metodo: 'GET', token: sesion.token });
}

/** Verificación pública: no envía token (RN-CER-04). */
export function verificar(codigo: string): Promise<Respuesta<Verificacion>> {
  return llamarApi(`/verificar/${encodeURIComponent(codigo)}`, { metodo: 'GET' });
}

/** Pide el PDF emitido con el token de la sesión, o el mensaje de error si la API lo rechaza. */
export async function obtenerPdf(
  c: Pick<CertificadoPropio, 'id'>,
): Promise<{ pdf: Blob } | { error: string }> {
  const sesion = await tokenVigente();
  if (!sesion) return { error: 'Debes iniciar sesión.' };
  try {
    const r = await fetch(`/v1/certificados/${c.id}/pdf`, {
      credentials: 'same-origin',
      headers: { Authorization: `Bearer ${sesion.token}`, ...cabeceraCompania() },
    });
    if (!r.ok) {
      const cuerpo = (await r.json().catch(() => null)) as { error?: { mensaje?: string } } | null;
      return { error: cuerpo?.error?.mensaje ?? 'No pudimos descargar el certificado.' };
    }
    return { pdf: await r.blob() };
  } catch {
    return { error: 'No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.' };
  }
}

/** Guarda en el dispositivo un PDF ya recibido, como «Certificado-{codigo}.pdf». */
export function guardarPdf(codigo: string, pdf: Blob): void {
  const url = URL.createObjectURL(pdf);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Certificado-${codigo}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

/** Descarga el PDF. Devuelve el mensaje de error si la API lo rechaza. */
export async function descargarPdf(
  c: Pick<CertificadoPropio, 'id' | 'codigo'>,
): Promise<string | null> {
  const r = await obtenerPdf(c);
  if ('error' in r) return r.error;
  guardarPdf(c.codigo, r.pdf);
  return null;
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
