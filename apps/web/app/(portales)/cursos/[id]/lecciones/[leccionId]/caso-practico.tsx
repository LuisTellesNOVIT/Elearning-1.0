'use client';
/**
 * Caso práctico (T-125): una situación con decisiones, una por pantalla. Se escribe en el editor como
 * cualquier lectura: cada decisión es un título <h3> seguido de una lista numerada; en cada opción va
 * una cita <blockquote> con su explicación, y la correcta va en negrita. Sin ese formato se muestra
 * como lectura. Se completa al resolver la última decisión, que es su final (RN-PRO-02).
 */
import { Icono } from '@novit/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMarca } from '../../../../../../components/marca';
import { LeccionTexto } from './contenidos';
import estilos from './caso-practico.module.css';

export interface Decision {
  pregunta: string;
  opciones: { texto: string; porque: string; correcta: boolean }[];
}

export interface Caso {
  situacion: string;
  decisiones: Decision[];
  cierre: string;
}

const limpio = (n: Node | null) => (n?.textContent ?? '').replace(/\s+/g, ' ').trim();

/** Lee el caso desde el HTML ya saneado; null si no tiene el formato de decisiones. */
export function leerCaso(html: string): Caso | null {
  const cuerpo = new DOMParser().parseFromString(html, 'text/html').body;
  const caso: Caso = { situacion: '', decisiones: [], cierre: '' };
  const nodos = Array.from(cuerpo.children);
  for (let i = 0; i < nodos.length; i++) {
    const [n, lista] = [nodos[i], nodos[i + 1]];
    if (!n) continue;
    if (n.tagName !== 'H3' || lista?.tagName !== 'OL') {
      if (caso.decisiones.length === 0) caso.situacion += n.outerHTML;
      else caso.cierre += n.outerHTML;
      continue;
    }
    const opciones = Array.from(lista.children).map((li) => {
      const cita = li.querySelector('blockquote');
      const porque = limpio(cita);
      cita?.remove();
      return { texto: limpio(li), porque, correcta: li.querySelector('strong, b') !== null };
    });
    if (opciones.length < 2 || opciones.filter((o) => o.correcta).length !== 1) return null;
    caso.decisiones.push({ pregunta: limpio(n), opciones });
    i++;
  }
  return caso.decisiones.length > 0 ? caso : null;
}

export function CasoPractico({ html, onFinal }: { html: string; onFinal: () => void }) {
  const caso = useMemo(() => leerCaso(html), [html]);
  if (caso === null) return <LeccionTexto html={html} onFinal={onFinal} />;
  return <Resolver caso={caso} onFinal={onFinal} />;
}

function Resolver({ caso, onFinal }: { caso: Caso; onFinal: () => void }) {
  const total = caso.decisiones.length;
  const deSalud = useMarca().tipo === 'iafas';
  const [paso, setPaso] = useState(0);
  const [elegida, setElegida] = useState<number | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const seguir = useRef<HTMLButtonElement>(null);
  const movido = useRef(false);
  const actual = caso.decisiones[paso];
  const opcion = elegida === null ? undefined : actual?.opciones[elegida];
  const acerto = opcion?.correcta === true;

  useEffect(() => {
    if (movido.current) titulo.current?.focus();
  }, [paso]);
  useEffect(() => {
    if (acerto) seguir.current?.focus();
  }, [acerto]);

  const ir = (n: number) => {
    movido.current = true;
    setElegida(null);
    setPaso(n);
    if (n === total) onFinal();
  };

  return (
    <article className={estilos.caso}>
      <div className={estilos.situacion}>
        <span className={estilos.icono} aria-hidden="true">
          <Icono nombre={deSalud ? 'perfil' : 'casco'} tamano={26} />
        </span>
        <div>
          <h3>La situación</h3>
          <div dangerouslySetInnerHTML={{ __html: caso.situacion }} />
        </div>
      </div>
      <ol className={estilos.pasos} aria-label="Avance del caso">
        {caso.decisiones.map((d, i) => (
          <li key={d.pregunta} data-estado={i < paso ? 'hecho' : i === paso ? 'actual' : undefined}>
            <span className={estilos.oculto}>
              Decisión {i + 1} de {total}
              {i < paso ? ', resuelta' : i === paso ? ', actual' : ''}
            </span>
          </li>
        ))}
      </ol>
      {actual ? (
        <section className={estilos.decision} aria-labelledby="decision-actual">
          <p className={estilos.numero}>
            Decisión {paso + 1} de {total}
          </p>
          <h3 id="decision-actual" ref={titulo} tabIndex={-1}>
            {actual.pregunta}
          </h3>
          <div className={estilos.opciones}>
            {actual.opciones.map((o, i) => (
              <button
                key={o.texto}
                type="button"
                aria-pressed={elegida === i}
                disabled={acerto && elegida !== i}
                data-estado={elegida !== i ? undefined : acerto ? 'bien' : 'mal'}
                onClick={() => {
                  setElegida(i);
                }}
              >
                <span aria-hidden="true">{String.fromCharCode(65 + i)}</span>
                {o.texto}
              </button>
            ))}
          </div>
          <p role="status" className={estilos.respuesta} data-estado={acerto ? 'bien' : 'mal'}>
            {opcion ? (
              <>
                <strong>{acerto ? '✓ Buena decisión.' : '✕ Piénsalo otra vez.'}</strong>{' '}
                {opcion.porque}
              </>
            ) : null}
          </p>
          {acerto ? (
            <button
              ref={seguir}
              type="button"
              className="fs-boton fs-boton--primario"
              onClick={() => {
                ir(paso + 1);
              }}
            >
              {paso + 1 === total ? 'Terminar el caso' : 'Siguiente decisión →'}
            </button>
          ) : null}
        </section>
      ) : (
        <section className={estilos.cierre}>
          <h3 ref={titulo} tabIndex={-1}>
            Caso resuelto
          </h3>
          <ul>
            {caso.decisiones.map((d) => (
              <li key={d.pregunta}>{d.opciones.find((o) => o.correcta)?.texto}</li>
            ))}
          </ul>
          <div dangerouslySetInnerHTML={{ __html: caso.cierre }} />
          <button
            type="button"
            className="fs-boton fs-boton--secundario"
            onClick={() => {
              ir(0);
            }}
          >
            Repetir el caso
          </button>
        </section>
      )}
    </article>
  );
}
