// CONF · Trabajos en espacios confinados: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: D.S. 024-2016-EM (espacios confinados, PETAR y límites de oxígeno) y Ley 29783.
// Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // ¿Qué es un espacio confinado?
  unica(
    'facil',
    '¿Qué se coloca alrededor de la entrada abierta de un espacio confinado?',
    [
      'Nada, si hay un vigía',
      'Los materiales que se van a usar',
      'Barreras y señalización, para que nadie caiga ni ingrese sin autorización',
    ],
    2,
    'La entrada abierta es un peligro de caída y de ingreso no autorizado. Se delimita y se mantiene libre.',
  ),
  unica(
    'facil',
    '¿Qué característica tiene un espacio confinado?',
    [
      'Muchas puertas amplias',
      'Aire acondicionado permanente',
      'Entradas y salidas limitadas y ventilación natural deficiente',
    ],
    2,
    'Lo que define un espacio confinado es su acceso limitado, su mala ventilación y que no está hecho para trabajar ahí de forma continua.',
  ),
  vf(
    'facil',
    'Para ingresar a un espacio confinado basta con avisar al compañero.',
    false,
    'El ingreso requiere el permiso escrito (PETAR), la medición de la atmósfera y un vigía.',
  ),
  unica(
    'facil',
    '¿Quién puede ingresar a un espacio confinado?',
    [
      'Personal capacitado y autorizado en el permiso',
      'Cualquier trabajador que esté cerca',
      'Los visitantes con casco',
    ],
    0,
    'Solo ingresan las personas registradas en el permiso, capacitadas para esa tarea.',
  ),
  unica(
    'facil',
    '¿Qué haces si encuentras abierta la tapa de un buzón sin señalizar?',
    ['Me asomo para ver qué hay', 'Bajo a revisar', 'No ingreso, señalizo el lugar y aviso'],
    2,
    'Asomarse o ingresar sin controles puede exponerte a gases tóxicos o a una caída.',
  ),
  unica(
    'media',
    '¿Por qué un silo con granos es peligroso aunque tenga aire?',
    [
      'Porque el grano puede ceder y sepultar a la persona',
      'Porque el grano es tóxico al tacto',
      'Porque hace mucho frío',
    ],
    0,
    'El material suelto puede atrapar y asfixiar a una persona en segundos (atrapamiento por hundimiento).',
  ),
  multiple(
    'media',
    '¿Cuáles suelen ser espacios confinados? Marca todas las correctas.',
    ['Tanques de almacenamiento', 'Un comedor ventilado', 'Pozos y cámaras subterráneas', 'Tolvas'],
    [0, 2, 3],
    'El comedor está diseñado para que las personas permanezcan en él y tiene ventilación.',
  ),
  // Peligros atmosféricos
  unica(
    'facil',
    '¿Cómo detectas el monóxido de carbono (CO)?',
    [
      'Por su olor fuerte',
      'Solo con un detector de gases, porque no tiene color ni olor',
      'Por su color oscuro',
    ],
    1,
    'El CO es incoloro e inodoro. Sin un detector no hay forma de saber que está presente.',
  ),
  vf(
    'facil',
    'El olfato es una forma segura de detectar gases peligrosos.',
    false,
    'Muchos gases no huelen y otros, como el sulfuro de hidrógeno, anulan el olfato. Solo el detector es confiable.',
  ),
  unica(
    'dificil',
    '¿Qué produce un motor de combustión encendido cerca de la entrada de un espacio confinado?',
    ['Oxígeno adicional', 'Monóxido de carbono que puede ingresar al espacio', 'Aire limpio'],
    1,
    'Los gases de escape de motores y generadores se ubican lejos de la entrada y de la toma de aire.',
  ),
  unica(
    'facil',
    '¿Qué le pasa a una persona en una atmósfera con poco oxígeno?',
    [
      'Pierde la capacidad de razonar y puede desmayarse sin darse cuenta',
      'Respira mejor',
      'Siente un olor que la alerta',
    ],
    0,
    'La falta de oxígeno no avisa: afecta el juicio y puede causar la muerte en minutos.',
  ),
  unica(
    'media',
    '¿Dónde tiende a acumularse el sulfuro de hidrógeno, que es más pesado que el aire?',
    ['En la parte alta', 'En las partes bajas del espacio', 'Se reparte siempre igual'],
    1,
    'Los gases más pesados que el aire se acumulan abajo; por eso se mide a varias alturas.',
  ),
  unica(
    'media',
    '¿Dónde tiende a acumularse el metano, que es más liviano que el aire?',
    ['En la parte alta del espacio', 'En el fondo', 'Fuera del espacio siempre'],
    0,
    'El metano sube y se acumula arriba, donde puede formar una mezcla inflamable.',
  ),
  vf(
    'media',
    'Una atmósfera con demasiado oxígeno aumenta el riesgo de incendio.',
    true,
    'Con más de 23.5 % de oxígeno, los materiales se encienden con más facilidad y arden con más fuerza.',
  ),
  multiple(
    'media',
    '¿Qué puede generar gases tóxicos dentro de un espacio confinado? Marca todas las correctas.',
    [
      'La descomposición de materia orgánica',
      'Los trabajos de soldadura',
      'Los residuos de productos químicos',
      'La luz de una linterna a pilas',
    ],
    [0, 1, 2],
    'La materia orgánica produce H₂S y metano; la soldadura, humos y gases; y los residuos químicos, vapores.',
  ),
  unica(
    'dificil',
    '¿Por qué la soldadura dentro de un espacio confinado cambia su atmósfera?',
    [
      'Porque enfría el aire',
      'Porque genera humos y gases y consume oxígeno',
      'Porque limpia el aire',
    ],
    1,
    'Durante la tarea la atmósfera cambia: por eso el monitoreo es continuo y la ventilación se mantiene.',
  ),
  // Monitoreo de gases
  unica(
    'facil',
    '¿Qué se hace antes de usar el detector de gases?',
    [
      'Se agita para activarlo',
      'Una prueba de respuesta con gas de calibración, según el fabricante',
      'Nada: funciona siempre',
    ],
    1,
    'La prueba de respuesta (bump test) confirma que los sensores reaccionan al gas.',
  ),
  unica(
    'facil',
    '¿Desde dónde se hace la primera medición de la atmósfera?',
    [
      'Entrando con el detector en la mano',
      'Desde afuera, con una sonda o manguera de muestreo',
      'Abriendo la tapa y oliendo',
    ],
    1,
    'Antes de ingresar se mide desde afuera, para no exponer a nadie a una atmósfera desconocida.',
  ),
  vf(
    'facil',
    'Los resultados de la medición se anotan en el permiso de ingreso.',
    true,
    'El registro muestra que la atmósfera era aceptable al ingresar y durante el trabajo.',
  ),
  unica(
    'facil',
    '¿Quién mide la atmósfera del espacio confinado?',
    [
      'Cualquier visitante',
      'El primero que llega',
      'Una persona capacitada en el uso del detector',
    ],
    2,
    'Medir mal es tan peligroso como no medir. Lo hace una persona capacitada.',
  ),
  unica(
    'media',
    '¿Por qué se mide primero el oxígeno?',
    [
      'Porque es el más barato',
      'Porque es el más pesado',
      'Porque los sensores de inflamables necesitan oxígeno para medir bien',
    ],
    2,
    'Con poco oxígeno, la lectura de gases inflamables puede salir falsamente baja.',
  ),
  unica(
    'media',
    '¿Qué se hace si la medición no es aceptable?',
    [
      'Se ingresa rápido',
      'Se ingresa con una mascarilla de tela',
      'No se ingresa: se ventila y se vuelve a medir',
    ],
    2,
    'Solo se ingresa con valores aceptables de oxígeno, inflamables y tóxicos.',
  ),
  vf(
    'media',
    'Basta con medir la atmósfera una vez al inicio de la jornada.',
    false,
    'La atmósfera cambia con el trabajo y con el tiempo. Se monitorea de forma continua o periódica, según el permiso.',
  ),
  unica(
    'dificil',
    '¿Por qué se espera unos segundos por cada metro de manguera al medir con sonda?',
    [
      'Porque el detector debe enfriarse',
      'Porque así se ahorra batería',
      'Porque la muestra tarda en llegar al sensor',
    ],
    2,
    'Si se lee antes de tiempo, la lectura corresponde al aire de la manguera y no al del espacio.',
  ),
  // Permiso de ingreso y vigía
  unica(
    'facil',
    '¿Qué tiene el vigía a la mano durante el trabajo?',
    [
      'Las herramientas de los entrantes',
      'Su celular para hacer otras tareas',
      'Un medio de comunicación y la forma de activar el rescate',
    ],
    2,
    'El vigía se dedica solo a vigilar y comunicarse con los entrantes.',
  ),
  unica(
    'facil',
    '¿Cómo se controla quién está dentro del espacio confinado?',
    [
      'Contando a ojo al final del día',
      'Con un registro de ingreso y salida que lleva el vigía',
      'No se controla',
    ],
    1,
    'El vigía debe saber en todo momento cuántas personas y quiénes están dentro.',
  ),
  vf(
    'facil',
    'Si el vigía detecta una condición peligrosa, ordena a los entrantes salir de inmediato.',
    true,
    'El vigía tiene autoridad para ordenar la evacuación ante cualquier condición peligrosa.',
  ),
  unica(
    'facil',
    '¿Quién autoriza el permiso de ingreso?',
    [
      'El supervisor responsable, después de verificar los controles',
      'El propio entrante, sin revisión',
      'El vigía de otra área',
    ],
    0,
    'El supervisor verifica las mediciones, los bloqueos, la ventilación y el plan de rescate antes de firmar.',
  ),
  unica(
    'media',
    '¿Qué iluminación se usa en un espacio confinado con posible atmósfera inflamable?',
    [
      'Una lámpara común de casa',
      'Una vela',
      'Equipos a prueba de explosión aprobados para esa atmósfera',
    ],
    2,
    'Una chispa de un equipo común puede encender los gases inflamables.',
  ),
  unica(
    'media',
    'Un entrante te dice que se siente mareado. ¿Qué haces como vigía?',
    [
      'Le digo que descanse dentro',
      'Ordeno la salida de todos y aviso al supervisor',
      'Ingreso a ayudarlo',
    ],
    1,
    'El mareo puede ser una señal de atmósfera peligrosa. Todos salen y se revisa la medición.',
  ),
  multiple(
    'media',
    '¿Qué datos lleva el permiso de ingreso a un espacio confinado? Marca todas las correctas.',
    [
      'Los nombres de los entrantes y del vigía',
      'Los resultados de la medición de gases',
      'El menú del comedor',
      'Los bloqueos aplicados y el plan de rescate',
    ],
    [0, 1, 3],
    'El permiso reúne todo lo que se verificó antes de autorizar el ingreso.',
  ),
  unica(
    'dificil',
    '¿Qué herramientas se usan en un espacio con riesgo de atmósfera inflamable?',
    [
      'Esmeriles comunes',
      'Herramientas antichispa y equipos certificados para esa atmósfera',
      'Cualquier herramienta de acero',
    ],
    1,
    'Las chispas por golpe o fricción pueden encender los gases. Lo ideal es que la atmósfera no sea inflamable.',
  ),
  unica(
    'dificil',
    'Durante el trabajo, el detector marca 19 % de oxígeno. ¿Qué se hace?',
    [
      'Se continúa porque la diferencia es pequeña',
      'Se abre una botella de oxígeno puro',
      'Se evacúa el espacio, porque está por debajo del mínimo de 19.5 %',
    ],
    2,
    'Por debajo de 19.5 % la atmósfera es deficiente en oxígeno. Se sale y se ventila con aire limpio.',
  ),
  // Plan de rescate
  unica(
    'facil',
    '¿Por qué un compañero no debe entrar a rescatar sin equipo?',
    [
      'Porque ensucia el espacio',
      'Porque la misma atmósfera puede desmayarlo y se convierte en otra víctima',
      'Porque no le corresponde a nadie',
    ],
    1,
    'Muchas víctimas de espacios confinados son personas que intentaron rescatar sin protección.',
  ),
  unica(
    'facil',
    '¿Qué lleva puesto el entrante para facilitar un rescate desde afuera?',
    ['Un arnés conectado a una línea de recuperación', 'Ropa holgada', 'Un casco sin barbiquejo'],
    0,
    'Con el arnés y la línea conectados al trípode, se le puede sacar sin ingresar.',
  ),
  vf(
    'media',
    'El rescate sin ingresar al espacio es la primera opción cuando es posible.',
    true,
    'Sacar a la persona desde afuera, con el trípode y la línea, no expone a más personas.',
  ),
  unica(
    'media',
    '¿Qué equipo respiratorio usa un rescatista que ingresa a una atmósfera peligrosa?',
    [
      'Un respirador desechable para polvo',
      'Un equipo de respiración autónomo o con suministro de aire',
      'Una mascarilla de tela',
    ],
    1,
    'En atmósferas con poco oxígeno o tóxicas no sirven los filtros: se necesita aire independiente.',
  ),
  multiple(
    'dificil',
    '¿Qué debe tener listo el plan de rescate antes del ingreso? Marca todas las correctas.',
    [
      'Rescatistas entrenados y disponibles',
      'Equipos de rescate en el lugar',
      'Un medio para llamar a la ayuda médica',
      'Una lista de los que llegaron tarde',
    ],
    [0, 1, 2],
    'Si el rescate depende de equipos que no están en el lugar, llega tarde. Se practica con simulacros.',
  ),
  vf(
    'dificil',
    'Los simulacros de rescate en espacios confinados se practican antes de necesitarlos.',
    true,
    'La práctica permite comprobar que el equipo, el personal y el tiempo de respuesta funcionan.',
  ),
  unica(
    'dificil',
    'Tras sacar a un trabajador desmayado de un tanque, ¿qué se hace?',
    [
      'Se le deja descansar dentro del tanque',
      'Se lleva a un lugar con aire limpio, se evalúa su respiración y se pide atención médica',
      'Se le da café',
    ],
    1,
    'Si no respira con normalidad, se inicia la RCP. Siempre se le traslada para evaluación médica.',
  ),
];
