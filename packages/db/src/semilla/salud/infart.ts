// INFART · T-174 (#627): ficha, lecturas y casos prácticos. Contenido de demostración: un médico lo
// valida antes del uso real.
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import { CIERRE, demostracion, type FichaSalud } from './comun.js';

export const FICHA: FichaSalud = {
  id: '46270000-0000-4000-8000-000000000003',
  codigo: 'INFART',
  titulo: 'Infarto y derrame cerebral: actúa a tiempo',
  categoria: 'Corazón sano',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/infart.jpg',
  descripcion: demostracion(
    'Reconoce las señales de un infarto y de un derrame, y aprende qué hacer mientras llega la ayuda.',
  ),
  aprendizajes: [
    'Reconocer las señales de un infarto, también las menos conocidas',
    'Revisar la cara, los brazos y el habla ante un posible derrame',
    'Llamar al 106 y dar los datos que ayudan a llegar rápido',
    'Acompañar a la persona sin cometer los errores más comunes',
  ],
  habilidades: ['Reconocer una emergencia', 'Llamar al 106', 'Acompañar con calma'],
};

export const LECTURAS = [
  [
    parrafo(
      'En un <strong>infarto</strong>, una parte del corazón se queda sin sangre. En un <strong>derrame cerebral</strong>, le pasa a una parte del cerebro, o hay un sangrado. En los dos, <strong>cada minuto cuenta</strong>.',
    ),
    seccion(
      '1. Señales de un infarto',
      lista(
        '<strong>Presión, peso, ardor o dolor en el centro del pecho.</strong> Puede durar varios minutos, o irse y volver.',
        'Molestia que pasa a los brazos, la espalda, el cuello, la mandíbula o la boca del estómago.',
        'Falta de aire, sudor frío, náuseas, palidez o mareo.',
      ),
      parrafo(
        'No siempre es un dolor fuerte ni como en las películas. A veces es solo un malestar raro.',
      ),
    ),
    seccion(
      '2. En las mujeres puede ser distinto',
      parrafo(
        'El dolor de pecho también es frecuente en las mujeres. Pero es más común que aparezca con <strong>falta de aire, náuseas, mucho cansancio, o dolor de espalda o mandíbula</strong>. Por eso a veces se confunde con indigestión o con estrés.',
      ),
      parrafo('En personas mayores o con diabetes, las señales también pueden ser menos claras.'),
    ),
    seccion(
      '3. Señales de un derrame: cara, brazo y habla',
      tabla(
        ['Revisa', 'Pídele', 'Alerta si…'],
        ['<strong>Cara</strong>', '«Sonríe»', 'Un lado se queda caído'],
        ['<strong>Brazo</strong>', '«Levanta los dos brazos»', 'Uno se cae o no sube'],
        [
          '<strong>Habla</strong>',
          '«Repite: el cielo es azul»',
          'Se enreda, no le sale o no entiende',
        ],
      ),
      parrafo(
        'También alertan, si aparecen <strong>de golpe</strong>: perder la vista, no poder caminar, perder el equilibrio o un dolor de cabeza muy fuerte, distinto a otros.',
      ),
    ),
    seccion(
      '4. Una señal basta',
      lista(
        'No esperes a que aparezcan todas.',
        'No esperes a que duela más.',
        '<strong>Si se le pasó en unos minutos, llama igual.</strong> Puede ser el aviso de un derrame más grande.',
      ),
    ),
    seccion(
      '5. Baja tu riesgo desde hoy',
      lista(
        'Controla tu presión, tu azúcar y tu colesterol.',
        'No fumes. Pide ayuda si te cuesta dejarlo.',
        'Camina 30 minutos, 5 días por semana.',
        'Come con menos sal y más verduras, frutas y menestras.',
        'Si un familiar cercano tuvo un infarto o un derrame, cuéntaselo a tu médico.',
      ),
    ),
    aviso(
      '<strong>Practica en casa:</strong> hagan juntos la prueba de la sonrisa, los brazos y la frase. Toma medio minuto y se queda en la memoria.',
    ),
    ...CIERRE,
  ],
  [
    parrafo(
      'No tienes que saber qué enfermedad es. Tu tarea es <strong>reconocer la señal, llamar y acompañar</strong>.',
    ),
    seccion(
      '1. Llama al 106',
      parrafo(
        'Es el SAMU. La llamada es <strong>gratuita</strong>. Si tienes otro servicio de ambulancias, tenlo anotado también. Pon el celular en altavoz para tener las manos libres.',
      ),
      tabla(
        ['Di', 'Ejemplo'],
        ['<strong>Qué ves</strong>', '«Se le cayó un lado de la cara y habla enredado»'],
        ['<strong>Desde cuándo</strong>', '«Empezó a las 8:20»'],
        ['<strong>Dónde están</strong>', '«Jirón Los Olivos 245, frente al mercado»'],
        ['<strong>Tu número</strong>', 'Por si se corta la llamada'],
      ),
      parrafo('No cuelgues hasta que te lo indiquen.'),
    ),
    seccion(
      '2. Anota la hora',
      parrafo(
        'Algunos tratamientos para el derrame solo se pueden dar en las <strong>primeras horas</strong>. Escribe a qué hora empezó. Si nadie lo vio, anota <strong>la última hora en que estaba bien</strong>.',
      ),
    ),
    seccion(
      '3. Mientras llega la ayuda',
      tabla(
        ['Sí', 'No'],
        ['Siéntala o recuéstala y afloja su ropa', 'No la hagas caminar'],
        ['Quédate a su lado y háblale con calma', 'No la dejes sola ni la mandes a dormir'],
        ['Dile al 106 qué medicinas toma', 'No le des pastillas por tu cuenta'],
        ['Explícale que debe esperar', 'No le des agua, comida ni infusiones'],
      ),
      parrafo(
        'Si vomita o tiene mucho sueño, pero respira, ponla <strong>de costado</strong> para que no se atore.',
      ),
    ),
    seccion(
      '4. Quien tiene la señal no maneja',
      parrafo(
        'Puede desmayarse en el camino. Si la ambulancia demora o no puede llegar, <strong>pregunta al 106</strong> cómo trasladarla. Otra persona maneja y, si se puede, alguien va a su lado.',
      ),
    ),
    seccion(
      '5. Si deja de responder',
      parrafo(
        'Si no responde y no respira normal, avisa al 106 y <strong>empieza el masaje cardíaco</strong>: presiona fuerte y rápido en el centro del pecho. Por teléfono te guían. Si hay un desfibrilador cerca, pide que lo traigan.',
      ),
    ),
    seccion(
      '6. Prepara tu casa',
      lista(
        'Escribe el 106 y tu dirección con una referencia. Pégalos en la refrigeradora.',
        'Guarda juntos los DNI, las recetas y la lista de alergias.',
        'Enséñales a los niños a llamar y a decir dónde viven.',
      ),
    ),
    aviso(
      '<strong>No te dé vergüenza llamar.</strong> Si no era grave, fue solo un susto. Si lo era, tu llamada hizo la diferencia.',
    ),
    ...CIERRE,
  ],
] as const;

export const CASOS = [
  [
    '<p>Domingo, después del almuerzo. Irma tiene 61 años y lava los platos con su nieto Bruno, de 19. De pronto se apoya en el lavadero: siente náuseas, le falta el aire y le duele la mandíbula.</p>',
    decision(
      'Irma dice: «Me cayó mal el ají de gallina». ¿Qué piensa Bruno?',
      [
        [
          'Que es indigestión, porque no le duele el pecho',
          'En las mujeres puede faltar el dolor de pecho.',
        ],
        [
          'Que puede ser el corazón y no debe esperar',
          'Falta de aire, náuseas y dolor de mandíbula juntos son una alerta.',
        ],
        [
          'Que es una muela y conviene un calmante',
          'Una muela no quita el aire. Y no se dan pastillas por cuenta propia.',
        ],
      ],
      1,
    ),
    decision(
      '¿Qué hace Bruno primero?',
      [
        ['Llama al 106 y pone el altavoz', 'Pide ayuda sin separarse de ella.'],
        ['Busca sus síntomas en internet', 'Cada minuto de búsqueda es un minuto perdido.'],
        ['Llama a su mamá para que decida', 'Puede avisarle después. Primero va la emergencia.'],
      ],
      0,
    ),
    decision(
      'Cinco minutos después, Irma dice que ya se siente mejor y quiere cancelar. ¿Qué hace?',
      [
        [
          'Cancela y la acompaña a dormir la siesta',
          'El malestar puede volver con más fuerza, y ella estaría dormida.',
        ],
        [
          'Cancela, pero deja el celular a la mano',
          'Es mejor que nada, pero igual pierde tiempo si vuelve.',
        ],
        [
          'Mantiene el pedido para que la revisen',
          'El infarto puede ir y venir. Solo un examen lo descarta.',
        ],
      ],
      2,
    ),
    '<p>En el hospital confirmaron que era el corazón. Irma llegó temprano y se recupera bien. Bruno le enseñó a toda la familia que el infarto no siempre empieza con dolor de pecho.</p>',
  ],
  [
    '<p>Feria del barrio, 5:40 de la tarde. Nicanor, de 58 años, vende emoliente. De pronto se le cae un vaso, no puede levantar el brazo derecho y habla enredado. Yesenia, su vecina de puesto, está a su lado.</p>',
    decision(
      'Yesenia ya llamó al 106. ¿Qué dato no se le puede olvidar?',
      [
        ['Cuántos vasos vendió esa tarde', 'No ayuda a los médicos.'],
        ['Qué almorzó y a qué hora', 'Puede servir después, pero no es lo más urgente.'],
        ['Que empezó a las 5:40', 'Con esa hora deciden qué tratamiento le pueden dar.'],
      ],
      2,
    ),
    decision(
      'Un señor trae un vaso de agua con azúcar «para el susto». ¿Qué le dice Yesenia?',
      [
        [
          '«Gracias, pero no le demos nada: se puede atorar»',
          'Después de un derrame puede ser difícil tragar.',
        ],
        ['«Que tome solo un sorbito, para la garganta»', 'Un sorbo basta para atorarse.'],
        [
          '«Mejor denle emoliente, que está calientito»',
          'No se le da nada por la boca, tampoco algo tibio.',
        ],
      ],
      0,
    ),
    decision(
      'La ambulancia no encuentra la feria. ¿Qué hace?',
      [
        [
          'Sube a Nicanor a un mototaxi y va a buscarla',
          'Pueden cruzarse en el camino y él se queda sin apoyo.',
        ],
        [
          'Pide a dos personas que la guíen desde la avenida',
          'La ayuda llega más rápido y Nicanor no se queda solo.',
        ],
        ['Deja a Nicanor sentado y corre a la esquina', 'No hay que dejarlo solo ni un momento.'],
      ],
      1,
    ),
    '<p>Nicanor llegó al hospital en menos de una hora. Todavía hace terapia para su brazo, pero ya conversa con sus clientes. En su puesto hay un cartel: «Cara, brazo, habla: 106».</p>',
  ],
] as const;
