// SOL · T-156 (#593): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000015',
  codigo: 'SOL',
  titulo: 'Sol y calor: radiación UV e hidratación',
  categoria: 'Salud',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/sol.jpg',
  descripcion: muestra(
    'Cómo protegerte de la radiación solar y del calor en el trabajo, y qué hacer ante un golpe de calor.',
  ),
  aprendizajes: [
    'Reconocer cuándo la radiación solar es un riesgo alto',
    'Protegerte con horario, sombra, ropa y bloqueador',
    'Tomar agua, descansar y acostumbrarte al calor de a pocos',
    'Reconocer un golpe de calor y actuar de inmediato',
  ],
  habilidades: ['Protección solar', 'Hidratación', 'Respuesta ante el calor'],
};

const MAS_SOL = parrafo(
  'Para saber más: <a href="https://busquedas.elperuano.pe/dispositivo/NL/2505637-1">D.S. 003-2026-SA, reglamento de la Ley 30102</a>.',
);

export const LECTURAS = [
  [
    parrafo(
      'El sol trae luz, calor y <strong>radiación ultravioleta (UV)</strong>. La radiación UV no se ve ni se siente: cuando la piel arde, ya se quemó.',
    ),
    seccion(
      '1. Qué daño causa',
      lista(
        '<strong>En la piel:</strong> quemaduras y, con los años, cáncer de piel.',
        '<strong>En los ojos:</strong> lesiones como las cataratas.',
        '<strong>En las defensas del cuerpo:</strong> las debilita.',
      ),
      parrafo(
        'El daño <strong>se acumula toda la vida</strong>. El tipo de piel cambia el grado de daño, pero toda piel necesita protección, también la oscura.',
      ),
    ),
    seccion(
      '2. Cuándo recibes más radiación',
      tabla(
        ['Situación', 'Qué debes saber'],
        [
          '<strong>La hora</strong>',
          'Evita el sol directo de 10 de la mañana a 4 de la tarde. En la Sierra, desde las 9',
        ],
        ['<strong>La altura</strong>', 'A más altura, más radiación: el aire detiene menos'],
        [
          '<strong>El reflejo</strong>',
          'El agua, la arena y la nieve la devuelven. Te llega aunque estés bajo un toldo',
        ],
        ['<strong>Las nubes</strong>', 'No la detienen del todo. Un día nublado también quema'],
      ),
      parrafo(
        'El <strong>índice UV</strong> mide la intensidad: a mayor número, mayor daño. El Senamhi publica el pronóstico en su página web.',
      ),
    ),
    seccion(
      '3. Cuándo el riesgo es alto',
      parrafo(
        'Si tu labor habitual es al sol directo, el reglamento considera riesgo alto, entre otros casos, cuando:',
      ),
      lista(
        'el índice UV es de <strong>6 o más</strong>, o',
        'pasas al sol el <strong>30 % o más</strong> de tu jornada diaria o semanal, sin importar el índice.',
      ),
    ),
    seccion(
      '4. Lo que le toca a tu empresa',
      lista(
        'Identificar el peligro y evaluar el riesgo de cada puesto.',
        'Evitar, en lo posible, las tareas al sol en el horario de mayor cuidado.',
        '<strong>Rotar</strong> a quienes tienen riesgo alto, para que cada uno pase menos tiempo al sol.',
        'Informarte sobre los riesgos y cómo protegerte.',
        'Incluir la revisión de la <strong>piel y los ojos</strong> en tu examen médico ocupacional.',
        'Darte el EPP sin costo.',
      ),
      parrafo(
        'El EPP es una medida <strong>complementaria</strong>. Primero van el cambio de hora, la sombra y la rotación.',
      ),
    ),
    seccion(
      '5. Cúbrete bien',
      tabla(
        ['Protege', 'Con qué'],
        ['Brazos y cuerpo', 'Camisa de manga larga'],
        [
          'Nuca y orejas',
          'Cubrenuca sujeto al casco. No cambies el casco por un sombrero o una gorra',
        ],
        ['Ojos', 'Lentes de seguridad oscuros, con filtro UV'],
        [
          'Piel descubierta: cara, orejas, cuello y manos',
          'Bloqueador FPS 30 o más, que cubra UVA y UVB, cada 2 horas',
        ],
      ),
      lista(
        'El <strong>FPS</strong> indica cuántas veces aumenta la defensa de la piel antes de enrojecer. No son horas de permiso.',
        'Ningún bloqueador protege al 100 %. No lo uses para quedarte más tiempo al sol.',
      ),
    ),
    aviso(
      '<strong>¿Una mancha o un lunar que crece, cambia o no sana?</strong> Avisa al médico ocupacional. Una revisión a tiempo hace la diferencia.',
    ),
    MAS_SOL,
  ],
  [
    parrafo(
      'Tu cuerpo se enfría con el sudor. Si pierdes mucha agua o el calor es demasiado, <strong>ya no puede enfriarse</strong> y te enfermas.',
    ),
    seccion(
      '1. Toma agua antes de tener sed',
      lista(
        'En una tarea moderada con calor, toma <strong>un vaso (unos 240 ml) cada 15 a 20 minutos</strong>.',
        'No tomes mucho de golpe. En general, no pases de <strong>6 vasos por hora</strong>.',
        'El agua debe estar fresca y <strong>cerca del trabajo</strong>, con un vaso para cada persona.',
        'Si sudas mucho por varias horas, suma una bebida con <strong>electrolitos</strong>: repone las sales que pierdes.',
        'Evita el alcohol, también el día anterior, y las bebidas con mucha cafeína o azúcar, como las energizantes.',
        'No tomes pastillas de sal.',
      ),
      parrafo(
        'Si tienes una enfermedad del corazón o del riñón, o tomas medicinas, pregunta al médico ocupacional cuánta agua te conviene.',
      ),
    ),
    seccion(
      '2. Organiza el trabajo y descansa',
      lista(
        'Haz las tareas pesadas <strong>a primera hora</strong>.',
        'Descansa en la sombra y con aire, no en una cabina cerrada al sol.',
        'Si sube el calor, las pausas son <strong>más largas y más seguidas</strong>.',
        'Trabaja en pareja: cada uno vigila al otro. Quien se enferma por calor a veces no se da cuenta.',
      ),
    ),
    seccion(
      '3. Acostúmbrate de a pocos',
      parrafo('El cuerpo necesita varios días para adaptarse al calor.'),
      lista(
        '<strong>Si eres nuevo:</strong> el primer día, hasta el 20 % del tiempo normal de exposición. Luego, hasta 20 % más cada día.',
        '<strong>Si vuelves después de una semana o más:</strong> empieza también de a pocos, aunque tengas experiencia.',
      ),
    ),
    seccion(
      '4. Reconoce las señales',
      tabla(
        ['Qué es', 'Qué ves', 'Qué haces'],
        [
          '<strong>Calambres</strong>',
          'Dolor en piernas, brazos o abdomen',
          'Para, ve a la sombra y toma agua o una bebida con electrolitos. Si no pasan en 1 hora, busca atención médica',
        ],
        [
          '<strong>Agotamiento por calor</strong>',
          'Dolor de cabeza, mareo, náuseas, debilidad, sed, mucho sudor',
          'Llévalo a la sombra y quítale la ropa de más. Refréscalo y dale agua fresca a sorbos seguidos. Acompáñalo a recibir atención médica',
        ],
        [
          '<strong>Golpe de calor</strong>',
          'Confusión, habla rara, desmayo o convulsión. Piel muy caliente, seca o con mucho sudor',
          '<strong>Es una emergencia: 106</strong> y enfriarlo de inmediato',
        ],
      ),
    ),
    seccion(
      '5. Golpe de calor: cada minuto cuenta',
      '<ol><li><strong>Pide que llamen al 106.</strong></li><li>Llévalo a la sombra o a un lugar fresco.</li><li>Quítale la ropa de más.</li><li>Enfríalo: agua fría en todo el cuerpo, o hielo envuelto en el cuello, las axilas y la ingle. Dale aire.</li><li>Quédate con él hasta que llegue la ayuda.</li></ol>',
      lista(
        '<strong>No le des de beber</strong> si está confundido o inconsciente: se puede atorar.',
        'No esperes a la ambulancia para empezar a enfriarlo.',
        'Si deja de responder y no respira normal, <strong>inicia la RCP</strong>.',
      ),
    ),
    aviso(
      '<strong>¿Dolor de cabeza o mareo con calor?</strong> Para, ve a la sombra y avisa. Seguir «solo un rato más» puede costarte la vida.',
    ),
    MAS_SOL,
  ],
] as const;

export const CASOS = [
  [
    '<p>Huancayo, 8 de la mañana. Tu cuadrilla va a abrir una zanja en un terreno sin sombra. El plan dice: «De 11 a 1». El cielo está nublado y el pronóstico marca un índice UV de 9.</p>',
    decision(
      '¿Qué le propones a tu supervisora?',
      [
        [
          'Hacerla de 11 a 1, con bloqueador para todos',
          'El bloqueador solo complementa. La cuadrilla recibiría el sol más fuerte.',
        ],
        [
          'Empezar ahora y dejar para la tarde lo que se hace bajo techo',
          'Cambiar la hora reduce la exposición de todos.',
        ],
        [
          'Hacerla de 11 a 1, porque está nublado',
          'Las nubes no detienen toda la radiación, y un índice de 9 es muy alto.',
        ],
      ],
      1,
    ),
    decision(
      'A las 9 todavía falta un tramo que no puede esperar. ¿Qué hacen?',
      [
        [
          'Ponen un toldo y se turnan para cavar',
          'La sombra y la rotación bajan el tiempo al sol de cada persona.',
        ],
        [
          'Siguen los mismos dos, para acabar rápido',
          'Esas dos personas reciben toda la radiación.',
        ],
        ['Trabajan sin mangas para no sudar tanto', 'Más piel descubierta es más daño.'],
      ],
      0,
    ),
    decision(
      'Rosa quiere cambiar su casco por un sombrero de ala ancha. Cerca trabaja una excavadora. ¿Qué le dices?',
      [
        ['Que lo haga: el sombrero da más sombra', 'El sombrero no protege la cabeza de un golpe.'],
        [
          'Que vaya sin casco ni sombrero, con más bloqueador',
          'Perdería la protección contra golpes y contra el sol.',
        ],
        [
          'Que mantenga el casco y le ponga un cubrenuca',
          'Así se protege de los golpes y del sol a la vez.',
        ],
      ],
      2,
    ),
    '<p>Cambiaron la hora, buscaron sombra y recién después completaron con el EPP. Ese es el orden correcto.</p>',
  ],
  [
    '<p>Piura, enero. Es el primer día de Kevin techando un almacén. Hace mucho calor y Kevin dice: «Yo aguanto, trabajo la jornada completa».</p>',
    decision(
      '¿Qué le respondes?',
      [
        [
          'Que hoy trabaja poco tiempo al calor y cada día suma más',
          'El primer día no pasa del 20 % del tiempo normal. Su cuerpo aún no se adapta.',
        ],
        [
          'Que pruebe la jornada completa y descanse si se siente mal',
          'Los primeros días son los más peligrosos. No se espera a sentirse mal.',
        ],
        [
          'Que tome bastante agua y ya no necesitará pausas',
          'El agua ayuda, pero no reemplaza las pausas ni la adaptación.',
        ],
      ],
      0,
    ),
    decision(
      'Al rato, a Kevin le da un calambre en la pierna. ¿Qué hace?',
      [
        [
          'Estira la pierna y sigue techando',
          'El calambre avisa que perdió agua y sales. Además, está en altura.',
        ],
        [
          'Toma dos pastillas de sal',
          'No se recomiendan. Lo mejor es agua o una bebida con electrolitos.',
        ],
        [
          'Baja con cuidado, descansa en la sombra y toma agua',
          'Se recupera y evita que empeore. Si no pasa en 1 hora, va al médico.',
        ],
      ],
      2,
    ),
    decision(
      'Más tarde, Nora tiene náuseas, le duele la cabeza y suda mucho. Está bien despierta. ¿Qué haces?',
      [
        ['Le digo que se siente sola un rato', 'Puede empeorar y nadie lo notaría.'],
        [
          'La llevo a la sombra, la refresco y le doy agua a sorbos',
          'Es agotamiento por calor. Sigue con ella y busca atención médica.',
        ],
        [
          'Le doy un analgésico para que termine',
          'Quita el dolor, no el calor. Seguir la pone en peligro.',
        ],
      ],
      1,
    ),
    '<p>Kevin volvió al día siguiente y sumó un poco más de tiempo. Nora recibió atención médica y se recuperó. Nadie llegó a un golpe de calor.</p>',
  ],
] as const;
