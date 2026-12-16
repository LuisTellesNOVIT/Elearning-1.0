import type { Metadata } from 'next';
import { PantallaMiPerfil } from '../../../../components/mi-perfil';

export const metadata: Metadata = {
  title: 'Mi perfil · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Mi perfil (HU-T12 #89, P-135 #256 puntos 4 y 5): admin de aseguradora y superadmin (sin Notificaciones). */
export default function PaginaMiPerfil() {
  return <PantallaMiPerfil portal="consola" />;
}
