import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { CLAVES_MARCA } from '../../../lib/marca';
import { rutaMarcaUnica } from '../../../lib/marca-unica';
import { FormularioIngreso } from './formulario-ingreso';

export const metadata: Metadata = { title: 'Ingresar' };

/** T-173 (#626): la página se genera en el servidor y se renueva cada 5 minutos (lib/marca-unica.ts). */
export const revalidate = 300;

export default async function PaginaIngresar() {
  const ruta = await rutaMarcaUnica(CLAVES_MARCA);
  if (ruta !== null) redirect(ruta);
  return <FormularioIngreso />;
}
