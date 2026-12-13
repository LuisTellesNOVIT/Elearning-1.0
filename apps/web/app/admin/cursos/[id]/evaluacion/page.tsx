import type { Metadata } from 'next';
import { PantallaEvaluacion } from './pantalla-evaluacion';

export const metadata: Metadata = {
  title: 'Evaluación final · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Cursos › Editor de evaluación (HU-A05, #69). */
export default async function PaginaEvaluacion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaEvaluacion cursoId={id} />;
}
