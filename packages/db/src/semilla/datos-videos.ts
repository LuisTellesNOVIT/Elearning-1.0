// Videos de muestra de los cursos y su lección (los carga semilla-videos.ts). `bytes` es el tamaño real
// de cada archivo de `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';

export interface VideoSemilla {
  /** Código del curso general y título de su lección. */
  curso: string;
  leccion: string;
  s3_key: string;
  vtt_key: string;
  nombre: string;
  bytes: bigint;
  duracion_seg: number;
  transcripcion: string;
  /** Claves anteriores de este video: el almacenamiento no reemplaza un archivo ya subido. */
  reemplaza?: readonly string[];
  /** El curso no trae lección de video: se agrega si nadie tiene avance. */
  crearLeccion?: true;
}

export const VIDEOS: readonly VideoSemilla[] = [
  {
    curso: 'RCP',
    leccion: muestra('Video: Reanimación cardiopulmonar'),
    s3_key: 'muestra/video-rcp-animado.mp4',
    vtt_key: 'muestra/video-rcp-animado.es.vtt',
    nombre: muestra('Video de RCP en adultos'),
    bytes: 2433010n,
    duracion_seg: 62,
    transcripcion: muestra(
      '¡Un compañero se desploma! Cada minuto cuenta, y tú puedes salvarle la vida. Uno: asegura la zona. Hay un cable con corriente. ¡No lo toques! Pide que corten la energía, y acércate solo cuando sea seguro. Dos: comprueba. Toca sus hombros y háblale fuerte. Si no responde y no respira normal, o solo da bocanadas, actúa. Tres: pide ayuda. Llama al 106 o al 116, activa el altavoz y manda traer el desfibrilador. Cuatro: ubica tus manos. Talón de una mano en el centro del pecho, la otra encima, y brazos rectos. Cinco: comprime fuerte y rápido. Hunde de 5 a 6 cm, de 100 a 120 veces por minuto, y deja que el pecho vuelva a subir. Seis: usa el desfibrilador apenas llegue. Enciéndelo, pega los parches y sigue su voz. ¡Que nadie toque a la persona! Sigue comprimiendo hasta que llegue la ayuda. Recuerda: asegura, llama y comprime. ¡Tus manos salvan vidas! Video de muestra. No reemplaza la práctica con un instructor certificado. Voz generada por computadora.',
    ),
    // Versión con fotos de T-112.
    reemplaza: ['muestra/video-rcp.mp4'],
  },
];
