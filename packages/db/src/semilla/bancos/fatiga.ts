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
      'Un dolor en las piernas',
      'El cansancio por tareas que exigen mucha atención o concentración',
      'Una lesión en la espalda',
    ],
    1,
    'Las tareas monótonas o de mucha concentración también agotan y reducen la capacidad de reacción.',
  ),
  unica(
    'media',
    '¿Qué es el ritmo circadiano?',
    [
      'El ritmo de trabajo de una máquina',
      'La velocidad al caminar',
      'El reloj interno del cuerpo que regula el sueño y la vigilia en un ciclo de unas 24 horas',
    ],
    2,
    'El cuerpo está programado para dormir de noche. Trabajar de noche va contra ese reloj y aumenta la somnolencia.',
  ),
  multiple(
    'dificil',
    '¿Qué datos ayudan a evaluar la fatiga de un operador antes del turno? Marca todas las correctas.',
    [
      'Cuántas horas durmió en las últimas 24 y 48 horas',
      'Cuántas horas lleva despierto',
      'La marca del equipo que va a operar',
      'El resultado de una evaluación de alerta antes del turno',
    ],
    [0, 1, 3],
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
      'A haber dormido ocho horas',
      'A tomar un café',
      'A conducir con un nivel de alcohol en la sangre por encima del permitido',
    ],
    2,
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
      'Porque el agua da sueño',
      'Porque la deshidratación reduce la concentración y aumenta el cansancio',
      'No tiene relación con la fatiga',
    ],
    1,
    'Hidratarse con regularidad, sobre todo con calor o en altura, ayuda a mantener la atención.',
  ),
  unica(
    'facil',
    'Un compañero cabecea durante la charla previa al turno. ¿Qué haces?',
    [
      'Lo dejo operar igual',
      'Aviso al supervisor para que lo evalúe antes de operar',
      'Me burlo de él',
    ],
    1,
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
    ['Buen humor y mucha energía', 'Mejor memoria', 'Irritabilidad y dificultad para concentrarse'],
    2,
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
      'Sentirte alerta y descansado',
      'No recordar lo que hiciste hace unos minutos',
      'Bostezar seguido',
      'Mirar fijo sin enfocar',
    ],
    [1, 2, 3],
    'Ante cualquiera de estas señales, se detiene la tarea de riesgo y se avisa.',
  ),
  unica(
    'media',
    '¿En qué horario de la tarde suele bajar la atención?',
    [
      'A media mañana',
      'Al empezar el turno de día',
      'Después del almuerzo, a primeras horas de la tarde',
    ],
    2,
    'El reloj interno tiene una baja natural de alerta en la tarde, que se suma al efecto de una comida pesada.',
  ),
  unica(
    'dificil',
    '¿Por qué es peligroso que un operador crea que puede «aguantar» el sueño?',
    [
      'Porque así trabaja más rápido',
      'No es peligroso si tiene experiencia',
      'Porque los microsueños aparecen sin aviso, aunque la persona se esfuerce',
    ],
    2,
    'Nadie controla el microsueño. La experiencia no protege contra la falta de sueño.',
  ),
  // Higiene del sueño
  unica(
    'facil',
    '¿Qué ayuda a conciliar el sueño?',
    [
      'Usar el celular en la cama',
      'Acostarse y levantarse a la misma hora',
      'Tomar café antes de dormir',
    ],
    1,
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
      'Porque da más energía para dormir',
      'Porque la digestión dificulta el sueño',
      'Porque así se duerme más profundo',
    ],
    1,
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
      'Las ganas de dormir de noche',
      'Un tipo de insomnio',
      'La torpeza y desorientación al despertar de un sueño largo y profundo',
    ],
    2,
    'Por eso la siesta en el trabajo se mantiene corta: así no se entra en sueño profundo.',
  ),
  unica(
    'dificil',
    '¿Qué tratamiento suele indicar el médico para la apnea obstructiva del sueño?',
    [
      'Tomar más café',
      'Dormir menos horas',
      'Un equipo de presión positiva (CPAP) para dormir, entre otras medidas',
    ],
    2,
    'La apnea no tratada causa somnolencia de día. Con tratamiento, el trabajador recupera un sueño reparador.',
  ),
  // Descansos programados
  unica(
    'facil',
    '¿Qué haces en un descanso programado durante un viaje largo?',
    [
      'Sigo manejando para llegar antes',
      'Me quedo en la cabina con el motor encendido mirando el celular',
      'Me detengo, bajo del vehículo, camino y me hidrato',
    ],
    2,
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
      'Porque está prohibido dormir',
      'Porque no sirve de nada',
      'Porque una siesta más larga puede causar torpeza al despertar',
    ],
    2,
    'Una siesta corta recupera la alerta sin entrar en sueño profundo.',
  ),
  unica(
    'media',
    '¿Quién programa los descansos en los turnos?',
    ['Cada trabajador cuando quiera', 'La empresa, según su plan de gestión de la fatiga', 'Nadie'],
    1,
    'El plan organiza turnos y pausas; el trabajador los cumple y reporta si no descansó bien.',
  ),
  multiple(
    'dificil',
    '¿Qué ayuda a organizar los turnos para reducir la fatiga? Marca todas las correctas.',
    [
      'Rotar los turnos en el sentido mañana, tarde y noche',
      'Programar las tareas más críticas al final de un turno nocturno largo',
      'Dar descanso suficiente entre turnos',
      'Evitar jornadas demasiado largas seguidas',
    ],
    [0, 2, 3],
    'Las tareas críticas no se programan al final de un turno nocturno, cuando la fatiga es mayor.',
  ),
  unica(
    'dificil',
    '¿Por qué los primeros turnos de noche son los de mayor riesgo de somnolencia?',
    [
      'Porque hay menos trabajo',
      'Porque el cuerpo aún no se adapta y viene con el reloj interno de día',
      'Porque se duerme mejor de día',
    ],
    1,
    'Al cambiar de turno se cuida aún más el descanso y se vigilan las señales de somnolencia.',
  ),
  // Reporte de fatiga
  unica(
    'facil',
    '¿Qué haces si no dormiste bien antes de un turno en el que operas un equipo?',
    [
      'Lo oculto para no tener problemas',
      'Lo informo a mi supervisor antes de empezar',
      'Tomo varias bebidas energizantes',
    ],
    1,
    'Reportarlo permite asignarte otra tarea o tomar medidas antes de que ocurra un accidente.',
  ),
  unica(
    'facil',
    '¿Por qué es importante que el reporte de fatiga no tenga represalias?',
    [
      'Para que todos descansen en el turno',
      'Para que los trabajadores reporten sin miedo y se eviten accidentes',
      'No es importante',
    ],
    1,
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
      'No digo nada porque es un medicamento',
      'Lo informo antes de operar o conducir',
      'Tomo café para compensar',
    ],
    1,
    'Muchos antialérgicos causan somnolencia. El médico ocupacional indica si puedes operar.',
  ),
  multiple(
    'dificil',
    '¿Qué medidas puede tomar el supervisor ante un trabajador fatigado? Marca todas las correctas.',
    [
      'Pedirle que conduzca de regreso sin descanso',
      'Asignarle una tarea sin riesgo crítico',
      'Darle un descanso antes de continuar',
      'Derivarlo al médico ocupacional si hace falta',
    ],
    [1, 2, 3],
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
