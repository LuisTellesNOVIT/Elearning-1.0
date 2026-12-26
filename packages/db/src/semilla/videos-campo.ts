// Videos de liderazgo, izaje, excavaciones y montacargas (T-166 #613). `bytes` es el tamaño real de cada
// archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_CAMPO = {
  conversar: {
    curso: 'LIDER',
    leccion: muestra('Video: Observar y conversar sin sancionar'),
    s3_key: 'muestra/video-conversar-seguro.mp4',
    vtt_key: 'muestra/video-conversar-seguro.es.vtt',
    nombre: muestra('Video de observar y conversar'),
    bytes: 2191046n,
    duracion_seg: 56,
    transcripcion: muestra(
      'Nancy ve a Julio lijando sin lentes. Podría gritarle desde la puerta. Hoy hará algo que funciona mejor. Uno: observa la tarea, no a la persona. Mira el lugar, las herramientas, el ritmo y cómo se trabaja de verdad. Dos: acércate sin asustar, pide una pausa y conversa a solas. Delante de todos, cuesta hablar con confianza. Tres: cuenta lo que viste, sin juzgar. Decir «vi que lijas sin lentes» abre la conversación. Decir «eres descuidado» la cierra. Cuatro: pregunta y escucha. ¿Qué hace difícil trabajar seguro aquí? Julio responde: «Mis lentes están rayados, no veo nada». Cinco: acuerden un cambio concreto. Nancy trae lentes nuevos hoy mismo y Julio no lija hasta tenerlos. Seis: vuelve a ver, otro día. Si el cambio funciona, dilo. Si no funciona, busquen juntos otra solución. Recuerda: observa, pregunta y vuelve. ¡No buscas culpables: buscas qué corregir! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  ejemplo: {
    curso: 'LIDER',
    leccion: muestra('Video: Reconocer, corregir y dar el ejemplo'),
    s3_key: 'muestra/video-ejemplo-lider.mp4',
    vtt_key: 'muestra/video-ejemplo-lider.es.vtt',
    nombre: muestra('Video de reconocer y dar el ejemplo'),
    bytes: 2096725n,
    duracion_seg: 54,
    transcripcion: muestra(
      'Tu equipo te mira todo el día. Y aprende más de lo que haces que de lo que dices en la charla. Uno: da el ejemplo. Usa tu equipo de protección y sigue las mismas reglas que pides, aunque entres solo un minuto. Dos: da tiempo para hacerlo bien. Si solo preguntas cuánto falta, el equipo entiende que lo más importante es correr. Tres: reconoce a tiempo y di qué viste. «Paraste al ver la fuga» enseña mucho más que «buen trabajo». Cuatro: si el peligro es grave, no esperes: primero detén la tarea. Cuando todos estén a salvo, conversa. Cinco: agradece cada reporte, cuenta qué harás y cumple. Nadie debe recibir un castigo por avisar. Seis: corrige lo que hizo difícil trabajar seguro: la herramienta, el apuro o el diseño. Una charla no repara una rejilla rota. Recuerda: ejemplo, tiempo y respuesta. ¡Tu equipo cuida lo que ve que tú cuidas todos los días! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  revisarIzaje: {
    curso: 'IZAJE',
    leccion: muestra('Video: Revisa antes de izar'),
    s3_key: 'muestra/video-revisar-izaje.mp4',
    vtt_key: 'muestra/video-revisar-izaje.es.vtt',
    nombre: muestra('Video de revisión antes de izar'),
    bytes: 2239143n,
    duracion_seg: 56,
    transcripcion: muestra(
      'La eslinga tenía un corte pequeño. «Todavía aguanta», dijo alguien. Ese corte pudo soltar toda la carga. Uno: planifica. Averigua cuánto pesa la carga y si la grúa puede con ella y con los aparejos. Revisa el permiso de izaje. Dos: revisa la eslinga completa. Busca cortes, quemaduras y costuras rotas. Si su etiqueta no se lee, no la uses. Tres: revisa grilletes y ganchos. El pasador va roscado hasta el fondo. El gancho lleva su pestillo y no está deformado. Cuatro: retira lo dañado. Sepáralo, avisa y pide otro. Un nudo no repara una eslinga. Cinco: mira arriba y alrededor. Si hay cables eléctricos en la zona, el prevencionista evalúa antes de empezar. Seis: cierra y señaliza el área de maniobra. Antes de mover la carga, comprueba que no quede nadie dentro de la zona. Recuerda: revisa, retira y cierra la zona. ¡Un izaje seguro empieza en el piso! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  senales: {
    curso: 'IZAJE',
    leccion: muestra('Video: Señales claras y nadie debajo'),
    s3_key: 'muestra/video-senales-izaje.mp4',
    vtt_key: 'muestra/video-senales-izaje.es.vtt',
    nombre: muestra('Video de señales y zona de izaje'),
    bytes: 2199134n,
    duracion_seg: 56,
    transcripcion: muestra(
      'La carga ya estaba en el aire y dos personas daban señales distintas. ¿A quién le hace caso el operador? Uno: elijan un solo señalero, entrenado y autorizado. Su chaleco es de otro color. Debe estar siempre a la vista del operador y lejos de la carga. Dos: acuerden las señales antes de empezar. Usen el código de su obra o planta, y practíquenlo juntos. Tres: el gancho va justo encima de la carga. Levántenla un poco, paren y comprueben que está equilibrada. Si se inclina, bájenla. Cuatro: nadie pasa debajo de la carga, ni un segundo. Tampoco por donde podría caer o balancearse. Cinco: si dudas de una señal, para. Cualquiera puede dar la parada, y se obedece de inmediato. Seis: baja la carga y apóyala bien antes de soltarla. Nunca la dejes suspendida, ni para salir a almorzar. Recuerda: una sola guía, señales claras y nadie debajo. ¡Si hay duda, se para! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  zanja: {
    curso: 'EXCAV',
    leccion: muestra('Video: Reconoce lo que puede fallar'),
    s3_key: 'muestra/video-peligros-zanja.mp4',
    vtt_key: 'muestra/video-peligros-zanja.es.vtt',
    nombre: muestra('Video de peligros en excavaciones'),
    bytes: 2256397n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Esta pared parece firme. Pero un metro cúbico de tierra puede pesar tanto como un auto, y caer de golpe. Uno: no te confíes de una zanja baja. También se puede derrumbar. Nadie entra si no está revisada y protegida. Dos: antes de excavar, averigua qué hay enterrado. Pide los planos de agua, gas y electricidad, y el permiso de excavación. Tres: si aparece una tubería o un cable, paren todo. No lo toques. Aléjate y avisa de inmediato al prevencionista. Cuatro: libera el borde. El peso de la tierra acumulada empuja la pared. En construcción, va a 2 m o más. Cinco: pon barreras y señales. Aleja volquetes y máquinas: su peso y su vibración aflojan el terreno. Seis: busca grietas, agua o tierra que se desprende. Si ves una de estas señales, salgan todos y avisen. Recuerda: averigua, despeja el borde y observa. ¡La tierra puede moverse sin avisar! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  proteger: {
    curso: 'EXCAV',
    leccion: muestra('Video: Protege antes de entrar'),
    s3_key: 'muestra/video-proteger-zanja.mp4',
    vtt_key: 'muestra/video-proteger-zanja.es.vtt',
    nombre: muestra('Video de protección en zanjas'),
    bytes: 2176723n,
    duracion_seg: 55,
    transcripcion: muestra(
      '«Bajo, conecto el tubo y salgo». Un derrumbe no necesita más tiempo que ese. Uno: primero, la protección. No entres sin ella. Paredes inclinadas, entibado o caja metálica, según el estudio del suelo. Dos: espera la revisión diaria de la persona responsable. Se repite después de una lluvia, un sismo o una vibración. Tres: baja por la escalera. En construcción se exige desde 1.20 m de profundidad, sujeta y 1 m más alta que el borde. Cuatro: comprueben que el aire se renueve. Un asistente se queda arriba, siempre en contacto contigo. Cinco: sal antes de que trabaje la máquina o empiece el relleno. Nunca te pongas debajo de un tubo que baja. Seis: si alguien queda atrapado, no entres ni uses la máquina. Aleja a todos del borde y llama al 116 y al 106. Recuerda: protege, revisa y recién entra. ¡Ningún tubo vale tu vida! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  peatones: {
    curso: 'MONTAC',
    leccion: muestra('Video: Rutas, puntos ciegos y prioridad'),
    s3_key: 'muestra/video-montacargas-peatones.mp4',
    vtt_key: 'muestra/video-montacargas-peatones.es.vtt',
    nombre: muestra('Video de peatones y montacargas'),
    bytes: 2137074n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Un montacargas pesa mucho más de lo que parece y no frena de golpe. Y quien lo maneja no siempre te ve. Uno: camina por la ruta marcada. Los atajos entre estantes parecen rápidos, pero te ponen en su camino. Dos: guarda el celular y quítate los audífonos. Necesitas ver y oír: algunos montacargas casi no hacen ruido. Tres: en esquinas, puertas y cruces, detente y mira a ambos lados. Son puntos ciegos: desde ahí no te ven venir. Cuatro: busca la mirada de quien opera. Cruza solo cuando el equipo se detenga y te dé el paso con una señal. Cinco: nunca pases debajo de las horquillas, aunque estén vacías. Tampoco te pares entre el equipo y una pared. Seis: si tú manejas, el peatón va primero. Baja la velocidad, toca la bocina en cada cruce y detente si alguien se acerca. Recuerda: ruta marcada, mirada y paso. ¡Si no estás seguro de que te vio, no cruces! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  operar: {
    curso: 'MONTAC',
    leccion: muestra('Video: Inspección, carga estable y estacionamiento'),
    s3_key: 'muestra/video-montacargas-operacion.mp4',
    vtt_key: 'muestra/video-montacargas-operacion.es.vtt',
    nombre: muestra('Video de inspección y carga del montacargas'),
    bytes: 2165856n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Óscar maneja montacargas hace 10 años. Igual, empieza cada turno del mismo modo: revisando. Uno: opera solo si estás entrenado y si tu empresa te autorizó. Este curso, por sí solo, no te habilita. Dos: revisa frenos, dirección, bocina, llantas, horquillas y fugas. Si algo falla, el equipo no se usa y avisas de inmediato. Tres: mira la placa de capacidad. La carga va pareja, pegada al respaldo y dentro de ese límite. Cuatro: circula con la carga baja y sin pasajeros. Si la carga te tapa la vista, ve en reversa, mirando hacia atrás. Cinco: en una rampa, la carga va siempre del lado de arriba. Sube de frente, baja en reversa y no gires. Seis: si tu equipo con asiento se vuelca, no saltes. Con el cinturón puesto, sujétate y quédate dentro. Recuerda: revisa, carga bien y estaciona con las horquillas en el piso y el freno puesto. ¡Y llévate la llave! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
