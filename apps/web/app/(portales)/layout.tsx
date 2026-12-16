import type { ReactNode } from 'react';
import { PrecargaApi } from '../../components/precarga-api';

/**
 * Portales con sesión (trabajador y consola). Bug #400: el refresh de la sesión y el perfil (GET /me)
 * se piden en el HTML, mientras se descarga el JavaScript, y no recién al hidratar `PortalConSesion`.
 * La campana (GET /me/notificaciones) no se precarga: no hace falta para mostrar la pantalla y en 3G
 * le quitaría una conexión al JavaScript.
 */
export default function LayoutPortales({ children }: { children: ReactNode }) {
  return (
    <>
      <PrecargaApi rutas={['/me']} />
      {children}
    </>
  );
}
