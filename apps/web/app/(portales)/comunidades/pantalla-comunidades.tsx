'use client';
/**
 * Comunidades del trabajador (HU-T09, #87; DF §4.9; RN-COM-01 a RN-COM-10; P-132 #253, P-158 #322).
 * Las comunidades de su empresa de las que es miembro o que modera, con sus 5 tipos de publicación,
 * comentarios de un nivel, «Útil», votos, asistencia, confirmación de lectura, reportes, mejor
 * respuesta, el ranking de 30 días y, para quien modera, la cola de contenido reportado.
 * Pestañas del DF (Todo, Preguntas, Sin responder, Anuncios, Eventos), no las 7 del prototipo.
 * T-107 (#511): el compositor se abre al usarlo, cada tarjeta muestra una sola respuesta y el resto se
 * abre a pedido, y el resumen lateral solo enseña los bloques que tienen contenido.
 */
import {
  ETIQUETA_MOTIVO_REPORTE,
  LIMITES_COMUNIDAD,
  MOTIVOS_REPORTE,
  type MotivoReporte,
  type TipoPublicacion,
} from '@novit/reglas';
import {
  Alerta,
  Avatar,
  Boton,
  Cargando,
  Icono,
  type NombreIcono,
  Pestanas,
  Silueta,
  Vacio,
} from '@novit/ui';
import { type SubmitEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { PortalConSesion } from '../../../components/portal-con-sesion';
import {
  asistir,
  type Comentario,
  comentar,
  type Comunidad,
  confirmarLectura,
  type ContenidoReportado,
  type CursoRelacionable,
  cursosParaPublicar,
  eliminarComentario,
  eliminarPublicacion,
  type Feed,
  fechaEvento,
  isoDesdeLima,
  marcarUtil,
  mejorRespuesta,
  misComunidades,
  type PosicionRanking,
  type Publicacion,
  publicaciones,
  publicar,
  ranking,
  reportar,
  reportesAbiertos,
  resolverReportes,
  subirImagen,
  votar,
} from '../../../lib/comunidades';
import { cuandoFue, miles } from '../../../lib/logros';
import type { Respuesta } from '../../../lib/sesion';
import estilos from './comunidades.module.css';
import { useTexto } from '../../../components/marca';

const ETIQUETA_TIPO: Readonly<Record<TipoPublicacion, { icono: NombreIcono; nombre: string }>> = {
  pregunta: { icono: 'banco', nombre: 'Pregunta' },
  practica: { icono: 'escudo', nombre: 'Buena práctica' },
  encuesta: { icono: 'rendimiento', nombre: 'Encuesta' },
  anuncio: { icono: 'megafono', nombre: 'Anuncio' },
  evento: { icono: 'calendario', nombre: 'Evento' },
};

type Pestana = 'todo' | 'pregunta' | 'sin_responder' | 'anuncio' | 'evento';
const PESTANAS: readonly { id: Pestana; etiqueta: string }[] = [
  { id: 'todo', etiqueta: 'Todo' },
  { id: 'pregunta', etiqueta: 'Preguntas' },
  { id: 'sin_responder', etiqueta: 'Sin responder' },
  { id: 'anuncio', etiqueta: 'Anuncios' },
  { id: 'evento', etiqueta: 'Eventos' },
];

/** Puestos del ranking a la vista antes de «Ver los N» (T-107). */
const PUESTOS_VISIBLES = 3;

const plural = (n: number, uno: string, varios: string) => `${miles(n)} ${n === 1 ? uno : varios}`;

export function PantallaComunidades() {
  return (
    <PortalConSesion portal="trabajador" titulo="Comunidades">
      {() => <Comunidades />}
    </PortalConSesion>
  );
}

function Comunidades() {
  const tx = useTexto();
  const [lista, setLista] = useState<Comunidad[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actual, setActual] = useState<string | null>(null);
  const [destacada, setDestacada] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const recargarLista = useCallback(() => {
    void misComunidades().then((r) => {
      if (!r.ok) {
        setError(r.error.mensaje);
        return;
      }
      setLista(r.datos.datos);
      setActual((previa) => {
        if (previa !== null && r.datos.datos.some((c) => c.id === previa)) return previa;
        // Enlace de la campana: /comunidades?comunidad=…&publicacion=…
        const consulta = new URLSearchParams(window.location.search);
        const pedida = consulta.get('comunidad');
        if (pedida !== null && r.datos.datos.some((c) => c.id === pedida)) {
          setDestacada(consulta.get('publicacion'));
          return pedida;
        }
        return r.datos.datos[0]?.id ?? null;
      });
    });
  }, []);

  useEffect(recargarLista, [recargarLista, version]);

  if (error) return <Alerta tono="error">{error}</Alerta>;
  if (lista === null) {
    return (
      <Cargando texto="Cargando tus comunidades…" className={estilos.carga}>
        <span className={estilos.siluetaChips}>
          {[0, 1, 2].map((i) => (
            <Silueta key={i} forma="bloque" ancho={150} alto={40} />
          ))}
        </span>
        <Silueta forma="tarjeta" alto={120} />
        <Silueta forma="tarjeta" alto={160} />
      </Cargando>
    );
  }

  const comunidad = lista.find((c) => c.id === actual) ?? null;
  const modera = lista.some((c) => c.modero);

  return (
    <div className={estilos.pantalla}>
      {lista.length === 0 ? (
        <Alerta tono="info">
          {tx(
            'Aún no perteneces a ninguna comunidad. Tu empresa te agrega a las de tu sede y tus cursos.',
          )}
        </Alerta>
      ) : (
        <nav aria-label="Tus comunidades" className={estilos.navChips}>
          <ul className={estilos.chips}>
            {lista.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={estilos.chip}
                  aria-pressed={c.id === actual}
                  onClick={() => {
                    setActual(c.id);
                    setDestacada(null);
                  }}
                >
                  <span className={estilos.chipNombre}>{c.nombre}</span>
                  {c.modero && <span className={estilos.chipDato}>Moderas</span>}
                  {c.sin_responder > 0 && (
                    <span className={estilos.chipCuenta} title="Preguntas sin responder">
                      {c.sin_responder}
                      <span className={estilos.oculto}> sin responder</span>
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {modera && (
        <Moderacion
          alCambiar={() => {
            setVersion((v) => v + 1);
          }}
        />
      )}
      {comunidad !== null && (
        <ComunidadActual
          key={comunidad.id}
          comunidad={comunidad}
          destacada={destacada}
          alCambiar={() => {
            setVersion((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}

function ComunidadActual({
  comunidad,
  destacada,
  alCambiar,
}: {
  comunidad: Comunidad;
  destacada: string | null;
  alCambiar: () => void;
}) {
  const [pestana, setPestana] = useState<Pestana>('todo');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [eventos, setEventos] = useState<Publicacion[]>([]);
  const [pendientes, setPendientes] = useState<Publicacion[]>([]);
  const [puestos, setPuestos] = useState<PosicionRanking[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const recargar = useCallback(() => {
    setVersion((v) => v + 1);
    alCambiar();
  }, [alCambiar]);

  useEffect(() => {
    let vigente = true;
    const filtro =
      pestana === 'todo'
        ? {}
        : pestana === 'sin_responder'
          ? { sin_responder: true }
          : { tipo: pestana };
    void Promise.all([
      publicaciones(comunidad.id, filtro),
      publicaciones(comunidad.id, { tipo: 'evento' }),
      publicaciones(comunidad.id, { sin_responder: true }),
      ranking(),
    ]).then(([f, ev, sr, rk]) => {
      if (!vigente) return;
      if (!f.ok) {
        setError(f.error.mensaje);
        return;
      }
      setError(null);
      setFeed(f.datos);
      setEventos(ev.ok ? ev.datos.datos.filter((p) => p.evento && !p.evento.pasado) : []);
      setPendientes(sr.ok ? sr.datos.datos : []);
      setPuestos(rk.ok ? rk.datos.datos : []);
    });
    return () => {
      vigente = false;
    };
  }, [comunidad.id, pestana, version]);

  useEffect(() => {
    if (destacada === null || feed === null) return;
    document.getElementById(`publicacion-${destacada}`)?.scrollIntoView({ block: 'start' });
  }, [destacada, feed]);

  const contenidoFeed =
    error !== null ? (
      <Alerta tono="error">{error}</Alerta>
    ) : feed === null ? (
      <Cargando texto="Cargando publicaciones…" className={estilos.carga}>
        <Silueta forma="tarjeta" alto={160} />
        <Silueta forma="tarjeta" alto={160} />
      </Cargando>
    ) : feed.datos.length === 0 ? (
      <Vacio
        icono="comunidades"
        texto={`No hay publicaciones de este tipo en ${comunidad.nombre}. ¡Sé el primero en publicar!`}
      />
    ) : (
      <ul
        // T-97 (#482): sin publicación destacada, las tarjetas fuera de la pantalla no se dibujan
        // hasta acercarse a ella (comunidades.module.css, `.diferido`).
        className={destacada === null ? `${estilos.feed} ${estilos.diferido}` : estilos.feed}
        aria-label={`Publicaciones de ${comunidad.nombre}`}
      >
        {feed.datos.map((p) => (
          <li key={p.id}>
            <TarjetaPublicacion
              publicacion={p}
              destacada={p.id === destacada}
              alCambiar={recargar}
            />
          </li>
        ))}
      </ul>
    );

  return (
    <div className={estilos.columnas}>
      <div className={estilos.principal}>
        <Compositor comunidad={comunidad} alPublicar={recargar} />
        <Pestanas
          etiqueta="Filtrar publicaciones"
          seleccionInicial={pestana}
          onCambio={(id) => {
            setPestana(id as Pestana);
          }}
          pestanas={PESTANAS.map((t) => ({
            id: t.id,
            etiqueta:
              feed !== null && t.id !== 'todo' && t.id !== 'evento' && t.id !== 'anuncio'
                ? `${t.etiqueta} (${String(feed.conteos[t.id])})`
                : t.etiqueta,
            contenido: t.id === pestana ? contenidoFeed : null,
          }))}
        />
      </div>
      <aside
        className={`${estilos.lateral} ${estilos.diferido}`}
        aria-label="Resumen de la comunidad"
      >
        <section className={estilos.panel} aria-labelledby="titulo-resumen">
          <h2 id="titulo-resumen" className={estilos.compositorTitulo}>
            {comunidad.nombre}
          </h2>
          {comunidad.descripcion !== null && (
            <span className={estilos.textoCorto}>{comunidad.descripcion}</span>
          )}
          <span className={estilos.dato}>{plural(comunidad.miembros, 'miembro', 'miembros')}</span>
          {comunidad.moderadores.length > 0 && (
            <p className={estilos.nota}>Moderan: {comunidad.moderadores.join(', ')}</p>
          )}
        </section>
        {eventos.length > 0 && (
          <section className={estilos.panel} aria-labelledby="titulo-eventos">
            <h2 id="titulo-eventos" className={estilos.panelTitulo}>
              Próximos eventos
            </h2>
            <ul className={estilos.lista}>
              {eventos.slice(0, 3).map((p) => (
                <li key={p.id} className={estilos.eventoFila}>
                  <span className={estilos.eventoIcono}>
                    <Icono nombre="calendario" />
                  </span>
                  <span className={estilos.eventoDatos}>
                    <a href={`#publicacion-${p.id}`} className={estilos.enlace}>
                      {p.texto.slice(0, 80)}
                    </a>
                    <span className={estilos.dato}>
                      {p.evento ? fechaEvento(p.evento.fecha) : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {pendientes.length > 0 && (
          <section className={estilos.panel} aria-labelledby="titulo-pendientes">
            <h2 id="titulo-pendientes" className={estilos.panelTitulo}>
              Preguntas sin responder
            </h2>
            <ul className={estilos.lista}>
              {pendientes.slice(0, 3).map((p) => (
                <li key={p.id}>
                  <span className={estilos.textoCorto}>{p.texto.slice(0, 90)}</span>
                  <a href={`#publicacion-${p.id}`} className={estilos.enlace}>
                    Ayúdale a responder →
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Ranking puestos={puestos} />
      </aside>
    </div>
  );
}

/** Los 3 primeros y la propia posición; los demás de los 10 (RN-COM-10), a pedido (T-107 #511). */
/** Un color por persona, siempre el mismo, para distinguir a cada quien (T-109 #515). */
const TONOS = 6;
function tonoDe(nombre: string): string {
  let suma = 0;
  for (const letra of nombre) suma = (suma * 31 + (letra.codePointAt(0) ?? 0)) % 9973;
  return estilos[`tono${String(suma % TONOS)}`] ?? '';
}

/** Oro, plata y bronce de los tres primeros. */
const PODIO = ['oro', 'plata', 'bronce'] as const;

function clasePuesto(r: PosicionRanking, indice: number): string {
  const podio = PODIO[indice];
  return [
    estilos.puesto,
    podio ? `${estilos.podio ?? ''} ${estilos[podio] ?? ''}` : '',
    r.soy_yo ? estilos.yo : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function Ranking({ puestos }: { puestos: PosicionRanking[] | null }) {
  const tx = useTexto();
  const [completo, setCompleto] = useState(false);
  const todos = (puestos ?? []).slice(0, 10);
  const visibles = completo ? todos : todos.filter((r, i) => i < PUESTOS_VISIBLES || r.soy_yo);
  return (
    <section className={estilos.panel} aria-labelledby="titulo-ranking">
      <h2 id="titulo-ranking" className={estilos.panelTitulo}>
        <span className={estilos.trofeo}>
          <Icono nombre="logros" tamano={16} />
        </span>
        Ranking de participación
      </h2>
      {puestos === null ? null : todos.length === 0 ? (
        <p className={estilos.panelVacio}>
          Aún nadie suma puntos este mes. Publica o responde para aparecer aquí.
        </p>
      ) : (
        <ol className={estilos.ranking} aria-label="Ranking de participación">
          {visibles.map((r, i) => (
            <li key={`${String(r.posicion)}-${r.nombre}`} className={clasePuesto(r, i)}>
              <span className={estilos.posicion}>{r.posicion}</span>
              <Avatar
                nombre={r.nombre}
                foto={r.foto_url}
                tamano={i < PODIO.length ? 44 : 28}
                className={tonoDe(r.nombre)}
              />
              <span className={estilos.puestoNombre}>
                {r.nombre}
                {r.soy_yo ? ' (tú)' : ''}
                {r.sede !== null && <span className={estilos.dato}>{r.sede}</span>}
              </span>
              <span className={estilos.puestoPuntos}>{miles(r.puntos)} pts</span>
            </li>
          ))}
        </ol>
      )}
      {(completo || visibles.length < todos.length) && (
        <button
          type="button"
          className={estilos.verMas}
          aria-expanded={completo}
          onClick={() => {
            setCompleto(!completo);
          }}
        >
          {completo ? 'Ver menos' : `Ver los ${String(todos.length)}`}
        </button>
      )}
      <details className={estilos.detalle}>
        <summary>¿Cómo se suman los puntos?</summary>
        <p className={estilos.nota}>
          {tx(
            'Puntos de comunidad de los últimos 30 días en tu empresa: +15 por publicar o responder, hasta 5 aportes al día.',
          )}
        </p>
      </details>
    </section>
  );
}

// ── Nueva publicación (RN-COM-01, RN-COM-02, RN-COM-04, RN-COM-05) ───────────

function Compositor({ comunidad, alPublicar }: { comunidad: Comunidad; alPublicar: () => void }) {
  const base = useId();
  const permitidos = comunidad.tipos_permitidos;
  const [tipo, setTipo] = useState<TipoPublicacion>(permitidos[0] ?? 'pregunta');
  const [abierto, setAbierto] = useState(false);
  const areaTexto = useRef<HTMLTextAreaElement>(null);
  const [texto, setTexto] = useState('');
  const [opciones, setOpciones] = useState(['', '']);
  const [cierre, setCierre] = useState(String(LIMITES_COMUNIDAD.cierrePorDefectoDias));
  const [fecha, setFecha] = useState('');
  const [lugar, setLugar] = useState('');
  const [cupos, setCupos] = useState('');
  const [imagen, setImagen] = useState<{ key: string; url: string; nombre: string } | null>(null);
  const [cursos, setCursos] = useState<CursoRelacionable[]>([]);
  const [curso, setCurso] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [mensaje, setMensaje] = useState<{ tono: 'error' | 'exito'; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);

  // «Curso relacionado» (T-75 #420): los cursos del trabajador, al abrir el formulario (T-107).
  useEffect(() => {
    if (!abierto) return;
    areaTexto.current?.focus();
    let vigente = true;
    void cursosParaPublicar().then((lista) => {
      if (vigente) setCursos(lista);
    });
    return () => {
      vigente = false;
    };
  }, [abierto]);

  if (permitidos.length === 0) return null;
  const moderadores = !permitidos.includes('anuncio');

  function limpiar() {
    setTexto('');
    setOpciones(['', '']);
    setFecha('');
    setLugar('');
    setCupos('');
    setImagen(null);
    setCurso('');
    setErrores({});
  }

  function abrir(elegido: TipoPublicacion) {
    setTipo(elegido);
    setErrores({});
    setMensaje(null);
    setAbierto(true);
  }

  async function alElegirImagen(archivo: File | undefined) {
    if (archivo === undefined) return;
    setMensaje(null);
    setEnviando(true);
    const r = await subirImagen(comunidad.id, archivo);
    setEnviando(false);
    if (r.ok) setImagen({ key: r.datos.imagen_key, url: r.datos.imagen_url, nombre: archivo.name });
    else setErrores({ imagen_key: r.error.fields?.[0]?.mensaje ?? r.error.mensaje });
  }

  async function enviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    setEnviando(true);
    setMensaje(null);
    const r = await publicar(comunidad.id, {
      tipo,
      texto: texto.trim(),
      ...(imagen ? { imagen_key: imagen.key } : {}),
      ...(curso !== '' ? { curso_id: curso } : {}),
      ...(tipo === 'encuesta'
        ? {
            opciones: opciones.map((o) => o.trim()).filter((o) => o !== ''),
            cierre_dias: Number(cierre),
          }
        : {}),
      ...(tipo === 'evento'
        ? {
            ...(fecha !== '' ? { evento_fecha: isoDesdeLima(fecha) } : {}),
            ...(lugar.trim() !== '' ? { evento_lugar: lugar.trim() } : {}),
            evento_cupos: cupos === '' ? null : Number(cupos),
          }
        : {}),
    });
    setEnviando(false);
    if (r.ok) {
      limpiar();
      setAbierto(false);
      setMensaje({ tono: 'exito', texto: 'Tu publicación ya está en la comunidad.' });
      alPublicar();
      return;
    }
    const campos = Object.fromEntries((r.error.fields ?? []).map((f) => [f.campo, f.mensaje]));
    setErrores(campos);
    if (Object.keys(campos).length === 0) setMensaje({ tono: 'error', texto: r.error.mensaje });
  }

  const ayuda = (campo: string) =>
    errores[campo] ? (
      <span id={`${base}-${campo}-error`} className={estilos.error}>
        {errores[campo]}
      </span>
    ) : null;
  const describe = (campo: string) => (errores[campo] ? `${base}-${campo}-error` : undefined);

  return (
    <section className={estilos.compositor} aria-labelledby={`${base}-titulo`}>
      <h2 id={`${base}-titulo`} className={estilos.oculto}>
        Publicar en {comunidad.nombre} como
      </h2>
      {!abierto && (
        <button
          type="button"
          className={estilos.invitacion}
          onClick={() => {
            abrir(tipo);
          }}
        >
          <Icono nombre="editar" />
          ¿Qué quieres compartir con {comunidad.nombre}?
        </button>
      )}
      <div className={estilos.tipos} role="group" aria-label="Tipo de publicación">
        {permitidos.map((t) => (
          <button
            key={t}
            type="button"
            className={estilos.tipo}
            data-tipo={t}
            aria-pressed={abierto && t === tipo}
            onClick={() => {
              abrir(t);
            }}
          >
            <Icono nombre={ETIQUETA_TIPO[t].icono} />
            {ETIQUETA_TIPO[t].nombre}
          </button>
        ))}
      </div>
      {mensaje && <Alerta tono={mensaje.tono}>{mensaje.texto}</Alerta>}
      {abierto && moderadores && (
        <p className={estilos.nota}>
          Los anuncios y eventos los publican los moderadores de la comunidad.
        </p>
      )}
      {abierto && (
        <form onSubmit={(e) => void enviar(e)} className={estilos.formulario} noValidate>
          <label htmlFor={`${base}-texto`} className={estilos.etiqueta}>
            {tipo === 'pregunta'
              ? 'Tu pregunta'
              : tipo === 'encuesta'
                ? 'Pregunta de la encuesta'
                : tipo === 'evento'
                  ? 'Descripción del evento'
                  : tipo === 'anuncio'
                    ? 'Texto del anuncio'
                    : 'Cuenta tu buena práctica'}
          </label>
          <textarea
            ref={areaTexto}
            id={`${base}-texto`}
            className={estilos.areaTexto}
            rows={3}
            maxLength={LIMITES_COMUNIDAD.textoPublicacion}
            value={texto}
            aria-invalid={errores.texto ? true : undefined}
            aria-describedby={describe('texto') ?? `${base}-contador`}
            onChange={(e) => {
              setTexto(e.target.value);
            }}
          />
          <span id={`${base}-contador`} className={estilos.dato}>
            {miles(texto.length)} de {miles(LIMITES_COMUNIDAD.textoPublicacion)} caracteres
          </span>
          {ayuda('texto')}

          {tipo === 'encuesta' && (
            <fieldset className={estilos.grupo}>
              <legend className={estilos.etiqueta}>Opciones (de 2 a 4)</legend>
              {opciones.map((o, i) => (
                <div key={i} className={estilos.fila}>
                  <label htmlFor={`${base}-opcion-${String(i)}`} className={estilos.oculto}>
                    Opción {i + 1}
                  </label>
                  <input
                    id={`${base}-opcion-${String(i)}`}
                    className={estilos.campo}
                    placeholder={`Opción ${String(i + 1)}`}
                    maxLength={LIMITES_COMUNIDAD.opcion}
                    value={o}
                    onChange={(e) => {
                      setOpciones(opciones.map((x, j) => (j === i ? e.target.value : x)));
                    }}
                  />
                  {opciones.length > 2 && (
                    <Boton
                      variante="texto"
                      aria-label={`Quitar la opción ${String(i + 1)}`}
                      onClick={() => {
                        setOpciones(opciones.filter((_, j) => j !== i));
                      }}
                    >
                      Quitar
                    </Boton>
                  )}
                </div>
              ))}
              {opciones.length < LIMITES_COMUNIDAD.opcionesMax && (
                <Boton
                  variante="secundario"
                  onClick={() => {
                    setOpciones([...opciones, '']);
                  }}
                >
                  Agregar opción
                </Boton>
              )}
              {ayuda('opciones')}
              <label htmlFor={`${base}-cierre`} className={estilos.etiqueta}>
                Cierra en (días)
              </label>
              <input
                id={`${base}-cierre`}
                className={estilos.campoCorto}
                type="number"
                min={1}
                max={30}
                value={cierre}
                aria-describedby={describe('cierre_dias')}
                onChange={(e) => {
                  setCierre(e.target.value);
                }}
              />
              {ayuda('cierre_dias')}
            </fieldset>
          )}

          {tipo === 'evento' && (
            <fieldset className={estilos.grupo}>
              <legend className={estilos.etiqueta}>Datos del evento</legend>
              <label htmlFor={`${base}-fecha`} className={estilos.etiqueta}>
                Fecha y hora
              </label>
              <input
                id={`${base}-fecha`}
                className={estilos.campo}
                type="datetime-local"
                value={fecha}
                aria-invalid={errores.evento_fecha ? true : undefined}
                aria-describedby={describe('evento_fecha')}
                onChange={(e) => {
                  setFecha(e.target.value);
                }}
              />
              {ayuda('evento_fecha')}
              <label htmlFor={`${base}-lugar`} className={estilos.etiqueta}>
                Lugar (opcional)
              </label>
              <input
                id={`${base}-lugar`}
                className={estilos.campo}
                maxLength={LIMITES_COMUNIDAD.lugar}
                value={lugar}
                onChange={(e) => {
                  setLugar(e.target.value);
                }}
              />
              <label htmlFor={`${base}-cupos`} className={estilos.etiqueta}>
                Cupos (vacío = sin límite)
              </label>
              <input
                id={`${base}-cupos`}
                className={estilos.campoCorto}
                type="number"
                min={1}
                value={cupos}
                aria-describedby={describe('evento_cupos')}
                onChange={(e) => {
                  setCupos(e.target.value);
                }}
              />
              {ayuda('evento_cupos')}
            </fieldset>
          )}

          <div className={estilos.extras}>
            {(tipo === 'practica' || tipo === 'pregunta') && (
              <div className={estilos.grupo}>
                <label htmlFor={`${base}-imagen`} className={estilos.etiqueta}>
                  Foto (opcional, JPG o PNG de hasta 5 MB)
                </label>
                <input
                  id={`${base}-imagen`}
                  type="file"
                  accept="image/jpeg,image/png"
                  aria-describedby={describe('imagen_key')}
                  onChange={(e) => void alElegirImagen(e.target.files?.[0])}
                />
                {imagen && (
                  <p className={estilos.dato}>
                    Foto lista: {imagen.nombre}{' '}
                    <Boton
                      variante="texto"
                      onClick={() => {
                        setImagen(null);
                      }}
                    >
                      Quitar foto
                    </Boton>
                  </p>
                )}
                {ayuda('imagen_key')}
              </div>
            )}
            <div className={estilos.grupo}>
              <label htmlFor={`${base}-curso`} className={estilos.etiqueta}>
                Curso relacionado
              </label>
              <select
                id={`${base}-curso`}
                className={estilos.campo}
                value={curso}
                aria-invalid={errores.curso_id ? true : undefined}
                aria-describedby={describe('curso_id')}
                onChange={(e) => {
                  setCurso(e.target.value);
                }}
              >
                <option value="">Sin curso relacionado</option>
                {cursos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.titulo}
                  </option>
                ))}
              </select>
              {ayuda('curso_id')}
            </div>
          </div>
          <div className={estilos.pieFormulario}>
            <Boton
              variante="texto"
              onClick={() => {
                setAbierto(false);
                setErrores({});
                setMensaje(null);
              }}
            >
              Cancelar
            </Boton>
            <Boton type="submit" cargando={enviando}>
              Publicar
            </Boton>
          </div>
        </form>
      )}
    </section>
  );
}

// ── Tarjeta de una publicación ───────────────────────────────────────────────

function useAccion(alCambiar: () => void) {
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ejecutar = async (accion: () => Promise<Respuesta<unknown>>) => {
    setOcupado(true);
    setError(null);
    const r = await accion();
    setOcupado(false);
    if (r.ok) alCambiar();
    else setError(r.error.fields?.[0]?.mensaje ?? r.error.mensaje);
    return r.ok;
  };
  return { error, ocupado, ejecutar };
}

function Distintivo({ valor }: { valor: string | null }) {
  return valor === null ? null : <span className={estilos.distintivo}>{valor}</span>;
}

function TarjetaPublicacion({
  publicacion: p,
  destacada,
  alCambiar,
}: {
  publicacion: Publicacion;
  destacada: boolean;
  alCambiar: () => void;
}) {
  const base = useId();
  const { error, ocupado, ejecutar } = useAccion(alCambiar);
  const [respuesta, setRespuesta] = useState('');
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [opciones, setOpciones] = useState(false);
  const [fotoFallida, setFotoFallida] = useState<string | null>(null);
  // Con el enlace de la campana, la conversación se muestra completa.
  const [conversacion, setConversacion] = useState(destacada);
  const vistaPrevia = p.comentarios.find((c) => c.es_mejor_respuesta) ?? p.comentarios.at(-1);
  const comentariosVisibles = conversacion ? p.comentarios : vistaPrevia ? [vistaPrevia] : [];
  const oculta = p.estado === 'oculta';
  const tipo = ETIQUETA_TIPO[p.tipo];

  async function responder(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (await ejecutar(() => comentar(p.id, respuesta.trim()))) setRespuesta('');
  }

  return (
    <article
      id={`publicacion-${p.id}`}
      className={destacada ? `${estilos.tarjeta} ${estilos.destacada}` : estilos.tarjeta}
      aria-labelledby={`${base}-autor`}
      data-tipo={p.tipo}
    >
      <header className={estilos.cabecera}>
        {/* P-185 (#464): la foto del autor; sin foto, sus iniciales como hasta ahora. */}
        {p.autor.foto_url ? (
          <Avatar nombre={p.autor.nombre} foto={p.autor.foto_url} tamano={38} />
        ) : (
          <span className={`${estilos.avatar ?? ''} ${tonoDe(p.autor.nombre)}`} aria-hidden="true">
            {p.autor.iniciales}
          </span>
        )}
        <div className={estilos.quien}>
          <span id={`${base}-autor`} className={estilos.autor}>
            {p.autor.nombre} <Distintivo valor={p.autor.distintivo} />
          </span>
          <span className={estilos.dato}>
            <span className={estilos.tipoNombre}>
              <Icono nombre={tipo.icono} tamano={14} />
              {tipo.nombre}
            </span>{' '}
            · {cuandoFue(p.creado_en)}
            {p.curso ? ` · ${p.curso.titulo}` : ''}
          </span>
        </div>
        {p.tipo === 'pregunta' &&
          (p.resuelta ? (
            <span className={estilos.resuelta}>✔ Resuelta</span>
          ) : (
            <span className={estilos.sinResponder}>Sin responder</span>
          ))}
        {(p.puede_reportar || p.puede_eliminar) && (
          <button
            type="button"
            className={estilos.masOpciones}
            aria-label={`Más opciones de la publicación de ${p.autor.nombre}`}
            aria-expanded={opciones}
            onClick={() => {
              setOpciones(!opciones);
              setConfirmarEliminar(false);
            }}
          >
            <Icono nombre="mas" />
          </button>
        )}
      </header>

      {oculta ? (
        <p className={estilos.ocultoAviso}>
          Oculto por moderación: tiene reportes de la comunidad. Solo tú lo ves mientras se revisa.
        </p>
      ) : (
        <>
          <p className={estilos.texto}>{p.texto}</p>
          {p.imagen_url && fotoFallida === p.imagen_url && (
            <p className={estilos.dato}>La foto no está disponible.</p>
          )}
          {p.imagen_url && fotoFallida !== p.imagen_url && (
            // URL firmada de 15 minutos (P-132): no pasa por el optimizador de imágenes.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={p.imagen_url}
              alt={`Foto de ${p.autor.nombre}`}
              className={estilos.imagen}
              loading="lazy"
              onError={() => {
                setFotoFallida(p.imagen_url);
              }}
            />
          )}
          {p.encuesta && <BloqueEncuesta publicacion={p} ejecutar={ejecutar} ocupado={ocupado} />}
          {p.evento && (
            <div className={estilos.bloque}>
              <p className={estilos.eventoFecha}>
                {fechaEvento(p.evento.fecha)}
                {p.evento.lugar ? ` · ${p.evento.lugar}` : ''}
              </p>
              <p className={estilos.dato}>
                {p.evento.cupos === null
                  ? plural(p.evento.inscritos, 'inscrito', 'inscritos')
                  : `${String(p.evento.inscritos)} de ${String(p.evento.cupos)} inscritos`}
              </p>
              {p.evento.pasado ? (
                <p className={estilos.dato}>El evento ya pasó.</p>
              ) : p.evento.asistire ? (
                <p className={estilos.fila}>
                  <span className={estilos.confirmado}>✓ Asistirás</span>
                  <Boton
                    variante="texto"
                    disabled={ocupado}
                    onClick={() => void ejecutar(() => asistir(p.id, false))}
                  >
                    Cancelar
                  </Boton>
                </p>
              ) : (
                <Boton
                  variante="secundario"
                  disabled={ocupado}
                  onClick={() => void ejecutar(() => asistir(p.id, true))}
                >
                  Asistiré
                </Boton>
              )}
            </div>
          )}
          {p.anuncio && (
            <div className={estilos.bloque}>
              {p.anuncio.porcentaje_lectura !== null && (
                <p className={estilos.dato}>
                  {p.anuncio.lecturas} de {p.anuncio.miembros} confirmaron ·{' '}
                  {p.anuncio.porcentaje_lectura}% de lectura
                </p>
              )}
              {!p.propia &&
                (p.anuncio.leido ? (
                  <span className={estilos.confirmado}>✓ Leído</span>
                ) : (
                  <Boton
                    variante="secundario"
                    disabled={ocupado}
                    onClick={() => void ejecutar(() => confirmarLectura(p.id))}
                  >
                    Confirmar lectura
                  </Boton>
                ))}
            </div>
          )}
        </>
      )}

      <div className={estilos.acciones}>
        {!oculta && (
          <button
            type="button"
            className={estilos.accion}
            aria-pressed={p.marque_util}
            disabled={ocupado || p.propia}
            onClick={() => void ejecutar(() => marcarUtil(p.id, !p.marque_util))}
          >
            <Icono nombre="pulgar" tamano={16} />
            Útil · {p.utiles}
          </button>
        )}
        {!oculta && (
          <button
            type="button"
            className={estilos.accion}
            aria-expanded={conversacion}
            onClick={() => {
              setConversacion(!conversacion);
            }}
          >
            <Icono nombre="encuestas" tamano={16} />
            {p.total_comentarios === 0
              ? p.tipo === 'pregunta'
                ? 'Responder'
                : 'Comentar'
              : plural(
                  p.total_comentarios,
                  p.tipo === 'pregunta' ? 'respuesta' : 'comentario',
                  p.tipo === 'pregunta' ? 'respuestas' : 'comentarios',
                )}
          </button>
        )}
      </div>
      {opciones && (
        <div className={estilos.opciones} role="group" aria-label="Opciones de la publicación">
          {p.puede_reportar && (
            <Reportar
              reportado={p.reportada}
              alReportar={(motivo) => ejecutar(() => reportar({ publicacion_id: p.id }, motivo))}
            />
          )}
          {p.puede_eliminar &&
            (confirmarEliminar ? (
              <span className={estilos.fila} role="group" aria-label="Confirmar eliminación">
                <span>¿Eliminar esta publicación?</span>
                <Boton
                  variante="peligro"
                  disabled={ocupado}
                  onClick={() => void ejecutar(() => eliminarPublicacion(p.id))}
                >
                  Sí, eliminar
                </Boton>
                <Boton
                  variante="texto"
                  onClick={() => {
                    setConfirmarEliminar(false);
                  }}
                >
                  No
                </Boton>
              </span>
            ) : (
              <Boton
                variante="texto"
                onClick={() => {
                  setConfirmarEliminar(true);
                }}
              >
                Eliminar
              </Boton>
            ))}
        </div>
      )}
      {error && <Alerta tono="error">{error}</Alerta>}

      {!oculta && (conversacion || comentariosVisibles.length > 0) && (
        <section className={estilos.comentarios} aria-label="Respuestas">
          {p.comentarios.length === 0 ? (
            <p className={estilos.dato}>
              {p.tipo === 'pregunta'
                ? 'Aún no hay respuestas. Comparte lo que sabes.'
                : 'Aún no hay comentarios.'}
            </p>
          ) : (
            <ul className={estilos.listaComentarios}>
              {comentariosVisibles.map((c) => (
                <li key={c.id}>
                  <ItemComentario
                    comentario={c}
                    resumido={!conversacion}
                    publicacion={p}
                    ejecutar={ejecutar}
                    ocupado={ocupado}
                  />
                </li>
              ))}
            </ul>
          )}
          {conversacion && (
            <form className={estilos.responder} onSubmit={(e) => void responder(e)}>
              <label htmlFor={`${base}-respuesta`} className={estilos.oculto}>
                Tu respuesta
              </label>
              <input
                id={`${base}-respuesta`}
                className={estilos.campo}
                placeholder="Tu respuesta"
                maxLength={LIMITES_COMUNIDAD.textoComentario}
                value={respuesta}
                onChange={(e) => {
                  setRespuesta(e.target.value);
                }}
              />
              <Boton type="submit" disabled={ocupado || respuesta.trim() === ''}>
                Responder
              </Boton>
            </form>
          )}
        </section>
      )}
    </article>
  );
}

function BloqueEncuesta({
  publicacion: p,
  ejecutar,
  ocupado,
}: {
  publicacion: Publicacion;
  ejecutar: (a: () => Promise<Respuesta<unknown>>) => Promise<boolean>;
  ocupado: boolean;
}) {
  const e = p.encuesta;
  if (e === null) return null;
  const base = `encuesta-${p.id}`;
  return (
    <fieldset className={estilos.encuesta} disabled={e.cerrada || ocupado}>
      <legend className={estilos.oculto}>Opciones de la encuesta</legend>
      {e.opciones.map((o, i) => (
        <label key={i} className={estilos.opcion} htmlFor={`${base}-${String(i)}`}>
          <input
            id={`${base}-${String(i)}`}
            type="radio"
            name={base}
            checked={e.mi_voto === i}
            onChange={() => void ejecutar(() => votar(p.id, i))}
          />
          <span className={estilos.opcionTexto}>{o.texto}</span>
          <span className={estilos.barra} aria-hidden="true">
            <span style={{ width: `${String(o.porcentaje)}%` }} />
          </span>
          <span className={estilos.dato}>{o.porcentaje}%</span>
        </label>
      ))}
      <p className={estilos.dato}>
        {plural(e.total_votos, 'voto', 'votos')} ·{' '}
        {e.cerrada ? 'La encuesta ya cerró.' : `Cierra el ${fechaEvento(e.cierra_en)}`}
      </p>
    </fieldset>
  );
}

function ItemComentario({
  comentario: c,
  resumido = false,
  publicacion: p,
  ejecutar,
  ocupado,
}: {
  comentario: Comentario;
  /** Vista previa en la tarjeta: solo el texto, sin acciones ni respuestas (T-107 #511). */
  resumido?: boolean;
  publicacion: Publicacion;
  ejecutar: (a: () => Promise<Respuesta<unknown>>) => Promise<boolean>;
  ocupado: boolean;
}) {
  const base = useId();
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  return (
    <div
      className={
        c.es_mejor_respuesta ? `${estilos.comentario} ${estilos.mejor}` : estilos.comentario
      }
    >
      <p className={estilos.autor}>
        <Avatar
          nombre={c.autor.nombre}
          foto={c.autor.foto_url}
          tamano={24}
          className={tonoDe(c.autor.nombre)}
        />{' '}
        {c.autor.nombre} <Distintivo valor={c.autor.distintivo} />{' '}
        <span className={estilos.dato}>· {cuandoFue(c.creado_en)}</span>
        {c.es_mejor_respuesta && <span className={estilos.resuelta}>Mejor respuesta</span>}
      </p>
      <p className={estilos.texto}>
        {c.estado === 'oculta'
          ? 'Oculto por moderación: tiene reportes de la comunidad. Solo tú lo ves mientras se revisa.'
          : c.texto}
      </p>
      {!resumido && (
        <div className={estilos.acciones}>
          {c.puede_marcar_mejor && !c.es_mejor_respuesta && (
            <Boton
              variante="texto"
              disabled={ocupado}
              onClick={() => void ejecutar(() => mejorRespuesta(p.id, c.id))}
            >
              ★ Marcar como mejor respuesta
            </Boton>
          )}
          {c.padre_id === null && c.estado === 'publicada' && (
            <Boton
              variante="texto"
              aria-expanded={abierto}
              onClick={() => {
                setAbierto(!abierto);
              }}
            >
              Responder a {c.autor.nombre.split(' ')[0]}
            </Boton>
          )}
          {c.puede_reportar && (
            <Reportar
              reportado={c.reportado}
              alReportar={(motivo) => ejecutar(() => reportar({ comentario_id: c.id }, motivo))}
            />
          )}
          {c.puede_eliminar && (
            <Boton
              variante="texto"
              disabled={ocupado}
              onClick={() => void ejecutar(() => eliminarComentario(c.id))}
            >
              Eliminar
            </Boton>
          )}
        </div>
      )}
      {!resumido && abierto && (
        <form
          className={estilos.responder}
          onSubmit={(e) => {
            e.preventDefault();
            void ejecutar(() => comentar(p.id, texto.trim(), c.id)).then((ok) => {
              if (ok) {
                setTexto('');
                setAbierto(false);
              }
            });
          }}
        >
          <label htmlFor={`${base}-texto`} className={estilos.oculto}>
            Tu respuesta a {c.autor.nombre}
          </label>
          <input
            id={`${base}-texto`}
            className={estilos.campo}
            placeholder="Tu respuesta"
            maxLength={LIMITES_COMUNIDAD.textoComentario}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value);
            }}
          />
          <Boton type="submit" disabled={ocupado || texto.trim() === ''}>
            Responder
          </Boton>
        </form>
      )}
      {!resumido && c.respuestas.length > 0 && (
        <ul className={estilos.listaComentarios}>
          {c.respuestas.map((r) => (
            <li key={r.id}>
              <ItemComentario
                comentario={r}
                publicacion={p}
                ejecutar={ejecutar}
                ocupado={ocupado}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reportar({
  reportado,
  alReportar,
}: {
  reportado: boolean;
  alReportar: (motivo: MotivoReporte) => Promise<boolean>;
}) {
  const base = useId();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState<MotivoReporte>('ofensivo');
  if (reportado) return <span className={estilos.dato}>Reportado</span>;
  if (!abierto) {
    return (
      <Boton
        variante="texto"
        onClick={() => {
          setAbierto(true);
        }}
      >
        Reportar
      </Boton>
    );
  }
  return (
    <span className={estilos.fila} role="group" aria-label="Reportar contenido">
      <label htmlFor={`${base}-motivo`} className={estilos.oculto}>
        Motivo del reporte
      </label>
      <select
        id={`${base}-motivo`}
        className={estilos.campoCorto}
        value={motivo}
        onChange={(e) => {
          setMotivo(e.target.value as MotivoReporte);
        }}
      >
        {MOTIVOS_REPORTE.map((m) => (
          <option key={m} value={m}>
            {ETIQUETA_MOTIVO_REPORTE[m]}
          </option>
        ))}
      </select>
      <Boton
        variante="secundario"
        onClick={() =>
          void alReportar(motivo).then((ok) => {
            if (ok) setAbierto(false);
          })
        }
      >
        Enviar reporte
      </Boton>
      <Boton
        variante="texto"
        onClick={() => {
          setAbierto(false);
        }}
      >
        Cancelar
      </Boton>
    </span>
  );
}

// ── Moderación (RN-COM-07; decisión #113, P-158) ─────────────────────────────

function Moderacion({ alCambiar }: { alCambiar: () => void }) {
  const [datos, setDatos] = useState<ContenidoReportado[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vigente = true;
    void reportesAbiertos().then((r) => {
      if (!vigente) return;
      if (r.ok) setDatos(r.datos.datos);
      else setError(r.error.mensaje);
    });
    return () => {
      vigente = false;
    };
  }, [version]);

  async function resolver(c: ContenidoReportado, estado: 'revisado' | 'descartado') {
    const objetivo = c.tipo === 'publicacion' ? { publicacion_id: c.id } : { comentario_id: c.id };
    const r = await resolverReportes(objetivo, estado);
    if (!r.ok) setError(r.error.mensaje);
    else {
      setError(null);
      setVersion((v) => v + 1);
      alCambiar();
    }
  }

  // Sin reportes pendientes no ocupa espacio (T-107 #511).
  if (error === null && (datos === null || datos.length === 0)) return null;

  return (
    <details className={`${estilos.panel} ${estilos.moderacion}`}>
      <summary>
        <Icono nombre="escudo" />
        <h2 className={estilos.moderacionTitulo}>
          Contenido reportado en las comunidades que moderas
        </h2>
        {datos !== null && <span className={estilos.chipCuenta}>{datos.length}</span>}
      </summary>
      {error && <Alerta tono="error">{error}</Alerta>}
      {datos === null ? null : datos.length === 0 ? (
        <p className={estilos.panelVacio}>No hay reportes pendientes.</p>
      ) : (
        <ul className={estilos.lista}>
          {datos.map((c) => (
            <li key={c.id} className={estilos.reporte}>
              <p className={estilos.autor}>
                {c.tipo === 'publicacion' ? 'Publicación' : 'Comentario'} de {c.autor.nombre} en{' '}
                {c.comunidad}
                {c.estado === 'oculta' ? ' · Oculto' : ''}
              </p>
              <p className={estilos.texto}>{c.texto}</p>
              <p className={estilos.dato}>
                {plural(c.reportes_abiertos, 'reporte', 'reportes')}:{' '}
                {c.motivos.map((m) => ETIQUETA_MOTIVO_REPORTE[m]).join(', ')}
              </p>
              {c.propio ? (
                <p className={estilos.dato}>Es tu contenido: lo revisa otro moderador.</p>
              ) : (
                <div className={estilos.acciones}>
                  <Boton variante="secundario" onClick={() => void resolver(c, 'revisado')}>
                    Mantener oculto
                  </Boton>
                  <Boton variante="texto" onClick={() => void resolver(c, 'descartado')}>
                    Descartar reportes
                  </Boton>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
