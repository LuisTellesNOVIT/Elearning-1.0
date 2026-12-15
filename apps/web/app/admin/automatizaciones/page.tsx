import type { Metadata } from 'next';
import { PantallaAutomatizaciones } from './pantalla-automatizaciones';

export const metadata: Metadata = {
  title: 'Automatizaciones · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Automatizaciones (HU-A08, #81). */
export default function PaginaAutomatizaciones() {
  return <PantallaAutomatizaciones />;
}
