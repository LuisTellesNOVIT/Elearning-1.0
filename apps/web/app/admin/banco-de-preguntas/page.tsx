import type { Metadata } from 'next';
import { PantallaBanco } from './pantalla-banco';

export const metadata: Metadata = {
  title: 'Banco de preguntas',
};

/** Admin de empresa → Banco de preguntas (HU-A04, #68). */
export default function BancoDePreguntas() {
  return <PantallaBanco />;
}
