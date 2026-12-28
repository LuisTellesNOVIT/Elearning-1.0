'use client';
/**
 * Portal de administración › Calificaciones (HU-A06, #72). Dashboard de notas de la empresa:
 * indicadores, distribución, aprobación por curso y por sede (clic para filtrar), filtros, vista
 * por trabajador o detalle, y exportaciones a Excel (todo) y CSV (lo filtrado). RN-CER-07, RN-CER-08
 * y RN-CER-09, con las propuestas de P-96 (#194), P-97 (#195) y P-107 (#205). Solo lectura: el
 * intento extra se da en «Matriculados» del curso (HU-T06; propuesta de P-82, #160).
 */
import { Alerta, Avatar, Boton, Cargando, Etiqueta, Silueta } from '@novit/ui';
import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { type Perfil, PortalConSesion } from '../../../components/portal-con-sesion';
import {
  ErrorApi,
  type Exportacion,
  exportar,
  type FilaCalificacion,
  type Filtros,
  type GrupoAprobacion,
  type Lista,
  listarDetalle,
  listarTrabajadores,
  obtenerExportacion,
  obtenerResumen,
  type Resumen,
  type TrabajadorCalificaciones,
} from './api';
import { AvisoPrivacidad } from '../comun/aviso-privacidad';
import estilos from './calificaciones.module.css';
import { useMarca, useTexto } from '../../../components/marca';

/**
 * `empresaId`: la empresa que abre la consola de clientes (T-70 #411, decisión de #45 y P-99 #197);
 * el resumen, la lista y las exportaciones van con `empresa_id` y la API valida el alcance. null en
 * el portal admin.
 */
export function PantallaCalificaciones({
  busquedaInicial = '',
  empresaId = null,
  encabezado = null,
}: {
  busquedaInicial?: string;
  empresaId?: string | null;
  /** Encabezado de la consola (volver al cliente y su razón social). */
  encabezado?: ReactNode;
}) {
  return (
    <PortalConSesion portal={empresaId === null ? 'admin' : 'consola'} titulo="Calificaciones">
      {(perfil) => (
        <ContenidoCalificaciones
          perfil={perfil}
          busquedaInicial={busquedaInicial}
          empresaId={empresaId}
          encabezado={encabezado}
        />
      )}
    </PortalConSesion>
  );
}

type Tono = 'exito' | 'advertencia' | 'error' | 'info' | 'neutro';

const TONO: Record<string, Tono> = {
  aprobado: 'exito',
  desaprobado: 'error',
  vencido: 'error',
  por_vencer: 'advertencia',
  en_curso: 'info',
  no_iniciado: 'neutro',
};

const SIN_FILTROS: Filtros = { q: '', curso_id: '', sede_id: '', estado: 'todos' };

const nota = (n: number | null) => (n === null ? '—' : n.toFixed(1));

/** dd/mm/aaaa de una fecha (día) de la API. */
function fecha(iso: string | null): string {
  if (iso === null) return '—';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
}

const porcentaje = (p: number | null) => (p === null ? '—' : `${p}%`);

function claseNota(f: { nota_final: number | null; nota_minima: number }): string {
  if (f.nota_final === null) return estilos.notaVacia ?? '';
  return (f.nota_final >= f.nota_minima ? estilos.notaAprobada : estilos.notaDesaprobada) ?? '';
}

type Vista = 'trabajador' | 'detalle';

interface EstadoExportacion {
  tipo: Exportacion['tipo'];
  exportacion: Exportacion | null;
  error: string | null;
}

function ContenidoCalificaciones({
  perfil,
  busquedaInicial,
  empresaId,
  encabezado,
}: {
  perfil: Perfil;
  busquedaInicial: string;
  empresaId: string | null;
  encabezado: ReactNode;
}) {
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  const puedeExportar = perfil.permisos.includes('calificacion.exportar');
  // «Matriculados» del curso es del portal admin: la consola no enlaza ahí.
  const puedeMatricular = empresaId === null && perfil.permisos.includes('matricula.gestionar');
  const [filtros, setFiltros] = useState<Filtros>({ ...SIN_FILTROS, q: busquedaInicial });
  const [vista, setVista] = useState<Vista>('trabajador');
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [trabajadores, setTrabajadores] = useState<Lista<TrabajadorCalificaciones> | null>(null);
  const [detalle, setDetalle] = useState<Lista<FilaCalificacion> | null>(null);
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [exportacion, setExportacion] = useState<EstadoExportacion | null>(null);
  const consulta = useRef(0);

  const cargar = useCallback(
    async (f: Filtros, v: Vista) => {
      const n = ++consulta.current;
      try {
        const [r, lista] = await Promise.all([
          obtenerResumen(f, empresaId),
          v === 'trabajador' ? listarTrabajadores(f, 1, empresaId) : listarDetalle(f, 1, empresaId),
        ]);
        if (n !== consulta.current) return;
        setResumen(r);
        if (v === 'trabajador') setTrabajadores(lista as Lista<TrabajadorCalificaciones>);
        else setDetalle(lista as Lista<FilaCalificacion>);
        setError(null);
      } catch (e) {
        if (n !== consulta.current) return;
        setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar las calificaciones.');
      }
    },
    [empresaId],
  );

  useEffect(() => {
    const t = window.setTimeout(() => void cargar(filtros, vista), filtros.q ? 300 : 0);
    return () => {
      window.clearTimeout(t);
    };
  }, [cargar, filtros, vista]);

  const cambiar = (cambio: Partial<Filtros>) => {
    setFiltros((f) => ({ ...f, ...cambio }));
  };

  async function verMas() {
    setCargandoMas(true);
    try {
      if (vista === 'trabajador' && trabajadores) {
        const sig = await listarTrabajadores(filtros, trabajadores.page + 1, empresaId);
        setTrabajadores({ ...sig, datos: [...trabajadores.datos, ...sig.datos] });
      } else if (vista === 'detalle' && detalle) {
        const sig = await listarDetalle(filtros, detalle.page + 1, empresaId);
        setDetalle({ ...sig, datos: [...detalle.datos, ...sig.datos] });
      }
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar más calificaciones.');
    } finally {
      setCargandoMas(false);
    }
  }

  async function pedirExportacion(tipo: Exportacion['tipo']) {
    setExportacion({ tipo, exportacion: null, error: null });
    try {
      let actual = await exportar(
        tipo,
        tipo === 'calificaciones_csv' ? filtros : null,
        crypto.randomUUID(),
        empresaId,
      );
      setExportacion({ tipo, exportacion: actual, error: null });
      // RN-CER-09: si va por correo, no hace falta esperar en la pantalla.
      if (actual.por_correo) return;
      for (
        let i = 0;
        i < 60 && (actual.estado === 'pendiente' || actual.estado === 'procesando');
        i++
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        actual = await obtenerExportacion(actual.id);
        setExportacion({ tipo, exportacion: actual, error: null });
      }
    } catch (e) {
      setExportacion({
        tipo,
        exportacion: null,
        error: e instanceof ErrorApi ? e.message : 'No pudimos preparar el archivo.',
      });
    }
  }

  const lista = vista === 'trabajador' ? trabajadores : detalle;
  const vacio = lista !== null && lista.total === 0;
  const filasFiltradas = resumen?.filas_filtradas ?? 0;

  return (
    <div className={estilos.pantalla}>
      {encabezado}
      <div className={estilos.cabecera}>
        <p className={estilos.intro}>
          {empresaId === null
            ? tx('Notas de todos tus trabajadores en todos los cursos.')
            : tx('Notas de todos los trabajadores de la empresa en todos los cursos.')}{' '}
          La nota final es la de la <strong>evaluación final</strong> (0–20, aprueba con 14) y el
          certificado vence al año.
        </p>
        {puedeExportar ? (
          <Boton
            className={estilos.exportarExcel}
            disabled={exportacion?.exportacion === null && exportacion.error === null}
            onClick={() => void pedirExportacion('calificaciones_xlsx')}
          >
            ⬇ Exportar Excel · todas las calificaciones ({resumen?.filas_total ?? 0})
          </Boton>
        ) : null}
      </div>

      <AvisoExportacion estado={exportacion} />
      {error ? <Alerta tono="error">{error}</Alerta> : null}

      {/* #343: si la primera carga falla, queda solo la alerta, sin «Cargando…» sin fin. */}
      {!resumen && !error ? (
        <Cargando texto="Cargando calificaciones…">
          <Silueta forma="bloque" alto={56} />
          <Silueta lineas={3} />
        </Cargando>
      ) : !resumen ? null : (
        <>
          <Indicadores resumen={resumen} />
          <div className={estilos.graficos}>
            <Distribucion resumen={resumen} />
            <AprobacionPor
              titulo="Aprobación por curso"
              ayuda="Haz clic en un curso para filtrar"
              grupos={resumen.por_curso}
              elegido={filtros.curso_id}
              alElegir={(id) => {
                cambiar({ curso_id: filtros.curso_id === id ? '' : id });
              }}
            />
            <AprobacionPor
              titulo={tx('Aprobación por sede')}
              ayuda={tx('Haz clic en una sede para filtrar')}
              grupos={resumen.por_sede}
              elegido={filtros.sede_id}
              alElegir={(id) => {
                cambiar({ sede_id: filtros.sede_id === id ? '' : id });
              }}
            />
          </div>

          <AvisoPrivacidad activo={empresaId === null} />
          <section className={estilos.tarjeta} aria-label="Calificaciones">
            <div className={estilos.filtros}>
              <div className={estilos.filaFiltros}>
                <label className={estilos.oculto} htmlFor="buscar-calificacion">
                  Buscar por nombre o DNI
                </label>
                <input
                  id="buscar-calificacion"
                  type="search"
                  className={`fs-campo__control ${estilos.buscar}`}
                  placeholder="🔍 Buscar por nombre o DNI"
                  value={filtros.q}
                  onChange={(e) => {
                    cambiar({ q: e.target.value });
                  }}
                />
                <label className={estilos.oculto} htmlFor="filtro-curso">
                  Curso
                </label>
                <select
                  id="filtro-curso"
                  className={`fs-campo__control ${estilos.seleccion}`}
                  value={filtros.curso_id}
                  onChange={(e) => {
                    cambiar({ curso_id: e.target.value });
                  }}
                >
                  <option value="">Todos los cursos</option>
                  {resumen.por_curso.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
                <label className={estilos.oculto} htmlFor="filtro-sede">
                  {tx('Sede')}
                </label>
                <select
                  id="filtro-sede"
                  className={`fs-campo__control ${estilos.seleccion}`}
                  value={filtros.sede_id}
                  onChange={(e) => {
                    cambiar({ sede_id: e.target.value });
                  }}
                >
                  <option value="">{tx('Todas las sedes')}</option>
                  {resumen.por_sede.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
                <div className={estilos.vistas} role="group" aria-label="Vista">
                  <button
                    type="button"
                    aria-pressed={vista === 'trabajador'}
                    onClick={() => {
                      setVista('trabajador');
                    }}
                  >
                    <span aria-hidden="true">{deSalud ? '👤' : '👷'} </span>
                    {tx('Por trabajador')}
                  </button>
                  <button
                    type="button"
                    aria-pressed={vista === 'detalle'}
                    onClick={() => {
                      setVista('detalle');
                    }}
                  >
                    <span aria-hidden="true">☰ </span>Detalle
                  </button>
                </div>
              </div>
              <div className={estilos.chips} role="group" aria-label="Estado">
                {resumen.estados.map((e) => (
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
                {resumen.hay_filtros ? (
                  <>
                    <button
                      type="button"
                      className={estilos.enlaceBoton}
                      onClick={() => {
                        setFiltros(SIN_FILTROS);
                      }}
                    >
                      Limpiar filtros
                    </button>
                    {puedeExportar ? (
                      <button
                        type="button"
                        className={`${estilos.enlaceBoton} ${estilos.exportarCsv}`}
                        disabled={filasFiltradas === 0}
                        onClick={() => void pedirExportacion('calificaciones_csv')}
                      >
                        ⬇ Exportar solo lo filtrado ({filasFiltradas})
                      </button>
                    ) : null}
                  </>
                ) : null}
              </div>
            </div>

            {vacio ? (
              <p className={estilos.vacio}>No hay calificaciones con esos filtros.</p>
            ) : vista === 'trabajador' && trabajadores ? (
              <VistaTrabajadores
                lista={trabajadores}
                abiertos={abiertos}
                setAbiertos={setAbiertos}
                puedeMatricular={puedeMatricular}
              />
            ) : vista === 'detalle' && detalle ? (
              <VistaDetalle lista={detalle} puedeMatricular={puedeMatricular} />
            ) : (
              <Cargando texto="Cargando…">
                <Silueta forma="bloque" alto={56} />
                <Silueta lineas={3} />
              </Cargando>
            )}
            {lista && lista.datos.length < lista.total ? (
              <button
                type="button"
                className={estilos.verMas}
                disabled={cargandoMas}
                onClick={() => void verMas()}
              >
                {vista === 'trabajador'
                  ? tx(`Ver más trabajadores (${lista.datos.length} de ${lista.total})`)
                  : `Ver más calificaciones (${lista.datos.length} de ${lista.total})`}
              </button>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}

function AvisoExportacion({ estado }: { estado: EstadoExportacion | null }) {
  // La región existe siempre para que los lectores de pantalla anuncien los cambios.
  let contenido: React.ReactNode = null;
  let tono: 'info' | 'exito' | 'error' = 'info';
  if (estado !== null) {
    const e = estado.exportacion;
    if (estado.error !== null) {
      tono = 'error';
      contenido = estado.error;
    } else if (e === null || e.estado === 'pendiente' || e.estado === 'procesando') {
      contenido =
        e?.por_correo === true
          ? `${e.mensaje ?? 'Te enviaremos el archivo por correo'}. El enlace vence en 24 horas.`
          : `Preparando el archivo${e ? ` con ${e.filas} calificaciones` : ''}…`;
    } else if (e.estado === 'lista' && e.url !== null) {
      tono = 'exito';
      contenido = (
        <>
          Tu archivo está listo ({e.filas} calificaciones).{' '}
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

function Indicadores({ resumen }: { resumen: Resumen }) {
  const i = resumen.indicadores;
  const tarjetas: { titulo: string; valor: string; detalle: string; clase: string | undefined }[] =
    [
      {
        titulo: 'Promedio general',
        valor: i.promedio === null ? '—' : i.promedio.toFixed(1),
        detalle: `de 20 · ${i.evaluaciones} evaluaciones`,
        clase: estilos.kpiPromedio,
      },
      {
        titulo: 'Aprobación',
        valor: porcentaje(i.aprobacion_pct),
        detalle: `${i.aprobados} de ${i.evaluaciones} aprobaron`,
        clase: estilos.kpiAprobacion,
      },
      {
        titulo: 'Desaprobados',
        valor: String(i.desaprobados),
        detalle: 'deben volver a rendir',
        clase: estilos.kpiDesaprobados,
      },
      {
        titulo: 'Recertificación',
        valor: String(i.recertificacion.total),
        detalle: `${i.recertificacion.vencidos} vencidos · ${i.recertificacion.por_vencer} por vencer`,
        clase: estilos.kpiRecertificacion,
      },
      {
        titulo: 'Pendientes',
        valor: String(i.pendientes.total),
        detalle: `${i.pendientes.en_curso} en curso · ${i.pendientes.no_iniciado} sin iniciar`,
        clase: estilos.kpiPendientes,
      },
    ];
  return (
    <ul className={estilos.kpis} aria-label="Indicadores">
      {tarjetas.map((t) => (
        <li key={t.titulo} className={estilos.kpi}>
          <span className={estilos.kpiTitulo}>{t.titulo}</span>
          <strong className={`${estilos.kpiValor} ${t.clase ?? ''}`}>{t.valor}</strong>
          <span className={estilos.kpiDetalle}>{t.detalle}</span>
        </li>
      ))}
    </ul>
  );
}

const COLOR_RANGO = ['rango0', 'rango1', 'rango2', 'rango3'] as const;

function Distribucion({ resumen }: { resumen: Resumen }) {
  const maximo = Math.max(1, ...resumen.distribucion.map((d) => d.cantidad));
  const titulo = useId();
  return (
    <section className={estilos.tarjetaGrafico} aria-labelledby={titulo}>
      <h2 id={titulo} className={estilos.tituloGrafico}>
        Distribución de notas
      </h2>
      <p className={estilos.ayuda}>{resumen.indicadores.evaluaciones} evaluaciones</p>
      <ul className={estilos.barras}>
        {resumen.distribucion.map((d, i) => (
          <li key={d.rango} aria-label={`${d.rango}: ${d.cantidad}`}>
            <span className={estilos.barraValor} aria-hidden="true">
              {d.cantidad}
            </span>
            <span
              aria-hidden="true"
              className={`${estilos.barra} ${estilos[COLOR_RANGO[i] ?? 'rango0'] ?? ''}`}
              style={{ height: `${Math.max(4, Math.round((d.cantidad / maximo) * 110))}px` }}
            />
            <span className={estilos.barraEtiqueta} aria-hidden="true">
              {d.rango}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AprobacionPor({
  titulo,
  ayuda,
  grupos,
  elegido,
  alElegir,
}: {
  titulo: string;
  ayuda: string;
  grupos: GrupoAprobacion[];
  elegido: string;
  alElegir: (id: string) => void;
}) {
  const id = useId();
  return (
    <section className={estilos.tarjetaGrafico} aria-labelledby={id}>
      <h2 id={id} className={estilos.tituloGrafico}>
        {titulo}
      </h2>
      <p className={estilos.ayuda}>{ayuda}</p>
      {grupos.length === 0 ? <p className={estilos.ayuda}>Sin datos.</p> : null}
      {grupos.map((g) => {
        const p = g.aprobacion_pct ?? 0;
        const clase =
          p >= 85 ? estilos.barraAlta : p >= 70 ? estilos.barraMedia : estilos.barraBaja;
        return (
          <button
            key={g.id}
            type="button"
            className={estilos.grupo}
            aria-pressed={elegido === g.id}
            onClick={() => {
              alElegir(g.id);
            }}
          >
            <span className={estilos.grupoTexto}>
              <span className={estilos.grupoNombre}>{g.nombre}</span>
              <span className={estilos.grupoDato}>
                <strong>{porcentaje(g.aprobacion_pct)}</strong> · prom. {nota(g.promedio)}
              </span>
            </span>
            <span className={estilos.pista} aria-hidden="true">
              <span className={`${estilos.relleno} ${clase ?? ''}`} style={{ width: `${p}%` }} />
            </span>
          </button>
        );
      })}
    </section>
  );
}

/** «Ver en Matriculados» para dar el intento extra (HU-T06; propuesta de P-82, #160). */
function EnlaceMatriculados({ fila }: { fila: FilaCalificacion }) {
  return (
    <Link
      className={estilos.enlaceAccion}
      href={`/admin/cursos/${fila.curso.id}/matriculados?q=${encodeURIComponent(fila.usuario.nro_documento)}`}
      aria-label={`Ver a ${fila.usuario.nombre} en Matriculados de ${fila.curso.titulo}`}
    >
      Ver en Matriculados
    </Link>
  );
}

function EstadoFila({
  fila,
  puedeMatricular,
}: {
  fila: FilaCalificacion;
  puedeMatricular: boolean;
}) {
  return (
    <span className={estilos.estadoFila}>
      <Etiqueta tono={TONO[fila.estado.codigo] ?? 'neutro'}>{fila.estado.etiqueta}</Etiqueta>
      {fila.certificado?.revocado ? <span className={estilos.secundario}>Revocado</span> : null}
      {fila.texto_puede_rendir ? (
        <span className={estilos.secundario}>{fila.texto_puede_rendir}</span>
      ) : null}
      {fila.recertificacion ? (
        <span className={estilos.secundario}>
          Recertificación: {fila.recertificacion.estado.etiqueta} ·{' '}
          {fila.recertificacion.avance_pct} %
        </span>
      ) : null}
      {puedeMatricular && fila.estado.codigo === 'desaprobado' ? (
        <EnlaceMatriculados fila={fila} />
      ) : null}
    </span>
  );
}

function VistaTrabajadores({
  lista,
  abiertos,
  setAbiertos,
  puedeMatricular,
}: {
  lista: Lista<TrabajadorCalificaciones>;
  abiertos: ReadonlySet<string>;
  setAbiertos: (s: ReadonlySet<string>) => void;
  puedeMatricular: boolean;
}) {
  const tx = useTexto();
  const alternar = (id: string) => {
    const s = new Set(abiertos);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setAbiertos(s);
  };
  return (
    <>
      <div className={estilos.barraLista}>
        <span>
          {lista.total} {tx(lista.total === 1 ? 'trabajador' : 'trabajadores')} · primero los que
          requieren acción
        </span>
        <span>
          <button
            type="button"
            className={estilos.enlaceBoton}
            onClick={() => {
              setAbiertos(new Set(lista.datos.map((t) => t.usuario.id)));
            }}
          >
            Abrir todos
          </button>{' '}
          ·{' '}
          <button
            type="button"
            className={estilos.enlaceBoton}
            onClick={() => {
              setAbiertos(new Set());
            }}
          >
            Cerrar todos
          </button>
        </span>
      </div>
      <ul className={estilos.trabajadores} aria-label={tx('Trabajadores')}>
        {lista.datos.map((t) => {
          const abierto = abiertos.has(t.usuario.id);
          const panel = `cursos-${t.usuario.id}`;
          const pct =
            t.cursos_total === 0 ? 0 : Math.round((t.cursos_al_dia / t.cursos_total) * 100);
          return (
            <li key={t.usuario.id} className={estilos.trabajador}>
              <button
                type="button"
                className={estilos.filaTrabajador}
                aria-expanded={abierto}
                aria-controls={panel}
                onClick={() => {
                  alternar(t.usuario.id);
                }}
              >
                <span aria-hidden="true" className={estilos.chevron}>
                  {abierto ? '▾' : '▸'}
                </span>
                <span className={estilos.persona}>
                  <Avatar nombre={t.usuario.nombre} />
                  <span className={estilos.personaTexto}>
                    <span className={estilos.nombre}>{t.usuario.nombre}</span>
                    <span className={estilos.secundario}>
                      DNI {t.usuario.nro_documento}
                      {t.usuario.cargo ? ` · ${t.usuario.cargo}` : ''}
                      {t.usuario.sede ? ` · ${t.usuario.sede}` : ''}
                    </span>
                  </span>
                </span>
                <span className={estilos.alDia}>
                  <span className={estilos.secundario}>
                    {t.cursos_al_dia}/{t.cursos_total} cursos al día
                  </span>
                  <span className={estilos.pistaFina} aria-hidden="true">
                    <span className={estilos.rellenoFino} style={{ width: `${pct}%` }} />
                  </span>
                </span>
                <span className={estilos.promedio}>
                  <span
                    className={
                      t.promedio === null
                        ? estilos.notaVacia
                        : t.promedio >= 14
                          ? estilos.notaAprobada
                          : estilos.notaDesaprobada
                    }
                  >
                    {nota(t.promedio)}
                  </span>
                  <span className={estilos.secundario}>promedio</span>
                </span>
                <span>
                  <Etiqueta tono={TONO[t.estado.codigo] ?? 'neutro'}>{t.estado.etiqueta}</Etiqueta>
                </span>
              </button>
              {abierto ? (
                <div id={panel} className={estilos.panel}>
                  <div className={`fs-tabla-contenedor ${estilos.tablaContenedor}`}>
                    <table className={`fs-tabla ${estilos.tabla}`}>
                      <caption className={estilos.oculto}>Cursos de {t.usuario.nombre}</caption>
                      <thead>
                        <tr>
                          <th scope="col">Curso</th>
                          <th scope="col">Nota</th>
                          <th scope="col">Intentos</th>
                          <th scope="col">Estado</th>
                          <th scope="col">Evaluado</th>
                          <th scope="col">Vence</th>
                          <th scope="col">Certificado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.cursos.map((c) => (
                          <tr key={c.matricula_id}>
                            <td data-etiqueta="Curso">
                              {c.curso.titulo}
                              <span className={estilos.secundario}>Avance {c.avance_pct}%</span>
                            </td>
                            <td data-etiqueta="Nota" className={claseNota(c)}>
                              {nota(c.nota_final)}
                            </td>
                            <td data-etiqueta="Intentos">{c.intentos || '—'}</td>
                            <td data-etiqueta="Estado">
                              <EstadoFila fila={c} puedeMatricular={puedeMatricular} />
                            </td>
                            <td data-etiqueta="Evaluado">{fecha(c.fecha_evaluacion)}</td>
                            <td data-etiqueta="Vence">{fecha(c.vence_en)}</td>
                            <td data-etiqueta="Certificado">{c.certificado?.codigo ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function VistaDetalle({
  lista,
  puedeMatricular,
}: {
  lista: Lista<FilaCalificacion>;
  puedeMatricular: boolean;
}) {
  const tx = useTexto();
  return (
    <div className={`fs-tabla-contenedor ${estilos.tablaContenedor}`}>
      <table className={`fs-tabla ${estilos.tablaDetalle}`}>
        <caption className={estilos.oculto}>Calificaciones ({lista.total})</caption>
        <thead>
          <tr>
            <th scope="col">{tx('Trabajador')}</th>
            <th scope="col">{tx('Sede')}</th>
            <th scope="col">Curso</th>
            <th scope="col">Nota</th>
            <th scope="col">Intentos</th>
            <th scope="col">Estado</th>
            <th scope="col">Evaluado</th>
            <th scope="col">Vence</th>
          </tr>
        </thead>
        <tbody>
          {lista.datos.map((f) => (
            <tr key={f.matricula_id}>
              <td data-etiqueta={tx('Trabajador')}>
                <strong>{f.usuario.nombre}</strong>
                <span className={estilos.secundario}>DNI {f.usuario.nro_documento}</span>
              </td>
              <td data-etiqueta={tx('Sede')}>{f.usuario.sede?.nombre ?? '—'}</td>
              <td data-etiqueta="Curso">{f.curso.titulo}</td>
              <td data-etiqueta="Nota" className={claseNota(f)}>
                {nota(f.nota_final)}
              </td>
              <td data-etiqueta="Intentos">{f.intentos || '—'}</td>
              <td data-etiqueta="Estado">
                <EstadoFila fila={f} puedeMatricular={puedeMatricular} />
              </td>
              <td data-etiqueta="Evaluado">{fecha(f.fecha_evaluacion)}</td>
              <td data-etiqueta="Vence">{fecha(f.vence_en)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
