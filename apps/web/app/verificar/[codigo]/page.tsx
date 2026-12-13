import type { Metadata } from 'next';
import { VerificacionCertificado } from './verificacion-certificado';

export const metadata: Metadata = {
  title: 'Verificar certificado · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Verificación pública de un certificado (HU-T08, #70; RN-CER-04): sin sesión. Es la URL del QR
 * del PDF. Los datos se piden en el navegador a GET /v1/verificar/{codigo}.
 */
export default async function PaginaVerificar({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  return <VerificacionCertificado codigo={decodeURIComponent(codigo)} />;
}
