import type { Metadata } from 'next';
import { PantallaEvaluacionFinal } from './pantalla-evaluacion';
import { PrecargaApi } from '../../../../../components/precarga-api';
import { rutaCurso } from '../../../../../lib/cursos';
import { rutaEvaluacionDeMatricula } from '../../../../../lib/evaluacion';
import { VALOR_PRECARGA } from '../../../../../lib/precarga';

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
  return (
    <>
      {/* Bug #400: los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi
        rutas={[
          {
            // La evaluación se pide con el id de la matrícula, que viene en el detalle del curso.
            ruta: rutaCurso(id),
            siguiente: {
              campo: 'mi_matricula.id',
              plantilla: rutaEvaluacionDeMatricula(VALOR_PRECARGA),
            },
          },
        ]}
      />
      <PantallaEvaluacionFinal cursoId={id} />
    </>
  );
}
