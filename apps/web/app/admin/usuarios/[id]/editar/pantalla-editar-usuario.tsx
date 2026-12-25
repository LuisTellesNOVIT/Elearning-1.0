'use client';
/**
 * Portal de administración › Usuarios › Editar (T-138 #569). «Ver perfil» sigue siendo de solo
 * lectura (P-184 #456): se edita desde la lista. Fuera del alcance la API responde 404 (RN-SEG-08).
 */
import { Alerta, Cargando, Icono, Silueta } from '@novit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PortalConSesion } from '../../../../../components/portal-con-sesion';
import { ErrorApi, nombreCompleto, pedir, type PerfilUsuario } from '../../api';
import estilos from '../perfil-usuario.module.css';
import { EditarUsuario } from './editar-usuario';

export function PantallaEditarUsuario({ usuarioId }: { usuarioId: string }) {
  return (
    <PortalConSesion portal="admin" titulo="Editar usuario">
      {(yo) =>
        yo.permisos.includes('usuario.gestionar') ? (
          <ContenidoEditarUsuario usuarioId={usuarioId} esPropio={yo.id === usuarioId} />
        ) : (
          <Alerta tono="error" role="alert">
            No tienes permiso para realizar esta acción.
          </Alerta>
        )
      }
    </PortalConSesion>
  );
}

export function ContenidoEditarUsuario({
  usuarioId,
  esPropio = false,
}: {
  usuarioId: string;
  esPropio?: boolean;
}) {
  const router = useRouter();
  const [perfil, setPerfil] = useState<PerfilUsuario | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    let vigente = true;
    pedir<PerfilUsuario>(`/usuarios/${encodeURIComponent(usuarioId)}`)
      .then((p) => {
        if (vigente) setPerfil(p);
      })
      .catch((e: unknown) => {
        if (vigente) setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el usuario.');
      });
    return () => {
      vigente = false;
    };
  }, [usuarioId]);

  return (
    <div className={estilos.pantalla}>
      <p>
        <Link href="/admin/usuarios" className={`fs-detalle__volver ${estilos.enlace}`}>
          <Icono nombre="atras" tamano={16} />
          Volver a Usuarios
        </Link>
      </p>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {perfil === null && error === null ? (
        <Cargando texto="Cargando usuario…">
          <Silueta forma="tarjeta" alto={420} />
        </Cargando>
      ) : null}
      {perfil !== null && !guardado ? (
        <EditarUsuario
          perfil={perfil}
          esPropio={esPropio}
          alGuardar={() => {
            setGuardado(true);
          }}
          alCancelar={() => {
            router.push('/admin/usuarios');
          }}
        />
      ) : null}
      {perfil !== null && guardado ? (
        <>
          <Alerta tono="exito" role="status">
            Cambios guardados.
          </Alerta>
          <p>
            <Link href={`/admin/usuarios/${usuarioId}`}>
              Ver el perfil de {nombreCompleto(perfil)}
            </Link>
          </p>
        </>
      ) : null}
    </div>
  );
}
