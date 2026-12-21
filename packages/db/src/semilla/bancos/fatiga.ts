// FATIGA · Prevención de fatiga y somnolencia: 40 preguntas que amplían el banco de 20 a 60
// (T-104, #498). Fuentes: Ley 29783, D.S. 024-2016-EM (aptitud del personal que opera equipos y
// conduce) y criterios prácticos de gestión de la fatiga. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Causas de la fatiga
  unica(
    'facil',
    '¿Cuál es la causa más común de la fatiga en el trabajo?',
    ['Dormir poco o mal', 'Tomar agua', 'Usar el EPP'],
    0,
    'La falta de sueño de calidad es la principal causa de fatiga y somnolencia.',
  ),
  unica(
    'facil',
    '¿Qué es la deuda de sueño?',
    [
      'Las horas de sueño que faltan y se acumulan cuando duermes menos de lo necesario varios días',
      'Un préstamo para comprar una cama',
      'Dormir de más el fin de semana',
    ],
    0,
    'Dormir menos varios días seguidos acumula cansancio que no se recupera con una sola noche.',
  ),
  vf(
    'facil',
    'Un viaje largo hasta el campamento antes del turno puede sumar fatiga.',
    true,
    'Las horas de viaje sin descanso se suman al turno. Se planifica el descanso antes de empezar.',
  ),
  unica(
    'facil',
    '¿Qué es la fatiga mental?',
    [
      'El cansancio por tareas que exigen mucha atención o concentración',
      'Un dolor en las piernas',
      'Una lesión en la espalda',
    ],
    0,
    'Las tareas monótonas o de mucha concentración también agotan y reducen la capacidad de reacción.',
  ),
  unica(
    'media',
    '¿Qué es el ritmo circadiano?',
    [
      'El reloj interno del cuerpo que regula el sueño y la vigilia en un ciclo de unas 24 horas',
      'El ritmo de trabajo de una máquina',
      'La velocidad al caminar',
    ],
    0,
    'El cuerpo está programado para dormir de noche. Trabajar de noche va contra ese reloj y aumenta la somnolencia.',
  ),
  multiple(
    'dificil',
    '¿Qué datos ayudan a evaluar la fatiga de un operador antes del turno? Marca todas las correctas.',
    [
      'Cuántas horas durmió en las últimas 24 y 48 horas',
      'Cuántas horas lleva despierto',
      'El resultado de una evaluación de alerta antes del turno',
      'La marca del equipo que va a operar',
    ],
    [0, 1, 2],
    'Estos datos permiten detectar a un operador fatigado antes de que suba al equipo.',
  ),
  vf(
    'media',
    'La fatiga puede afectar tu juicio sin que te des cuenta.',
    true,
    'La persona fatigada suele creer que está bien. Por eso se usan señales objetivas y se reporta.',
  ),
  unica(
    'dificil',
    'Según estudios sobre fatiga, ¿a qué equivale estar despierto 24 horas seguidas?',
    [
      'A conducir con un nivel de alcohol en la sangre por encima del permitido',
      'A haber dormido ocho horas',
      'A tomar un café',
    ],
    0,
    'Después de 24 horas sin dormir, el desempeño se parece al de una persona con alrededor de 1 g/L de alcohol en la sangre.',
  ),
  unica(
    'dificil',
    '¿Por qué la altitud de una unidad minera puede afectar el descanso?',
    [
      'Porque con menos oxígeno el sueño suele ser más ligero y con más despertares',
      'Porque hace más calor',
      'No afecta el descanso',
    ],
    0,
    'A gran altitud el sueño suele ser de menor calidad. Hay que cuidar aún más las horas de descanso.',
  ),
  // Señales de somnolencia
  unica(
    'media',
    '¿Por qué una tarea monótona, como conducir por una vía larga y recta, favorece la somnolencia?',
    [
      'Porque la falta de estímulos reduce la alerta',
      'Porque exige mucha fuerza física',
      'Porque hay demasiado ruido',
    ],
    0,
    'Sin estímulos, el cerebro baja la alerta. Es justo cuando más aparecen los microsueños.',
  ),
  unica(
    'media',
    '¿Por qué tomar poca agua en el turno aumenta la fatiga?',
    [
      'Porque la deshidratación reduce la concentración y aumenta el cansancio',
      'Porque el agua da sueño',
      'No tiene relación con la fatiga',
    ],
    0,
    'Hidratarse con regularidad, sobre todo con calor o en altura, ayuda a mantener la atención.',
  ),
  unica(
    'facil',
    'Un compañero cabecea durante la charla previa al turno. ¿Qué haces?',
    [
      'Aviso al supervisor para que lo evalúe antes de operar',
      'Lo dejo operar igual',
      'Me burlo de él',
    ],
    0,
    'Avisar protege a tu compañero y a todo el equipo. No es acusar: es prevenir.',
  ),
  vf(
    'facil',
    'Bajar la ventana o poner aire frío elimina la somnolencia de forma segura.',
    false,
    'Esos trucos duran pocos minutos. Lo único que elimina la somnolencia es dormir.',
  ),
  unica(
    'facil',
    '¿Cuál es una señal de fatiga en el comportamiento?',
    ['Irritabilidad y dificultad para concentrarse', 'Buen humor y mucha energía', 'Mejor memoria'],
    0,
    'La fatiga cambia el ánimo y la atención antes de que aparezca el sueño.',
  ),
  unica(
    'media',
    '¿Qué indica salirse del carril sin darte cuenta?',
    [
      'Que puedes estar teniendo microsueños',
      'Que la vía está bien señalizada',
      'Que el vehículo es nuevo',
    ],
    0,
    'Es una señal grave: te detienes en un lugar seguro y avisas.',
  ),
  multiple(
    'media',
    '¿Cuáles son señales de somnolencia? Marca todas las correctas.',
    [
      'No recordar lo que hiciste hace unos minutos',
      'Bostezar seguido',
      'Mirar fijo sin enfocar',
      'Sentirte alerta y descansado',
    ],
    [0, 1, 2],
    'Ante cualquiera de estas señales, se detiene la tarea de riesgo y se avisa.',
  ),
  unica(
    'media',
    '¿En qué horario de la tarde suele bajar la atención?',
    [
      'Después del almuerzo, a primeras horas de la tarde',
      'A media mañana',
      'Al empezar el turno de día',
    ],
    0,
    'El reloj interno tiene una baja natural de alerta en la tarde, que se suma al efecto de una comida pesada.',
  ),
  unica(
    'dificil',
    '¿Por qué es peligroso que un operador crea que puede «aguantar» el sueño?',
    [
      'Porque los microsueños aparecen sin aviso, aunque la persona se esfuerce',
      'Porque así trabaja más rápido',
      'No es peligroso si tiene experiencia',
    ],
    0,
    'Nadie controla el microsueño. La experiencia no protege contra la falta de sueño.',
  ),
  // Higiene del sueño
  unica(
    'facil',
    '¿Qué ayuda a conciliar el sueño?',
    [
      'Acostarse y levantarse a la misma hora',
      'Usar el celular en la cama',
      'Tomar café antes de dormir',
    ],
    0,
    'Los horarios regulares ayudan al reloj interno a preparar el cuerpo para dormir.',
  ),
  unica(
    'facil',
    '¿Qué hacer con el celular antes de dormir?',
    [
      'Dejar de usarlo un rato antes de acostarse',
      'Usarlo hasta quedarse dormido',
      'Ver videos con el brillo al máximo',
    ],
    0,
    'La luz de las pantallas y los contenidos estimulantes retrasan el sueño.',
  ),
  vf(
    'facil',
    'Hacer ejercicio con regularidad ayuda a dormir mejor.',
    true,
    'El ejercicio regular mejora el sueño; conviene no hacerlo intenso justo antes de acostarse.',
  ),
  unica(
    'facil',
    'Trabajaste de noche y vas a dormir de día. ¿Qué ayuda?',
    [
      'Oscurecer el cuarto, reducir el ruido y avisar a la familia',
      'Dormir con la televisión prendida',
      'Dormir en la sala con luz',
    ],
    0,
    'Dormir de día cuesta más: la oscuridad y el silencio ayudan a que el sueño sea reparador.',
  ),
  unica(
    'media',
    '¿Por qué conviene evitar una cena muy pesada antes de dormir?',
    [
      'Porque la digestión dificulta el sueño',
      'Porque da más energía para dormir',
      'Porque así se duerme más profundo',
    ],
    0,
    'Una comida ligera y unas horas antes de acostarse favorece el descanso.',
  ),
  unica(
    'media',
    '¿Cuánto tarda la cafeína en hacer efecto y cuánto dura?',
    [
      'Tarda unos minutos en hacer efecto y puede durar varias horas',
      'Hace efecto al instante y dura un minuto',
      'No tiene efecto',
    ],
    0,
    'Por eso un café en las horas previas a dormir puede quitarte el sueño que necesitas.',
  ),
  vf(
    'media',
    'Las bebidas energizantes reemplazan las horas de sueño.',
    false,
    'Solo enmascaran el cansancio por un tiempo. La deuda de sueño sigue ahí.',
  ),
  multiple(
    'media',
    '¿Qué hábitos forman parte de la higiene del sueño? Marca todas las correctas.',
    [
      'Mantener horarios regulares',
      'Evitar el alcohol antes de dormir',
      'Tener un cuarto oscuro y tranquilo',
      'Dormir con el televisor encendido',
    ],
    [0, 1, 2],
    'La higiene del sueño son los hábitos que favorecen un descanso reparador.',
  ),
  unica(
    'dificil',
    '¿Qué es la inercia del sueño?',
    [
      'La torpeza y desorientación al despertar de un sueño largo y profundo',
      'Las ganas de dormir de noche',
      'Un tipo de insomnio',
    ],
    0,
    'Por eso la siesta en el trabajo se mantiene corta: así no se entra en sueño profundo.',
  ),
  unica(
    'dificil',
    '¿Qué tratamiento suele indicar el médico para la apnea obstructiva del sueño?',
    [
      'Un equipo de presión positiva (CPAP) para dormir, entre otras medidas',
      'Tomar más café',
      'Dormir menos horas',
    ],
    0,
    'La apnea no tratada causa somnolencia de día. Con tratamiento, el trabajador recupera un sueño reparador.',
  ),
  // Descansos programados
  unica(
    'facil',
    '¿Qué haces en un descanso programado durante un viaje largo?',
    [
      'Me detengo, bajo del vehículo, camino y me hidrato',
      'Sigo manejando para llegar antes',
      'Me quedo en la cabina con el motor encendido mirando el celular',
    ],
    0,
    'Moverse e hidratarse ayuda a recuperar la atención. Si hay sueño, lo indicado es dormir.',
  ),
  vf(
    'facil',
    'Saltarse los descansos para terminar antes reduce la fatiga.',
    false,
    'Sin descansos la fatiga se acumula y aumenta el riesgo de error al final del turno.',
  ),
  unica(
    'media',
    '¿Por qué una siesta en el trabajo no debe pasar de unos 20 minutos?',
    [
      'Porque una siesta más larga puede causar torpeza al despertar',
      'Porque está prohibido dormir',
      'Porque no sirve de nada',
    ],
    0,
    'Una siesta corta recupera la alerta sin entrar en sueño profundo.',
  ),
  unica(
    'media',
    '¿Quién programa los descansos en los turnos?',
    ['La empresa, según su plan de gestión de la fatiga', 'Cada trabajador cuando quiera', 'Nadie'],
    0,
    'El plan organiza turnos y pausas; el trabajador los cumple y reporta si no descansó bien.',
  ),
  multiple(
    'dificil',
    '¿Qué ayuda a organizar los turnos para reducir la fatiga? Marca todas las correctas.',
    [
      'Rotar los turnos en el sentido mañana, tarde y noche',
      'Dar descanso suficiente entre turnos',
      'Evitar jornadas demasiado largas seguidas',
      'Programar las tareas más críticas al final de un turno nocturno largo',
    ],
    [0, 1, 2],
    'Las tareas críticas no se programan al final de un turno nocturno, cuando la fatiga es mayor.',
  ),
  unica(
    'dificil',
    '¿Por qué los primeros turnos de noche son los de mayor riesgo de somnolencia?',
    [
      'Porque el cuerpo aún no se adapta y viene con el reloj interno de día',
      'Porque hay menos trabajo',
      'Porque se duerme mejor de día',
    ],
    0,
    'Al cambiar de turno se cuida aún más el descanso y se vigilan las señales de somnolencia.',
  ),
  // Reporte de fatiga
  unica(
    'facil',
    '¿Qué haces si no dormiste bien antes de un turno en el que operas un equipo?',
    [
      'Lo informo a mi supervisor antes de empezar',
      'Lo oculto para no tener problemas',
      'Tomo varias bebidas energizantes',
    ],
    0,
    'Reportarlo permite asignarte otra tarea o tomar medidas antes de que ocurra un accidente.',
  ),
  unica(
    'facil',
    '¿Por qué es importante que el reporte de fatiga no tenga represalias?',
    [
      'Para que los trabajadores reporten sin miedo y se eviten accidentes',
      'Para que todos descansen en el turno',
      'No es importante',
    ],
    0,
    'Si reportar se castiga, la gente oculta la fatiga y el riesgo sigue ahí.',
  ),
  vf(
    'media',
    'El supervisor también debe estar atento a las señales de fatiga de su equipo.',
    true,
    'Observar a tiempo cabeceos, errores o irritabilidad permite actuar antes de un incidente.',
  ),
  unica(
    'media',
    'Tomaste un antialérgico que da sueño. ¿Qué haces?',
    [
      'Lo informo antes de operar o conducir',
      'No digo nada porque es un medicamento',
      'Tomo café para compensar',
    ],
    0,
    'Muchos antialérgicos causan somnolencia. El médico ocupacional indica si puedes operar.',
  ),
  multiple(
    'dificil',
    '¿Qué medidas puede tomar el supervisor ante un trabajador fatigado? Marca todas las correctas.',
    [
      'Asignarle una tarea sin riesgo crítico',
      'Darle un descanso antes de continuar',
      'Derivarlo al médico ocupacional si hace falta',
      'Pedirle que conduzca de regreso sin descanso',
    ],
    [0, 1, 2],
    'Un trabajador fatigado no conduce ni opera equipos hasta recuperarse.',
  ),
  unica(
    'dificil',
    '¿Para qué sirven los sistemas de detección de fatiga en las cabinas?',
    [
      'Para alertar al operador y a la central cuando detectan signos de somnolencia',
      'Para grabar música',
      'Para reemplazar el descanso',
    ],
    0,
    'Estos sistemas dan una alerta, pero no reemplazan el descanso ni el reporte del trabajador.',
  ),
];
