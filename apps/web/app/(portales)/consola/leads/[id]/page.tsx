import type { Metadata } from 'next';
import { PantallaDetalleLead } from './pantalla-detalle';

export const metadata: Metadata = {
  title: 'Detalle del lead · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Leads › Detalle (HU-S03, #92; P-137 #258). */
export default async function PaginaDetalleLead({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaDetalleLead id={id} />;
}
