import type { Metadata } from 'next';
import { FormularioActivar } from './formulario-activar';

export const metadata: Metadata = {
  title: 'Activa tu cuenta · Escuela de Prevención',
  // El enlace lleva un token de un solo uso: no se indexa ni se envía como referer (RN-SEG-13).
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/**
 * Enlace de la invitación {WEB_ORIGEN}/activar/{token} (RN-USR-05, #306): la persona invitada
 * define su contraseña y entra. La API responde con POST /v1/auth/activar.
 */
export default async function PaginaActivar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FormularioActivar token={decodeURIComponent(token)} />;
}
