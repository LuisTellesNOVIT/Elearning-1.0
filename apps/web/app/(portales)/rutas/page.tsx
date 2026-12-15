import type { Metadata } from 'next';
import { PantallaMisRutas } from './pantalla-mis-rutas';

export const metadata: Metadata = {
  title: 'Mis rutas · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mis rutas (HU-T11, #85). Los datos se cargan en el navegador. */
export default function PaginaMisRutas() {
  return <PantallaMisRutas />;
}
