'use client';
/** Preguntas por intento (RN-EVA-01): 5, 10 o 20 en un clic, u otra cantidad de 5 a 50 (#565). */
import { OPCIONES_SORTEO } from '@novit/reglas';
import { CampoTexto } from '@novit/ui';
import { useId, useState } from 'react';
import estilos from './selector-preguntas.module.css';

const OPCIONES: readonly number[] = OPCIONES_SORTEO;

/** RN-EVA-03: correctas necesarias para llegar a la nota mínima sobre 20 (un decimal). */
export function correctasParaAprobar(preguntas: number, notaMinima: number): number {
  for (let correctas = 0; correctas < preguntas; correctas += 1) {
    if (Math.round((correctas / preguntas) * 200) / 10 >= notaMinima) return correctas;
  }
  return preguntas;
}

export function SelectorPreguntas({
  valor,
  enBanco,
  notaMinima,
  error,
  alCambiar,
}: {
  valor: string;
  enBanco: number;
  notaMinima: number | null;
  error?: string | undefined;
  alCambiar: (valor: string) => void;
}) {
  const id = useId();
  const conocida = OPCIONES.includes(Number(valor));
  const [otra, setOtra] = useState(!conocida);
  const abierta = otra || !conocida;
  const nota = notaMinima !== null && notaMinima >= 11 && notaMinima <= 20 ? notaMinima : null;

  return (
    <fieldset className={estilos.grupo}>
      <legend className="fs-campo__etiqueta">Preguntas de la evaluación</legend>
      <div className={estilos.opciones}>
        {OPCIONES.map((n) => {
          const alcanza = n <= enBanco;
          return (
            <label key={n} className={estilos.opcion}>
              <input
                type="radio"
                name={`${id}-preguntas`}
                aria-label={`${String(n)} preguntas`}
                aria-describedby={`${id}-${String(n)}`}
                checked={!abierta && Number(valor) === n}
                disabled={!alcanza}
                onChange={() => {
                  setOtra(false);
                  alCambiar(String(n));
                }}
              />
              <b className={estilos.numero}>{n}</b>
              <span>preguntas</span>
              <small id={`${id}-${String(n)}`} className={estilos.detalle}>
                {!alcanza
                  ? `El banco solo tiene ${String(enBanco)}`
                  : nota === null
                    ? 'Al azar del banco'
                    : `Aprueba con ${String(correctasParaAprobar(n, nota))} correctas`}
              </small>
            </label>
          );
        })}
        <label className={estilos.opcion}>
          <input
            type="radio"
            name={`${id}-preguntas`}
            aria-label="Otra cantidad"
            checked={abierta}
            onChange={() => {
              setOtra(true);
            }}
          />
          <b className={estilos.numero}>#</b>
          <span>Otra cantidad</span>
          <small className={estilos.detalle}>De 5 a 50</small>
        </label>
      </div>
      {abierta ? (
        <CampoTexto
          etiqueta="Preguntas por intento"
          name="cantidad_sorteo"
          inputMode="numeric"
          required
          value={valor}
          ayuda={`De 5 a 50, sin pasar de las ${String(enBanco)} preguntas del banco.`}
          error={error}
          onChange={(e) => {
            alCambiar(e.target.value);
          }}
        />
      ) : error ? (
        <p className="fs-campo__error" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
