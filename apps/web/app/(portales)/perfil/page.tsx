import type { Metadata } from 'next';
import { PantallaMiPerfil } from '../../../components/mi-perfil';
import { PrecargaApi } from '../../../components/precarga-api';

export const metadata: Metadata = {
  title: 'Mi perfil · Escuela de Prevención',
  robots: { index: false, follow: false },
};

/** Portal del trabajador › Mi perfil (HU-T12 #89; antes HU-S04 #75, solo Notificaciones). */
export default function PaginaMiPerfil() {
  return (
    <>
      {/* P-173 (T-89 #465): el resumen y las notificaciones se piden mientras baja el JavaScript. */}
      <PrecargaApi
        rutas={['/me/logros', '/me/matriculas', '/me/certificados', '/me/preferencias']}
      />
      <PantallaMiPerfil portal="trabajador" />
    </>
  );
}
