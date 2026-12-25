// ORDEN · T-156 (#593): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import type { FichaCurso } from './ficha.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000014',
  codigo: 'ORDEN',
  titulo: 'Orden, limpieza y caídas al mismo nivel',
  categoria: 'Seguridad',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/orden.jpg',
  descripcion: muestra(
    'Cómo evitar resbalones y tropiezos, y mantener tu área ordenada, limpia y segura todos los días.',
  ),
  aprendizajes: [
    'Reconocer qué causa un resbalón, un tropiezo o un paso en falso',
    'Actuar ante un líquido en el piso',
    'Ordenar tu área con el método 5S',
    'Limpiar y manejar los residuos sin crear otro peligro',
  ],
  habilidades: ['Prevención de caídas', 'Orden y limpieza', 'Método 5S'],
};

export const LECTURAS = [
  [
    parrafo(
      'Una <strong>caída al mismo nivel</strong> es caer sobre el mismo piso por el que caminas. Parece leve, pero puede causar una fractura o un golpe grave en la cabeza.',
    ),
    seccion(
      '1. Tres formas de caer',
      tabla(
        ['Cómo caes', 'Qué pasa', 'Ejemplo'],
        ['<strong>Resbalón</strong>', 'Tu zapato no agarra el piso', 'Agua, grasa, polvo'],
        [
          '<strong>Tropiezo</strong>',
          'Tu pie choca con algo',
          'Una caja, un cable, una alfombra levantada',
        ],
        [
          '<strong>Paso en falso</strong>',
          'El piso no está donde lo esperas',
          'Un desnivel, un escalón que no viste',
        ],
      ),
      parrafo(
        'La poca luz, las suelas gastadas, la prisa y el celular aumentan el riesgo. Un piso puede <strong>verse limpio y estar resbaloso</strong>.',
      ),
    ),
    seccion(
      '2. Camina seguro',
      lista(
        'Mira por dónde vas. ¿Debes escribir o contestar? <strong>Detente</strong> en un lugar seguro.',
        'La carga no debe taparte la vista. Si te la tapa, haz dos viajes o usa una carretilla.',
        'Si hay barro o humedad, camina lento y con pasos cortos. Seca tus suelas antes de seguir.',
        'Usa calzado de tu talla, con suela antideslizante y sin desgaste. Ayuda, pero no reemplaza la limpieza.',
        'Elige la ruta libre, aunque sea más larga. No saltes ni empujes obstáculos con el pie.',
      ),
    ),
    seccion(
      '3. En las escaleras',
      lista(
        'Lleva siempre <strong>una mano en el pasamanos</strong>.',
        'Pisa escalón por escalón, sin correr.',
        'No cargues con las dos manos: haz más viajes o pide otra forma de subirlo.',
        'No dejes nada en los escalones ni al pie de la escalera, ni por un minuto.',
      ),
    ),
    seccion(
      '4. Si hay un líquido en el piso',
      aviso(
        '<strong>¿No sabes qué es, o es un químico peligroso?</strong> No lo toques ni lo huelas. Aléjate, aísla la zona y avisa.',
      ),
      parrafo('Si es agua, café u otro líquido sin peligro:'),
      '<ol><li><strong>Cuida el paso:</strong> avisa a quien se acerque.</li><li><strong>Señaliza</strong> la zona.</li><li><strong>Recoge</strong> el líquido.</li><li><strong>Seca</strong> el piso. La señal avisa, pero no quita el peligro.</li><li><strong>Retira la señal</strong> cuando el piso esté seco. Si queda siempre puesta, nadie le hace caso.</li></ol>',
      lista(
        'Si es aceite o grasa, usa material absorbente. Luego lava con detergente, enjuaga y seca.',
        '¿Vuelve a aparecer? Avisa para que reparen la fuga. Secar cada día no la elimina.',
      ),
    ),
    seccion(
      '5. Si alguien se cae',
      lista(
        'No lo levantes de inmediato. Asegura la zona y pregúntale qué le duele.',
        '¿Se golpeó la cabeza, el cuello o la espalda? ¿Le duele mucho o no puede apoyarse? <strong>No lo muevas</strong>, salvo peligro inmediato, y llama al <strong>106</strong>.',
        'Si solo se torció el tobillo: reposo, frío envuelto en un paño y el pie en alto.',
        'Reporta también el resbalón <strong>sin lesión</strong>: di el lugar, la hora y qué había en el piso. Sirve para corregir la causa, no para buscar culpables.',
      ),
    ),
    MAS,
  ],
  [
    parrafo(
      'El orden no se hace una vez: <strong>se mantiene</strong>. Es parte de tu trabajo, no solo del personal de limpieza. Tu empresa incluye estos peligros en el IPERC.',
    ),
    seccion(
      '1. El método 5S',
      tabla(
        ['Paso', 'Qué haces'],
        ['<strong>1. Separa</strong>', 'Retira lo que no se necesita'],
        ['<strong>2. Ordena</strong>', 'Da un lugar fijo y marcado a cada cosa'],
        ['<strong>3. Limpia</strong>', 'Limpia y busca fallas: una mancha puede ser una fuga'],
        ['<strong>4. Estandariza</strong>', 'Acuerden reglas iguales para todos'],
        ['<strong>5. Mantén</strong>', 'Cumple y revisa cada cierto tiempo'],
      ),
      parrafo(
        '¿No sabes si algo sirve? Apártalo con una etiqueta y una fecha para decidir. Lo que usas más, déjalo más cerca.',
      ),
    ),
    seccion(
      '2. Siempre libre',
      aviso(
        'Pasillos, escaleras, salidas, extintores y tableros eléctricos: <strong>nada delante, ni por un momento</strong>.',
      ),
    ),
    seccion(
      '3. Cada cosa en su lugar',
      lista(
        'Apila sobre una <strong>base firme</strong>, con lo más pesado abajo. La pila debe quedar estable y sin sobresalir al paso.',
        'Cierra los cajones y las puertas de los armarios apenas los uses.',
        'Lleva los cables y las mangueras por otro lado, no por el paso. Enróllalos al terminar.',
        'Si una tubería cruza un paso diario, pide cambiar su recorrido. Pintarla solo avisa.',
        'Retira o dobla los clavos de las maderas antes de guardarlas.',
      ),
    ),
    seccion(
      '4. Los residuos',
      tabla(
        ['Residuo', 'Qué haces'],
        [
          'Vidrio roto',
          'Recógelo con escoba y recogedor, nunca con la mano. Va en una caja rígida y rotulada',
        ],
        ['Trapos con aceite o solvente', 'A un recipiente metálico con tapa: pueden arder'],
        ['Tacho lleno', 'Vacíalo o pide que lo vacíen, antes de que rebalse'],
      ),
    ),
    seccion(
      '5. Limpia sin crear otro peligro',
      lista(
        'Hazlo cuando pasa poca gente. Si no puedes cerrar el paso, limpia <strong>por tramos</strong> y deja un lado seco.',
        'Quien pasa espera o usa el lado seco. Cruzar rápido o en puntas de pie no evita el resbalón.',
        'No limpies una máquina en marcha. Primero, el personal autorizado la detiene y la bloquea.',
        'Para el polvo, usa aspiradora o un paño húmedo. El aire comprimido lo levanta y puede lanzar partículas a los ojos.',
        'Si un piso se moja siempre, como el de un lavadero, pide drenaje y piso antideslizante.',
      ),
    ),
    seccion(
      '6. Tu revisión diaria',
      lista(
        'Ordena <strong>durante el turno y al terminar</strong>, no solo cuando hay inspección.',
        'Mira cuatro cosas: pasillos libres, pisos secos y sanos, luces que funcionan y cada herramienta en su lugar.',
        '¿Una loseta rota, una alfombra levantada, un foco quemado? Señaliza y avisa para que lo reparen.',
        'Cada arreglo pendiente necesita un <strong>responsable y una fecha</strong>.',
      ),
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Es invierno y la garúa no para. En la entrada de la planta, el piso está mojado por los zapatos de todos. Tú llegas primero y en diez minutos entra el resto del turno.</p>',
    decision(
      '¿Qué haces con la entrada mojada?',
      [
        [
          'Señalizo, seco el piso y pido una alfombra absorbente',
          'Quitas el agua y evitas que se vuelva a juntar.',
        ],
        [
          'Entro despacio: todos saben que llueve',
          'Saberlo no evita el resbalón de quien llega apurado.',
        ],
        ['Pongo la señal y me voy a mi puesto', 'La señal avisa, pero el piso sigue mojado.'],
      ],
      0,
    ),
    decision(
      'Alguien enchufó un ventilador para secar más rápido. Su cable cruza la entrada. ¿Qué haces?',
      [
        ['Lo piso para que quede plano', 'Lo dañas y sigue en el camino.'],
        ['Aviso a cada persona que entra', 'Alguien pasará cuando no estés mirando.'],
        [
          'Lo paso por otro lado, fuera del camino y del agua',
          'Si no hay cable en el paso, nadie tropieza.',
        ],
      ],
      2,
    ),
    decision(
      'Afuera, Rosa resbala en la rampa y se golpea la cabeza. Está despierta y quiere pararse. ¿Qué haces?',
      [
        [
          'La ayudo a pararse despacio y le doy un poco de agua',
          'Moverla puede agravar una lesión que no se ve.',
        ],
        [
          'Le pido que no se mueva y llamo al 106',
          'Con un golpe en la cabeza no se la mueve, salvo peligro inmediato.',
        ],
        [
          'La llevo en brazos al tópico',
          'El traslado lo hace personal preparado, con camilla rígida.',
        ],
      ],
      1,
    ),
    '<p>Rosa recibió atención y reportaste la caída. Ahora la entrada tiene alfombra y la rampa, cinta antideslizante.</p>',
  ],
  [
    '<p>Termina el turno en la carpintería. Tomás quiere irse ya y deja un coche con tableros delante del extintor. «Es solo hasta mañana», dice.</p>',
    decision(
      '¿Qué haces con el coche?',
      [
        ['Lo dejo: mañana lo usarán', 'El fuego no espera a mañana. El extintor debe estar libre.'],
        ['Lo llevamos ahora a su lugar', 'En una emergencia, cada segundo cuenta.'],
        ['Le pongo un cartel que diga «extintor»', 'El cartel no deja pasar a quien lo necesita.'],
      ],
      1,
    ),
    decision(
      'En el piso quedaron unas tablas con clavos hacia arriba. ¿Qué hacen?',
      [
        ['Las empujan contra la pared', 'Los clavos siguen ahí y alguien puede pisarlos.'],
        [
          'Les ponen un cartón encima para que nadie se hinque',
          'Ahora el peligro no se ve, y es peor.',
        ],
        ['Les quitan los clavos y las guardan', 'Sin clavos y fuera del paso, no hieren a nadie.'],
      ],
      2,
    ),
    decision(
      'Esto pasa todos los días. ¿Qué lo soluciona de verdad?',
      [
        [
          'Marcar un lugar para cada cosa y acordar quién lo revisa',
          'Con una regla clara y una revisión, el orden se mantiene.',
        ],
        ['Hacer una gran limpieza una vez al año', 'El desorden volvería en pocos días.'],
        ['Pedirle a Tomás que se quede a ordenar', 'El orden es de todos, no de una persona.'],
      ],
      0,
    ),
    '<p>Marcaron el piso, dieron un lugar al coche y se turnan para revisar. Ahora ordenar toma pocos minutos.</p>',
  ],
] as const;
