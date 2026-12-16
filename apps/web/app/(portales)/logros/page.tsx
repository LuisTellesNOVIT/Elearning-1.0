import type { Metadata } from 'next';
import { PantallaLogros } from './pantalla-logros';

export const metadata: Metadata = {
  title: 'Logros · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Logros (HU-T10, #88). Los datos se cargan en el navegador. */
export default function PaginaLogros() {
  return <PantallaLogros />;
}
