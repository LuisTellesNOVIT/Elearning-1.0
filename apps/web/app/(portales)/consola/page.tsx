'use client';
import { Tarjeta } from '@novit/ui';
import { PortalConSesion } from '../../../components/portal-con-sesion';

/** Entrada de la consola (superadmin y admin de aseguradora). Sus secciones llegan con su historia. */
export default function PaginaConsola() {
  return (
    <PortalConSesion portal="consola" titulo="Consola">
      {(perfil) => (
        <Tarjeta titulo={`Hola, ${perfil.nombres}`}>
          <p>Ya ingresaste a la consola de NOVIT Learning.</p>
        </Tarjeta>
      )}
    </PortalConSesion>
  );
}
