'use client';
/**
 * Integraciones de la empresa (HU-A12, #61; prototipo: Admin corporativo → Integraciones).
 *
 * Solo el inicio de sesión único con Microsoft y Google (`sso_proveedor`). La sincronización con
 * RR.HH. y «API y Webhooks» del prototipo no están en la especificación (P-69, #131).
 * Sesión, usuario y menú: los del inicio de sesión (PortalConSesion, #59; #139).
 */
import { Alerta, Boton, CampoTexto, Cargando, Etiqueta, Silueta, Tarjeta } from '@novit/ui';
import { useCallback, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  apiSso,
  type ConexionSso,
  type ErrorDeApi,
  type ProveedorSso,
  type Respuesta,
} from './api-sso';
import estilos from './integraciones.module.css';

const PROVEEDORES: readonly { clave: ProveedorSso; nombre: string; logo: string }[] = [
  { clave: 'microsoft', nombre: 'Microsoft', logo: '⊞' },
  { clave: 'google', nombre: 'Google', logo: 'G' },
];

type Aviso = { tono: 'exito' | 'error'; texto: string };

interface Formulario {
  proveedor: ProveedorSso;
  dominio: string;
  error: string | null;
}

export function PantallaIntegraciones() {
  return (
    <PortalConSesion portal="admin" titulo="Integraciones">
      {() => <ContenidoIntegraciones />}
    </PortalConSesion>
  );
}

function ContenidoIntegraciones() {
  const [conexiones, setConexiones] = useState<ConexionSso[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<ErrorDeApi | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [porEliminar, setPorEliminar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const aplicarCarga = useCallback((r: Respuesta<ConexionSso[]>) => {
    if (r.ok) {
      setConexiones(r.datos);
      setErrorCarga(null);
    } else {
      setErrorCarga(r.error);
    }
  }, []);

  useEffect(() => {
    let vigente = true;
    void apiSso.listar().then((r) => {
      if (vigente) aplicarCarga(r);
    });
    return () => {
      vigente = false;
    };
  }, [aplicarCarga]);

  async function recargar() {
    aplicarCarga(await apiSso.listar());
  }

  const reemplazar = (conexion: ConexionSso) => {
    setConexiones((actuales) => (actuales ?? []).map((c) => (c.id === conexion.id ? conexion : c)));
  };

  async function conectar(evento: { preventDefault: () => void }) {
    evento.preventDefault();
    if (formulario === null) return;
    const nombre = nombreDe(formulario.proveedor);
    setOcupado(true);
    const r = await apiSso.crear(formulario.proveedor, formulario.dominio);
    setOcupado(false);
    if (!r.ok) {
      const enCampo =
        r.error.campos.dominio_permitido ??
        (r.error.codigo === 'CONFLICTO' ? r.error.mensaje : undefined);
      if (enCampo !== undefined) {
        setFormulario({ ...formulario, error: enCampo });
      } else {
        setAviso({ tono: 'error', texto: r.error.mensaje });
      }
      return;
    }
    setConexiones((actuales) => [...(actuales ?? []), r.datos]);
    setFormulario(null);
    setAviso({ tono: 'exito', texto: `${nombre} conectado como proveedor SSO` });
  }

  async function cambiarActiva(conexion: ConexionSso, activa: boolean) {
    setOcupado(true);
    const r = await apiSso.cambiarActiva(conexion.id, activa);
    setOcupado(false);
    if (!r.ok) {
      setAviso({ tono: 'error', texto: r.error.mensaje });
      return;
    }
    reemplazar(r.datos);
    const nombre = nombreDe(conexion.proveedor);
    setAviso({
      tono: 'exito',
      texto: activa ? `${nombre} conectado como proveedor SSO` : `${nombre} desconectado`,
    });
  }

  async function eliminar(conexion: ConexionSso) {
    setOcupado(true);
    const r = await apiSso.eliminar(conexion.id);
    setOcupado(false);
    setPorEliminar(null);
    if (!r.ok) {
      setAviso({ tono: 'error', texto: r.error.mensaje });
      return;
    }
    setConexiones((actuales) => (actuales ?? []).filter((c) => c.id !== conexion.id));
    setAviso({ tono: 'exito', texto: `Se eliminó el dominio ${conexion.dominio_permitido}` });
  }

  return (
    <>
      <div className={estilos.pantalla}>
        <p className={estilos.introduccion}>
          Conecta NOVIT con los sistemas de tu empresa: inicio de sesión único (SSO). Menos
          administración manual, datos siempre al día.
        </p>

        {aviso ? (
          <Alerta tono={aviso.tono} className={estilos.aviso}>
            <span>{aviso.texto}</span>
            <Boton
              variante="texto"
              onClick={() => {
                setAviso(null);
              }}
            >
              Cerrar aviso
            </Boton>
          </Alerta>
        ) : null}

        <Tarjeta titulo="Inicio de sesión único (SSO)">
          <p className={estilos.subtitulo}>
            Tus trabajadores entran con la misma cuenta corporativa. Sin contraseñas nuevas.
          </p>

          {errorCarga ? (
            <Alerta tono="error">
              <span>{errorCarga.mensaje}</span>{' '}
              {errorCarga.estado === 0 ? (
                <Boton variante="texto" onClick={() => void recargar()}>
                  Reintentar
                </Boton>
              ) : null}
            </Alerta>
          ) : conexiones === null ? (
            <Cargando texto="Cargando conexiones…">
              <Silueta forma="bloque" alto={56} />
              <Silueta lineas={3} />
            </Cargando>
          ) : (
            <ul className={estilos.proveedores}>
              {PROVEEDORES.map((p) => {
                const propias = conexiones.filter((c) => c.proveedor === p.clave);
                const conectado = propias.some((c) => c.activa);
                const editando = formulario?.proveedor === p.clave;
                return (
                  <li
                    key={p.clave}
                    className={
                      conectado ? `${estilos.proveedor} ${estilos.conectado}` : estilos.proveedor
                    }
                  >
                    <div className={estilos.cabecera}>
                      <span className={`${estilos.logo} ${estilos[p.clave]}`} aria-hidden="true">
                        {p.logo}
                      </span>
                      <div>
                        <h3 className={estilos.nombre}>{p.nombre}</h3>
                        <p className={conectado ? estilos.estadoConectado : estilos.estado}>
                          {conectado ? 'Conectado' : 'No conectado'}
                        </p>
                      </div>
                    </div>

                    {propias.length > 0 ? (
                      <ul className={estilos.dominios} aria-label={`Dominios de ${p.nombre}`}>
                        {propias.map((c) => (
                          <li key={c.id} className={estilos.dominio}>
                            <span className={estilos.textoDominio}>{c.dominio_permitido}</span>
                            <Etiqueta tono={c.activa ? 'exito' : 'neutro'}>
                              {c.activa ? 'Activo' : 'Inactivo'}
                            </Etiqueta>
                            {porEliminar === c.id ? (
                              <span className={estilos.acciones}>
                                <span>¿Eliminar {c.dominio_permitido}?</span>
                                <Boton
                                  variante="peligro"
                                  cargando={ocupado}
                                  onClick={() => void eliminar(c)}
                                >
                                  Sí, eliminar
                                </Boton>
                                <Boton
                                  variante="texto"
                                  onClick={() => {
                                    setPorEliminar(null);
                                  }}
                                >
                                  Cancelar
                                </Boton>
                              </span>
                            ) : (
                              <span className={estilos.acciones}>
                                <Boton
                                  variante={c.activa ? 'secundario' : 'primario'}
                                  disabled={ocupado}
                                  aria-label={`${c.activa ? 'Desconectar' : 'Conectar'} ${p.nombre} para ${c.dominio_permitido}`}
                                  onClick={() => void cambiarActiva(c, !c.activa)}
                                >
                                  {c.activa ? 'Desconectar' : 'Conectar'}
                                </Boton>
                                <Boton
                                  variante="texto"
                                  disabled={ocupado}
                                  aria-label={`Eliminar ${c.dominio_permitido} de ${p.nombre}`}
                                  onClick={() => {
                                    setPorEliminar(c.id);
                                  }}
                                >
                                  Eliminar
                                </Boton>
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {editando ? (
                      <form className={estilos.formulario} onSubmit={(e) => void conectar(e)}>
                        <CampoTexto
                          etiqueta="Dominio permitido"
                          name="dominio_permitido"
                          placeholder="andina.pe"
                          autoComplete="off"
                          inputMode="url"
                          maxLength={120}
                          required
                          autoFocus
                          value={formulario.dominio}
                          error={formulario.error}
                          ayuda="Solo entran las cuentas de este dominio que ya existen en tu empresa."
                          onChange={(e) => {
                            setFormulario({ ...formulario, dominio: e.target.value, error: null });
                          }}
                        />
                        <div className={estilos.acciones}>
                          <Boton type="submit" cargando={ocupado}>
                            Conectar
                          </Boton>
                          <Boton
                            variante="texto"
                            onClick={() => {
                              setFormulario(null);
                            }}
                          >
                            Cancelar
                          </Boton>
                        </div>
                      </form>
                    ) : (
                      <Boton
                        variante={propias.length > 0 ? 'texto' : 'primario'}
                        bloque={propias.length === 0}
                        disabled={ocupado}
                        aria-label={
                          propias.length > 0
                            ? `Agregar dominio a ${p.nombre}`
                            : `Conectar ${p.nombre}`
                        }
                        onClick={() => {
                          setFormulario({ proveedor: p.clave, dominio: '', error: null });
                        }}
                      >
                        {propias.length > 0 ? 'Agregar dominio' : 'Conectar'}
                      </Boton>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Tarjeta>
      </div>
    </>
  );
}

function nombreDe(proveedor: ProveedorSso): string {
  return PROVEEDORES.find((p) => p.clave === proveedor)?.nombre ?? proveedor;
}
