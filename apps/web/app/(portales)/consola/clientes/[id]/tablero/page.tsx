import type { Metadata } from 'next';
import { PantallaTablero } from '../../../../admin/tablero/pantalla-tablero';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Tablero del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Tablero de una empresa (HU-S01 #90, P-99 #197): el mismo Tablero del admin
 * con `empresa_id`; la API valida que la empresa sea del alcance del admin de aseguradora.
 */
export default async function PaginaTableroCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaTablero empresaId={id} encabezado={<EncabezadoCliente id={id} />} />;
}
