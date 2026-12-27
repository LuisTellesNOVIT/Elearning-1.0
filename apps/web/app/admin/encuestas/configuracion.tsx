'use client';
import { Alerta, Boton } from '@novit/ui';
import { useId, useMemo, useState } from 'react';
import {
  type CanalEncuesta,
  type Categoria,
  crearCategoria,
  DISPARADORES,
  type Disparador,
  type DiasRecordatorio,
  type Encuesta,
  ErrorApi,
  guardarEncuesta,
  IDEAS,
  MENSAJES,
  RECOMENDADAS,
  TEXTO_MAX,
  TEXTO_MIN,
  TIPOS,
  type TipoRespuesta,
} from './api';
import { useTexto, useMarca } from '../../../components/marca';
import { AdministrarCategorias } from './categorias';
import { Escala, VistaCelular } from './escala';
import estilos from './encuestas.module.css';

/** Pregunta en edición local: se guarda con «Guardar encuesta» (PUT /encuestas/actual). */
export interface PreguntaLocal {
  clave: string;
  texto: string;
  tipo: TipoRespuesta;
  categoria_id: string | null;
}

interface Borrador extends PreguntaLocal {
  indice: number;
  nueva: boolean;
  error: string | null;
  nuevaCategoria: string;
  errorCategoria: string | null;
  creando: boolean;
}

let secuencia = 0;
const nuevaClave = (): string => `p-${Date.now()}-${++secuencia}`;

const aLocal = (e: Encuesta): PreguntaLocal[] =>
  [...e.preguntas]
    .sort((a, b) => a.orden - b.orden)
    .map((p) => ({
      clave: p.id,
      texto: p.texto,
      tipo: p.tipo_respuesta,
      categoria_id: p.categoria_id,
    }));

const RECORDATORIOS: readonly { valor: string; etiqueta: string }[] = [
  { valor: '2', etiqueta: '2 días' },
  { valor: '3', etiqueta: '3 días' },
  { valor: '5', etiqueta: '5 días' },
  { valor: '', etiqueta: 'No recordar' },
];

const sinTildes = (t: string): string =>
  t.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

type Subpestana = 'preguntas' | 'envio';
type Vista = 'correo' | 'whatsapp' | 'plataforma';

export function Configuracion({
  encuesta,
  categorias,
  onCategorias,
  onGuardada,
}: {
  encuesta: Encuesta;
  categorias: readonly Categoria[];
  onCategorias: (c: Categoria[]) => void;
  onGuardada: (e: Encuesta) => void;
}) {
  const tx = useTexto();
  const marca = useMarca();
  const cursoEjemplo =
    marca.tipo === 'iafas' ? 'Presión alta: mídela y contrólala' : tx('Uso correcto de EPP');
  const [sub, setSub] = useState<Subpestana>('preguntas');
  const [preguntas, setPreguntas] = useState<PreguntaLocal[]>(() => aLocal(encuesta));
  const [activa, setActiva] = useState(encuesta.activa);
  const [disparadores, setDisparadores] = useState<Disparador[]>(encuesta.disparadores);
  const [canales, setCanales] = useState<CanalEncuesta[]>(encuesta.canales);
  const [recordatorio, setRecordatorio] = useState<DiasRecordatorio>(encuesta.recordatorio_dias);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [exito, setExito] = useState<string | null>(null);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>('correo');
  const idActiva = useId();
  const idRecordatorio = useId();

  const nombreCategoria = useMemo(() => {
    const m = new Map(categorias.map((c) => [c.id, c.nombre]));
    return (id: string | null): string | null => (id === null ? null : (m.get(id) ?? null));
  }, [categorias]);

  const resumen = useMemo(
    () =>
      categorias
        .map((c) => ({
          id: c.id,
          nombre: c.nombre,
          n: preguntas.filter((p) => p.categoria_id === c.id).length,
        }))
        .filter((c) => c.n > 0),
    [categorias, preguntas],
  );

  const ideas = IDEAS.filter((i) => !preguntas.some((p) => p.texto.trim() === i.texto));

  function cambiar(p: Partial<Borrador>) {
    setBorrador((b) => (b === null ? b : { ...b, ...p }));
  }

  function editar(indice: number) {
    const p = preguntas[indice];
    if (p === undefined) return;
    if (borrador !== null && borrador.indice !== indice) {
      setAviso('Primero guarda o cancela la pregunta que estás editando.');
      return;
    }
    setAviso(null);
    setBorrador({
      ...p,
      indice,
      nueva: false,
      error: null,
      nuevaCategoria: '',
      errorCategoria: null,
      creando: false,
    });
  }

  function agregar() {
    if (borrador !== null) {
      setAviso('Primero guarda o cancela la pregunta que estás editando.');
      return;
    }
    setAviso(null);
    const p: PreguntaLocal = {
      clave: nuevaClave(),
      texto: '',
      tipo: 'estrellas',
      categoria_id: null,
    };
    setPreguntas((a) => [...a, p]);
    setBorrador({
      ...p,
      indice: preguntas.length,
      nueva: true,
      error: null,
      nuevaCategoria: '',
      errorCategoria: null,
      creando: false,
    });
  }

  function cancelar() {
    if (borrador?.nueva === true) {
      const indice = borrador.indice;
      setPreguntas((a) => a.filter((_, j) => j !== indice));
    }
    setBorrador(null);
  }

  /** RN-ENC-01 en la UI: texto de 10 a 200 caracteres y categoría obligatoria. */
  function aplicar() {
    if (borrador === null) return;
    const texto = borrador.texto.trim();
    if (texto.length < TEXTO_MIN || texto.length > TEXTO_MAX) {
      cambiar({ error: MENSAJES.texto });
      return;
    }
    if (borrador.categoria_id === null) {
      cambiar({ error: MENSAJES.sinCategoria });
      return;
    }
    const { indice } = borrador;
    setPreguntas((a) =>
      a.map((p, j) =>
        j === indice
          ? { clave: p.clave, texto, tipo: borrador.tipo, categoria_id: borrador.categoria_id }
          : p,
      ),
    );
    setBorrador(null);
    setError(null);
  }

  async function nuevaCategoria(nombre: string): Promise<Categoria> {
    const existente = categorias.find((c) => sinTildes(c.nombre) === sinTildes(nombre));
    if (existente !== undefined) return existente;
    const creada = await crearCategoria(nombre.trim());
    onCategorias([...categorias, creada]);
    return creada;
  }

  async function crearDesdeBorrador() {
    if (borrador === null) return;
    const nombre = borrador.nuevaCategoria.trim();
    if (nombre === '') {
      cambiar({ errorCategoria: 'Escribe el nombre de la categoría.' });
      return;
    }
    cambiar({ creando: true, errorCategoria: null });
    try {
      const c = await crearCategoria(nombre);
      onCategorias([...categorias, c]);
      cambiar({ categoria_id: c.id, nuevaCategoria: '', creando: false, error: null });
    } catch (e) {
      cambiar({
        creando: false,
        errorCategoria: e instanceof ErrorApi ? e.message : 'No pudimos crear la categoría.',
      });
    }
  }

  async function agregarIdea(idea: (typeof IDEAS)[number]) {
    if (borrador !== null) {
      setAviso('Primero guarda o cancela la pregunta que estás editando.');
      return;
    }
    setAviso(null);
    try {
      const c = await nuevaCategoria(idea.categoria);
      setPreguntas((a) => [
        ...a,
        { clave: nuevaClave(), texto: idea.texto, tipo: idea.tipo, categoria_id: c.id },
      ]);
    } catch (e) {
      setAviso(e instanceof ErrorApi ? e.message : 'No pudimos agregar la pregunta.');
    }
  }

  function mover(indice: number, delta: -1 | 1) {
    setBorrador(null);
    setPreguntas((a) => {
      const b = [...a];
      const otro = indice + delta;
      const x = b[indice];
      const y = b[otro];
      if (x === undefined || y === undefined) return a;
      b[indice] = y;
      b[otro] = x;
      return b;
    });
  }

  function eliminar(indice: number) {
    setBorrador(null);
    setPreguntas((a) => a.filter((_, j) => j !== indice));
  }

  function alternar<T>(lista: readonly T[], valor: T): T[] {
    return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
  }

  async function guardar() {
    setExito(null);
    setError(null);
    setAviso(null);
    setGuardando(true);
    try {
      const guardada = await guardarEncuesta({
        activa,
        disparadores: DISPARADORES.map((d) => d.clave).filter((d) => disparadores.includes(d)),
        canales: (['correo', 'whatsapp'] as const).filter((c) => canales.includes(c)),
        recordatorio_dias: recordatorio,
        preguntas: preguntas.map((p) => ({
          texto: p.texto.trim(),
          tipo_respuesta: p.tipo,
          categoria_id: p.categoria_id,
        })),
      });
      onGuardada(guardada);
      setPreguntas(aLocal(guardada));
      setBorrador(null);
      setExito(
        guardada.version_nueva === true
          ? 'Se guardó como una versión nueva: las respuestas anteriores se conservan.'
          : 'Se guardó la encuesta.',
      );
    } catch (e) {
      setError(
        e instanceof ErrorApi ? e : new ErrorApi(0, 'ERROR', 'No pudimos guardar la encuesta.'),
      );
    } finally {
      setGuardando(false);
    }
  }

  const errorDe = (campo: string): string | null =>
    error?.campos.find((c) => c.campo === campo)?.mensaje ?? null;
  const errorDePregunta = (i: number): string | null =>
    error?.campos.find((c) => c.campo.startsWith(`preguntas.${i}.`))?.mensaje ?? null;
  const mensajesError =
    error === null
      ? []
      : error.campos.length > 0
        ? [...new Set(error.campos.map((c) => c.mensaje))]
        : [error.message];

  return (
    <div className={estilos.configuracion}>
      <div className={estilos.barraGuardar}>
        <div className={estilos.interruptor}>
          <input
            id={idActiva}
            type="checkbox"
            role="switch"
            checked={activa}
            onChange={(e) => {
              setActiva(e.target.checked);
            }}
            className={estilos.interruptorControl}
          />
          <label htmlFor={idActiva} className={estilos.interruptorEtiqueta}>
            Encuesta activa
          </label>
          <span className={estilos.ayuda}>
            {activa
              ? tx('Se envía a los trabajadores con los disparadores elegidos.')
              : 'Inactiva: no se envía a nadie hasta que la actives.'}
          </span>
        </div>
        <Boton cargando={guardando} onClick={() => void guardar()}>
          Guardar encuesta
        </Boton>
      </div>

      <div aria-live="polite">{exito ? <Alerta tono="exito">{exito}</Alerta> : null}</div>
      {mensajesError.length > 0 ? (
        <Alerta tono="error">
          {mensajesError.map((m) => (
            <p key={m} className={estilos.lineaError}>
              {m}
            </p>
          ))}
        </Alerta>
      ) : null}
      {aviso ? <Alerta tono="advertencia">{aviso}</Alerta> : null}

      <div className={estilos.subpestanas}>
        <button
          type="button"
          aria-pressed={sub === 'preguntas'}
          className={estilos.subpestana}
          onClick={() => {
            setSub('preguntas');
          }}
        >
          1. Preguntas de la encuesta
        </button>
        <button
          type="button"
          aria-pressed={sub === 'envio'}
          className={estilos.subpestana}
          onClick={() => {
            setSub('envio');
            if (borrador !== null) cancelar();
          }}
        >
          2. Cuándo y cómo se envía
        </button>
      </div>

      {sub === 'preguntas' ? (
        <div className={estilos.preguntasGrid}>
          <div className={estilos.columnaPreguntas}>
            <p className={estilos.resumenCategorias}>
              <span className={estilos.resumenTitulo}>CATEGORÍAS:</span>
              {resumen.map((c) => (
                <span key={c.id} className={estilos.chip}>
                  {c.nombre} · {c.n}
                </span>
              ))}
            </p>
            <p className={estilos.ayuda}>
              {tx('Así verá el trabajador cada pregunta. Cada pregunta pertenece a una')}{' '}
              <strong>categoría de evaluación</strong>; el reporte muestra el promedio por
              categoría. Haz clic en <strong>✏️ Editar</strong> para cambiar el texto o el tipo de
              respuesta. Al final siempre se incluye un espacio para comentarios.
            </p>
            {errorDe('preguntas') ? (
              <p className={estilos.errorCampo}>{errorDe('preguntas')}</p>
            ) : null}

            {preguntas.map((p, i) =>
              borrador !== null && borrador.indice === i ? (
                <EditorPregunta
                  key={p.clave}
                  numero={i + 1}
                  borrador={borrador}
                  categorias={categorias}
                  onCambio={cambiar}
                  onCancelar={cancelar}
                  onGuardar={aplicar}
                  onCrearCategoria={() => void crearDesdeBorrador()}
                />
              ) : (
                <article key={p.clave} className={estilos.tarjetaPregunta}>
                  <span className={estilos.numero} aria-hidden="true">
                    {i + 1}
                  </span>
                  <div className={estilos.cuerpoPregunta}>
                    <span
                      className={
                        p.categoria_id === null ? estilos.chipSinCategoria : estilos.chipCategoria
                      }
                    >
                      {nombreCategoria(p.categoria_id) ?? 'Sin categoría'}
                    </span>
                    <h4 className={estilos.textoPregunta}>
                      <span className={estilos.oculto}>Pregunta {i + 1}: </span>
                      {p.texto.trim() === '' ? 'Pregunta sin texto' : p.texto}
                    </h4>
                    <Escala tipo={p.tipo} />
                    <p className={estilos.tipoRespuesta}>
                      Respuesta: {TIPOS.find((t) => t.clave === p.tipo)?.escala}
                    </p>
                    {errorDePregunta(i) ? (
                      <p className={estilos.errorCampo}>{errorDePregunta(i)}</p>
                    ) : null}
                  </div>
                  <div className={estilos.accionesPregunta}>
                    <button
                      type="button"
                      className={estilos.botonChico}
                      onClick={() => {
                        editar(i);
                      }}
                    >
                      <span aria-hidden="true">✏️ </span>Editar
                    </button>
                    {i > 0 ? (
                      <button
                        type="button"
                        className={estilos.botonIcono}
                        aria-label="Mover arriba"
                        title="Mover arriba"
                        onClick={() => {
                          mover(i, -1);
                        }}
                      >
                        ↑
                      </button>
                    ) : null}
                    {i < preguntas.length - 1 ? (
                      <button
                        type="button"
                        className={estilos.botonIcono}
                        aria-label="Mover abajo"
                        title="Mover abajo"
                        onClick={() => {
                          mover(i, 1);
                        }}
                      >
                        ↓
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={estilos.botonIcono}
                      aria-label="Eliminar pregunta"
                      title="Eliminar"
                      onClick={() => {
                        eliminar(i);
                      }}
                    >
                      🗑
                    </button>
                  </div>
                </article>
              ),
            )}

            <AdministrarCategorias
              categorias={categorias}
              enPantalla={
                new Set(
                  [...preguntas.map((p) => p.categoria_id), borrador?.categoria_id ?? null].filter(
                    (id) => id !== null,
                  ),
                )
              }
              onCategorias={onCategorias}
            />
            <button type="button" className={estilos.agregar} onClick={agregar}>
              + Agregar pregunta
            </button>
            {preguntas.length > RECOMENDADAS ? (
              <Alerta tono="advertencia">
                Tienes {preguntas.length}
                {tx(
                  ' preguntas. Se recomiendan 6 como máximo: con más, menos trabajadores terminan la encuesta.',
                )}
              </Alerta>
            ) : null}
            {ideas.length > 0 ? (
              <div className={estilos.ideas}>
                <p className={estilos.resumenTitulo}>IDEAS PARA AGREGAR CON UN CLIC</p>
                <div className={estilos.listaIdeas}>
                  {ideas.map((idea) => (
                    <button
                      key={idea.texto}
                      type="button"
                      className={estilos.idea}
                      onClick={() => void agregarIdea(idea)}
                    >
                      + {idea.texto}{' '}
                      <span className={estilos.ideaCategoria}>· {idea.categoria}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <aside
            className={estilos.columnaCelular}
            aria-label={tx('Vista en el celular del trabajador')}
          >
            <p className={estilos.resumenTitulo}>{tx('VISTA EN EL CELULAR DEL TRABAJADOR')}</p>
            <VistaCelular
              preguntas={preguntas.map((p, i) =>
                borrador !== null && borrador.indice === i
                  ? { clave: p.clave, texto: borrador.texto, tipo: borrador.tipo }
                  : p,
              )}
            />
          </aside>
        </div>
      ) : (
        <div className={estilos.envioGrid}>
          <section className={estilos.panel} aria-labelledby="titulo-cuando">
            <h3 id="titulo-cuando" className={estilos.panelTitulo}>
              ¿Cuándo se envía?
            </h3>
            <p className={estilos.ayuda}>
              {tx(
                'Disparadores automáticos. Se envía una sola vez por trabajador y curso, con el primer disparador que ocurra.',
              )}
            </p>
            {errorDe('disparadores') ? (
              <p className={estilos.errorCampo}>{errorDe('disparadores')}</p>
            ) : null}
            <ul className={estilos.interruptores}>
              {DISPARADORES.map((d) => (
                <li key={d.clave}>
                  <Interruptor
                    etiqueta={d.etiqueta}
                    activo={disparadores.includes(d.clave)}
                    onCambio={() => {
                      setDisparadores((a) => alternar(a, d.clave));
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
          <section className={estilos.panel} aria-labelledby="titulo-canal">
            <h3 id="titulo-canal" className={estilos.panelTitulo}>
              Canal de envío
            </h3>
            <p className={estilos.ayuda}>
              {tx(
                'El trabajador recibe un enlace personal a la encuesta (página web, sin iniciar sesión). Además la ve dentro de la plataforma.',
              )}
            </p>
            {errorDe('canales') ? <p className={estilos.errorCampo}>{errorDe('canales')}</p> : null}
            <ul className={estilos.interruptores}>
              <li>
                <Interruptor
                  icono="✉️"
                  etiqueta="Correo"
                  activo={canales.includes('correo')}
                  onCambio={() => {
                    setCanales((a) => alternar(a, 'correo'));
                  }}
                />
              </li>
              <li>
                <Interruptor
                  icono="💬"
                  etiqueta="WhatsApp"
                  activo={canales.includes('whatsapp')}
                  onCambio={() => {
                    setCanales((a) => alternar(a, 'whatsapp'));
                  }}
                  ayuda={tx(
                    'Solo a trabajadores que aceptaron recibir WhatsApp, con la plantilla aprobada por Meta «encuesta_satisfaccion».',
                  )}
                />
              </li>
            </ul>
          </section>
          <section className={estilos.panel} aria-labelledby="titulo-recordatorio">
            <h3 id="titulo-recordatorio" className={estilos.panelTitulo}>
              Recordatorio
            </h3>
            <label htmlFor={idRecordatorio} className={estilos.etiquetaSelect}>
              Si no responde, recordar a los
            </label>
            <select
              id={idRecordatorio}
              className={estilos.select}
              value={recordatorio === null ? '' : String(recordatorio)}
              onChange={(e) => {
                setRecordatorio(
                  e.target.value === '' ? null : (Number(e.target.value) as DiasRecordatorio),
                );
              }}
            >
              {RECORDATORIOS.map((r) => (
                <option key={r.valor} value={r.valor}>
                  {r.etiqueta}
                </option>
              ))}
            </select>
            {errorDe('recordatorio_dias') ? (
              <p className={estilos.errorCampo}>{errorDe('recordatorio_dias')}</p>
            ) : null}
            <p className={estilos.ayuda}>
              El enlace vence a los {encuesta.vigencia_enlace_dias} días. Máximo un recordatorio.
            </p>
          </section>
          <section className={estilos.panel} aria-labelledby="titulo-llega">
            <h3 id="titulo-llega" className={estilos.panelTitulo}>
              {tx('Así le llega al trabajador')}
            </h3>
            <div className={estilos.vistas}>
              {(
                [
                  ['correo', '✉️', 'Correo'],
                  ['whatsapp', '💬', 'WhatsApp'],
                  ['plataforma', '📱', 'En la plataforma'],
                ] as const
              ).map(([clave, icono, etiqueta]) => (
                <button
                  key={clave}
                  type="button"
                  aria-pressed={vista === clave}
                  className={estilos.vista}
                  onClick={() => {
                    setVista(clave);
                  }}
                >
                  <span aria-hidden="true">{icono} </span>
                  {etiqueta}
                </button>
              ))}
            </div>
            {vista === 'correo' ? (
              <div className={estilos.previaCorreo}>
                <p className={estilos.previaCabecera}>
                  <strong>De:</strong> {marca.nombrePortal} &lt;notificaciones@novitlearning.pe&gt;
                  <br />
                  <strong>Asunto:</strong> Carlos, ¿qué te pareció «{cursoEjemplo}»? (1 min)
                </p>
                <p>
                  Hola Carlos <span aria-hidden="true">👋</span>
                  <br />
                  Terminaste el curso <strong>{cursoEjemplo}</strong>. Cuéntanos en 1 minuto cómo te
                  fue: tus respuestas son privadas y nos ayudan a mejorar los cursos.
                </p>
                <p>
                  <span className={estilos.previaBoton}>Responder encuesta</span>
                </p>
                <p className={estilos.ayuda}>
                  El botón abre la encuesta en tu navegador, sin contraseña. Vence en{' '}
                  {encuesta.vigencia_enlace_dias} días.
                </p>
              </div>
            ) : vista === 'whatsapp' ? (
              <div className={estilos.previaWhatsapp}>
                <div className={estilos.burbuja}>
                  Hola Carlos <span aria-hidden="true">👋</span> Terminaste{' '}
                  <strong>{tx('Uso correcto de EPP')}</strong>. ¿Nos cuentas en 1 minuto qué te
                  pareció?
                  <span className={estilos.burbujaEnlace}>
                    <span aria-hidden="true">🔗 </span>Responder encuesta
                  </span>
                </div>
                <p className={estilos.ayuda}>
                  {tx(
                    'Plantilla aprobada por Meta «encuesta_satisfaccion». Solo a trabajadores que aceptaron recibir WhatsApp.',
                  )}
                </p>
              </div>
            ) : (
              <div className={estilos.previaPlataforma}>
                <p>Dentro de la plataforma aparece en dos lugares:</p>
                <ul>
                  <li>Al aprobar la evaluación final, junto a «Ver mi certificado».</li>
                  <li>Como aviso en «Mis certificados» hasta que la responda.</li>
                </ul>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function Interruptor({
  etiqueta,
  activo,
  onCambio,
  icono,
  ayuda,
}: {
  etiqueta: string;
  activo: boolean;
  onCambio: () => void;
  icono?: string;
  ayuda?: string;
}) {
  const id = useId();
  return (
    <div className={estilos.interruptorFila}>
      <div className={estilos.interruptorTextos}>
        <label htmlFor={id} className={estilos.interruptorEtiqueta}>
          {icono ? <span aria-hidden="true">{icono} </span> : null}
          {etiqueta}
        </label>
        {ayuda ? (
          <span id={`${id}-ayuda`} className={estilos.ayuda}>
            {ayuda}
          </span>
        ) : null}
      </div>
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={activo}
        onChange={onCambio}
        aria-describedby={ayuda ? `${id}-ayuda` : undefined}
        className={estilos.interruptorControl}
      />
    </div>
  );
}

function EditorPregunta({
  numero,
  borrador,
  categorias,
  onCambio,
  onCancelar,
  onGuardar,
  onCrearCategoria,
}: {
  numero: number;
  borrador: Borrador;
  categorias: readonly Categoria[];
  onCambio: (p: Partial<Borrador>) => void;
  onCancelar: () => void;
  onGuardar: () => void;
  onCrearCategoria: () => void;
}) {
  const tx = useTexto();
  const base = useId();
  return (
    <article className={`${estilos.tarjetaPregunta} ${estilos.tarjetaEditando}`}>
      <div className={estilos.editor}>
        <h4 className={estilos.editorTitulo}>PREGUNTA {numero}</h4>
        <label htmlFor={`${base}-texto`} className={estilos.etiquetaSelect}>
          ¿Qué quieres preguntar?
        </label>
        <textarea
          id={`${base}-texto`}
          className={estilos.textarea}
          value={borrador.texto}
          maxLength={TEXTO_MAX + 50}
          rows={2}
          placeholder="Ej.: ¿Te sientes más seguro haciendo tu trabajo después de este curso?"
          onChange={(e) => {
            onCambio({ texto: e.target.value, error: null });
          }}
        />
        <fieldset className={estilos.grupo}>
          <legend className={estilos.etiquetaSelect}>{tx('¿Cómo responde el trabajador?')}</legend>
          <div className={estilos.tipos}>
            {TIPOS.map((t) => (
              <button
                key={t.clave}
                type="button"
                aria-pressed={borrador.tipo === t.clave}
                className={estilos.tipo}
                onClick={() => {
                  onCambio({ tipo: t.clave });
                }}
              >
                <span className={estilos.tipoIcono} aria-hidden="true">
                  {t.icono}
                </span>
                <span>
                  <span className={estilos.tipoTitulo}>{t.titulo}</span>
                  <span className={estilos.tipoDetalle}>{t.detalle}</span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={estilos.grupo}>
          <legend className={estilos.etiquetaSelect}>
            Categoría de evaluación <span aria-hidden="true">*</span>
            <span className={estilos.oculto}> (obligatoria)</span>{' '}
            <span className={estilos.ayuda}>· agrupa los resultados en el reporte</span>
          </legend>
          <div className={estilos.listaCategorias}>
            {categorias.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={borrador.categoria_id === c.id}
                className={estilos.botonCategoria}
                onClick={() => {
                  onCambio({ categoria_id: c.id, error: null });
                }}
              >
                {borrador.categoria_id === c.id ? <span aria-hidden="true">✓ </span> : null}
                {c.nombre}
              </button>
            ))}
          </div>
          <div className={estilos.nuevaCategoria}>
            <label htmlFor={`${base}-cat`} className={estilos.oculto}>
              Nueva categoría
            </label>
            <input
              id={`${base}-cat`}
              className={estilos.input}
              value={borrador.nuevaCategoria}
              maxLength={60}
              placeholder="O crea una nueva, ej.: Seguridad"
              onChange={(e) => {
                onCambio({ nuevaCategoria: e.target.value, errorCategoria: null });
              }}
            />
            <button
              type="button"
              className={estilos.botonChico}
              disabled={borrador.creando}
              onClick={onCrearCategoria}
            >
              + Crear categoría
            </button>
          </div>
          {borrador.errorCategoria ? (
            <p className={estilos.errorCampo} role="alert">
              {borrador.errorCategoria}
            </p>
          ) : null}
        </fieldset>
        {borrador.error ? (
          <p className={estilos.errorCampo} role="alert">
            {borrador.error}
          </p>
        ) : null}
        <div className={estilos.editorAcciones}>
          <Boton variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
          <Boton onClick={onGuardar}>
            <span aria-hidden="true">✓ </span>Guardar
          </Boton>
        </div>
      </div>
    </article>
  );
}
