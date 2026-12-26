import type { Metadata } from 'next';
import { PantallaPracticas } from './pantalla-practicas';

export const metadata: Metadata = {
  title: 'Prácticas · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Prácticas (T-170 #621): admin de empresa y supervisor. */
export default function PaginaPracticas() {
  return <PantallaPracticas portal="admin" />;
}
