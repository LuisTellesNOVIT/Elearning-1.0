import type { Metadata } from 'next';
import { PantallaCurso } from './pantalla-curso';

export const metadata: Metadata = {
  title: 'Curso · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Curso (HU-T03 #63; HU-T04 #64 completa el detalle). */
export default async function PaginaCurso({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaCurso id={id} />;
}
