// ALT · Trabajos en altura: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: Norma G.050 «Seguridad durante la construcción», D.S. 024-2016-EM y Ley 29783.
// Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Riesgos del trabajo en altura
  unica(
    'facil',
    '¿Cuál es el principal riesgo de un trabajo en altura?',
    ['La caída de la persona a un nivel inferior', 'El ruido', 'La fatiga visual'],
    0,
    'Las caídas desde altura están entre las principales causas de accidentes graves y mortales en construcción.',
  ),
  unica(
    'facil',
    '¿Qué se hace con una abertura en el piso de una obra?',
    [
      'Se cubre con una tapa resistente y fija, o se protege con barandas',
      'Se deja abierta y se avisa de palabra',
      'Se tapa con un cartón',
    ],
    0,
    'Las aberturas se cubren con tapas que soporten el peso y no se muevan, o se cercan con barandas y se señalizan.',
  ),
  vf(
    'facil',
    'La caída de objetos también es un riesgo del trabajo en altura.',
    true,
    'Una herramienta que cae puede herir a quien está abajo. Se amarran las herramientas y se delimita el área.',
  ),
  unica(
    'facil',
    '¿Qué protege los bordes de una losa sin muros?',
    ['Barandas con travesaño intermedio y rodapié', 'Una cinta de embalaje', 'Un letrero pequeño'],
    0,
    'La baranda con travesaño superior, intermedio y rodapié evita la caída de personas y de objetos.',
  ),
  unica(
    'facil',
    '¿Qué haces si sientes mareo trabajando en altura?',
    [
      'Me aseguro, detengo la tarea y aviso para bajar con apoyo',
      'Sigo trabajando más rápido para terminar',
      'Me desengancho para descansar',
    ],
    0,
    'El mareo puede causar una caída. Mantente anclado y pide ayuda para bajar.',
  ),
  unica(
    'media',
    '¿Por qué se exige aptitud médica para trabajar en altura?',
    [
      'Porque condiciones como el vértigo o la epilepsia aumentan el riesgo de caída',
      'Porque así se cobra un bono',
      'Porque lo pide el proveedor del arnés',
    ],
    0,
    'El examen médico descarta condiciones que pongan en riesgo al trabajador en altura.',
  ),
  vf(
    'media',
    'Un techo de calamina o de material frágil soporta el peso de una persona si se camina con cuidado.',
    false,
    'Las superficies frágiles se rompen. Se usan pasarelas o plataformas y el trabajador va anclado.',
  ),
  multiple(
    'media',
    '¿Qué controles reducen el riesgo de caída de objetos? Marca todas las correctas.',
    [
      'Amarrar las herramientas',
      'Colocar rodapiés en las plataformas',
      'Delimitar el área de abajo',
      'Lanzar los materiales desde arriba',
    ],
    [0, 1, 2],
    'Lanzar materiales es un acto inseguro. Se bajan con sogas, baldes o equipos de izaje.',
  ),
  unica(
    'dificil',
    '¿Qué se prefiere en la jerarquía de controles para trabajos en altura?',
    [
      'Hacer el trabajo desde el nivel del suelo, si es posible',
      'Usar solo el arnés',
      'Trabajar con más velocidad para estar menos tiempo arriba',
    ],
    0,
    'Lo primero es eliminar la exposición. Si no se puede, se usan protecciones colectivas (barandas, redes) y luego el sistema personal.',
  ),
  // Sistema de protección contra caídas
  unica(
    'facil',
    '¿Qué arnés se usa para detener una caída?',
    ['Arnés de cuerpo completo', 'Cinturón de cuero', 'Faja lumbar'],
    0,
    'El arnés de cuerpo completo reparte la fuerza de la caída en muslos, pelvis, pecho y hombros.',
  ),
  unica(
    'facil',
    '¿Cuáles son los componentes básicos de un sistema de detención de caídas?',
    [
      'Anclaje, arnés de cuerpo completo y conector (línea de vida)',
      'Casco, lentes y guantes',
      'Escalera, andamio y soga',
    ],
    0,
    'El sistema funciona solo si sus tres partes están completas y compatibles; además se planifica el rescate.',
  ),
  vf(
    'facil',
    'Puedes anclarte a una tubería o a una baranda cualquiera si se ve firme.',
    false,
    'Solo se usan puntos de anclaje diseñados o evaluados para resistir la caída. Una tubería puede romperse.',
  ),
  unica(
    'facil',
    '¿Qué es el «100 % amarrado»?',
    [
      'Estar siempre conectado a un anclaje, incluso al desplazarse',
      'Amarrar solo el casco',
      'Engancharse solo al llegar al punto de trabajo',
    ],
    0,
    'Con una línea de doble gancho, siempre hay un gancho conectado mientras se cambia el otro.',
  ),
  unica(
    'media',
    '¿Dónde debe estar el punto de anclaje respecto del trabajador?',
    [
      'Por encima del anillo D dorsal, en lo posible',
      'A la altura de los pies',
      'Debajo de la plataforma',
    ],
    0,
    'Un anclaje alto reduce la distancia de caída libre y la fuerza sobre el cuerpo.',
  ),
  unica(
    'media',
    '¿Cómo deben ser los ganchos y mosquetones del sistema?',
    [
      'Con seguro de cierre automático (doble seguro)',
      'Sin seguro, para engancharse más rápido',
      'De alambre doblado',
    ],
    0,
    'El seguro de cierre automático evita que el conector se abra solo durante el trabajo o la caída.',
  ),
  unica(
    'media',
    '¿Qué diferencia hay entre una línea de posicionamiento y una de detención?',
    [
      'La de posicionamiento sostiene al trabajador mientras trabaja; la de detención detiene una caída',
      'Son iguales',
      'La de posicionamiento se usa solo en el suelo',
    ],
    0,
    'La línea de posicionamiento no reemplaza al sistema de detención: se usan juntos cuando la tarea lo exige.',
  ),
  unica(
    'media',
    '¿Para qué sirve un bloque retráctil?',
    [
      'Para detener la caída en poca distancia, porque se traba como un cinturón de auto',
      'Para subir materiales',
      'Para medir la altura',
    ],
    0,
    'El bloque retráctil se extiende y recoge con el movimiento y se bloquea ante una caída.',
  ),
  multiple(
    'media',
    '¿Cómo se ajusta bien el arnés? Marca todas las correctas.',
    [
      'Con las correas de las piernas ajustadas',
      'Con el anillo D dorsal entre los omóplatos',
      'Sin correas torcidas',
      'Con las correas sueltas para estar cómodo',
    ],
    [0, 1, 2],
    'Un arnés suelto puede hacer que la persona se deslice o se lesione al detener la caída.',
  ),
  vf(
    'media',
    'Una línea de vida horizontal puede instalarla cualquier trabajador con una soga.',
    false,
    'La línea de vida horizontal la diseña e instala personal competente, con la resistencia que exige el sistema.',
  ),
  multiple(
    'dificil',
    '¿Qué se considera para calcular la distancia libre de caída? Marca todas las correctas.',
    [
      'La longitud de la línea de conexión',
      'La apertura del absorbedor de impacto',
      'La estatura del trabajador y un margen de seguridad',
      'El color del arnés',
    ],
    [0, 1, 2],
    'Si la distancia libre no alcanza, el trabajador golpea el nivel inferior aunque el sistema funcione.',
  ),
  unica(
    'dificil',
    '¿Qué es un sistema de restricción de caídas?',
    [
      'Un sistema que impide que el trabajador llegue al borde desde donde podría caer',
      'Un sistema que detiene la caída cuando ya ocurrió',
      'Una red bajo la plataforma',
    ],
    0,
    'La restricción evita la caída; la detención la frena cuando ya ocurrió. La restricción es preferible.',
  ),
  // Escaleras y andamios
  unica(
    'facil',
    '¿Cuántas personas pueden subir a la vez por una escalera portátil?',
    ['Una', 'Dos', 'Las que quepan'],
    0,
    'La escalera portátil soporta una persona a la vez; dos personas la desestabilizan.',
  ),
  unica(
    'facil',
    '¿Cómo subes por una escalera?',
    [
      'De frente a la escalera y con las manos libres',
      'De espaldas a la escalera',
      'Cargando la caja de herramientas en una mano',
    ],
    0,
    'Se sube de frente y con las manos libres para mantener tres puntos de apoyo. Las herramientas se suben con soga o en un cinturón portaherramientas.',
  ),
  vf(
    'facil',
    'Una escalera metálica es adecuada para trabajos cerca de líneas eléctricas.',
    false,
    'El metal conduce la electricidad. Cerca de energía eléctrica se usan escaleras de fibra de vidrio.',
  ),
  unica(
    'facil',
    '¿Qué indica una tarjeta roja en un andamio?',
    ['Que no se debe usar', 'Que está listo para usar', 'Que es de otra empresa'],
    0,
    'La tarjeta roja indica que el andamio no está apto. Solo se usa con la tarjeta de liberación vigente.',
  ),
  unica(
    'facil',
    '¿Qué haces con una escalera con un peldaño roto?',
    [
      'La retiro de uso, la señalizo y la reporto',
      'La uso saltando el peldaño',
      'La reparo con alambre',
    ],
    0,
    'Una escalera dañada se retira de servicio para que nadie la use.',
  ),
  unica(
    'media',
    'Al usar una escalera de tijera, ¿qué es correcto?',
    [
      'Abrirla por completo con los seguros trabados',
      'Usarla cerrada y apoyada en la pared',
      'Pararse en el último peldaño',
    ],
    0,
    'La escalera de tijera se usa abierta y trabada. No se usan los últimos peldaños ni la parte superior.',
  ),
  unica(
    'media',
    '¿Cuánto debe sobresalir una escalera de mano por encima del punto de apoyo superior?',
    ['Aproximadamente 1 metro', 'Nada', '5 metros'],
    0,
    'La G.050 pide que la escalera sobresalga cerca de un metro, para tener dónde sujetarse al subir y bajar.',
  ),
  unica(
    'media',
    '¿Quién arma y modifica un andamio?',
    [
      'Personal capacitado, bajo la supervisión de una persona competente',
      'Cualquier trabajador que lo necesite',
      'El proveedor de pintura',
    ],
    0,
    'Un andamio mal armado puede colapsar. Lo arma personal capacitado y se inspecciona antes de liberarlo.',
  ),
  vf(
    'media',
    'Se puede mover un andamio con ruedas mientras hay personas sobre él.',
    false,
    'El andamio se mueve sin personas encima y, antes de subir, se bloquean las ruedas.',
  ),
  unica(
    'media',
    '¿Cómo se sube a la plataforma de un andamio?',
    [
      'Por la escalera de acceso del andamio',
      'Trepando por las crucetas',
      'Saltando desde otra estructura',
    ],
    0,
    'Las crucetas no son escaleras. Se usa el acceso diseñado para subir.',
  ),
  multiple(
    'dificil',
    '¿Qué revisas antes de usar una escalera portátil? Marca todas las correctas.',
    [
      'Que los peldaños estén completos y sin grasa',
      'Que las zapatas antideslizantes estén en buen estado',
      'Que los largueros no estén rajados ni doblados',
      'Que sea más corta de lo necesario',
    ],
    [0, 1, 2],
    'Una escalera corta obliga a estirarse o a pararse en los últimos peldaños. Se elige la longitud adecuada.',
  ),
  // Permiso de trabajo y rescate
  unica(
    'facil',
    '¿Quién firma el permiso de trabajo en altura?',
    [
      'Los trabajadores que harán la tarea y el supervisor que la autoriza',
      'Solo el almacenero',
      'Nadie: basta con avisar',
    ],
    0,
    'El permiso lo firman los ejecutantes y el supervisor, después de verificar los controles en el lugar.',
  ),
  unica(
    'facil',
    '¿Dónde debe estar el permiso de trabajo en altura durante la tarea?',
    ['En el lugar del trabajo, visible', 'En la oficina central', 'En la casa del supervisor'],
    0,
    'El permiso se mantiene en el lugar para que cualquiera verifique que la tarea está autorizada.',
  ),
  vf(
    'facil',
    'Si el trabajo en altura dura varios días, el permiso se revisa y renueva según el procedimiento.',
    true,
    'El permiso es para una tarea, un lugar y un tiempo definidos. Si algo cambia, se vuelve a evaluar.',
  ),
  unica(
    'media',
    'Un compañero quedó colgado del arnés tras una caída. ¿Qué se hace?',
    [
      'Activar el plan de rescate de inmediato para bajarlo lo antes posible',
      'Esperar a que se recupere solo',
      'Cortar la línea de vida',
    ],
    0,
    'Quedar suspendido puede causar trauma por suspensión en pocos minutos. El rescate debe ser rápido y planificado.',
  ),
  unica(
    'media',
    'Mientras espera el rescate, ¿qué puede hacer el trabajador suspendido?',
    [
      'Mover las piernas o apoyarlas en las cintas de alivio del arnés',
      'Quedarse inmóvil con las piernas colgando',
      'Soltarse del arnés',
    ],
    0,
    'Mover las piernas o apoyarlas ayuda a que la sangre circule y retrasa el trauma por suspensión.',
  ),
  unica(
    'dificil',
    '¿Qué debe tener un plan de rescate para trabajos en altura?',
    [
      'Personal entrenado, equipos de rescate disponibles y un método definido para cada lugar',
      'Solo el número de los bomberos',
      'Una soga cualquiera',
    ],
    0,
    'Esperar a ayuda externa puede tardar demasiado. El rescate se planifica antes de empezar y con equipos en el lugar.',
  ),
  vf(
    'dificil',
    'Después de rescatar a una persona suspendida, se le debe dar atención médica aunque diga que se siente bien.',
    true,
    'La suspensión puede causar complicaciones circulatorias después del rescate. Siempre se evalúa en el servicio médico.',
  ),
  unica(
    'dificil',
    'Empieza a llover fuerte durante un trabajo en altura al aire libre. ¿Qué se hace?',
    [
      'Se suspende el trabajo y se reevalúan las condiciones antes de continuar',
      'Se sigue para terminar antes',
      'Se quitan los guantes para tener mejor agarre',
    ],
    0,
    'La lluvia hace resbaladizas las superficies y puede aumentar el riesgo eléctrico. El permiso se revisa antes de reanudar.',
  ),
];
