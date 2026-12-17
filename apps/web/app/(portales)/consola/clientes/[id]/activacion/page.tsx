import type { Metadata } from 'next';
import { PantallaActivacion } from '../../../../../admin/activacion/pantalla-activacion';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Activación del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Activación de una empresa (T-72 #413, decisión de #45): solo lectura con
 * `empresa_id` (GET /activacion/* y GET /reportes/cumplimiento-sunafil): resumen con sello,
 * planilla, solicitudes sin aprobar, kit y «Reporte SUNAFIL» en PDF o Excel. Sin desbloquear,
 * aprobar ni charlas (RN-SEG-08, P-150 #303, P-163 #344).
 */
export default async function PaginaActivacionCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaActivacion empresaId={id} encabezado={<EncabezadoCliente id={id} />} />;
}
