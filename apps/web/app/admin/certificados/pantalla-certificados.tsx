'use client';
/**
 * Portal de administración › Certificados (HU-A09, #73; P-98, #196). Lista de los certificados de la
 * empresa (el superadmin ve todos) con chips por estado y su conteo, búsqueda por nombre, documento o
 * código, filtros de curso y sede, y por fila «Descargar PDF» y «Reenviar». «Verificar un código»
 * abre la vista pública /verificar/{codigo}. Sin los indicadores de cumplimiento del prototipo: están
 * en el Tablero (RN-REP-04). El revocado se ve «Revocado», sin descarga ni reenvío (RN-CER-06, P-97).
 */
import { Alerta, Boton, Etiqueta } from '@novit/ui';
import { type SubmitEvent, useCallback, useEffect, useRef, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import { descargarPdf, tonoCertificado } from '../../../lib/certificados';
import {
  type CertificadoAdmin,
  ErrorApi,
  type FiltrosCertificados,
  type ListaCertificados,
  listarCertificados,
  reenviarCertificado,
} from './api';
import estilos from './certificados.module.css';

export function PantallaCertificadosAdmin() {
  return (
    <PortalConSesion portal="admin" titulo="Certificados">
      {(perfil) => <ContenidoCertificados perfil={perfil} />}
    </PortalConSesion>
  );
}

const SIN_FILTROS: FiltrosCertificados = { q: '', estado: 'todos', curso_id: '', sede_id: '' };

/** dd/mm/aaaa de una fecha (día) de la API. */
function fecha(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

const DOCUMENTO: Record<string, string> = { dni: 'DNI', ce: 'CE', pasaporte: 'Pasaporte' };

interface Aviso {
  tono: 'exito' | 'error';
  texto: string;
}

function ContenidoCertificados({ perfil }: { perfil: Perfil }) {
  const verEmpresa = perfil.roles.includes('superadmin');
  const [filtros, setFiltros] = useState<FiltrosCertificados>(SIN_FILTROS);
  const [lista, setLista] = useState<ListaCertificados | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const consulta = useRef(0);

  const cargar = useCallback(async (f: FiltrosCertificados) => {
    const n = ++consulta.current;
    try {
      const r = await listarCertificados(f, 1);
      if (n !== consulta.current) return;
      setLista(r);
      setError(null);
    } catch (e) {
      if (n !== consulta.current) return;
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los certificados.');
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(filtros), filtros.q ? 300 : 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar, filtros]);

  const cambiar = (cambio: Partial<FiltrosCertificados>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
  };

  async function verMas() {
    if (!lista) return;
    setCargandoMas(true);
    try {
      const sig = await listarCertificados(filtros, lista.page + 1);
      setLista({ ...sig, datos: [...lista.datos, ...sig.datos] });
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar más certificados.');
    } finally {
      setCargandoMas(false);
    }
  }

  async function descargar(c: CertificadoAdmin) {
    setOcupado(`pdf:${c.id}`);
    const fallo = await descargarPdf(c);
    setOcupado(null);
    setAviso(fallo === null ? null : { tono: 'error', texto: fallo });
  }

  async function reenviar(c: CertificadoAdmin) {
    setOcupado(`reenvio:${c.id}`);
    try {
      const r = await reenviarCertificado(c.id);
      setAviso({ tono: 'exito', texto: r.mensaje });
    } catch (e) {
      setAviso({
        tono: 'error',
        texto: e instanceof ErrorApi ? e.message : 'No pudimos reenviar el certificado.',
      });
    } finally {
      setOcupado(null);
    }
  }

  const hayFiltros =
    filtros.q.trim() !== '' ||
    filtros.estado !== 'todos' ||
    filtros.curso_id !== '' ||
    filtros.sede_id !== '';

  return (
    <div className={estilos.pantalla}>
      <div className={estilos.cabecera}>
        <p className={estilos.intro}>
          Certificados de tus trabajadores. Cada uno vence <strong>al año</strong> y se puede
          verificar con su código o su QR.
        </p>
        <VerificarCodigo />
      </div>

      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      <section className={estilos.tarjeta} aria-label="Certificados">
        <div className={estilos.filtros}>
          <div className={estilos.filaFiltros}>
            <label className={estilos.oculto} htmlFor="buscar-certificado">
              Buscar por nombre, documento o código
            </label>
            <input
              id="buscar-certificado"
              type="search"
              className={`fs-campo__control ${estilos.buscar}`}
              placeholder="🔍 Buscar por nombre, documento o código"
              maxLength={100}
              value={filtros.q}
              onChange={(e) => {
                cambiar({ q: e.target.value });
              }}
            />
            <label className={estilos.oculto} htmlFor="filtro-curso-certificado">
              Curso
            </label>
            <select
              id="filtro-curso-certificado"
              className={`fs-campo__control ${estilos.seleccion}`}
              value={filtros.curso_id}
              onChange={(e) => {
                cambiar({ curso_id: e.target.value });
              }}
            >
              <option value="">Todos los cursos</option>
              {lista?.cursos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
            <label className={estilos.oculto} htmlFor="filtro-sede-certificado">
              Sede
            </label>
            <select
              id="filtro-sede-certificado"
              className={`fs-campo__control ${estilos.seleccion}`}
              value={filtros.sede_id}
              onChange={(e) => {
                cambiar({ sede_id: e.target.value });
              }}
            >
              <option value="">Todas las sedes</option>
              {lista?.sedes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className={estilos.chips} role="group" aria-label="Estado">
            {(lista?.estados ?? []).map((e) => (
              <button
                key={e.estado}
                type="button"
                className={estilos.chip}
                aria-pressed={filtros.estado === e.estado}
                onClick={() => {
                  cambiar({ estado: e.estado });
                }}
              >
                {e.etiqueta} · {e.cantidad}
              </button>
            ))}
            {hayFiltros ? (
              <button
                type="button"
                className={estilos.enlaceBoton}
                onClick={() => {
                  setFiltros(SIN_FILTROS);
                }}
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>
        </div>

        {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
        {lista === null && error === null ? (
          <p role="status" aria-busy="true" className={estilos.vacio}>
            Cargando certificados…
          </p>
        ) : lista === null ? null : lista.total === 0 ? (
          <p className={estilos.vacio}>
            {hayFiltros ? 'No hay certificados con esos filtros.' : 'Aún no hay certificados.'}
          </p>
        ) : (
          <div className={estilos.tablaContenedor}>
            <table className={estilos.tabla}>
              <caption className={estilos.oculto}>
                Certificados ({lista.total}), ordenados por vencimiento
              </caption>
              <thead>
                <tr>
                  <th scope="col">Trabajador</th>
                  <th scope="col">Sede</th>
                  <th scope="col">Curso</th>
                  <th scope="col">Nota</th>
                  <th scope="col">Emisión / vence</th>
                  <th scope="col">Estado</th>
                  <th scope="col">
                    <span className={estilos.oculto}>Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.datos.map((c) => (
                  <tr key={c.id} data-certificado={c.codigo}>
                    <td data-etiqueta="Trabajador">
                      <strong>{c.trabajador.nombre}</strong>
                      <span className={estilos.secundario}>
                        {DOCUMENTO[c.trabajador.tipo_documento] ?? 'Documento'}{' '}
                        {c.trabajador.nro_documento}
                        {verEmpresa ? ` · ${c.empresa.nombre}` : ''}
                      </span>
                    </td>
                    <td data-etiqueta="Sede">{c.sede?.nombre ?? '—'}</td>
                    <td data-etiqueta="Curso">
                      {c.curso.titulo}
                      <span className={estilos.secundario}>Código {c.codigo}</span>
                    </td>
                    <td data-etiqueta="Nota">{c.nota.toFixed(1)}</td>
                    <td data-etiqueta="Emisión / vence">
                      {fecha(c.emitido_en)}
                      <span className={estilos.secundario}>
                        {c.estado.codigo === 'revocado'
                          ? 'Sin vigencia'
                          : `Vence ${fecha(c.vence_en)}`}
                      </span>
                    </td>
                    <td data-etiqueta="Estado">
                      <Etiqueta tono={tonoCertificado(c.estado.codigo)}>
                        {c.estado.etiqueta}
                      </Etiqueta>
                    </td>
                    <td className={estilos.acciones}>
                      {c.descargable ? (
                        <>
                          <Boton
                            variante="secundario"
                            className={estilos.accion}
                            cargando={ocupado === `pdf:${c.id}`}
                            disabled={ocupado !== null}
                            aria-label={`Descargar PDF del certificado ${c.codigo}`}
                            onClick={() => void descargar(c)}
                          >
                            <span aria-hidden="true">⬇ </span>Descargar PDF
                          </Boton>
                          <Boton
                            variante="secundario"
                            className={estilos.accion}
                            cargando={ocupado === `reenvio:${c.id}`}
                            disabled={ocupado !== null}
                            aria-label={`Reenviar el certificado ${c.codigo} a ${c.trabajador.nombre}`}
                            onClick={() => void reenviar(c)}
                          >
                            <span aria-hidden="true">✉ </span>Reenviar
                          </Boton>
                        </>
                      ) : (
                        <span className={estilos.secundario}>Revocado: sin descarga</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {lista && lista.datos.length < lista.total ? (
          <button
            type="button"
            className={estilos.verMas}
            disabled={cargandoMas}
            onClick={() => void verMas()}
          >
            Ver más certificados ({lista.datos.length} de {lista.total})
          </button>
        ) : null}
      </section>
    </div>
  );
}

/** «Verificar un código»: abre la verificación pública en otra pestaña (RN-CER-01, P-98). */
function VerificarCodigo() {
  const [codigo, setCodigo] = useState('');
  function enviar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const limpio = codigo.trim().toUpperCase();
    if (limpio === '') return;
    window.open(`/verificar/${encodeURIComponent(limpio)}`, '_blank', 'noopener');
  }
  return (
    <form className={estilos.verificar} onSubmit={enviar} aria-label="Verificar un código">
      <label htmlFor="verificar-codigo" className={estilos.etiquetaVerificar}>
        Verificar un código
      </label>
      <div className={estilos.filaVerificar}>
        <input
          id="verificar-codigo"
          className={`fs-campo__control ${estilos.campoVerificar}`}
          placeholder="FS-SST-2026-7KQ2M9XA"
          autoComplete="off"
          spellCheck={false}
          maxLength={32}
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value);
          }}
        />
        <Boton type="submit" disabled={codigo.trim() === ''}>
          Verificar
        </Boton>
      </div>
    </form>
  );
}
