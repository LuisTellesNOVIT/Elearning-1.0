import type { Metadata } from 'next';
import { PantallaImprimible } from './pantalla-imprimible';

export const metadata: Metadata = {
  title: 'Reporte de avance de capacitación · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Vista imprimible del reporte de avance (P-101, #199; RN-REP-03). «⬇ PDF» de Reportes y del
 * Tablero la abre; se guarda con Imprimir → Guardar como PDF.
 */
export default function PaginaImprimible() {
  return <PantallaImprimible />;
}
