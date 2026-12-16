import type { Metadata } from 'next';
import { PantallaCursoGlobal } from '../pantallas';

export const metadata: Metadata = {
  title: 'Editor de curso · Catálogo global · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Catálogo global › Editor del curso general (HU-S02, #91; P-139 #260). */
export default async function PaginaCursoGlobal({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PantallaCursoGlobal id={id} />;
}
