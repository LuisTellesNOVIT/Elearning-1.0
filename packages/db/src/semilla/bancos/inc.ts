// INC · Prevención y control de incendios: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: Ley 29783 (preparación y respuesta ante emergencias), NTP 350.043-1 (extintores
// portátiles), NTP 399.010-1 (señales de seguridad) y la norma A.130 del RNE. Todas son de muestra
// (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // El fuego y sus causas
  unica(
    'facil',
    '¿Qué elemento se agrega al triángulo para formar el tetraedro del fuego?',
    ['La reacción en cadena', 'El humo', 'La ceniza'],
    0,
    'El tetraedro suma la reacción en cadena al combustible, el oxígeno y el calor. Si falta uno, el fuego se apaga.',
  ),
  unica(
    'facil',
    '¿Cuál es una causa común de incendio en el trabajo?',
    [
      'Las instalaciones eléctricas sobrecargadas o en mal estado',
      'Las paredes pintadas de blanco',
      'Las ventanas cerradas',
    ],
    0,
    'Las fallas eléctricas, las chispas y las fuentes de calor cerca de combustibles inician muchos incendios.',
  ),
  vf(
    'facil',
    'El humo de un incendio causa más muertes que las llamas.',
    true,
    'El humo contiene gases tóxicos como el monóxido de carbono y quita la visibilidad.',
  ),
  unica(
    'facil',
    '¿Dónde se botan los trapos con aceite o solvente?',
    [
      'En un recipiente metálico con tapa, destinado para eso',
      'En el tacho de papeles',
      'Debajo de la mesa de trabajo',
    ],
    0,
    'Los trapos con aceite pueden calentarse y encenderse solos. Se guardan en recipientes metálicos cerrados.',
  ),
  unica(
    'facil',
    '¿Qué haces si sientes olor a gas en una cocina o un almacén?',
    [
      'No enciendo luces ni equipos, ventilo si puedo y aviso',
      'Prendo la luz para buscar la fuga',
      'Enciendo un fósforo para ver mejor',
    ],
    0,
    'Una chispa de un interruptor puede encender el gas. Se sale del lugar y se avisa para cortar el suministro.',
  ),
  unica(
    'media',
    '¿Qué método de extinción actúa quitando el oxígeno al fuego?',
    ['Sofocación', 'Enfriamiento', 'Eliminación del combustible'],
    0,
    'Cubrir el fuego con una manta o con espuma lo sofoca, porque impide que le llegue el oxígeno.',
  ),
  unica(
    'media',
    '¿Cómo se propaga el calor de un incendio por una viga metálica?',
    ['Por conducción', 'Por radiación', 'Por convección'],
    0,
    'En la conducción, el calor viaja a través de un material sólido, como el metal, y puede encender combustibles lejos del foco.',
  ),
  multiple(
    'media',
    '¿Cuáles son métodos para apagar un fuego? Marca todas las correctas.',
    [
      'Enfriar el combustible',
      'Quitar el oxígeno',
      'Interrumpir la reacción en cadena',
      'Agregar más combustible',
    ],
    [0, 1, 2],
    'Cada método ataca un lado del tetraedro del fuego: calor, oxígeno, combustible o reacción en cadena.',
  ),
  vf(
    'media',
    'Los vapores de un líquido inflamable pueden encenderse aunque la llama esté lejos del envase.',
    true,
    'Los vapores se desplazan y, al encontrar una fuente de ignición, el fuego regresa al envase.',
  ),
  unica(
    'dificil',
    '¿Qué es el punto de inflamación de un líquido?',
    [
      'La temperatura mínima a la que desprende vapores que pueden encenderse',
      'La temperatura a la que hierve',
      'La temperatura a la que se congela',
    ],
    0,
    'Cuanto más bajo es el punto de inflamación, más peligroso es el líquido: la gasolina desprende vapores inflamables aun en frío.',
  ),
  unica(
    'dificil',
    '¿Por qué el humo caliente se acumula primero en el techo?',
    [
      'Porque los gases calientes son menos densos y suben por convección',
      'Porque el techo atrae el humo',
      'Porque el piso está más caliente',
    ],
    0,
    'Por eso, con humo, se avanza agachado: cerca del piso el aire es más limpio y fresco.',
  ),
  // Clases de fuego y extintores
  unica(
    'facil',
    '¿Qué clase de fuego ocurre en un equipo eléctrico energizado?',
    ['Clase C', 'Clase A', 'Clase K'],
    0,
    'La clase C es fuego en equipos eléctricos energizados. Se usa un agente que no conduzca la electricidad.',
  ),
  unica(
    'facil',
    '¿Qué clase de fuego involucra metales combustibles como el magnesio?',
    ['Clase D', 'Clase B', 'Clase A'],
    0,
    'Los metales combustibles requieren agentes especiales de clase D; el agua puede empeorar el fuego.',
  ),
  vf(
    'facil',
    'Todos los extintores sirven para todas las clases de fuego.',
    false,
    'Cada extintor indica en su etiqueta las clases de fuego para las que sirve.',
  ),
  unica(
    'facil',
    '¿Dónde ves para qué clases de fuego sirve un extintor?',
    ['En la etiqueta del extintor', 'En el color de la manguera', 'En el tamaño del cilindro'],
    0,
    'La etiqueta indica el agente, las clases de fuego y las instrucciones de uso.',
  ),
  unica(
    'media',
    '¿Para qué clases de fuego es adecuado un extintor de CO₂?',
    ['B y C', 'Solo A', 'Solo D'],
    0,
    'El CO₂ desplaza el oxígeno y no deja residuos ni conduce la electricidad. En fuegos de clase A puede reavivarse la brasa.',
  ),
  unica(
    'media',
    '¿Por qué no se usa agua en un fuego de aceite o gasolina?',
    [
      'Porque esparce el líquido encendido y agranda el fuego',
      'Porque el agua se evapora muy rápido',
      'Porque mancha el piso',
    ],
    0,
    'El líquido inflamable flota sobre el agua y se esparce. Se usa PQS, espuma o CO₂.',
  ),
  unica(
    'media',
    '¿Qué agente usa el extintor de clase K?',
    [
      'Un agente húmedo que forma una capa sobre el aceite caliente',
      'Arena seca',
      'Agua a presión',
    ],
    0,
    'El agente húmedo enfría y sella la superficie del aceite de cocina para que no se vuelva a encender.',
  ),
  multiple(
    'media',
    '¿Dónde y cómo se ubica un extintor? Marca todas las correctas.',
    [
      'En un lugar visible y señalizado',
      'Sin obstáculos que impidan tomarlo',
      'Cerca de los riesgos que protege',
      'Bajo llave en una oficina',
    ],
    [0, 1, 2],
    'El extintor debe estar a la mano en segundos. La señal roja indica su ubicación.',
  ),
  vf(
    'media',
    'El polvo químico seco puede dañar equipos electrónicos delicados.',
    true,
    'El PQS deja un residuo corrosivo. En salas de cómputo se prefiere CO₂ o agentes limpios.',
  ),
  unica(
    'dificil',
    '¿Qué registra la tarjeta de inspección del extintor?',
    [
      'Las fechas de inspección, recarga y mantenimiento, y quién las hizo',
      'Los nombres de quienes lo usaron',
      'El precio del extintor',
    ],
    0,
    'La tarjeta permite comprobar que el extintor se inspecciona y mantiene según la NTP 350.043-1.',
  ),
  unica(
    'dificil',
    '¿Por qué un extintor de PQS ABC sirve para fuegos de clase A?',
    [
      'Porque su polvo de fosfato forma una capa que aísla la brasa del oxígeno',
      'Porque enfría como el agua',
      'Porque tiene más presión',
    ],
    0,
    'El fosfato monoamónico se funde sobre el material sólido y evita que la brasa se reavive.',
  ),
  // Uso del extintor
  unica(
    'facil',
    '¿Qué se retira primero para usar un extintor?',
    ['El pasador de seguridad', 'La etiqueta', 'El manómetro'],
    0,
    'El pasador evita que se dispare por accidente. Se retira y luego se apunta a la base del fuego.',
  ),
  unica(
    'facil',
    '¿Qué haces con un extintor después de usarlo, aunque sea un poco?',
    [
      'Aviso para que lo recarguen',
      'Lo devuelvo a su lugar sin avisar',
      'Lo guardo en mi casillero',
    ],
    0,
    'Un extintor usado parcialmente puede quedarse sin presión. Se reporta para recargarlo.',
  ),
  vf(
    'facil',
    'Solo se combate un fuego pequeño, que está empezando y no bloquea tu salida.',
    true,
    'Si el fuego es grande o se extiende, se evacúa y se llama a los bomberos.',
  ),
  unica(
    'facil',
    'Un compañero intenta apagar el fuego solo. ¿Qué haces?',
    [
      'Aviso a la brigada y acerco otro extintor si es seguro',
      'Me quedo grabando con el celular',
      'Abro las ventanas para que entre más aire',
    ],
    0,
    'Se da la alarma y se apoya sin exponerse. Abrir ventanas aviva el fuego.',
  ),
  unica(
    'media',
    'Al usar el extintor en exteriores, ¿dónde te colocas respecto del viento?',
    ['Con el viento a tu espalda', 'Con el viento de frente', 'Da igual'],
    0,
    'Con el viento a la espalda, el agente llega al fuego y el humo y el calor se alejan de ti.',
  ),
  unica(
    'media',
    '¿Qué haces después de apagar un fuego pequeño con el extintor?',
    [
      'Retrocedo sin dar la espalda y vigilo que no se reavive',
      'Me voy de inmediato',
      'Toco las brasas para ver si siguen calientes',
    ],
    0,
    'El fuego puede reavivarse. Se vigila y se informa a la brigada para que revise la zona.',
  ),
  vf(
    'media',
    'Un extintor portátil de 6 kg descarga su contenido en pocos segundos.',
    true,
    'La descarga dura poco tiempo, por eso hay que apuntar bien a la base desde el inicio.',
  ),
  unica(
    'media',
    '¿Qué indica la aguja del manómetro en la zona roja?',
    [
      'Que el extintor no tiene presión suficiente o tiene sobrepresión',
      'Que está listo para usar',
      'Que está recién recargado',
    ],
    0,
    'Solo la zona verde indica presión correcta. Si la aguja está fuera, se reporta el extintor.',
  ),
  multiple(
    'dificil',
    '¿Cuándo no intentas apagar un fuego con un extintor? Marca todas las correctas.',
    [
      'Cuando el fuego ya se extendió al techo o a varias áreas',
      'Cuando no sabes qué clase de fuego es',
      'Cuando el humo te impide respirar o ver',
      'Cuando tienes una salida a tu espalda y el fuego es pequeño',
    ],
    [0, 1, 2],
    'Con un fuego pequeño y una salida a la espalda sí se puede intentar. En los demás casos, se evacúa.',
  ),
  // Evacuación
  unica(
    'facil',
    '¿Qué haces si ves fuego y nadie ha dado la alarma?',
    [
      'Activo la alarma o aviso de inmediato a la brigada',
      'Espero a que otro lo haga',
      'Sigo trabajando',
    ],
    0,
    'Dar la alarma a tiempo permite evacuar y controlar el fuego antes de que crezca.',
  ),
  unica(
    'facil',
    '¿Qué haces al salir de una oficina en un incendio, si es seguro?',
    [
      'Cierro la puerta al salir, sin llave',
      'Dejo la puerta abierta',
      'Cierro la puerta con llave',
    ],
    0,
    'La puerta cerrada retrasa el paso del fuego y del humo. Sin llave, la brigada puede revisar el ambiente.',
  ),
  vf(
    'facil',
    'En un incendio se usa el ascensor para evacuar más rápido.',
    false,
    'El ascensor puede detenerse o llevarte al piso del incendio. Se usan las escaleras.',
  ),
  unica(
    'media',
    'Quedas atrapado en una habitación por el humo. ¿Qué haces?',
    [
      'Tapo las rendijas de la puerta con trapos, me hago visible en una ventana y pido ayuda',
      'Abro la puerta para salir corriendo entre el humo',
      'Me escondo debajo de la cama',
    ],
    0,
    'Sellar las rendijas frena el humo; hacerte visible y pedir ayuda permite que los bomberos te ubiquen.',
  ),
  unica(
    'media',
    '¿Para qué sirven los detectores de humo?',
    [
      'Para dar aviso temprano de un incendio',
      'Para apagar el fuego',
      'Para medir la temperatura del ambiente',
    ],
    0,
    'El aviso temprano da tiempo para evacuar y controlar el fuego cuando todavía es pequeño.',
  ),
  multiple(
    'media',
    '¿Qué hace la brigada contra incendios? Marca todas las correctas.',
    [
      'Combate los fuegos incipientes con los equipos disponibles',
      'Apoya la evacuación',
      'Recibe a los bomberos y les informa',
      'Reemplaza a los bomberos en incendios grandes',
    ],
    [0, 1, 2],
    'La brigada actúa en fuegos que empiezan y apoya la evacuación. Los incendios grandes los atienden los bomberos.',
  ),
  unica(
    'dificil',
    '¿Quién puede usar el gabinete contra incendios con manguera?',
    ['El personal entrenado de la brigada', 'Cualquier visitante', 'Solo el personal de limpieza'],
    0,
    'La manguera tiene mucha presión y requiere entrenamiento. Además, el agua no se usa en fuegos eléctricos.',
  ),
  vf(
    'dificil',
    'Después de un incendio controlado, el personal puede volver a su área apenas se apagan las llamas.',
    false,
    'Se vuelve solo con la autorización de la brigada o de los bomberos, cuando el área se ventiló y se revisó.',
  ),
  unica(
    'dificil',
    '¿Por qué las puertas cortafuego deben mantenerse cerradas?',
    [
      'Porque frenan el avance del fuego y del humo hacia las rutas de escape',
      'Porque así se ahorra luz',
      'Porque así se evita el ruido',
    ],
    0,
    'Una puerta cortafuego trabada con una cuña deja pasar el humo a las escaleras de evacuación.',
  ),
];
