import type { Metadata } from 'next';
import { PantallaRepasos } from './pantalla-repasos';

export const metadata: Metadata = {
  title: 'Repasos · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Repasos (T-160 #601): admin de empresa y supervisor. */
export default function PaginaRepasos() {
  return <PantallaRepasos portal="admin" />;
}
