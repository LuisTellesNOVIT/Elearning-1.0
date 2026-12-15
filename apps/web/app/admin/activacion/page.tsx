import type { Metadata } from 'next';
import { PantallaActivacion } from './pantalla-activacion';

export const metadata: Metadata = {
  title: 'Activación · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Activación (HU-A14, #78). */
export default function PaginaActivacion() {
  return <PantallaActivacion />;
}
