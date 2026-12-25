// Casos prácticos de RESP, RUIDO, ERGO, FATIGA y EVAC en 2 partes (T-130 #551): tres decisiones cada uno.
// Contenido de muestra.
import type { LECTURAS_SALUD } from './lecturas-salud.js';
import { decision } from './partes.js';

export const CASOS_SALUD = {
  RESP: [
    [
      '<p>En el patio van a cortar bloques de concreto en seco. Se levanta una nube de polvo y Julio, a tu lado, trabaja sin protección. Te dice: «Casi ni se ve».</p>',
      decision(
        '¿Qué peligro hay en ese polvo?',
        [
          ['Ninguno, si no tiene olor ni me hace toser', 'El polvo más dañino no huele ni se ve.'],
          [
            'Puede tener sílice y causar silicosis',
            'El polvo fino de concreto llega a lo profundo del pulmón y el daño no se cura.',
          ],
          ['Solo ensucia la ropa', 'También se respira y se acumula en los pulmones.'],
        ],
        1,
      ),
      decision(
        '¿Qué control propones primero?',
        [
          [
            'Cortar con agua para que no se levante el polvo',
            'Controla el polvo donde nace y protege a todos.',
          ],
          ['Dar mascarillas quirúrgicas', 'No sellan en la cara ni son respiradores.'],
          ['Trabajar más rápido', 'El polvo sigue ahí para todos.'],
        ],
        0,
      ),
      decision(
        'Después deben limpiar un tanque cerrado donde el medidor indica poco oxígeno. Julio quiere entrar con su respirador con filtros. ¿Qué haces?',
        [
          ['Lo dejo entrar, pero solo unos minutos', 'Sin oxígeno puede desmayarse en segundos.'],
          ['Le doy filtros nuevos', 'Ningún filtro agrega oxígeno.'],
          [
            'Lo detengo y aviso al supervisor',
            'Solo entra personal autorizado, con un equipo que suministra aire.',
          ],
        ],
        2,
      ),
      '<p>Reconociste el contaminante, controlaste el polvo en su origen y evitaste una entrada mortal.</p>',
    ],
    [
      '<p>Vas a pintar con solvente. En el almacén encuentras un respirador de media cara con filtros para polvo. Hoy no te afeitaste.</p>',
      decision(
        '¿Sirven esos filtros?',
        [
          [
            'No: necesito cartuchos para vapores orgánicos',
            'Los vapores atraviesan un filtro de partículas. El cartucho correcto es el negro.',
          ],
          [
            'Sí, si están nuevos y los cambio al terminar la tarea',
            'Aunque sean nuevos, no retienen vapores.',
          ],
          ['Sí, si uso dos', 'Duplicarlos no los convierte en cartuchos químicos.'],
        ],
        0,
      ),
      decision(
        'Ya tienes el cartucho correcto. ¿Qué haces con la barba de dos días?',
        [
          ['Ajusto más las bandas', 'El vello sigue abriendo espacios en el borde.'],
          [
            'Me afeito y verifico el sello antes de entrar',
            'Sin sello, el aire contaminado entra por los bordes.',
          ],
          ['Me pongo una tela debajo', 'La tela también rompe el sello.'],
        ],
        1,
      ),
      decision(
        'A media tarea sientes olor a solvente. ¿Qué haces?',
        [
          ['Termino, me falta poco', 'Ya estás respirando el vapor.'],
          [
            'Me quito el respirador un momento para ventilarme',
            'Dentro de la zona te expones más.',
          ],
          ['Salgo de la zona y cambio los cartuchos', 'El olor indica que pueden estar saturados.'],
        ],
        2,
      ),
      '<p>Elegiste bien, sellaste bien y saliste a tiempo. Ahora lávalo y guárdalo limpio y seco.</p>',
    ],
  ],
  RUIDO: [
    [
      '<p>Instalaron una compresora nueva junto a tu puesto. Para hablar con Rosa, que está a un metro, tienes que gritar. Al salir del turno te zumban los oídos.</p>',
      decision(
        '¿Qué te dice eso?',
        [
          ['Que me voy a acostumbrar', 'El oído no se acostumbra: va perdiendo audición.'],
          [
            'Que hay demasiado ruido y debo reportarlo',
            'Gritar a un metro y el zumbido son señales de alerta.',
          ],
          ['Que la compresora es nueva y se suavizará', 'Mientras tanto, el daño se acumula.'],
        ],
        1,
      ),
      decision(
        'La medición marca 88 dB(A). ¿Cuánto tiempo se permite sin protección?',
        [
          ['8 horas', 'Ese es el tiempo para 85 dB(A).'],
          ['6 horas', 'Con 3 dB más, el tiempo baja a la mitad.'],
          ['4 horas', 'Cada 3 dB más reducen el tiempo a la mitad: de 8 a 4 horas.'],
        ],
        2,
      ),
      decision(
        '¿Qué solución protege mejor a todos?',
        [
          [
            'Encerrar la compresora y darle mantenimiento',
            'Reduce el ruido en la fuente, para todos.',
          ],
          ['Poner música para taparlo', 'Suma más ruido.'],
          [
            'Que cada uno se tape los oídos cuando le moleste',
            'Unos minutos sin protección cuentan mucho.',
          ],
        ],
        0,
      ),
      '<p>Reportaste a tiempo y la empresa actuó sobre la máquina. Mientras tanto, todos usan protección auditiva.</p>',
    ],
    [
      '<p>Entras a la sala de esmerilado, señalizada con un círculo azul con orejeras. Tienes tapones de espuma y acabas de manipular piezas con grasa.</p>',
      decision(
        '¿Qué haces antes de ponerte los tapones?',
        [
          ['Me lavo las manos', 'La suciedad puede causar una infección en el oído.'],
          ['Los mojo para que entren', 'Se colocan secos y enrollados.'],
          ['Los corto para que no molesten', 'Cortados no sellan.'],
        ],
        0,
      ),
      decision(
        'Ya los tienes puestos, pero escuchas casi igual que antes. ¿Qué haces?',
        [
          ['Sigo: algo protegerán', 'Si el ruido no baja, no sellaron.'],
          ['Les pongo algodón encima', 'El algodón casi no reduce el ruido.'],
          [
            'Salgo, los enrollo de nuevo, estiro la oreja y los sostengo',
            'Debes notar que el ruido baja y tu voz suena hueca.',
          ],
        ],
        2,
      ),
      decision(
        'Rosa te hace señas: quiere decirte algo. ¿Qué haces?',
        [
          [
            'Me quito un solo tapón y por un momento',
            'Unos minutos sin protección reducen mucho su efecto.',
          ],
          ['Salimos de la zona para conversar', 'Así nadie se expone.'],
          ['Le grito más fuerte', 'No te oirá bien y ambos siguen en el ruido.'],
        ],
        1,
      ),
      '<p>Manos limpias, buen sello y protección todo el tiempo. Al terminar, bota los tapones de espuma.</p>',
    ],
  ],
  ERGO: [
    [
      '<p>Marta arma piezas en una mesa baja. Trabaja doblada, repite el mismo giro de muñeca todo el turno y desde hace una semana siente hormigueo en la mano.</p>',
      decision(
        '¿Qué debe hacer Marta con el hormigueo?',
        [
          ['Esperar a que pase', 'Esperar puede volverlo una lesión.'],
          [
            'Avisar hoy a su supervisor y al médico ocupacional',
            'Avisar pronto permite tratarlo y corregir el puesto.',
          ],
          ['Tomar un calmante y seguir', 'Quita el dolor, no la causa.'],
        ],
        1,
      ),
      decision(
        '¿Qué cambio ayuda más?',
        [
          ['Una faja lumbar', 'No corrige la mesa ni la muñeca.'],
          [
            'Pedirle que trabaje más rápido para que tenga una pausa más larga',
            'Más ritmo es más repetición.',
          ],
          [
            'Subir la mesa a la altura de sus codos y cambiar la herramienta',
            'El trabajo se adapta a la persona.',
          ],
        ],
        2,
      ),
      decision(
        'En su pausa activa, un estiramiento le causa dolor. ¿Qué hace?',
        [
          ['Se detiene y lo consulta', 'Se estira hasta sentir tensión, nunca dolor.'],
          ['Fuerza un poco más', 'Puede empeorar la lesión.'],
          ['Deja de hacer pausas para siempre', 'Las pausas ayudan si son suaves.'],
        ],
        0,
      ),
      '<p>Marta avisó a tiempo, su mesa quedó a su medida y ahora alterna tareas durante el turno.</p>',
    ],
    [
      '<p>Llega un pedido al almacén: una caja sin etiqueta de peso está en el suelo y debe ir a un estante, al otro lado del pasillo.</p>',
      decision(
        '¿Qué haces primero?',
        [
          [
            'La levanto rápido para no cansarme',
            'Un tirón con un peso desconocido lesiona la espalda.',
          ],
          ['Me pongo una faja y la levanto', 'La faja no te da más fuerza.'],
          [
            'La muevo un poco para probar el peso y despejo el camino',
            'Planificar evita sorpresas.',
          ],
        ],
        2,
      ),
      decision(
        'Calculas que pesa unos 40 kg. ¿Cómo la trasladas?',
        [
          [
            'Con una carretilla o una transpaleta',
            'Supera el límite: 25 kg para hombres y 15 kg para mujeres.',
          ],
          ['Solo, pero despacio', 'La velocidad no reduce el peso sobre tu espalda.'],
          ['Arrastrándola con la espalda doblada', 'Sobrecarga la zona lumbar.'],
        ],
        0,
      ),
      decision(
        'Queda una caja de 10 kg. Debes girar para dejarla en la mesa. ¿Cómo giras?',
        [
          [
            'Giro solo el tronco, porque la caja pesa poco',
            'Girar cargado daña la espalda, aunque pese poco.',
          ],
          [
            'Muevo los pies, con la caja pegada al cuerpo',
            'Así gira todo el cuerpo y la espalda queda recta.',
          ],
          [
            'Estiro los brazos para llegar antes',
            'Alejar la carga aumenta el esfuerzo de la espalda.',
          ],
        ],
        1,
      ),
      '<p>Probaste el peso, usaste ayuda mecánica y giraste con los pies. Tu espalda te lo agradece.</p>',
    ],
  ],
  FATIGA: [
    [
      '<p>Son las 3 de la mañana. Pedro conduce un camión por una vía larga y recta. Bosteza, le pesan los ojos y no recuerda los últimos metros.</p>',
      decision(
        '¿Qué le está pasando?',
        [
          [
            'Está aburrido',
            'Una vía monótona baja la alerta, pero estas señales son de somnolencia.',
          ],
          ['Tiene señales de somnolencia', 'Además, entre las 2 y las 6 el riesgo es mayor.'],
          ['Es normal en el turno de noche', 'Que sea frecuente no lo hace seguro.'],
        ],
        1,
      ),
      decision(
        '¿Qué debe hacer Pedro?',
        [
          [
            'Detenerse en un lugar seguro y avisar',
            'El sueño llega aunque se esfuerce: hay que parar.',
          ],
          ['Subir la música, abrir la ventana y seguir', 'Solo lo esconde unos minutos.'],
          ['Acelerar para llegar antes', 'Un microsueño a mayor velocidad es peor.'],
        ],
        0,
      ),
      decision(
        'Al inicio del turno, tú lo viste cabecear en la charla. ¿Qué debiste hacer?',
        [
          ['Hacerle una broma', 'El riesgo sigue ahí.'],
          ['Darle un café y dejarlo salir', 'El café no elimina el sueño.'],
          ['Avisar al supervisor para que lo evalúe antes de operar', 'No es acusar: es prevenir.'],
        ],
        2,
      ),
      '<p>Pedro se detuvo y avisó. Llegó más tarde, pero llegó.</p>',
    ],
    [
      '<p>Mañana empiezas el turno de noche como operador de cargador. Estás resfriado y te recetaron un antialérgico que da sueño.</p>',
      decision(
        'Hoy debes dormir de día. ¿Cómo preparas tu descanso?',
        [
          ['Con la televisión encendida', 'La luz y el ruido cortan el sueño.'],
          [
            'Con unas cervezas para dormir más rápido',
            'El alcohol da sueño, pero empeora el descanso.',
          ],
          [
            'Con el cuarto oscuro, sin ruido y avisando a mi familia',
            'Dormir de día cuesta más: el ambiente ayuda.',
          ],
        ],
        2,
      ),
      decision(
        'Antes de empezar, ¿qué haces con lo del medicamento?',
        [
          ['Lo informo antes de operar', 'El médico ocupacional indica si puedes operar.'],
          ['No lo digo para no perder el turno', 'Pones en riesgo tu vida y la de tu equipo.'],
          ['Tomo un energizante para compensar', 'No quita el efecto ni reemplaza el sueño.'],
        ],
        0,
      ),
      decision(
        'Te asignan otra tarea y tienes un descanso. ¿Cuánto debe durar una siesta?',
        [
          ['Una hora o más', 'Puedes despertar torpe y desorientado.'],
          ['De 15 a 20 minutos', 'Recuperas la atención sin entrar en sueño profundo.'],
          ['Ninguna: mejor sigo y salgo antes', 'Saltarte el descanso acumula fatiga.'],
        ],
        1,
      ),
      '<p>Descansaste, avisaste a tiempo y nadie corrió riesgo. Reportar no es una falta.</p>',
    ],
  ],
  EVAC: [
    [
      '<p>Suena la alarma mientras estás en el segundo piso con un proveedor que visita la planta por primera vez. El pasillo principal empieza a llenarse de humo.</p>',
      decision(
        '¿Qué haces primero?',
        [
          [
            'Recojo mi laptop y mi casaca mientras sale el resto',
            'Perder segundos puede atraparte.',
          ],
          [
            'Salgo de inmediato y llevo al proveedor conmigo',
            'Los visitantes no conocen las rutas.',
          ],
          ['Llamo el ascensor para el proveedor', 'Puede detenerse entre pisos.'],
        ],
        1,
      ),
      decision(
        'El humo bloquea tu ruta. ¿Por dónde sales?',
        [
          ['Por la ruta alterna señalizada en verde', 'Por eso debes conocer más de una salida.'],
          ['Cruzo el humo corriendo y aguantando la respiración', 'El humo asfixia y no deja ver.'],
          ['Me quedo a esperar en la oficina', 'Si hay otra ruta segura, evacúa.'],
        ],
        0,
      ),
      decision(
        'Llegan a una puerta cerrada. ¿Qué haces antes de abrirla?',
        [
          ['La empujo con fuerza', 'Puede haber fuego al otro lado.'],
          ['Grito para saber si hay alguien al otro lado', 'No te dice si hay fuego.'],
          ['La toco con el dorso de la mano', 'Si está caliente, no la abras y busca otra salida.'],
        ],
        2,
      ),
      '<p>Llegaron al punto de reunión y avisaste a la brigada que el proveedor está contigo. El conteo está completo.</p>',
    ],
    [
      '<p>Estás en el almacén de una planta cerca del mar, entre estantes altos. Empieza a temblar muy fuerte y te cuesta mantenerte de pie. La salida está lejos.</p>',
      decision(
        '¿Qué haces?',
        [
          ['Corro a la salida', 'Muchas lesiones ocurren al correr mientras tiembla.'],
          ['Me quedo junto a los estantes', 'La mercadería puede caerte encima.'],
          [
            'Me alejo de los estantes, voy a la zona segura y me protejo',
            'Lejos de lo que puede caer, espera a que pase.',
          ],
        ],
        2,
      ),
      decision(
        'Terminó el movimiento. Hay poca luz y huele a gas. ¿Qué haces?',
        [
          ['Prendo la luz para ver mejor por dónde salgo', 'Una chispa puede encender el gas.'],
          [
            'Salgo con calma y aviso del olor',
            'Sin llamas ni interruptores, y atento a las réplicas.',
          ],
          ['Busco la fuga con un encendedor', 'Provocarías una explosión.'],
        ],
        1,
      ),
      decision(
        'El sismo fue muy fuerte y estás en la costa. ¿Qué sigue?',
        [
          [
            'Voy con la brigada a una zona alta, por la ruta de tsunami',
            'No se espera la alerta oficial para alejarse del mar.',
          ],
          ['Vuelvo por mis cosas', 'Nadie regresa hasta que lo autoricen.'],
          ['Me acerco a la playa a mirar', 'El mar puede llegar en minutos.'],
        ],
        0,
      ),
      '<p>Te protegiste, saliste con calma y te alejaste del mar. Practícalo en cada simulacro.</p>',
    ],
  ],
} satisfies Record<keyof typeof LECTURAS_SALUD, [string[], string[]]>;
