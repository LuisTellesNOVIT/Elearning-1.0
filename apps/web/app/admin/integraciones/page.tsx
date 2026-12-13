import type { Metadata } from 'next';
import { PantallaIntegraciones } from './pantalla-integraciones';

export const metadata: Metadata = {
  title: 'Integraciones · Escuela de Prevención',
};

/** Admin de empresa → Integraciones (HU-A12, #61): inicio de sesión único con Microsoft o Google. */
export default function Integraciones() {
  return <PantallaIntegraciones />;
}
