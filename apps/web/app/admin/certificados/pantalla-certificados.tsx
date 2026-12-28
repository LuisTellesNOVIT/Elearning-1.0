'use client';
/**
 * Portal de administración › Certificados (HU-A09, #73; P-98, #196). Lista de los certificados de la
 * empresa (el superadmin ve todos) con chips por estado y su conteo, búsqueda por nombre, documento o
 * código, filtros de curso y sede, y por fila «Descargar PDF» y «Reenviar». «Verificar un código»
 * abre la vista pública /verificar/{codigo}. Sin los indicadores de cumplimiento del prototipo: están
 * en el Tablero (RN-REP-04). El revocado se ve «Revocado», sin descarga ni reenvío (RN-CER-06, P-97).
 *
 * Con `empresaId` es Consola › Clientes › Certificados (T-71 #412, decisión #45): la misma lista con
 * `empresa_id`, y el superadmin revoca un vigente o por vencer con motivo de 10 a 500 caracteres
 * (RN-CER-06, 08 · Certificado).
 */
import {
  MOTIVO_REVOCACION_MAX,
  MOTIVO_REVOCACION_MIN,
  validarMotivoRevocacion,
} from '@novit/reglas';
import { Alerta, Boton, Cargando, Etiqueta, Icono, Silueta, Vacio } from '@novit/ui';
import Link from 'next/link';
import {
  type ReactNode,
  type SubmitEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import { descargarPdf, tonoCertificado } from '../../../lib/certificados';
import {
  type CertificadoAdmin,
  ErrorApi,
  type FiltrosCertificados,
  type ListaCertificados,
  listarCertificados,
  reenviarCertificado,
  revocarCertificado,
  trabajadoresPendientes,
} from './api';
import {
  AvisoRecordatorio,
  enviarRecordatorios,
  preguntaRecordatorio,
  type ResultadoRecordatorios,
} from '../recordatorios';
import estilos from './certificados.module.css';
import { AvisoPrivacidad } from '../comun/aviso-privacidad';
import { ConEncabezado } from '../comun/con-encabezado';
import tabla from '../comun/tabla.module.css';
import { useMarca, useTexto } from '../../../components/marca';

export function PantallaCertificadosAdmin({
  empresaId = null,
  encabezado = null,
}: {
  /** Empresa que abre la consola de clientes (T-71, #412); null en el portal admin. */
  empresaId?: string | null;
  /**
   * Encabezado del cliente en la consola (T-95 #473), con «← Volver al cliente»; sin él, la pantalla
   * pone solo ese enlace.
   */
  encabezado?: ReactNode;
} = {}) {
  const deSalud = useMarca().tipo === 'iafas';
  return (
    <PortalConSesion portal={empresaId === null ? 'admin' : 'consola'} titulo="Certificados">
      {(perfil) => (
        <ConEncabezado encabezado={encabezado}>
          {deSalud && empresaId !== null && !perfil.roles.includes('superadmin') ? (
            <Vacio
              icono="certificados"
              texto="La lista de certificados la ve el gestor de cada plan. Aquí tienes sus cifras en Tablero y Reportes."
            />
          ) : (
            <ContenidoCertificados
              perfil={perfil}
              empresaId={empresaId}
              conEncabezado={encabezado !== null}
            />
          )}
        </ConEncabezado>
      )}
    </PortalConSesion>
  );
}

/** RN-CER-06 (08 · Certificado): solo vigente y por_vencer pasan a revocado. */
const REVOCABLES: readonly string[] = ['vigente', 'por_vencer'];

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

function ContenidoCertificados({
  perfil,
  empresaId,
  conEncabezado,
}: {
  perfil: Perfil;
  empresaId: string | null;
  conEncabezado: boolean;
}) {
  const tx = useTexto();
  // En la consola la lista es de una sola empresa: no se repite su nombre en cada fila.
  const verEmpresa = empresaId === null && perfil.roles.includes('superadmin');
  const puedeRevocar = empresaId !== null && perfil.permisos.includes('certificado.revocar');
  // RN-NOT-07 (T-79 #434): AE y SA, con automatizacion.gestionar (P-180 #443, punto 2).
  const puedeRecordar = perfil.permisos.includes('automatizacion.gestionar');
  const [recordatorio, setRecordatorio] = useState<ResultadoRecordatorios | null>(null);
  const [revocando, setRevocando] = useState<CertificadoAdmin | null>(null);
  const [filtros, setFiltros] = useState<FiltrosCertificados>(SIN_FILTROS);
  const [lista, setLista] = useState<ListaCertificados | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const consulta = useRef(0);

  const cargar = useCallback(
    async (f: FiltrosCertificados) => {
      const n = ++consulta.current;
      try {
        const r = await listarCertificados(f, 1, empresaId);
        if (n !== consulta.current) return;
        setLista(r);
        setError(null);
      } catch (e) {
        if (n !== consulta.current) return;
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los certificados.');
      }
    },
    [empresaId],
  );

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
      const sig = await listarCertificados(filtros, lista.page + 1, empresaId);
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

  /** «Recordar a los pendientes»: por vencer o vencidos con los filtros de la lista. */
  async function recordarPendientes() {
    setAviso(null);
    setRecordatorio(null);
    setOcupado('recordatorio');
    try {
      const ids = await trabajadoresPendientes(filtros, empresaId);
      if (ids.length === 0) {
        setAviso({
          tono: 'error',
          texto: 'No hay certificados por vencer ni vencidos con estos filtros.',
        });
        return;
      }
      if (
        !window.confirm(
          preguntaRecordatorio(ids.length, [
            ' con su certificado por vencer o vencido',
            ' con certificados por vencer o vencidos',
          ]),
        )
      )
        return;
      setRecordatorio(await enviarRecordatorios(ids));
    } catch (e) {
      setAviso({
        tono: 'error',
        texto: e instanceof ErrorApi ? e.message : 'No pudimos enviar el recordatorio.',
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
      {empresaId !== null && !conEncabezado ? (
        <Link
          className={estilos.volver}
          href={`/consola/clientes/${encodeURIComponent(empresaId)}`}
        >
          {tx('← Volver al cliente')}
        </Link>
      ) : null}
      <div className={estilos.cabecera}>
        <p className={estilos.intro}>
          {empresaId === null
            ? tx('Certificados de tus trabajadores.')
            : tx('Certificados de la empresa.')}{' '}
          Cada uno vence <strong>al año</strong> y se puede verificar con su código o su QR.
        </p>
        <VerificarCodigo />
      </div>

      <div aria-live="polite">
        {aviso ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
        {recordatorio !== null ? <AvisoRecordatorio resultado={recordatorio} /> : null}
      </div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <AvisoPrivacidad activo={empresaId === null} />

      {revocando !== null ? (
        <RevocarCertificado
          key={revocando.id}
          certificado={revocando}
          alCancelar={() => {
            setRevocando(null);
          }}
          alRevocar={(codigo) => {
            setRevocando(null);
            setAviso({ tono: 'exito', texto: `Revocamos el certificado ${codigo}.` });
            void cargar(filtros);
          }}
        />
      ) : null}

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
              {tx('Sede')}
            </label>
            <select
              id="filtro-sede-certificado"
              className={`fs-campo__control ${estilos.seleccion}`}
              value={filtros.sede_id}
              onChange={(e) => {
                cambiar({ sede_id: e.target.value });
              }}
            >
              <option value="">{tx('Todas las sedes')}</option>
              {lista?.sedes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
            {puedeRecordar ? (
              <Boton
                variante="secundario"
                className={estilos.recordar}
                cargando={ocupado === 'recordatorio'}
                disabled={ocupado !== null}
                onClick={() => void recordarPendientes()}
              >
                Recordar a los pendientes
              </Boton>
            ) : null}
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
          <Cargando texto="Cargando certificados…">
            <Silueta forma="bloque" alto={56} />
            <Silueta lineas={3} />
          </Cargando>
        ) : lista === null ? null : lista.total === 0 ? (
          <p className={estilos.vacio}>
            {hayFiltros ? 'No hay certificados con esos filtros.' : 'Aún no hay certificados.'}
          </p>
        ) : (
          <div className={`fs-tabla-contenedor ${tabla.interior}`}>
            <table className="fs-tabla">
              <caption className={estilos.oculto}>
                Certificados ({lista.total}), ordenados por vencimiento
              </caption>
              <thead>
                <tr>
                  <th scope="col">{tx('Trabajador')}</th>
                  <th scope="col">{tx('Sede')}</th>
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
                    <td data-etiqueta={tx('Trabajador')}>
                      <strong>{c.trabajador.nombre}</strong>
                      <span className={estilos.secundario}>
                        {DOCUMENTO[c.trabajador.tipo_documento] ?? 'Documento'}{' '}
                        {c.trabajador.nro_documento}
                        {verEmpresa ? ` · ${c.empresa.nombre}` : ''}
                      </span>
                    </td>
                    <td data-etiqueta={tx('Sede')}>{c.sede?.nombre ?? '—'}</td>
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
                            <Icono nombre="bajar" />
                            <span className={estilos.textoAccion}>PDF</span>
                          </Boton>
                          <Boton
                            variante="secundario"
                            className={estilos.accion}
                            cargando={ocupado === `reenvio:${c.id}`}
                            disabled={ocupado !== null}
                            aria-label={`Reenviar el certificado ${c.codigo} a ${c.trabajador.nombre}`}
                            onClick={() => void reenviar(c)}
                          >
                            <Icono nombre="flecha" />
                            <span className={estilos.textoAccion}>Reenviar</span>
                          </Boton>
                        </>
                      ) : (
                        <span className={estilos.secundario}>Revocado: sin descarga</span>
                      )}
                      {puedeRevocar && REVOCABLES.includes(c.estado.codigo) ? (
                        <Boton
                          variante="peligro"
                          className={estilos.accion}
                          disabled={ocupado !== null || revocando !== null}
                          aria-label={`Revocar el certificado ${c.codigo} de ${c.trabajador.nombre}`}
                          onClick={() => {
                            setAviso(null);
                            setRevocando(c);
                          }}
                        >
                          Revocar
                        </Boton>
                      ) : null}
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

/**
 * «Revocar» (RN-CER-06; P-97 #195): solo el superadmin, con motivo de 10 a 500 caracteres. La
 * matrícula sigue en aprobado, no se avisa al trabajador y la verificación pública muestra
 * «Revocado». Un vencido o ya revocado responde 409 TRANSICION_INVALIDA: se muestra el mensaje.
 */
function RevocarCertificado({
  certificado: c,
  alCancelar,
  alRevocar,
}: {
  certificado: CertificadoAdmin;
  alCancelar: () => void;
  alRevocar: (codigo: string) => void;
}) {
  const tx = useTexto();
  const idMotivo = useId();
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  // El foco solo acerca el campo: aquí se muestra el formulario entero, con sus botones.
  useEffect(() => {
    formulario.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  async function confirmar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setError(null);
    setErrorMotivo(null);
    const valido = validarMotivoRevocacion(motivo);
    if (!valido.ok) {
      setErrorMotivo(valido.error.mensaje);
      return;
    }
    setGuardando(true);
    try {
      const r = await revocarCertificado(c.id, valido.valor);
      alRevocar(r.codigo);
    } catch (e) {
      if (e instanceof ErrorApi && e.campo('motivo') !== null) setErrorMotivo(e.campo('motivo'));
      else setError(e instanceof ErrorApi ? e.message : 'No pudimos revocar el certificado.');
    } finally {
      setGuardando(false);
    }
  }

  const largo = motivo.trim().length;
  return (
    <form
      ref={formulario}
      className={estilos.revocar}
      aria-labelledby={`${idMotivo}-titulo`}
      noValidate
      onSubmit={(evento) => {
        void confirmar(evento);
      }}
    >
      <h2 id={`${idMotivo}-titulo`} className={estilos.tituloRevocar}>
        Revocar el certificado {c.codigo}
      </h2>
      <Alerta tono="advertencia" titulo={`¿Revocar el certificado de ${c.trabajador.nombre}?`}>
        {c.curso.titulo}
        {tx(
          '. La verificación pública mostrará «Revocado» y el certificado ya no se podrá descargar ni reenviar. La matrícula sigue aprobada y no se avisa al trabajador.',
        )}
      </Alerta>
      <label htmlFor={idMotivo} className={estilos.etiquetaCampo}>
        Motivo *
      </label>
      <textarea
        id={idMotivo}
        className={estilos.textarea}
        maxLength={MOTIVO_REVOCACION_MAX}
        value={motivo}
        autoFocus
        aria-invalid={errorMotivo !== null ? true : undefined}
        aria-describedby={`${idMotivo}-ayuda${errorMotivo !== null ? ` ${idMotivo}-error` : ''}`}
        onChange={(evento) => {
          setMotivo(evento.target.value);
        }}
      />
      <p id={`${idMotivo}-ayuda`} className={estilos.secundario}>
        De {MOTIVO_REVOCACION_MIN} a {MOTIVO_REVOCACION_MAX} caracteres · {largo}/
        {MOTIVO_REVOCACION_MAX}
      </p>
      {errorMotivo !== null ? (
        <p id={`${idMotivo}-error`} className={estilos.errorCampo}>
          {errorMotivo}
        </p>
      ) : null}
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      <div className={estilos.botonesRevocar}>
        <Boton type="submit" variante="peligro" cargando={guardando}>
          Confirmar revocación
        </Boton>
        <Boton variante="secundario" disabled={guardando} onClick={alCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/** «Verificar un código»: abre la verificación pública en otra pestaña (RN-CER-01, P-98). */
function VerificarCodigo() {
  const { prefijoCertificado, tipo } = useMarca();
  const ejemploCodigo = `${prefijoCertificado}-${tipo === 'iafas' ? 'PRESIO' : 'SST'}-2026-7KQ2M9XA`;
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
          placeholder={ejemploCodigo}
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
