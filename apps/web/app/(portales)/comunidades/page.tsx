import type { Metadata } from 'next';
import { PantallaComunidades } from './pantalla-comunidades';

export const metadata: Metadata = {
  title: 'Comunidades · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Comunidades (HU-T09, #87). Los datos se cargan en el navegador. */
export default function PaginaComunidades() {
  return <PantallaComunidades />;
}
