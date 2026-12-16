import type { Metadata } from 'next';
import { PantallaMiPerfil } from '../../../components/mi-perfil';

export const metadata: Metadata = {
  title: 'Mi perfil · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mi perfil (HU-T12 #89; antes HU-S04 #75, solo Notificaciones). */
export default function PaginaMiPerfil() {
  return <PantallaMiPerfil portal="trabajador" />;
}
