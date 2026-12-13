import type { Metadata } from 'next';
import { PantallaCalificaciones } from './pantalla-calificaciones';

export const metadata: Metadata = {
  title: 'Calificaciones · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Calificaciones (HU-A06, #72). `?q=` abre con una búsqueda. */
export default async function PaginaCalificaciones({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  return <PantallaCalificaciones busquedaInicial={typeof q === 'string' ? q.slice(0, 100) : ''} />;
}
