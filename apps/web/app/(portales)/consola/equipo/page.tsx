import type { Metadata } from 'next';
import { PantallaEquipo } from './pantalla-equipo';

export const metadata: Metadata = {
  title: 'Equipo · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Equipo (HU-S06, #325). Solo el superadmin; los datos se cargan en el navegador. */
export default function PaginaEquipo() {
  return <PantallaEquipo />;
}
