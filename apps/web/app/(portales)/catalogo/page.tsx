import type { Metadata } from 'next';
import { PantallaCatalogo } from './pantalla-catalogo';
import { PrecargaApi } from '../../../components/precarga-api';

export const metadata: Metadata = {
  title: 'Catálogo · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Catálogo (HU-T03, #63). Los datos se cargan en el navegador. */
export default function PaginaCatalogo() {
  return (
    <>
      {/* Bug #400 y T-76 (#421): GET /cursos (sin búsqueda ni categoría, la primera carga de la
          pantalla) se pide mientras se descarga el JavaScript, para quedar bajo 3 s en 3G (§11). */}
      <PrecargaApi rutas={['/cursos']} />
      <PantallaCatalogo />
    </>
  );
}
