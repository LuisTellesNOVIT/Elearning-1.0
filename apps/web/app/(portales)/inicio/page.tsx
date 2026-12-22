import type { Metadata } from 'next';
import { PantallaInicio } from './pantalla-inicio';
import { PrecargaApi } from '../../../components/precarga-api';
import { RUTA_INICIO, RUTAS_COLUMNA_INICIO } from '../../../lib/inicio';

export const metadata: Metadata = {
  title: 'Inicio · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Inicio (HU-T02, #62). Los datos se cargan en el navegador. */
export default function PaginaInicio() {
  return (
    <>
      {/* Bug #400: los datos se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[RUTA_INICIO, ...RUTAS_COLUMNA_INICIO]} />
      <PantallaInicio />
    </>
  );
}
