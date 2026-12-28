import type { Metadata } from 'next';
import { FormularioOlvidePin } from './formulario-olvide-pin';

export const metadata: Metadata = { title: 'Olvidé mi PIN' };

export default function PaginaOlvidePin() {
  return <FormularioOlvidePin />;
}
