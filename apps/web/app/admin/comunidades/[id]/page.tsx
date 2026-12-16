import type { Metadata } from 'next';
import { PantallaDetalleComunidad } from './detalle-comunidad';

export const metadata: Metadata = {
  title: 'Comunidad · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Comunidades › Detalle (T-50 #361, P-166 #351; HU-T09 #87). */
export default async function PaginaDetalleComunidad({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaDetalleComunidad id={id} />;
}
