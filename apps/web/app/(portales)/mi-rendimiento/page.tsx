import type { Metadata } from 'next';
import { PantallaRendimiento } from './pantalla-rendimiento';
import { PrecargaApi } from '../../../components/precarga-api';
import { RUTA_MI_RENDIMIENTO } from '../../../lib/logros';

export const metadata: Metadata = {
  title: 'Mi rendimiento · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mi rendimiento (HU-T10, #88; P-134 #255). Datos cargados en el navegador. */
export default function PaginaRendimiento() {
  return (
    <>
      {/* T-86 (#445, P-173): los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[RUTA_MI_RENDIMIENTO]} />
      <PantallaRendimiento />
    </>
  );
}
