// EPP · Uso correcto de EPP: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: Ley 29783 y D.S. 005-2012-TR (EPP a cargo del empleador), G.050 y D.S. 024-2016-EM
// (jerarquía de controles), y las normas técnicas de los equipos (ANSI Z89.1, ANSI Z87.1).
// Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Qué es el EPP
  unica(
    'facil',
    '¿Qué es el equipo de protección personal (EPP)?',
    [
      'Equipos que usa el trabajador para protegerse de los riesgos de su tarea',
      'La ropa que cada trabajador elige para ir cómodo',
      'Las herramientas para hacer el trabajo más rápido',
    ],
    0,
    'El EPP protege a la persona de uno o más riesgos que no se pudieron eliminar o controlar con otras medidas.',
  ),
  unica(
    'facil',
    '¿Qué lugar ocupa el EPP en la jerarquía de controles?',
    ['El último', 'El primero', 'Reemplaza a todos los demás'],
    0,
    'El EPP es la última barrera: se usa cuando la eliminación, la sustitución, la ingeniería y los controles administrativos no bastan.',
  ),
  vf(
    'facil',
    'Si usas EPP, ya no necesitas seguir el procedimiento de trabajo.',
    false,
    'El EPP complementa los demás controles; no los reemplaza.',
  ),
  unica(
    'facil',
    '¿Cómo se decide qué EPP usar en una tarea?',
    [
      'Según el color que más te guste',
      'Según los peligros identificados en el IPERC de la tarea',
      'Según lo que use el compañero de al lado',
    ],
    1,
    'El IPERC identifica los peligros de la tarea y define el EPP necesario para cada uno.',
  ),
  vf(
    'facil',
    'El trabajador debe recibir capacitación sobre cómo usar y cuidar su EPP.',
    true,
    'Un EPP mal colocado no protege. El empleador debe enseñar su uso, cuidado y límites.',
  ),
  unica(
    'media',
    '¿Qué obligación tiene el trabajador con el EPP que recibe?',
    [
      'Usarlo bien, cuidarlo y avisar si se daña',
      'Venderlo cuando ya no lo use',
      'Modificarlo para que sea más cómodo',
    ],
    0,
    'La Ley 29783 obliga al trabajador a usar correctamente el EPP y a cuidarlo.',
  ),
  unica(
    'media',
    '¿Qué registro lleva el empleador sobre la entrega de EPP?',
    [
      'El registro de equipos de seguridad o emergencia',
      'El registro de vacaciones',
      'El libro de reclamaciones',
    ],
    0,
    'El D.S. 005-2012-TR incluye el registro de equipos de seguridad o emergencia, donde consta la entrega del EPP.',
  ),
  multiple(
    'media',
    '¿Qué condiciones debe cumplir un buen EPP? Marca todas las correctas.',
    [
      'Ser adecuado al riesgo de la tarea',
      'Ser del mismo color para todas las áreas',
      'Quedar bien a la talla del trabajador',
      'Contar con certificación de una norma técnica',
    ],
    [0, 2, 3],
    'El color no define la protección. El EPP debe proteger del riesgo, ajustarse bien y estar certificado.',
  ),
  unica(
    'dificil',
    'Dos EPP se usan juntos y uno reduce la protección del otro. ¿Qué se hace?',
    [
      'Se usa solo el más barato',
      'Se eligen equipos compatibles entre sí',
      'Se usan igual, aunque no se ajusten',
    ],
    1,
    'Por ejemplo, unos lentes gruesos rompen el sello de las orejeras. Los EPP combinados deben ser compatibles.',
  ),
  // Protección de cabeza, ojos y oídos
  unica(
    'facil',
    '¿Para qué sirve el barbiquejo del casco?',
    [
      'Para colgar el casco en el vestuario',
      'Para que el casco no se caiga en caso de golpe o al agacharte',
      'Para decorar el casco',
    ],
    1,
    'El barbiquejo mantiene el casco en su lugar, sobre todo en altura o con viento.',
  ),
  vf(
    'facil',
    'Se puede perforar el casco para ponerle ventilación.',
    false,
    'Perforar, pintar o pegar stickers con solventes debilita el casco. Solo se usan los accesorios del fabricante.',
  ),
  unica(
    'facil',
    '¿Qué marca llevan los lentes de seguridad certificados según la norma ANSI?',
    ['CE-100', 'Z87', 'NFPA'],
    1,
    'Los lentes que cumplen ANSI Z87.1 llevan grabada la marca «Z87» en la montura o en la luna.',
  ),
  unica(
    'facil',
    '¿Cuándo se usan lentes de seguridad oscuros?',
    ['En interiores con poca luz', 'De noche', 'En trabajos al aire libre con sol intenso'],
    2,
    'Los lentes oscuros reducen la visión en lugares con poca luz. En interiores se usan lentes claros.',
  ),
  unica(
    'media',
    '¿Qué clase de casco protege contra el contacto con alta tensión eléctrica?',
    ['Clase E', 'Clase C', 'Cualquier casco de metal'],
    0,
    'Según ANSI Z89.1, la clase E (eléctrica) se prueba a 20,000 voltios; la clase C no protege contra la electricidad.',
  ),
  unica(
    'media',
    '¿Por qué no se debe guardar el casco en la luneta del vehículo?',
    [
      'Porque el sol y el calor degradan el plástico',
      'Porque se ensucia más rápido',
      'Porque se puede perder',
    ],
    0,
    'Los rayos UV y el calor debilitan el casco, aunque por fuera parezca en buen estado.',
  ),
  unica(
    'media',
    '¿La careta facial reemplaza a los lentes de seguridad?',
    [
      'No, la careta se usa sobre los lentes de seguridad',
      'Sí, siempre los reemplaza',
      'Solo si la careta es transparente',
    ],
    0,
    'La careta protege la cara, pero al levantarla los ojos quedan expuestos. Se usa junto con los lentes.',
  ),
  unica(
    'media',
    '¿Cómo se ajusta la suspensión del casco?',
    [
      'Lo más suelta posible',
      'Para que quede firme sin apretar y con espacio entre la cabeza y el casco',
      'Se retira para que el casco sea más liviano',
    ],
    1,
    'El espacio entre la suspensión y el casco absorbe el impacto. Sin suspensión, el casco no protege.',
  ),
  vf(
    'media',
    'Las orejeras protegen mejor si se usan con el cabello suelto entre la almohadilla y la oreja.',
    false,
    'El cabello, las gorras o las patillas de lentes gruesos rompen el sello y dejan pasar el ruido.',
  ),
  unica(
    'dificil',
    '¿Qué indica el NRR de un protector auditivo?',
    [
      'La fecha de vencimiento del protector',
      'El nivel de ruido del área',
      'Cuántos decibeles reduce en condiciones de laboratorio',
    ],
    2,
    'El NRR es la reducción medida en laboratorio. En el uso real se protege menos, por eso es clave colocarlo bien.',
  ),
  unica(
    'dificil',
    '¿Qué protección ocular se usa al soldar con arco eléctrico?',
    [
      'Lentes de sol comunes',
      'Careta de soldar con filtro de tono adecuado y lentes de seguridad debajo',
      'Lentes claros de seguridad solamente',
    ],
    1,
    'El arco emite radiación ultravioleta e infrarroja. El filtro de la careta debe tener el tono adecuado al proceso.',
  ),
  // Protección de manos, pies y vías respiratorias
  unica(
    'facil',
    '¿Qué guante usas para manipular planchas metálicas con filo?',
    ['Guante anticorte', 'Guante de látex delgado', 'Guante de tela de algodón'],
    0,
    'El guante anticorte resiste el filo de las planchas y las rebabas.',
  ),
  unica(
    'facil',
    '¿Qué calzado usas en un área con agua o barro?',
    ['Zapatillas de tela', 'Botas de jebe con puntera de seguridad', 'Sandalias'],
    1,
    'Las botas de jebe con puntera protegen de la humedad y de la caída de objetos.',
  ),
  vf(
    'dificil',
    'Los guantes holgados pueden ser atrapados por las partes en movimiento de una máquina.',
    true,
    'Cerca de ejes, rodillos o brocas que giran, un guante holgado puede jalar la mano. Sigue el procedimiento del equipo.',
  ),
  unica(
    'facil',
    '¿Qué ropa de trabajo es más segura cerca de máquinas?',
    ['Ropa ajustada y sin partes sueltas', 'Ropa holgada con cordones', 'Bufandas y pulseras'],
    0,
    'La ropa suelta, las joyas y el cabello largo suelto pueden quedar atrapados en las máquinas.',
  ),
  unica(
    'media',
    '¿Qué guante es adecuado para manipular aceites e hidrocarburos?',
    ['Guante de nitrilo', 'Guante de cuero', 'Guante de lana'],
    0,
    'El nitrilo resiste aceites y muchos hidrocarburos. Confirma siempre con la hoja de seguridad del producto.',
  ),
  unica(
    'media',
    '¿Cómo se revisan los guantes dieléctricos antes de usarlos?',
    [
      'Se mojan para ver si gotean',
      'Se inflan con aire para detectar agujeros y se revisan por fuera',
      'No se revisan: vienen sellados',
    ],
    1,
    'La prueba de inflado revela agujeros pequeños. Un guante dieléctrico con un poro no protege.',
  ),
  unica(
    'media',
    '¿Qué calzado se usa para trabajos con riesgo eléctrico?',
    [
      'Botas con clavos',
      'Calzado dieléctrico sin partes metálicas expuestas',
      'Zapatillas mojadas',
    ],
    1,
    'El calzado dieléctrico aísla al trabajador del suelo. Debe estar seco y en buen estado.',
  ),
  multiple(
    'media',
    '¿Cuándo se cambia un par de guantes de trabajo? Marca todas las correctas.',
    [
      'Cuando tienen cortes o agujeros',
      'Cuando cambia el turno, aunque estén bien',
      'Cuando están impregnados de un químico',
      'Cuando han perdido el agarre',
    ],
    [0, 2, 3],
    'Un guante dañado o contaminado ya no protege; si está en buen estado y limpio, se sigue usando.',
  ),
  unica(
    'media',
    '¿Qué haces con un respirador desechable sucio o deformado?',
    ['Lo descarto y uso uno nuevo', 'Lo lavo con agua y jabón', 'Lo uso al revés'],
    0,
    'Los respiradores desechables no se lavan: el agua daña el filtro. Se descartan cuando se ensucian, se dañan o cuesta respirar.',
  ),
  vf(
    'media',
    'Una persona con barba puede lograr el sello de un respirador de media cara.',
    false,
    'El vello entre la piel y el borde impide el sello. Quien usa respirador ajustado debe estar afeitado en la zona de sello.',
  ),
  multiple(
    'dificil',
    '¿Qué protege el calzado de seguridad, según su tipo? Marca todas las correctas.',
    [
      'La caída de objetos sobre los dedos',
      'La perforación de la planta por clavos',
      'Los resbalones, con una suela antideslizante',
      'La exposición al ruido',
    ],
    [0, 1, 2],
    'Según su tipo, el calzado protege con puntera, plantilla antiperforación y suela antideslizante. El ruido requiere protección auditiva.',
  ),
  unica(
    'dificil',
    '¿Por qué un respirador purificador de aire no sirve donde falta oxígeno?',
    [
      'Porque se tapa con el oxígeno',
      'Porque solo filtra el aire del ambiente: no agrega oxígeno',
      'Porque pesa demasiado',
    ],
    1,
    'El purificador limpia el aire que hay. Con menos de 19.5 % de oxígeno se usa un equipo que suministra aire.',
  ),
  // Inspección y cuidado
  unica(
    'facil',
    '¿Cómo limpias tus lentes de seguridad?',
    [
      'Con agua y jabón o un paño adecuado',
      'Con la manga de la camisa llena de polvo',
      'Con solvente o thinner',
    ],
    0,
    'El polvo raya las lunas y los solventes las dañan. Las lunas rayadas reducen la visión.',
  ),
  unica(
    'facil',
    '¿Qué haces si pierdes tu EPP durante el turno?',
    [
      'Sigo trabajando sin EPP',
      'Uso el de un compañero sin avisar',
      'Aviso al supervisor y no continúo la tarea sin él',
    ],
    2,
    'Sin el EPP requerido no se continúa la tarea. El supervisor gestiona la reposición.',
  ),
  vf(
    'facil',
    'El EPP se inspecciona antes de cada uso.',
    true,
    'Una revisión rápida antes de usarlo detecta daños que pueden dejarte sin protección.',
  ),
  unica(
    'media',
    '¿Cómo se guarda el arnés de seguridad?',
    [
      'Enrollado en la caja de herramientas con aceite',
      'Colgado, en un lugar seco y lejos del sol y de los químicos',
      'En el suelo del vehículo',
    ],
    1,
    'La humedad, el sol, los químicos y los objetos con filo dañan las correas del arnés.',
  ),
  unica(
    'media',
    'Tu casco tiene una fisura pequeña. ¿Qué haces?',
    [
      'Lo reporto y pido su reemplazo',
      'Pongo cinta adhesiva encima',
      'Lo sigo usando hasta que se rompa',
    ],
    0,
    'Una fisura reduce la resistencia del casco. Se retira de servicio y se reemplaza.',
  ),
  multiple(
    'media',
    '¿Qué revisas en tus lentes de seguridad antes de usarlos? Marca todas las correctas.',
    [
      'Que las lunas no estén rayadas ni rotas',
      'Que la montura esté completa',
      'Que tengan el logo de tu equipo de fútbol',
      'Que tengan protección lateral si la tarea lo exige',
    ],
    [0, 1, 3],
    'Lunas rayadas, monturas rotas o sin protección lateral dejan pasar partículas.',
  ),
  unica(
    'dificil',
    '¿Quién decide el reemplazo de un EPP cuya vida útil venció?',
    [
      'Se reemplaza según las indicaciones del fabricante, aunque parezca en buen estado',
      'El trabajador, cuando ya no le guste',
      'Nadie: el EPP no vence',
    ],
    0,
    'Cascos, arneses y filtros tienen vida útil. Se reemplazan según el fabricante y el programa de la empresa.',
  ),
  unica(
    'dificil',
    'Tu protector auditivo te molesta y te lo quitas a ratos. ¿Por qué es un problema?',
    [
      'Porque se ensucia más',
      'Porque unos minutos sin protección en zona de ruido reducen mucho la protección total del turno',
      'No es un problema si son pocos minutos',
    ],
    1,
    'La dosis de ruido se acumula. Quitarte el protector unos minutos puede anular buena parte de su efecto; si te molesta, pide otro modelo.',
  ),
];
