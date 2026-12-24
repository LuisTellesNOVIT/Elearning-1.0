import type { Metadata } from 'next';
import { PantallaPlantillasCorreo } from '../../../admin/plantillas-correo/pantalla-plantillas';

export const metadata: Metadata = {
  title: 'Plantillas de correo · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Plantillas de correo (T-135 #562): superadmin y admin de aseguradora. */
export default function PaginaPlantillasCorreoConsola() {
  return <PantallaPlantillasCorreo portal="consola" />;
}
