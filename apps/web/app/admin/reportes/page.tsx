import type { Metadata } from 'next';
import { PantallaReportes } from './pantalla-reportes';

export const metadata: Metadata = {
  title: 'Reportes · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Reportes (HU-A10, #74). Los datos se cargan en el navegador. */
export default function PaginaReportes() {
  return <PantallaReportes />;
}
