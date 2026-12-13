import type { Metadata } from 'next';
import { PantallaMatriculados } from './pantalla-matriculados';

export const metadata: Metadata = {
  title: 'Matriculados · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Portal de administración › Cursos › Matriculados (HU-T06, #66; propuesta de P-82, #160).
 * `?q=` abre con una búsqueda: lo usa «Ver en Matriculados» de Calificaciones (HU-A06, #72).
 */
export default async function PaginaMatriculados({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { id } = await params;
  const { q } = await searchParams;
  return (
    <PantallaMatriculados
      cursoId={id}
      busquedaInicial={typeof q === 'string' ? q.slice(0, 100) : ''}
    />
  );
}
