import type { Metadata } from 'next';
import { Activacion } from '../../activacion';

export const metadata: Metadata = {
  title: 'Crea tu PIN · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Enlace personal del aprobado por solicitud (RN-ACT-10, decisión #111): lleva directo a crear el
 * PIN. Vencido, usado o anulado muestra «Este enlace venció…» (410 ENLACE_VENCIDO).
 */
export default async function PaginaEnlaceAprobado({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <Activacion token={decodeURIComponent(token)} />;
}
