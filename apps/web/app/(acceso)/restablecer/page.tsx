import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormularioRestablecer } from './formulario-restablecer';

export const metadata: Metadata = {
  title: 'Nueva contraseña · Escuela de Prevención',
  // El enlace lleva un token de un solo uso: no se indexa ni se envía como referer.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default function PaginaRestablecer() {
  return (
    <Suspense>
      <FormularioRestablecer />
    </Suspense>
  );
}
