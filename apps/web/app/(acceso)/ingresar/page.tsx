import type { Metadata } from 'next';
import { MarcaUnica } from '../../../components/marca';
import { FormularioIngreso } from './formulario-ingreso';

export const metadata: Metadata = { title: 'Ingresar · Escuela de Prevención' };

export default function PaginaIngresar() {
  return (
    <>
      <MarcaUnica />
      <FormularioIngreso />
    </>
  );
}
