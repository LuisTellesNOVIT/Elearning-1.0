import type { Metadata } from 'next';
import { PantallaPerfil } from './pantalla-perfil';

export const metadata: Metadata = {
  title: 'Perfil · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Perfil: preferencias de notificación (HU-S04, #75; RN-NOT-05). */
export default function PaginaPerfil() {
  return <PantallaPerfil />;
}
