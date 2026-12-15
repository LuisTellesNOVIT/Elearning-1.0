import type { Metadata } from 'next';
import { FormularioOlvidePin } from './formulario-olvide-pin';

export const metadata: Metadata = { title: 'Olvidé mi PIN · Escuela de Prevención' };

export default function PaginaOlvidePin() {
  return <FormularioOlvidePin />;
}
