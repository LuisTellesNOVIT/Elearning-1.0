import type { ReactNode } from 'react';
import './acceso.css';
import { PanelAcceso } from './panel-acceso';

/** Pantallas de acceso con la marca de la aseguradora (HU-T01 #59, T-108 #513, T-173 #626). */
export default function LayoutAcceso({ children }: { children: ReactNode }) {
  return <PanelAcceso>{children}</PanelAcceso>;
}
