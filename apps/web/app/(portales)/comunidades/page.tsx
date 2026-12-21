import type { Metadata } from 'next';
import { PantallaComunidades } from './pantalla-comunidades';
import { PrecargaApi } from '../../../components/precarga-api';
import { RUTA_COMUNIDADES, RUTA_RANKING, rutaPublicaciones } from '../../../lib/comunidades';
import { VALOR_PRECARGA } from '../../../lib/precarga';

export const metadata: Metadata = {
  title: 'Comunidades · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Comunidades (HU-T09, #87). Los datos se cargan en el navegador. */
export default function PaginaComunidades() {
  return (
    <>
      {/*
       * T-86 (#445, P-173): los datos se piden mientras se descarga el JavaScript. Las publicaciones
       * de la primera comunidad (la que abre la pantalla) se piden apenas llega la lista; si la URL
       * trae `?comunidad=` (enlace de la campana), la pantalla abre otra y esas no se precargan.
       */}
      <PrecargaApi
        sinParametro="comunidad"
        rutas={[
          {
            ruta: RUTA_COMUNIDADES,
            siguiente: {
              campo: 'datos.0.id',
              plantilla: [
                rutaPublicaciones(VALOR_PRECARGA, {}),
                rutaPublicaciones(VALOR_PRECARGA, { tipo: 'evento' }),
                rutaPublicaciones(VALOR_PRECARGA, { sin_responder: true }),
              ],
            },
          },
        ]}
      />
      {/*
       * T-97 (#482, P-173): el ranking va con prioridad baja para no quitarle la conexión al
       * JavaScript de la pantalla (lib/precarga.ts); igual llega antes que las publicaciones.
       */}
      <PrecargaApi rutas={[RUTA_COMUNIDADES, { ruta: RUTA_RANKING, prioridad: 'baja' }]} />
      <PantallaComunidades />
    </>
  );
}
