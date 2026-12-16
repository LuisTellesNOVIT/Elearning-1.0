import type { Metadata } from 'next';
import { PantallaRendimiento } from './pantalla-rendimiento';

export const metadata: Metadata = {
  title: 'Mi rendimiento · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mi rendimiento (HU-T10, #88; P-134 #255). Datos cargados en el navegador. */
export default function PaginaRendimiento() {
  return <PantallaRendimiento />;
}
