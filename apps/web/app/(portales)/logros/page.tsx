import type { Metadata } from 'next';
import { PantallaLogros } from './pantalla-logros';
import { PrecargaApi } from '../../../components/precarga-api';
import { RUTA_MIS_LOGROS } from '../../../lib/logros';

export const metadata: Metadata = {
  title: 'Logros · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Logros (HU-T10, #88). Los datos se cargan en el navegador. */
export default function PaginaLogros() {
  return (
    <>
      {/* T-86 (#445, P-173): los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[RUTA_MIS_LOGROS]} />
      <PantallaLogros />
    </>
  );
}
