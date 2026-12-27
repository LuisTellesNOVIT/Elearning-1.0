import type { Metadata } from 'next';
import { RetornoSso } from './retorno-sso';

export const metadata: Metadata = {
  title: 'Ingresar',
  robots: { index: false, follow: false },
};

/** Vuelta del ingreso con Microsoft o Google (RN-SEG-10, decisión #99, #139). */
export default function PaginaRetornoSso() {
  return <RetornoSso />;
}
