// Videos nuevos de PREV, CONF, MATPEL y MANDEF (T-131 #553). `bytes` es el tamaño real de cada
// archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_RIESGO = {
  riesgos: {
    curso: 'PREV',
    leccion: muestra('Video: Reconoce los riesgos de tu trabajo'),
    s3_key: 'muestra/video-riesgos.mp4',
    vtt_key: 'muestra/video-riesgos.es.vtt',
    nombre: muestra('Video de tipos de riesgo y señales'),
    bytes: 3000639n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Casi todo accidente avisa antes. Si aprendes a ver el riesgo, puedes evitarlo. Uno: mira el lugar. Pisos mojados, huecos o cables sueltos causan caídas. Orden y limpieza también son prevención. Dos: mira las máquinas. Un engranaje sin guarda puede atraparte la mano. Tres: mira lo que no se ve tan fácil: ruido, calor, polvo, vapores y microbios. Cuatro: mira a las personas. El esfuerzo, las malas posturas y la sobrecarga también enferman. Cinco: lee las señales. Amarillo advierte. Azul obliga. Rojo prohíbe. Verde muestra la salida y los primeros auxilios. Seis: respeta las cintas. Amarilla: precaución. Roja: no entres. Y recuerda: la señal avisa, pero el peligro sigue ahí. Recuerda: mira, reconoce y avisa. ¡Haz tu recorrido antes de empezar! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  controles: {
    curso: 'PREV',
    leccion: muestra('Video: Controla el riesgo antes de empezar'),
    s3_key: 'muestra/video-controles.mp4',
    vtt_key: 'muestra/video-controles.es.vtt',
    nombre: muestra('Video de controles y permiso de trabajo'),
    bytes: 2780083n,
    duracion_seg: 54,
    transcripcion: muestra(
      'Ya viste el peligro. ¿Y ahora? Ponerte el casco no es lo primero. Uno: elimina el peligro. Si puedes hacer la tarea desde el piso, nadie se cae. Dos: si no puedes eliminarlo, sustituye. Cambia un producto tóxico por uno menos peligroso. Tres: separa a las personas del peligro con guardas, barandas o extracción de humos. Cuatro: organiza el trabajo con señales, procedimientos y capacitación. El equipo de protección es la última barrera. Cinco: ¿es una tarea de alto riesgo? Primero, el permiso firmado y todos sus controles listos. Sin permiso, no empieces. Seis: si algo cambia o ves un peligro grave, detente, señaliza y avisa. Es tu derecho. Recuerda: elimina, controla y reporta. ¡Ninguna urgencia vale más que tu vida! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  confinado: {
    curso: 'CONF',
    leccion: muestra('Video: El peligro que no se ve en un espacio confinado'),
    s3_key: 'muestra/video-espacio-confinado.mp4',
    vtt_key: 'muestra/video-espacio-confinado.es.vtt',
    nombre: muestra('Video de espacios confinados y medición de gases'),
    bytes: 3138393n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Un tanque vacío parece inofensivo. Pero su aire puede desmayarte en segundos, sin avisar. Uno: reconócelo. Entrada pequeña, poca ventilación y no está hecho para quedarse adentro. Tanques, pozos, silos y tolvas. Dos: puede faltar oxígeno. No lo notas: te confundes y te desmayas. Tres: puede haber gases tóxicos o inflamables. Algunos no huelen, y otros anulan tu olfato. ¡Nunca confíes en tu nariz! Cuatro: mide desde afuera, con un detector: arriba, al medio y abajo. Unos gases suben y otros se quedan en el fondo. Cinco: respeta el orden. Primero oxígeno, luego inflamables y al final tóxicos. El oxígeno debe tener al menos 19.5 %. Seis: si la medición no es buena, nadie entra. Ventila con aire limpio, nunca con oxígeno puro, y vuelve a medir. Recuerda: reconoce, mide y ventila. ¡Si no se midió, no se entra! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  vigia: {
    curso: 'CONF',
    leccion: muestra('Video: Permiso, vigía y rescate'),
    s3_key: 'muestra/video-vigia-rescate.mp4',
    vtt_key: 'muestra/video-vigia-rescate.es.vtt',
    nombre: muestra('Video de permiso, vigía y rescate'),
    bytes: 2969046n,
    duracion_seg: 56,
    transcripcion: muestra(
      'Muchas víctimas de espacios confinados entraron a salvar a un compañero. Un buen plan evita esa tragedia. Uno: el permiso. Debe estar firmado antes de entrar, con las mediciones, los nombres y el plan de rescate. Dos: bloquea las energías y ventila. Aleja los motores: su humo puede entrar al espacio. Tres: ponte el arnés, conectado a la línea del trípode. Así pueden sacarte desde afuera. Cuatro: el vigía se queda afuera. Registra quién entra, mantiene la comunicación y nunca deja su puesto. Cinco: mide todo el tiempo. Si suena la alarma o alguien se marea, salen todos de inmediato. Seis: si alguien se desmaya, no entres. Activa el rescate y sácalo con el trípode, desde afuera. Recuerda: permiso, vigía y rescate listo. ¡Entrar sin equipo suma otra víctima! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  etiqueta: {
    curso: 'MATPEL',
    leccion: muestra('Video: Lee la etiqueta antes de abrir'),
    s3_key: 'muestra/video-etiqueta-quimicos.mp4',
    vtt_key: 'muestra/video-etiqueta-quimicos.es.vtt',
    nombre: muestra('Video de etiquetas y hoja de seguridad'),
    bytes: 3101739n,
    duracion_seg: 59,
    transcripcion: muestra(
      'Dos botellas iguales. Una limpia; la otra puede quemarte la piel. La diferencia está en la etiqueta. Uno: lee el rombo. Azul: salud. Rojo: fuego. Amarillo: reacción. Blanco: riesgo especial. Dos: mira el número. 0 es riesgo mínimo; 4 es el máximo. Y una W tachada significa: ¡no lo mezcles con agua! Tres: reconoce los pictogramas. Llama: inflamable. Calavera: tóxico. Líquido que daña una mano: corrosivo. Cuatro: consulta la hoja de seguridad antes de usar el producto. Te dice qué guantes usar, cómo guardarlo y qué hacer si te salpica. Cinco: nunca lo pases a una botella de bebida. Alguien puede tomarlo. Todo envase lleva su etiqueta. Seis: ¿no tiene etiqueta? No lo huelas ni lo pruebes. Apártalo y repórtalo. Recuerda: lee, consulta y protégete. ¡Sin etiqueta, no se usa! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  derrame: {
    curso: 'MATPEL',
    leccion: muestra('Video: Guarda bien y responde a un derrame'),
    s3_key: 'muestra/video-derrame.mp4',
    vtt_key: 'muestra/video-derrame.es.vtt',
    nombre: muestra('Video de almacenamiento y derrames'),
    bytes: 3113001n,
    duracion_seg: 59,
    transcripcion: muestra(
      'Lejía con ácido: dos productos de limpieza que, juntos, sueltan un gas tóxico. Guardarlos bien salva vidas. Uno: separa lo que reacciona. Ácidos lejos de bases, y oxidantes lejos de inflamables. Dos: ordena el almacén. Corrosivos en repisas bajas, buena ventilación y bandejas que retengan las fugas. Tres: protégete. Usa guantes adecuados al producto, gafas herméticas y careta si puede salpicar. Cuatro: ¿hay un derrame y no sabes qué es? Aléjate, avisa y aísla la zona, con el viento a tu espalda. Cinco: si es pequeño y lo conoces, usa tu equipo, rodéalo con absorbente y recógelo como residuo peligroso. Nunca al desagüe. Seis: ¿te salpicó los ojos? Lávalos con abundante agua por al menos 15 minutos y pide atención médica. Recuerda: separa, protégete y avisa. ¡Ubica hoy el lavaojos y el kit antiderrames! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  preuso: {
    curso: 'MANDEF',
    leccion: muestra('Video: Tu camioneta lista antes de salir'),
    s3_key: 'muestra/video-inspeccion-vehiculo.mp4',
    vtt_key: 'muestra/video-inspeccion-vehiculo.es.vtt',
    nombre: muestra('Video de inspección del vehículo'),
    bytes: 2707437n,
    duracion_seg: 52,
    transcripcion: muestra(
      'Un accidente en la mina puede empezar antes de encender el motor. Dos minutos de revisión lo evitan. Uno: da la vuelta completa. Mira llantas, luces y fugas, y confirma que no haya nadie cerca. Dos: revisa el equipo de emergencia: extintor, botiquín, conos y tacos. Tres: en la cabina, prueba los frenos, la bocina y la alarma de retroceso. Todos con cinturón. Cuatro: ¿algo falla? No salgas, ni despacio. Repórtalo y anótalo en tu lista. Cinco: hazte ver. Luces encendidas de día y de noche, circulina y pértiga con banderín. Seis: al estacionar, entra en retroceso, pon el freno de mano y coloca los tacos en una zona autorizada. Recuerda: revisa, reporta y hazte ver. ¡Si no está apta, no sale! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  defensivo: {
    curso: 'MANDEF',
    leccion: muestra('Video: Conduce a la defensiva'),
    s3_key: 'muestra/video-manejo-defensivo.mp4',
    vtt_key: 'muestra/video-manejo-defensivo.es.vtt',
    nombre: muestra('Video de manejo defensivo'),
    bytes: 3007646n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Desde un camión minero, tu camioneta puede ser invisible. Conducir a la defensiva es anticiparte. Uno: cuidado con el punto ciego. Antes de acercarte, pide autorización por radio y espera la respuesta. Dos: mantén tu distancia. 3 segundos como mínimo en vía seca, y más si hay lluvia, barro o un equipo pesado adelante. Tres: ¿polvo o neblina? Baja la velocidad y usa luces bajas. Si no ves, detente en un lugar seguro. Cuatro: en bajadas, usa una marcha baja y el freno de motor. Nunca en neutro. Cinco: cero distracciones. A 60 km/h, 2 segundos mirando el celular son más de 30 m a ciegas. Seis: ¿rozaste una berma o casi chocas? Detente, asegura la zona y reporta, aunque no haya daños. Recuerda: anticipa, frena a tiempo y reporta. ¡Que te vean y que te esperen en casa! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
