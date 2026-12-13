import type { Metadata } from 'next';
import { PantallaUsuarios } from './pantalla-usuarios';

export const metadata: Metadata = {
  title: 'Usuarios · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Usuarios (HU-A02, #60). Los datos se cargan en el navegador. */
export default function PaginaUsuarios() {
  return <PantallaUsuarios />;
}
