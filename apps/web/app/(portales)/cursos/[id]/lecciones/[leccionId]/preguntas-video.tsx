'use client';
/**
 * Preguntas dentro del video (T-124, pedido de NOVIT del 22/12/2026): lo pausan en su momento y se ven
 * como marcas en la línea de tiempo. Son de práctica: no se guardan ni cambian la nota (solo cuenta la
 * evaluación final). Por ahora solo las traen los videos de muestra, en un archivo junto a cada uno.
 */
import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import estilos from './preguntas-video.module.css';

export interface PreguntaVideo {
  /** Segundo del video en que se abre. */
  momento: number;
  pregunta: string;
  opciones: string[];
  /** Índice de la opción correcta. */
  correcta: number;
  bien: string;
  mal: string;
}

const SIN_PREGUNTAS: PreguntaVideo[] = [];
const VIDEO_CON_PREGUNTAS = /\/videos-muestra\/[a-z0-9-]+\.mp4$/;

/** Preguntas del video: `null` mientras se cargan; vacío si no tiene o no se pudieron cargar. */
export function usePreguntas(url: string): PreguntaVideo[] | null {
  const tiene = VIDEO_CON_PREGUNTAS.test(url);
  const [cargadas, setCargadas] = useState<{ url: string; lista: PreguntaVideo[] } | null>(null);
  useEffect(() => {
    if (!tiene) return;
    let vigente = true;
    const guardar = (lista: PreguntaVideo[]) => {
      if (vigente) setCargadas({ url, lista });
    };
    fetch(url.replace(/\.mp4$/, '.preguntas.json'))
      .then(async (r) => (r.ok ? ((await r.json()) as PreguntaVideo[]) : []))
      .then(guardar)
      .catch(() => {
        guardar([]);
      });
    return () => {
      vigente = false;
    };
  }, [url, tiene]);
  if (!tiene) return SIN_PREGUNTAS;
  return cargadas?.url === url ? cargadas.lista : null;
}

/** Portada del video de muestra: un cuadro suyo, en una imagen junto a él (T-154 #590). */
export const portadaDe = (url: string): string | undefined =>
  VIDEO_CON_PREGUNTAS.test(url) ? url.replace(/\.mp4$/, '.jpg') : undefined;

/** «1:05». */
export const reloj = (s: number) =>
  `${String(Math.floor(s / 60))}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const ICONOS = {
  reproducir: 'M7 4.5v15l12-7.5z',
  pausar: 'M6 5h4v14H6zM14 5h4v14h-4z',
  sonido: 'M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 0 1 0 7l1.4 1.4a7 7 0 0 0 0-9.8z',
  silencio: 'M4 9v6h4l5 4V5L8 9zM15.5 9.9l1.4-1.4 5 5-1.4 1.4zM20.5 8.5l1.4 1.4-5 5-1.4-1.4z',
  pantalla: 'M4 4h6v2H6v4H4zM14 4h6v6h-2V6h-4zM4 14h2v4h4v2H4zM18 14h2v6h-6v-2h4z',
};

function Boton({
  icono,
  etiqueta,
  onClick,
  referencia,
}: {
  icono: keyof typeof ICONOS;
  etiqueta: string;
  onClick: () => void;
  referencia?: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <button
      ref={referencia}
      type="button"
      className={estilos.boton}
      aria-label={etiqueta}
      onClick={onClick}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d={ICONOS[icono]} fill="currentColor" />
      </svg>
    </button>
  );
}

/** Controles del video con su línea de tiempo y una marca por pregunta. */
export function BarraVideo({
  video,
  marco,
  botonVer,
  preguntas,
  respondidas,
  bloqueada,
  onMarca,
  onBuscar,
  onSilenciar,
}: {
  video: RefObject<HTMLVideoElement | null>;
  marco: RefObject<HTMLDivElement | null>;
  botonVer: RefObject<HTMLButtonElement | null>;
  preguntas: readonly PreguntaVideo[];
  respondidas: ReadonlySet<number>;
  /** Con una pregunta abierta el video no avanza. */
  bloqueada: boolean;
  onMarca: (indice: number) => void;
  onBuscar: (segundo: number) => void;
  onSilenciar: (mudo: boolean) => void;
}) {
  const [estado, setEstado] = useState({ t: 0, dur: 0, pausado: true, mudo: false });

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const leer = () => {
      setEstado({
        t: v.currentTime,
        dur: Number.isFinite(v.duration) ? v.duration : 0,
        pausado: v.paused,
        mudo: v.muted,
      });
    };
    const eventos = ['timeupdate', 'seeking', 'durationchange', 'play', 'pause', 'volumechange'];
    for (const e of eventos) v.addEventListener(e, leer);
    leer();
    return () => {
      for (const e of eventos) v.removeEventListener(e, leer);
    };
  }, [video]);

  const { t, dur, pausado, mudo } = estado;
  const irA = (segundo: number) => {
    onBuscar(Math.max(0, Math.min(dur, segundo)));
  };
  const alternar = () => {
    const v = video.current;
    if (!v || bloqueada) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };
  return (
    <div className={estilos.barra}>
      <Boton
        referencia={botonVer}
        icono={pausado ? 'reproducir' : 'pausar'}
        etiqueta={pausado ? 'Reproducir' : 'Pausar'}
        onClick={alternar}
      />
      <span className={estilos.tiempo}>
        {reloj(t)} / {reloj(dur)}
      </span>
      <div className={estilos.linea}>
        <input
          type="range"
          min={0}
          max={dur || 1}
          step={0.1}
          value={Math.min(t, dur || 1)}
          disabled={bloqueada || dur === 0}
          aria-label="Línea de tiempo del video"
          aria-valuetext={`${reloj(t)} de ${reloj(dur)}`}
          style={{ '--visto': `${String(dur ? (t / dur) * 100 : 0)}%` } as React.CSSProperties}
          onChange={(e) => {
            irA(Number(e.target.value));
          }}
          onKeyDown={(e) => {
            // Con el paso de 0.1 s para el arrastre, las flechas avanzarían muy poco.
            const salto = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
            if (salto === undefined) return;
            e.preventDefault();
            irA(t + salto);
          }}
        />
        {dur > 0
          ? preguntas.map((p, i) => (
              <button
                key={p.momento}
                type="button"
                className={estilos.marca}
                data-respondida={respondidas.has(i)}
                style={{ '--en': p.momento / dur } as React.CSSProperties}
                disabled={bloqueada}
                aria-label={`Pregunta ${String(i + 1)}, en ${reloj(p.momento)}${respondidas.has(i) ? ', respondida' : ''}`}
                title={`Pregunta ${String(i + 1)} · ${reloj(p.momento)}`}
                onClick={() => {
                  onMarca(i);
                }}
              >
                <span aria-hidden="true">{respondidas.has(i) ? '✓' : '?'}</span>
              </button>
            ))
          : null}
      </div>
      <Boton
        icono={mudo ? 'silencio' : 'sonido'}
        etiqueta={mudo ? 'Activar sonido' : 'Silenciar'}
        onClick={() => {
          onSilenciar(!mudo);
        }}
      />
      {/* El iPhone no la permite en este recuadro. La barra solo se dibuja en el navegador. */}
      {document.fullscreenEnabled ? (
        <Boton
          icono="pantalla"
          etiqueta="Pantalla completa"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void marco.current?.requestFullscreen().catch(() => undefined);
          }}
        />
      ) : null}
    </div>
  );
}

/** Pregunta abierta sobre el video. Se puede intentar de nuevo hasta acertar. */
export function VentanaPregunta({
  pregunta,
  numero,
  total,
  onContinuar,
}: {
  pregunta: PreguntaVideo;
  numero: number;
  total: number;
  onContinuar: () => void;
}) {
  const [elegida, setElegida] = useState<number | null>(null);
  const id = useId();
  const titulo = useRef<HTMLHeadingElement>(null);
  const continuar = useRef<HTMLButtonElement>(null);
  const acerto = elegida === pregunta.correcta;

  useEffect(() => {
    titulo.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (acerto) continuar.current?.focus();
  }, [acerto]);

  return (
    <div className={estilos.velo}>
      <section role="dialog" aria-labelledby={id} className={estilos.ventana}>
        <p className={estilos.paso}>
          Pregunta {numero} de {total} · Práctica, no cambia tu nota
        </p>
        <h2 id={id} ref={titulo} tabIndex={-1}>
          {pregunta.pregunta}
        </h2>
        <div className={estilos.opciones}>
          {pregunta.opciones.map((o, i) => (
            <button
              key={o}
              type="button"
              className={estilos.opcion}
              data-estado={elegida !== i ? undefined : acerto ? 'bien' : 'mal'}
              aria-pressed={elegida === i}
              disabled={acerto && elegida !== i}
              onClick={() => {
                setElegida(i);
              }}
            >
              {o}
            </button>
          ))}
        </div>
        <p role="status" className={estilos.respuesta} data-estado={acerto ? 'bien' : 'mal'}>
          {elegida === null ? null : (
            <>
              <strong>{acerto ? '✓ Correcto.' : '✕ Intenta de nuevo.'}</strong>{' '}
              {acerto ? pregunta.bien : pregunta.mal}
            </>
          )}
        </p>
        {acerto ? (
          <button
            ref={continuar}
            type="button"
            className="fs-boton fs-boton--primario"
            onClick={onContinuar}
          >
            Continuar
          </button>
        ) : null}
      </section>
    </div>
  );
}
