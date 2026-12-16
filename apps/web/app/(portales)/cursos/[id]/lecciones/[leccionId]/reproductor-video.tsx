'use client';
/**
 * Video de la lección (HU-T05, #65). RN-PRO-04: no se adelanta más allá del punto máximo visto la
 * primera vez (sí se retrocede) y las velocidades van de 0.75× a 2×. RN-PRO-02: se completa al 90 %.
 * RN-PRO-06: el avance se guarda cada 10 segundos, al pausar y al salir. Subtítulos en español y
 * quechua (decisión #47) y transcripción. La lista HLS de RN-CUR-07 espera a #161: usa el MP4.
 *
 * Sin señal, el navegador sigue con lo que ya descargó, pero tras unos 30 s de reintentos deja el
 * video con error de red y no vuelve a pedirlo; el error puede aparecer recién al buscar otro punto,
 * con la señal ya de vuelta. Con la conexión de vuelta se carga de nuevo en el mismo segundo y, si
 * la persona lo estaba viendo, sigue reproduciéndose (CP-PRO-18, T-68 #402).
 */
import {
  INTERVALO_GUARDADO_MS,
  MARGEN_AVANCE_SEG,
  porcentajeVisto,
  posicionPermitida,
  UMBRAL_VIDEO_PCT,
  velocidadPermitida,
  VELOCIDADES,
} from '@novit/reglas';
import { type RefObject, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import type { AvanceEnviado, Reproducir } from '../../../../../../lib/reproductor';
import estilos from './reproductor.module.css';

export interface ControlVideo {
  /** Segundo actual del video. */
  tiempo(): number;
  /** Va a un segundo, sin pasar del máximo visto la primera vez (RN-PRO-04). */
  ir(segundo: number): void;
}

const etiquetaVelocidad = (v: number) => `${String(v)}×`;

/** MediaError.MEDIA_ERR_NETWORK: el navegador dejó de poder descargar el video. */
export const ERROR_RED_VIDEO = 2;

export function ReproductorVideo({
  video,
  titulo,
  posicionInicial,
  completada,
  onAvance,
  onTiempo,
  control,
}: {
  video: NonNullable<Reproducir['video']>;
  titulo: string;
  posicionInicial: number;
  completada: boolean;
  onAvance: (avance: AvanceEnviado, alSalir?: boolean) => void;
  onTiempo: (segundo: number) => void;
  control: RefObject<ControlVideo | null>;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const maximo = useRef(posicionInicial);
  const enviado = useRef({ posicion: posicionInicial, pct: -1 });
  const completadaRef = useRef(completada);
  const avanceRef = useRef(onAvance);
  const tiempoRef = useRef(onTiempo);
  const [velocidad, setVelocidad] = useState(1);
  const [idioma, setIdioma] = useState('');
  const [verTranscripcion, setVerTranscripcion] = useState(false);
  const [aviso, setAviso] = useState('');
  const [pistas, setPistas] = useState<Record<string, string>>({});
  const id = useId();

  useEffect(() => {
    completadaRef.current = completada;
    avanceRef.current = onAvance;
    tiempoRef.current = onTiempo;
  });

  useImperativeHandle(control, () => ({
    tiempo: () => ref.current?.currentTime ?? 0,
    ir: (segundo: number) => {
      const v = ref.current;
      if (!v) return;
      v.currentTime = posicionPermitida(segundo, maximo.current, completadaRef.current);
      v.focus();
    },
  }));

  // Subtítulos: el WebVTT se descarga con su URL firmada y se usa como pista local.
  useEffect(() => {
    let vigente = true;
    const creadas: string[] = [];
    void Promise.all(
      video.subtitulos.map(async (s) => {
        try {
          const r = await fetch(s.url);
          if (!r.ok) return [s.idioma, s.url] as const;
          const local = URL.createObjectURL(new Blob([await r.text()], { type: 'text/vtt' }));
          creadas.push(local);
          return [s.idioma, local] as const;
        } catch {
          return [s.idioma, s.url] as const;
        }
      }),
    ).then((pares) => {
      if (vigente) setPistas(Object.fromEntries(pares));
    });
    return () => {
      vigente = false;
      for (const u of creadas) URL.revokeObjectURL(u);
    };
  }, [video.subtitulos]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    for (const pista of Array.from(v.textTracks)) {
      pista.mode = pista.language === idioma ? 'showing' : 'disabled';
    }
  }, [idioma, pistas]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;

    const pct = () => porcentajeVisto(maximo.current, v.duration);
    /** Guarda si hay algo nuevo (RN-PRO-06: el valor mayor gana en la API). */
    const guardar = (alSalir = false) => {
      const posicion = Math.floor(maximo.current);
      const visto = pct();
      if (posicion === enviado.current.posicion && visto <= enviado.current.pct) return;
      enviado.current = { posicion, pct: visto };
      avanceRef.current({ posicion_seg: posicion, pct_visto: visto }, alSalir);
    };

    /** Segundo donde retomar al recargar el video tras perder la conexión (CP-PRO-18). */
    let reanudarEn: number | null = null;
    /** Hubo un corte de red desde la última recarga: solo entonces se recarga (sin bucles). */
    let huboCorte = !navigator.onLine;
    /** La persona le dio reproducir y no lo pausó ella: el error de red también lo pausa. */
    let quiereVer = false;
    /** Al terminar de recargar, sigue reproduciendo. */
    let seguirViendo = false;

    const alCargar = () => {
      // Retoma donde quedó (RN-PRO-06) o, tras un corte, donde estaba.
      const desde = reanudarEn ?? posicionInicial;
      reanudarEn = null;
      if (desde > 0 && Number.isFinite(v.duration)) {
        v.currentTime = Math.min(desde, v.duration);
      }
      if (seguirViendo) {
        seguirViendo = false;
        void v.play().catch(() => undefined);
      }
    };
    const alCortarse = () => {
      huboCorte = true;
    };
    /** Tras un corte, el error de red del navegador no se arregla solo: se vuelve a cargar. */
    const recuperar = () => {
      if (!huboCorte || !navigator.onLine) return;
      if (v.error?.code !== ERROR_RED_VIDEO) return;
      huboCorte = false;
      reanudarEn = v.currentTime;
      seguirViendo = quiereVer;
      v.load();
    };
    const alAvanzar = () => {
      const t = v.currentTime;
      if (!v.seeking && t <= maximo.current + MARGEN_AVANCE_SEG) {
        const antes = pct();
        maximo.current = Math.max(maximo.current, t);
        // RN-PRO-02: al cruzar el 90 % se guarda de inmediato para marcarla «Completada».
        if (antes < UMBRAL_VIDEO_PCT && pct() >= UMBRAL_VIDEO_PCT) guardar();
      }
      tiempoRef.current(t);
    };
    const alBuscar = () => {
      // RN-PRO-04: la primera vez no se adelanta más allá de lo visto; retroceder sí se puede.
      const permitido = posicionPermitida(v.currentTime, maximo.current, completadaRef.current);
      if (v.currentTime > permitido + 0.5) {
        v.currentTime = permitido;
        setAviso(
          'Puedes adelantar solo hasta donde ya viste. Después de completarla, podrás ir a cualquier punto.',
        );
      }
    };
    const alCambiarVelocidad = () => {
      const permitida = velocidadPermitida(v.playbackRate);
      if (permitida !== v.playbackRate) v.playbackRate = permitida;
      setVelocidad(v.playbackRate);
    };
    const alReproducir = () => {
      quiereVer = true;
    };
    const alPausar = () => {
      if (v.error === null) quiereVer = false;
      guardar();
    };
    const alTerminar = () => {
      quiereVer = false;
      guardar();
    };
    const alOcultar = () => {
      if (document.visibilityState === 'hidden') guardar(true);
    };
    const alSalir = () => {
      guardar(true);
    };

    v.addEventListener('loadedmetadata', alCargar);
    v.addEventListener('error', recuperar);
    window.addEventListener('offline', alCortarse);
    window.addEventListener('online', recuperar);
    v.addEventListener('timeupdate', alAvanzar);
    v.addEventListener('seeking', alBuscar);
    v.addEventListener('ratechange', alCambiarVelocidad);
    v.addEventListener('play', alReproducir);
    v.addEventListener('pause', alPausar);
    v.addEventListener('ended', alTerminar);
    document.addEventListener('visibilitychange', alOcultar);
    window.addEventListener('pagehide', alSalir);
    if (v.readyState >= 1) alCargar();
    // RN-PRO-06: cada 10 segundos mientras se reproduce.
    const intervalo = window.setInterval(() => {
      if (!v.paused) guardar();
    }, INTERVALO_GUARDADO_MS);
    return () => {
      window.clearInterval(intervalo);
      v.removeEventListener('loadedmetadata', alCargar);
      v.removeEventListener('error', recuperar);
      window.removeEventListener('offline', alCortarse);
      window.removeEventListener('online', recuperar);
      v.removeEventListener('timeupdate', alAvanzar);
      v.removeEventListener('seeking', alBuscar);
      v.removeEventListener('ratechange', alCambiarVelocidad);
      v.removeEventListener('play', alReproducir);
      v.removeEventListener('pause', alPausar);
      v.removeEventListener('ended', alTerminar);
      document.removeEventListener('visibilitychange', alOcultar);
      window.removeEventListener('pagehide', alSalir);
      guardar(true);
    };
  }, [posicionInicial]);

  function cambiarVelocidad(v: number) {
    setVelocidad(v);
    if (ref.current) ref.current.playbackRate = velocidadPermitida(v);
  }

  const transcripcion =
    video.subtitulos.find((s) => s.idioma === idioma && s.transcripcion)?.transcripcion ??
    video.subtitulos.find((s) => s.transcripcion)?.transcripcion ??
    null;

  return (
    <>
      <div className={estilos.marcoVideo}>
        <video
          ref={ref}
          src={video.url}
          controls
          playsInline
          preload="metadata"
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          aria-label={`Video: ${titulo}`}
          aria-describedby={`${id}-ayuda`}
        >
          {video.subtitulos.map((s) =>
            pistas[s.idioma] ? (
              <track
                key={s.idioma}
                kind="subtitles"
                srcLang={s.idioma}
                label={s.etiqueta}
                src={pistas[s.idioma]}
              />
            ) : null,
          )}
        </video>
      </div>
      <p id={`${id}-ayuda`} className={estilos.oculto}>
        La primera vez puedes retroceder, pero no adelantar más allá de lo que ya viste.
      </p>
      <p role="status" aria-live="polite" className={aviso ? estilos.meta : estilos.oculto}>
        {aviso}
      </p>
      <div className={estilos.controles}>
        <fieldset className={estilos.velocidades}>
          <legend>Velocidad</legend>
          {VELOCIDADES.map((v) => (
            <label key={v} className={estilos.velocidad}>
              <input
                type="radio"
                name={`${id}-velocidad`}
                value={v}
                checked={velocidad === v}
                onChange={() => {
                  cambiarVelocidad(v);
                }}
              />
              <span>{etiquetaVelocidad(v)}</span>
            </label>
          ))}
        </fieldset>
        {video.subtitulos.length > 0 ? (
          <label className={estilos.selector}>
            Subtítulos
            <select
              value={idioma}
              onChange={(e) => {
                setIdioma(e.target.value);
              }}
            >
              <option value="">Desactivados</option>
              {video.subtitulos.map((s) => (
                <option key={s.idioma} value={s.idioma}>
                  {s.etiqueta}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {transcripcion ? (
          <button
            type="button"
            className="fs-boton fs-boton--secundario"
            aria-expanded={verTranscripcion}
            aria-controls={`${id}-transcripcion`}
            onClick={() => {
              setVerTranscripcion((x) => !x);
            }}
          >
            {verTranscripcion ? 'Ocultar transcripción' : 'Ver transcripción'}
          </button>
        ) : null}
      </div>
      {transcripcion && verTranscripcion ? (
        <section
          id={`${id}-transcripcion`}
          className={estilos.panel}
          aria-labelledby={`${id}-titulo-transcripcion`}
        >
          <h2 id={`${id}-titulo-transcripcion`}>Transcripción</h2>
          <div className={estilos.transcripcion} tabIndex={0}>
            {transcripcion}
          </div>
        </section>
      ) : null}
    </>
  );
}
