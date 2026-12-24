import type { Metadata } from 'next';
import { PantallaMisCursos } from './pantalla-mis-cursos';
import { PrecargaApi } from '../../../components/precarga-api';
import { RUTA_MIS_RUTAS } from '../../../lib/rutas';

export const metadata: Metadata = {
  title: 'Mis cursos · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mis cursos (HU-T03, #63). Los datos se cargan en el navegador. */
export default function PaginaMisCursos() {
  return (
    <>
      {/* Bug #400: los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={['/me/matriculas', RUTA_MIS_RUTAS]} />
      <PantallaMisCursos />
    </>
  );
}
