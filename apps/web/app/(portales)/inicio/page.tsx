'use client';
import { Tarjeta } from '@novit/ui';
import { PortalConSesion } from '../../../components/portal-con-sesion';

/** Inicio del trabajador. Su contenido (cursos, avance, certificados) llega con HU-T02 y siguientes. */
export default function PaginaInicio() {
  return (
    <PortalConSesion portal="trabajador" titulo="Inicio">
      {(perfil) => (
        <Tarjeta titulo={`Hola, ${perfil.nombres}`}>
          <p>Ya ingresaste a la Escuela de Prevención.</p>
        </Tarjeta>
      )}
    </PortalConSesion>
  );
}
