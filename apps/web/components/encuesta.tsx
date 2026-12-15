'use client';
/**
 * Encuesta de satisfacción del curso (HU-T07, #84; prototipo «NOVIT Learning», pantalla
 * «encuesta»): una pregunta por categoría con estrellas, caritas o 0 a 10, el comentario libre final
 * y «Enviar encuesta →». La usan el enlace personal (/e/{token}) y la plataforma
 * (/encuestas/{envio_id}). Al terminar ofrece, opcional, la reseña pública del curso: la encuesta es
 * privada (RN-ENC-11) y la reseña, independiente (HU-T04 #64, P-148 #294).
 */
import { Alerta, Boton } from '@novit/ui';
import Link from 'next/link';
import { type SubmitEvent, useId, useState } from 'react';
import {
  CARITAS,
  COMENTARIO_MAX,
  type CuerpoRespuesta,
  type EncuestaParaResponder,
  type EncuestaRespondida,
  type PreguntaEncuesta,
  preguntasTexto,
} from '../lib/encuestas';
import { mensajeDe, type Respuesta } from '../lib/sesion';
import estilos from './encuesta.module.css';

/** RN-ENC-08 en la pantalla; la API valida lo mismo (P-148). */
const FALTAN = 'Responde todas las preguntas.';

export function FormularioEncuesta({
  encuesta,
  enviar,
}: {
  encuesta: EncuestaParaResponder;
  enviar: (cuerpo: CuerpoRespuesta) => Promise<Respuesta<EncuestaRespondida>>;
}) {
  const [valores, setValores] = useState<Record<string, number>>({});
  const [comentario, setComentario] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cerrada, setCerrada] = useState<string | null>(null);
  const [respondida, setRespondida] = useState<EncuestaRespondida | null>(null);
  const idComentario = useId();

  const total = encuesta.preguntas.length;
  const respondidas = encuesta.preguntas.filter((p) => valores[p.id] !== undefined).length;

  async function alEnviar(evento: SubmitEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (respondidas < total) {
      setError(FALTAN);
      return;
    }
    setEnviando(true);
    setError(null);
    const texto = comentario.trim();
    const r = await enviar({
      respuestas: encuesta.preguntas.map((p) => ({
        pregunta_id: p.id,
        valor: valores[p.id] as number,
      })),
      comentario: texto === '' ? null : texto,
    });
    setEnviando(false);
    if (r.ok) setRespondida(r.datos);
    else if (r.estado === 410) setCerrada(r.error.mensaje);
    else setError(mensajeDe(r.error));
  }

  if (respondida) return <Gracias cursoId={respondida.curso.id} />;
  if (cerrada) return <EncuestaCerrada mensaje={cerrada} />;

  return (
    <form className={estilos.encuesta} onSubmit={(e) => void alEnviar(e)} noValidate>
      <header className={estilos.cabecera}>
        <p className={estilos.antetitulo}>
          ENCUESTA RÁPIDA · {preguntasTexto(total).toUpperCase()} · 1 MINUTO
        </p>
        <h1 className={estilos.titulo}>¿Qué te pareció el curso?</h1>
        <p className={estilos.curso}>{encuesta.curso.titulo}</p>
      </header>
      <div className={estilos.cuerpo}>
        <p className={estilos.privada}>
          Hola {encuesta.nombre}, tus respuestas son privadas y nos ayudan a mejorar los cursos.
        </p>
        {encuesta.preguntas.map((p, i) => (
          <Pregunta
            key={p.id}
            pregunta={p}
            numero={i + 1}
            valor={valores[p.id]}
            onElegir={(v) => {
              setValores((prev) => ({ ...prev, [p.id]: v }));
            }}
          />
        ))}
        <div className={estilos.pregunta}>
          <label htmlFor={idComentario} className={estilos.texto}>
            ¿Algo que quieras agregar? <span className={estilos.opcional}>(opcional)</span>
          </label>
          <textarea
            id={idComentario}
            className={estilos.comentario}
            value={comentario}
            maxLength={COMENTARIO_MAX}
            placeholder="Cuéntanos qué mejorarías o qué te gustó…"
            onChange={(e) => {
              setComentario(e.target.value);
            }}
          />
          <p className={estilos.contador} aria-live="polite">
            {comentario.length.toLocaleString('es-PE')} de {COMENTARIO_MAX.toLocaleString('es-PE')}{' '}
            caracteres
          </p>
        </div>
        {error ? <Alerta tono="error">{error}</Alerta> : null}
        <div className={estilos.enviar}>
          <Boton type="submit" cargando={enviando}>
            Enviar encuesta →
          </Boton>
          <p className={estilos.progreso} aria-live="polite">
            {respondidas} de {total} respondidas
          </p>
        </div>
      </div>
    </form>
  );
}

function Pregunta({
  pregunta,
  numero,
  valor,
  onElegir,
}: {
  pregunta: PreguntaEncuesta;
  numero: number;
  valor: number | undefined;
  onElegir: (valor: number) => void;
}) {
  const nombre = useId();
  const opciones =
    pregunta.tipo_respuesta === 'estrellas'
      ? [1, 2, 3, 4, 5].map((n) => ({
          valor: n,
          visible: '★',
          etiqueta: n === 1 ? '1 estrella' : `${n} estrellas`,
          activa: valor !== undefined && n <= valor,
        }))
      : pregunta.tipo_respuesta === 'caritas'
        ? CARITAS.map((c) => ({
            valor: c.valor,
            visible: c.emoji,
            etiqueta: c.nombre,
            activa: valor === c.valor,
          }))
        : Array.from({ length: 11 }, (_, n) => ({
            valor: n,
            visible: String(n),
            etiqueta: String(n),
            activa: valor === n,
          }));
  const clase = {
    estrellas: estilos.estrella,
    caritas: estilos.carita,
    nps: estilos.numero,
  }[pregunta.tipo_respuesta];

  return (
    <fieldset className={estilos.pregunta}>
      <legend className={estilos.leyenda}>
        <span className={estilos.categoria}>{pregunta.categoria}</span>
        <span className={estilos.texto}>
          <span className={estilos.oculto}>Pregunta {numero}: </span>
          {pregunta.texto}
        </span>
      </legend>
      <div className={estilos.opciones}>
        {opciones.map((o) => (
          <label
            key={o.valor}
            className={`${clase} ${o.activa ? estilos.activa : ''} ${valor === o.valor ? estilos.elegida : ''}`}
          >
            <input
              type="radio"
              className={estilos.oculto}
              name={nombre}
              value={o.valor}
              checked={valor === o.valor}
              onChange={() => {
                onElegir(o.valor);
              }}
            />
            <span aria-hidden="true">{o.visible}</span>
            <span className={estilos.oculto}>{o.etiqueta}</span>
          </label>
        ))}
        {pregunta.tipo_respuesta === 'nps' ? (
          <span className={estilos.ayuda}>0 = nada · 10 = totalmente</span>
        ) : null}
      </div>
    </fieldset>
  );
}

/** Al terminar: gracias y, opcional, la reseña pública del curso (P-148: /cursos/{id}?resena=1). */
function Gracias({ cursoId }: { cursoId: string }) {
  return (
    <section className={estilos.gracias} aria-labelledby="titulo-gracias">
      <p className={estilos.check} aria-hidden="true">
        ✅
      </p>
      <h1 id="titulo-gracias" className={estilos.graciasTitulo}>
        ¡Gracias por tu opinión!
      </h1>
      <p className={estilos.graciasTexto}>
        Tus respuestas ayudan a mejorar los cursos para todo tu equipo. Se registraron
        correctamente.
      </p>
      <div className={estilos.acciones}>
        <Link href="/certificados" className="fs-boton fs-boton--primario">
          Ver mis certificados
        </Link>
        <Link
          href={`/cursos/${encodeURIComponent(cursoId)}?resena=1`}
          className="fs-boton fs-boton--secundario"
        >
          <span aria-hidden="true">★</span> Publicar una reseña del curso
        </Link>
      </div>
      <p className={estilos.nota}>
        La encuesta es privada. Si quieres, también puedes dejar una reseña pública para tus
        compañeros.
      </p>
    </section>
  );
}

/** RN-ENC-06: «Esta encuesta ya fue respondida.» / «Este enlace venció.» (410). */
export function EncuestaCerrada({ mensaje }: { mensaje: string }) {
  return (
    <section className={estilos.gracias} aria-labelledby="titulo-cerrada">
      <h1 id="titulo-cerrada" className={estilos.graciasTitulo}>
        {mensaje}
      </h1>
      <p className={estilos.graciasTexto}>
        Gracias por tu interés. Puedes revisar tus cursos y certificados en la plataforma.
      </p>
      <div className={estilos.acciones}>
        <Link href="/certificados" className="fs-boton fs-boton--secundario">
          Ver mis certificados
        </Link>
      </div>
    </section>
  );
}
