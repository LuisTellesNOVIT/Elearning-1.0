import type { Metadata } from 'next';
import { PantallaMatriculados } from './pantalla-matriculados';

export const metadata: Metadata = {
  title: 'Matriculados · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Cursos › Matriculados (HU-T06, #66; propuesta de P-82, #160). */
export default async function PaginaMatriculados({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaMatriculados cursoId={id} />;
}
