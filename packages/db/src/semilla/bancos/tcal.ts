// TCAL · Procedimiento de Trabajos en Caliente: 40 preguntas que amplían el banco de 20 a 60
// (T-104, #498). Fuentes: D.S. 024-2016-EM (PETAR para trabajos en caliente), Ley 29783, NFPA 51B
// y buenas prácticas de soldadura y oxicorte. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Procedimiento de trabajos en caliente
  unica(
    'facil',
    '¿Qué tienen en común soldar, esmerilar y calentar con soplete?',
    [
      'Se hacen solo de noche',
      'Producen llama, chispas o calor capaz de encender materiales',
      'No requieren ningún control',
    ],
    1,
    'Por eso son trabajos en caliente y se controlan con el procedimiento y el permiso.',
  ),
  unica(
    'media',
    '¿Por qué el oxicorte es especialmente riesgoso para iniciar un incendio?',
    [
      'Porque lanza escoria fundida que puede rodar o caer lejos del punto de corte',
      'Porque no produce calor',
      'Porque solo se usa en exteriores',
    ],
    0,
    'La escoria y las chispas del corte pueden llegar a varios metros y a otros niveles.',
  ),
  vf(
    'facil',
    'Un trabajo en caliente fuera del taller requiere permiso escrito.',
    true,
    'Fuera de un área designada para soldar, el trabajo en caliente se autoriza con un PETAR.',
  ),
  unica(
    'facil',
    '¿Qué es lo primero que se pregunta antes de planificar un trabajo en caliente?',
    [
      'Qué color de careta usar',
      'Si la tarea puede hacerse sin calor, por ejemplo con un corte en frío o una unión con pernos',
      'A qué hora termina el turno',
    ],
    1,
    'Eliminar el trabajo en caliente es el mejor control. Si no se puede, se aplica el permiso y sus controles.',
  ),
  unica(
    'media',
    '¿Por qué es mejor llevar la pieza al taller de soldadura cuando es posible?',
    [
      'Porque el taller ya tiene los controles contra incendios y ventilación preparados',
      'Porque el taller es más bonito',
      'Porque en el taller no se necesita EPP',
    ],
    0,
    'Trabajar en un área designada reduce el riesgo de incendio frente a hacerlo en un área operativa.',
  ),
  multiple(
    'media',
    '¿Qué peligros tiene un trabajo en caliente? Marca todas las correctas.',
    ['Incendio o explosión', 'Hipotermia', 'Quemaduras', 'Humos y gases tóxicos'],
    [0, 2, 3],
    'Además, la radiación del arco daña los ojos y la piel.',
  ),
  unica(
    'dificil',
    '¿Por qué se mide la atmósfera antes de un trabajo en caliente en un área con inflamables?',
    [
      'Para medir la temperatura del sol',
      'Para confirmar que no hay gases o vapores inflamables que una chispa pueda encender',
      'Para saber cuántas personas hay',
    ],
    1,
    'Con presencia de gases inflamables, el trabajo no se autoriza hasta eliminarlos.',
  ),
  // Antes de empezar
  unica(
    'facil',
    '¿Qué haces con las aberturas del piso cerca de la soldadura?',
    [
      'Las cubro para que las chispas no caigan al nivel de abajo',
      'Las dejo abiertas para ventilar',
      'Echo las chispas por ahí',
    ],
    0,
    'Las chispas viajan lejos y caen por aberturas, grietas y ductos.',
  ),
  unica(
    'facil',
    '¿Cómo buscas fugas en las mangueras del equipo de oxicorte?',
    ['Con un encendedor', 'Con agua jabonosa', 'Oliendo de cerca'],
    1,
    'Las burbujas muestran la fuga. Nunca se busca una fuga con llama.',
  ),
  vf(
    'facil',
    'Una manguera de oxicorte con cortes o quemaduras se puede seguir usando si se le pone cinta.',
    false,
    'Una manguera dañada se reemplaza: la cinta no garantiza que no haya fugas.',
  ),
  unica(
    'facil',
    '¿Cómo se abre la válvula de un cilindro de gas?',
    ['De golpe', 'Lentamente', 'Con un martillo'],
    1,
    'Abrir de golpe somete al regulador a un golpe de presión que puede dañarlo.',
  ),
  unica(
    'facil',
    '¿Qué protege a las personas cercanas de la luz del arco de soldadura?',
    ['Una cinta amarilla', 'Nada: la luz no daña', 'Biombos o cortinas de soldadura'],
    2,
    'La radiación del arco puede dañar los ojos de quienes pasan cerca, no solo los del soldador.',
  ),
  unica(
    'media',
    '¿Qué haces con un muro o tabique metálico antes de soldar sobre él?',
    [
      'Reviso y protejo el otro lado, porque el calor pasa por conducción',
      'Nada, el otro lado no importa',
      'Lo mojo con aceite',
    ],
    0,
    'El calor atraviesa el metal y puede encender materiales al otro lado del muro.',
  ),
  unica(
    'media',
    '¿Cómo se ventila un área donde se suelda?',
    [
      'Con extracción localizada cerca del punto de soldadura o ventilación forzada',
      'Cerrando puertas y ventanas',
      'Con un ventilador apuntando a los cilindros',
    ],
    0,
    'Los humos de soldadura contienen metales y gases dañinos. Se extraen cerca de la fuente.',
  ),
  multiple(
    'media',
    '¿Qué EPP usa el soldador? Marca todas las correctas.',
    [
      'Ropa de material sintético',
      'Careta con filtro adecuado',
      'Guantes y mandil de cuero',
      'Escarpines o polainas',
    ],
    [1, 2, 3],
    'La ropa sintética se derrite con el calor y se pega a la piel.',
  ),
  vf(
    'media',
    'Los cilindros vacíos se marcan como vacíos y se guardan con la tapa puesta.',
    true,
    'Siempre queda algo de gas. Marcarlos evita confusiones al conectar.',
  ),
  unica(
    'media',
    '¿Dónde se coloca la pinza de masa al soldar con arco?',
    [
      'En cualquier estructura de la planta',
      'Lo más cerca posible del punto de soldadura',
      'En una tubería de gas',
    ],
    1,
    'Si la masa está lejos, la corriente puede buscar otros caminos y causar chispas o daños.',
  ),
  unica(
    'dificil',
    '¿Qué presión no debe superar el acetileno en la línea de trabajo?',
    ['15 psi (aproximadamente 1 bar)', '100 psi', '500 psi'],
    0,
    'Por encima de 15 psi el acetileno se vuelve inestable y puede descomponerse de forma explosiva.',
  ),
  unica(
    'dificil',
    '¿Cómo se almacenan los cilindros de oxígeno respecto de los de gas combustible?',
    [
      'Juntos y amarrados entre sí',
      'Separados por una distancia segura o por una barrera resistente al fuego',
      'Acostados uno sobre otro',
    ],
    1,
    'El oxígeno aviva cualquier fuego. La separación evita que un incendio involucre a ambos.',
  ),
  unica(
    'dificil',
    '¿Qué riesgo tiene soldar o cortar piezas galvanizadas?',
    [
      'Ninguno especial',
      'Los humos de zinc pueden causar la fiebre de humos metálicos',
      'Que la pieza se oxide',
    ],
    1,
    'La fiebre de humos metálicos causa síntomas como de gripe. Se controla con extracción y protección respiratoria.',
  ),
  multiple(
    'dificil',
    '¿Qué se verifica en el equipo de oxicorte antes de usarlo? Marca todas las correctas.',
    [
      'Que los reguladores y manómetros funcionen',
      'Que tenga las válvulas antirretorno y los arrestallamas',
      'Que las conexiones tengan grasa para sellar',
      'Que las mangueras estén en buen estado',
    ],
    [0, 1, 3],
    'La grasa en contacto con oxígeno puede inflamarse de forma violenta.',
  ),
  // Vigía de fuego
  unica(
    'facil',
    '¿Qué tiene a la mano el vigía de fuego?',
    [
      'Su celular para distraerse',
      'Las herramientas del soldador',
      'Un extintor adecuado y un medio para dar la alarma',
    ],
    2,
    'El vigía actúa de inmediato ante una chispa o un fuego pequeño, y da la alarma.',
  ),
  unica(
    'facil',
    '¿Puede el vigía de fuego hacer otra tarea mientras vigila?',
    ['Sí, si es una tarea rápida', 'No, se dedica solo a vigilar', 'Sí, puede soldar también'],
    1,
    'Si el vigía se distrae, un fuego pequeño puede crecer sin que nadie lo vea.',
  ),
  vf(
    'facil',
    'El vigía de fuego puede detener el trabajo si ve una condición peligrosa.',
    true,
    'El vigía tiene autoridad para detener el trabajo en caliente ante cualquier riesgo de incendio.',
  ),
  unica(
    'facil',
    '¿Qué capacitación necesita el vigía de fuego?',
    ['Uso de extintores y cómo dar la alarma', 'Solo cómo soldar', 'Ninguna'],
    0,
    'El vigía debe saber usar el extintor y conocer el procedimiento de emergencia del área.',
  ),
  unica(
    'facil',
    'Una chispa cae sobre un trapo y empieza a humear. ¿Qué hace el vigía?',
    [
      'Detiene el trabajo y apaga el inicio de fuego con el extintor',
      'Espera a ver si se apaga solo',
      'Sigue mirando la soldadura',
    ],
    0,
    'Los fuegos se controlan mejor cuando empiezan. Luego se revisa por qué había un trapo en el área.',
  ),
  unica(
    'media',
    '¿Qué revisa el vigía después de terminar la soldadura?',
    [
      'Solo que el soldador se fue',
      'Nada: su trabajo terminó',
      'El área y los niveles de abajo y alrededor, buscando brasas o humo',
    ],
    2,
    'Las brasas pueden encender un fuego horas después. El vigía se queda el tiempo que fija el procedimiento.',
  ),
  unica(
    'media',
    '¿Desde dónde vigila el vigía cuando las chispas caen a otro nivel?',
    [
      'Desde la oficina',
      'Se coloca un vigía adicional en el nivel donde caen las chispas',
      'Nadie vigila el otro nivel',
    ],
    1,
    'Si las chispas pueden llegar a otro nivel o al otro lado de un muro, se vigila también ahí.',
  ),
  vf(
    'media',
    'El vigía de fuego puede ser el mismo soldador para ahorrar personal.',
    false,
    'El soldador mira su trabajo a través del filtro y no ve lo que ocurre alrededor.',
  ),
  multiple(
    'media',
    '¿Qué hace el vigía de fuego durante el trabajo? Marca todas las correctas.',
    [
      'Observa dónde caen las chispas',
      'Mantiene el extintor listo',
      'Da la alarma si el fuego no se controla',
      'Se retira a almorzar a mitad de la tarea',
    ],
    [0, 1, 2],
    'El vigía no deja su puesto mientras dure el trabajo y el tiempo de vigilancia posterior.',
  ),
  unica(
    'media',
    'Cambia el viento y las chispas van hacia unos tambores. ¿Qué hace el vigía?',
    [
      'Detiene el trabajo hasta proteger o retirar los tambores',
      'Deja seguir porque están tapados',
      'Mueve los tambores con la soldadura encendida',
    ],
    0,
    'Si cambian las condiciones, se detiene la tarea y se revisan los controles del permiso.',
  ),
  unica(
    'dificil',
    '¿Por qué el vigía se queda vigilando un tiempo después de terminado el trabajo?',
    [
      'Porque así lo pagan más',
      'Para guardar las herramientas',
      'Porque los materiales pueden arder sin llama y encenderse después',
    ],
    2,
    'Un material puede quedar ardiendo sin llama dentro de una grieta o un aislamiento y encenderse más tarde.',
  ),
  // Cierre y emergencia
  unica(
    'facil',
    '¿Qué haces al terminar el trabajo en caliente?',
    [
      'Cierro las válvulas, enrollo las mangueras y dejo el área ordenada',
      'Dejo todo armado para mañana',
      'Me voy sin avisar',
    ],
    0,
    'Cerrar las válvulas evita fugas, y el orden evita tropiezos y daños en las mangueras.',
  ),
  unica(
    'dificil',
    '¿Qué haces si se incendia una manguera de oxicorte?',
    [
      'Jalo la manguera',
      'La piso para apagarla',
      'Cierro las válvulas de los cilindros si es seguro y doy la alarma',
    ],
    2,
    'Cortar el suministro de gas detiene el fuego. Luego se usa el extintor si hace falta.',
  ),
  vf(
    'media',
    'El permiso de trabajo en caliente se cierra después de verificar que el área quedó segura.',
    true,
    'El cierre confirma que no quedan brasas, equipos encendidos ni materiales en riesgo.',
  ),
  unica(
    'media',
    '¿Qué es un retroceso de llama en el oxicorte?',
    [
      'Cuando la llama se apaga por el viento',
      'Cuando la llama regresa por la manguera hacia el equipo',
      'Cuando el soldador retrocede',
    ],
    1,
    'Las válvulas antirretorno y los arrestallamas detienen el retroceso y evitan que llegue al cilindro.',
  ),
  multiple(
    'dificil',
    '¿Qué se revisa antes de cerrar el permiso de trabajo en caliente? Marca todas las correctas.',
    [
      'Que no queden brasas ni puntos calientes',
      'Que los equipos estén apagados y los cilindros cerrados',
      'Que el soldador se haya retirado antes de la revisión',
      'Que el vigía haya cumplido su tiempo de vigilancia',
    ],
    [0, 1, 3],
    'El cierre se hace con quienes ejecutaron el trabajo, para revisar juntos el área.',
  ),
  unica(
    'dificil',
    '¿Qué daño causa mirar el arco de soldadura sin protección?',
    [
      'Mejora la visión nocturna',
      'Ninguno si es por pocos segundos',
      'Una inflamación dolorosa de la córnea, conocida como «ojo de arco»',
    ],
    2,
    'Incluso una exposición breve puede causar dolor y sensación de arena en los ojos horas después.',
  ),
  unica(
    'dificil',
    '¿Por qué no se dirige oxígeno a la ropa o al cuerpo para refrescarse?',
    [
      'Porque la ropa impregnada de oxígeno arde con mucha facilidad ante una chispa',
      'Porque el oxígeno ensucia la ropa',
      'Porque se gasta el cilindro',
    ],
    0,
    'El oxígeno nunca se usa para ventilar, limpiar ropa ni accionar herramientas neumáticas.',
  ),
  vf(
    'dificil',
    'Antes de soldar un recipiente que tuvo un producto inflamable, se limpia y se verifica que no queden vapores.',
    true,
    'Los restos de vapores pueden explotar con el calor. La limpieza y la medición se hacen según el procedimiento.',
  ),
];
