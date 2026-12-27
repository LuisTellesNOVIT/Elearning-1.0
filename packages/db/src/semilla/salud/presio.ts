// PRESIO · T-174 (#627): ficha, lecturas y casos prácticos. Contenido de demostración: un médico lo
// valida antes del uso real.
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import { CIERRE, demostracion, type FichaSalud } from './comun.js';

export const FICHA: FichaSalud = {
  id: '46270000-0000-4000-8000-000000000001',
  codigo: 'PRESIO',
  titulo: 'Presión alta: mídela y contrólala',
  categoria: 'Corazón sano',
  nivel: 'basico',
  obligatorio: true,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/presio.jpg',
  descripcion: demostracion(
    'Aprende a medirte la presión en casa, a cuidarla todos los días y a reconocer cuándo es una emergencia.',
  ),
  aprendizajes: [
    'Medirte la presión en casa con la postura correcta',
    'Anotar tus resultados para que tu médico pueda ayudarte mejor',
    'Bajar la sal sin perder el sabor de la comida peruana',
    'Reconocer cuándo una presión muy alta es una emergencia',
  ],
  habilidades: ['Medir la presión en casa', 'Cocinar con menos sal', 'Pedir ayuda a tiempo'],
};

export const LECTURAS = [
  [
    parrafo(
      'La presión es la fuerza con que la sangre empuja las paredes de tus arterias. Si está alta por mucho tiempo, daña el corazón, el cerebro y los riñones. <strong>Casi nunca avisa.</strong> Por eso hay que medirla.',
    ),
    seccion(
      '1. Qué significan los números',
      parrafo('El resultado tiene dos números. Por ejemplo: <strong>120/80</strong>.'),
      lista(
        'El de <strong>arriba</strong> es la fuerza cuando el corazón late.',
        'El de <strong>abajo</strong> es la fuerza cuando el corazón descansa entre latidos.',
      ),
      parrafo(
        'Se habla de presión alta cuando se repite un resultado de <strong>140/90 o más</strong>, medido en días distintos. Quien lo confirma es el personal de salud. En casa, tu médico puede darte otros números de referencia.',
      ),
    ),
    seccion(
      '2. Antes de medirte',
      lista(
        'Media hora antes, <strong>sin café, cigarro, comida ni ejercicio</strong>.',
        'Ve al baño. La vejiga llena puede subir el resultado.',
        'Siéntate tranquilo <strong>cinco minutos</strong>. Sin celular, televisor ni conversación.',
      ),
    ),
    seccion(
      '3. La postura correcta',
      tabla(
        ['Parte del cuerpo', 'Cómo va'],
        ['<strong>Espalda</strong>', 'Apoyada en el respaldo de la silla'],
        ['<strong>Pies</strong>', 'Los dos en el piso, sin cruzar las piernas'],
        ['<strong>Brazo</strong>', 'Descubierto y apoyado, a la altura del corazón'],
        ['<strong>Brazalete</strong>', 'Sobre la piel, un poco más arriba del codo y de tu talla'],
        ['<strong>Boca</strong>', 'Cerrada: hablar puede subir el número'],
      ),
      parrafo(
        'Prefiere un tensiómetro automático <strong>de brazo</strong>. Llévalo a una consulta para compararlo con el del establecimiento.',
      ),
    ),
    seccion(
      '4. Mide dos veces y anota',
      '<ol><li>Mide una vez y espera un minuto.</li><li>Vuelve a medir.</li><li>Anota los dos resultados, con la fecha y la hora.</li><li>Lleva tus apuntes a la consulta.</li></ol>',
      parrafo(
        'Tu presión cambia durante el día. Sube si te apuras, te molestas o tienes dolor. Por eso un solo número no lo dice todo.',
      ),
    ),
    seccion(
      '5. Si te sale alto',
      lista(
        'Revisa tu postura, descansa y repite.',
        'Si vuelve a salir alto y te sientes bien, anótalo, mídete en los próximos días y saca una cita.',
        'No tomes una pastilla prestada ni una dosis extra para bajarla.',
      ),
    ),
    aviso(
      '<strong>Haz la prueba hoy:</strong> prepara un rincón con una silla con respaldo, una mesa y tu libreta. Así será más fácil hacerlo bien siempre.',
    ),
    ...CIERRE,
  ],
  [
    parrafo(
      'La presión alta se puede controlar. Lo que más ayuda es lo que haces <strong>todos los días</strong>, no lo que haces una semana.',
    ),
    seccion(
      '1. Tu medicina, como te la indicaron',
      lista(
        'Tómala a la misma hora. Una alarma o un pastillero por días ayudan.',
        '<strong>No la dejes porque te sientes bien.</strong> Estás bien, en parte, porque la tomas.',
        'Si la olvidaste, no tomes dos juntas. Pregunta a tu médico qué hacer en ese caso.',
        'Si algo te cae mal, llama a tu médico. Puede haber otra opción.',
        'Cuéntale todo lo que tomas: pastillas para el dolor, vitaminas y hierbas.',
      ),
    ),
    seccion(
      '2. Menos sal, el mismo sabor',
      parrafo(
        'La OMS recomienda menos de <strong>5 gramos de sal al día</strong>: menos de una cucharadita. Ahí cuenta también la sal que ya traen los productos.',
      ),
      tabla(
        ['En lugar de…', 'Prueba con…'],
        ['Cubitos y sazonador', 'Ajo, cebolla, culantro y huacatay'],
        ['Sillao en el saltado', 'Un poco menos, y más tomate, ají amarillo y vinagre'],
        ['Jamonada o hot dog en el pan', 'Palta, huevo o pollo deshilachado'],
        ['Sopa instantánea', 'Sopa casera de verduras'],
        ['Canchita salada', 'Canchita sin sal, con limón'],
      ),
      lista(
        'Prueba la comida antes de echar sal.',
        'Saca el salero de la mesa.',
        'Mira el octógono <strong>«Alto en sodio»</strong>: el sodio es parte de la sal.',
      ),
    ),
    seccion(
      '3. Muévete y descansa',
      lista(
        'Camina <strong>30 minutos, 5 días por semana</strong>. Puedes empezar con 10 minutos.',
        'No fumes. Si te cuesta dejarlo, pide ayuda: es más fácil acompañado.',
        'Evita el alcohol. Puede subir la presión y chocar con tu medicina.',
        'Come más verduras, frutas y menestras.',
        'Duerme bien. Si roncas fuerte y amaneces cansado, cuéntaselo a tu médico.',
      ),
    ),
    seccion(
      '4. Cuándo es una emergencia',
      parrafo(
        'Fíjate si marca <strong>180 o más arriba, o 120 o más abajo</strong>. Descansa y repite la medición.',
      ),
      tabla(
        ['Qué pasa', 'Qué haces'],
        [
          'Con <strong>dolor de pecho, falta de aire, confusión, debilidad de un lado, problemas para ver o hablar, o dolor de cabeza muy fuerte</strong>',
          'Llama al <strong>106 de inmediato</strong>',
        ],
        [
          'Sin molestias, pero el número se repite',
          'Busca atención <strong>ese mismo día</strong>',
        ],
      ),
      parrafo(
        'En el <strong>embarazo</strong>, un resultado de 140/90 o más necesita atención ese mismo día, aunque te sientas bien.',
      ),
    ),
    aviso(
      '<strong>En familia es más fácil:</strong> si toda la casa cocina con menos sal, nadie siente que come aparte.',
    ),
    ...CIERRE,
  ],
] as const;

export const CASOS = [
  [
    '<p>Sábado por la mañana. Gladys cuida a su papá, don Eusebio, de 67 años. Le acaban de regalar un tensiómetro y quieren estrenarlo.</p>',
    decision(
      'Don Eusebio recién llega de comprar el pan y ya desayunó con café. ¿Qué hace Gladys?',
      [
        [
          'Lo mide de una vez y anota «con café»',
          'El número saldría más alto, y la nota no lo corrige.',
        ],
        [
          'Espera media hora y lo hace descansar sentado',
          'Así pasa el efecto del café y de la caminata.',
        ],
        [
          'Lo mide parado, para comparar después',
          'La medición de rutina se hace sentado y descansado.',
        ],
      ],
      1,
    ),
    decision(
      'Hace frío y don Eusebio no quiere quitarse la chompa. ¿Qué le propone?',
      [
        [
          'Cerrar la ventana y descubrir solo un brazo',
          'El brazalete queda sobre la piel y él no pasa frío.',
        ],
        ['Poner el brazalete encima, bien ajustado', 'La ropa y el ajuste cambian el resultado.'],
        [
          'Subir la manga hasta que quede apretada en el brazo',
          'Una manga apretada también altera la medición.',
        ],
      ],
      0,
    ),
    decision(
      'Le sale 152/92 y luego 149/90. Él se siente bien. ¿Qué hacen?',
      [
        [
          'Le dan una pastilla de la mamá de Gladys',
          'La medicina de otra persona puede hacerle daño.',
        ],
        [
          'Lo dejan ahí, porque no le duele nada',
          'La presión alta casi nunca duele. Igual hay que verla.',
        ],
        [
          'Lo anotan, repiten otros días y sacan una cita',
          'No es una emergencia, pero el médico debe revisarlo.',
        ],
      ],
      2,
    ),
    '<p>Gladys llevó una semana de apuntes a la consulta. El médico confirmó la presión alta y explicó el tratamiento con calma. Don Eusebio ya tiene su rincón y su libreta.</p>',
  ],
  [
    '<p>Marlene tiene 54 años y presión alta. Lleva seis meses con su medicina. Hoy prepara el almuerzo para toda la familia.</p>',
    decision(
      'Quiere que su arroz con pollo tenga sabor con menos sal. ¿Qué hace?',
      [
        ['Usa más culantro, ajo y ají amarillo', 'Dan mucho sabor y casi no suman sal.'],
        ['Cambia la sal por dos cubitos de gallina', 'Los cubitos son, sobre todo, sal.'],
        [
          'Cocina normal y ella se sirve la mitad',
          'Come menos, pero toda la familia sigue con mucha sal.',
        ],
      ],
      0,
    ),
    decision(
      'Se le acaba la medicina el viernes y su cita es el miércoles. ¿Qué hace?',
      [
        [
          'Toma media pastilla para que alcance',
          'Tomar menos de lo indicado deja la presión sin control.',
        ],
        [
          'Espera al miércoles, porque son pocos días',
          'En pocos días la presión puede volver a subir.',
        ],
        [
          'Llama hoy para que le digan cómo conseguirla',
          'Pedir ayuda antes evita quedarse sin tratamiento.',
        ],
      ],
      2,
    ),
    decision(
      'Una noche le marca 186/122 y le cuesta respirar. ¿Qué hace su hijo?',
      [
        ['La lleva a acostarse y vuelve a medir más tarde', 'Se pierde tiempo valioso.'],
        [
          'Llama al 106 y se queda a su lado',
          'Un número tan alto con falta de aire es una emergencia.',
        ],
        [
          'Le da otra pastilla y un vaso de agua',
          'Una dosis extra puede hacer daño y retrasa la ayuda.',
        ],
      ],
      1,
    ),
    '<p>La ambulancia llegó y Marlene recibió atención a tiempo. Hoy tiene el 106 anotado en la refrigeradora y pide sus medicinas una semana antes de que se acaben.</p>',
  ],
] as const;
