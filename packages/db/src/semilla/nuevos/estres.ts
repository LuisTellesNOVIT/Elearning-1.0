// ESTRES · T-164 (#609): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// salud ocupacional o salud mental lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000018',
  codigo: 'ESTRES',
  titulo: 'Estrés, carga de trabajo y salud mental',
  categoria: 'Salud',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/estres.jpg',
  descripcion: muestra(
    'Cómo reconocer lo que desgasta en el trabajo, conversar a tiempo, pedir ayuda y organizar mejor las tareas.',
  ),
  aprendizajes: [
    'Reconocer los factores de riesgo psicosocial de tu trabajo',
    'Identificar las señales del estrés sin diagnosticar a nadie',
    'Conversar con respeto y saber a dónde pedir ayuda',
    'Corregir la carga, los horarios y las funciones que desgastan',
  ],
  habilidades: ['Riesgo psicosocial', 'Escucha y apoyo', 'Organización del trabajo'],
};

export const LECTURAS = [
  [
    parrafo(
      'El estrés es una <strong>reacción natural</strong> ante una situación difícil. Le pasa a cualquiera. El problema empieza cuando la presión dura mucho y no hay cómo recuperarse.',
    ),
    seccion(
      '1. Lo que desgasta en el trabajo',
      parrafo(
        'Se llaman <strong>factores de riesgo psicosocial</strong>. Vienen de cómo se organiza el trabajo y de cómo nos tratamos.',
      ),
      tabla(
        ['Factor', 'Cómo se ve'],
        ['<strong>Carga o ritmo excesivo</strong>', 'Más tareas de las que caben en el turno'],
        ['<strong>Horarios largos o rígidos</strong>', 'Turnos que se alargan sin aviso'],
        ['<strong>Poco control</strong>', 'No puedes opinar sobre cómo hacer tu tarea'],
        ['<strong>Poco apoyo</strong>', 'Pides ayuda y nadie responde'],
        ['<strong>Funciones poco claras</strong>', 'Dos jefes te piden cosas opuestas'],
        ['<strong>Violencia u hostigamiento</strong>', 'Gritos, burlas, amenazas'],
        ['<strong>Choque con la familia</strong>', 'El horario no te deja cuidar a los tuyos'],
        ['<strong>Inseguridad laboral</strong>', 'No sabes si seguirás el próximo mes'],
      ),
    ),
    seccion(
      '2. Las señales',
      tabla(
        ['En el cuerpo', 'En el ánimo y la conducta'],
        ['Dolor de cabeza', 'Irritarte con facilidad'],
        ['Malestar de estómago', 'Dificultad para concentrarte'],
        ['Dormir mal', 'Fumar o beber más que antes'],
        ['Comer mucho más o mucho menos', 'Dificultad para relajarte'],
      ),
      parrafo(
        'Una señal sola no prueba nada: puede tener otra causa. Presta atención si <strong>varias se juntan, duran o te impiden hacer tu vida normal</strong>. Quien evalúa y diagnostica es un <strong>profesional de la salud</strong>.',
      ),
    ),
    seccion(
      '3. No es debilidad',
      lista(
        '<strong>«Hay que aguantar»:</strong> aguantar no corrige la causa.',
        '<strong>«A mí no me afecta»:</strong> cada persona reacciona distinto ante la misma presión.',
        '<strong>«Son problemas de la casa»:</strong> a veces sí, y a veces es el trabajo. Muchas veces se juntan.',
      ),
      parrafo(
        'Tampoco pongas etiquetas como «loco» o «flojo». Hacen que la gente se calle y pida ayuda tarde.',
      ),
    ),
    seccion(
      '4. La empresa también previene',
      parrafo(
        'La Ley 29783, en su artículo 56, pide al empleador prever que los agentes <strong>psicosociales</strong> no dañen la salud, igual que los físicos o los químicos. Por eso estos factores también se identifican, se evalúan y se controlan.',
      ),
      parrafo(
        '<strong>Primero se corrige el trabajo.</strong> Una charla para relajarse no compensa un turno en el que falta gente.',
      ),
    ),
    seccion(
      '5. Cómo contarlo',
      lista(
        'Habla con tu supervisor. Si el problema es con él, acude a Recursos Humanos o al comité de SST.',
        'Di <strong>qué pasa, desde cuándo y cómo te afecta</strong>: «Desde hace un mes cubro dos puestos y no logro tomar mi descanso».',
        'Propón un cambio, si tienes uno en mente.',
        'No tienes que contar tu vida privada para pedir una mejora en el trabajo.',
      ),
    ),
    aviso(
      '<strong>No esperes a no poder más.</strong> Cuanto antes se habla, más fácil es corregirlo.',
    ),
    MAS,
  ],
  [
    parrafo(
      'No necesitas ser psicólogo para ayudar. Necesitas <strong>notar, escuchar y actuar</strong>. Si tienes gente a cargo, además puedes cambiar lo que la desgasta.',
    ),
    seccion(
      '1. La conversación',
      '<ol><li><strong>Busca un lugar privado</strong> y un momento sin apuro.</li><li><strong>Di lo que notaste</strong> y pregunta: «Te veo más callado estos días. ¿Cómo estás?».</li><li><strong>Escucha</strong> sin interrumpir ni juzgar.</li><li><strong>Acuerden un cambio</strong> en el trabajo, si hace falta.</li><li><strong>Cumple</strong> lo acordado.</li><li><strong>Vuelvan a hablar</strong> en una fecha fija.</li></ol>',
      tabla(
        ['Ayuda', 'Cierra la conversación'],
        ['«¿Qué es lo que más te está pesando?»', '«Todos estamos igual»'],
        ['«Gracias por contármelo»', '«Seguro es ansiedad»'],
        ['«¿Qué cambio te ayudaría?»', '«Ponle ganas y ya»'],
      ),
      parrafo(
        'Si no quiere hablar, respeta su decisión y deja la puerta abierta. No cuentes a otros lo que te dijo.',
      ),
    ),
    seccion(
      '2. Si eres jefe: corrige el trabajo',
      tabla(
        ['Si el problema es…', 'Puedes…'],
        ['Demasiadas tareas', 'Decidir qué va primero, qué espera y qué hace otra persona'],
        ['Horarios', 'Avisar los turnos con tiempo y respetar los descansos'],
        ['Funciones confusas', 'Definir quién hace qué y quién da la indicación'],
        ['Poco control', 'Preguntar al equipo cómo haría mejor la tarea'],
        ['Poco apoyo', 'Estar disponible y sumar a alguien en las horas de más trabajo'],
        ['Mal trato', 'Detenerlo de inmediato y avisar a Recursos Humanos'],
      ),
      parrafo(
        'Si no puedes resolverlo, pídelo a tu jefatura con datos: cuántas tareas, cuántas personas y cuántas horas. Lo que no es urgente se dice <strong>dentro del horario</strong>.',
      ),
    ),
    seccion(
      '3. Cuídate tú también',
      lista(
        'Mantén una <strong>rutina</strong> y horarios parecidos para dormir y comer.',
        'Habla con gente de confianza: no te aísles.',
        'Muévete todos los días, aunque sea una caminata.',
        'Reduce las noticias y las redes si te angustian.',
      ),
      parrafo('Esto ayuda, pero no reemplaza los cambios en el trabajo ni la atención de salud.'),
    ),
    seccion(
      '4. Dónde pedir ayuda',
      tabla(
        ['Situación', 'A dónde acudes'],
        [
          'Quieres orientación en salud mental',
          '<strong>Línea 113, opción 5</strong>, del Ministerio de Salud. Es gratuita y atiende las 24 horas',
        ],
        ['Las señales duran o empeoran', 'Un centro de salud o el médico ocupacional'],
        ['La vida de alguien está en peligro ahora', '<strong>106</strong> (SAMU)'],
      ),
    ),
    seccion(
      '5. Si alguien dice que quiere hacerse daño',
      '<ol><li><strong>Tómalo en serio.</strong> No lo trates como una exageración.</li><li><strong>Escucha sin juzgar</strong> y sin discutir lo que siente.</li><li><strong>No dejes sola a la persona.</strong></li><li><strong>Pide ayuda ya:</strong> llama al 106 si el peligro es inmediato, o a la Línea 113, opción 5.</li><li><strong>Avisa</strong> a quien pueda apoyar en la empresa. Quédate hasta que llegue la ayuda.</li></ol>',
      parrafo(
        'No prometas guardar el secreto. Di: «Me importas. Vamos a buscar ayuda juntos». Cuéntalo solo a quienes pueden ayudar.',
      ),
    ),
    aviso(
      '<strong>¿Tú te sientes así?</strong> No tienes que pasarlo a solas. Llama ahora a la Línea 113, opción 5, o habla con alguien de confianza.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Yolanda empaca pedidos. Hace seis semanas se fueron dos compañeros y nadie los reemplazó. Almuerza de pie, duerme mal y le duele el estómago casi todos los días.</p>',
    decision(
      '¿Qué está pasando en el área de Yolanda?',
      [
        [
          'Un problema personal que ella debe resolver en su casa',
          'Las molestias empezaron cuando cambió el trabajo. Ahí hay algo que revisar.',
        ],
        [
          'Una carga excesiva: tres puestos en una persona',
          'Es un factor de riesgo psicosocial. Le pesaría a cualquiera.',
        ],
        [
          'Una temporada difícil que pasará si ella se organiza',
          'Ya van seis semanas. Organizarse no reemplaza a dos personas.',
        ],
      ],
      1,
    ),
    decision(
      'Yolanda dice: «Seguro tengo depresión, lo vi en internet». ¿Qué le respondes?',
      [
        [
          'Que un profesional de la salud puede evaluarla y yo la acompaño a pedir la cita',
          'No le quitas importancia ni le pones una etiqueta.',
        ],
        [
          'Que sí, porque a un primo le pasó lo mismo y tenía los mismos dolores que ella',
          'Las señales se parecen, pero la causa puede ser otra. Tú no puedes diagnosticar.',
        ],
        [
          'Que no lea esas cosas y se tome unos días sin pensar en el trabajo',
          'Descansar puede aliviar, pero no evalúa su salud ni corrige la carga.',
        ],
      ],
      0,
    ),
    decision(
      'Va a hablar con su supervisora. ¿Qué frase le ayuda más?',
      [
        [
          '«Ya no doy más con este trabajo, haga algo, por favor»',
          'Es válido decirlo, pero la supervisora no sabrá qué corregir.',
        ],
        [
          '«Estoy un poco cansada, pero no se preocupe, me arreglo»',
          'Así parece que no hay nada que cambiar.',
        ],
        [
          '«Desde hace seis semanas cubro tres puestos y no almuerzo»',
          'Dice qué pasa, desde cuándo y cómo la afecta.',
        ],
      ],
      2,
    ),
    '<p>La supervisora pidió apoyo de otra área, repartió los pedidos y fijó la hora del almuerzo. Yolanda también tuvo su cita médica. Las dos cosas hacían falta.</p>',
  ],
  [
    '<p>Tienes a cargo una cuadrilla de mantenimiento. Edwin, que siempre fue tranquilo, llega tarde y contesta mal desde que cambiaron los turnos. Hoy discutió con un compañero.</p>',
    decision(
      '¿Cómo empiezas?',
      [
        [
          'Le llamo la atención frente a la cuadrilla, para que quede claro',
          'Lo avergüenzas y te quedas sin saber qué pasa.',
        ],
        [
          'Espero unas semanas más, porque quizá se le pase solo',
          'El cambio ya se nota y ya hubo una discusión. Esperar lo agranda.',
        ],
        [
          'Lo invito a hablar a solas y le digo lo que he notado',
          'En privado y con hechos, es más fácil que te cuente.',
        ],
      ],
      2,
    ),
    decision(
      'Edwin cuenta que le avisan el turno la noche anterior y no logra dejar a su madre con alguien. ¿Qué haces?',
      [
        [
          'Fijo los turnos con dos semanas de aviso y vemos cuál le conviene',
          'Corriges lo que causa el problema, y sirve a toda la cuadrilla.',
        ],
        [
          'Le recomiendo que aprenda a respirar y a manejar mejor su tiempo',
          'Puede calmarlo un rato, pero el aviso seguirá llegando la noche anterior.',
        ],
        [
          'Le explico que todos tienen familia y que el turno es igual para todos',
          'Comparar no resuelve nada, y Edwin no volverá a contarte.',
        ],
      ],
      0,
    ),
    decision(
      'Un compañero te pregunta por qué cambiaste los turnos. ¿Qué respondes?',
      [
        [
          'Que Edwin tiene un problema familiar y hay que apoyarlo',
          'Contaste algo que él te dijo en confianza.',
        ],
        [
          'Que ahora todos sabrán su turno con más tiempo',
          'Explicas la mejora sin exponer a nadie.',
        ],
        [
          'Que lo ordenó la gerencia y no se discute',
          'No es verdad, y el equipo se queda con la duda.',
        ],
      ],
      1,
    ),
    '<p>Un mes después volvieron a conversar. Edwin llega a su hora y la cuadrilla planifica mejor. El cambio no fue un favor: era un turno mal organizado.</p>',
  ],
] as const;
