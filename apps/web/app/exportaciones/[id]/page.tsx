import type { Metadata } from 'next';
import { PantallaExportacion } from './pantalla-exportacion';

export const metadata: Metadata = {
  title: 'Exportación · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Enlace del correo de una exportación grande (RN-CER-09, CP-CAL-06; HU-A06, #72): pide sesión y
 * entrega el archivo a quien lo pidió mientras no venza (24 horas).
 */
export default async function PaginaExportacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaExportacion id={id} />;
}
