import type { Metadata } from 'next';
import { PantallaRepasos } from '../../../admin/repasos/pantalla-repasos';

export const metadata: Metadata = {
  title: 'Repasos · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Repasos (T-160 #601): superadmin y admin de aseguradora. */
export default function PaginaRepasosConsola() {
  return <PantallaRepasos portal="consola" />;
}
