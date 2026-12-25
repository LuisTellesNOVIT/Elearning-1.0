import type { Metadata } from 'next';
import { PantallaEditarUsuario } from './pantalla-editar-usuario';

export const metadata: Metadata = {
  title: 'Editar usuario · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Usuarios › Editar (T-138 #569). */
export default async function PaginaEditarUsuario({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaEditarUsuario usuarioId={id} />;
}
