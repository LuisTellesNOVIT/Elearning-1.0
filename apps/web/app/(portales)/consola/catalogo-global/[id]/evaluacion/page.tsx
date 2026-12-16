import type { Metadata } from 'next';
import { PantallaEvaluacionGlobal } from '../../pantallas';

export const metadata: Metadata = {
  title: 'Evaluación final · Catálogo global · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Catálogo global › Editor de evaluación del curso general (HU-S02, #91; P-139 #260). */
export default async function PaginaEvaluacionGlobal({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaEvaluacionGlobal cursoId={id} />;
}
