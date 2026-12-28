'use client';
import {
  Alerta,
  Avatar,
  BarraProgreso,
  Boton,
  CampoSeleccion,
  CampoTexto,
  Cargando,
  Casilla,
  Etiqueta,
  Icono,
  Paginacion,
  Silueta,
  Vacio,
} from '@novit/ui';
import Link from 'next/link';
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
import {
  AvisoRecordatorio,
  enviarRecordatorios,
  preguntaRecordatorio,
  type ResultadoRecordatorios,
} from '../recordatorios';
import { AsignarCursos, type ResultadoCurso, textoResultadoCurso } from './asignar-cursos';
import { EnlaceInvitacion } from './enlace-invitacion';
import { FormularioUsuario } from './formulario-usuario';
import { ImportarUsuarios } from './importar-usuarios';
import { textoUltimoAcceso } from './ultimo-acceso';
import { CabeceraPantalla } from '../comun/cabecera-pantalla';
import { useMarca, useTexto } from '../../../components/marca';
import estilos from './usuarios.module.css';
import '../comun/tabla-adaptable.css';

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

interface Elegido {
  nombre: string;
  estado: EstadoUsuario;
}

interface ResultadoBaja {
  desactivados: number;
  rechazados: { nombre: string; motivo: string }[];
}

/**
 * Desactiva a las personas elegidas una por una, en orden (T-77 #422; P-175 #424). Los inactivos no
 * se envían. Un rechazo (RN-USR-09: último admin activo; RN-USR-08: la propia cuenta) no detiene a
 * los demás y se informa con el mensaje de la API.
 */
export async function desactivarEnLote(
  elegidos: ReadonlyMap<string, Elegido>,
): Promise<ResultadoBaja> {
  const resultado: ResultadoBaja = { desactivados: 0, rechazados: [] };
  for (const [id, persona] of elegidos) {
    if (persona.estado === 'inactivo') continue;
    try {
      await pedir(`/usuarios/${encodeURIComponent(id)}/desactivar`, { method: 'POST' });
      resultado.desactivados += 1;
    } catch (e) {
      resultado.rechazados.push({
        nombre: persona.nombre,
        motivo: e instanceof ErrorApi ? e.message : 'Ocurrió un error.',
      });
    }
  }
  return resultado;
}

const textoBaja = (n: number) =>
  n === 1 ? 'Se desactivó a 1 usuario.' : `Se desactivó a ${n} usuarios.`;

/**
 * Lista de usuarios con búsqueda, filtros y acciones (HU-A02; RN-USR-05, RN-USR-06), «Último
 * acceso» y selección múltiple con «Asignar cursos» y «Desactivar» (T-77 #422; P-175 #424),
 * «Avance» y «Ver perfil» (T-81 #436; P-178 #433, punto 5).
 */
export function ListaUsuariosAdmin({ sedes, areas, puestos, puedeGestionar }: Props) {
  const tx = useTexto();
  const empresaCliente = useMarca().empresaCliente === true;
  const [panel, setPanel] = useState<Panel>('lista');
  const [filtros, setFiltros] = useState({ q: '', sede_id: '', area_id: '', estado: '' });
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<ListaUsuarios | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null);
  const [enlace, setEnlace] = useState<{ usuario: string; invitacion: Invitacion } | null>(null);
  const [elegidos, setElegidos] = useState<Map<string, Elegido>>(new Map());
  const [asignando, setAsignando] = useState(false);
  const [desactivando, setDesactivando] = useState(false);
  const [asignacion, setAsignacion] = useState<ResultadoCurso[] | null>(null);
  const [baja, setBaja] = useState<ResultadoBaja | null>(null);
  const [recordando, setRecordando] = useState(false);
  const [recordatorio, setRecordatorio] = useState<ResultadoRecordatorios | null>(null);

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
    limpiarAvisos();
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

  function limpiarAvisos() {
    setAviso(null);
    setEnlace(null);
    setAsignacion(null);
    setBaja(null);
    setRecordatorio(null);
  }

  function alternar(u: Usuario, marcado: boolean) {
    setElegidos((actual) => {
      const nuevo = new Map(actual);
      if (marcado) nuevo.set(u.id, { nombre: nombreCompleto(u), estado: u.estado });
      else nuevo.delete(u.id);
      return nuevo;
    });
  }

  function alternarPagina(marcado: boolean) {
    setElegidos((actual) => {
      const nuevo = new Map(actual);
      for (const u of lista?.datos ?? []) {
        if (marcado) nuevo.set(u.id, { nombre: nombreCompleto(u), estado: u.estado });
        else nuevo.delete(u.id);
      }
      return nuevo;
    });
  }

  async function desactivarElegidos() {
    limpiarAvisos();
    const activos = [...elegidos.values()].filter((e) => e.estado !== 'inactivo').length;
    if (activos === 0) {
      setAviso({ tono: 'error', texto: 'Los usuarios seleccionados ya están inactivos.' });
      return;
    }
    const quien = activos === 1 ? 'a 1 usuario' : `a ${activos} usuarios`;
    if (!window.confirm(`¿Desactivar ${quien}? Ya no podrán ingresar; su historial se conserva.`))
      return;
    setDesactivando(true);
    try {
      setBaja(await desactivarEnLote(elegidos));
      setElegidos(new Map());
      await cargar();
    } finally {
      setDesactivando(false);
    }
  }

  /** «Enviar recordatorio» (RN-NOT-07, T-79 #434): mensaje fijo, uno al día por trabajador. */
  async function recordarElegidos() {
    limpiarAvisos();
    if (!window.confirm(tx(preguntaRecordatorio(elegidos.size)))) return;
    setRecordando(true);
    try {
      setRecordatorio(await enviarRecordatorios([...elegidos.keys()]));
      setElegidos(new Map());
    } catch (e) {
      setAviso({
        tono: 'error',
        texto: e instanceof ErrorApi ? e.message : 'No pudimos enviar el recordatorio.',
      });
    } finally {
      setRecordando(false);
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

  const todaLaPagina =
    lista !== null && lista.datos.length > 0 && lista.datos.every((u) => elegidos.has(u.id));
  const totalPaginas = lista === null ? 1 : Math.max(1, Math.ceil(lista.total / lista.por_pagina));

  return (
    <div className={`usuarios ${estilos.pantalla}`}>
      {puedeGestionar ? (
        <CabeceraPantalla
          acciones={
            <>
              <Boton
                onClick={() => {
                  setPanel('nuevo');
                }}
              >
                + Crear usuario
              </Boton>
              <Boton
                variante="secundario"
                aria-expanded={panel === 'importar'}
                onClick={() => {
                  setPanel(panel === 'importar' ? 'lista' : 'importar');
                }}
              >
                Importar Excel
              </Boton>
            </>
          }
        />
      ) : null}
      <div className={`fs-filtros ${estilos.filtros}`}>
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
          etiqueta={tx('Sede')}
          marcador={tx('Todas las sedes')}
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
      <div aria-live="polite">
        {asignacion !== null ? (
          <Alerta
            tono={asignacion.some((r) => r.error !== null) ? 'advertencia' : 'exito'}
            titulo="Cursos asignados"
          >
            <ul className={estilos.resultado}>
              {asignacion.map((r) => (
                <li key={r.curso}>
                  {textoResultadoCurso(r)}
                  {r.omitidas.length > 0 ? (
                    <ul>
                      {r.omitidas.map((o) => (
                        <li key={`${r.curso}-${o.nombre}`}>
                          {o.nombre}: {o.motivo}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </Alerta>
        ) : null}
        {recordatorio !== null ? <AvisoRecordatorio resultado={recordatorio} /> : null}
        {baja !== null ? (
          <Alerta
            tono={baja.rechazados.length > 0 ? 'advertencia' : 'exito'}
            titulo={textoBaja(baja.desactivados)}
          >
            {baja.rechazados.length > 0 ? (
              <>
                No se pudo desactivar a:
                <ul className={estilos.resultado}>
                  {baja.rechazados.map((r) => (
                    <li key={r.nombre}>
                      {r.nombre}: {r.motivo}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </Alerta>
        ) : null}
      </div>

      {puedeGestionar ? (
        <AsignarCursos
          abierto={asignando}
          personas={new Map([...elegidos].map(([id, e]) => [id, e.nombre]))}
          onCerrar={() => {
            setAsignando(false);
          }}
          onHecho={(resultados) => {
            setAsignando(false);
            setAsignacion(resultados);
            setElegidos(new Map());
          }}
        />
      ) : null}

      {lista === null && error === null ? (
        <Cargando texto="Cargando usuarios…">
          <Silueta forma="bloque" alto={44} />
          <Silueta lineas={6} />
        </Cargando>
      ) : null}

      {lista !== null && lista.datos.length === 0 ? (
        <Vacio texto="No hay usuarios con estos filtros." icono="perfil" />
      ) : null}

      {lista !== null && lista.datos.length > 0 ? (
        <div className={`fs-tarjeta ${estilos.tarjetaTabla}`}>
          {puedeGestionar ? (
            <div className={estilos.seleccionarPagina}>
              <Casilla
                etiqueta="Seleccionar los usuarios de esta página"
                checked={todaLaPagina}
                onChange={(e) => {
                  alternarPagina(e.target.checked);
                }}
              />
            </div>
          ) : null}
          <div className="fs-tabla-contenedor">
            <table className={`fs-tabla ${estilos.tabla}`}>
              <caption className="usuarios-oculto">Usuarios</caption>
              <thead>
                <tr>
                  {puedeGestionar ? (
                    <th scope="col" className={estilos.casilla}>
                      <span className="usuarios-oculto">Seleccionar</span>
                    </th>
                  ) : null}
                  <th scope="col">Usuario</th>
                  <th scope="col">{tx('Sede / Puesto')}</th>
                  <th scope="col">Rol</th>
                  <th scope="col">Último acceso</th>
                  <th scope="col">Avance</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className="usuarios-oculto">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.datos.map((u) => (
                  <tr key={u.id}>
                    {puedeGestionar ? (
                      <td data-titulo="Seleccionar" className={estilos.casilla}>
                        <input
                          type="checkbox"
                          className="fs-casilla__control"
                          aria-label={`Seleccionar a ${nombreCompleto(u)}`}
                          checked={elegidos.has(u.id)}
                          onChange={(e) => {
                            alternar(u, e.target.checked);
                          }}
                        />
                      </td>
                    ) : null}
                    {/* Avatar, nombre y documento en la primera columna (T-94 #472). */}
                    <td data-titulo="Usuario" className={estilos.persona}>
                      <div className="usuarios-persona">
                        <Avatar nombre={nombreCompleto(u)} />
                        <div className={estilos.personaTextos}>
                          <div className="usuarios-persona__nombre">{nombreCompleto(u)}</div>
                          <div className="usuarios-persona__detalle">
                            {u.tipo_documento.toUpperCase()} {u.nro_documento} ·{' '}
                            {ORIGENES[u.origen] ?? u.origen}
                          </div>
                          <div className={`usuarios-persona__detalle ${estilos.contacto}`}>
                            {u.email ?? u.celular ?? 'Sin contacto'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td
                      className={estilos.sede}
                      data-titulo={tx('Sede / Puesto')}
                      data-columna={tx('Sede / Puesto')}
                    >
                      <div>
                        {u.sede?.nombre ?? tx('Sin sede')}
                        <div className="usuarios-persona__detalle">
                          {u.puesto?.nombre ?? tx('Sin puesto')}
                        </div>
                      </div>
                    </td>
                    <td data-titulo="Rol" data-columna="Rol">
                      {u.roles.map((r) => tx(ROLES[r.clave] ?? r.clave)).join(', ')}
                    </td>
                    <td data-titulo="Último acceso" data-columna="Último acceso">
                      {textoUltimoAcceso(u.ultimo_acceso)}
                    </td>
                    <td data-titulo="Avance" data-columna="Avance" className={estilos.avance}>
                      {u.avance_pct === null ? (
                        <span>
                          <span aria-hidden="true">—</span>
                          <span className="usuarios-oculto">Sin cursos</span>
                        </span>
                      ) : (
                        <BarraProgreso
                          valor={u.avance_pct}
                          etiqueta={`Avance de ${nombreCompleto(u)}`}
                        />
                      )}
                    </td>
                    <td data-titulo="Estado" data-columna="Estado">
                      <Etiqueta tono={ESTADOS[u.estado].tono}>
                        {ESTADOS[u.estado].etiqueta}
                      </Etiqueta>
                    </td>
                    <td data-titulo="Acciones" className={estilos.accionesFila}>
                      <div className="usuarios-fila-acciones">
                        <Link href={`/admin/usuarios/${u.id}`} className={estilos.enlacePerfil}>
                          Ver perfil<span className="usuarios-oculto"> de {nombreCompleto(u)}</span>
                        </Link>
                        {puedeGestionar ? (
                          <>
                            {u.estado !== 'inactivo' ? (
                              <Link
                                href={`/admin/usuarios/${u.id}/editar`}
                                className={estilos.enlacePerfil}
                              >
                                Editar
                                <span className="usuarios-oculto"> a {nombreCompleto(u)}</span>
                              </Link>
                            ) : null}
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
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Barra de selección fija al pie mientras hay elegidos (T-94 #472). */}
      {puedeGestionar && elegidos.size > 0 ? (
        <div className={estilos.seleccion} role="region" aria-label="Usuarios seleccionados">
          <Icono nombre="check" />
          <p role="status">
            {elegidos.size === 1
              ? '1 usuario seleccionado'
              : `${elegidos.size.toLocaleString('es-PE')} usuarios seleccionados`}
          </p>
          {/* RN-SEG-15: una empresa cliente de una IAFAS asigna con rutas, no persona por persona. */}
          {empresaCliente ? null : (
            <Boton
              onClick={() => {
                limpiarAvisos();
                setAsignando(true);
              }}
            >
              Asignar cursos
            </Boton>
          )}
          <Boton
            variante="secundario"
            cargando={recordando}
            onClick={() => void recordarElegidos()}
          >
            Enviar recordatorio
          </Boton>
          <Boton
            variante="secundario"
            cargando={desactivando}
            onClick={() => void desactivarElegidos()}
          >
            Desactivar
          </Boton>
          <Boton
            variante="texto"
            onClick={() => {
              setElegidos(new Map());
            }}
          >
            Quitar selección
          </Boton>
        </div>
      ) : null}
      {lista !== null && lista.total > 0 ? (
        <Paginacion
          etiqueta="Páginas de usuarios"
          texto={`Mostrando ${lista.datos.length} de ${lista.total.toLocaleString('es-PE')} usuarios`}
          hayAnterior={pagina > 1}
          haySiguiente={pagina < totalPaginas}
          alAnterior={() => {
            setPagina(pagina - 1);
          }}
          alSiguiente={() => {
            setPagina(pagina + 1);
          }}
        />
      ) : null}
    </div>
  );
}
