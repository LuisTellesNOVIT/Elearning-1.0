'use client';
import {
  Alerta,
  BarraProgreso,
  Boton,
  Cargando,
  Etiqueta,
  Icono,
  Pestanas,
  Silueta,
  Tarjeta,
} from '@novit/ui';
import Link from 'next/link';
import {
  type ReactNode,
  type SubmitEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import {
  type Canal,
  type CodigoEstadoTrabajador,
  crearProgramado,
  ETIQUETA_CANAL,
  ETIQUETA_FORMATO,
  ETIQUETA_FRECUENCIA,
  eliminarProgramado,
  ErrorApi,
  type ExportacionReporte,
  exportarReporte,
  fechaHoraLima,
  fechaLarga,
  type Formato,
  type Frecuencia,
  type GrupoReporte,
  listarProgramados,
  nota,
  numero,
  obtenerExportacionReporte,
  obtenerReporte,
  porcentaje,
  type Programado,
  rutaImprimible,
  type ReporteAvance,
} from './api';
import {
  AvisoRecordatorio,
  enviarRecordatorios,
  preguntaRecordatorio,
  type ResultadoRecordatorios,
} from '../recordatorios';
import { CertificadosYVencimientos, PorCurso } from './pestanas-reportes';
import { useMarca, useTexto } from '../../../components/marca';
import estilos from './reportes.module.css';
import { CabeceraPantalla } from '../comun/cabecera-pantalla';
import { TablaPrivacidad } from '../comun/aviso-privacidad';
import { ConEncabezado } from '../comun/con-encabezado';

/**
 * Portal de administración › Reportes (HU-A10, #74; prototipo «Tableros y reportes de avance»).
 * El admin de empresa ve, exporta y programa; el supervisor ve su sede y la vista imprimible, sin
 * Excel ni programación (RN-REP-01, P-99 #197, P-101 #199). T-83 (#438) agrega las pestañas «Por
 * curso» y «Certificados y vencimientos» (P-178 #433, punto 4), que piden sus datos al abrirse.
 */
export function PantallaReportes({
  empresaId = null,
  encabezado = null,
}: {
  /** Empresa que abre la consola de clientes (HU-S01, P-99 #197); null en el portal admin. */
  empresaId?: string | null;
  /** Encabezado del cliente en la consola (T-95 #473); null en el portal admin. */
  encabezado?: ReactNode;
} = {}) {
  return (
    <PortalConSesion portal={empresaId === null ? 'admin' : 'consola'} titulo="Reportes">
      {(perfil) => (
        <ConEncabezado encabezado={encabezado}>
          <ContenidoReportes perfil={perfil} empresaId={empresaId} />
        </ConEncabezado>
      )}
    </PortalConSesion>
  );
}

interface EstadoExportacion {
  exportacion: ExportacionReporte | null;
  error: string | null;
}

function ContenidoReportes({ perfil, empresaId }: { perfil: Perfil; empresaId: string | null }) {
  const marca = useMarca();
  const deSalud = marca.tipo === 'iafas';
  const puedeExportar = perfil.permisos.includes('reporte.exportar');
  const puedeProgramar = perfil.permisos.includes('reporte.programar');
  const [reporte, setReporte] = useState<ReporteAvance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [programados, setProgramados] = useState<Programado[]>([]);
  const [exportacion, setExportacion] = useState<EstadoExportacion | null>(null);
  const [dialogoAbierto, setDialogoAbierto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [visitadas, setVisitadas] = useState<ReadonlySet<string>>(new Set());

  const cargarProgramados = useCallback(async () => {
    if (!puedeProgramar) return;
    try {
      setProgramados((await listarProgramados(empresaId)).datos);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los envíos automáticos.');
    }
  }, [puedeProgramar, empresaId]);

  useEffect(() => {
    const montado = { valor: true };
    void (async () => {
      void cargarProgramados();
      try {
        const datos = await obtenerReporte(empresaId);
        if (montado.valor) setReporte(datos);
      } catch (e) {
        if (montado.valor) {
          setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar el reporte.');
        }
      }
    })();
    return () => {
      montado.valor = false;
    };
  }, [cargarProgramados, empresaId]);

  async function pedirExcel() {
    setExportacion({ exportacion: null, error: null });
    try {
      let actual = await exportarReporte('excel', empresaId);
      setExportacion({ exportacion: actual, error: null });
      for (
        let i = 0;
        i < 90 && (actual.estado === 'pendiente' || actual.estado === 'procesando');
        i++
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        actual = await obtenerExportacionReporte(actual.id);
        setExportacion({ exportacion: actual, error: null });
      }
    } catch (e) {
      setExportacion({
        exportacion: null,
        error: e instanceof ErrorApi ? e.message : 'No pudimos preparar el archivo.',
      });
    }
  }

  async function cancelarProgramado(p: Programado) {
    setAviso(null);
    try {
      await eliminarProgramado(p.id);
      setAviso('Se canceló el envío automático.');
      await cargarProgramados();
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cancelar el envío automático.');
    }
  }

  const soloCantidades = reporte?.privacidad?.nivel === 'cantidades';
  const preparando =
    exportacion !== null &&
    exportacion.error === null &&
    (exportacion.exportacion === null ||
      exportacion.exportacion.estado === 'pendiente' ||
      exportacion.exportacion.estado === 'procesando');

  return (
    <div className={estilos.pantalla}>
      <CabeceraPantalla
        descripcion={
          <>
            <h2 className={estilos.tituloSeccion}>Tableros y reportes de avance</h2>
            <p className={estilos.intro}>
              {deSalud
                ? `Cómo avanzan los afiliados de tu ${marca.empresaCliente === true ? 'empresa' : 'plan'} en sus cursos. Descarga el reporte en PDF o en Excel.`
                : 'Control del avance de capacitación de tus trabajadores. Emite reportes para tu cliente y para auditorías SUNAFIL.'}
            </p>
          </>
        }
        acciones={
          <>
            <Link className="fs-boton fs-boton--primario" href={rutaImprimible(empresaId)}>
              <Icono nombre="bajar" />
              PDF
            </Link>
            {puedeExportar ? (
              <Boton variante="secundario" disabled={preparando} onClick={() => void pedirExcel()}>
                <Icono nombre="bajar" />
                Excel
              </Boton>
            ) : null}
            {puedeProgramar ? (
              <Boton
                variante="secundario"
                onClick={() => {
                  setAviso(null);
                  setDialogoAbierto(true);
                }}
              >
                <Icono nombre="calendario" />
                Programar envío
              </Boton>
            ) : null}
          </>
        }
      />

      <AvisoExportacion estado={exportacion} />
      <div aria-live="polite">{aviso ? <Alerta tono="exito">{aviso}</Alerta> : null}</div>
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      {puedeProgramar && programados.length > 0 ? (
        <section className={estilos.programados} aria-labelledby="titulo-programados">
          <h2 id="titulo-programados" className={estilos.programadosTitulo}>
            <Icono nombre="calendario" />
            Envíos automáticos activos
          </h2>
          <ul className={estilos.listaProgramados}>
            {programados.map((p) => (
              <li key={p.id} className={estilos.programado}>
                <span>
                  <strong>{ETIQUETA_FRECUENCIA[p.frecuencia]}</strong> ·{' '}
                  {ETIQUETA_FORMATO[p.formato]} · por {ETIQUETA_CANAL[p.canal]} →{' '}
                  {p.destinatarios.join(', ')}
                  <span className={estilos.proxima}>
                    {' '}
                    · próximo: {fechaHoraLima(p.proxima_ejecucion)}
                  </span>
                </span>
                <button
                  type="button"
                  className={estilos.quitar}
                  aria-label={`Cancelar el envío ${ETIQUETA_FRECUENCIA[p.frecuencia].toLowerCase()} a ${p.destinatarios.join(', ')}`}
                  onClick={() => void cancelarProgramado(p)}
                >
                  <Icono nombre="cerrar" tamano={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {puedeProgramar ? (
        <DialogoProgramar
          empresaId={empresaId}
          abierto={dialogoAbierto}
          onCerrar={() => {
            setDialogoAbierto(false);
          }}
          onGuardado={() => {
            setDialogoAbierto(false);
            setAviso('Se activó el envío automático.');
            void cargarProgramados();
          }}
        />
      ) : null}

      <Pestanas
        etiqueta="Tipo de reporte"
        onCambio={(id) => {
          setVisitadas((v) => new Set(v).add(id));
        }}
        pestanas={[
          {
            id: 'cumplimiento',
            etiqueta: 'Cumplimiento',
            contenido: (
              <div className={estilos.panel}>
                {reporte === null && error === null ? (
                  <Cargando texto="Cargando el reporte…">
                    <Silueta forma="bloque" alto={56} />
                    <Silueta lineas={3} />
                  </Cargando>
                ) : null}
                {reporte !== null ? (
                  <Reporte
                    reporte={reporte}
                    // RN-NOT-07 (T-79 #434): AE y SA, con automatizacion.gestionar (P-180 #443, punto 2).
                    puedeRecordar={perfil.permisos.includes('automatizacion.gestionar')}
                  />
                ) : null}
              </div>
            ),
          },
          {
            id: 'cursos',
            etiqueta: 'Por curso',
            contenido: visitadas.has('cursos') ? (
              soloCantidades && reporte.privacidad ? (
                <TablaPrivacidad datos={reporte.privacidad} />
              ) : (
                <PorCurso empresaId={empresaId} />
              )
            ) : null,
          },
          {
            id: 'certificados',
            etiqueta: 'Certificados y vencimientos',
            contenido: visitadas.has('certificados') ? (
              <CertificadosYVencimientos empresaId={empresaId} />
            ) : null,
          },
        ]}
      />
    </div>
  );
}

function AvisoExportacion({ estado }: { estado: EstadoExportacion | null }) {
  const tx = useTexto();
  let contenido: React.ReactNode = null;
  let tono: 'info' | 'exito' | 'error' = 'info';
  if (estado !== null) {
    const e = estado.exportacion;
    if (estado.error !== null) {
      tono = 'error';
      contenido = estado.error;
    } else if (e === null || e.estado === 'pendiente' || e.estado === 'procesando') {
      contenido = 'Preparando el Excel del reporte…';
    } else if (e.estado === 'lista' && e.url !== null) {
      tono = 'exito';
      contenido = (
        <>
          Tu Excel está listo ({numero(e.filas)}
          {tx(' trabajadores). El enlace vence en 24 horas.')}{' '}
          <a href={e.url} download={e.archivo ?? undefined}>
            Descargar {e.archivo}
          </a>
        </>
      );
    } else {
      tono = 'error';
      contenido = 'No pudimos preparar el archivo. Vuelve a exportar.';
    }
  }
  return (
    <div aria-live="polite">
      {contenido !== null ? <Alerta tono={tono}>{contenido}</Alerta> : null}
    </div>
  );
}

// ── Programar envío (RN-REP-02, P-102 #200) ─────────────────────────────────

function DialogoProgramar({
  empresaId,
  abierto,
  onCerrar,
  onGuardado,
}: {
  empresaId: string | null;
  abierto: boolean;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const tx = useTexto();
  const id = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const [frecuencia, setFrecuencia] = useState<Frecuencia>('semanal');
  const [formato, setFormato] = useState<Formato>('pdf');
  const [canal, setCanal] = useState<Canal>('correo');
  const [destinatarios, setDestinatarios] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    const d = dialogo.current;
    if (d === null) return;
    if (abierto && !d.open) {
      setError(null);
      setDestinatarios('');
      d.showModal();
    } else if (!abierto && d.open) {
      d.close();
    }
  }, [abierto]);

  async function guardar(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await crearProgramado({
        frecuencia,
        formato,
        canal,
        destinatarios: destinatarios
          .split(/[\s,;]+/)
          .map((d) => d.trim())
          .filter((d) => d !== ''),
        ...(empresaId === null ? {} : { empresa_id: empresaId }),
      });
      onGuardado();
    } catch (err) {
      setError(
        err instanceof ErrorApi
          ? (err.campos[0]?.mensaje ?? err.message)
          : 'No pudimos programar el envío.',
      );
    } finally {
      setGuardando(false);
    }
  }

  return (
    <dialog
      ref={dialogo}
      className={estilos.dialogo}
      aria-labelledby={`${id}-titulo`}
      onClose={onCerrar}
    >
      <form onSubmit={(e) => void guardar(e)} noValidate>
        <h2 id={`${id}-titulo`}>Programar envío automático</h2>
        <p className={estilos.ayuda}>
          El reporte de avance se generará y enviará solo, sin que tengas que entrar a la
          plataforma. Sale a las 08:00, hora de Lima.
        </p>
        <Opciones
          nombre={`${id}-frecuencia`}
          leyenda="Frecuencia"
          valor={frecuencia}
          opciones={[
            ['semanal', ETIQUETA_FRECUENCIA.semanal],
            ['mensual', ETIQUETA_FRECUENCIA.mensual],
          ]}
          onCambio={setFrecuencia}
        />
        <Opciones
          nombre={`${id}-formato`}
          leyenda="Formato"
          valor={formato}
          opciones={[
            ['pdf', 'PDF'],
            ['excel', 'Excel'],
            ['pdf_excel', 'PDF + Excel'],
          ]}
          onCambio={setFormato}
        />
        <Opciones
          nombre={`${id}-canal`}
          leyenda="Canal"
          valor={canal}
          opciones={[
            ['correo', 'Correo'],
            ['whatsapp', 'WhatsApp'],
          ]}
          onCambio={setCanal}
        />
        <div className={estilos.campo}>
          <label htmlFor={`${id}-destinatarios`}>Destinatarios</label>
          <textarea
            id={`${id}-destinatarios`}
            rows={3}
            value={destinatarios}
            aria-describedby={`${id}-ayuda ${id}-error`}
            aria-invalid={error !== null}
            placeholder={canal === 'correo' ? 'gerencia@empresa.pe' : '987654321'}
            onChange={(e) => {
              setDestinatarios(e.target.value);
            }}
          />
          <span id={`${id}-ayuda`} className={estilos.ayuda}>
            {canal === 'correo'
              ? 'Hasta 10 correos, separados por comas.'
              : tx('Hasta 10 celulares de trabajadores que aceptaron recibir WhatsApp.')}
          </span>
          <span id={`${id}-error`} className={estilos.error} role="alert">
            {error}
          </span>
        </div>
        <div className={estilos.dialogoAcciones}>
          <Boton type="submit" disabled={guardando}>
            Activar envío automático
          </Boton>
          <Boton type="button" variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
        </div>
      </form>
    </dialog>
  );
}

function Opciones<T extends string>({
  nombre,
  leyenda,
  valor,
  opciones,
  onCambio,
}: {
  nombre: string;
  leyenda: string;
  valor: T;
  opciones: [T, string][];
  onCambio: (v: T) => void;
}) {
  return (
    <fieldset className={estilos.opciones}>
      <legend>{leyenda}</legend>
      {opciones.map(([v, etiqueta]) => (
        <label key={v} className={estilos.opcion}>
          <input
            type="radio"
            name={nombre}
            value={v}
            checked={valor === v}
            onChange={() => {
              onCambio(v);
            }}
          />
          {etiqueta}
        </label>
      ))}
    </fieldset>
  );
}

// ── El reporte (P-100, #198) ────────────────────────────────────────────────

const TONO_ESTADO: Record<CodigoEstadoTrabajador, 'exito' | 'advertencia' | 'error'> = {
  al_dia: 'exito',
  atrasado: 'advertencia',
  vencido: 'error',
};

/** «Recordar a todos» va a los atrasados o vencidos de la lista filtrada (P-180 #443, punto 6). */
const REQUIEREN_RECORDATORIO: ReadonlySet<CodigoEstadoTrabajador> = new Set([
  'atrasado',
  'vencido',
]);

function Reporte({
  reporte: r,
  puedeRecordar = false,
}: {
  reporte: ReporteAvance;
  puedeRecordar?: boolean;
}) {
  const i = r.indicadores;
  const tx = useTexto();
  const [recordando, setRecordando] = useState<string | null>(null);
  const [recordatorio, setRecordatorio] = useState<ResultadoRecordatorios | null>(null);
  const [errorRecordatorio, setErrorRecordatorio] = useState<string | null>(null);
  const [sede, setSede] = useState('');
  const [estado, setEstado] = useState<'' | CodigoEstadoTrabajador>('');
  const idSede = useId();
  const idEstado = useId();
  const sedes = useMemo(
    () => [...new Set(r.trabajadores.map((t) => t.sede ?? tx('Sin sede')))].sort(),
    [r.trabajadores, tx],
  );
  const filtrados = r.trabajadores.filter(
    (t) =>
      (sede === '' || (t.sede ?? tx('Sin sede')) === sede) &&
      (estado === '' || t.estado.codigo === estado),
  );
  const atrasados = filtrados.filter((t) => REQUIEREN_RECORDATORIO.has(t.estado.codigo));

  /** RN-NOT-07 (T-79 #434): mensaje fijo, uno al día por trabajador; el canal, RN-NOT-01. */
  async function recordar(ids: string[], clave: string, pregunta: string) {
    setRecordatorio(null);
    setErrorRecordatorio(null);
    if (ids.length === 0) {
      setErrorRecordatorio(tx('No hay trabajadores atrasados o vencidos con estos filtros.'));
      return;
    }
    if (!window.confirm(pregunta)) return;
    setRecordando(clave);
    try {
      setRecordatorio(await enviarRecordatorios(ids));
    } catch (e) {
      setErrorRecordatorio(
        e instanceof ErrorApi ? e.message : 'No pudimos enviar el recordatorio.',
      );
    } finally {
      setRecordando(null);
    }
  }

  // RN-SEG-15: una empresa cliente ve cantidades, sin notas ni estados por persona.
  const soloCantidades = r.privacidad?.nivel === 'cantidades';
  const kpis: { titulo: string; valor: string; nota: string; clase?: string | undefined }[] = [
    {
      titulo: 'Cumplimiento general',
      valor: porcentaje(i.cumplimiento.porcentaje),
      nota: `${numero(i.cumplimiento.cumplen)} de ${numero(i.cumplimiento.asignados)} cursos obligatorios`,
      clase: estilos.kpiDestacado,
    },
    {
      titulo: tx('Trabajadores al día'),
      valor: numero(i.trabajadores.al_dia),
      nota: `de ${numero(i.trabajadores.trabajadores)}`,
    },
    {
      titulo: 'Con cursos vencidos',
      valor: numero(i.con_cursos_vencidos),
      nota: 'requieren acción',
      clase: estilos.kpiPeligro,
    },
    {
      titulo: 'Certificados por vencer',
      valor: numero(i.vencimientos.por_vencer),
      nota: 'próximos 30 días',
      clase: estilos.kpiAdvertencia,
    },
    {
      titulo: 'Horas de capacitación',
      valor: `${numero(i.horas.total)} h`,
      nota:
        i.horas.por_trabajador === null
          ? tx('sin trabajadores activos')
          : tx(`${numero(i.horas.por_trabajador)} h por trabajador`),
    },
    ...(soloCantidades
      ? []
      : [
          {
            titulo: 'Nota promedio',
            valor: nota(i.nota_promedio),
            nota: 'promedio de calificaciones',
          },
        ]),
    {
      titulo: 'Cursos activos',
      valor: numero(i.cursos_activos.total),
      nota: `${numero(i.cursos_activos.obligatorios)} obligatorios`,
    },
    {
      titulo: 'Certificados vigentes',
      valor: numero(i.certificados_vigentes),
      nota: 'verificables por QR',
    },
  ];

  return (
    <>
      <p className={estilos.periodo}>
        {r.empresa ? (
          <>
            <strong>{r.empresa.razon_social}</strong>
            {r.empresa.ruc ? ` · RUC ${r.empresa.ruc}` : null} ·{' '}
          </>
        ) : null}
        Periodo: {fechaLarga(r.periodo.desde)} – {fechaLarga(r.periodo.hasta)} · Emitido:{' '}
        {fechaLarga(r.fecha_corte)}
      </p>
      <section aria-labelledby="titulo-kpis">
        <h2 id="titulo-kpis" className={estilos.oculto}>
          Indicadores clave
        </h2>
        <ul className={estilos.kpis}>
          {kpis.map((k) => (
            <li key={k.titulo} className={`${estilos.kpi} ${k.clase ?? ''}`}>
              <span className={estilos.kpiTitulo}>{tx(k.titulo)}</span>
              <span className={estilos.kpiValor}>{k.valor}</span>
              <span className={estilos.kpiNota}>{tx(k.nota)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className={estilos.paneles}>
        <Tarjeta titulo="Cumplimiento por área">
          <ListaGrupos grupos={r.por_area} ranking={false} />
        </Tarjeta>
        <Tarjeta titulo={tx('Ranking de sedes')}>
          <ListaGrupos grupos={r.por_sede} ranking />
        </Tarjeta>
      </div>

      {r.privacidad ? <TablaPrivacidad datos={r.privacidad} /> : null}
      {soloCantidades ? null : (
        <Tarjeta titulo="Cursos más críticos">
          {r.cursos_criticos.length === 0 ? (
            <p className={estilos.vacio}>Sin cursos obligatorios asignados.</p>
          ) : (
            <div className={`fs-tabla-contenedor ${estilos.tablaDesplazable}`}>
              <table className={`fs-tabla ${estilos.tabla}`}>
                <thead>
                  <tr>
                    <th scope="col">Curso</th>
                    <th scope="col">Inscritos</th>
                    <th scope="col">Cumplimiento</th>
                    <th scope="col">Nota promedio</th>
                  </tr>
                </thead>
                <tbody>
                  {r.cursos_criticos.map((c) => (
                    <tr key={c.curso_id}>
                      <th scope="row">
                        {c.titulo}
                        {c.alto_riesgo ? (
                          <>
                            {' '}
                            <Etiqueta tono="advertencia">Alto riesgo</Etiqueta>
                          </>
                        ) : null}
                      </th>
                      <td data-columna="Inscritos">{numero(c.inscritos)}</td>
                      <td data-columna="Cumplimiento">{porcentaje(c.porcentaje)}</td>
                      <td data-columna="Nota promedio">{nota(c.nota_promedio)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Tarjeta>
      )}

      <Tarjeta titulo={`${tx('Avance por trabajador')} (${numero(r.trabajadores.length)})`}>
        <div className={estilos.filtros}>
          <label htmlFor={idSede}>{tx('Sede')}</label>
          <select
            id={idSede}
            value={sede}
            onChange={(e) => {
              setSede(e.target.value);
            }}
          >
            <option value="">{tx('Todas las sedes')}</option>
            {sedes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          {soloCantidades ? null : (
            <>
              <label htmlFor={idEstado}>Estado</label>
              <select
                id={idEstado}
                value={estado}
                onChange={(e) => {
                  setEstado(e.target.value as '' | CodigoEstadoTrabajador);
                }}
              >
                <option value="">Todos</option>
                <option value="al_dia">Al día</option>
                <option value="atrasado">Atrasado</option>
                <option value="vencido">Vencido</option>
              </select>
            </>
          )}
          {puedeRecordar && !soloCantidades ? (
            <Boton
              variante="secundario"
              className={estilos.recordarTodos}
              cargando={recordando === 'todos'}
              disabled={recordando !== null}
              onClick={() =>
                void recordar(
                  atrasados.map((t) => t.usuario_id),
                  'todos',
                  preguntaRecordatorio(atrasados.length, [
                    ' atrasado o vencido',
                    ' atrasados o vencidos',
                  ]),
                )
              }
            >
              Recordar a todos
            </Boton>
          ) : null}
        </div>
        <div aria-live="polite">
          {recordatorio !== null ? <AvisoRecordatorio resultado={recordatorio} /> : null}
          {errorRecordatorio !== null ? <Alerta tono="error">{errorRecordatorio}</Alerta> : null}
        </div>
        {filtrados.length === 0 ? (
          <p className={estilos.vacio}>{tx('Ningún trabajador con estos filtros.')}</p>
        ) : (
          <div className={`fs-tabla-contenedor ${estilos.tablaDesplazable}`}>
            <table className={`fs-tabla ${estilos.tabla}`}>
              <thead>
                <tr>
                  <th scope="col">{tx('Trabajador')}</th>
                  <th scope="col">{tx('Sede')}</th>
                  <th scope="col">Avance</th>
                  {soloCantidades ? null : (
                    <>
                      <th scope="col">Venc.</th>
                      <th scope="col">Nota</th>
                      <th scope="col">Estado</th>
                    </>
                  )}
                  {puedeRecordar ? (
                    <th scope="col">
                      <span className={estilos.oculto}>Recordar</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((t) => (
                  <tr key={t.usuario_id}>
                    <th scope="row">
                      <span className={estilos.nombre}>{t.nombre}</span>
                      <span className={estilos.cargo}>{t.cargo ?? 'Sin cargo'}</span>
                    </th>
                    <td data-columna={tx('Sede')}>{t.sede ?? tx('Sin sede')}</td>
                    <td data-columna="Avance">
                      {t.avance.cumplen}/{t.avance.asignados} · {porcentaje(t.avance.porcentaje)}
                    </td>
                    {soloCantidades ? null : (
                      <>
                        <td data-columna="Venc.">{t.por_vencer}</td>
                        <td data-columna="Nota">{nota(t.nota_promedio)}</td>
                        <td data-columna="Estado">
                          <Etiqueta tono={TONO_ESTADO[t.estado.codigo]}>
                            {t.estado.etiqueta}
                          </Etiqueta>
                        </td>
                      </>
                    )}
                    {puedeRecordar ? (
                      <td>
                        <button
                          type="button"
                          className={estilos.recordarUno}
                          title={`Enviar recordatorio a ${t.nombre}`}
                          aria-label={`Enviar recordatorio a ${t.nombre}`}
                          disabled={recordando !== null}
                          onClick={() =>
                            void recordar(
                              [t.usuario_id],
                              t.usuario_id,
                              `¿Enviar un recordatorio a ${t.nombre}? Le recordará completar sus cursos pendientes.`,
                            )
                          }
                        >
                          <Icono nombre="comunidades" tamano={16} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
    </>
  );
}

function ListaGrupos({ grupos, ranking }: { grupos: GrupoReporte[]; ranking: boolean }) {
  const deSalud = useMarca().tipo === 'iafas';
  const tx = useTexto();
  if (grupos.length === 0)
    return <p className={estilos.vacio}>Sin cursos obligatorios asignados.</p>;
  return (
    <ol className={estilos.lista}>
      {grupos.map((g, n) => (
        <li key={`${g.empresa_id ?? ''}-${g.id ?? 'sin'}`} className={estilos.fila}>
          {ranking ? (
            <span className={estilos.puesto} aria-hidden="true">
              {n + 1}
            </span>
          ) : null}
          <div className={estilos.detalle}>
            <div className={estilos.encabezadoFila}>
              <span className={estilos.nombre}>{g.nombre}</span>
              <span className={estilos.cifra}>{porcentaje(g.porcentaje)}</span>
            </div>
            <BarraProgreso
              valor={g.porcentaje ?? 0}
              etiqueta={`Cumplimiento de ${g.nombre}`}
              mostrarValor={false}
            />
            <span className={estilos.cargo}>
              {numero(g.trabajadores)}
              {tx(' trabajadores · ')}
              {numero(g.vencidos)} vencidos
              {g.nota_promedio === null && deSalud ? null : <> · nota {nota(g.nota_promedio)}</>}
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
