import type { Metadata } from 'next';
import { PantallaCatalogoGlobal } from './pantallas';

export const metadata: Metadata = {
  title: 'Catálogo global · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Catálogo global (HU-S02, #91). Solo el superadmin; los datos se cargan en el navegador. */
export default function PaginaCatalogoGlobal() {
  return <PantallaCatalogoGlobal />;
}
