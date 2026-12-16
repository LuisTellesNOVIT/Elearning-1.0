import type { Metadata } from 'next';
import { PantallaContenidoScorm } from './pantalla-scorm';

export const metadata: Metadata = {
  title: 'Contenido SCORM · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Contenido SCORM (T-49 #340, P-161 #339). */
export default function PaginaContenidoScorm() {
  return <PantallaContenidoScorm />;
}
