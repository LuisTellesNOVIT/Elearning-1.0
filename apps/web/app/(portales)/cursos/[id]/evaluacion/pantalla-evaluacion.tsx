'use client';
/**
 * Portal del trabajador › Evaluación final (HU-T06, #66; prototipo «NOVIT Learning», pantalla
 * «evaluacion»: introducción, pregunta por pregunta y resultado). La API sortea, mide el tiempo y
 * califica (RN-EVA-02 a RN-EVA-06); la pantalla solo muestra. Antes de enviar no recibe las
 * correctas (RN-EVA-09). Al aprobar muestra la nota, «Aprobado», «Ver mi certificado» (HU-T08) y,
 * si tiene la encuesta pendiente, «Responder encuesta del curso (1 min)» (HU-T07 #84, decisión #156).
 * HU-T13 (#86, P-118 #217): sin conexión no se puede rendir: «Necesitas conexión».
 */
import { Alerta, BarraProgreso, Boton, Cargando, Silueta } from '@novit/ui';
import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useConexion } from '../../../../../components/conexion';
import { BotonEncuestaDelCurso } from '../../../../../components/encuestas-pendientes';
import { PortalConSesion } from '../../../../../components/portal-con-sesion';
import { detalleCurso } from '../../../../../lib/cursos';
import {
  enviarIntento,
  type EvaluacionDeMatricula,
  evaluacionDeMatricula,
  fechaHoraLima,
  formatoNota,
  guardarRespuesta,
  iniciarIntento,
  type Intento,
  type PreguntaIntento,
  reloj,
  verIntento,
} from '../../../../../lib/evaluacion';
import { ReinicioPrueba } from '../reinicio-prueba';
import estilos from './evaluacion.module.css';
import { type CursoDeEvaluacion, Introduccion } from './introduccion';

export function PantallaEvaluacionFinal({ cursoId }: { cursoId: string }) {
  return (
    <PortalConSesion portal="trabajador" titulo="Evaluación final">
      {() => <EvaluacionSegunConexion cursoId={cursoId} />}
    </PortalConSesion>
  );
}

/** La API sortea y califica (RN-EVA-02 a 06): sin conexión la evaluación no está disponible. */
function EvaluacionSegunConexion({ cursoId }: { cursoId: string }) {
  const { sinConexion } = useConexion();
  if (!sinConexion) return <EvaluacionFinal cursoId={cursoId} />;
  return (
    <div className={estilos.pantalla}>
      <p>
        <Link href={`/cursos/${encodeURIComponent(cursoId)}`}>← Detalle del curso</Link>
      </p>
      <Alerta tono="advertencia">
        Necesitas conexión para rendir la evaluación final. Vuelve a intentarlo cuando tengas señal.
      </Alerta>
    </div>
  );
}

const TIPO: Record<PreguntaIntento['tipo'], string> = {
  unica: 'Opción única',
  multiple: 'Opción múltiple: marca todas las correctas',
  verdadero_falso: 'Verdadero o falso',
};

function EvaluacionFinal({ cursoId }: { cursoId: string }) {
  const [matriculaId, setMatriculaId] = useState<string | null>(null);
  const [estado, setEstado] = useState<EvaluacionDeMatricula | null>(null);
  const [curso, setCurso] = useState<CursoDeEvaluacion | null>(null);
  const [intento, setIntento] = useState<Intento | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState(false);
  const [recarga, setRecarga] = useState(0);

  const cargarEstado = useCallback(async (id: string) => {
    const r = await evaluacionDeMatricula(id);
    if (r.ok) setEstado(r.datos);
    else setError(r.error.mensaje);
  }, []);

  useEffect(() => {
    let vigente = true;
    void detalleCurso(cursoId).then(async (r) => {
      if (!vigente) return;
      if (!r.ok) {
        setError(
          r.estado === 404 ? 'Este curso no existe o no está disponible para ti.' : r.error.mensaje,
        );
        return;
      }
      const m = r.datos.mi_matricula;
      if (!m) {
        setError('No estás matriculado en este curso.');
        return;
      }
      setMatriculaId(m.id);
      setCurso(r.datos);
      await cargarEstado(m.id);
    });
    return () => {
      vigente = false;
    };
  }, [cursoId, cargarEstado, recarga]);

  /** «Comenzar», «Continuar» o «Nuevo intento»: retoma el abierto (RN-EVA-07) o inicia otro. */
  async function abrir() {
    if (!matriculaId) return;
    setAbriendo(true);
    setAviso(null);
    const abierto = estado?.intento_en_curso;
    const r = abierto ? await verIntento(abierto.id) : await iniciarIntento(matriculaId);
    setAbriendo(false);
    if (r.ok) {
      setIntento(r.datos);
      return;
    }
    setAviso(r.error.mensaje);
    await cargarEstado(matriculaId);
  }

  async function alTerminar(final: Intento) {
    setIntento(final);
    if (matriculaId) await cargarEstado(matriculaId);
  }

  const volver = (
    <p>
      <Link href={`/cursos/${cursoId}`}>← Volver al curso</Link>
    </p>
  );

  if (error) {
    return (
      <div className={estilos.pantalla}>
        {volver}
        <Alerta tono="error">{error}</Alerta>
      </div>
    );
  }
  if (!estado || !curso) {
    return (
      <div className={`${estilos.pantalla} ${estilos.ancha}`}>
        <Cargando texto="Cargando la evaluación…" className={estilos.tarjeta}>
          <Silueta forma="bloque" alto={180} />
          <span className={estilos.siluetaDatos}>
            {[0, 1, 2, 3].map((i) => (
              <Silueta key={i} forma="bloque" alto={72} />
            ))}
          </span>
          <Silueta forma="bloque" alto={48} />
        </Cargando>
      </div>
    );
  }
  // RN-PRO-11 (T-157 #594): con las lecciones hechas y sin poder rendir (aprobada o sin intentos).
  const repetir =
    curso.puede_reiniciar &&
    !curso.bloqueo.bloqueado &&
    estado.evaluacion &&
    estado.matricula.avance_pct >= 100 &&
    (estado.aprobado ||
      estado.matricula.intentos_restantes === 0 ||
      (!estado.habilitada && estado.matricula.puede_rendir_desde !== null)) &&
    !estado.intento_en_curso ? (
      <ReinicioPrueba
        cursoId={cursoId}
        aprobado={estado.aprobado}
        soloEvaluacion
        onReiniciado={() => {
          setIntento(null);
          setEstado(null);
          setAviso(null);
          setRecarga((n) => n + 1);
        }}
      />
    ) : null;
  if (intento?.estado === 'en_curso') {
    return (
      <div className={estilos.pantalla}>
        <Rendir intento={intento} onTerminado={(i) => void alTerminar(i)} />
      </div>
    );
  }
  if (intento) {
    return (
      <div className={estilos.pantalla}>
        <Resultado
          intento={intento}
          estado={estado}
          cursoId={cursoId}
          abriendo={abriendo}
          aviso={aviso}
          repetir={repetir}
          onNuevo={() => {
            setIntento(null);
            void abrir();
          }}
        />
      </div>
    );
  }
  return (
    <div className={`${estilos.pantalla} ${estilos.ancha}`}>
      {volver}
      <Introduccion
        estado={estado}
        curso={curso}
        abriendo={abriendo}
        aviso={aviso}
        repetir={repetir}
        onAbrir={() => void abrir()}
      />
    </div>
  );
}

/** Pregunta por pregunta, con autoguardado y el reloj del tiempo límite (RN-EVA-06). */
function Rendir({
  intento,
  onTerminado,
}: {
  intento: Intento;
  onTerminado: (final: Intento) => void;
}) {
  const id = useId();
  const [indice, setIndice] = useState(() => {
    const primera = intento.preguntas.findIndex((p) => p.marcadas.length === 0);
    return primera < 0 ? 0 : primera;
  });
  const [marcadas, setMarcadas] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(intento.preguntas.map((p) => [p.pregunta_id, p.marcadas])),
  );
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ahora, setAhora] = useState(() => Date.now());
  const [anuncio, setAnuncio] = useState('');
  const cola = useRef<Promise<void>>(Promise.resolve());
  const terminado = useRef(false);

  const conLimite = intento.tiempo_limite_min !== null;
  const vence = Date.parse(intento.vence_en);
  const restante = vence - ahora;

  const cerrar = useCallback(async () => {
    if (terminado.current) return;
    terminado.current = true;
    setEnviando(true);
    setError(null);
    await cola.current;
    const r = await enviarIntento(intento.id);
    if (r.ok) {
      onTerminado(r.datos);
      return;
    }
    // Ya cerrado (por ejemplo, venció en el servidor): se muestra su resultado.
    const visto = await verIntento(intento.id);
    if (visto.ok && visto.datos.estado !== 'en_curso') {
      onTerminado(visto.datos);
      return;
    }
    terminado.current = false;
    setEnviando(false);
    setError(r.error.mensaje);
  }, [intento.id, onTerminado]);

  useEffect(() => {
    if (!conLimite) return;
    // El reloj solo muestra: la API decide el vencimiento con su propia hora (RN-EVA-06).
    const t = window.setInterval(() => {
      const momento = Date.now();
      const queda = vence - momento;
      setAhora(momento);
      if (queda <= 0) {
        window.clearInterval(t);
        setAnuncio('Se acabó el tiempo. Enviamos tu evaluación con lo que respondiste.');
        void cerrar();
      } else if (queda <= 60_000 && queda > 59_000) {
        setAnuncio('Queda 1 minuto.');
      } else if (queda <= 300_000 && queda > 299_000) {
        setAnuncio('Quedan 5 minutos.');
      }
    }, 1000);
    return () => {
      window.clearInterval(t);
    };
  }, [conLimite, vence, cerrar]);

  const pregunta = intento.preguntas[indice];
  if (!pregunta) return null;
  const total = intento.preguntas.length;
  const respondidas = intento.preguntas.filter(
    (p) => (marcadas[p.pregunta_id]?.length ?? 0) > 0,
  ).length;
  const ultima = indice === total - 1;

  function marcar(p: PreguntaIntento, alternativaId: string, elegida: boolean) {
    const actuales = marcadas[p.pregunta_id] ?? [];
    const nuevas =
      p.tipo === 'multiple'
        ? elegida
          ? [...actuales, alternativaId]
          : actuales.filter((a) => a !== alternativaId)
        : [alternativaId];
    setMarcadas((m) => ({ ...m, [p.pregunta_id]: nuevas }));
    setConfirmar(false);
    setGuardado('Guardando…');
    cola.current = cola.current.then(async () => {
      const r = await guardarRespuesta(intento.id, p.pregunta_id, nuevas);
      if (r.ok) {
        setGuardado('Respuesta guardada');
        return;
      }
      if (r.estado === 409) {
        // El intento ya terminó (venció en el servidor): se muestra el resultado.
        const visto = await verIntento(intento.id);
        if (visto.ok && visto.datos.estado !== 'en_curso' && !terminado.current) {
          terminado.current = true;
          onTerminado(visto.datos);
        }
        return;
      }
      setGuardado(null);
      setError(r.error.mensaje);
    });
  }

  const elegidas = marcadas[pregunta.pregunta_id] ?? [];
  return (
    <section className={estilos.tarjeta} aria-labelledby={`${id}-curso`}>
      <h2 id={`${id}-curso`} className={estilos.oculto}>
        Evaluación final: {intento.curso.titulo}
      </h2>
      {/* T-93 (#471): «Pregunta N de M», el reloj y la barra quedan fijos arriba. */}
      <div className={estilos.barraFija}>
        <div className={estilos.encabezado}>
          <span>
            Pregunta {indice + 1} de {total}
          </span>
          {conLimite ? (
            <span role="timer" aria-label="Tiempo restante" className={estilos.reloj}>
              <span aria-hidden="true">⏱</span> {reloj(restante)} restantes
            </span>
          ) : null}
        </div>
        <BarraProgreso
          valor={((indice + 1) / total) * 100}
          etiqueta={`Pregunta ${indice + 1} de ${total}`}
          mostrarValor={false}
        />
      </div>
      <p className={estilos.oculto} aria-live="assertive">
        {anuncio}
      </p>
      <fieldset className={estilos.pregunta} disabled={enviando}>
        <legend>
          <span className={estilos.tipo}>{TIPO[pregunta.tipo]}</span>
          <span className={estilos.enunciado}>{pregunta.enunciado}</span>
        </legend>
        <div className={estilos.opciones}>
          {pregunta.alternativas.map((a) => {
            const marcada = elegidas.includes(a.id);
            return (
              <label key={a.id} className={marcada ? estilos.opcionMarcada : estilos.opcion}>
                <input
                  type={pregunta.tipo === 'multiple' ? 'checkbox' : 'radio'}
                  name={`${id}-${pregunta.pregunta_id}`}
                  value={a.id}
                  checked={marcada}
                  onChange={(e) => {
                    marcar(pregunta, a.id, e.target.checked);
                  }}
                />
                <span>{a.texto}</span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <p className={estilos.guardado} role="status">
        {guardado ?? ''}
      </p>
      {error ? <Alerta tono="error">{error}</Alerta> : null}
      <nav className={estilos.navegacion} aria-label="Preguntas de la evaluación">
        <Boton
          variante="secundario"
          disabled={indice === 0 || enviando}
          onClick={() => {
            setIndice((i) => Math.max(0, i - 1));
            setConfirmar(false);
          }}
        >
          ← Anterior
        </Boton>
        <ol className={estilos.puntos}>
          {intento.preguntas.map((p, k) => {
            const hecha = (marcadas[p.pregunta_id]?.length ?? 0) > 0;
            return (
              <li key={p.pregunta_id}>
                <button
                  type="button"
                  className={
                    k === indice ? estilos.puntoActual : hecha ? estilos.puntoHecho : estilos.punto
                  }
                  aria-current={k === indice ? 'step' : undefined}
                  aria-label={`Pregunta ${k + 1}${hecha ? ', respondida' : ', sin responder'}`}
                  onClick={() => {
                    setIndice(k);
                    setConfirmar(false);
                  }}
                />
              </li>
            );
          })}
        </ol>
        {ultima ? (
          <Boton
            variante={confirmar ? 'secundario' : 'primario'}
            className={confirmar ? estilos.confirmar : estilos.enviar}
            cargando={enviando}
            onClick={() => {
              if (confirmar) void cerrar();
              else setConfirmar(true);
            }}
          >
            {confirmar
              ? `¿Confirmar envío? (${respondidas}/${total} respondidas)`
              : 'Enviar evaluación'}
          </Boton>
        ) : (
          <Boton
            onClick={() => {
              setIndice((i) => Math.min(total - 1, i + 1));
            }}
          >
            Siguiente →
          </Boton>
        )}
      </nav>
    </section>
  );
}

function Resultado({
  intento,
  estado,
  cursoId,
  abriendo,
  aviso,
  repetir,
  onNuevo,
}: {
  intento: Intento;
  estado: EvaluacionDeMatricula;
  cursoId: string;
  abriendo: boolean;
  aviso: string | null;
  repetir: ReactNode;
  onNuevo: () => void;
}) {
  const r = intento.resultado;
  if (!r) {
    return (
      <section className={estilos.tarjeta}>
        <Alerta tono="advertencia">Este intento fue anulado y no cuenta.</Alerta>
        <Link href={`/cursos/${cursoId}`}>Volver al curso</Link>
      </section>
    );
  }
  const restantes = estado.matricula.intentos_restantes;
  return (
    <section className={estilos.tarjeta} aria-labelledby="titulo-resultado">
      <p className={r.aprobado ? estilos.notaAprobada : estilos.notaDesaprobada}>
        <span className={estilos.oculto}>Nota: </span>
        <span>{formatoNota(r.nota)}</span>
        <span className={estilos.sobre}>/20</span>
      </p>
      <div className={r.aprobado ? estilos.veredictoExito : estilos.veredictoError}>
        <h2 id="titulo-resultado">
          {r.aprobado ? '¡Aprobaste la evaluación!' : 'Aún no alcanzas la nota mínima'}
        </h2>
        <p className={estilos.texto}>
          <strong>{r.aprobado ? 'Aprobado' : 'Desaprobado'}</strong> ·{' '}
          {r.aprobado
            ? `Respondiste ${r.correctas} de ${r.total} correctamente.`
            : `Respondiste ${r.correctas} de ${r.total}. Necesitas ${formatoNota(r.nota_minima)}/20. Repasa las lecciones.`}
        </p>
      </div>
      {intento.estado === 'expirado' ? (
        <Alerta tono="advertencia">
          Se acabó el tiempo: calificamos lo que respondiste. Las preguntas sin responder cuentan
          como incorrectas.
        </Alerta>
      ) : null}
      {r.mostrar_respuestas ? (
        <ol className={estilos.retro} aria-label="Respuestas">
          {intento.preguntas.map((p) => {
            const correctas = p.alternativas.filter((a) => a.es_correcta).map((a) => a.texto);
            return (
              <li key={p.pregunta_id} className={p.correcta ? estilos.bien : estilos.mal}>
                <p className={estilos.retroPregunta}>
                  <span aria-hidden="true">{p.correcta ? '✓' : '✗'}</span>{' '}
                  <span className={estilos.oculto}>
                    {p.correcta ? 'Correcta: ' : 'Incorrecta: '}
                  </span>
                  {p.enunciado}
                </p>
                <p>{p.correcta ? 'Correcto.' : `Respuesta correcta: ${correctas.join(', ')}`}</p>
                {p.retroalimentacion ? <p>{p.retroalimentacion}</p> : null}
              </li>
            );
          })}
        </ol>
      ) : null}
      {aviso ? <Alerta tono="error">{aviso}</Alerta> : null}
      <div className={estilos.acciones}>
        {r.aprobado ? (
          // HU-T08 (#70, decisión #156): el certificado se emite al aprobar (P-103 #201).
          <Link href="/certificados" className="fs-boton fs-boton--primario">
            Ver mi certificado
          </Link>
        ) : null}
        {r.aprobado ? <BotonEncuestaDelCurso cursoId={cursoId} /> : null}
        {!r.aprobado && estado.habilitada ? (
          <Boton cargando={abriendo} onClick={onNuevo}>
            Nuevo intento ({restantes} {restantes === 1 ? 'restante' : 'restantes'})
          </Boton>
        ) : null}
        {repetir}
        <Link href={`/cursos/${cursoId}`} className="fs-boton fs-boton--secundario">
          Volver al curso
        </Link>
      </div>
      {!r.aprobado && !estado.habilitada && estado.motivo ? (
        <p className={estilos.texto}>{estado.motivo.mensaje}</p>
      ) : null}
      {!r.aprobado && estado.matricula.puede_rendir_desde && !estado.motivo ? (
        <p className={estilos.texto}>
          Puede volver a rendir el {fechaHoraLima(estado.matricula.puede_rendir_desde)}.
        </p>
      ) : null}
    </section>
  );
}
