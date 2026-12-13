'use client';
import { Alerta, MarcoPortal, menuAdmin, Pestanas } from '@novit/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  type Area,
  ErrorApi,
  nombreCompleto,
  pedir,
  type Puesto,
  ROLES,
  type Sede,
  sesionPrueba,
  type Usuario,
} from './api';
import { Estructura } from './estructura';
import { ListaUsuariosAdmin } from './lista-usuarios';
import { RolesPermisos } from './roles-permisos';

interface Catalogos {
  sedes: Sede[];
  areas: Area[];
  puestos: Puesto[];
}

const GESTIONAN = new Set(['admin_empresa', 'superadmin']);

/** Pantalla «Usuarios» del portal de administración (HU-A02, #60). */
export function PantallaUsuarios() {
  const [yo, setYo] = useState<Usuario | null>(null);
  const [catalogos, setCatalogos] = useState<Catalogos>({ sedes: [], areas: [], puestos: [] });
  const [error, setError] = useState<string | null>(null);

  const cargarCatalogos = useCallback(
    () =>
      Promise.all([pedir<Sede[]>('/sedes'), pedir<Area[]>('/areas'), pedir<Puesto[]>('/puestos')])
        .then(([sedes, areas, puestos]) => {
          setCatalogos({ sedes, areas, puestos });
        })
        .catch((e: unknown) => {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar las sedes y puestos.');
        }),
    [],
  );

  useEffect(() => {
    // Sin sesión la API responde 401 con su mensaje; no hace falta otra rama.
    const id = sesionPrueba() ?? 'sin-sesion';
    pedir<Usuario>(`/usuarios/${id}`)
      .then((usuario) => {
        setYo(usuario);
        return cargarCatalogos();
      })
      .catch((e: unknown) => {
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar tu sesión.');
      });
  }, [cargarCatalogos]);

  const claves = new Set(yo?.roles.map((r) => r.clave) ?? []);
  const puedeGestionar = [...claves].some((c) => GESTIONAN.has(c));
  const rolPrincipal = ['superadmin', 'admin_aseguradora', 'admin_empresa', 'supervisor'].find(
    (c) => claves.has(c),
  );

  return (
    <MarcoPortal
      portal="admin"
      opciones={menuAdmin}
      rutaActual="/admin/usuarios"
      titulo="Usuarios"
      Enlace={Link}
      usuario={{
        nombre: yo === null ? 'Cargando…' : nombreCompleto(yo),
        detalle: rolPrincipal === undefined ? '' : (ROLES[rolPrincipal] ?? ''),
      }}
    >
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {yo !== null ? (
        <Pestanas
          etiqueta="Administración de usuarios"
          pestanas={[
            {
              id: 'usuarios',
              etiqueta: 'Usuarios',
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
              etiqueta: 'Sedes, áreas y puestos',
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
      ) : null}
    </MarcoPortal>
  );
}
