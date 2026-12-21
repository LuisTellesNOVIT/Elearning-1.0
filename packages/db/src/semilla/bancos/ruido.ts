// RUIDO · Protección auditiva y ruido: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: R.M. 375-2008-TR (límites de ruido por tiempo de exposición), D.S. 024-2016-EM, Ley 29783
// y NTP 399.010-1 (señales de obligación). Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // ¿Qué es el ruido ocupacional?
  unica(
    'facil',
    '¿Qué es el ruido ocupacional?',
    [
      'Un sonido del trabajo que, por su nivel y duración, puede dañar la audición',
      'Cualquier conversación en la oficina',
      'La música que escuchas en casa',
    ],
    0,
    'El daño depende del nivel del ruido y del tiempo que pasas expuesto.',
  ),
  unica(
    'facil',
    '¿Qué daño causa el ruido excesivo al oído con el tiempo?',
    ['Una mejor audición', 'Ninguno, el oído se acostumbra', 'Una pérdida auditiva permanente'],
    2,
    'El oído no se acostumbra: lo que pasa es que va perdiendo audición poco a poco.',
  ),
  vf(
    'facil',
    'La pérdida auditiva por ruido suele avanzar sin dolor y sin que la persona lo note al principio.',
    true,
    'Por eso es importante protegerse aunque el ruido no moleste y controlarse con audiometrías.',
  ),
  unica(
    'facil',
    '¿Qué sientes a menudo después de una jornada con mucho ruido sin protección?',
    ['Zumbido o sensación de oídos tapados', 'Mejor audición', 'Picazón en las manos'],
    0,
    'Son señales de que el oído sufrió un daño. Si se repite, el daño se vuelve permanente.',
  ),
  unica(
    'dificil',
    '¿Qué es el cambio temporal del umbral auditivo?',
    [
      'Una baja pasajera de la audición después de una exposición a ruido, que avisa del riesgo de daño permanente',
      'Una mejora de la audición con los años',
      'Un tipo de protector auditivo',
    ],
    0,
    'Si la exposición se repite sin protección, la baja deja de ser pasajera y la pérdida se vuelve permanente.',
  ),
  multiple(
    'media',
    '¿Cuáles son fuentes comunes de ruido en el trabajo? Marca todas las correctas.',
    ['Compresoras', 'Un archivador cerrado', 'Esmeriles y amoladoras', 'Martillos neumáticos'],
    [0, 2, 3],
    'Las máquinas que golpean, cortan o comprimen aire suelen superar los 85 dB.',
  ),
  unica(
    'dificil',
    '¿Qué es un agente ototóxico?',
    [
      'Un tipo de tapón auditivo',
      'Una sustancia, como algunos solventes, que puede dañar el oído y sumarse al efecto del ruido',
      'Un sonido muy agudo',
    ],
    1,
    'La exposición a ciertos solventes o metales junto con el ruido aumenta el riesgo de pérdida auditiva.',
  ),
  // Medición y límites (85 dB)
  unica(
    'facil',
    '¿Qué equipo mide el ruido que recibe un trabajador durante toda su jornada?',
    ['El termómetro', 'El multímetro', 'El dosímetro de ruido'],
    2,
    'El dosímetro se lleva puesto y registra la dosis de ruido de la jornada.',
  ),
  unica(
    'facil',
    '¿Qué señal indica que en una zona es obligatorio usar protección auditiva?',
    [
      'Un círculo azul con un pictograma de orejeras',
      'Un triángulo amarillo con un rayo',
      'Un rectángulo verde con una flecha',
    ],
    0,
    'Las señales azules indican obligación. Al pasar esa señal, se usa la protección.',
  ),
  vf(
    'facil',
    'Si el ruido no te molesta, no necesitas protección auditiva en una zona señalizada.',
    false,
    'La molestia no mide el daño. La señal indica que el nivel medido exige protección.',
  ),
  unica(
    'media',
    'Según la R.M. 375-2008-TR, ¿cuánto tiempo puedes estar expuesto a 91 dB(A) sin protección?',
    ['2 horas', '8 horas', '24 horas'],
    0,
    'Por cada 3 dB más, el tiempo permitido se reduce a la mitad: 85 dB, 8 h; 88 dB, 4 h; 91 dB, 2 h.',
  ),
  unica(
    'media',
    '¿Qué pasa con la energía del sonido cuando el nivel sube 3 dB?',
    ['Se duplica', 'Baja a la mitad', 'No cambia'],
    0,
    'La escala de decibeles es logarítmica: 3 dB más es el doble de energía sonora.',
  ),
  unica(
    'media',
    '¿Quién hace la medición de ruido en el área de trabajo?',
    [
      'Personal competente con equipos calibrados, como parte del monitoreo de agentes físicos',
      'Cualquier trabajador con una aplicación del celular',
      'El vigilante',
    ],
    0,
    'El monitoreo de agentes físicos se registra y sus resultados se usan para definir los controles.',
  ),
  vf(
    'media',
    'Dos máquinas de 85 dB funcionando juntas producen 170 dB.',
    false,
    'Los decibeles no se suman como números comunes: dos fuentes iguales de 85 dB producen cerca de 88 dB.',
  ),
  unica(
    'dificil',
    'Según la R.M. 375-2008-TR, ¿cuánto tiempo se permite a 94 dB(A)?',
    ['1 hora', '4 horas', '8 horas'],
    0,
    'Con la regla de los 3 dB: 85 dB, 8 h; 88 dB, 4 h; 91 dB, 2 h; 94 dB, 1 h.',
  ),
  unica(
    'dificil',
    '¿Qué indica un resultado del dosímetro del 200 %?',
    [
      'Que el ruido fue la mitad del límite',
      'Que el equipo está fallando',
      'Que el trabajador recibió el doble de la dosis de ruido permitida',
    ],
    2,
    'El 100 % es la dosis máxima permitida en la jornada. Más del 100 % exige controles adicionales.',
  ),
  unica(
    'dificil',
    '¿Qué pasa con el nivel de ruido al alejarte de una máquina al aire libre?',
    [
      'Aumenta',
      'Se mantiene igual a cualquier distancia',
      'Disminuye: al duplicar la distancia baja alrededor de 6 dB',
    ],
    2,
    'Alejarse de la fuente es un control sencillo; en interiores, las paredes reflejan el sonido y la reducción es menor.',
  ),
  // Tapones y orejeras
  unica(
    'facil',
    '¿Cuál es una ventaja de los tapones auditivos?',
    [
      'No hace falta colocarlos bien',
      'Sirven sin limpiar las manos',
      'Son livianos y se usan cómodamente con casco y lentes',
    ],
    2,
    'Los tapones son cómodos con otros EPP, pero deben insertarse bien y con las manos limpias.',
  ),
  unica(
    'facil',
    '¿Cuál es una ventaja de las orejeras?',
    [
      'Son fáciles de poner y quitar y se ve de lejos que se usan',
      'Funcionan sobre el cabello largo sin perder protección',
      'Se pueden usar sin almohadillas',
    ],
    0,
    'Las orejeras se colocan rápido; para que protejan, las almohadillas deben sellar alrededor de la oreja.',
  ),
  vf(
    'facil',
    'Los audífonos para escuchar música reemplazan a los protectores auditivos.',
    false,
    'Los audífonos no reducen el ruido de forma certificada y además suman más sonido al oído.',
  ),
  unica(
    'media',
    '¿Cómo compruebas que el tapón quedó bien colocado?',
    [
      'Mi propia voz se oye más fuerte y hueca, y el ruido del ambiente baja notablemente',
      'El tapón sobresale casi por completo',
      'Me duele el oído',
    ],
    0,
    'Si el tapón quedó bien, el ruido baja claramente. Si no notas diferencia, retíralo y colócalo de nuevo.',
  ),
  unica(
    'media',
    '¿Qué orejeras se usan con el casco de seguridad?',
    [
      'Orejeras con diadema sobre el casco',
      'Orejeras con adaptador para casco',
      'Ninguna: no se pueden combinar',
    ],
    1,
    'Las orejeras con adaptador se acoplan al casco y mantienen el sello sin desplazarlo.',
  ),
  multiple(
    'media',
    '¿Qué tipos de protectores auditivos existen? Marca todas las correctas.',
    [
      'Algodón en los oídos',
      'Tapones de espuma desechables',
      'Tapones premoldeados reutilizables',
      'Orejeras',
    ],
    [1, 2, 3],
    'El algodón no es un protector auditivo: casi no reduce el ruido.',
  ),
  unica(
    'dificil',
    '¿Cómo te comunicas en un área con ruido alto sin quitarte la protección?',
    [
      'Me quito la protección un momento',
      'Grito al oído del compañero sin protección',
      'Con señas acordadas o con radios compatibles con la protección auditiva',
    ],
    2,
    'Quitarte la protección, aunque sea un momento, te expone. Se acuerdan señas o se usan equipos de comunicación.',
  ),
  // Uso y mantenimiento
  unica(
    'facil',
    '¿Cómo limpias los tapones reutilizables?',
    ['Con thinner', 'No se limpian', 'Con agua y jabón suave, y los dejo secar'],
    2,
    'Los tapones limpios evitan infecciones en el oído. Se guardan secos en su estuche.',
  ),
  unica(
    'facil',
    '¿Qué haces con un tapón de espuma desechable al terminar el turno?',
    ['Lo guardo en el bolsillo para mañana', 'Se lo presto a un compañero', 'Lo boto'],
    2,
    'Los tapones desechables pierden su forma y se ensucian. Se usa uno nuevo en cada jornada.',
  ),
  vf(
    'facil',
    'Los protectores auditivos son personales y no se prestan.',
    true,
    'Compartirlos puede transmitir infecciones del oído.',
  ),
  unica(
    'facil',
    '¿Dónde guardas los tapones reutilizables?',
    ['En su estuche limpio', 'Sueltos en la caja de herramientas', 'En el suelo del vestuario'],
    0,
    'El estuche los mantiene limpios y evita que se deformen.',
  ),
  unica(
    'facil',
    '¿Por qué no se debe sacar de golpe un tapón de espuma?',
    [
      'Porque el cambio brusco de presión puede lastimar el tímpano',
      'Porque el tapón se rompe y es caro',
      'Porque así el tapón se vuelve reutilizable',
    ],
    0,
    'Se retira girándolo suavemente mientras se jala despacio.',
  ),
  unica(
    'facil',
    '¿Qué haces si los tapones te causan dolor o irritación?',
    [
      'Dejo de usarlos',
      'Los corto por la mitad',
      'Lo reporto para probar otro tipo o talla de protector',
    ],
    2,
    'Existen distintos modelos y tallas. Un protector cómodo se usa todo el tiempo.',
  ),
  vf(
    'media',
    'Una diadema de orejeras que perdió tensión protege menos.',
    true,
    'Sin tensión, las almohadillas no presionan bien y entra el ruido.',
  ),
  multiple(
    'dificil',
    '¿Qué revisas en tus orejeras antes de usarlas? Marca todas las correctas.',
    [
      'Que las almohadillas no estén rotas ni endurecidas',
      'Que la diadema mantenga la tensión',
      'Que las copas no tengan fisuras',
      'Que tengan stickers decorativos',
    ],
    [0, 1, 2],
    'Las almohadillas endurecidas o rotas, la diadema floja o una copa rajada dejan pasar el ruido.',
  ),
  // Cuidado de la audición
  unica(
    'facil',
    '¿Qué audiometría se toma al ingresar a un puesto con ruido?',
    ['La audiometría pre-ocupacional', 'Ninguna', 'Solo una al retirarse'],
    0,
    'La audiometría de ingreso sirve de base para comparar las siguientes y detectar cambios.',
  ),
  unica(
    'media',
    '¿Para qué sirven las audiometrías periódicas?',
    [
      'Para medir el ruido de la máquina',
      'Para detectar a tiempo una pérdida auditiva y reforzar los controles',
      'Para aprobar la capacitación',
    ],
    1,
    'Comparar las audiometrías muestra si los controles funcionan o si un trabajador está perdiendo audición.',
  ),
  vf(
    'media',
    'Usar auriculares a volumen alto durante muchas horas fuera del trabajo suma al daño auditivo.',
    true,
    'El oído no distingue el origen del ruido: la exposición fuera del trabajo también cuenta.',
  ),
  unica(
    'media',
    'Antes de la audiometría, ¿qué se recomienda?',
    [
      'Escuchar música fuerte para preparar el oído',
      'Evitar exposiciones a ruido alto en las horas previas',
      'Usar tapones durante la prueba',
    ],
    1,
    'El ruido reciente puede bajar temporalmente la audición y alterar el resultado.',
  ),
  multiple(
    'media',
    '¿Qué controles de ingeniería reducen el ruido? Marca todas las correctas.',
    [
      'Instalar silenciadores',
      'Colocar soportes antivibratorios',
      'Entregar más tapones',
      'Encerrar la máquina en una cabina acústica',
    ],
    [0, 1, 3],
    'Los tapones son EPP. Los controles de ingeniería reducen el ruido en la fuente o en su camino.',
  ),
  unica(
    'dificil',
    '¿Por qué el mantenimiento de las máquinas ayuda a controlar el ruido?',
    [
      'Porque las máquinas nuevas no hacen ruido',
      'No tiene relación con el ruido',
      'Porque las piezas sueltas, gastadas o sin lubricar hacen más ruido',
    ],
    2,
    'Ajustar, lubricar y reemplazar piezas reduce el ruido y las vibraciones en la fuente.',
  ),
  vf(
    'dificil',
    'La rotación de puestos es un control administrativo que reduce el tiempo de exposición al ruido.',
    true,
    'Reducir el tiempo de exposición baja la dosis, pero no reemplaza a los controles en la fuente ni al EPP.',
  ),
  unica(
    'dificil',
    'Una audiometría muestra que tu audición bajó respecto de la anterior. ¿Qué debe pasar?',
    [
      'Nada, es normal con la edad',
      'Dejas de usar protección porque ya no sirve',
      'El médico ocupacional te evalúa y se revisan los controles y tu protector',
    ],
    2,
    'Un cambio en la audiometría es una alerta: se investiga la causa y se refuerzan los controles.',
  ),
];
