import type { Metadata } from 'next';
import { PantallaMiPerfil } from '../../../components/mi-perfil';

export const metadata: Metadata = {
  title: 'Mi perfil · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del admin › Mi perfil (HU-T12 #89, P-135 #256 punto 4): supervisor y admin de empresa. */
export default function PaginaMiPerfil() {
  return <PantallaMiPerfil portal="admin" />;
}
