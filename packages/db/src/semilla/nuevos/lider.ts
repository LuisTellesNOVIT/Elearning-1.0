// LIDER · T-166 (#613): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000021',
  codigo: 'LIDER',
  titulo: 'Liderazgo y conducta segura',
  categoria: 'Seguridad',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/lider.jpg',
  descripcion: muestra(
    'Para jefes, supervisores y capataces: cómo observar, conversar, reconocer y corregir para que trabajar seguro sea más fácil.',
  ),
  aprendizajes: [
    'Observar una tarea sin juzgar a la persona',
    'Conversar a solas, preguntar y acordar un cambio que se pueda comprobar',
    'Reconocer a tiempo una acción segura y dar el ejemplo',
    'Detener un peligro grave y corregir lo que lo hizo posible',
  ],
  habilidades: ['Observación de tareas', 'Conversación de seguridad', 'Reconocimiento y ejemplo'],
};

export const LECTURAS = [
  [
    parrafo(
      'Liderar la seguridad no es repartir regaños. Es <strong>entender por qué se trabaja así</strong> y hacer que trabajar seguro sea más fácil.',
    ),
    seccion(
      '1. Observa la tarea, no a la persona',
      parrafo(
        'Una observación busca <strong>qué corregir en el trabajo</strong>. No es una vigilancia ni una lista de faltas. Avisa al equipo que harás observaciones y para qué sirven.',
      ),
      tabla(
        ['Mira', 'Pregúntate'],
        ['<strong>El lugar</strong>', '¿Hay espacio, luz y orden?'],
        ['<strong>Las herramientas</strong>', '¿Están completas, en buen estado y a la mano?'],
        ['<strong>El ritmo</strong>', '¿El tiempo alcanza para hacerlo bien?'],
        ['<strong>El método</strong>', '¿Se puede cumplir el procedimiento tal como está escrito?'],
        ['<strong>El EPP</strong>', '¿Es de su talla y deja hacer la tarea?'],
      ),
      parrafo('Mira también lo que sale bien. Eso se puede enseñar a los demás.'),
    ),
    seccion(
      '2. Conversa a solas',
      lista(
        'Acércate por donde te pueda ver. Un susto junto a una máquina también causa accidentes.',
        'Pide una pausa y espera a que la tarea esté detenida.',
        'Habla aparte. Una corrección delante de todos da vergüenza y cierra la conversación.',
        'Si el peligro es grave, <strong>primero detén la tarea</strong>. La conversación viene después.',
      ),
    ),
    seccion(
      '3. Cuenta hechos y pregunta',
      tabla(
        ['Cierra la conversación', 'La abre'],
        ['«Eres descuidado»', '«Vi que subiste sin sujetar la escalera»'],
        ['«¿Por qué nunca haces caso?»', '«¿Qué hace difícil sujetarla aquí?»'],
        ['«Ya sabes cómo es»', '«Muéstrame cómo lo haces normalmente»'],
      ),
      lista(
        'Haz <strong>una pregunta a la vez</strong> y espera la respuesta, aunque haya silencio.',
        'No discutas la primera razón que te den. Repite con tus palabras lo que entendiste.',
        'Quien hace la tarea suele conocer la mejor solución. Pídele su idea.',
      ),
    ),
    seccion(
      '4. Busca qué lo hizo difícil',
      tabla(
        ['Lo que te cuentan', 'Lo que se puede corregir'],
        ['«La herramienta está lejos»', 'Acercarla al puesto'],
        ['«No alcanza el tiempo»', 'Cambiar la meta, el orden o el número de personas'],
        ['«El guante me queda grande»', 'Conseguir su talla'],
        ['«La máquina se traba y hay que meter la mano»', 'Repararla para que no se trabe'],
        ['«Nadie me explicó»', 'Enseñar en el puesto y comprobar que se entendió'],
      ),
      parrafo(
        'Si varias personas se saltan el mismo paso, mira ese paso: casi siempre hay <strong>algo que lo hace difícil</strong>.',
      ),
    ),
    seccion(
      '5. Acuerden un cambio y vuelve a ver',
      '<ol><li><strong>Acuerden:</strong> qué se hará, quién y cuándo. Uno o dos cambios, no diez.</li><li><strong>Cuiden el mientras tanto:</strong> si falta un control, esa tarea espera o se hace de otra forma segura.</li><li><strong>Cumple tu parte.</strong> Si no depende de ti, llévalo a quien decide y cuenta qué te respondió.</li><li><strong>Vuelve a ver</strong> la tarea. ¿Funcionó? Dilo. ¿No funcionó? Busquen otra solución.</li></ol>',
    ),
    seccion(
      '6. ¿Y las sanciones?',
      parrafo(
        'La observación <strong>no es para sancionar</strong>. Si la usas para eso, nadie volverá a contarte nada. Las faltas graves existen y se ven por otro camino: el <strong>reglamento interno</strong> de tu empresa, que debe ser objetivo y proporcional a la falta (artículo 109 del D.S. 005-2012-TR).',
      ),
    ),
    aviso(
      '<strong>Haz la prueba hoy:</strong> observa una tarea durante cinco minutos y termina con una pregunta, no con una orden.',
    ),
    MAS,
  ],
  [
    parrafo(
      'Tu equipo decide qué es importante mirando <strong>lo que haces, lo que preguntas y lo que respondes</strong>.',
    ),
    seccion(
      '1. Da el ejemplo',
      lista(
        'Usa el <strong>mismo EPP</strong> y sigue las mismas reglas que pides, aunque entres solo un minuto.',
        'Si te olvidaste algo, regresa por ello. No lo pidas prestado a quien lo está usando.',
        'Si alguien te corrige, agradece y corrige. Así demuestras que la regla es para todos.',
        'Da <strong>tiempo</strong> para revisar, limpiar y hacer bien el trabajo. No pidas apuro y seguridad a la vez.',
        'Empieza preguntando «¿Qué necesitan para hacerlo seguro?», no «¿Cuánto falta?».',
      ),
    ),
    seccion(
      '2. Reconoce lo concreto y a tiempo',
      parrafo('Di <strong>qué viste</strong> y <strong>para qué sirvió</strong>. Hazlo pronto.'),
      tabla(
        ['No enseña', 'Sí enseña'],
        ['«Buen trabajo»', '«Separaste la carga en dos viajes. Así cuidaste tu espalda»'],
        ['«Eres el mejor»', '«Le explicaste el bloqueo al nuevo antes de empezar»'],
        ['Decirlo un mes después', 'Decirlo ese mismo día'],
      ),
      lista(
        'Reconoce también a quien <strong>paró a tiempo</strong>, avisó o hizo una pregunta incómoda.',
        'Si a alguien no le gusta que lo feliciten en público, díselo a solas.',
        'No mezcles el reconocimiento con un «pero».',
      ),
    ),
    seccion(
      '3. Peligro grave: primero detén',
      '<ol><li><strong>Detén</strong> la tarea de inmediato y con calma.</li><li><strong>Aleja</strong> a las personas del peligro.</li><li><strong>Controla</strong> el riesgo o pide ayuda para hacerlo.</li><li><strong>Conversa</strong> cuando todos estén a salvo.</li><li><strong>Reanuda</strong> solo si el riesgo se redujo o se controló.</li></ol>',
      parrafo(
        'Los trabajadores también pueden <strong>interrumpir la tarea</strong> ante un peligro inminente y, si hace falta, dejar el lugar. Lo dice el artículo 63 de la Ley 29783. Si alguien de tu equipo para, agradécele y revisa el peligro. No le pidas que siga mientras lo averiguas.',
      ),
    ),
    seccion(
      '4. Responde cada reporte',
      lista(
        '<strong>Agradece</strong>, aunque llegue en mal momento o sea una mala noticia.',
        '<strong>Actúa o deriva</strong> ese mismo día. Un peligro grave no espera.',
        '<strong>Cuenta qué se hizo</strong> o por qué va a demorar. El silencio enseña a callar.',
        'Si de pronto <strong>nadie reporta</strong>, pregunta qué pasó. No siempre es una buena noticia.',
        '<strong>Sin represalias:</strong> no se castiga, no se aísla ni se cambia de puesto a alguien por avisar. Comunicar un riesgo no debe generar <strong>sanción de ningún tipo</strong> (artículo 79, inciso g, de la Ley 29783).',
      ),
      aviso(
        '<strong>Cuidado con los premios por «cero accidentes».</strong> Pueden hacer que alguien esconda un golpe para no perder el premio del grupo. Mejor reconoce los reportes, las ideas y los peligros corregidos.',
      ),
    ),
    seccion(
      '5. Corrige la causa',
      parrafo(
        'Antes de repetir la charla, pregúntate si el problema es de conocimiento. Muchas veces la persona sabe qué hacer, pero algo se lo impide.',
      ),
      tabla(
        ['Si el problema es…', 'Entonces…'],
        ['La <strong>herramienta</strong>', 'Repárala, cámbiala o acércala'],
        ['El <strong>apuro</strong>', 'Mueve la fecha, la meta o el personal'],
        ['El <strong>diseño</strong> del puesto', 'Cambia la altura, el recorrido o la guarda'],
        ['Que <strong>no sabe</strong>', 'Enséñale en el puesto y mira cómo lo hace'],
      ),
      parrafo(
        'Primero busca eliminar el peligro. Un aviso o un EPP ayudan, pero son las últimas barreras.',
      ),
    ),
    seccion(
      '6. Tu rutina de la semana',
      lista(
        'Observa una tarea y conversa con quien la hace.',
        'Reconoce una acción concreta.',
        'Revisa los acuerdos y los reportes pendientes, y cuenta en qué van.',
        'Lleva al comité o al supervisor de SST lo que no puedas resolver tú.',
      ),
    ),
    aviso(
      '<strong>La empresa lidera la prevención.</strong> Según el artículo 26 de la Ley 29783, puede delegar tareas, pero sigue siendo responsable. Tú haces visible ese compromiso todos los días.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Planta de pescado, media mañana. Norma es supervisora de línea. Ve que Abel filetea sin el guante de malla. El guante está sobre la mesa, a su lado.</p>',
    decision(
      '¿Qué hace Norma?',
      [
        [
          'Le pide que pare y conversan a un lado',
          'Primero se corta la exposición. A solas, Abel puede contar qué pasa.',
        ],
        [
          'Recuerda la regla a toda la línea por el parlante',
          'Abel se siente señalado y sigue cortando sin guante.',
        ],
        [
          'Espera al refrigerio para no parar la línea',
          'La conversación será tranquila, pero la mano queda expuesta hasta entonces.',
        ],
      ],
      0,
    ),
    decision(
      '¿Cómo empieza la conversación?',
      [
        [
          '«En la inducción te explicaron para qué sirve»',
          'Suena a reclamo. Abel se defenderá en lugar de explicar.',
        ],
        [
          '«¿Te imaginas lo que diría tu familia si te cortas?»',
          'Busca asustarlo. No ayuda a saber qué ocurre con el guante.',
        ],
        [
          '«Vi el guante en la mesa. ¿Qué pasa cuando lo usas?»',
          'Cuenta un hecho y hace una pregunta abierta.',
        ],
      ],
      2,
    ),
    decision(
      'Abel responde: «Solo hay talla grande. Se me gira y el cuchillo resbala». ¿Qué acuerdan?',
      [
        [
          'Que lo ajuste con una liga hasta que llegue otro',
          'Un arreglo así puede soltarse o engancharse. El problema sigue.',
        ],
        [
          'Que haga otra tarea hasta tener uno de su talla',
          'No se expone mientras tanto y Norma se encarga de conseguirlo.',
        ],
        [
          'Que lo use así y firme que recibió la indicación',
          'Una firma no cambia la talla. El guante seguiría girando.',
        ],
      ],
      1,
    ),
    '<p>Esa tarde llegaron tres tallas. Al día siguiente, Norma volvió a la línea: el guante de Abel ya no giraba. Otras dos personas también cambiaron el suyo.</p>',
  ],
  [
    '<p>Taller mecánico, viernes por la tarde. Wilson es el jefe. Ve que Percy está acostado debajo de una camioneta que solo se sostiene con la gata. No hay caballetes.</p>',
    decision(
      '¿Qué hace Wilson primero?',
      [
        [
          'Le pregunta por qué no puso los caballetes',
          'Es una buena pregunta para después. Ahora Percy sigue debajo.',
        ],
        [
          'Le pide que salga de ahí en ese momento',
          'El peligro es grave: primero se detiene la tarea.',
        ],
        [
          'Va por unos caballetes y se los alcanza',
          'Mientras los busca, la camioneta sigue sostenida solo por la gata.',
        ],
      ],
      1,
    ),
    decision(
      'Percy ya está a salvo. Cuenta que hay dos caballetes para tres camionetas y que el cliente llega en una hora. ¿Qué decide Wilson?',
      [
        [
          'Usar la gata solo en los trabajos de pocos minutos',
          'La gata puede ceder en cualquier momento, también en un trabajo corto.',
        ],
        [
          'Pedir a los mecánicos que se organicen mejor',
          'Aunque se organicen, siguen faltando caballetes.',
        ],
        [
          'Mover la hora de entrega y comprar más caballetes',
          'Corrige las dos causas: el apuro y el equipo que falta.',
        ],
      ],
      2,
    ),
    decision(
      'Una semana después, Yuli para un trabajo porque un caballete está doblado. La entrega se atrasa. ¿Qué le dice Wilson?',
      [
        [
          '«Paraste al ver que estaba doblado. Así nadie quedó debajo»',
          'Reconoce una acción concreta y dice para qué sirvió.',
        ],
        [
          '«Bien hecho, pero la próxima avísame antes de parar la entrega»',
          'Con ese «pero», Yuli entiende que hizo mal en parar.',
        ],
        [
          '«Qué buena trabajadora eres, ojalá todos fueran como tú»',
          'Es amable, pero no dice qué hizo bien y la compara con los demás.',
        ],
      ],
      0,
    ),
    '<p>Wilson contó al equipo qué hizo Yuli y retiró el caballete doblado. El lunes, otro mecánico le avisó que una gata perdía aceite.</p>',
  ],
] as const;
