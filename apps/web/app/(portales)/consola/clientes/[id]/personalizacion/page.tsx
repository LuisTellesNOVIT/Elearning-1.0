import type { Metadata } from 'next';
import { PantallaPersonalizacion } from '../../../../../admin/personalizacion/pantalla-personalizacion';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Personalización del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Personalización de una empresa (T-72 #413, decisión de #45): parámetros,
 * nombre del portal y «Quitar logo» con PATCH /empresas/{id}; sin subir logo, que es solo AE SA
 * (RN-ORG-07, P-141 #269). La API valida que la empresa sea del alcance (CP-ORG-14).
 */
export default async function PaginaPersonalizacionCliente({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PantallaPersonalizacion empresaId={id} encabezado={<EncabezadoCliente id={id} />} />;
}
