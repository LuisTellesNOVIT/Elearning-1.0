import type { Metadata } from 'next';
import { PantallaRutas } from './pantalla-rutas';

export const metadata: Metadata = {
  title: 'Rutas · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Rutas (HU-A07, #80): «Constructor de rutas» del prototipo. */
export default function PaginaRutas() {
  return <PantallaRutas />;
}
