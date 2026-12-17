import type { Metadata } from 'next';
import { PantallaCalificaciones } from '../../../../../admin/calificaciones/pantalla-calificaciones';
import { EncabezadoCliente } from '../../encabezado-cliente';

export const metadata: Metadata = {
  title: 'Calificaciones del cliente · NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Clientes › Calificaciones de una empresa (T-70 #411, decisión de #45; P-99 #197): las
 * mismas Calificaciones del admin con `empresa_id` en el resumen, la lista y las exportaciones; la
 * API valida que la empresa sea del alcance del admin de aseguradora (RN-CER-07 a RN-CER-09).
 */
export default async function PaginaCalificacionesCliente({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const [{ id }, { q }] = await Promise.all([params, searchParams]);
  return (
    <PantallaCalificaciones
      empresaId={id}
      busquedaInicial={typeof q === 'string' ? q.slice(0, 100) : ''}
      encabezado={<EncabezadoCliente id={id} />}
    />
  );
}
