import type { Metadata } from 'next';
import { FormularioRecuperar } from './formulario-recuperar';

export const metadata: Metadata = { title: 'Recuperar contraseña · Escuela de Prevención' };

export default function PaginaRecuperar() {
  return <FormularioRecuperar />;
}
