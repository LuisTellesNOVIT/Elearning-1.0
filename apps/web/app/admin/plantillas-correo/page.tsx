import type { Metadata } from 'next';
import { PantallaPlantillasCorreo } from './pantalla-plantillas';

export const metadata: Metadata = {
  title: 'Plantillas de correo · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Plantillas de correo (T-135 #562): admin de empresa. */
export default function PaginaPlantillasCorreo() {
  return <PantallaPlantillasCorreo portal="admin" />;
}
