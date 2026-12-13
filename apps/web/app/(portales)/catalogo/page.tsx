import type { Metadata } from 'next';
import { PantallaCatalogo } from './pantalla-catalogo';

export const metadata: Metadata = {
  title: 'Catálogo · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Catálogo (HU-T03, #63). Los datos se cargan en el navegador. */
export default function PaginaCatalogo() {
  return <PantallaCatalogo />;
}
