import type { Metadata } from 'next';
import { PantallaPersonalizacion } from './pantalla-personalizacion';

export const metadata: Metadata = {
  title: 'Personalización del portal · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Admin de empresa → Personalización del portal (HU-A13, #83): logo, nombre y parámetros. */
export default function Personalizacion() {
  return <PantallaPersonalizacion />;
}
