import type { Metadata } from 'next';
import { PantallaCurso } from './pantalla-curso';
import { PrecargaApi } from '../../../../components/precarga-api';
import { RUTA_MIS_COMUNIDADES } from '../../../../lib/comunidades';
import { rutaCurso, rutaResenas } from '../../../../lib/cursos';

export const metadata: Metadata = {
  title: 'Curso · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Portal del trabajador › Curso (HU-T03 #63; HU-T04 #64 completa el detalle). Con `?resena=1` abre
 * la ventana de la reseña: llega desde «Publicar una reseña del curso» al terminar la encuesta
 * (HU-T07 #84, P-148 #294).
 */
export default async function PaginaCurso({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ resena?: string | string[] }>;
}) {
  const [{ id }, { resena }] = await Promise.all([params, searchParams]);
  return (
    <>
      {/* Bug #400: los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[rutaCurso(id), rutaResenas(id), RUTA_MIS_COMUNIDADES]} />
      <PantallaCurso id={id} abrirResena={resena === '1'} />
    </>
  );
}
