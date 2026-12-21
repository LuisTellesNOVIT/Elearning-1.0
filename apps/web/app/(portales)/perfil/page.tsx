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
      {/* T-98 (#485): el resumen no muestra «Cargando…» y aparece al llegar; sus GET van con
          prioridad baja para no quitarle la conexión al JavaScript de la pantalla. */}
      <PrecargaApi
        rutas={[
          { ruta: '/me/logros', prioridad: 'baja' },
          { ruta: '/me/matriculas', prioridad: 'baja' },
          { ruta: '/me/certificados', prioridad: 'baja' },
          '/me/preferencias',
        ]}
      />
      <PantallaMiPerfil portal="trabajador" />
    </>
  );
}
