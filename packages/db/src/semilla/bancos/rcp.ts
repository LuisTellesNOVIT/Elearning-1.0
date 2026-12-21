// RCP · Primeros auxilios y RCP: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: Ley 29783 (primeros auxilios y respuesta ante emergencias), las guías de RCP y primeros
// auxilios de la American Heart Association y la Cruz Roja. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Evaluación de la escena
  unica(
    'facil',
    '¿Qué significa la regla PAS en primeros auxilios?',
    ['Parar, abrir y soplar', 'Proteger, avisar y socorrer', 'Pedir, atender y salir'],
    1,
    'Primero te proteges a ti y al lesionado, luego avisas a la emergencia y después socorres.',
  ),
  unica(
    'facil',
    '¿Qué datos das al llamar a emergencias?',
    [
      'Lugar exacto, qué pasó, cuántos lesionados y su estado',
      'Solo tu nombre',
      'Nada: cuelgas apenas contestan',
    ],
    0,
    'Con datos claros, la ayuda llega antes y preparada. No cuelgues hasta que te lo indiquen.',
  ),
  vf(
    'facil',
    'Si la escena no es segura, no te acercas al lesionado hasta que lo sea.',
    true,
    'Un segundo lesionado complica la emergencia. Primero se controla el peligro o se espera a los especialistas.',
  ),
  unica(
    'facil',
    '¿Qué haces si una persona consciente no quiere que la atiendas?',
    [
      'La atiendo a la fuerza',
      'Me voy sin avisar',
      'Respeto su decisión, me quedo cerca y pido ayuda profesional',
    ],
    2,
    'Se pide permiso a la persona consciente. Si no acepta, se avisa a emergencias y se la acompaña.',
  ),
  unica(
    'media',
    '¿Cuánto tiempo como máximo usas para comprobar si una persona respira?',
    ['Un minuto', 'No más de 10 segundos', 'Cinco minutos'],
    1,
    'Si en 10 segundos no ves una respiración normal, se inicia la RCP. Perder tiempo reduce la supervivencia.',
  ),
  unica(
    'dificil',
    '¿Qué es la respiración agónica (boqueo)?',
    [
      'Una respiración tranquila y profunda',
      'Jadeos lentos e irregulares que no son una respiración normal',
      'Un ronquido de una persona dormida',
    ],
    1,
    'El boqueo aparece en un paro cardíaco. No se confunde con respirar: se inicia la RCP.',
  ),
  multiple(
    'media',
    '¿Qué eslabones tiene la cadena de supervivencia del paro cardíaco? Marca todas las correctas.',
    [
      'Esperar a que la persona despierte sola',
      'Reconocer el paro y llamar a emergencias',
      'Iniciar la RCP de inmediato',
      'Usar el DEA lo antes posible',
    ],
    [1, 2, 3],
    'Cada minuto sin RCP ni desfibrilación reduce mucho la probabilidad de sobrevivir.',
  ),
  unica(
    'dificil',
    'Hay varios lesionados en un accidente. ¿A quién atiendes primero?',
    [
      'A quien está en riesgo de muerte inmediata, como un paro o una hemorragia grave',
      'A quien grita más fuerte',
      'A quien tiene una herida pequeña',
    ],
    0,
    'Se prioriza por gravedad. Quien grita, respira; quien no responde puede estar en paro.',
  ),
  // Reanimación cardiopulmonar
  unica(
    'facil',
    '¿Qué haces si no sabes dar ventilaciones de rescate?',
    [
      'Hago solo compresiones continuas en el pecho',
      'No hago nada hasta que llegue la ambulancia',
      'Solo le echo agua en la cara',
    ],
    0,
    'La RCP solo con las manos, con compresiones continuas, es mucho mejor que no hacer nada.',
  ),
  unica(
    'facil',
    '¿Sobre qué superficie se coloca a la persona para la RCP?',
    ['Una superficie firme y plana', 'Una cama blanda', 'Sentada en una silla'],
    0,
    'Sobre una superficie blanda, las compresiones se pierden y no bombean la sangre.',
  ),
  vf(
    'facil',
    'Durante la RCP hay que dejar que el pecho regrese por completo después de cada compresión.',
    true,
    'Si el pecho no regresa, el corazón no se llena de sangre y la siguiente compresión bombea menos.',
  ),
  unica(
    'facil',
    '¿Cuándo detienes la RCP?',
    [
      'Cuando la persona reacciona, llega ayuda que te reemplaza o estás agotado y sin relevo',
      'A los dos minutos',
      'Cuando te duelen los brazos un poco',
    ],
    0,
    'La RCP se mantiene sin interrupciones hasta que la persona reacciona o te releva otro reanimador o el personal de salud.',
  ),
  unica(
    'media',
    'Si hay dos reanimadores, ¿cada cuánto se cambian las compresiones?',
    ['Cada 30 minutos', 'Cada 2 minutos, aproximadamente', 'Nunca'],
    1,
    'El cansancio reduce la calidad de las compresiones. Se cambia cada 2 minutos, en menos de 10 segundos.',
  ),
  unica(
    'media',
    '¿Cómo abres la vía aérea de una persona inconsciente sin lesión de columna?',
    [
      'Doblando la cabeza hacia el pecho',
      'Inclinando la cabeza hacia atrás y levantando el mentón',
      'Metiendo los dedos en la garganta',
    ],
    1,
    'La maniobra frente-mentón separa la lengua de la parte de atrás de la garganta.',
  ),
  vf(
    'media',
    'Las interrupciones de las compresiones deben durar menos de 10 segundos.',
    true,
    'Al detener las compresiones, la presión que llega al cerebro cae de inmediato. Se minimizan las pausas.',
  ),
  multiple(
    'media',
    '¿Qué caracteriza a una RCP de alta calidad? Marca todas las correctas.',
    [
      'Hacer pausas largas para descansar',
      'Comprimir a 100 a 120 por minuto',
      'Comprimir al menos 5 cm en un adulto',
      'Permitir que el pecho regrese por completo',
    ],
    [1, 2, 3],
    'La RCP de alta calidad también minimiza las interrupciones y evita ventilar en exceso.',
  ),
  unica(
    'dificil',
    '¿Cuál es la profundidad máxima recomendada de las compresiones en un adulto?',
    ['6 cm', '2 cm', '12 cm'],
    0,
    'Las guías recomiendan comprimir entre 5 y 6 cm en un adulto: menos no bombea bien y más puede causar lesiones.',
  ),
  // Uso del DEA (en el módulo de RCP)
  unica(
    'facil',
    '¿Qué hace el desfibrilador externo automático (DEA)?',
    [
      'Analiza el ritmo del corazón y, si hace falta, da una descarga',
      'Mide la presión arterial',
      'Da oxígeno a la persona',
    ],
    0,
    'El DEA da instrucciones por voz y solo descarga si detecta un ritmo que lo necesita.',
  ),
  unica(
    'media',
    '¿Dónde se colocan los parches del DEA en un adulto?',
    [
      'Uno bajo la clavícula derecha y otro en el costado izquierdo, bajo la axila',
      'Los dos en la espalda',
      'En los brazos',
    ],
    0,
    'Los parches se pegan sobre la piel seca, en la posición que muestra el dibujo de cada parche.',
  ),
  unica(
    'media',
    '¿Qué haces mientras el DEA analiza el ritmo?',
    ['Sigo con las compresiones', 'Nadie toca a la persona', 'Le doy ventilaciones'],
    1,
    'El movimiento altera el análisis y, si descarga, puede afectar a quien toca a la persona.',
  ),
  vf(
    'media',
    'Después de la descarga del DEA, se reinicia la RCP de inmediato.',
    true,
    'Se reinicia con compresiones y el DEA vuelve a analizar a los 2 minutos.',
  ),
  unica(
    'dificil',
    'La persona tiene el pecho mojado. ¿Qué haces antes de pegar los parches del DEA?',
    ['Pego los parches igual', 'No uso el DEA', 'Seco el pecho rápidamente'],
    2,
    'El agua desvía la corriente por la piel. Se seca el pecho y se retiran los parches de medicamentos que estorben.',
  ),
  // Hemorragias y quemaduras
  unica(
    'facil',
    '¿Qué haces si la gasa de una herida se empapa de sangre?',
    [
      'Retiro la gasa empapada para ver la herida',
      'Dejo de presionar',
      'Pongo otra gasa encima y sigo presionando',
    ],
    2,
    'Retirar la gasa arranca el coágulo que se está formando. Se agregan más gasas encima.',
  ),
  unica(
    'facil',
    '¿Qué haces ante un sangrado por la nariz?',
    [
      'Echo la cabeza hacia atrás',
      'Me acuesto boca arriba',
      'Inclino la cabeza hacia adelante y presiono las fosas nasales',
    ],
    2,
    'Con la cabeza atrás, la sangre pasa a la garganta y puede causar vómitos o atragantamiento.',
  ),
  vf(
    'facil',
    'Las ampollas de una quemadura se deben reventar para que sane más rápido.',
    false,
    'La ampolla protege la piel de infecciones. No se revienta.',
  ),
  unica(
    'facil',
    'Un compañero tiene un objeto clavado en el brazo. ¿Qué haces?',
    [
      'Lo saco de un tirón',
      'Lo muevo para ver qué tan profundo está',
      'No lo retiro: lo fijo con gasas alrededor y pido ayuda',
    ],
    2,
    'El objeto puede estar taponando la hemorragia. Lo retira el personal de salud.',
  ),
  unica(
    'facil',
    '¿Qué haces si la ropa quedó pegada a una quemadura?',
    [
      'No la retiro y busco atención médica',
      'La arranco de un tirón',
      'Le echo aceite para despegarla',
    ],
    0,
    'Arrancar la ropa pegada arranca también la piel. Se enfría la zona y se traslada al herido.',
  ),
  unica(
    'media',
    '¿Cuánto tiempo se enfría una quemadura con agua?',
    ['Unos segundos', 'No se enfría', 'Al menos 10 minutos'],
    2,
    'Enfriar con agua limpia a temperatura ambiente durante al menos 10 minutos reduce el daño. No se usa hielo.',
  ),
  unica(
    'media',
    '¿Qué haces ante una quemadura con un producto químico en la piel?',
    [
      'Froto la piel con un trapo seco',
      'Aplico otro químico para neutralizar',
      'Retiro la ropa contaminada y lavo con abundante agua corriente',
    ],
    2,
    'El agua abundante arrastra el químico. Se revisa la hoja de seguridad del producto y se busca atención médica.',
  ),
  unica(
    'media',
    '¿Qué es lo primero ante una quemadura eléctrica?',
    [
      'Asegurar que la persona ya no esté en contacto con la energía',
      'Echarle agua a la persona',
      'Tocarla para ver si reacciona',
    ],
    0,
    'Primero se corta la energía. La quemadura eléctrica puede ser grave por dentro aunque por fuera se vea pequeña.',
  ),
  multiple(
    'media',
    '¿Cuáles son signos de shock en un lesionado? Marca todas las correctas.',
    [
      'Mejillas rojas y calientes con pulso lento',
      'Piel pálida, fría y sudorosa',
      'Pulso rápido y débil',
      'Confusión o agitación',
    ],
    [1, 2, 3],
    'El shock es grave: se llama a emergencias, se abriga a la persona y se la mantiene acostada.',
  ),
  unica(
    'dificil',
    'Al colocar un torniquete, ¿qué más se hace?',
    [
      'Se afloja cada minuto',
      'Se anota la hora en que se colocó y no se afloja',
      'Se cubre para que nadie lo vea',
    ],
    1,
    'El personal de salud necesita saber cuánto tiempo lleva el torniquete. Solo ellos lo retiran.',
  ),
  // Fracturas y traslado
  unica(
    'facil',
    '¿Qué haces ante una fractura con el hueso expuesto?',
    [
      'Empujo el hueso hacia adentro',
      'Cubro la herida con una gasa limpia, sin meter el hueso, e inmovilizo',
      'Lavo el hueso con jabón',
    ],
    1,
    'Meter el hueso causa infección y más daño. Se cubre, se controla el sangrado y se inmoviliza.',
  ),
  unica(
    'facil',
    '¿Qué se aplica en un esguince de tobillo en las primeras horas?',
    ['Frío local y reposo, con la pierna elevada', 'Calor intenso', 'Masajes fuertes'],
    0,
    'El frío envuelto en un paño y el reposo reducen la hinchazón. No se aplica hielo directo sobre la piel.',
  ),
  vf(
    'facil',
    'Al inmovilizar una fractura se incluyen las articulaciones de arriba y de abajo.',
    true,
    'Inmovilizar las dos articulaciones vecinas evita que el hueso roto se mueva.',
  ),
  unica(
    'media',
    'Una persona tiene una convulsión. ¿Qué haces?',
    [
      'Le pongo algo en la boca para que no se muerda',
      'La sujeto con fuerza',
      'Retiro los objetos cercanos y protejo su cabeza, sin sujetarla',
    ],
    2,
    'No se mete nada en la boca ni se sujeta. Al terminar, se la coloca de costado y se pide ayuda.',
  ),
  unica(
    'media',
    'Un compañero se desmaya y respira normalmente. ¿Qué haces?',
    [
      'Lo siento de inmediato',
      'Lo coloco en posición lateral de seguridad y vigilo su respiración',
      'Le doy agua',
    ],
    1,
    'De costado, la vía aérea queda libre si vomita. Se vigila la respiración hasta que llegue la ayuda.',
  ),
  unica(
    'media',
    '¿Cómo se traslada a un lesionado con posible lesión de columna?',
    [
      'Cargado en brazos por una persona',
      'Sentado en una silla',
      'Sobre una camilla rígida, moviéndolo en bloque entre varias personas',
    ],
    2,
    'Moverlo en bloque mantiene alineados la cabeza, el cuello y el tronco.',
  ),
  vf(
    'dificil',
    'Ante un golpe de calor se enfría a la persona con paños húmedos y se la lleva a la sombra.',
    true,
    'El golpe de calor es una emergencia: se enfría a la persona mientras llega la ayuda. Si está inconsciente, no se le da de beber.',
  ),
  unica(
    'dificil',
    '¿Qué maniobra se usa ante un atragantamiento en una mujer embarazada?',
    [
      'Compresiones en el pecho en lugar de compresiones abdominales',
      'Compresiones abdominales fuertes',
      'Darle agua',
    ],
    0,
    'En embarazadas o personas con mucho volumen abdominal se comprime el pecho, no el abdomen.',
  ),
];
