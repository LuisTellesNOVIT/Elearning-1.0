import type { Metadata } from 'next';
import { PantallaActivacion } from './pantalla-activacion';

export const metadata: Metadata = {
  title: 'Activación · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Activación (HU-S05, #79). AA y SA; los datos se cargan en el navegador. */
export default function PaginaActivacion() {
  return <PantallaActivacion />;
}
