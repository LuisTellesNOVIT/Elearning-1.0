import type { PreguntaLocal } from './configuracion';
import type { TipoRespuesta } from './api';
import estilos from './encuestas.module.css';

const NPS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** Cómo ve el trabajador la escala de la pregunta (prototipo). Decorativa: el texto lleva el tipo. */
export function Escala({ tipo }: { tipo: TipoRespuesta }) {
  if (tipo === 'caritas') {
    return (
      <div className={estilos.escala} aria-hidden="true">
        😞 😐 😀
      </div>
    );
  }
  if (tipo === 'nps') {
    return (
      <div className={estilos.escalaNps} aria-hidden="true">
        {NPS.map((n) => (
          <span key={n} className={estilos.npsNumero}>
            {n}
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className={`${estilos.escala} ${estilos.escalaEstrellas}`} aria-hidden="true">
      ★★★★★
    </div>
  );
}

/** La encuesta como la ve el trabajador en el celular; el comentario libre va siempre al final. */
export function VistaCelular({
  preguntas,
  curso = 'Uso correcto de EPP',
}: {
  preguntas: readonly Pick<PreguntaLocal, 'clave' | 'texto' | 'tipo'>[];
  curso?: string;
}) {
  return (
    <div className={estilos.celular}>
      <div className={estilos.celularCabecera}>
        <p className={estilos.celularMeta}>
          ENCUESTA · {preguntas.length} {preguntas.length === 1 ? 'PREGUNTA' : 'PREGUNTAS'} · 1 MIN
        </p>
        <p className={estilos.celularTitulo}>¿Qué te pareció «{curso}»?</p>
      </div>
      <ol className={estilos.celularLista}>
        {preguntas.map((p, i) => (
          <li key={p.clave} className={estilos.celularPregunta}>
            <p className={estilos.celularTexto}>
              {i + 1}. {p.texto.trim() === '' ? '…' : p.texto}
            </p>
            <Escala tipo={p.tipo} />
          </li>
        ))}
      </ol>
      <div className={estilos.celularComentario}>
        <p className={estilos.celularTexto}>¿Algo más que quieras contarnos?</p>
        <div className={estilos.celularCaja} aria-hidden="true" />
      </div>
      <button type="button" className={estilos.celularEnviar} disabled>
        Enviar encuesta
      </button>
    </div>
  );
}
