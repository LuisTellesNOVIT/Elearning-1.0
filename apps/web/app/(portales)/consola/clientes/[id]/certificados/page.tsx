import type { Metadata } from 'next';
import { PantallaCertificadosAdmin } from '../../../../../admin/certificados/pantalla-certificados';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Certificados del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Certificados de una empresa (T-71 #412, decisión #45): la lista de
 * certificados del admin con `empresa_id` y «Revocar» con motivo (RN-CER-06). GET /certificados es
 * de AE y SA: el admin de aseguradora no tiene el enlace y la API le responde 403.
 */
export default async function PaginaCertificadosCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaCertificadosAdmin empresaId={id} encabezado={<EncabezadoCliente id={id} />} />;
}
