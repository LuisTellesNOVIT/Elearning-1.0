// EVAC · Guía de Evacuación y Señalización: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: NTP 399.010-1 (señales de seguridad: colores, formas y símbolos), Norma A.130 del RNE
// (requisitos de seguridad y evacuación), Ley 29783 y las recomendaciones de INDECI ante sismos y
// tsunamis. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Guía de evacuación y señalización
  unica(
    'facil',
    '¿Qué muestra la señal de salida?',
    [
      'Una persona corriendo hacia una puerta, en verde, con una flecha',
      'Un círculo rojo con una barra',
      'Un triángulo amarillo con un rayo',
    ],
    0,
    'La señal verde de salida indica el camino que debes seguir para evacuar.',
  ),
  unica(
    'facil',
    '¿Qué indica el plano con el texto «Usted está aquí»?',
    [
      'Tu ubicación y las rutas de evacuación hacia la salida',
      'La ubicación del comedor solamente',
      'El horario de trabajo',
    ],
    0,
    'Revisa el plano al llegar a un lugar nuevo para saber por dónde salir.',
  ),
  vf(
    'facil',
    'Las señales de seguridad no se deben tapar con muebles, cajas o afiches.',
    true,
    'Una señal tapada no orienta a nadie en una emergencia.',
  ),
  unica(
    'media',
    'Según la NTP 399.010-1, ¿qué forma tienen las señales de prohibición?',
    ['Círculo con borde y barra diagonal rojos', 'Triángulo con borde negro', 'Cuadrado verde'],
    0,
    'El círculo rojo con barra prohíbe una acción, como fumar o usar el ascensor en caso de sismo.',
  ),
  unica(
    'media',
    '¿Qué indica una señal roja con el dibujo de un extintor?',
    [
      'La ubicación de un equipo contra incendios',
      'Que está prohibido usar extintores',
      'Una salida de emergencia',
    ],
    0,
    'Las señales rojas rectangulares o cuadradas ubican equipos contra incendios: extintores, gabinetes y alarmas.',
  ),
  unica(
    'media',
    '¿Qué indica un triángulo amarillo con un rayo?',
    ['Riesgo eléctrico', 'Salida de emergencia', 'Uso obligatorio de casco'],
    0,
    'El triángulo amarillo advierte de un peligro; el rayo indica riesgo eléctrico.',
  ),
  unica(
    'dificil',
    '¿Dónde debe ubicarse el punto de reunión?',
    [
      'En un lugar abierto, lejos de edificios, cables y tránsito, al que se llega por rutas seguras',
      'Junto a la puerta principal del edificio',
      'En el sótano',
    ],
    0,
    'El punto de reunión debe quedar fuera del alcance de caída de vidrios, muros o cables.',
  ),
  multiple(
    'media',
    '¿Qué colores de seguridad define la NTP 399.010-1? Marca todas las correctas.',
    [
      'Rojo para prohibición y equipos contra incendios',
      'Amarillo para advertencia',
      'Verde para condiciones seguras y evacuación',
      'Morado para obligación',
    ],
    [0, 1, 2],
    'La obligación se indica con azul, no con morado.',
  ),
  unica(
    'dificil',
    '¿Para qué sirven las señales fotoluminiscentes?',
    [
      'Para seguir siendo visibles cuando se va la luz',
      'Para decorar los pasillos',
      'Para ahorrar pintura',
    ],
    0,
    'Absorben luz y la emiten en la oscuridad, así orientan la evacuación durante un corte de energía.',
  ),
  vf(
    'dificil',
    'La señal de evacuación con flecha indica la dirección del recorrido hasta la salida más cercana.',
    true,
    'Las flechas se siguen en orden; en cada cambio de dirección debe haber una señal.',
  ),
  // Colores de las señales
  unica(
    'facil',
    '¿Qué indica una señal circular azul con una persona usando casco?',
    ['Que es obligatorio usar casco', 'Que está prohibido usar casco', 'Que hay cascos de venta'],
    0,
    'Las señales azules indican una obligación en esa zona.',
  ),
  unica(
    'facil',
    '¿Qué indica una señal verde con una cruz blanca?',
    ['Primeros auxilios', 'Riesgo biológico', 'Prohibido el paso'],
    0,
    'El verde indica condiciones seguras: salidas, primeros auxilios y puntos de reunión.',
  ),
  unica(
    'media',
    'Ves una señal de advertencia con una calavera en la puerta de un almacén. ¿Qué te indica?',
    ['Riesgo de sustancias tóxicas', 'Zona segura', 'Primeros auxilios'],
    0,
    'Advierte que en la zona hay sustancias que pueden causar daño grave a la salud.',
  ),
  vf(
    'media',
    'Una señal azul advierte de un peligro.',
    false,
    'La advertencia es amarilla. El azul indica obligación.',
  ),
  unica(
    'media',
    'En una puerta ves un círculo rojo tachado con la palabra «Fumar». ¿Qué indica?',
    ['Prohibido fumar', 'Zona de fumadores', 'Obligatorio fumar afuera'],
    0,
    'El círculo rojo con barra diagonal prohíbe la acción del pictograma.',
  ),
  unica(
    'dificil',
    '¿Qué color de contraste acompaña a las señales de advertencia amarillas?',
    ['Negro', 'Verde', 'Azul'],
    0,
    'En la NTP 399.010-1, el amarillo de advertencia lleva el símbolo y el borde en negro.',
  ),
  multiple(
    'dificil',
    '¿Qué indican las señales verdes? Marca todas las correctas.',
    [
      'Las salidas de emergencia',
      'La ubicación del botiquín de primeros auxilios',
      'Las zonas seguras en caso de sismo',
      'Un peligro de caída',
    ],
    [0, 1, 2],
    'El peligro de caída se advierte con una señal amarilla.',
  ),
  // Cómo evacuar: sismo
  unica(
    'facil',
    '¿Qué haces durante un sismo si no puedes salir?',
    [
      'Me agacho, me cubro y me sujeto en una zona segura',
      'Corro hacia la escalera',
      'Me paro junto a una ventana',
    ],
    0,
    'Agacharte, cubrirte y sujetarte te protege de objetos que caen mientras dura el movimiento.',
  ),
  unica(
    'facil',
    '¿De qué te alejas durante un sismo?',
    [
      'De ventanas, vidrios y objetos que puedan caer',
      'De las zonas seguras señalizadas',
      'De las columnas estructurales',
    ],
    0,
    'Los vidrios y los objetos sueltos causan muchas lesiones durante un sismo.',
  ),
  unica(
    'media',
    'Terminó el sismo y la brigada ordena evacuar. ¿Qué haces?',
    [
      'Salgo con calma por la ruta señalizada, atento a las réplicas',
      'Me quedo a recoger mis cosas',
      'Uso el ascensor',
    ],
    0,
    'Después del sismo puede haber réplicas y daños. Se evacúa en orden hacia el punto de reunión.',
  ),
  vf(
    'media',
    'Después de un sismo fuerte se puede encender un fósforo para revisar si hay fugas de gas.',
    false,
    'Una llama puede encender el gas acumulado. Se ventila y se avisa sin usar llamas ni interruptores.',
  ),
  unica(
    'media',
    'Estás en la costa y ocurre un sismo tan fuerte que no puedes mantenerte de pie. ¿Qué haces después?',
    [
      'Me dirijo a una zona alta o alejada del mar, por la ruta de evacuación ante tsunami',
      'Voy a la playa a mirar el mar',
      'Espero en la orilla a que avisen',
    ],
    0,
    'Un sismo fuerte en la costa puede generar un tsunami. No se espera la alerta oficial para alejarse del mar.',
  ),
  unica(
    'media',
    '¿Qué lleva una mochila de emergencia?',
    [
      'Agua, alimentos no perecibles, linterna, radio a pilas, botiquín y documentos',
      'Solo ropa de fiesta',
      'Herramientas eléctricas',
    ],
    0,
    'INDECI recomienda tener la mochila de emergencia lista para 72 horas.',
  ),
  multiple(
    'media',
    '¿Qué es una zona segura interna para un sismo? Marca todas las correctas.',
    [
      'Un lugar señalizado junto a columnas o muros estructurales',
      'Un lugar alejado de ventanas y vidrios',
      'Un lugar sin objetos que puedan caer',
      'El hueco de la escalera',
    ],
    [0, 1, 2],
    'La escalera no es zona segura durante el sismo: se usa para evacuar cuando termina el movimiento.',
  ),
  unica(
    'dificil',
    '¿Por qué no se corre hacia la salida durante un sismo fuerte?',
    [
      'Porque el movimiento hace caer a las personas y caen objetos en el camino',
      'Porque está prohibido salir',
      'Porque las puertas se cierran solas',
    ],
    0,
    'Muchas lesiones ocurren al correr durante el sismo. Se evacúa cuando termina el movimiento.',
  ),
  unica(
    'dificil',
    '¿Qué entidad peruana organiza los simulacros nacionales ante sismos y tsunamis?',
    ['INDECI', 'SUNAT', 'RENIEC'],
    0,
    'El Instituto Nacional de Defensa Civil promueve la preparación de la población con simulacros.',
  ),
  // Cómo evacuar: incendio y orden
  unica(
    'facil',
    '¿Cómo bajas por las escaleras durante una evacuación?',
    [
      'Con calma, por mi derecha y sujetándome del pasamanos',
      'Corriendo y saltando escalones',
      'Empujando a quien va adelante',
    ],
    0,
    'Bajar en orden y sujeto al pasamanos evita caídas y atascos.',
  ),
  unica(
    'facil',
    '¿Qué haces con un visitante durante una evacuación?',
    [
      'Lo acompaño por la ruta hasta el punto de reunión',
      'Lo dejo solo porque no es de la empresa',
      'Le digo que espere en la oficina',
    ],
    0,
    'Los visitantes no conocen las rutas. Se les guía y se informa a la brigada que están contigo.',
  ),
  vf(
    'dificil',
    'Si llegas al punto de reunión, no vuelves a ingresar a buscar a un compañero por tu cuenta.',
    true,
    'Avisa a la brigada: ellos buscan a las personas que faltan con el equipo adecuado.',
  ),
  unica(
    'media',
    '¿Hacia dónde deben abrir las puertas de las rutas de evacuación?',
    [
      'En el sentido de la evacuación, hacia afuera',
      'Hacia adentro',
      'Deben estar cerradas con llave',
    ],
    0,
    'La norma A.130 del RNE pide puertas que abran en el sentido de la evacuación, para que la gente no quede atrapada.',
  ),
  unica(
    'media',
    'La ruta de evacuación está bloqueada por humo. ¿Qué haces?',
    ['Uso la ruta alterna señalizada', 'Paso igual corriendo', 'Me quedo esperando sin avisar'],
    0,
    'Por eso es importante conocer más de una ruta. Si no hay salida, se pide ayuda y se hace visible.',
  ),
  vf(
    'media',
    'Las puertas de emergencia pueden estar cerradas con llave durante la jornada para evitar robos.',
    false,
    'Las salidas de emergencia deben poder abrirse desde adentro sin llave durante la jornada.',
  ),
  unica(
    'media',
    '¿Cómo identificas a los brigadistas durante una emergencia?',
    ['Por su chaleco o distintivo de brigada', 'Por su edad', 'Por su forma de caminar'],
    0,
    'Los brigadistas usan una prenda o un distintivo visible para que todos sigan sus indicaciones.',
  ),
  unica(
    'media',
    '¿Qué haces si estás en el baño cuando suena la alarma?',
    [
      'Salgo de inmediato y sigo la ruta de evacuación más cercana',
      'Espero a que pase',
      'Me encierro',
    ],
    0,
    'Estés donde estés, al sonar la alarma se evacúa por la ruta más cercana.',
  ),
  multiple(
    'media',
    '¿Qué no debes hacer durante una evacuación? Marca todas las correctas.',
    [
      'Correr o empujar',
      'Regresar por tus cosas',
      'Usar el ascensor',
      'Seguir las indicaciones de la brigada',
    ],
    [0, 1, 2],
    'Seguir a la brigada es lo correcto; lo demás retrasa la evacuación y causa accidentes.',
  ),
  unica(
    'media',
    'Una persona en silla de ruedas está en el segundo piso. ¿Qué hace el plan de evacuación?',
    [
      'Prevé quién la apoya y cómo baja de forma segura',
      'La deja para el final sin plan',
      'La baja por el ascensor durante el incendio',
    ],
    0,
    'El plan de evacuación asigna apoyo a las personas con discapacidad o movilidad reducida.',
  ),
  unica(
    'dificil',
    '¿Para qué se mide el tiempo de un simulacro de evacuación?',
    [
      'Para saber si la evacuación es lo bastante rápida y mejorar lo que la retrasa',
      'Para premiar al más rápido',
      'Para calcular las horas extra',
    ],
    0,
    'El tiempo muestra cuellos de botella, rutas bloqueadas o fallas en la alarma.',
  ),
  vf(
    'dificil',
    'En un edificio de varios pisos, la evacuación se hace por las escaleras y nunca por el ascensor.',
    true,
    'Durante una emergencia el ascensor puede detenerse entre pisos o abrirse en el piso afectado.',
  ),
  unica(
    'dificil',
    '¿Por qué se cuenta a las personas en el punto de reunión?',
    [
      'Para saber si alguien falta y avisar a la brigada o a los bomberos dónde buscar',
      'Para controlar la asistencia del día',
      'Para formar equipos de fútbol',
    ],
    0,
    'Un conteo rápido evita que los rescatistas busquen a quien ya salió y enfoca la búsqueda en quien falta.',
  ),
  unica(
    'dificil',
    '¿Cuándo se puede regresar al edificio después de una evacuación?',
    [
      'Cuando la brigada o la autoridad lo autoriza, tras revisar que es seguro',
      'Cuando cada uno quiera',
      'Apenas deja de sonar la alarma',
    ],
    0,
    'Que la alarma se apague no significa que el edificio sea seguro.',
  ),
];
