import type { Metadata } from 'next';
import { PrecargaApi } from '../../../../components/precarga-api';
import { Activacion } from '../../activacion';
import { rutaEnlacePersonal } from '../../rutas-activacion';

export const metadata: Metadata = {
  title: 'Crea tu PIN · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Enlace personal del aprobado por solicitud (RN-ACT-10, decisión #111): lleva directo a crear el
 * PIN. Vencido, usado o anulado muestra «Este enlace venció…» (410 ENLACE_VENCIDO).
 */
export default async function PaginaEnlaceAprobado({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const decodificado = decodeURIComponent(token);
  return (
    <>
      {/* Bug #400: los datos del enlace se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[rutaEnlacePersonal(decodificado)]} conSesion={false} />
      <Activacion token={decodificado} />
    </>
  );
}
