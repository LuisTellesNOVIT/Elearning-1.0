// LOTO · Riesgo eléctrico y bloqueo LOTO: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: Ley 29783, D.S. 024-2016-EM (bloqueo y señalización de energías), R.M. 111-2013-MEM
// (Reglamento de Seguridad y Salud en el Trabajo con Electricidad) y las cinco reglas de oro.
// Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Riesgo eléctrico
  unica(
    'facil',
    '¿Qué puede causar el paso de la corriente eléctrica por el cuerpo?',
    [
      'Quemaduras, paro cardíaco y caídas por el choque',
      'Solo un cosquilleo sin consecuencias',
      'Mejor circulación de la sangre',
    ],
    0,
    'La corriente puede detener el corazón, quemar los tejidos por dentro y provocar caídas.',
  ),
  unica(
    'facil',
    '¿Qué haces con una extensión eléctrica con el cable pelado?',
    [
      'La retiro de uso y la reporto',
      'La forro con cinta y la sigo usando',
      'La uso con guantes de tela',
    ],
    0,
    'Un cable pelado puede electrocutar. Se retira y lo repara o reemplaza personal autorizado.',
  ),
  vf(
    'facil',
    'Manipular equipos eléctricos con las manos mojadas aumenta el riesgo de electrocución.',
    true,
    'El agua reduce la resistencia de la piel y facilita el paso de la corriente.',
  ),
  unica(
    'facil',
    '¿Cómo debe estar la puerta de un tablero eléctrico?',
    ['Abierta para ventilar', 'Sin puerta, para acceder rápido', 'Cerrada y señalizada'],
    2,
    'El tablero cerrado evita contactos accidentales con partes energizadas.',
  ),
  unica(
    'facil',
    '¿Qué riesgo tiene conectar muchos equipos en un mismo tomacorriente?',
    ['Sobrecarga y posible incendio', 'Ninguno', 'Que los equipos funcionen mejor'],
    0,
    'La sobrecarga calienta los cables y puede iniciar un incendio.',
  ),
  unica(
    'media',
    '¿Para qué sirve el interruptor diferencial?',
    [
      'Para aumentar el voltaje',
      'Para cortar la energía cuando detecta una fuga de corriente, como la que pasa por una persona',
      'Para encender las luces de emergencia',
    ],
    1,
    'El diferencial detecta fugas a tierra y corta la energía en milisegundos, lo que puede evitar una electrocución.',
  ),
  unica(
    'media',
    '¿Para qué sirve la puesta a tierra de un equipo?',
    [
      'Para que el equipo consuma menos energía',
      'Para que el equipo no se mueva',
      'Para desviar a tierra la corriente de una falla y proteger a las personas',
    ],
    2,
    'Si la carcasa se energiza por una falla, la puesta a tierra conduce la corriente y hace actuar las protecciones.',
  ),
  multiple(
    'media',
    '¿Cuáles son las cinco reglas de oro del trabajo eléctrico? Marca todas las correctas.',
    [
      'Trabajar rápido para estar menos tiempo expuesto',
      'Cortar todas las fuentes de tensión y bloquear',
      'Verificar la ausencia de tensión',
      'Poner a tierra y en cortocircuito, y señalizar la zona',
    ],
    [1, 2, 3],
    'Las cinco reglas son: corte efectivo, bloqueo, verificación de ausencia de tensión, puesta a tierra y en cortocircuito, y señalización de la zona.',
  ),
  vf(
    'media',
    'Una persona sin autorización puede abrir un tablero para resetear un interruptor si sabe cómo.',
    false,
    'Solo el personal autorizado y capacitado interviene tableros, según la R.M. 111-2013-MEM.',
  ),
  unica(
    'dificil',
    '¿Qué indica la clasificación en cal/cm² de la ropa de protección contra arco eléctrico?',
    [
      'El peso de la prenda',
      'La talla de la prenda',
      'La energía térmica del arco que la prenda puede soportar',
    ],
    2,
    'La ropa se elige según la energía incidente calculada para la tarea: a mayor energía, mayor clasificación.',
  ),
  unica(
    'dificil',
    '¿Cómo se identifican las herramientas aisladas para trabajos eléctricos?',
    [
      'Por tener mango de color rojo',
      'Por ser de metal brillante',
      'Con el símbolo del doble triángulo y la tensión máxima, por ejemplo 1000 V',
    ],
    2,
    'Las herramientas aisladas certificadas llevan el símbolo y la tensión de uso. El mango de color no garantiza aislamiento.',
  ),
  // Energías peligrosas
  unica(
    'facil',
    '¿Qué es una energía peligrosa?',
    [
      'Solo la electricidad de alta tensión',
      'La energía de las personas al trabajar',
      'Cualquier energía que pueda poner en marcha un equipo o liberarse y causar daño',
    ],
    2,
    'Además de la eléctrica, hay energía mecánica, hidráulica, neumática, térmica, química y gravitacional.',
  ),
  unica(
    'facil',
    '¿Qué energía tiene una carga suspendida o un brazo hidráulico levantado?',
    ['Química', 'Gravitacional', 'Luminosa'],
    1,
    'Una carga en altura puede caer por su propio peso. Se baja o se bloquea mecánicamente.',
  ),
  vf(
    'facil',
    'Una tubería con vapor o un equipo caliente también es una energía peligrosa.',
    true,
    'La energía térmica puede causar quemaduras. Se deja enfriar y se verifica la temperatura antes de intervenir.',
  ),
  unica(
    'media',
    '¿Cómo se controla la energía neumática de un equipo?',
    [
      'Desconectando solo la luz',
      'Cerrando y bloqueando la válvula de suministro y purgando el aire',
      'Tapando la salida con la mano',
    ],
    1,
    'Con la válvula bloqueada, todavía puede quedar aire a presión en las líneas: se purga antes de intervenir.',
  ),
  unica(
    'media',
    '¿Qué se hace con un resorte comprimido antes de intervenir un equipo?',
    [
      'Dejarlo como está',
      'Liberarlo o bloquearlo para que no se suelte',
      'Engrasarlo para que se mueva mejor',
    ],
    1,
    'Los resortes guardan energía mecánica que puede liberarse de golpe.',
  ),
  multiple(
    'media',
    '¿Cuáles son formas de energía residual? Marca todas las correctas.',
    [
      'Presión en una línea hidráulica',
      'El color de la máquina',
      'Carga en un condensador',
      'Una pieza que sigue girando por inercia',
    ],
    [0, 2, 3],
    'Después de cortar la fuente, la energía residual se libera o se bloquea antes de intervenir.',
  ),
  unica(
    'dificil',
    '¿Qué es un procedimiento específico de bloqueo de un equipo?',
    [
      'Un documento que indica todas las fuentes de energía del equipo y cómo aislar cada una',
      'Un permiso general para cualquier máquina',
      'La factura del equipo',
    ],
    0,
    'Cada equipo tiene sus puntos de aislamiento. El procedimiento evita olvidar una fuente.',
  ),
  // Procedimiento LOTO
  unica(
    'facil',
    '¿Qué dice la tarjeta de bloqueo?',
    ['«Equipo nuevo»', '«Peligro: no operar»', '«En venta»'],
    1,
    'La tarjeta advierte que el equipo está bloqueado y quién lo bloqueó. No reemplaza al candado.',
  ),
  unica(
    'facil',
    '¿Quién tiene la llave de tu candado de bloqueo?',
    ['Solo yo', 'Cualquier compañero', 'Se deja puesta en el candado'],
    0,
    'Cada candado tiene una sola llave, que guarda quien lo colocó. Así nadie más puede retirarlo.',
  ),
  vf(
    'facil',
    'Puedes usar tu candado de bloqueo para guardar tus cosas en el casillero.',
    false,
    'El candado de bloqueo se usa solo para bloquear energías; así se reconoce y no se confunde.',
  ),
  unica(
    'facil',
    '¿Qué es lo primero en el procedimiento de bloqueo?',
    [
      'Prepararse: identificar todas las fuentes de energía del equipo',
      'Retirar las guardas',
      'Empezar a reparar',
    ],
    0,
    'Antes de apagar hay que saber qué energías tiene el equipo y dónde se aíslan.',
  ),
  unica(
    'facil',
    '¿Qué es una persona afectada en un bloqueo?',
    [
      'Quien opera o trabaja cerca del equipo bloqueado y debe ser avisado',
      'Quien coloca el candado',
      'Un visitante sin relación con el equipo',
    ],
    0,
    'A las personas afectadas se les avisa antes del bloqueo y antes de volver a energizar.',
  ),
  unica(
    'media',
    '¿Cómo se bloquea un interruptor termomagnético?',
    [
      'Con cinta adhesiva',
      'Avisando de palabra que no lo suban',
      'Con un dispositivo de bloqueo que impide subirlo, más el candado y la tarjeta',
    ],
    2,
    'El dispositivo de bloqueo permite colocar el candado en interruptores que no tienen dónde ponerlo.',
  ),
  unica(
    'media',
    'Termina tu turno y el trabajo sigue. ¿Qué pasa con el bloqueo?',
    [
      'Retiras tu candado y te vas',
      'Se transfiere según el procedimiento: el que entra coloca su candado antes de que retires el tuyo',
      'Dejas tu candado y te llevas la llave a casa sin avisar',
    ],
    1,
    'El equipo nunca queda sin protección: el bloqueo se transfiere de forma ordenada.',
  ),
  vf(
    'media',
    'Una válvula de volante se bloquea con un dispositivo que cubre el volante, más el candado y la tarjeta.',
    true,
    'Los dispositivos de bloqueo de válvulas impiden girar el volante. La tarjeta sola no basta.',
  ),
  unica(
    'facil',
    'Ves a alguien intentando retirar un candado de bloqueo que no es suyo. ¿Qué haces?',
    ['Lo ayudo a retirarlo', 'No digo nada', 'Le pido que se detenga y aviso al supervisor'],
    2,
    'Retirar un candado ajeno puede energizar el equipo con una persona expuesta. Solo lo retira quien lo colocó.',
  ),
  unica(
    'media',
    '¿Qué se hace si un trabajador se fue y dejó su candado puesto?',
    [
      'Se sigue el procedimiento de retiro especial: se lo ubica y el supervisor autoriza el retiro después de verificar',
      'Se corta el candado sin avisar',
      'Se arranca el equipo con el candado puesto',
    ],
    0,
    'El retiro de un candado ajeno solo se hace con un procedimiento formal, para asegurar que esa persona no esté expuesta.',
  ),
  multiple(
    'media',
    '¿Qué debe saber un trabajador autorizado para bloquear? Marca todas las correctas.',
    [
      'Qué energías tiene el equipo',
      'Cómo aislar y bloquear cada una',
      'Cómo verificar la energía cero',
      'La contraseña del correo de su jefe',
    ],
    [0, 1, 2],
    'El trabajador autorizado está capacitado en el procedimiento de bloqueo de los equipos que interviene.',
  ),
  unica(
    'dificil',
    'Un contratista va a intervenir un equipo de la planta. ¿Cómo participa en el bloqueo?',
    [
      'Coloca sus propios candados junto con el personal de la planta, según el procedimiento acordado',
      'Usa los candados del personal de planta',
      'No bloquea porque no es de la empresa',
    ],
    0,
    'Los contratistas siguen el mismo procedimiento y cada uno se protege con su candado.',
  ),
  // Verificación de energía cero
  unica(
    'facil',
    '¿Qué significa energía cero?',
    [
      'Que el equipo está apagado desde el botón',
      'Que el equipo no tiene combustible',
      'Que el equipo no tiene ninguna energía que lo mueva o que pueda liberarse',
    ],
    2,
    'Energía cero es la condición que se verifica antes de intervenir; apagar desde el botón no basta.',
  ),
  unica(
    'facil',
    '¿Cómo compruebas que una máquina bloqueada no arranca?',
    [
      'La miro y confío',
      'Pregunto a otro si está apagada',
      'Intento arrancarla desde sus mandos, con todos fuera de peligro, y luego regreso los mandos a apagado',
    ],
    2,
    'La prueba de arranque confirma que el aislamiento funciona. Después se dejan los mandos en apagado.',
  ),
  vf(
    'facil',
    'Que la luz piloto del tablero esté apagada demuestra que no hay tensión.',
    false,
    'La luz piloto puede estar quemada. La ausencia de tensión se verifica con un detector probado.',
  ),
  unica(
    'media',
    '¿Por qué se prueba el detector de tensión antes y después de medir?',
    [
      'Para confirmar que el detector funciona y que la lectura de cero es real',
      'Para gastar menos batería',
      'Porque lo pide el fabricante del tablero',
    ],
    0,
    'Un detector descargado o dañado puede marcar cero en un circuito energizado.',
  ),
  unica(
    'media',
    '¿Qué se mide para verificar la ausencia de tensión en un circuito trifásico?',
    [
      'Solo una fase',
      'Entre todas las fases y entre cada fase y tierra',
      'Solo la temperatura del cable',
    ],
    1,
    'Se verifican todas las combinaciones, porque una sola fase energizada basta para electrocutar.',
  ),
  multiple(
    'media',
    '¿Qué se verifica antes de retirar los candados y energizar? Marca todas las correctas.',
    [
      'Que el trabajo terminó y las guardas están puestas',
      'Que las herramientas fueron retiradas',
      'Que nadie avisó a los operadores',
      'Que todas las personas están fuera de la zona de peligro',
    ],
    [0, 1, 3],
    'Antes de energizar se avisa a las personas afectadas y se confirma que nadie está expuesto.',
  ),
  unica(
    'media',
    'Al verificar, el equipo intenta moverse. ¿Qué haces?',
    [
      'Sigo con el trabajo con más cuidado',
      'Retiro mi candado',
      'Detengo todo, no intervengo y reviso el aislamiento con el supervisor',
    ],
    2,
    'Si el equipo responde, alguna energía no está aislada. No se interviene hasta corregirlo.',
  ),
  unica(
    'dificil',
    '¿Para qué se pone a tierra y en cortocircuito una línea eléctrica desenergizada?',
    [
      'Para proteger al trabajador si la línea se energiza por error o por inducción',
      'Para que la línea pese menos',
      'Para medir mejor la tensión',
    ],
    0,
    'La puesta a tierra y en cortocircuito desvía la corriente y hace actuar las protecciones si la línea se energiza.',
  ),
  vf(
    'dificil',
    'Después de verificar la energía cero, se puede retirar el candado para hacer una prueba sin seguir el procedimiento.',
    false,
    'Las pruebas con energía siguen un procedimiento: se retira a todos, se energiza de forma controlada y se vuelve a bloquear.',
  ),
  unica(
    'dificil',
    '¿Qué peligro tiene un condensador grande después de cortar la energía?',
    [
      'Ninguno: se descarga al apagar',
      'Puede conservar una carga que da una descarga eléctrica',
      'Puede explotar siempre',
    ],
    1,
    'Los condensadores se descargan con el método indicado y se verifica la ausencia de tensión antes de tocarlos.',
  ),
];
