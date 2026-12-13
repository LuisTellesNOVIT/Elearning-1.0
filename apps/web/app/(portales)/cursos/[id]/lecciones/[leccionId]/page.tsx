import type { Metadata } from 'next';
import { PantallaLeccion } from './pantalla-leccion';

export const metadata: Metadata = {
  title: 'Lección · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Curso › Lección: reproductor de lecciones (HU-T05, #65). */
export default async function PaginaLeccion({
  params,
}: {
  params: Promise<{ id: string; leccionId: string }>;
}) {
  const { id, leccionId } = await params;
  return <PantallaLeccion cursoId={id} leccionId={leccionId} />;
}
