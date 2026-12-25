import type { Metadata } from 'next';
import { PantallaRepaso } from './pantalla-repaso';

export const metadata: Metadata = {
  title: 'Repaso · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Repaso (T-160 #601): desde Inicio, la campana o el correo. */
export default async function PaginaRepaso({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaRepaso id={id} />;
}
