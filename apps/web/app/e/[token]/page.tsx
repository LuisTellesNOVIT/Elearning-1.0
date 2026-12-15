import type { Metadata } from 'next';
import { EncuestaPorEnlace } from './encuesta-por-enlace';

export const metadata: Metadata = {
  title: 'Encuesta del curso · Escuela de Prevención',
  robots: { index: false, follow: false },
  // El token del enlace no debe salir en el Referer de otros sitios (RN-ENC-06).
  referrer: 'no-referrer',
};

/**
 * Encuesta por el enlace personal (HU-T07, #84; RN-ENC-06): sin sesión ni contraseña, en el
 * celular, con la marca de FeSeguros y el logo de la empresa. Los datos se piden en el navegador a
 * GET /v1/e/{token}.
 */
export default async function PaginaEncuesta({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <EncuestaPorEnlace token={decodeURIComponent(token)} />;
}
