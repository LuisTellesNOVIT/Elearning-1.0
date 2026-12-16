import type { Metadata } from 'next';
import { FormularioLeads } from './formulario-leads';

export const metadata: Metadata = {
  title: 'Solicita información · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/**
 * Formulario de leads para insertar con un iframe en el sitio de FeSeguros (HU-S03 #92; RN-LEA-01,
 * decisión #46, P-137 #258). Sin sesión. Los utm de la URL se guardan con el lead; `?aseguradora=`
 * elige la aseguradora (sin él, la única activa).
 */
export default function PaginaFormularioLeads() {
  return <FormularioLeads />;
}
