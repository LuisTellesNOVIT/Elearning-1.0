import type { Metadata } from 'next';
import { PantallaImprimible } from './pantalla-imprimible';

export const metadata: Metadata = {
  title: 'Reporte de avance de capacitación · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Vista imprimible del reporte de avance (P-101, #199; RN-REP-03). «⬇ PDF» de Reportes y del
 * Tablero la abre; se guarda con Imprimir → Guardar como PDF. `?empresa_id=` la abre para una
 * empresa desde la consola de clientes (HU-S01 #90, P-99 #197); la API valida el alcance.
 * `?desde=consola` es el «Consolidado» que abre el Tablero de la consola (T-69 #410).
 */
export default async function PaginaImprimible({
  searchParams,
}: {
  searchParams: Promise<{ empresa_id?: string | string[]; desde?: string | string[] }>;
}) {
  const { empresa_id: empresa, desde } = await searchParams;
  return (
    <PantallaImprimible
      empresaId={typeof empresa === 'string' ? empresa : null}
      desdeConsola={desde === 'consola'}
    />
  );
}
