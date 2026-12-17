import type { Metadata } from 'next';
import { PantallaLeccion } from './pantalla-leccion';
import { PrecargaApi } from '../../../../../../components/precarga-api';
import { RUTA_MIS_COMUNIDADES } from '../../../../../../lib/comunidades';
import { rutaCurso } from '../../../../../../lib/cursos';
import { rutaReproducir } from '../../../../../../lib/reproductor';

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
  return (
    <>
      {/* Bug #400: los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[rutaReproducir(leccionId), rutaCurso(id), RUTA_MIS_COMUNIDADES]} />
      <PantallaLeccion cursoId={id} leccionId={leccionId} />
    </>
  );
}
