import type { Metadata } from 'next';
import { PantallaTablero } from '../../admin/tablero/pantalla-tablero';

export const metadata: Metadata = {
  title: 'Tablero · Consola NOVIT Learning',
  robots: { index: false, follow: false },
};

/**
 * Consola › Tablero (T-69 #410, decisión de NOVIT en #45): la entrada del superadmin y del admin de
 * aseguradora. El mismo Tablero del admin, consolidado en su alcance (GET /tablero sin empresa_id,
 * RN-REP-01), con el cumplimiento por empresa y «⬇ PDF» a la vista imprimible «Consolidado».
 */
export default function PaginaTableroConsola() {
  return <PantallaTablero portal="consola" />;
}
