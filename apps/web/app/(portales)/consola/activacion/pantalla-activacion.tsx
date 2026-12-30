'use client';
import {
  Alerta,
  BarraProgreso,
  Boton,
  Cargando,
  Casilla,
  CuadriculaIndicadores,
  Etiqueta,
  Icono,
  Indicador,
  type NombreIcono,
  Silueta,
  Vacio,
} from '@novit/ui';
import { type SubmitEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { PortalConSesion } from '../../../../components/portal-con-sesion';
import {
  type ActivacionAseguradora,
  descartarInclusion,
  diaMes,
  type EmpresaActivacion,
  enviarAEmifast,
  ErrorApi,
  type EstadoEmpresa,
  ETIQUETA_ESTADO,
  fechaLima,
  type Inclusion,
  numero,
  obtenerActivacion,
  reenviarKit,
  TIPO_DOCUMENTO,
} from './api';
import { CabeceraPantalla } from '../../../admin/comun/cabecera-pantalla';
import tabla from '../../../admin/comun/tabla.module.css';
import estilos from './activacion.module.css';
import { CargaExcel } from './carga-excel';
import { useTexto } from '../../../../components/marca';

/**
 * Consola › Activación (HU-S05 #79; DF §6.6; prototipo: Superadmin NOVIT → Activación). Indicadores,
 * alerta de inclusiones SCTR (RN-ACT-11, P-120 #219), tabla por empresa con «Sin arranque» y «Con
 * sello» (RN-ACT-13, RN-ACT-15), «Llamar al contacto» y «Reenviar kit» (RN-ACT-16, P-149 #295).
 * El admin de aseguradora ve sus empresas; el superadmin, todas (RN-SEG-08).
 */
export function PantallaActivacion() {
  return (
    <PortalConSesion portal="consola" titulo="Activación">
      {() => <ContenidoActivacion />}
    </PortalConSesion>
  );
}

type Aviso = { tono: 'exito' | 'error'; texto: string };
type Filtro = 'todas' | Exclude<EstadoEmpresa, 'en_curso'>;

const FILTROS: { clave: Filtro; etiqueta: string }[] = [
  { clave: 'todas', etiqueta: 'Todas' },
  { clave: 'sin_arranque', etiqueta: 'Sin arranque' },
  { clave: 'con_sello', etiqueta: 'Con sello' },
];

const TONO_ESTADO: Record<EstadoEmpresa, 'exito' | 'info' | 'error'> = {
  con_sello: 'exito',
  en_curso: 'info',
  sin_arranque: 'error',
};

const mensajeDe = (e: unknown, defecto: string) => (e instanceof ErrorApi ? e.message : defecto);

/** Filtro inicial desde la URL (?estado=sin_arranque, el enlace del aviso de RN-ACT-15). */
function filtroInicial(): Filtro {
  if (typeof window === 'undefined') return 'todas';
  const estado = new URLSearchParams(window.location.search).get('estado');
  return estado === 'sin_arranque' || estado === 'con_sello' ? estado : 'todas';
}

/** Empresa que abre el detalle de la consola de clientes (?empresa_id=, HU-S01 #90, P-99 #197). */
function empresaInicial(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('empresa_id');
}

function ContenidoActivacion() {
  const tx = useTexto();
  const [datos, setDatos] = useState<ActivacionAseguradora | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial);
  const [empresa, setEmpresa] = useState<string | null>(empresaInicial);
  const [porExcel, setPorExcel] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDatos(await obtenerActivacion());
      setError(null);
    } catch (e) {
      setError(mensajeDe(e, 'No pudimos cargar la activación.'));
    }
  }, []);

  useEffect(() => {
    let vigente = true;
    obtenerActivacion().then(
      (d) => {
        if (vigente) setDatos(d);
      },
      (e: unknown) => {
        if (vigente) setError(mensajeDe(e, 'No pudimos cargar la activación.'));
      },
    );
    return () => {
      vigente = false;
    };
  }, []);

  const elegirFiltro = (f: Filtro) => {
    setFiltro(f);
    const url = new URL(window.location.href);
    if (f === 'todas') url.searchParams.delete('estado');
    else url.searchParams.set('estado', f);
    window.history.replaceState(null, '', url);
  };

  if (error !== null && datos === null) return <Alerta tono="error">{error}</Alerta>;
  if (datos === null) {
    return (
      <Cargando texto="Cargando activación…">
        <Silueta forma="tarjeta" alto={96} />
        <Silueta lineas={6} />
      </Cargando>
    );
  }
  const consolidado = datos.alcance === 'todo';
  return (
    <div className={estilos.pantalla}>
      {/* T-95 (#473, ficha D4; prototipo `is.saActiva`): texto introductorio, indicadores, las
          inclusiones como alerta de aviso y la tabla adaptable con la marca del 80 %. */}
      <CabeceraPantalla
        descripcion={
          <p>
            Cada póliza SCTR emitida en Emifast crea la empresa y pre-matricula a sus trabajadores.
            {tx(
              'Aquí FeSeguros ve qué empresas arrancan, cuáles no y qué trabajadores fuera de planilla hay que incluir en la póliza.',
            )}
          </p>
        }
        acciones={
          // RN-INT-21 (T-167 #614): si Emifast no funciona, el cliente y sus usuarios entran por Excel.
          porExcel ? undefined : (
            <Boton
              variante="secundario"
              onClick={() => {
                setPorExcel(true);
              }}
            >
              Cargar por Excel
            </Boton>
          )
        }
      />
      {porExcel ? (
        <CargaExcel
          eligeAseguradora={consolidado}
          alCerrar={() => {
            setPorExcel(false);
          }}
          alTerminar={cargar}
        />
      ) : null}
      <div aria-live="polite">
        {aviso !== null ? <Alerta tono={aviso.tono}>{aviso.texto}</Alerta> : null}
      </div>
      <Indicadores d={datos} />
      {/* La clave cambia con las inclusiones: al recargar, la selección vuelve a «todas». */}
      <AlertaInclusiones
        key={datos.inclusiones.map((i) => `${i.id}:${i.estado}`).join(',')}
        inclusiones={datos.inclusiones}
        consolidado={consolidado}
        avisar={setAviso}
        recargar={cargar}
      />
      <TablaEmpresas
        empresas={
          empresa === null ? datos.empresas : datos.empresas.filter((e) => e.empresa_id === empresa)
        }
        verTodas={
          empresa === null
            ? null
            : () => {
                setEmpresa(null);
                const url = new URL(window.location.href);
                url.searchParams.delete('empresa_id');
                window.history.replaceState(null, '', url);
              }
        }
        filtro={filtro}
        elegirFiltro={elegirFiltro}
        consolidado={consolidado}
        avisar={setAviso}
      />
      <details className={estilos.formulas}>
        <summary>¿Cómo se calcula?</summary>
        <ul>
          <li>
            <strong>% activado:</strong> trabajadores de la planilla vigente que activaron su cuenta
            o fueron a una charla en los últimos 12 meses ÷ trabajadores en la planilla × 100.
          </li>
          <li>
            <strong>Sin arranque:</strong> 7 días o más desde la emisión de la póliza con menos del
            15 % activado. Los admin de la aseguradora reciben un aviso en la app y un correo.
          </li>
          <li>
            <strong>Con sello:</strong> la empresa llegó al 80 % y tiene el sello «Capacitación SST
            al día».
          </li>
          <li>
            <strong>Fuera de planilla:</strong> aprobados por su empresa que aún no están en la
            planilla SCTR; no cuentan en el % hasta que lleguen en una planilla de Emifast.
          </li>
        </ul>
      </details>
    </div>
  );
}

function Indicadores({ d }: { d: ActivacionAseguradora }) {
  const i = d.indicadores;
  const kpis: {
    titulo: string;
    valor: string;
    nota: string;
    icono: NombreIcono;
    tono: 'info' | 'exito';
  }[] = [
    {
      icono: 'clientes',
      tono: 'info',
      titulo: 'Empresas con póliza activa',
      valor: numero(i.empresas_con_poliza),
      nota: `${numero(i.emitidas_semana)} emitida${i.emitidas_semana === 1 ? '' : 's'} esta semana`,
    },
    {
      icono: 'perfil',
      tono: 'info',
      titulo: 'Trabajadores pre-matriculados',
      valor: numero(i.pre_matriculados),
      nota: 'desde planillas Emifast',
    },
    {
      icono: 'activacion',
      tono: 'info',
      titulo: 'Activados',
      valor: `${i.porcentaje} %`,
      nota: `${numero(i.activados)} trabajador${i.activados === 1 ? '' : 'es'}`,
    },
    {
      icono: 'escudo',
      tono: 'exito',
      titulo: 'Empresas con sello',
      valor: numero(i.empresas_con_sello),
      nota: '80 % o más activado',
    },
  ];
  return (
    <section aria-labelledby="titulo-indicadores">
      <h2 id="titulo-indicadores" className={estilos.oculto}>
        Indicadores
      </h2>
      <CuadriculaIndicadores role="list">
        {kpis.map((k) => (
          <Indicador
            role="listitem"
            key={k.titulo}
            etiqueta={k.titulo}
            valor={k.valor}
            pie={k.nota}
            icono={k.icono}
            tono={k.tono}
          />
        ))}
      </CuadriculaIndicadores>
    </section>
  );
}

// ── Alerta de inclusiones SCTR (RN-ACT-11) ───────────────────────────────────

function AlertaInclusiones({
  inclusiones,
  consolidado,
  avisar,
  recargar,
}: {
  inclusiones: Inclusion[];
  consolidado: boolean;
  avisar: (a: Aviso) => void;
  recargar: () => Promise<void>;
}) {
  const pendientes = useMemo(
    () => inclusiones.filter((i) => i.estado === 'pendiente'),
    [inclusiones],
  );
  const [elegidas, setElegidas] = useState<Set<string>>(() => new Set(pendientes.map((p) => p.id)));
  const [enviando, setEnviando] = useState(false);
  const [descartando, setDescartando] = useState<Inclusion | null>(null);

  if (inclusiones.length === 0) return null;
  const empresas = new Set(inclusiones.map((i) => i.empresa_id)).size;
  const titulo =
    pendientes.length === 0
      ? 'Inclusiones enviadas a Emifast para cotizar'
      : `${numero(inclusiones.length)} trabajador${inclusiones.length === 1 ? '' : 'es'} fuera de planilla en ${numero(empresas)} empresa${empresas === 1 ? '' : 's'}`;

  async function enviar() {
    setEnviando(true);
    try {
      const ids = pendientes.filter((p) => elegidas.has(p.id)).map((p) => p.id);
      await enviarAEmifast(ids);
      avisar({
        tono: 'exito',
        texto: `Se ${ids.length === 1 ? 'marcó 1 inclusión' : `marcaron ${ids.length} inclusiones`} como enviada${ids.length === 1 ? '' : 's'} a Emifast. Envía el Excel descargado a Emifast para cotizar.`,
      });
      await recargar();
    } catch (e) {
      avisar({ tono: 'error', texto: mensajeDe(e, 'No pudimos generar el Excel.') });
    } finally {
      setEnviando(false);
    }
  }

  const alternar = (id: string, marcada: boolean) => {
    setElegidas((actual) => {
      const nuevo = new Set(actual);
      if (marcada) nuevo.add(id);
      else nuevo.delete(id);
      return nuevo;
    });
  };
  const cuantas = pendientes.filter((p) => elegidas.has(p.id)).length;

  return (
    <section className={estilos.alerta} aria-labelledby="titulo-inclusiones">
      <div className={estilos.alertaCabecera}>
        <span className={estilos.alertaIcono}>
          <Icono nombre="alerta" tamano={22} />
        </span>
        <div className={estilos.alertaTexto}>
          <h2 id="titulo-inclusiones" className={estilos.alertaTitulo}>
            {titulo}
          </h2>
          <p>
            Personas aprobadas por su empresa que se capacitan pero no figuran en la planilla SCTR.
            Son trabajadores sin seguro y una inclusión por cotizar.
          </p>
        </div>
        <Boton
          onClick={() => void enviar()}
          cargando={enviando}
          disabled={cuantas === 0}
          className={estilos.alertaBoton}
        >
          {pendientes.length === 0 ? 'Enviado ✓' : 'Enviar a Emifast para cotizar inclusión'}
        </Boton>
      </div>
      <details className={estilos.inclusiones}>
        <summary>
          Ver trabajadores fuera de planilla
          {pendientes.length > 0 ? ` (${cuantas} de ${pendientes.length} pendientes elegidas)` : ''}
        </summary>
        <ul className={estilos.listaInclusiones}>
          {inclusiones.map((i) => {
            const nombre = [i.nombres, i.apellido_paterno, i.apellido_materno]
              .filter(Boolean)
              .join(' ');
            return (
              <li key={i.id} className={estilos.inclusion}>
                <div className={estilos.inclusionCasilla}>
                  {i.estado === 'pendiente' ? (
                    <Casilla
                      etiqueta={<span className={estilos.oculto}>Enviar a Emifast a {nombre}</span>}
                      checked={elegidas.has(i.id)}
                      onChange={(ev) => {
                        alternar(i.id, ev.currentTarget.checked);
                      }}
                    />
                  ) : null}
                </div>
                <div className={estilos.inclusionDatos}>
                  <strong>{nombre}</strong>
                  <span className={estilos.secundario}>
                    {TIPO_DOCUMENTO[i.tipo_documento]} {i.nro_documento} · {i.cargo} · {i.sede}
                  </span>
                  <span className={estilos.secundario}>
                    {i.empresa}
                    {consolidado ? ` · ${i.aseguradora.nombre}` : ''}
                    {i.aprobada_en === null ? '' : ` · Aprobada el ${fechaLima(i.aprobada_en)}`}
                  </span>
                </div>
                <div className={estilos.inclusionEstado}>
                  {i.estado === 'pendiente' ? (
                    <Etiqueta tono="advertencia">Pendiente</Etiqueta>
                  ) : (
                    <Etiqueta tono="info">
                      Enviada a Emifast
                      {i.enviada_en === null ? '' : ` el ${fechaLima(i.enviada_en)}`}
                    </Etiqueta>
                  )}
                  <Boton
                    variante="texto"
                    onClick={() => {
                      setDescartando(i);
                    }}
                  >
                    Descartar
                  </Boton>
                </div>
              </li>
            );
          })}
        </ul>
      </details>
      {descartando !== null ? (
        <FormularioDescarte
          inclusion={descartando}
          cerrar={() => {
            setDescartando(null);
          }}
          listo={async (texto) => {
            setDescartando(null);
            avisar({ tono: 'exito', texto });
            await recargar();
          }}
        />
      ) : null}
    </section>
  );
}

function FormularioDescarte({
  inclusion,
  cerrar,
  listo,
}: {
  inclusion: Inclusion;
  cerrar: () => void;
  listo: (texto: string) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const nombre = `${inclusion.nombres} ${inclusion.apellido_paterno}`;

  async function descartar(ev: SubmitEvent<HTMLFormElement>) {
    ev.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      await descartarInclusion(inclusion.id, motivo);
      await listo(`Se descartó la inclusión de ${nombre}.`);
    } catch (e) {
      setError(
        e instanceof ErrorApi ? (e.campo('motivo') ?? e.message) : 'No pudimos descartarla.',
      );
      setEnviando(false);
    }
  }

  return (
    <form
      className={estilos.descarte}
      onSubmit={(ev) => void descartar(ev)}
      aria-labelledby="titulo-descarte"
    >
      <h3 id="titulo-descarte" className={estilos.descarteTitulo}>
        Descartar la inclusión de {nombre}
      </h3>
      <p className={estilos.secundario}>
        Sale de la alerta. Si después llega en una planilla de Emifast, se incluye sola.
      </p>
      <label className={estilos.etiquetaCampo} htmlFor="motivo-descarte">
        Motivo
      </label>
      <textarea
        id="motivo-descarte"
        className={estilos.textarea}
        value={motivo}
        maxLength={200}
        rows={2}
        required
        aria-invalid={error !== null || undefined}
        aria-describedby={error !== null ? 'error-descarte' : undefined}
        onChange={(ev) => {
          setMotivo(ev.currentTarget.value);
        }}
      />
      {error !== null ? (
        <p id="error-descarte" className={estilos.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={estilos.acciones}>
        <Boton variante="peligro" type="submit" cargando={enviando}>
          Descartar inclusión
        </Boton>
        <Boton variante="secundario" onClick={cerrar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

// ── Tabla por empresa (RN-ACT-13, RN-ACT-15) ────────────────────────────────

function TablaEmpresas({
  empresas,
  verTodas,
  filtro,
  elegirFiltro,
  consolidado,
  avisar,
}: {
  empresas: EmpresaActivacion[];
  /** Vuelve a todas las empresas cuando la tabla llegó filtrada por `empresa_id`. */
  verTodas: (() => void) | null;
  filtro: Filtro;
  elegirFiltro: (f: Filtro) => void;
  consolidado: boolean;
  avisar: (a: Aviso) => void;
}) {
  const visibles = empresas.filter((e) => filtro === 'todas' || e.estado === filtro);
  return (
    <section className={estilos.tabla} aria-labelledby="titulo-activacion-empresas">
      <div className={estilos.tablaCabecera}>
        <h2 id="titulo-activacion-empresas" className={estilos.tablaTitulo}>
          Activación por empresa
        </h2>
        <div className={estilos.filtros} role="group" aria-label="Filtrar empresas">
          {FILTROS.map((f) => (
            <button
              key={f.clave}
              type="button"
              className={estilos.filtro}
              aria-pressed={filtro === f.clave}
              onClick={() => {
                elegirFiltro(f.clave);
              }}
            >
              {f.etiqueta}
            </button>
          ))}
          {verTodas !== null ? (
            <button type="button" className={estilos.filtro} onClick={verTodas}>
              Ver todas las empresas
            </button>
          ) : null}
        </div>
      </div>
      {visibles.length === 0 ? (
        <Vacio
          icono="clientes"
          texto={
            verTodas !== null
              ? 'Esta empresa no tiene póliza vigente.'
              : filtro === 'todas'
                ? 'Aún no hay empresas con póliza vigente.'
                : `No hay empresas «${filtro === 'sin_arranque' ? 'Sin arranque' : 'Con sello'}».`
          }
        />
      ) : (
        <div className={`fs-tabla-contenedor ${tabla.tarjeta}`}>
          <table className={`fs-tabla ${estilos.empresas}`}>
            <caption className={estilos.oculto}>Activación por empresa</caption>
            <thead>
              <tr>
                <th scope="col">Empresa</th>
                <th scope="col">Póliza</th>
                <th scope="col">Planilla</th>
                <th scope="col">Activados</th>
                <th scope="col">Fuera de planilla</th>
                <th scope="col">Estado</th>
                <th scope="col">
                  <span className={estilos.oculto}>Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((e) => (
                <FilaEmpresa key={e.empresa_id} e={e} consolidado={consolidado} avisar={avisar} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function FilaEmpresa({
  e,
  consolidado,
  avisar,
}: {
  e: EmpresaActivacion;
  consolidado: boolean;
  avisar: (a: Aviso) => void;
}) {
  const [contacto, setContacto] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function kit() {
    setEnviando(true);
    try {
      const r = await reenviarKit(e.empresa_id);
      avisar({ tono: 'exito', texto: r.mensaje });
    } catch (err) {
      avisar({ tono: 'error', texto: mensajeDe(err, 'No pudimos reenviar el kit.') });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <tr data-estado={e.estado}>
        <td data-columna="Empresa">
          <strong>{e.razon_social}</strong>
          <span className={estilos.secundario}>
            Emitida {diaMes(e.poliza.emitida_en)} · {e.contacto?.nombre ?? 'Sin admin'}
            {consolidado ? ` · ${e.aseguradora.nombre}` : ''}
          </span>
        </td>
        <td data-columna="Póliza" className={estilos.mono}>
          {e.poliza.numero}
        </td>
        <td data-columna="Planilla">{numero(e.trabajadores_planilla)}</td>
        <td data-columna="Activados" className={estilos.celdaBarra}>
          <BarraProgreso
            valor={e.porcentaje}
            etiqueta={`Activación de ${e.razon_social}`}
            tono={
              e.estado === 'con_sello'
                ? 'exito'
                : e.estado === 'sin_arranque'
                  ? 'advertencia'
                  : 'normal'
            }
            meta={80}
            etiquetaMeta="Meta 80 %"
          />
        </td>
        <td data-columna="Fuera de planilla">
          {e.fuera_de_planilla > 0 ? `${numero(e.fuera_de_planilla)} pend.` : '—'}
        </td>
        <td data-columna="Estado">
          <Etiqueta tono={TONO_ESTADO[e.estado]}>{ETIQUETA_ESTADO[e.estado]}</Etiqueta>
        </td>
        <td className={estilos.celdaAccion}>
          {e.estado === 'sin_arranque' ? (
            <Boton
              variante="secundario"
              aria-expanded={contacto}
              onClick={() => {
                setContacto((v) => !v);
              }}
            >
              <Icono nombre="celular" />
              Llamar al contacto
            </Boton>
          ) : (
            <Boton
              variante="secundario"
              cargando={enviando}
              disabled={!e.tiene_enlace || e.contacto?.email == null}
              onClick={() => void kit()}
            >
              Reenviar kit
            </Boton>
          )}
        </td>
      </tr>
      {contacto ? (
        <tr className={estilos.filaContacto}>
          <td colSpan={7}>
            {e.contacto === null ? (
              <p>La empresa aún no tiene admin. Nómbralo desde Clientes.</p>
            ) : (
              <dl className={estilos.contacto}>
                <div>
                  <dt>Admin de la empresa</dt>
                  <dd>{e.contacto.nombre}</dd>
                </div>
                <div>
                  <dt>Correo</dt>
                  <dd>
                    {e.contacto.email === null ? (
                      'Sin correo'
                    ) : (
                      <a href={`mailto:${e.contacto.email}`}>{e.contacto.email}</a>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Celular</dt>
                  <dd>
                    {e.contacto.celular === null ? (
                      'Sin celular'
                    ) : (
                      <a href={`tel:${e.contacto.celular}`}>{e.contacto.celular}</a>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </td>
        </tr>
      ) : null}
    </>
  );
}
