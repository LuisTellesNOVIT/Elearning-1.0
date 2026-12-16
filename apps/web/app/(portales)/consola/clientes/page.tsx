import type { Metadata } from 'next';
import { PantallaClientes } from './pantalla-clientes';

export const metadata: Metadata = {
  title: 'Clientes · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Clientes (HU-S01, #90). AA y SA; los datos se cargan en el navegador. */
export default function PaginaClientes() {
  return <PantallaClientes />;
}
