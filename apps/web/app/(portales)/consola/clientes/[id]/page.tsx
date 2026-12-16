import type { Metadata } from 'next';
import { PantallaDetalleCliente } from './pantalla-detalle';

export const metadata: Metadata = {
  title: 'Detalle del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Clientes › Detalle (HU-S01, #90; P-136 #257, P-156 #320). */
export default async function PaginaDetalleCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaDetalleCliente id={id} />;
}
