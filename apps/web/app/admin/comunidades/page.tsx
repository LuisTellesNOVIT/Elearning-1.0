import type { Metadata } from 'next';
import { PantallaComunidadesAdmin } from './pantalla-comunidades';

export const metadata: Metadata = {
  title: 'Comunidades · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Comunidades (T-50 #361, P-166 #351; HU-T09 #87). */
export default function PaginaComunidadesAdmin() {
  return <PantallaComunidadesAdmin />;
}
