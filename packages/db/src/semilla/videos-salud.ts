// Videos nuevos de RESP, RUIDO, ERGO, FATIGA y EVAC (T-130 #551). `bytes` es el tamaño real de cada
// archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_SALUD = {
  polvos: {
    curso: 'RESP',
    leccion: muestra('Video: Polvos, gases y vapores'),
    s3_key: 'muestra/video-polvos-gases.mp4',
    vtt_key: 'muestra/video-polvos-gases.es.vtt',
    nombre: muestra('Video de polvos, gases y vapores'),
    bytes: 3076095n,
    duracion_seg: 59,
    transcripcion: muestra(
      'El aire puede verse limpio y aun así enfermarte. Lo más peligroso, muchas veces, no se ve. Uno: polvo. Sale al cortar, moler o perforar. El más fino llega a lo profundo del pulmón y puede causar silicosis. Dos: humos y neblinas. Soldar produce humo metálico. Pintar con pistola deja gotitas en el aire. Tres: gases y vapores. Los solventes se evaporan, y un filtro para polvo no los detiene. Cuatro: conoce el límite. Cada sustancia tiene una concentración máxima permitida, y se mide cerca de tu nariz. Cinco: primero, controla. Cambia el producto, moja el polvo o usa extracción. El respirador es la última barrera. Seis: ¿falta oxígeno? Ningún filtro te sirve. No entres: solo pasa quien está autorizado y lleva su propio aire. Recuerda: identifica, mide y controla. ¡Tus pulmones no se reemplazan! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  respirador: {
    curso: 'RESP',
    leccion: muestra('Video: Elige, ajusta y cuida tu respirador'),
    s3_key: 'muestra/video-respirador.mp4',
    vtt_key: 'muestra/video-respirador.es.vtt',
    nombre: muestra('Video de uso y cuidado del respirador'),
    bytes: 3033607n,
    duracion_seg: 58,
    transcripcion: muestra(
      'Un respirador equivocado o mal puesto es como no llevar nada. Aprende a usarlo bien. Uno: elige bien. Para partículas, un filtro. Para vapores, un cartucho químico. Lee siempre la etiqueta. Dos: cara limpia. La barba y las patillas de los lentes rompen el sello, y por ahí entra el aire contaminado. Tres: colócalo. Cubre nariz y mentón, y ajusta las bandas sin torcerlas. Cuatro: verifica el sello. Tapa las entradas e inhala: debe hundirse un poco. Luego tapa la salida y exhala: no debe escapar aire. Cinco: atento. Si sientes olor o te cuesta respirar, sal de la zona y cambia el filtro o el cartucho. Seis: lávalo con agua tibia y jabón, sin los filtros. Sécalo a la sombra y guárdalo en una bolsa limpia. Recuerda: elige, sella y cuida. ¡Verifica el sello cada vez que te lo pones! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  ruido: {
    curso: 'RUIDO',
    leccion: muestra('Video: Cuándo el ruido hace daño'),
    s3_key: 'muestra/video-ruido.mp4',
    vtt_key: 'muestra/video-ruido.es.vtt',
    nombre: muestra('Video del ruido en el trabajo'),
    bytes: 2945885n,
    duracion_seg: 56,
    transcripcion: muestra(
      'El ruido no duele, pero puede quitarte la audición para siempre. Y lo que se pierde no se recupera. Uno: haz la prueba. Si debes gritar para que te oigan a un metro, hay demasiado ruido. Dos: conoce el límite. Son 85 dB en 8 horas. Con 3 más, el tiempo baja a la mitad: solo 4 horas. Tres: mira la señal. El círculo azul con orejeras obliga a usar protección, aunque el ruido no te moleste. Cuatro: primero, la máquina. Encerrarla, ponerle silenciador y darle mantenimiento reduce el ruido para todos. Cinco: escucha a tu cuerpo. Un zumbido o los oídos tapados al salir del turno son una alerta. Repórtalo. Seis: ve a tu audiometría. Detecta a tiempo una pérdida que tú todavía no notas. Recuerda: mide, controla y protégete. ¡Tu audición no vuelve! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  tapones: {
    curso: 'RUIDO',
    leccion: muestra('Video: Tapones y orejeras bien puestos'),
    s3_key: 'muestra/video-tapones.mp4',
    vtt_key: 'muestra/video-tapones.es.vtt',
    nombre: muestra('Video de tapones y orejeras'),
    bytes: 2848276n,
    duracion_seg: 53,
    transcripcion: muestra(
      'Llevas tapones, pero ¿te protegen? Mal puestos, dejan pasar casi todo el ruido. Uno: manos limpias. Un tapón sucio puede causarte una infección. Dos: enróllalo bien delgado. Pasa el otro brazo por detrás de la cabeza, jala la oreja hacia arriba e introdúcelo. Tres: sostenlo con el dedo hasta que se expanda. Si tu voz suena hueca, quedó bien. Cuatro: con orejeras, retira el cabello. La copa debe cubrir toda la oreja y sellar alrededor. Cinco: no te los quites para conversar. Usa señas o sal de la zona. Unos minutos sin protección cuentan. Seis: revisa. Cambia las almohadillas rotas, bota los tapones desechables y no prestes los tuyos. Recuerda: limpio, bien puesto y todo el tiempo. ¡Así sí te protege! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  posturas: {
    curso: 'ERGO',
    leccion: muestra('Video: Posturas y pausas activas'),
    s3_key: 'muestra/video-posturas.mp4',
    vtt_key: 'muestra/video-posturas.es.vtt',
    nombre: muestra('Video de posturas y pausas activas'),
    bytes: 2891931n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Ese dolor de espalda no es normal. Muchas lesiones empiezan con una mala postura, repetida cada día. Uno: reconoce el riesgo. Posturas forzadas, movimientos repetidos y mucho esfuerzo. Juntos, son peores. Dos: ajusta tu puesto. Trabaja a la altura de los codos, no con los brazos sobre los hombros ni agachado. Tres: si trabajas sentado, apoya la espalda y los pies. La pantalla, a la altura de los ojos. Cuatro: si trabajas de pie, cambia de postura y alterna el apoyo de los pies. Cinco: haz pausas activas. Mueve suave el cuello, los hombros y las manos. Debes sentir tensión, nunca dolor. Seis: ¿dolor, hormigueo o pérdida de fuerza? Avisa pronto. Esperar solo lo empeora. Recuerda: ajusta, alterna y avisa. ¡El trabajo se adapta a ti, no tú al trabajo! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  cargas: {
    curso: 'ERGO',
    leccion: muestra('Video: Levanta cargas sin lesionarte'),
    s3_key: 'muestra/video-cargas.mp4',
    vtt_key: 'muestra/video-cargas.es.vtt',
    nombre: muestra('Video de levantamiento de cargas'),
    bytes: 2770065n,
    duracion_seg: 53,
    transcripcion: muestra(
      'Un solo mal movimiento puede lesionar tu espalda. Levantar bien es más técnica que fuerza. Uno: planifica. Prueba el peso, mira por dónde la vas a agarrar y despeja el camino. Dos: respeta el límite. Hasta 25 kg los hombres y 15 kg las mujeres. Si pesa más, pide ayuda. Tres: acércate, separa los pies y dobla las rodillas. La espalda, recta. Cuatro: levanta con las piernas, sin tirones, y lleva la carga pegada al cuerpo. Cinco: no gires el tronco. Mueve los pies para cambiar de dirección. Y nunca la subas por encima de los hombros. Seis: usa la carretilla o la transpaleta. Empújala, no la jales. La faja no te da más fuerza. Recuerda: planifica, usa las piernas y pide ayuda. ¡Cuida tu espalda! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  fatiga: {
    curso: 'FATIGA',
    leccion: muestra('Video: Reconoce las señales de fatiga'),
    s3_key: 'muestra/video-fatiga.mp4',
    vtt_key: 'muestra/video-fatiga.es.vtt',
    nombre: muestra('Video de señales de fatiga'),
    bytes: 3031639n,
    duracion_seg: 58,
    transcripcion: muestra(
      'Tres segundos con los ojos cerrados bastan. A 80 km/h, avanzas más de 60 m a ciegas. Uno: conoce la causa. Dormir poco, turnos largos, calor y tomar poca agua te van quitando reflejos. Dos: mira las señales. Bostezos seguidos, ojos pesados, cabeceo, mal humor. O no recordar los últimos metros. Tres: cuidado con el microsueño. Llega sin avisar, aunque te esfuerces. La experiencia no te protege. Cuatro: atento a la hora. El mayor riesgo es entre las 2 y las 6 de la mañana. También después de almorzar. Cinco: no te engañes. La música, el aire frío o el café no eliminan el sueño. Solo lo esconden un rato. Seis: si aparece el sueño, detente en un lugar seguro y avisa. No sigas unos minutos más. Recuerda: reconoce, detente y avisa. ¡Contra el sueño no se pelea! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  descanso: {
    curso: 'FATIGA',
    leccion: muestra('Video: Duerme bien y repórtalo a tiempo'),
    s3_key: 'muestra/video-descanso.mp4',
    vtt_key: 'muestra/video-descanso.es.vtt',
    nombre: muestra('Video de descanso y reporte de fatiga'),
    bytes: 2809925n,
    duracion_seg: 54,
    transcripcion: muestra(
      'Tu turno seguro empieza la noche anterior, cuando te vas a dormir. Uno: duerme de 7 a 9 horas, y acuéstate siempre a la misma hora. El sueño que falta se acumula. Dos: prepara tu cuarto. Oscuro, fresco y sin ruido. Y deja el celular un rato antes. Tres: cuida lo que tomas. Nada de café en las horas previas ni alcohol para dormir. Cena ligero. Cuatro: ¿turno de noche? Al dormir de día, tapa la luz y avisa a tu familia. En el turno, come ligero y toma agua. Cinco: respeta tus descansos. Una siesta de 15 a 20 minutos te devuelve la atención. Seis: ¿dormiste mal o tomas un medicamento que da sueño? Dilo antes de operar. Reportar no es una falta. Recuerda: duerme, descansa y reporta. ¡Tu familia te espera despierto! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  sismo: {
    curso: 'EVAC',
    leccion: muestra('Video: Qué hacer en un sismo'),
    s3_key: 'muestra/video-sismo.mp4',
    vtt_key: 'muestra/video-sismo.es.vtt',
    nombre: muestra('Video de qué hacer en un sismo'),
    bytes: 3031157n,
    duracion_seg: 58,
    transcripcion: muestra(
      'En el Perú, un sismo puede ocurrir en cualquier momento. Lo que haces en esos segundos te protege. Uno: prepárate hoy. Ubica la zona segura, tu ruta de salida y el punto de reunión. Ten lista tu mochila de emergencia. Dos: ¡está temblando! No corras. Ve a la zona segura más cercana y aléjate de ventanas y estantes. Tres: si no puedes llegar, agáchate, cúbrete la cabeza y sujétate hasta que pase. Cuatro: cuando termine, sal con calma por la ruta señalizada. Usa las escaleras, nunca el ascensor. Cinco: cuidado al salir. Puede haber réplicas, vidrios o fugas de gas. No enciendas fósforos ni interruptores. Seis: ve al punto de reunión y espera el conteo. Si estás en la costa y el sismo fue fuerte, aléjate del mar. Recuerda: zona segura, calma y punto de reunión. ¡Practícalo en cada simulacro! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
