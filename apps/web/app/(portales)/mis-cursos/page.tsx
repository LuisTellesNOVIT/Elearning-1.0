import type { Metadata } from 'next';
import { PantallaMisCursos } from './pantalla-mis-cursos';

export const metadata: Metadata = {
  title: 'Mis cursos · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mis cursos (HU-T03, #63). Los datos se cargan en el navegador. */
export default function PaginaMisCursos() {
  return <PantallaMisCursos />;
}
