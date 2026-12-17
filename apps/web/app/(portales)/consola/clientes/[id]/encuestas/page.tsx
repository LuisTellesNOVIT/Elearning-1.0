import type { Metadata } from 'next';
import { PantallaEncuestas } from '../../../../../admin/encuestas/pantalla-encuestas';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Encuestas del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Encuestas de una empresa (T-70 #411, decisión de #45): resultados e
 * «⬇ Informe PDF» con `empresa_id`, sin «Configuración». El admin de aseguradora no recibe
 * comentarios ni respuestas individuales (RN-ENC-11, decisión #58).
 */
export default async function PaginaEncuestasCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaEncuestas empresaId={id} encabezado={<EncabezadoCliente id={id} />} />;
}
