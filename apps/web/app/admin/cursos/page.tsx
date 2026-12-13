import type { Metadata } from 'next';
import { PantallaCursos } from './pantalla-cursos';

export const metadata: Metadata = {
  title: 'Cursos · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Cursos (HU-A03, #67). Los datos se cargan en el navegador. */
export default function PaginaCursos() {
  return <PantallaCursos />;
}
