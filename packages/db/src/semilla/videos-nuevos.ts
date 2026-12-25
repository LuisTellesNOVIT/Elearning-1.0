// Videos de los cursos nuevos (T-156 #593). `bytes` es el tamaño real de cada archivo de
// `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_NUEVOS = {
  herramientas: {
    curso: 'MANOS',
    leccion: muestra('Video: Herramientas que cuidan tus manos'),
    s3_key: 'muestra/video-herramientas.mp4',
    vtt_key: 'muestra/video-herramientas.es.vtt',
    nombre: muestra('Video de uso de herramientas'),
    bytes: 3134276n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Con tus manos trabajas, comes y abrazas a tu familia. Una herramienta mal usada puede lastimarlas en un segundo. Uno: elige la herramienta correcta. Un cincel no es un destornillador, y una llave no es un martillo. Dos: revísala. Si el mango está rajado, la boca gastada o la punta rota, no la uses y avisa. Tres: sujeta la pieza en una prensa, nunca en la palma de tu mano. Cuatro: corta hacia afuera, lejos de tu cuerpo. Y cambia la hoja si perdió el filo. Cinco: si es eléctrica, desconéctala antes de cambiar la broca o el disco. Jala del enchufe, no del cable. Seis: usa el guante que pide la tarea. Pero cerca de partes que giran, ¡sin guantes! Pueden jalar tu mano. Recuerda: elige, revisa y guarda en su lugar. ¡Tus manos no tienen repuesto! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  guardas: {
    curso: 'MANOS',
    leccion: muestra('Video: Máquinas, guardas y atrapamientos'),
    s3_key: 'muestra/video-guardas.mp4',
    vtt_key: 'muestra/video-guardas.es.vtt',
    nombre: muestra('Video de guardas y atrapamientos'),
    bytes: 3156865n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Una máquina no se cansa, no te ve y es más rápida que tú. ¡Mantén tus manos lejos del peligro! Uno: reconoce dónde atrapa. Entre dos rodillos, entre la faja y la polea, y en todo lo que gira. Dos: respeta la guarda. Separa tus manos del peligro, aunque te distraigas. Si falta, no uses la máquina y avisa. Tres: prepárate. Sin anillos, sin reloj, con el cabello recogido, las mangas ajustadas y sin guantes cerca de partes que giran. Cuatro: mide, ajusta y limpia solo con la máquina detenida por completo. Las virutas, con brocha. Cinco: ¿se atascó? El botón de parada no basta. Bloquea con tu candado y verifica que no arranque antes de meter la mano. Seis: si alguien se corta, detén la máquina, presiona la herida con una gasa limpia y llama al 106 si es grave. Recuerda: guarda puesta, manos lejos y máquina bloqueada. ¡Vuelve a casa con tus diez dedos! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  resbalones: {
    curso: 'ORDEN',
    leccion: muestra('Video: Resbalones y tropiezos'),
    s3_key: 'muestra/video-resbalones.mp4',
    vtt_key: 'muestra/video-resbalones.es.vtt',
    nombre: muestra('Video de resbalones y tropiezos'),
    bytes: 3147766n,
    duracion_seg: 60,
    transcripcion: muestra(
      'No hace falta estar en altura para caer. Un poco de agua o un cable en el piso pueden causarte una fractura. Uno: mira por dónde vas. El celular espera. Si tienes que contestar, detente en un lugar seguro. Dos: cuida tu vista. Si la carga te tapa el camino, haz dos viajes o usa una carretilla. Tres: en la escalera, una mano siempre en el pasamanos. Escalón por escalón, sin correr. Cuatro: ¿hay un líquido y no sabes qué es? No lo toques. Aléjate, aísla la zona y avisa. Cinco: si es agua, avisa a quien se acerca, señaliza, recoge y seca. La señal sola no quita el peligro. Seis: si alguien cae y se golpea la cabeza o la espalda, no lo levantes. Llama al 106. Recuerda: mira, señaliza y seca. Y reporta cada resbalón, aunque no pase nada. Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  orden: {
    curso: 'ORDEN',
    leccion: muestra('Video: Un lugar para cada cosa'),
    s3_key: 'muestra/video-orden.mp4',
    vtt_key: 'muestra/video-orden.es.vtt',
    nombre: muestra('Video de orden y limpieza'),
    bytes: 3127490n,
    duracion_seg: 60,
    transcripcion: muestra(
      '¿Cuánto tiempo pierdes buscando una herramienta? El desorden te quita tiempo, y también causa accidentes. Uno: separa. Retira de tu área lo que no se necesita. Dos: ordena. Un lugar para cada cosa, bien marcado. Lo más pesado, abajo. Tres: limpia, y mira bien. Una mancha de aceite puede ser el aviso de una fuga. Cuatro: acuerden reglas iguales para todos. Cinco: manténganlas, con una revisión diaria. Pasillos, escaleras, salidas y extintores: siempre libres. ¡Ni por un momento! Limpia sin riesgo. ¿Vidrio roto? Escoba y recogedor, nunca la mano. ¿Trapos con aceite? A un recipiente metálico con tapa. Recuerda: separa, ordena, limpia y mantén. ¡Deja tu área lista para quien viene después! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  sol: {
    curso: 'SOL',
    leccion: muestra('Video: Protégete del sol en el trabajo'),
    s3_key: 'muestra/video-sol.mp4',
    vtt_key: 'muestra/video-sol.es.vtt',
    nombre: muestra('Video de protección solar'),
    bytes: 3113914n,
    duracion_seg: 60,
    transcripcion: muestra(
      'El sol no avisa. Cuando sientes que la piel arde, ya se quemó. Uno: conoce la radiación ultravioleta. No se ve ni se siente, y su daño se acumula toda la vida. Dos: mira la hora. Evita el sol directo de 10 de la mañana a 4 de la tarde. En la Sierra, desde las 9. Tres: revisa el índice ultravioleta. Si trabajas siempre al sol, desde 6 el riesgo es alto. Cuatro: no te confíes. Las nubes no te protegen del todo. Y el agua, la arena y la nieve reflejan la radiación. Cinco: primero, la sombra. Un toldo, otro horario y la rotación reducen el sol que recibes. Seis: cúbrete. Manga larga, cubrenuca y lentes con filtro ultravioleta. Y bloqueador de factor 30 o más, cada 2 horas. Recuerda: horario, sombra y ropa. ¡El bloqueador ayuda, pero no trabaja solo! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  calor: {
    curso: 'SOL',
    leccion: muestra('Video: Agua, sombra y descanso'),
    s3_key: 'muestra/video-calor.mp4',
    vtt_key: 'muestra/video-calor.es.vtt',
    nombre: muestra('Video de hidratación y golpe de calor'),
    bytes: 3138328n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Hace calor y tu compañero habla raro. No es cansancio: puede ser un golpe de calor. Uno: toma agua antes de tener sed. Un vaso cada 15 o 20 minutos. Dos: descansa en la sombra. La pausa deja que tu cuerpo se enfríe. Y trabaja en pareja, para que se cuiden uno al otro. Tres: ¿eres nuevo o vuelves de vacaciones? Empieza de a pocos. Tu cuerpo necesita días para acostumbrarse. Cuatro: escucha a tu cuerpo. Dolor de cabeza, mareo, náuseas o calambres: para, ve a la sombra y avisa. Cinco: ¿está confundido, se desmaya o tiene la piel muy caliente? Es una emergencia. Llama al 106. Seis: enfríalo de inmediato, en la sombra, con agua fría y aire. Si está confundido, no le des de beber. Y no lo dejes solo. Recuerda: agua, sombra y descanso. ¡Cuídense entre todos! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  reporte: {
    curso: 'INCID',
    leccion: muestra('Video: Reporta antes de que alguien se lastime'),
    s3_key: 'muestra/video-reporte-incidentes.mp4',
    vtt_key: 'muestra/video-reporte-incidentes.es.vtt',
    nombre: muestra('Video de reporte de incidentes'),
    bytes: 3144385n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Una escalera se desliza, pero nadie cae. ¿Suerte? No: es un aviso. Uno: reconócelo. Si pudo lastimar a alguien, es un incidente. Si pudo causar algo muy grave, es un incidente peligroso. Dos: primero, las personas. Asegura la zona y, si hay un herido, pide ayuda. Tres: avisa de inmediato a tu supervisor. No esperes al final del turno, aunque parezca algo leve. Cuatro: cuenta los hechos. Di qué pasó, dónde, a qué hora, quién lo vio y qué se hizo. Cinco: no adivines ni acuses. Di: el piso estaba mojado. No digas: fue un descuido. Seis: no muevas nada, salvo para ayudar a alguien o evitar otro daño. Recuerda: protege, avisa y cuenta los hechos. Reportar no es acusar: es cuidar a los demás. Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  investiga: {
    curso: 'INCID',
    leccion: muestra('Video: Busca la causa, no al culpable'),
    s3_key: 'muestra/video-investigacion.mp4',
    vtt_key: 'muestra/video-investigacion.es.vtt',
    nombre: muestra('Video de investigación de incidentes'),
    bytes: 3134295n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Cambiaron al trabajador, pero el accidente volvió a ocurrir. ¿Por qué? Porque nadie corrigió la causa. Uno: empieza pronto. Las huellas se borran y los recuerdos cambian. Dos: junta evidencias. Fotos, medidas, el estado del equipo y el procedimiento de la tarea. Los rumores no cuentan. Tres: escucha a cada testigo por separado, con preguntas abiertas. ¿Qué viste? ¿Qué pasó después? Cuatro: pregunta por qué, una y otra vez. Resbaló: había agua. ¿Por qué? Goteaba una tubería. ¿Por qué? Nadie la revisaba. Casi siempre hay más de una causa. Cinco: corrige la causa de fondo. Un cartel no repara una tubería. Seis: pon un responsable y una fecha. Comprueba que la medida funciona, y compártela con las otras áreas. Recuerda: evidencias, causas y medidas. ¡Investigar bien evita el próximo accidente! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
