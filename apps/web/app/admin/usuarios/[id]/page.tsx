import type { Metadata } from 'next';
import { PantallaPerfilUsuario } from './pantalla-perfil-usuario';

export const metadata: Metadata = {
  title: 'Perfil del usuario · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Usuarios › Ver perfil (T-81 #436; P-178 #433, punto 5). */
export default async function PaginaPerfilUsuario({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaPerfilUsuario usuarioId={id} />;
}
