// MANDEF · Manejo defensivo en unidad minera: 40 preguntas que amplían el banco de 20 a 60
// (T-104, #498). Fuentes: D.S. 024-2016-EM (tránsito en la unidad minera, inspección de vehículos y
// reglamento interno de tránsito) y Ley 29783. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Inspección pre-uso (360°)
  unica(
    'facil',
    '¿Cómo se hace la inspección de 360°?',
    [
      'Mirando por el espejo desde la cabina',
      'Caminando alrededor del vehículo antes de subir, revisando por debajo y alrededor',
      'Preguntando al conductor anterior',
    ],
    1,
    'La vuelta completa detecta personas, objetos, fugas o daños que no se ven desde la cabina.',
  ),
  unica(
    'facil',
    '¿Dónde se registra la inspección pre-uso?',
    ['En una servilleta', 'En el formato o check list del vehículo', 'No se registra'],
    1,
    'El registro deja constancia de que el vehículo estaba apto y permite hacer seguimiento a las fallas.',
  ),
  vf(
    'facil',
    'Si encuentras una llanta con un corte profundo, reportas y no usas el vehículo hasta que se corrija.',
    true,
    'Una llanta dañada puede reventar en ruta. El vehículo se usa solo cuando está apto.',
  ),
  unica(
    'media',
    '¿Qué equipos de emergencia revisas en una camioneta antes de salir?',
    [
      'Solo la radio del auto',
      'Los adornos del tablero',
      'Extintor, botiquín, conos o triángulos y tacos',
    ],
    2,
    'Ante una falla o un accidente en la vía, estos equipos permiten señalizar, atender y controlar la situación.',
  ),
  multiple(
    'media',
    '¿Qué revisas dentro de la cabina antes de conducir? Marca todas las correctas.',
    [
      'El volumen de la música',
      'Los cinturones de seguridad',
      'La bocina y la alarma de retroceso',
      'Los indicadores del tablero',
    ],
    [1, 2, 3],
    'Los dispositivos de seguridad de la cabina deben funcionar antes de mover el vehículo.',
  ),
  unica(
    'dificil',
    'En la inspección, el nivel del líquido de frenos está bajo. ¿Qué haces?',
    [
      'Lo relleno con agua y salgo',
      'Lo reporto: puede indicar una fuga en el sistema de frenos',
      'Salgo y lo reviso al volver',
    ],
    1,
    'Un nivel bajo puede indicar una fuga o desgaste. El mantenimiento debe revisarlo antes de usar el vehículo.',
  ),
  // Reglamento de tránsito interno
  unica(
    'facil',
    '¿Cómo deben estar las luces del vehículo al circular en la unidad minera?',
    ['Apagadas de día', 'Solo las de emergencia', 'Encendidas, de día y de noche'],
    2,
    'Las luces encendidas te hacen visible para los operadores de equipos pesados y para los peatones.',
  ),
  unica(
    'dificil',
    '¿Para qué sirven la pértiga con banderín y la circulina de las camionetas en la mina?',
    [
      'Para que los operadores de equipos pesados vean la camioneta',
      'Para decorar la camioneta',
      'Para medir la altura de la vía',
    ],
    0,
    'Desde la cabina de un camión minero, una camioneta puede quedar oculta. La pértiga y la circulina la hacen visible.',
  ),
  vf(
    'facil',
    'Se puede conducir en la unidad minera después de haber bebido una pequeña cantidad de alcohol.',
    false,
    'En la unidad minera no se conduce bajo los efectos del alcohol: la tolerancia es cero.',
  ),
  unica(
    'facil',
    '¿Dónde viajan los pasajeros de una camioneta?',
    [
      'Sentados en los asientos de la cabina, con el cinturón puesto',
      'En la tolva',
      'Parados en el estribo',
    ],
    0,
    'Nadie viaja en la tolva ni fuera de la cabina. Cada pasajero ocupa un asiento con cinturón.',
  ),
  unica(
    'facil',
    '¿Quién fija los límites de velocidad en las vías de la unidad minera?',
    [
      'Cada conductor, según su experiencia',
      'El reglamento interno de tránsito de la unidad',
      'El conductor del vehículo de adelante',
    ],
    1,
    'Las velocidades máximas se fijan según el tipo de vía y de vehículo, y se señalizan.',
  ),
  unica(
    'media',
    '¿Qué haces antes de mover un vehículo estacionado?',
    [
      'Arranco de inmediato',
      'Retrocedo sin mirar',
      'Doy la vuelta de 360°, toco la bocina y verifico que nadie esté cerca',
    ],
    2,
    'Alguien pudo acercarse mientras estaba estacionado. Se verifica antes de mover el vehículo.',
  ),
  unica(
    'media',
    '¿Cómo te estacionas en la unidad minera?',
    [
      'De frente, para salir en retroceso',
      'En cualquier lugar libre de la vía',
      'En retroceso, para salir de frente',
    ],
    2,
    'Salir de frente da mejor visibilidad. El retroceso se hace al llegar, cuando el área está más controlada.',
  ),
  vf(
    'media',
    'Antes de pasar cerca de un equipo pesado, buscas el contacto visual o por radio con su operador.',
    true,
    'Si el operador no te ve, no sabe que estás ahí. Espera su confirmación.',
  ),
  multiple(
    'media',
    '¿Cuándo está prohibido adelantar? Marca todas las correctas.',
    [
      'En curvas',
      'En una recta despejada y permitida',
      'En pendientes sin visibilidad',
      'En zonas señalizadas como prohibidas',
    ],
    [0, 2, 3],
    'Solo se adelanta donde el reglamento lo permite y hay visibilidad suficiente.',
  ),
  unica(
    'dificil',
    '¿De qué lado de la llanta se colocan los tacos al estacionar en pendiente?',
    [
      'En el lado contrario a la pendiente',
      'En el lado hacia donde el vehículo podría rodar',
      'Encima de la llanta',
    ],
    1,
    'El taco va del lado de la bajada, para detener al vehículo si el freno falla.',
  ),
  unica(
    'dificil',
    '¿Qué distancia mantienes con un equipo pesado que va delante?',
    [
      'Lo más cerca posible para no perderlo',
      'La misma que con cualquier auto en la ciudad',
      'La que fija el reglamento interno, mayor que con un vehículo liviano',
    ],
    2,
    'El equipo pesado levanta piedras y polvo, y su conductor no te ve si estás muy cerca.',
  ),
  // Manejo en vías no pavimentadas
  unica(
    'dificil',
    '¿Qué regla se usa para mantener una distancia segura con el vehículo de adelante en vía seca?',
    ['La de medio segundo', 'No hace falta distancia', 'La regla de los 3 segundos, como mínimo'],
    2,
    'Elige un punto fijo: cuando el vehículo de adelante lo pase, deben pasar al menos 3 segundos antes de que llegues tú.',
  ),
  unica(
    'facil',
    '¿Qué luces usas con neblina?',
    ['Las luces bajas', 'Las luces altas', 'Ninguna'],
    0,
    'Las luces altas rebotan en la neblina y te encandilan. Las bajas iluminan mejor la vía.',
  ),
  vf(
    'facil',
    'Con lluvia o barro se debe aumentar la distancia con el vehículo de adelante.',
    true,
    'En superficies mojadas o con barro, el vehículo necesita más distancia para detenerse.',
  ),
  unica(
    'dificil',
    'Un vehículo que viene de frente te encandila de noche. ¿Hacia dónde miras?',
    [
      'Directamente a sus luces',
      'Hacia el borde derecho de la vía, sin perder el control',
      'Cierro los ojos un momento',
    ],
    1,
    'Mirar el borde derecho evita el deslumbramiento y te mantiene en tu carril.',
  ),
  unica(
    'media',
    'Se revienta una llanta delantera en ruta. ¿Qué haces?',
    [
      'Freno de golpe',
      'Sujeto firme el volante, suelto el acelerador y freno suave hasta detenerme',
      'Giro rápido el volante hacia la berma',
    ],
    1,
    'Frenar de golpe o girar bruscamente puede volcar el vehículo.',
  ),
  unica(
    'media',
    'El vehículo derrapa de atrás en una curva con ripio. ¿Qué haces?',
    [
      'Suelto el acelerador y giro el volante suavemente hacia donde se va la parte trasera',
      'Freno con fuerza',
      'Acelero para salir de la curva',
    ],
    0,
    'Frenar fuerte bloquea las ruedas y empeora el derrape. Se corrige con suavidad.',
  ),
  unica(
    'media',
    '¿Por qué se reduce la velocidad antes de una curva y no dentro de ella?',
    [
      'Porque así se ahorra combustible',
      'Porque frenar dentro de la curva puede hacer perder la adherencia',
      'Porque lo pide el copiloto',
    ],
    1,
    'En la curva las llantas ya están exigidas. Se entra a la velocidad adecuada y se sale acelerando suave.',
  ),
  vf(
    'media',
    'En una vía de un solo carril, el vehículo que sube tiene siempre la preferencia sobre el equipo pesado que baja.',
    false,
    'La preferencia la define el reglamento interno: en general, los equipos pesados tienen la preferencia.',
  ),
  multiple(
    'dificil',
    '¿Qué condiciones de la vía exigen bajar la velocidad? Marca todas las correctas.',
    [
      'Polvo que reduce la visibilidad',
      'Una vía seca, recta y despejada',
      'Hielo o nieve en la vía',
      'Personal trabajando cerca de la vía',
    ],
    [0, 2, 3],
    'La velocidad se adapta a la visibilidad, a la adherencia y a la presencia de personas.',
  ),
  unica(
    'dificil',
    'Bajas una pendiente larga y sientes que los frenos responden menos. ¿Qué pasó y qué haces?',
    [
      'Los frenos se recalentaron: uso una marcha baja y me detengo en un lugar seguro',
      'Es normal: sigo igual',
      'Pongo neutro para que se enfríen',
    ],
    0,
    'Frenar todo el tiempo calienta los frenos y pierden eficacia. Por eso se baja con freno de motor.',
  ),
  unica(
    'dificil',
    '¿Para qué sirven las rampas o vías de escape en las bajadas largas de la mina?',
    ['Para detener un vehículo que se quedó sin frenos', 'Para estacionar', 'Para adelantar'],
    0,
    'La rampa de escape detiene al vehículo con material suelto o pendiente en contra. Su ingreso se mantiene libre.',
  ),
  // Fatiga y distracciones
  unica(
    'facil',
    '¿Cuál es una distracción al conducir?',
    [
      'Mirar los espejos',
      'Manipular la radio o el celular mientras conduces',
      'Mantener las manos en el volante',
    ],
    1,
    'Apartar la vista o las manos unos segundos basta para no ver un peligro.',
  ),
  unica(
    'facil',
    '¿Qué haces si necesitas comunicarte por radio y estás conduciendo?',
    [
      'Hablo mientras manejo con una mano',
      'Me detengo en un lugar seguro o pido al copiloto que se comunique',
      'Escribo un mensaje mientras conduzco',
    ],
    1,
    'La conducción necesita toda tu atención. El copiloto puede ayudarte con la radio.',
  ),
  vf(
    'facil',
    'Comer mientras conduces es una distracción.',
    true,
    'Comer quita la vista de la vía y una mano del volante.',
  ),
  unica(
    'media',
    '¿Cuál es una señal de que la fatiga afecta tu manejo?',
    [
      'Ver bien las señales',
      'No recordar los últimos kilómetros recorridos',
      'Mantener una velocidad constante',
    ],
    1,
    'No recordar el tramo recorrido, salirse del carril o cabecear son señales para detenerse.',
  ),
  unica(
    'media',
    '¿Por qué un conductor con gripe puede ser un riesgo en la vía?',
    [
      'Porque contagia al vehículo',
      'Porque los síntomas y algunos medicamentos causan somnolencia y reducen la atención',
      'No es un riesgo',
    ],
    1,
    'Si un medicamento da sueño o te sientes mal, lo informas antes de conducir.',
  ),
  multiple(
    'media',
    '¿Qué hábitos ayudan a conducir sin fatiga? Marca todas las correctas.',
    [
      'Conducir el doble de horas para terminar antes',
      'Dormir lo suficiente antes del turno',
      'Hacer las pausas programadas',
      'Hidratarse',
    ],
    [1, 2, 3],
    'Conducir de más acumula fatiga. Se respetan los tiempos de manejo y descanso.',
  ),
  unica(
    'dificil',
    '¿Qué pasa a 60 km/h si apartas la vista de la vía 2 segundos?',
    [
      'Recorres menos de 1 metro',
      'No pasa nada: el vehículo sigue recto',
      'Recorres más de 30 metros sin ver',
    ],
    2,
    'A 60 km/h se avanzan unos 17 metros por segundo: en 2 segundos, más de 30 metros a ciegas.',
  ),
  // Reporte de incidentes
  unica(
    'facil',
    'Chocas levemente un poste dentro de la unidad. ¿Qué haces?',
    [
      'Me detengo, aseguro la zona y reporto de inmediato',
      'Sigo y no digo nada',
      'Arreglo el poste yo mismo',
    ],
    0,
    'Todo incidente se reporta: el poste dañado puede caer, y la causa debe analizarse.',
  ),
  unica(
    'facil',
    '¿Por qué se reporta un casi choque?',
    [
      'Porque permite corregir lo que pudo causar un accidente',
      'Para sancionar al conductor',
      'No se reporta',
    ],
    0,
    'Los casi choques muestran fallas en la vía, la señalización o la conducción antes de que haya víctimas.',
  ),
  vf(
    'media',
    'Después de un choque con daños, mueves el vehículo de inmediato para despejar la vía, aunque no haya peligro.',
    false,
    'Si no hay peligro, el vehículo se deja donde quedó y se señaliza: la escena ayuda a investigar la causa.',
  ),
  unica(
    'media',
    'Ves una roca grande caída en la vía. ¿Qué haces?',
    [
      'La esquivo y sigo sin avisar',
      'La empujo con la camioneta',
      'Me detengo de forma segura, señalizo y aviso por radio',
    ],
    2,
    'Otro vehículo puede chocarla. Se avisa para que la retiren y se advierte a los demás.',
  ),
  multiple(
    'dificil',
    '¿Qué datos incluyes en el reporte de un incidente vehicular? Marca todas las correctas.',
    [
      'El lugar, la hora y las condiciones de la vía',
      'Qué ocurrió y los vehículos o personas involucrados',
      'Tu opinión sobre quién tiene la culpa, sin hechos',
      'Las acciones inmediatas que tomaste',
    ],
    [0, 1, 3],
    'El reporte describe hechos para encontrar las causas, no busca culpables.',
  ),
];
