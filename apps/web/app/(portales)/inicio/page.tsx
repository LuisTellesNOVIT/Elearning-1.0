import type { Metadata } from 'next';
import { PantallaInicio } from './pantalla-inicio';

export const metadata: Metadata = {
  title: 'Inicio · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Inicio (HU-T02, #62). Los datos se cargan en el navegador. */
export default function PaginaInicio() {
  return <PantallaInicio />;
}
