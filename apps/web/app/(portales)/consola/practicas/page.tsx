import type { Metadata } from 'next';
import { PantallaPracticas } from '../../../admin/practicas/pantalla-practicas';

export const metadata: Metadata = {
  title: 'Prácticas · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Prácticas (T-170 #621): superadmin y admin de aseguradora. */
export default function PaginaPracticasConsola() {
  return <PantallaPracticas portal="consola" />;
}
