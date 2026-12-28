'use client';
/** «¿Qué quieres cuidar hoy?» (T-173 #626): cada tema muestra su escena y sus cursos. */
import { type KeyboardEvent, useRef, useState } from 'react';
import { CURSOS, TEMAS, type Tema } from './datos';
import estilos from './landing.module.css';

export function TemasSalud() {
  const [elegido, setElegido] = useState<Tema>('corazon');
  const pestanas = useRef(new Map<Tema, HTMLButtonElement>());
  const tema = TEMAS.find((t) => t.clave === elegido) ?? TEMAS[0];
  if (!tema) return null;

  /** Flechas, Inicio y Fin mueven el foco y eligen, como en las pestañas de la plataforma. */
  function alTeclear(evento: KeyboardEvent) {
    const i = TEMAS.findIndex((t) => t.clave === elegido);
    const destino = {
      ArrowRight: (i + 1) % TEMAS.length,
      ArrowLeft: (i - 1 + TEMAS.length) % TEMAS.length,
      Home: 0,
      End: TEMAS.length - 1,
    }[evento.key];
    const nuevo = destino === undefined ? undefined : TEMAS[destino];
    if (!nuevo) return;
    evento.preventDefault();
    setElegido(nuevo.clave);
    pestanas.current.get(nuevo.clave)?.focus();
  }

  return (
    <div className={estilos.temas} data-tema={tema.clave}>
      <div className={estilos.temasLista} role="tablist" aria-labelledby="titulo-temas">
        {TEMAS.map((t) => (
          <button
            key={t.clave}
            ref={(e) => {
              if (e) pestanas.current.set(t.clave, e);
            }}
            type="button"
            role="tab"
            id={`tema-${t.clave}`}
            aria-selected={t.clave === elegido}
            aria-controls="panel-tema"
            tabIndex={t.clave === elegido ? 0 : -1}
            onClick={() => {
              setElegido(t.clave);
            }}
            onKeyDown={alTeclear}
          >
            {t.etiqueta}
          </button>
        ))}
      </div>
      <div
        id="panel-tema"
        role="tabpanel"
        aria-labelledby={`tema-${tema.clave}`}
        className={estilos.panel}
      >
        <div key={tema.clave} className={estilos.panelEscena}>
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG propio, decorativo */}
          <img src={`/marca/sanna/${tema.clave}.svg`} alt="" />
        </div>
        <div className={estilos.panelTexto}>
          <h3>{tema.titulo}</h3>
          <p>{tema.texto}</p>
          <ul>
            {CURSOS.filter((c) => c.tema === tema.clave).map((c) => (
              <li key={c.codigo}>
                <span>{c.titulo}</span>
                <span className={c.disponible ? estilos.disponible : estilos.pronto}>
                  {c.disponible ? 'Disponible' : 'Próximamente'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
