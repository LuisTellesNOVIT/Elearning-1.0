'use client';
/**
 * Video de la lección (HU-T05, #65). RN-PRO-04: no se adelanta más allá del punto máximo visto la
 * primera vez (sí se retrocede) y las velocidades van de 0.75× a 2×. RN-PRO-02: se completa al 90 %.
 * RN-PRO-06: el avance se guarda cada 10 segundos, al pausar y al salir. Subtítulos en español y
 * quechua (decisión #47), en español desde el inicio (T-165), y transcripción. La lista HLS de RN-CUR-07 espera a #161: usa el MP4.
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
import { Icono } from '@novit/ui';
import { type RefObject, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import type { AvanceEnviado, Reproducir } from '../../../../../../lib/reproductor';
import {
  idiomaInicial,
  leerVtt,
  type Linea,
  recordarIdioma,
  textoEn,
} from '../../../../../../lib/subtitulos';
import { BarraVideo, portadaDe, reloj, usePreguntas, VentanaPregunta } from './preguntas-video';
import { LogoEnVideo } from './logo-en-video';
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
  // Los subtítulos abren en español; quien los apaga o cambia de idioma lo conserva (T-165).
  const [idioma, setIdioma] = useState(() => idiomaInicial(video.subtitulos.map((s) => s.idioma)));
  /** Eligió idioma en este video: ve el texto aunque aún no lo reproduzca. */
  const [eligioIdioma, setEligioIdioma] = useState(false);
  const [verTranscripcion, setVerTranscripcion] = useState(false);
  const [aviso, setAviso] = useState('');
  const [pistas, setPistas] = useState<Record<string, { url: string; lineas: Linea[] }>>({});
  /** Las pistas ya se leyeron: si falta la elegida, se avisa en vez de no mostrar nada (T-163). */
  const [pistasListas, setPistasListas] = useState(false);
  const [subtitulo, setSubtitulo] = useState('');
  const id = useId();
  // Preguntas dentro del video (T-124): con ellas el video lleva su propia línea de tiempo.
  const preguntas = usePreguntas(video.url);
  const conPreguntas = preguntas !== null && preguntas.length > 0;
  const [respondidas, setRespondidas] = useState<ReadonlySet<number>>(new Set());
  const [abierta, setAbierta] = useState<number | null>(null);
  const [iniciado, setIniciado] = useState(false);
  const portada = portadaDe(video.url);
  const marco = useRef<HTMLDivElement>(null);
  const botonVer = useRef<HTMLButtonElement>(null);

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

  // Subtítulos: el texto llega con la lección; una copia descargada antigua lo lee de su archivo.
  useEffect(() => {
    let vigente = true;
    const creadas: string[] = [];
    void Promise.all(
      video.subtitulos.map(async (s) => {
        try {
          const vtt = s.vtt ?? (await fetch(s.url).then((r) => (r.ok ? r.text() : null)));
          if (typeof vtt !== 'string' || !vigente) return null;
          const url = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
          creadas.push(url);
          return [s.idioma, { url, lineas: leerVtt(vtt) }] as const;
        } catch {
          return null;
        }
      }),
    ).then((pares) => {
      if (!vigente) return;
      setPistas(Object.fromEntries(pares.filter((p) => p !== null)));
      setPistasListas(true);
    });
    return () => {
      vigente = false;
      for (const u of creadas) URL.revokeObjectURL(u);
    };
  }, [video.subtitulos]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    // La pantalla dibuja el texto. La pista del navegador solo se ve en la pantalla completa propia
    // del iPhone, donde no se puede dibujar nada encima del video.
    const usarPista = (visible: boolean) => {
      for (const pista of Array.from(v.textTracks)) {
        const elegida = pista.language === idioma;
        pista.mode = !elegida ? 'disabled' : visible ? 'showing' : 'hidden';
      }
    };
    const alEntrar = () => {
      usarPista(true);
    };
    const alSalir = () => {
      usarPista(false);
    };
    usarPista(false);
    v.addEventListener('webkitbeginfullscreen', alEntrar);
    v.addEventListener('webkitendfullscreen', alSalir);

    const lineas = pistas[idioma]?.lineas ?? [];
    const mostrar = () => {
      setSubtitulo(textoEn(lineas, v.currentTime));
    };
    mostrar();
    // `timeupdate` llega unas 4 veces por segundo: a 2× una línea corta entraría tarde.
    const reloj =
      lineas.length === 0
        ? undefined
        : window.setInterval(() => {
            if (!v.paused) mostrar();
          }, 100);
    v.addEventListener('timeupdate', mostrar);
    v.addEventListener('seeked', mostrar);
    return () => {
      window.clearInterval(reloj);
      v.removeEventListener('timeupdate', mostrar);
      v.removeEventListener('seeked', mostrar);
      v.removeEventListener('webkitbeginfullscreen', alEntrar);
      v.removeEventListener('webkitendfullscreen', alSalir);
    };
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

  // Al pasar por el momento de una pregunta sin responder, el video se pausa y la abre.
  useEffect(() => {
    const v = ref.current;
    if (!v || !conPreguntas) return;
    let previo = v.currentTime;
    const alAvanzar = () => {
      const t = v.currentTime;
      if (v.seeking || v.paused) return;
      const i = preguntas.findIndex(
        (p, n) => !respondidas.has(n) && previo < p.momento && p.momento <= t,
      );
      previo = t;
      if (i < 0) return;
      v.pause();
      setAbierta(i);
    };
    const alBuscar = () => {
      previo = v.currentTime;
    };
    // El teclado multimedia no salta la pregunta.
    const alReproducir = () => {
      if (abierta !== null) v.pause();
    };
    v.addEventListener('timeupdate', alAvanzar);
    v.addEventListener('seeked', alBuscar);
    v.addEventListener('play', alReproducir);
    return () => {
      v.removeEventListener('timeupdate', alAvanzar);
      v.removeEventListener('seeked', alBuscar);
      v.removeEventListener('play', alReproducir);
    };
  }, [preguntas, conPreguntas, respondidas, abierta]);

  /** Marca de la línea de tiempo: va a la pregunta y la abre, si ya se llegó a ella (RN-PRO-04). */
  function abrirPregunta(i: number) {
    const v = ref.current;
    const momento = preguntas?.[i]?.momento;
    if (!v || momento === undefined) return;
    if (posicionPermitida(momento, maximo.current, completadaRef.current) < momento) {
      setAviso('Esta pregunta se abrirá cuando el video llegue a ese punto.');
      return;
    }
    v.pause();
    v.currentTime = momento;
    setAviso('');
    setAbierta(i);
  }

  function continuar(i: number) {
    setRespondidas((r) => new Set(r).add(i));
    setAbierta(null);
    botonVer.current?.focus();
  }
  // Sigue el video cuando la pregunta ya se cerró: antes, alReproducir lo volvería a pausar.
  const huboPregunta = useRef(false);
  useEffect(() => {
    if (abierta === null && huboPregunta.current) void ref.current?.play().catch(() => undefined);
    huboPregunta.current = abierta !== null;
  }, [abierta]);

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
      <div ref={marco} className={estilos.marcoVideo}>
        <video
          ref={ref}
          // Sin portada propia, Safari deja el recuadro vacío: con el fragmento pinta un cuadro.
          src={portada ? video.url : `${video.url}#t=0.1`}
          poster={portada}
          onPlay={() => {
            setIniciado(true);
          }}
          controls={preguntas?.length === 0}
          playsInline
          preload="metadata"
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          aria-label={`Video: ${titulo}`}
          aria-describedby={`${id}-ayuda`}
          onClick={() => {
            if (conPreguntas && abierta === null) botonVer.current?.click();
          }}
        >
          {video.subtitulos.map((s) =>
            pistas[s.idioma] ? (
              <track
                key={s.idioma}
                kind="subtitles"
                srcLang={s.idioma}
                label={s.etiqueta}
                src={pistas[s.idioma]?.url}
              />
            ) : null,
          )}
        </video>
        <LogoEnVideo url={video.url} />
        {/* Antes de empezar se ve la portada limpia, sin texto encima. */}
        {subtitulo && (iniciado || eligioIdioma) ? (
          <p
            className={estilos.subtitulo}
            lang={idioma}
            data-testid="subtitulo"
            data-controles={conPreguntas ? undefined : 'navegador'}
          >
            <span>{subtitulo}</span>
          </p>
        ) : null}
        {preguntas !== null && !iniciado ? (
          <button
            type="button"
            className={estilos.portada}
            onClick={() => {
              // El foco pasa a «Pausar»: este botón desaparece.
              (botonVer.current ?? ref.current)?.focus();
              void ref.current?.play().catch(() => undefined);
            }}
          >
            <span className={estilos.portadaIcono} aria-hidden="true">
              <Icono nombre="play" tamano={38} />
            </span>
            <span className={estilos.portadaTexto}>
              {posicionInicial > 0 && !completada ? 'Continuar el video' : 'Ver el video'}
              {video.duracion_seg ? ` · ${reloj(video.duracion_seg)}` : ''}
            </span>
          </button>
        ) : null}
        {conPreguntas ? (
          <BarraVideo
            video={ref}
            marco={marco}
            botonVer={botonVer}
            preguntas={preguntas}
            respondidas={respondidas}
            bloqueada={abierta !== null}
            onMarca={abrirPregunta}
            onBuscar={(segundo) => {
              if (ref.current) ref.current.currentTime = segundo;
            }}
            onSilenciar={(mudo) => {
              if (ref.current) ref.current.muted = mudo;
            }}
          />
        ) : null}
        {abierta !== null && preguntas?.[abierta] ? (
          <VentanaPregunta
            key={abierta}
            pregunta={preguntas[abierta]}
            numero={abierta + 1}
            total={preguntas.length}
            onContinuar={() => {
              continuar(abierta);
            }}
          />
        ) : null}
      </div>
      <p id={`${id}-ayuda`} className={estilos.oculto}>
        La primera vez puedes retroceder, pero no adelantar más allá de lo que ya viste.
      </p>
      <p role="status" aria-live="polite" className={aviso ? estilos.meta : estilos.oculto}>
        {aviso}
      </p>
      {idioma !== '' && pistasListas && !pistas[idioma]?.lineas.length ? (
        <p role="status" className={estilos.meta}>
          No pudimos cargar los subtítulos de este video. Vuelve a abrir la lección para intentarlo
          otra vez.
        </p>
      ) : null}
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
                setEligioIdioma(true);
                recordarIdioma(e.target.value);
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
