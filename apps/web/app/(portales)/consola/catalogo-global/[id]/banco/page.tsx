import type { Metadata } from 'next';
import { PantallaBancoGlobal } from '../../pantallas';

export const metadata: Metadata = {
  title: 'Banco de preguntas · Catálogo global · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Catálogo global › Banco de preguntas del curso general (HU-S02, #91; P-139 #260). */
export default async function PaginaBancoGlobal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaBancoGlobal cursoId={id} />;
}
