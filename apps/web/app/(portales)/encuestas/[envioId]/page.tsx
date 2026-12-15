import type { Metadata } from 'next';
import { PantallaEncuesta } from './pantalla-encuesta';

export const metadata: Metadata = {
  title: 'Encuesta de satisfacción · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Portal del trabajador › Encuesta de satisfacción dentro de la plataforma (HU-T07, #84; P-114
 * #213): desde «Responder encuesta del curso (1 min)» al aprobar y el aviso de Mis certificados.
 */
export default async function PaginaEncuesta({ params }: { params: Promise<{ envioId: string }> }) {
  const { envioId } = await params;
  return <PantallaEncuesta envioId={envioId} />;
}
