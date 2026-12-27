'use client';
import { Alerta, Cargando, Silueta, Tarjeta } from '@novit/ui';
import { useEffect, useState } from 'react';
import { ErrorApi, pedir, type PermisoCatalogo, type RolCatalogo } from './api';
import estilos from './usuarios.module.css';
import { useTexto } from '../../../components/marca';

/**
 * Roles del sistema y sus permisos (decisiones #6 y #58). Solo lectura: no hay roles
 * personalizados; los roles de cada usuario se asignan desde la lista de usuarios.
 */
export function RolesPermisos() {
  const tx = useTexto();
  const [roles, setRoles] = useState<RolCatalogo[] | null>(null);
  const [permisos, setPermisos] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([pedir<RolCatalogo[]>('/roles'), pedir<PermisoCatalogo[]>('/permisos')])
      .then(([r, p]) => {
        setRoles(r);
        setPermisos(new Map(p.map((x) => [x.clave, x.descripcion])));
      })
      .catch((e: unknown) => {
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los roles.');
      });
  }, []);

  if (error !== null) return <Alerta tono="error">{error}</Alerta>;
  if (roles === null)
    return (
      <Cargando texto="Cargando roles…">
        <Silueta forma="tarjeta" alto={140} />
      </Cargando>
    );

  return (
    <div className="usuarios-roles">
      <p className="fs-campo__ayuda">
        {tx(
          'Los roles son fijos. Un usuario puede tener varios; el supervisor ve solo los datos de su sede.',
        )}
      </p>
      <div className={estilos.roles}>
        {roles.map((rol) => (
          <Tarjeta key={rol.clave} titulo={rol.nombre} nivelTitulo={2}>
            {rol.permisos.length === 0 ? (
              <p className="usuarios-persona__detalle">
                Ve su propio avance, cursos y certificados.
              </p>
            ) : (
              <ul className="usuarios-roles__permisos">
                {rol.permisos.map((clave) => (
                  <li key={clave}>{permisos.get(clave) ?? clave}</li>
                ))}
              </ul>
            )}
          </Tarjeta>
        ))}
      </div>
    </div>
  );
}
