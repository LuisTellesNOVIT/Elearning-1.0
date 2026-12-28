import type { Metadata } from 'next';
import { FormularioCambio } from './formulario-cambio';

export const metadata: Metadata = { title: 'Cambia tu contraseña' };

export default function PaginaCambiarContrasena() {
  return <FormularioCambio />;
}
