'use client';
import { useTexto } from '../../../components/marca';
import { Alerta, Pestanas } from '@novit/ui';
import { useCallback, useEffect, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import { type Area, ErrorApi, pedir, type Puesto, type Sede } from './api';
import { Estructura } from './estructura';
import { ListaUsuariosAdmin } from './lista-usuarios';
import { RolesPermisos } from './roles-permisos';

interface Catalogos {
  sedes: Sede[];
  areas: Area[];
  puestos: Puesto[];
}

const GESTIONAN = new Set(['admin_empresa', 'superadmin']);

/**
 * Pantalla «Usuarios» del portal de administración (HU-A02, #60). La sesión, el usuario y el menú
 * vienen del inicio de sesión (PortalConSesion, #59); sin sesión vuelve a /ingresar (#139).
 */
export function PantallaUsuarios() {
  return (
    <PortalConSesion portal="admin" titulo="Usuarios">
      {(perfil) => <ContenidoUsuarios perfil={perfil} />}
    </PortalConSesion>
  );
}

function ContenidoUsuarios({ perfil }: { perfil: Perfil }) {
  const tx = useTexto();
  const [catalogos, setCatalogos] = useState<Catalogos>({ sedes: [], areas: [], puestos: [] });
  const [error, setError] = useState<string | null>(null);

  const cargarCatalogos = useCallback(
    () =>
      Promise.all([pedir<Sede[]>('/sedes'), pedir<Area[]>('/areas'), pedir<Puesto[]>('/puestos')])
        .then(([sedes, areas, puestos]) => {
          setCatalogos({ sedes, areas, puestos });
        })
        .catch((e: unknown) => {
          setError(
            e instanceof ErrorApi ? e.message : tx('No pudimos cargar las sedes y puestos.'),
          );
        }),
    [tx],
  );

  useEffect(() => {
    void cargarCatalogos();
  }, [cargarCatalogos]);

  const puedeGestionar = perfil.roles.some((c) => GESTIONAN.has(c));

  return (
    <>
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      <Pestanas
        etiqueta="Administración de usuarios"
        pestanas={[
          {
            id: 'usuarios',
            etiqueta: tx('Usuarios'),
            contenido: (
              <ListaUsuariosAdmin
                sedes={catalogos.sedes}
                areas={catalogos.areas}
                puestos={catalogos.puestos}
                puedeGestionar={puedeGestionar}
              />
            ),
          },
          {
            id: 'estructura',
            etiqueta: tx('Sedes, áreas y puestos'),
            contenido: (
              <Estructura
                sedes={catalogos.sedes}
                areas={catalogos.areas}
                puestos={catalogos.puestos}
                puedeGestionar={puedeGestionar}
                alCambiar={() => {
                  void cargarCatalogos();
                }}
              />
            ),
          },
          ...(puedeGestionar
            ? [{ id: 'roles', etiqueta: 'Roles y permisos', contenido: <RolesPermisos /> }]
            : []),
        ]}
      />
    </>
  );
}
