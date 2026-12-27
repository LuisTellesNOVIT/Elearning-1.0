// ANIMO · T-174 (#627): ficha, lecturas y casos prácticos. Contenido de demostración: un especialista en
// salud mental lo valida antes del uso real. Habla del suicidio sin nombrar métodos (guías de la OMS).
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import { CIERRE, demostracion, type FichaSalud } from './comun.js';

export const FICHA: FichaSalud = {
  id: '46270000-0000-4000-8000-000000000016',
  codigo: 'ANIMO',
  titulo: 'Ansiedad, estrés y depresión: pedir ayuda',
  categoria: 'Mente y descanso',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/animo.jpg',
  descripcion: demostracion(
    'Reconoce cómo estás, cuida tu ánimo y aprende a acompañar a alguien que la está pasando mal.',
  ),
  aprendizajes: [
    'Distinguir el estrés, la ansiedad y la depresión',
    'Usar una respiración simple cuando la angustia sube',
    'Conversar con alguien que sufre, sin juzgarlo',
    'Saber a quién llamar cuando una vida está en peligro',
  ],
  habilidades: ['Reconocer cambios en el ánimo', 'Escuchar sin juzgar', 'Buscar ayuda a tiempo'],
};

const AYUDA = aviso(
  '<strong>¿Necesitas ayuda ahora?</strong> Llama gratis a la <strong>Línea 113, opción 5</strong>, a cualquier hora. Si hay peligro inmediato, llama al <strong>106</strong> o ve a emergencias. No te quedes solo.',
);

export const LECTURAS = [
  [
    parrafo(
      'Todos tenemos días malos. Pero si algo cambia <strong>por semanas</strong> y afecta tu vida, merece atención. No es debilidad ni falta de ganas: <strong>es salud</strong>.',
    ),
    AYUDA,
    seccion(
      '1. Tres cosas que se confunden',
      tabla(
        ['Qué es', 'Cómo se siente', 'Qué la distingue'],
        [
          '<strong>Estrés</strong>',
          'Tensión, apuro, mal genio',
          'Tiene una causa clara y suele bajar cuando pasa',
        ],
        [
          '<strong>Ansiedad</strong>',
          'Preocupación que no se apaga, corazón acelerado, sueño ligero',
          'Puede seguir aunque el problema ya no esté',
        ],
        [
          '<strong>Depresión</strong>',
          'Tristeza, vacío, desgano o irritación',
          'Casi todo el día, por dos semanas o más',
        ],
      ),
      parrafo(
        'Pueden aparecer juntas. Quien lo define es un profesional, no una prueba de internet.',
      ),
    ),
    seccion(
      '2. Mira los cambios',
      lista(
        'Duermes mucho menos o mucho más.',
        'Comes muy poco o sin parar.',
        'Dejaste lo que te gustaba.',
        'Te cuesta concentrarte, trabajar o estudiar.',
        'Te alejas de tu familia y tus amigos.',
        'Tomas más alcohol para sentirte mejor.',
      ),
      parrafo(
        'En niños y adolescentes, mira también las notas, el mal humor y los dolores sin explicación.',
      ),
    ),
    seccion(
      '3. Cuando la angustia sube de golpe',
      '<ol><li><strong>Siéntate</strong> y apoya los dos pies en el piso.</li><li><strong>Toma aire</strong> por la nariz, sin forzar.</li><li><strong>Suelta el aire despacio</strong>, más lento de lo que lo tomaste. Repite por unos minutos.</li><li><strong>Nombra</strong> cinco cosas que ves a tu alrededor.</li></ol>',
      aviso(
        '<strong>Ojo:</strong> si hay dolor de pecho, desmayo o falta de aire que no habías tenido antes, llama al <strong>106</strong>. Primero se descarta una emergencia del cuerpo.',
      ),
    ),
    seccion(
      '4. Lo que ayuda todos los días',
      lista(
        'Acuéstate y levántate a la misma hora.',
        'Muévete, aunque sean diez minutos.',
        'Come a tus horas.',
        'Reduce el café en la tarde y evita el alcohol.',
        'Pon un horario corto para las noticias y las redes.',
        'Conversa con una persona de confianza.',
      ),
      parrafo(
        'Estos hábitos apoyan, pero <strong>no reemplazan</strong> la terapia ni la medicina que te indiquen.',
      ),
    ),
    seccion(
      '5. Cuándo pedir ayuda',
      parrafo(
        'Pídela si llevas <strong>dos semanas o más</strong> así, si te cuesta hacer tu vida o si usas alcohol para aguantar. Si piensas en morir o en hacerte daño, <strong>pídela ahora</strong>. Puedes empezar por tu centro de salud, un psicólogo o la Línea 113, opción 5.',
      ),
    ),
    ...CIERRE,
  ],
  [
    parrafo(
      'Para acompañar no necesitas ser psicólogo ni tener la frase perfecta. Necesitas <strong>escuchar, quedarte y buscar ayuda</strong>.',
    ),
    AYUDA,
    seccion(
      '1. Cómo conversar',
      tabla(
        ['Cierra', 'Abre'],
        ['«Échale ganas»', '«Te noto distinto, ¿cómo estás?»'],
        ['«Hay gente peor»', '«Debe ser muy difícil»'],
        ['«No llores»', '«Tómate tu tiempo, no tengo apuro»'],
        ['«Yo que tú…»', '«¿Qué te ayudaría hoy?»'],
      ),
      lista(
        'Busca un lugar tranquilo y guarda el celular.',
        'Escucha más de lo que hablas. El silencio también acompaña.',
        'No discutas lo que siente ni busques culpables.',
      ),
    ),
    seccion(
      '2. Señales que se toman en serio',
      lista(
        'Habla de morir, de desaparecer o de ser una carga.',
        'Dice que no le ve salida a nada.',
        'Se despide o regala cosas importantes para él.',
        'Se aísla de golpe, o toma mucho más alcohol.',
        'Ya tuvo un intento antes.',
      ),
    ),
    seccion(
      '3. Pregunta directo',
      parrafo(
        '«<strong>¿Has pensado en suicidarte?</strong>» Preguntarlo con calma <strong>no le da la idea</strong>. Le muestra que puede hablar contigo. Si responde que sí, no te asustes ni lo regañes. Dile: «Gracias por contarme. No estás solo. Vamos a buscar ayuda».',
      ),
    ),
    seccion(
      '4. Si dice que sí',
      '<ol><li><strong>Quédate</strong> con la persona o pide que alguien vaya con ella.</li><li><strong>No prometas</strong> guardar el secreto.</li><li><strong>Llamen</strong> a la Línea 113, opción 5. También te orienta a ti.</li><li>Si el peligro es inmediato, <strong>106 o emergencias</strong>. No la dejes sola hasta que la atiendan.</li><li>Pide orientación para que el lugar donde está sea <strong>seguro</strong>.</li></ol>',
    ),
    seccion(
      '5. Los días siguientes',
      lista(
        'Acompáñalo a su primera cita.',
        'Escríbele. Un «¿cómo amaneciste?» ayuda más de lo que parece.',
        'Mejorar toma tiempo. Habrá días buenos y malos.',
        'La medicina puede tardar semanas en hacer efecto. No se deja ni se cambia sin hablar con el médico.',
      ),
    ),
    seccion(
      '6. Cuídate tú también',
      parrafo(
        'Acompañar cansa. Comparte la tarea con otros familiares, descansa y pide apoyo. <strong>No eres responsable de curarlo</strong>.',
      ),
    ),
    ...CIERRE,
  ],
] as const;

export const CASOS = [
  [
    '<p>Pamela tiene 29 años, estudia de noche y trabaja en una tienda. Desde hace un mes duerme cuatro horas, le tiemblan las manos y siente que algo malo va a pasar.</p>',
    decision(
      'En el bus, el corazón se le acelera y siente que se ahoga. Ya le pasó antes, la evaluaron y no era el corazón. ¿Qué hace?',
      [
        [
          'Se sienta, apoya los pies y suelta el aire despacio',
          'Ayuda al cuerpo a calmarse. Suele pasar en unos minutos.',
        ],
        [
          'Baja y corre hasta su casa para que se le quite',
          'Correr acelera más el corazón y puede aumentar el susto.',
        ],
        [
          'Respira profundo y muy rápido varias veces',
          'Respirar rápido puede marearla y empeorar la sensación.',
        ],
      ],
      0,
    ),
    decision(
      'Una compañera le ofrece «unas pastillas que relajan». ¿Qué hace?',
      [
        [
          'Toma una sola, para probar cómo le va',
          'La medicina de otra persona puede causar daño o dependencia.',
        ],
        ['Las guarda para el día del examen', 'Sigue siendo una medicina que nadie le indicó.'],
        ['Le agradece y saca una cita', 'Un profesional puede decirle qué necesita en su caso.'],
      ],
      2,
    ),
    decision(
      'En la consulta le preguntan cómo está. ¿Qué responde?',
      [
        ['«Bien, solo un poco cansada»', 'Así no pueden saber qué le pasa.'],
        [
          '«Duermo poco y vivo asustada desde hace un mes»',
          'Dice qué siente y desde cuándo. Es un buen comienzo.',
        ],
        [
          '«Creo que tengo lo que vi en un video»',
          'Contar sus señales ayuda más que llevar un diagnóstico.',
        ],
      ],
      1,
    ),
    '<p>Pamela empezó terapia y ordenó sus horarios. Todavía tiene días difíciles. Pero ya sabe qué hacer cuando la angustia sube, y no lo guarda para ella sola.</p>',
  ],
  [
    '<p>Aldo tiene 40 años. Perdió su trabajo hace dos meses. Su compadre Beto nota que ya no contesta los mensajes. El domingo, Aldo le dice: «Todos estarían mejor sin mí».</p>',
    decision(
      '¿Qué hace Beto?',
      [
        [
          'Le cuenta de un trabajo para que se anime',
          'Un trabajo puede servir después. Ahora hay que saber si está en peligro.',
        ],
        [
          'Le pregunta con calma si ha pensado en suicidarse',
          'Preguntar directo no le da la idea y le permite hablar.',
        ],
        ['Le dice que piense en sus hijos', 'Puede hacer que se sienta más culpable.'],
      ],
      1,
    ),
    decision(
      'Aldo responde que sí, y le pide: «No se lo digas a mi esposa». ¿Qué le dice Beto?',
      [
        ['«Tranquilo, de mi boca no sale»', 'Con ese secreto, Aldo se queda solo con el peligro.'],
        [
          '«La voy a llamar ahora, aunque te molestes»',
          'Hay que pedir ayuda, pero hacerlo así puede romper su confianza.',
        ],
        [
          '«Me importas. Vamos a pedir ayuda juntos»',
          'No promete el secreto y le muestra que no está solo.',
        ],
      ],
      2,
    ),
    decision(
      'Llaman a la Línea 113, opción 5. Los orientan y le dan una cita para el lunes. ¿Qué hace Beto esa noche?',
      [
        ['Se queda con él y coordina con su familia', 'Hasta que lo atiendan, no debe estar solo.'],
        [
          'Lo deja descansar y lo llama el lunes',
          'La noche a solas puede ser el momento más difícil.',
        ],
        [
          'Lo invita a tomar unas cervezas para distraerlo',
          'El alcohol baja el ánimo y aumenta el riesgo.',
        ],
      ],
      0,
    ),
    '<p>El lunes fueron juntos a la cita. Aldo sigue en tratamiento. Los domingos, Beto pasa por él para caminar al malecón. A veces conversan y a veces no.</p>',
  ],
] as const;
