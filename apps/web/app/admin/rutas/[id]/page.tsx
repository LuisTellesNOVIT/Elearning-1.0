import type { Metadata } from 'next';
import { PantallaEditorRuta } from './editor-ruta';

export const metadata: Metadata = {
  title: 'Editor de ruta · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal de administración › Rutas › Editor (HU-A07, #80). «nueva» abre una ruta en blanco. */
export default async function PaginaEditorRuta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaEditorRuta id={id} />;
}
