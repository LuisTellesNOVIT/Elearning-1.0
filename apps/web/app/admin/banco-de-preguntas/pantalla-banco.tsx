'use client';
/**
 * Portal de administración › Banco de preguntas (HU-A04, #68; prototipo «NOVIT Learning», Admin
 * corporativo → Banco de preguntas). Un banco por curso (RN-BAN-01): a la izquierda los bancos con
 * su número de preguntas y si los usa la evaluación final; a la derecha las preguntas del banco
 * elegido con filtros, el aviso del sorteo (RN-BAN-07), el formulario y la importación desde Excel.
 *
 * «+ Nuevo banco» del prototipo no se construye: el banco se crea con el curso (#159, punto 4).
 */
import type { DificultadPregunta, TipoPregunta } from '@novit/reglas';
import { Alerta, Boton, Cargando, Silueta, Vacio } from '@novit/ui';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import { AVISO_CATALOGO_GLOBAL, useRutasEditor } from '../cursos/rutas-editor';
import { type Banco, DIFICULTADES, ErrorApi, pedir, type Pregunta, TIPOS } from './api';
import estilos from './banco.module.css';
import { FormularioPregunta } from './formulario-pregunta';
import { ImportarBanco } from './importar-banco';
import { useMarca, useTexto } from '../../../components/marca';

export function PantallaBanco() {
  return (
    <PortalConSesion portal="admin" titulo="Banco de preguntas">
      {() => <ContenidoBanco />}
    </PortalConSesion>
  );
}

type Panel = { tipo: 'nueva' } | { tipo: 'editar'; pregunta: Pregunta } | { tipo: 'importar' };

const usadoEn = (b: Banco) =>
  b.evaluaciones === 0
    ? 'sin evaluación'
    : `usado en ${b.evaluaciones === 1 ? '1 evaluación' : `${b.evaluaciones} evaluaciones`}`;

/**
 * Contenido del banco. En Consola › Catálogo global (HU-S02, #91) muestra solo los bancos de los
 * cursos generales, abre el del curso elegido y advierte que el cambio aplica a todas las empresas
 * (RN-CUR-05, P-139 #260).
 */
export function ContenidoBanco({ cursoInicial = null }: { cursoInicial?: string | null }) {
  const tx = useTexto();
  const deSalud = useMarca().tipo === 'iafas';
  const rutas = useRutasEditor();
  const [bancos, setBancos] = useState<Banco[] | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);

  const { catalogoGlobal } = rutas;
  const aplicar = useCallback(
    (todos: Banco[]) => {
      const lista = catalogoGlobal ? todos.filter((b) => b.empresa_id === null) : todos;
      setBancos(lista);
      setElegido((actual) => {
        if (actual !== null && lista.some((b) => b.id === actual)) return actual;
        const delCurso = lista.find((b) => b.curso.id === cursoInicial);
        return delCurso?.id ?? lista[0]?.id ?? null;
      });
    },
    [catalogoGlobal, cursoInicial],
  );

  const fallo = (e: unknown) => {
    setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar los bancos.');
  };

  useEffect(() => {
    let vigente = true;
    pedir<Banco[]>('/bancos')
      .then((lista) => {
        if (vigente) aplicar(lista);
      })
      .catch((e: unknown) => {
        if (vigente) fallo(e);
      });
    return () => {
      vigente = false;
    };
  }, [aplicar]);

  const cargarBancos = async () => {
    try {
      aplicar(await pedir<Banco[]>('/bancos'));
    } catch (e) {
      fallo(e);
    }
  };

  const banco = bancos?.find((b) => b.id === elegido) ?? null;

  return (
    <div className={estilos.pantalla}>
      <div className={estilos.cabecera}>
        <p className={estilos.introduccion}>
          Cada curso tiene su <b>banco de preguntas</b>. La evaluación final del curso{' '}
          <b>sortea al azar</b>
          {tx(
            ' una cantidad de preguntas de su banco, así cada trabajador recibe un examen distinto. Corregir una pregunta aquí la corrige en todas las evaluaciones que usan el banco.',
          )}
        </p>
        {banco !== null ? (
          <div className={estilos.acciones}>
            <Boton
              variante="secundario"
              onClick={() => {
                setAviso(null);
                setPanel({ tipo: 'importar' });
              }}
            >
              ⬆ Importar desde Excel
            </Boton>
            <Boton
              onClick={() => {
                setAviso(null);
                setPanel(panel?.tipo === 'nueva' ? null : { tipo: 'nueva' });
              }}
            >
              + Nueva pregunta
            </Boton>
          </div>
        ) : null}
      </div>

      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}
      {bancos === null && error === null ? (
        <Cargando texto="Cargando bancos…">
          <Silueta forma="tarjeta" alto={180} />
        </Cargando>
      ) : null}
      {bancos !== null && bancos.length === 0 ? (
        <Vacio
          icono="banco"
          texto={
            catalogoGlobal
              ? 'Aún no hay bancos del catálogo general. Cada curso tiene su banco: se crea al crear el curso.'
              : deSalud
                ? 'Aquí salen los bancos de los cursos que crea tu plan, y aún no creas ninguno. Los de los cursos de la Escuela de Salud los administra NOVIT.'
                : tx(
                    'Aún no hay bancos. Cada curso de tu empresa tiene su banco: se crea al crear el curso.',
                  )
          }
        />
      ) : null}

      {bancos !== null && bancos.length > 0 ? (
        <div className={estilos.columnas}>
          <nav className={estilos.bancos} aria-label="Bancos por curso">
            <h2 className={estilos.rotulo}>BANCOS POR CURSO</h2>
            <ul className={estilos.listaBancos}>
              {bancos.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    className={b.id === elegido ? estilos.bancoActivo : estilos.banco}
                    aria-current={b.id === elegido ? 'true' : undefined}
                    onClick={() => {
                      setElegido(b.id);
                      setPanel(null);
                      setAviso(null);
                    }}
                  >
                    <span className={estilos.bancoNombre}>{b.nombre}</span>
                    <span className={estilos.bancoDetalle}>
                      {b.preguntas} preguntas · {usadoEn(b)}
                    </span>
                    {b.aviso?.suficiente === false ? (
                      <span className={estilos.bancoFalta}>⚠ Faltan preguntas para el sorteo</span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {banco !== null ? (
            <DetalleBanco
              key={banco.id}
              banco={banco}
              panel={panel}
              aviso={aviso}
              setPanel={setPanel}
              alCambiar={(mensaje) => {
                setPanel(null);
                setAviso(
                  mensaje !== null && catalogoGlobal
                    ? `${mensaje} ${AVISO_CATALOGO_GLOBAL}`
                    : mensaje,
                );
                void cargarBancos();
              }}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function DetalleBanco({
  banco,
  panel,
  aviso,
  setPanel,
  alCambiar,
}: {
  banco: Banco;
  panel: Panel | null;
  aviso: string | null;
  setPanel: (p: Panel | null) => void;
  alCambiar: (mensaje: string | null) => void;
}) {
  const [tipo, setTipo] = useState<TipoPregunta | 'todas'>('todas');
  const [dificultad, setDificultad] = useState<DificultadPregunta | 'todas'>('todas');
  const [q, setQ] = useState('');
  const [preguntas, setPreguntas] = useState<Pregunta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [porEliminar, setPorEliminar] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const rutas = useRutasEditor();

  useEffect(() => {
    let vigente = true;
    const parametros = new URLSearchParams();
    if (tipo !== 'todas') parametros.set('tipo', tipo);
    if (dificultad !== 'todas') parametros.set('dificultad', dificultad);
    if (q.trim() !== '') parametros.set('q', q.trim());
    const temporizador = setTimeout(() => {
      pedir<{ datos: Pregunta[] }>(`/bancos/${banco.id}/preguntas?${parametros.toString()}`)
        .then((r) => {
          if (vigente) {
            setPreguntas(r.datos);
            setError(null);
          }
        })
        .catch((e: unknown) => {
          if (vigente) {
            setError(e instanceof ErrorApi ? e.message : 'No pudimos cargar las preguntas.');
          }
        });
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(temporizador);
    };
  }, [banco.id, tipo, dificultad, q, recarga, banco.preguntas]);

  async function eliminar(id: string) {
    try {
      await pedir(`/preguntas/${id}`, { method: 'DELETE' });
      setPorEliminar(null);
      setAbierta(null);
      alCambiar('Pregunta eliminada. Los intentos ya rendidos no cambian.');
      setRecarga((n) => n + 1);
    } catch (e) {
      setError(e instanceof ErrorApi ? e.message : 'No pudimos eliminar la pregunta.');
    }
  }

  const chips: { valor: TipoPregunta | 'todas'; etiqueta: string; n: number }[] = [
    { valor: 'todas', etiqueta: 'Todas', n: banco.preguntas },
    ...(Object.keys(TIPOS) as TipoPregunta[]).map((t) => ({
      valor: t,
      etiqueta: TIPOS[t],
      n: banco.por_tipo[t],
    })),
  ];

  return (
    <section className={estilos.detalle} aria-labelledby="banco-titulo">
      <div className={estilos.resumen}>
        <div className={estilos.resumenTitulo}>
          <h2 id="banco-titulo" className={estilos.nombreBanco}>
            {banco.nombre}
          </h2>
          <span className={estilos.curso}>Curso: {banco.curso.titulo}</span>
        </div>
        <p className={estilos.conteos}>
          <span>
            <b>{banco.preguntas}</b> preguntas
          </span>
          <span>{banco.por_tipo.unica} opción única</span>
          <span>{banco.por_tipo.multiple} opción múltiple</span>
          <span>{banco.por_tipo.verdadero_falso} verdadero / falso</span>
        </p>
        {banco.aviso?.suficiente === true ? (
          <p className={estilos.sorteoOk}>🎲 {banco.aviso.mensaje}, en orden aleatorio.</p>
        ) : null}
        {banco.aviso?.suficiente === false ? (
          <p className={estilos.sorteoFalta} role="alert">
            ⚠ {banco.aviso.mensaje} Agrega {(banco.cantidad_sorteo ?? 0) - banco.preguntas} más o
            baja la cantidad del sorteo.
          </p>
        ) : null}
        <p className={estilos.usado}>
          {banco.evaluaciones > 0
            ? `Usado en: Evaluación final · ${banco.curso.titulo}`
            : 'Aún no hay una evaluación final que use este banco.'}{' '}
          <Link className={estilos.enlaceEvaluacion} href={rutas.evaluacion(banco.curso.id)}>
            Configurar evaluación →
          </Link>
        </p>
      </div>

      {aviso !== null ? <Alerta tono="exito">{aviso}</Alerta> : null}
      {error !== null ? (
        <Alerta tono="error" role="alert">
          {error}
        </Alerta>
      ) : null}

      {rutas.catalogoGlobal && (panel !== null || porEliminar !== null) ? (
        <Alerta tono="advertencia" titulo="Curso del catálogo general">
          {AVISO_CATALOGO_GLOBAL}
        </Alerta>
      ) : null}
      {panel?.tipo === 'importar' ? (
        <ImportarBanco
          bancoId={banco.id}
          bancoNombre={banco.nombre}
          alCerrar={() => {
            setPanel(null);
          }}
          alImportar={(mensaje) => {
            alCambiar(mensaje);
            setRecarga((n) => n + 1);
          }}
        />
      ) : null}
      {panel?.tipo === 'nueva' || panel?.tipo === 'editar' ? (
        <FormularioPregunta
          key={panel.tipo === 'editar' ? panel.pregunta.id : 'nueva'}
          bancoId={banco.id}
          bancoNombre={banco.nombre}
          pregunta={panel.tipo === 'editar' ? panel.pregunta : null}
          alCancelar={() => {
            setPanel(null);
          }}
          alGuardar={(p) => {
            setAbierta(p.id);
            alCambiar(panel.tipo === 'editar' ? 'Pregunta actualizada.' : 'Pregunta guardada.');
            setRecarga((n) => n + 1);
          }}
        />
      ) : null}

      <div className={estilos.filtros}>
        <div role="group" aria-label="Filtrar por tipo" className={estilos.chips}>
          {chips.map((c) => (
            <button
              key={c.valor}
              type="button"
              aria-pressed={tipo === c.valor}
              className={tipo === c.valor ? estilos.chipActivo : estilos.chip}
              onClick={() => {
                setTipo(c.valor);
              }}
            >
              {c.etiqueta} · {c.n}
            </button>
          ))}
        </div>
        <select
          className={`fs-campo__control ${estilos.filtroDificultad}`}
          aria-label="Filtrar por dificultad"
          value={dificultad}
          onChange={(e) => {
            setDificultad(e.target.value as DificultadPregunta | 'todas');
          }}
        >
          <option value="todas">Toda dificultad</option>
          {Object.entries(DIFICULTADES).map(([valor, etiqueta]) => (
            <option key={valor} value={valor}>
              {etiqueta}
            </option>
          ))}
        </select>
        <input
          type="search"
          className={`fs-campo__control ${estilos.buscador}`}
          placeholder="Buscar en el banco…"
          aria-label="Buscar pregunta"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
          }}
        />
      </div>

      {preguntas !== null && preguntas.length === 0 ? (
        <p className={estilos.vacio}>No hay preguntas con esos filtros.</p>
      ) : null}
      <ul className={estilos.preguntas} aria-label="Preguntas del banco">
        {(preguntas ?? []).map((p) => {
          const abiertaEsta = abierta === p.id;
          return (
            <li key={p.id} className={estilos.pregunta}>
              <button
                type="button"
                className={estilos.preguntaCabecera}
                aria-expanded={abiertaEsta}
                onClick={() => {
                  setAbierta(abiertaEsta ? null : p.id);
                  setPorEliminar(null);
                }}
              >
                <span aria-hidden="true" className={estilos.chevron}>
                  {abiertaEsta ? '▾' : '▸'}
                </span>
                <span className={estilos.preguntaTexto}>
                  <span>{p.enunciado}</span>
                  <span className={estilos.preguntaDificultad}>
                    Dificultad {DIFICULTADES[p.dificultad]}
                  </span>
                </span>
                <span className={estilos.preguntaTipo}>{TIPOS[p.tipo]}</span>
              </button>
              {abiertaEsta ? (
                <div className={estilos.preguntaDetalle}>
                  <ul className={estilos.listaAlternativas}>
                    {p.alternativas.map((a) => (
                      <li key={a.letra} className={a.es_correcta ? estilos.correcta : undefined}>
                        <b>{a.letra})</b> {a.texto}
                        {a.es_correcta ? (
                          <span className={estilos.etiquetaCorrecta}>✓ Correcta</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {p.retroalimentacion !== null ? (
                    <p className={estilos.retro}>💡 {p.retroalimentacion}</p>
                  ) : null}
                  {porEliminar === p.id ? (
                    <div className={estilos.confirmar} role="alert">
                      <span>¿Eliminar esta pregunta? Los intentos ya rendidos no cambian.</span>
                      <div className={estilos.acciones}>
                        <Boton
                          variante="secundario"
                          onClick={() => {
                            setPorEliminar(null);
                          }}
                        >
                          No, volver
                        </Boton>
                        <Boton
                          variante="peligro"
                          onClick={() => {
                            void eliminar(p.id);
                          }}
                        >
                          Sí, eliminar
                        </Boton>
                      </div>
                    </div>
                  ) : (
                    <div className={estilos.acciones}>
                      <Boton
                        variante="secundario"
                        onClick={() => {
                          setPanel({ tipo: 'editar', pregunta: p });
                        }}
                      >
                        Editar
                      </Boton>
                      <Boton
                        variante="texto"
                        onClick={() => {
                          setPorEliminar(p.id);
                        }}
                      >
                        Eliminar
                      </Boton>
                    </div>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
