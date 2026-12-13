'use client';
import { Tarjeta } from '@novit/ui';
import { PortalConSesion } from '../../../../components/portal-con-sesion';

/** Tablero del admin de empresa y del supervisor. Sus indicadores llegan con su historia. */
export default function PaginaTablero() {
  return (
    <PortalConSesion portal="admin" titulo="Tablero de control">
      {(perfil) => (
        <Tarjeta titulo={`Hola, ${perfil.nombres}`}>
          <p>Ya ingresaste al portal de administración.</p>
        </Tarjeta>
      )}
    </PortalConSesion>
  );
}
