import type { Metadata } from 'next';
import { FormularioCambio } from './formulario-cambio';

export const metadata: Metadata = { title: 'Cambia tu contraseña · Escuela de Prevención' };

export default function PaginaCambiarContrasena() {
  return <FormularioCambio />;
}
