// MANOS · T-156 (#593): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import type { FichaCurso } from './ficha.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000013',
  codigo: 'MANOS',
  titulo: 'Manos seguras: herramientas y máquinas',
  categoria: 'Seguridad',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/manos.jpg',
  descripcion: muestra(
    'Cómo cuidar tus manos al usar herramientas y máquinas, y qué hacer si alguien se lesiona.',
  ),
  aprendizajes: [
    'Elegir y revisar tus herramientas antes de usarlas',
    'Reconocer los puntos de una máquina que cortan, aplastan o atrapan',
    'Respetar las guardas y bloquear la máquina antes de meter la mano',
    'Actuar ante una lesión en la mano',
  ],
  habilidades: ['Uso seguro de herramientas', 'Protección de máquinas', 'Cuidado de las manos'],
};

export const LECTURAS = [
  [
    parrafo(
      'Usas las manos en casi todo tu trabajo, y por eso son de las partes del cuerpo que más se lesionan. La mayoría de esas lesiones <strong>se puede evitar</strong>.',
    ),
    seccion(
      '1. Cómo se lesionan las manos',
      tabla(
        ['Lesión', 'Cómo ocurre'],
        ['<strong>Corte</strong>', 'La hoja resbala o tocas un filo'],
        ['<strong>Golpe</strong>', 'La llave se zafa o el martillo falla'],
        ['<strong>Pinchazo</strong>', 'Llevas una punta en el bolsillo'],
        ['<strong>Atrapamiento</strong>', 'Una parte que gira jala el guante o la manga'],
      ),
    ),
    seccion(
      '2. Elige y revisa tu herramienta',
      parrafo(
        'Usa cada herramienta <strong>solo para lo que fue hecha</strong>. Un cincel no es un destornillador.',
      ),
      tabla(
        ['Herramienta', 'No la uses si…', 'Qué puede pasar'],
        [
          'Martillo o serrucho',
          'El mango está flojo, rajado o roto',
          'La cabeza o la hoja se suelta',
        ],
        ['Llave', 'La boca está gastada o abierta', 'Resbala y te golpeas'],
        ['Cincel', 'La cabeza está aplastada, con rebabas', 'Saltan esquirlas al golpearlo'],
        ['Destornillador', 'La punta está rota', 'Se zafa del tornillo'],
        ['Cuchilla', 'La hoja no tiene filo', 'Haces más fuerza y se te escapa'],
      ),
      aviso(
        '<strong>¿Está dañada?</strong> Retírala de uso, ponle una tarjeta de «No usar» y avisa. No la arregles con cinta ni la dejes en su sitio para otro.',
      ),
    ),
    seccion(
      '3. Úsala bien',
      lista(
        '<strong>Sujeta la pieza</strong> en una prensa de banco o con mordazas, nunca en la palma.',
        '<strong>Corta hacia afuera</strong>, lejos de tu cuerpo, con la otra mano fuera del recorrido de la hoja.',
        '<strong>Jala la llave hacia ti</strong>, con los pies firmes. Si solo puedes empujar, hazlo con la palma abierta. No le agregues un tubo.',
        '<strong>Entrégala por el mango</strong>, en la mano y con la hoja guardada. No la lances.',
        '<strong>Llévala</strong> en una caja o un portaherramientas, no en el bolsillo. Al terminar, guárdala en su lugar, con el filo cubierto.',
      ),
    ),
    seccion(
      '4. Si es eléctrica o de aire',
      lista(
        'Desconéctala para cambiar un accesorio, para limpiarla y cuando no la uses. Jala del <strong>enchufe</strong>, no del cable.',
        'Al llevarla enchufada, mantén el <strong>dedo fuera del interruptor</strong>.',
        'No le quites la guarda. Si estorba, busca otra herramienta u otro método.',
        'Usa lentes de seguridad: saltan partículas.',
        'No apuntes el aire comprimido a nadie, tampoco a tu ropa ni a tu piel.',
      ),
      parrafo('<strong>Para cambiar el disco de una amoladora</strong>, si estás autorizado:'),
      '<ol><li>Apágala y espera a que el disco se detenga solo.</li><li>Desconéctala.</li><li>Cambia el disco por uno sin rajaduras. Sus RPM deben ser <strong>iguales o mayores</strong> que las de la máquina.</li><li>Comprueba que la guarda esté firme y entre tú y el disco.</li><li>Conéctala.</li><li>Pruébala fuera de la línea del disco, hasta que tome velocidad. Un disco dañado puede romperse al arrancar.</li></ol>',
    ),
    seccion(
      '5. El guante correcto',
      tabla(
        ['Riesgo', 'Guante'],
        ['Filos, planchas o vidrio', 'Anticorte'],
        ['Aceites e hidrocarburos', 'De nitrilo'],
        ['Electricidad', 'Dieléctrico, nunca de cuero solo'],
      ),
      aviso(
        '<strong>Cerca de partes que giran, no uses guantes.</strong> La máquina puede jalar el guante, y tu mano con él. Si tu tarea necesita otra protección, la define su procedimiento.',
      ),
    ),
    MAS,
  ],
  [
    parrafo(
      'Una máquina es más rápida que tú. No confíes en tus reflejos: <strong>mantén las manos fuera de la zona de peligro</strong>.',
    ),
    seccion(
      '1. Dónde está el peligro',
      tabla(
        ['Zona', 'Qué hace', 'Ejemplo'],
        [
          '<strong>Punto de operación</strong>',
          'Corta, dobla o prensa el material',
          'La hoja de una cizalla',
        ],
        [
          '<strong>Punto de atrapamiento</strong>',
          'Dos partes se juntan y jalan lo que entra',
          'Dos rodillos, dos engranajes, una faja al llegar a su polea',
        ],
        [
          '<strong>Parte que gira</strong>',
          'Engancha mangas, guantes, cabello y joyas',
          'Un eje, una broca, el plato de un torno',
        ],
      ),
      parrafo(
        'Entre dos rodillos, el lado peligroso es <strong>por donde entra el material</strong>: ahí te jalan.',
      ),
    ),
    seccion(
      '2. Lo que te protege',
      tabla(
        ['Protección', 'Cómo funciona'],
        ['<strong>Guarda fija</strong>', 'Separa tus manos del peligro'],
        ['<strong>Guarda con enclavamiento</strong>', 'Si se abre, la máquina se detiene'],
        ['<strong>Cortina de luz</strong>', 'Si tu mano la cruza, la máquina se detiene'],
        ['<strong>Mando a dos manos</strong>', 'Mantiene tus dos manos lejos del peligro'],
        ['<strong>Parada de emergencia</strong>', 'Detiene la máquina ante un peligro'],
      ),
      lista(
        'Primero se busca <strong>eliminar el peligro</strong>: cambiar el proceso para que nadie toque el filo. Después, las guardas. El guante es la última barrera y no reemplaza a la guarda.',
        'La guarda protege aunque te distraigas. Un cartel o un guante, no.',
        'Nunca anules una protección: no quites guardas, no tapes sensores ni amarres botones.',
        '<strong>¿Falta una guarda o falla un sensor?</strong> No uses la máquina y avisa.',
      ),
    ),
    seccion(
      '3. Antes de encender',
      lista(
        'Comprueba que todas las guardas estén puestas.',
        'Quítate anillos, reloj, pulseras y collares. Recoge tu cabello y ajusta las mangas.',
        'Cerca de partes que giran, trabaja <strong>sin guantes</strong>.',
        'Retira llaves y herramientas olvidadas en la máquina.',
        'Ubica la parada de emergencia y comprueba que nadie esté en la zona.',
      ),
    ),
    seccion(
      '4. Mientras trabajas',
      lista(
        'Sujeta la pieza con mordazas, no con la mano. Para piezas chicas en la sierra, usa un <strong>empujador</strong>.',
        'Mide, ajusta y limpia con la máquina <strong>detenida por completo</strong>.',
        'No frenes con la mano ni con una madera. Espera a que se detenga sola.',
        'Retira virutas y aserrín con una brocha, nunca con los dedos ni soplando.',
      ),
    ),
    seccion(
      '5. Antes de meter la mano, bloquea',
      parrafo(
        'La parada de emergencia detiene la máquina, pero <strong>no impide que alguien la encienda</strong>. Para destrabar, limpiar por dentro o reparar, solo personal autorizado:',
      ),
      '<ol><li>Avisa, apaga y aísla todas las energías.</li><li>Pon tu candado y tu tarjeta.</li><li>Libera la energía guardada: una máquina apagada todavía puede moverse.</li><li>Verifica que no arranque.</li><li>Al terminar, retira las herramientas, coloca las guardas y confirma que no haya nadie expuesto. Recién entonces quita tu candado.</li></ol>',
    ),
    seccion(
      '6. Si alguien se lesiona la mano',
      lista(
        'Detén la máquina, avisa y llama al <strong>106</strong> si es grave.',
        'Ponte guantes y <strong>presiona</strong> la herida con una gasa limpia. Si se moja, pon otra encima.',
        '¿Hay un objeto clavado? No lo saques. Fíjalo con gasas alrededor y busca atención médica.',
        '<strong>¿Se cortó un dedo?</strong> Primero atiende a la persona. Envuelve el dedo en una gasa limpia y húmeda, ponlo en una bolsa sellada y esa bolsa, en agua con hielo. Nunca directo sobre el hielo. Va con la persona al hospital.',
        '¿Es un corte leve? Lávalo con agua y jabón, cúbrelo y <strong>repórtalo también</strong>.',
      ),
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Nadia abre cajas en el almacén. Su cuchilla ya no corta bien y hace mucha fuerza en cada caja. Falta media hora para el despacho.</p>',
    decision(
      '¿Qué debe hacer Nadia con la cuchilla?',
      [
        ['Apretar más hasta terminar', 'Con más fuerza, la hoja se puede escapar hacia su mano.'],
        [
          'Dejar la cuchilla y rasgar las cajas con los dedos',
          'Las grapas y los bordes también cortan.',
        ],
        ['Cambiar la hoja antes de seguir', 'Con buen filo hace menos fuerza y controla el corte.'],
      ],
      2,
    ),
    decision(
      'Ya tiene una hoja nueva. ¿Cómo corta la cinta de la caja?',
      [
        ['Hacia ella, para ver mejor la hoja', 'Si la hoja resbala, va directo a su cuerpo.'],
        [
          'Hacia afuera, con la otra mano lejos de la hoja',
          'Si resbala, no encuentra su mano ni su cuerpo.',
        ],
        ['Con la caja sobre las piernas', 'La caja se mueve y la hoja puede llegar a su pierna.'],
      ],
      1,
    ),
    decision(
      'Iván le pide la cuchilla desde el otro lado de la mesa. ¿Cómo se la da?',
      [
        ['Con la hoja guardada, en la mano y por el mango', 'Ninguno de los dos toca el filo.'],
        [
          'La desliza sobre la mesa, con el mango hacia él',
          'Puede abrirse, caer o cortar a alguien.',
        ],
        ['Se la lanza despacio', 'Las herramientas no se lanzan, aunque la distancia sea corta.'],
      ],
      0,
    ),
    '<p>Nadia cambió la hoja, cortó hacia afuera y entregó bien la cuchilla. El despacho salió a tiempo y sin cortes.</p>',
  ],
  [
    '<p>Óscar va a perforar una plancha pequeña en el taladro de columna. Lleva puestos los guantes con los que descargó material.</p>',
    decision(
      '¿Qué hace con los guantes?',
      [
        ['Se los quita y ajusta sus mangas', 'La broca puede enganchar el guante y jalar su mano.'],
        [
          'Se los deja, porque la plancha tiene filo',
          'Junto a la broca, el guante aumenta el peligro.',
        ],
        ['Se deja solo el de la mano izquierda', 'Un solo guante basta para quedar atrapado.'],
      ],
      0,
    ),
    decision(
      '¿Cómo sujeta la plancha?',
      [
        [
          'Con la mano, bien apretada contra la mesa',
          'La broca puede hacer girar la plancha como una hélice.',
        ],
        ['Con un alicate', 'El alicate se suelta si la plancha gira.'],
        ['Con una mordaza fija a la mesa', 'La plancha no gira y sus manos quedan lejos.'],
      ],
      2,
    ),
    decision(
      'Una viruta larga se enrolla en la broca. ¿Qué hace?',
      [
        ['La jala rápido con los dedos', 'La viruta corta y la broca puede atraparlo.'],
        [
          'Apaga, espera a que se detenga y usa una brocha',
          'Sin movimiento y con la brocha, sus dedos no corren peligro.',
        ],
        [
          'Baja la velocidad al mínimo y la retira con cuidado',
          'Aunque gire lento, la broca engancha igual.',
        ],
      ],
      1,
    ),
    '<p>Óscar se quitó los guantes, fijó la pieza y esperó a que la broca se detuviera. Terminó el trabajo con sus manos sanas.</p>',
  ],
] as const;
