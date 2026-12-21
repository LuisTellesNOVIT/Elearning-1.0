import type { Metadata } from 'next';
import { PantallaMisRutas } from './pantalla-mis-rutas';
import { PrecargaApi } from '../../../components/precarga-api';
import { RUTA_MIS_RUTAS } from '../../../lib/rutas';

export const metadata: Metadata = {
  title: 'Mis rutas · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mis rutas (HU-T11, #85). Los datos se cargan en el navegador. */
export default function PaginaMisRutas() {
  return (
    <>
      {/* T-86 (#445, P-173): los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[RUTA_MIS_RUTAS]} />
      <PantallaMisRutas />
    </>
  );
}
