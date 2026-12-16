import type { Metadata } from 'next';
import { PantallaLeads } from './pantalla-leads';

export const metadata: Metadata = {
  title: 'Leads · NOVIT Learning',
  robots: { index: false, follow: false },
};

/** Consola › Leads (HU-S03, #92). AA y SA; los datos se cargan en el navegador. */
export default function PaginaLeads() {
  return <PantallaLeads />;
}
