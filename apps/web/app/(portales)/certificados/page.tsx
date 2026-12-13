import type { Metadata } from 'next';
import { PantallaCertificados } from './pantalla-certificados';

export const metadata: Metadata = {
  title: 'Mis certificados · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mis certificados (HU-T08, #70). Los datos se cargan en el navegador. */
export default function PaginaCertificados() {
  return <PantallaCertificados />;
}
