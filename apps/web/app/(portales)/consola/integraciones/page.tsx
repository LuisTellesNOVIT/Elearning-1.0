import type { Metadata } from 'next';
import { PantallaIntegraciones } from './pantalla-integraciones';

export const metadata: Metadata = {
  title: 'Integraciones · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Integraciones (HU-S04, #75). Solo el superadmin; los datos se cargan en el navegador. */
export default function PaginaIntegraciones() {
  return <PantallaIntegraciones />;
}
