import type { Metadata } from 'next';
import { PantallaCertificadosAdmin } from './pantalla-certificados';

export const metadata: Metadata = {
  title: 'Certificados · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Certificados (HU-A09, #73). */
export default function PaginaCertificadosAdmin() {
  return <PantallaCertificadosAdmin />;
}
