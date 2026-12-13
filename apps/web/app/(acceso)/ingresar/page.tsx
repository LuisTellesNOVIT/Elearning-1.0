import type { Metadata } from 'next';
import { FormularioIngreso } from './formulario-ingreso';

export const metadata: Metadata = { title: 'Ingresar · Escuela de Prevención' };

export default function PaginaIngresar() {
  return <FormularioIngreso />;
}
