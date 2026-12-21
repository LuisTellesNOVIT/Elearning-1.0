import type { Metadata } from 'next';
import { PantallaReportes } from '../../../../../admin/reportes/pantalla-reportes';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Reportes del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Reportes de una empresa (HU-S01 #90, P-99 #197): los mismos Reportes del
 * admin con `empresa_id`; la API valida el alcance y los permisos de exportar y programar.
 */
export default async function PaginaReportesCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaReportes empresaId={id} encabezado={<EncabezadoCliente id={id} />} />;
}
