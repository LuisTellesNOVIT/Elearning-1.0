import type { Metadata } from 'next';
import { PantallaTablero } from './pantalla-tablero';

export const metadata: Metadata = {
  title: 'Tablero de control · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Tablero (HU-A01, #71). Los datos se cargan en el navegador. */
export default function PaginaTablero() {
  return <PantallaTablero />;
}
