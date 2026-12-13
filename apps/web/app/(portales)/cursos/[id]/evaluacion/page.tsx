import type { Metadata } from 'next';
import { PantallaEvaluacionFinal } from './pantalla-evaluacion';

export const metadata: Metadata = {
  title: 'Evaluación final · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Curso › Evaluación final (HU-T06, #66). */
export default async function PaginaEvaluacionFinal({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaEvaluacionFinal cursoId={id} />;
}
