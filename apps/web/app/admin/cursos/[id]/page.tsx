import type { Metadata } from 'next';
import { PantallaEditorCurso } from './editor-curso';

export const metadata: Metadata = {
  title: 'Editor de curso · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Cursos › Editor (HU-A03, #67). */
export default async function PaginaEditorCurso({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaEditorCurso id={id} />;
}
