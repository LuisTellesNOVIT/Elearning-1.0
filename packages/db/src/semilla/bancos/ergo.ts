// ERGO · Ergonomía y prevención de lesiones: 40 preguntas que amplían el banco de 20 a 60
// (T-104, #498). Fuentes: R.M. 375-2008-TR «Norma básica de ergonomía y de procedimiento de
// evaluación de riesgo disergonómico» y Ley 29783. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Riesgo ergonómico
  unica(
    'facil',
    '¿Qué norma peruana regula la ergonomía en el trabajo?',
    ['R.M. 375-2008-TR', 'Ley 29733', 'D.S. 015-2005-SA'],
    0,
    'La R.M. 375-2008-TR es la norma básica de ergonomía y de evaluación del riesgo disergonómico.',
  ),
  unica(
    'facil',
    '¿Qué es un movimiento repetitivo?',
    [
      'Un mismo movimiento que se hace muchas veces durante la jornada',
      'Un movimiento que se hace una vez al día',
      'Caminar a la hora del almuerzo',
    ],
    0,
    'Repetir el mismo gesto sin pausas sobrecarga músculos y tendones, sobre todo de manos y brazos.',
  ),
  vf(
    'facil',
    'Las molestias musculares que aparecen en el trabajo se deben reportar a tiempo.',
    true,
    'Reportar temprano permite corregir el puesto antes de que la molestia se vuelva una lesión.',
  ),
  unica(
    'facil',
    '¿Cuál es una postura forzada?',
    [
      'Trabajar con los brazos por encima de los hombros mucho tiempo',
      'Estar sentado con la espalda apoyada',
      'Caminar con calma',
    ],
    0,
    'Las posturas forzadas sacan a las articulaciones de su posición natural y cansan los músculos.',
  ),
  unica(
    'media',
    '¿Qué lesión puede causar el uso repetitivo de la muñeca doblada?',
    ['Síndrome del túnel carpiano', 'Hipoacusia', 'Conjuntivitis'],
    0,
    'El túnel carpiano produce hormigueo y dolor en la mano. Se previene con la muñeca recta y pausas.',
  ),
  unica(
    'media',
    '¿Qué riesgo ergonómico tienen los operadores de equipos pesados?',
    [
      'La vibración de cuerpo entero y la postura sentada prolongada',
      'El contacto con virus',
      'La caída de objetos desde altura',
    ],
    0,
    'La vibración y las horas sentado afectan la columna. Ayudan un asiento con suspensión bien regulado y las pausas.',
  ),
  multiple(
    'media',
    '¿Qué señales pueden indicar un trastorno musculoesquelético? Marca todas las correctas.',
    [
      'Dolor que no se va con el descanso',
      'Hormigueo o adormecimiento en las manos',
      'Pérdida de fuerza',
      'Mejor flexibilidad',
    ],
    [0, 1, 2],
    'Estas señales se reportan al médico ocupacional para evaluar el puesto y tratar a tiempo.',
  ),
  unica(
    'dificil',
    '¿Qué documento de la R.M. 375-2008-TR sirve para reconocer los factores de riesgo disergonómico de un puesto?',
    [
      'La matriz de identificación de factores de riesgo disergonómico',
      'El registro de vacaciones',
      'El plan de evacuación',
    ],
    0,
    'La matriz permite detectar los factores y decidir si hace falta una evaluación más detallada.',
  ),
  vf(
    'dificil',
    'Los factores de riesgo ergonómico se potencian cuando se combinan, como la fuerza con la repetición.',
    true,
    'Una tarea con fuerza, repetición y postura forzada a la vez tiene un riesgo mucho mayor que cada factor por separado.',
  ),
  // Posturas de trabajo
  unica(
    'facil',
    '¿Cómo deben estar los pies cuando trabajas sentado?',
    ['Apoyados en el suelo o en un reposapiés', 'Colgando sin apoyo', 'Cruzados todo el tiempo'],
    0,
    'Los pies apoyados alivian la presión en los muslos y ayudan a mantener la espalda apoyada.',
  ),
  unica(
    'facil',
    '¿Cómo debe estar la espalda al trabajar sentado?',
    [
      'Apoyada en el respaldo, con soporte en la zona lumbar',
      'Inclinada hacia adelante todo el tiempo',
      'Sin apoyo, en el borde de la silla',
    ],
    0,
    'El respaldo con soporte lumbar mantiene la curva natural de la columna.',
  ),
  unica(
    'media',
    '¿Dónde va el mouse respecto del teclado?',
    [
      'Al lado del teclado, a la misma altura',
      'Lejos, al borde del escritorio',
      'Más alto que el teclado',
    ],
    0,
    'Con el mouse cerca, el brazo no se estira y el hombro no se carga.',
  ),
  vf(
    'facil',
    'Permanecer sentado muchas horas sin levantarse también es un riesgo ergonómico.',
    true,
    'Levantarse y moverse cada cierto tiempo mejora la circulación y descarga la espalda.',
  ),
  unica(
    'media',
    '¿Cómo debe quedar la muñeca al usar el teclado?',
    ['Recta, en línea con el antebrazo', 'Doblada hacia arriba', 'Doblada hacia abajo'],
    0,
    'La muñeca recta reduce la presión sobre los tendones y los nervios.',
  ),
  unica(
    'media',
    '¿Cómo se ubica la pantalla respecto de las ventanas?',
    [
      'De costado a la ventana, para evitar reflejos y deslumbramientos',
      'Con la ventana justo detrás de la pantalla',
      'Con la ventana justo detrás del usuario, reflejándose en la pantalla',
    ],
    0,
    'Los reflejos obligan a forzar la vista y el cuello.',
  ),
  unica(
    'media',
    '¿Qué ayuda a descansar la vista al trabajar con pantallas?',
    [
      'Mirar a lo lejos de vez en cuando y parpadear',
      'Acercarse más a la pantalla',
      'Subir el brillo al máximo',
    ],
    0,
    'Mirar a lo lejos relaja los músculos del ojo; parpadear evita la sequedad.',
  ),
  multiple(
    'media',
    '¿Qué regulaciones debe tener una silla de trabajo de oficina? Marca todas las correctas.',
    ['Altura del asiento', 'Inclinación del respaldo', 'Soporte lumbar', 'Un color llamativo'],
    [0, 1, 2],
    'La silla se adapta a la persona, no la persona a la silla.',
  ),
  unica(
    'dificil',
    'En un trabajo de pie, ¿a qué altura conviene la superficie para un trabajo que requiere fuerza?',
    [
      'Un poco por debajo de la altura de los codos',
      'A la altura de los ojos',
      'A la altura de las rodillas',
    ],
    0,
    'El trabajo pesado se hace más bajo, para usar el peso del cuerpo; el de precisión, más alto, para ver de cerca.',
  ),
  unica(
    'dificil',
    '¿Para qué sirven métodos como REBA o RULA?',
    [
      'Para evaluar el riesgo de las posturas de una tarea',
      'Para medir el ruido',
      'Para calcular el sueldo',
    ],
    0,
    'Son métodos de evaluación ergonómica que puntúan las posturas y orientan las mejoras del puesto.',
  ),
  // Levantamiento seguro
  unica(
    'facil',
    '¿Qué haces antes de levantar una caja cuyo peso no conoces?',
    [
      'Pruebo su peso moviéndola un poco antes de levantarla',
      'La levanto de golpe',
      'La pateo para ver si se mueve',
    ],
    0,
    'Probar el peso evita sorpresas que causan tirones en la espalda.',
  ),
  unica(
    'dificil',
    'Al elegir una herramienta manual, ¿qué significa adaptar el trabajo a la persona?',
    [
      'Elegir mangos del tamaño de la mano que permitan mantener la muñeca recta',
      'Usar siempre la herramienta más pesada',
      'Usar la misma herramienta para todas las tareas',
    ],
    0,
    'Una herramienta bien diseñada reduce la fuerza de agarre y las posturas forzadas de la muñeca.',
  ),
  unica(
    'dificil',
    '¿Qué es la carga postural estática?',
    [
      'Mantener la misma postura sin moverse por mucho tiempo, lo que cansa los músculos aunque no se cargue peso',
      'Levantar una carga muy pesada una sola vez',
      'Caminar con una carga',
    ],
    0,
    'Los músculos que sostienen una postura fija reciben menos sangre y se fatigan. Se alterna la postura.',
  ),
  vf(
    'facil',
    'Levantar una carga con los brazos estirados lejos del cuerpo aumenta el esfuerzo de la espalda.',
    true,
    'Cuanto más lejos está la carga, más fuerza hace la zona lumbar. Se lleva pegada al cuerpo.',
  ),
  unica(
    'media',
    'Dos personas levantan juntas una carga larga. ¿Qué es lo más importante?',
    [
      'Coordinar: una da la voz para levantar, avanzar y bajar al mismo tiempo',
      'Que cada una levante cuando quiera',
      'Que la más fuerte cargue casi todo el peso',
    ],
    0,
    'Si una persona se adelanta, la otra recibe todo el peso de golpe.',
  ),
  unica(
    'media',
    '¿Por qué no se levanta una carga por encima de los hombros?',
    [
      'Porque aumenta el esfuerzo de hombros y espalda y el riesgo de que caiga',
      'Porque así se ve mejor',
      'Porque no hay ningún problema',
    ],
    0,
    'Si hace falta, se usa una plataforma o una escalera adecuada para trabajar a la altura correcta.',
  ),
  multiple(
    'media',
    '¿Qué hace más pesado el esfuerzo de levantar una carga? Marca todas las correctas.',
    [
      'Levantarla muchas veces por hora',
      'Llevarla lejos del cuerpo',
      'Levantarla desde el suelo hasta arriba de los hombros',
      'Llevarla pegada al cuerpo',
    ],
    [0, 1, 2],
    'La frecuencia, la distancia al cuerpo y el recorrido vertical aumentan el riesgo, aunque el peso sea el mismo.',
  ),
  vf(
    'media',
    'Una carga con el peso mal repartido o que se mueve dentro de la caja es más riesgosa.',
    true,
    'Una carga inestable puede desequilibrarte. Se reacomoda o se asegura antes de levantarla.',
  ),
  unica(
    'dificil',
    '¿Por qué el límite de 25 kg de la R.M. 375-2008-TR no significa que siempre sea seguro levantar 25 kg?',
    [
      'Porque la frecuencia, la postura y la distancia pueden hacer riesgosa una carga menor',
      'Porque el límite real es 50 kg',
      'Porque solo se aplica a mujeres',
    ],
    0,
    'El límite asume buenas condiciones. Con repeticiones, giros o cargas lejos del cuerpo, el peso aceptable baja.',
  ),
  // Ayudas mecánicas
  unica(
    'facil',
    '¿Para qué sirve una carretilla?',
    [
      'Para mover cargas sin llevarlas en brazos',
      'Para guardar herramientas',
      'Para sentarse a descansar',
    ],
    0,
    'Las ayudas mecánicas reducen el esfuerzo y el riesgo de lesión.',
  ),
  unica(
    'facil',
    '¿Quién puede operar un montacargas?',
    [
      'Solo personal capacitado y autorizado',
      'Cualquier trabajador que sepa manejar auto',
      'El primero que llegue',
    ],
    0,
    'El montacargas tiene riesgos propios, como el vuelco o el atropello: lo opera personal autorizado.',
  ),
  vf(
    'facil',
    'Antes de usar una transpaleta se revisan sus ruedas y su mecanismo.',
    true,
    'Una rueda trabada obliga a hacer más fuerza y puede causar accidentes.',
  ),
  unica(
    'media',
    '¿Qué ayuda mecánica sirve para levantar una pieza pesada de un motor?',
    ['Un polipasto o tecle con su estructura', 'Una silla', 'Una soga atada a la mano'],
    0,
    'El polipasto levanta la carga sin esfuerzo de la espalda. Se verifica su capacidad antes de usarlo.',
  ),
  unica(
    'media',
    'Al empujar una carretilla cargada, ¿cómo cuidas la espalda?',
    [
      'Mantengo los brazos cerca del cuerpo y empujo con las piernas',
      'Empujo con los brazos estirados y la espalda doblada',
      'Corro para que avance sola',
    ],
    0,
    'El impulso viene de las piernas; la espalda se mantiene recta.',
  ),
  unica(
    'dificil',
    '¿Qué ayuda evita que el trabajador se agache una y otra vez a recoger piezas del suelo?',
    [
      'Una mesa elevadora o un estante que deje las piezas a la altura de la cintura',
      'Un banco más bajo',
      'Una faja lumbar',
    ],
    0,
    'Rediseñar el puesto para trabajar a la altura de la cintura elimina la flexión repetida de la espalda.',
  ),
  // Pausas activas
  unica(
    'facil',
    '¿Cuánto suele durar una pausa activa?',
    ['Unos pocos minutos', 'Dos horas', 'Todo el turno'],
    0,
    'Unos minutos de movimiento suave bastan para relajar los músculos y recuperar la atención.',
  ),
  unica(
    'facil',
    '¿Qué ejercicio forma parte de una pausa activa?',
    [
      'Estiramientos suaves de cuello, hombros y manos',
      'Levantar pesas',
      'Correr a toda velocidad',
    ],
    0,
    'Los ejercicios de la pausa activa son suaves y no deben causar dolor.',
  ),
  vf(
    'media',
    'Si un estiramiento de la pausa activa te causa dolor, lo fuerzas más para que pase.',
    false,
    'El estiramiento se hace hasta sentir tensión, no dolor. Si duele, se detiene y se consulta.',
  ),
  unica(
    'media',
    '¿Qué beneficio tienen las pausas activas?',
    [
      'Reducen la fatiga muscular y mejoran la circulación',
      'Reemplazan el rediseño del puesto',
      'Permiten trabajar más horas sin descanso',
    ],
    0,
    'Las pausas ayudan, pero no reemplazan a un puesto bien diseñado.',
  ),
  multiple(
    'dificil',
    '¿Qué medidas organizativas reducen el riesgo ergonómico? Marca todas las correctas.',
    [
      'Rotar entre tareas que usan distintos grupos musculares',
      'Programar pausas durante la jornada',
      'Capacitar en técnicas de trabajo',
      'Aumentar el ritmo para terminar antes',
    ],
    [0, 1, 2],
    'Aumentar el ritmo suma repeticiones y fatiga. Las medidas organizativas reparten el esfuerzo.',
  ),
  unica(
    'dificil',
    '¿Por qué conviene rotar entre tareas distintas y no entre dos tareas que usan los mismos músculos?',
    [
      'Porque así los músculos cargados descansan mientras trabajan otros',
      'Porque así se aprende más rápido',
      'No hay diferencia',
    ],
    0,
    'Si las dos tareas usan los mismos músculos, la rotación no da descanso y la sobrecarga continúa.',
  ),
];
