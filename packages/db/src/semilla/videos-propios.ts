// Videos propios de RISST, INC y TCAL (T-158): antes repetían el de otro curso. `bytes` es el tamaño real
// de cada archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_PROPIOS = {
  derechos: {
    curso: 'RISST',
    leccion: muestra('Video: Tus derechos en acción'),
    s3_key: 'muestra/video-derechos-en-accion.mp4',
    vtt_key: 'muestra/video-derechos-en-accion.es.vtt',
    nombre: muestra('Video de derechos en acción'),
    bytes: 2580834n,
    duracion_seg: 50,
    transcripcion: muestra(
      'Un estante se inclina sobre el pasillo. ¿Sigues trabajando? Tu reglamento te da la respuesta. Uno: detente y aléjate. Ante un peligro grave, es tu derecho. Y avisa, para que nadie se acerque. Dos: ¿te dicen que no reportes? Repórtalo igual. Nadie puede sancionarte por avisar de un peligro. Tres: pide lo que te toca. Si tu equipo de protección se daña, te lo cambian sin costo. Cuatro: usa tu comité. La mitad representa a los trabajadores. Llévale tus ideas y lo que no se cumple. Cinco: ¿un compañero llegó ebrio, o alguien quitó una guarda? Avisa al supervisor antes de que haya un accidente. Seis: en una emergencia, sigue a la brigada. Busca hoy los números y el punto de reunión de tu sede. Recuerda: detente, avisa y participa. ¡Tus derechos funcionan cuando los usas! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  humo: {
    curso: 'INC',
    leccion: muestra('Video: Humo: sal a tiempo'),
    s3_key: 'muestra/video-humo.mp4',
    vtt_key: 'muestra/video-humo.es.vtt',
    nombre: muestra('Video de humo y evacuación en un incendio'),
    bytes: 2453163n,
    duracion_seg: 47,
    transcripcion: muestra(
      'En un incendio, el humo causa más muertes que las llamas. Tienes poco tiempo para salir. Uno: prepárate hoy. Ubica tu salida más cercana, y nunca bloquees las rutas ni las puertas cortafuego. Dos: ¿suena la alarma? Deja todo y sal. No esperes a ver si es un simulacro. Tres: si es seguro, cierra la puerta al salir, pero sin llave. Así frenas el humo y el fuego. Cuatro: ¿hay humo? Avanza agachado, cerca del suelo: ahí hay más aire limpio. Y nunca uses el ascensor. Cinco: ¿tu ropa se prende? No corras. Detente, tírate al suelo y rueda. Seis: ¿quedaste atrapado? Tapa las rendijas de la puerta con trapos, y pide ayuda desde una ventana. Recuerda: sal, cierra y agáchate. ¡Y no regreses hasta que lo autoricen! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  vigiaFuego: {
    curso: 'TCAL',
    leccion: muestra('Video: El vigía de fuego'),
    s3_key: 'muestra/video-vigia-fuego.mp4',
    vtt_key: 'muestra/video-vigia-fuego.es.vtt',
    nombre: muestra('Video del vigía de fuego'),
    bytes: 2739280n,
    duracion_seg: 53,
    transcripcion: muestra(
      'La soldadura terminó y todos se fueron. Pero una brasa sigue encendida. ¿Quién la ve? El vigía de fuego. Uno: el vigía solo vigila. No suelda, no alcanza herramientas y no deja su puesto. Dos: tiene el extintor y la alarma a la mano. Antes de empezar, revisa la presión, el seguro y la fecha. Tres: sigue las chispas con la vista. Si caen a otro nivel, hace falta otro vigía ahí. Cuatro: ¿cambió el viento y las chispas van hacia unos tambores? Detén el trabajo. Tú puedes hacerlo. Cinco: ¿algo arde? Para el trabajo y da la alarma. Usa el extintor solo si el fuego recién empieza y tienes salida. Seis: al terminar, quédate el tiempo que fija el permiso: nunca menos de 30 minutos. Revisa también los niveles de abajo. Recuerda: vigila, detén y quédate. ¡El trabajo termina cuando el área queda segura! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
