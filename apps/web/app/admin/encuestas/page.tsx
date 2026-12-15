import type { Metadata } from 'next';
import { PantallaEncuestas } from './pantalla-encuestas';

export const metadata: Metadata = {
  title: 'Encuestas · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Encuestas (HU-A11, #82). Los datos se cargan en el navegador. */
export default function PaginaEncuestas() {
  return <PantallaEncuestas />;
}
