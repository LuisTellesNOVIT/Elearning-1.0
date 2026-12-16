import type { Metadata } from 'next';
import { PrecargaApi } from '../../../components/precarga-api';
import { Activacion } from '../activacion';
import { rutaEnlaceEmpresa } from '../rutas-activacion';

export const metadata: Metadata = {
  title: 'Activa tu cuenta · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Enlace de activación de la empresa (/a/{codigo}, del QR de la constancia SCTR, del afiche o del
 * enlace que comparte la empresa; HU-T14 #77). o= es el canal de origen (RN-ACT-08). Sin sesión: los
 * datos se piden en el navegador a /v1/public/activacion.
 */
export default async function PaginaActivacion({
  params,
  searchParams,
}: {
  params: Promise<{ codigo: string }>;
  searchParams: Promise<{ o?: string | string[] }>;
}) {
  const { codigo } = await params;
  const { o } = await searchParams;
  const decodificado = decodeURIComponent(codigo);
  const origen = typeof o === 'string' ? o : undefined;
  return (
    <>
      {/* Bug #400: los datos del enlace se piden mientras se descarga el JavaScript. */}
      <PrecargaApi rutas={[rutaEnlaceEmpresa(decodificado, origen)]} conSesion={false} />
      <Activacion codigo={decodificado} origen={origen} />
    </>
  );
}
