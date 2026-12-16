'use client';
import { Alerta, Avatar, Boton, CampoSeleccion, CampoTexto, Etiqueta } from '@novit/ui';
import { useCallback, useEffect, useState } from 'react';
import {
  type Area,
  enviarJson,
  ErrorApi,
  ESTADOS,
  type EstadoUsuario,
  type Invitacion,
  type ListaUsuarios,
  nombreCompleto,
  ORIGENES,
  pedir,
  type Puesto,
  ROLES,
  type Sede,
  type Usuario,
} from './api';
import { EnlaceInvitacion } from './enlace-invitacion';
import { FormularioUsuario } from './formulario-usuario';
import { ImportarUsuarios } from './importar-usuarios';

interface Props {
  sedes: readonly Sede[];
  areas: readonly Area[];
  puestos: readonly Puesto[];
  puedeGestionar: boolean;
}

type Panel = 'lista' | 'nuevo' | 'importar';

const POR_PAGINA = 20;

const OPCIONES_ESTADO = (Object.keys(ESTADOS) as EstadoUsuario[]).map((e) => ({
  valor: e,
  etiqueta: ESTADOS[e].etiqueta,
}));

/** Lista de usuarios con búsqueda, filtros y acciones (HU-A02; RN-USR-05, RN-USR-06). */
export function ListaUsuariosAdmin({ sedes, areas, puestos, puedeGestionar }: Props) {
  const [panel, setPanel] = useState<Panel>('lista');
  const [filtros, setFiltros] = useState({ q: '', sede_id: '', area_id: '', estado: '' });
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<ListaUsuarios | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [enlace, setEnlace] = useState<{ usuario: string; invitacion: Invitacion } | null>(null);

  const cargar = useCallback(async () => {
    const parametros = new URLSearchParams({
      page: String(pagina),
      por_pagina: String(POR_PAGINA),
    });
    for (const [clave, valor] of Object.entries(filtros)) {
      if (valor.trim() !== '') parametros.set(clave, valor.trim());
    }
    try {
      setLista(await pedir<ListaUsuarios>(`/usuarios?${parametros.toString()}`));
      setError(null);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los usuarios.');
    }
  }, [filtros, pagina]);

  useEffect(() => {
    const temporizador = setTimeout(() => {
      void cargar();
    }, 250);
    return () => {
      clearTimeout(temporizador);
    };
  }, [cargar]);

  function cambiarFiltro(clave: keyof typeof filtros, valor: string) {
    setFiltros((actual) => ({ ...actual, [clave]: valor }));
    setPagina(1);
  }

  async function accion(usuario: Usuario, tipo: 'desactivar' | 'reenviar' | 'copiar') {
    setAviso(null);
    setEnlace(null);
    const nombre = nombreCompleto(usuario);
    try {
      if (tipo === 'desactivar') {
        if (
          !window.confirm(
            `¿Desactivar a ${nombre}? Ya no podrá ingresar; su historial se conserva.`,
          )
        )
          return;
        await pedir(`/usuarios/${usuario.id}/desactivar`, { method: 'POST' });
        setAviso({ tono: 'exito', texto: `${nombre} quedó inactivo.` });
      } else {
        const invitacion = await pedir<Invitacion>(
          `/usuarios/${usuario.id}/reenviar-invitacion`,
          enviarJson('POST', { canal: tipo === 'copiar' ? 'copiar' : 'correo' }),
        );
        if (invitacion.enlace !== undefined) setEnlace({ usuario: nombre, invitacion });
        else setAviso({ tono: 'exito', texto: `Reenviamos la invitación a ${nombre}.` });
      }
      await cargar();
    } catch (e) {
      setAviso({ tono: 'error', texto: e instanceof ErrorApi ? e.message : 'Ocurrió un error.' });
    }
  }

  if (panel === 'nuevo') {
    return (
      <FormularioUsuario
        sedes={sedes}
        areas={areas}
        puestos={puestos}
        alCrear={() => {
          void cargar();
        }}
        alCancelar={() => {
          setPanel('lista');
        }}
      />
    );
  }

  const totalPaginas = lista === null ? 1 : Math.max(1, Math.ceil(lista.total / lista.por_pagina));

  return (
    <div className="usuarios">
      <div className="usuarios-barra">
        <CampoTexto
          type="search"
          etiqueta="Buscar"
          placeholder="Nombre o documento"
          value={filtros.q}
          onChange={(evento) => {
            cambiarFiltro('q', evento.target.value);
          }}
        />
        <CampoSeleccion
          etiqueta="Sede"
          marcador="Todas las sedes"
          opciones={sedes.map((s) => ({ valor: s.id, etiqueta: s.nombre }))}
          value={filtros.sede_id}
          onChange={(evento) => {
            cambiarFiltro('sede_id', evento.target.value);
          }}
        />
        <CampoSeleccion
          etiqueta="Área"
          marcador="Todas las áreas"
          opciones={areas.map((a) => ({ valor: a.id, etiqueta: a.nombre }))}
          value={filtros.area_id}
          onChange={(evento) => {
            cambiarFiltro('area_id', evento.target.value);
          }}
        />
        <CampoSeleccion
          etiqueta="Estado"
          marcador="Todos los estados"
          opciones={OPCIONES_ESTADO}
          value={filtros.estado}
          onChange={(evento) => {
            cambiarFiltro('estado', evento.target.value);
          }}
        />
        {puedeGestionar ? (
          <div className="usuarios-barra__botones">
            <Boton
              variante="secundario"
              aria-expanded={panel === 'importar'}
              onClick={() => {
                setPanel(panel === 'importar' ? 'lista' : 'importar');
              }}
            >
              Importar Excel
            </Boton>
            <Boton
              onClick={() => {
                setPanel('nuevo');
              }}
            >
              + Crear usuario
            </Boton>
          </div>
        ) : null}
      </div>

      {panel === 'importar' ? (
        <ImportarUsuarios
          alTerminar={() => {
            void cargar();
          }}
        />
      ) : null}

      <div aria-live="polite">
        {aviso !== null ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
        {enlace !== null ? (
          <Alerta tono="info" titulo={`Nuevo enlace para ${enlace.usuario}`}>
            <EnlaceInvitacion
              enlace={enlace.invitacion.enlace ?? ''}
              expiraEn={enlace.invitacion.expira_en}
            />
          </Alerta>
        ) : null}
      </div>
      {error !== null ? <Alerta tono="error">{error}</Alerta> : null}

      {lista !== null && lista.datos.length === 0 ? (
        <p className="usuarios-vacio">No hay usuarios con estos filtros.</p>
      ) : null}

      {lista !== null && lista.datos.length > 0 ? (
        <table className="usuarios-tabla">
          <caption className="usuarios-oculto">Usuarios</caption>
          <thead>
            <tr>
              <th scope="col">Usuario</th>
              <th scope="col">Documento</th>
              <th scope="col">Sede / Puesto</th>
              <th scope="col">Rol</th>
              <th scope="col">Estado</th>
              {puedeGestionar ? <th scope="col">Acciones</th> : null}
            </tr>
          </thead>
          <tbody>
            {lista.datos.map((u) => (
              <tr key={u.id}>
                <td data-titulo="Usuario">
                  <div className="usuarios-persona">
                    <Avatar nombre={nombreCompleto(u)} />
                    <div>
                      <div className="usuarios-persona__nombre">{nombreCompleto(u)}</div>
                      <div className="usuarios-persona__detalle">
                        {u.email ?? u.celular ?? 'Sin contacto'}
                      </div>
                    </div>
                  </div>
                </td>
                <td data-titulo="Documento">
                  {u.tipo_documento.toUpperCase()} {u.nro_documento}
                  <div className="usuarios-persona__detalle">{ORIGENES[u.origen] ?? u.origen}</div>
                </td>
                <td data-titulo="Sede / Puesto">
                  {u.sede?.nombre ?? 'Sin sede'}
                  <div className="usuarios-persona__detalle">
                    {u.puesto?.nombre ?? 'Sin puesto'}
                  </div>
                </td>
                <td data-titulo="Rol">
                  {u.roles.map((r) => ROLES[r.clave] ?? r.clave).join(', ')}
                </td>
                <td data-titulo="Estado">
                  <Etiqueta tono={ESTADOS[u.estado].tono}>{ESTADOS[u.estado].etiqueta}</Etiqueta>
                </td>
                {puedeGestionar ? (
                  <td data-titulo="Acciones">
                    <div className="usuarios-fila-acciones">
                      {/* RN-USR-05 (P-168 #368): también al admin activo que solo tiene PIN. */}
                      {u.puede_reenviar_invitacion && u.email !== null ? (
                        <Boton
                          variante="texto"
                          onClick={() => {
                            void accion(u, 'reenviar');
                          }}
                        >
                          Reenviar invitación
                        </Boton>
                      ) : null}
                      {u.puede_reenviar_invitacion ? (
                        <Boton
                          variante="texto"
                          onClick={() => {
                            void accion(u, 'copiar');
                          }}
                        >
                          Copiar enlace
                        </Boton>
                      ) : null}
                      {u.estado !== 'inactivo' ? (
                        <Boton
                          variante="texto"
                          aria-label={`Desactivar a ${nombreCompleto(u)}`}
                          onClick={() => {
                            void accion(u, 'desactivar');
                          }}
                        >
                          Desactivar
                        </Boton>
                      ) : null}
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {lista !== null && lista.total > 0 ? (
        <nav className="usuarios-paginacion" aria-label="Páginas de usuarios">
          <span>
            Mostrando {lista.datos.length} de {lista.total.toLocaleString('es-PE')} usuarios
          </span>
          <Boton
            variante="secundario"
            disabled={pagina <= 1}
            onClick={() => {
              setPagina(pagina - 1);
            }}
          >
            Anterior
          </Boton>
          <Boton
            variante="secundario"
            disabled={pagina >= totalPaginas}
            onClick={() => {
              setPagina(pagina + 1);
            }}
          >
            Siguiente
          </Boton>
        </nav>
      ) : null}
    </div>
  );
}
