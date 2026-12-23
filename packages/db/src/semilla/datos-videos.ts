// Videos de muestra de los cursos y su lección (los carga semilla-videos.ts). `bytes` es el tamaño real
// de cada archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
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
  {
    curso: 'SST',
    leccion: muestra('Video: Peligro, riesgo y accidente'),
    s3_key: 'muestra/video-sst.mp4',
    vtt_key: 'muestra/video-sst.es.vtt',
    nombre: muestra('Video: peligro, riesgo y control'),
    bytes: 3164865n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Cada día, tú y tus compañeros deben volver sanos a casa. Todo empieza por saber mirar. Uno: reconoce el peligro. Es todo lo que puede causar daño: un derrame, un cable pelado, una carga suspendida. Dos: evalúa el riesgo. Es la probabilidad de que ese peligro te dañe, y qué tan grave sería. Tres: controla. Primero, elimina el peligro. Si no se puede, aíslalo y señalízalo. El equipo de protección es la última barrera. Cuatro: reporta de inmediato todo accidente, incidente o situación de riesgo. Reportar no es acusar: es cuidar. Cinco: si el peligro es inminente, detente. La ley te respalda para parar y salir hasta que la zona sea segura. Seis: participa. Tu comité de seguridad te escucha, y tus ideas previenen accidentes. Recuerda: mira, evalúa, controla y reporta. ¡La seguridad la hacemos todos! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  {
    curso: 'EPP',
    leccion: muestra('Video: Qué es el EPP'),
    s3_key: 'muestra/video-epp.mp4',
    vtt_key: 'muestra/video-epp.es.vtt',
    nombre: muestra('Video de uso correcto del EPP'),
    bytes: 3120599n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Una partícula en el ojo, un golpe en la cabeza. Tu equipo de protección está entre el peligro y tú. Uno: revísalo antes de usarlo. Si está roto, rajado o vencido, no lo uses y pide el cambio. A ti no te cuesta nada. Dos: casco. Ajústalo hasta que quede firme, con la visera al frente y el barbiquejo puesto. Tres: ojos y oídos. Lentes pegados al rostro. Enrolla el tapón, jala tu oreja hacia arriba y colócalo. Cuatro: respirador. Cubre nariz y boca, ajusta el clip y comprueba que no entre aire por los bordes. Cinco: guantes y zapatos, según la tarea. ¡Cuidado! Cerca de partes que giran, los guantes pueden atraparte. Seis: al terminar, límpialo y guárdalo en un lugar seco. No compartas tapones ni respiradores. Recuerda: revisa, ajusta y cuida. ¡El equipo que no usas no te protege! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  {
    curso: 'ALT',
    leccion: muestra('Video: Sistema de protección contra caídas'),
    s3_key: 'muestra/video-alt.mp4',
    vtt_key: 'muestra/video-alt.es.vtt',
    nombre: muestra('Video de protección contra caídas'),
    bytes: 3127648n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Un paso en falso en altura puede costarte la vida. Tu arnés te protege, si lo usas bien. Uno: antes de subir, confirma tu permiso de trabajo y que la zona de abajo esté señalizada. Dos: inspecciona tu arnés. Si tiene cortes, quemaduras o desgaste, no lo uses. Y si ya soportó una caída, se descarta. Tres: póntelo bien. Anillo en la espalda, correas de pecho y piernas ajustadas, y barbiquejo puesto. Cuatro: ancla por encima de tu cabeza, a un punto que resista 2265 kg. ¡Nunca a una tubería! Cinco: sube con doble línea. Engancha una antes de soltar la otra. ¡Siempre conectado! Seis: no trabajes solo. Si alguien queda suspendido, avisa de inmediato y activa el plan de rescate. Recuerda: inspecciona, ajusta y ancla. A más de 1.80 m, ¡siempre con arnés! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  {
    curso: 'LOTO',
    leccion: muestra('Video: Procedimiento LOTO'),
    s3_key: 'muestra/video-loto.mp4',
    vtt_key: 'muestra/video-loto.es.vtt',
    nombre: muestra('Video del bloqueo LOTO paso a paso'),
    bytes: 3173162n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Vas a reparar una máquina y alguien la enciende. ¡Puedes perder una mano, o la vida! El bloqueo lo evita. Uno: prepárate. Avisa a tu equipo e identifica todas las energías: eléctrica, neumática, hidráulica y mecánica. Dos: apaga y aísla. Detén la máquina con su parada normal y corta la energía en el tablero. Tres: bloquea y etiqueta. Pon tu propio candado y tu tarjeta con tu nombre. Una persona, un candado, una llave. Cuatro: libera la energía acumulada. Descarga la presión y asegura las partes que puedan caer o moverse. Cinco: verifica. Una persona autorizada mide que no haya tensión. Intenta encender la máquina: si no arranca, recién puedes trabajar. Al terminar, retira tus herramientas, confirma que no haya nadie en la zona y quita solo tu candado. Recuerda: apaga, bloquea y verifica. ¡Tu candado protege tu vida! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  {
    curso: 'INC',
    leccion: muestra('Video: Uso del extintor'),
    s3_key: 'muestra/video-inc.mp4',
    vtt_key: 'muestra/video-inc.es.vtt',
    nombre: muestra('Video de uso del extintor'),
    bytes: 3116665n,
    duracion_seg: 60,
    transcripcion: muestra(
      '¡Fuego en el taller! En los primeros segundos, un extintor bien usado puede evitar una tragedia. Uno: da la alarma. Avisa a todos y llama a los bomberos, al 116. Dos: evalúa. Usa el extintor solo si el fuego es pequeño, sabes usarlo y tienes una salida a tu espalda. Tres: elige bien. En equipos eléctricos, nunca uses agua: usa polvo químico o dióxido de carbono. Y revisa que la aguja esté en verde. Cuatro: jala el pasador y apunta a la base del fuego, a unos 2.5 m. Cinco: aprieta la manija y barre de lado a lado, hasta apagarlo. Seis: ¿el fuego crece o hay mucho humo? ¡Deja todo y sal! Y si se apagó, no le des la espalda: puede volver a encenderse. Recuerda: alarma, salida y base del fuego. ¡Ninguna máquina vale más que tu vida! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  {
    curso: 'EVAC',
    leccion: muestra('Video: Evacuación y señales'),
    s3_key: 'muestra/video-evac.mp4',
    vtt_key: 'muestra/video-evac.es.vtt',
    nombre: muestra('Video de evacuación y señales'),
    bytes: 3115350n,
    duracion_seg: 60,
    transcripcion: muestra(
      '¡Suena la alarma! En una emergencia, saber por dónde salir puede salvarte la vida. Uno: conoce las señales. Verde: salidas y zonas seguras. Rojo: equipos contra incendio y prohibiciones. Amarillo: peligro. Azul: obligación. Dos: mantén la calma. Deja lo que haces y sigue a los brigadistas. Si es un sismo, espera en la zona segura hasta que pase. Tres: sal por la ruta señalizada. Camina rápido, sin correr, sin gritar y sin empujar. ¡Nunca uses el ascensor! Cuatro: si hay humo, agáchate. Avanza pegado al piso y cúbrete la nariz y la boca. Cinco: ayuda a quien lo necesite, y no regreses por tus cosas. Seis: ve al punto de reunión. Quédate para el conteo y avisa si falta alguien. Vuelve solo cuando lo autoricen. Recuerda: calma, ruta segura y punto de reunión. ¡Ubica hoy tu salida más cercana! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
    crearLeccion: true,
  },
];
