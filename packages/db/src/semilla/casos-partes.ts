// Casos prácticos de los cursos en 2 partes (T-127): tres decisiones cada uno. Contenido de muestra.
import { decision } from './partes.js';

export const CASOS = {
  SST: [
    [
      '<p>Llegas a tu turno en el almacén. En el pasillo hay un charco de aceite, justo por donde pasan todos. Carlos viene caminando con una caja que no lo deja ver el piso.</p>',
      decision(
        '¿Qué haces primero?',
        [
          ['Lo esquivo y sigo a mi puesto', 'El peligro sigue ahí y Carlos puede caer.'],
          [
            'Detengo a Carlos y señalizo el charco',
            'Evitas la caída y proteges a todos mientras llega la limpieza.',
          ],
          [
            'Le tomo una foto y la envío al final del turno',
            'Reportar tarde deja a todos expuestos.',
          ],
        ],
        1,
      ),
      decision(
        'Ya está señalizado. ¿Cuál es el peligro y cuál es el riesgo?',
        [
          [
            'El peligro es el aceite y el riesgo es que alguien resbale',
            'El peligro puede causar daño; el riesgo es qué tan probable y grave es ese daño.',
          ],
          [
            'El peligro es que alguien resbale y el riesgo es el aceite del piso',
            'El peligro es la fuente del daño: aquí, el aceite en el piso.',
          ],
          ['Son lo mismo', 'Si los confundes, no sabrás qué controlar.'],
        ],
        0,
      ),
      decision(
        'El aceite gotea de un montacargas. ¿Qué control es mejor?',
        [
          [
            'Dar zapatos antideslizantes a todos',
            'El EPP es la última barrera: el aceite seguiría en el piso.',
          ],
          ['Poner un cartel permanente', 'Advierte, pero no quita el peligro.'],
          ['Reparar la fuga', 'Eliminar el peligro es siempre el primer control.'],
        ],
        2,
      ),
      '<p>Viste el peligro, evaluaste el riesgo y pediste eliminar la causa. Así se previene un accidente.</p>',
    ],
    [
      '<p>Es el primer día de Lucía en la línea de envasado. Su compañero le dice: «Aprende mirando, es fácil». La guarda de la máquina está abierta.</p>',
      decision(
        'Lucía no sabe cómo hacer la tarea de forma segura. ¿Qué debe hacer?',
        [
          ['Probar despacio y aprender sola', 'Sin conocer los peligros, puede lesionarse.'],
          ['Imitar a su compañero, que lleva años en el puesto', 'Puede copiar un acto inseguro.'],
          [
            'Pedir su inducción y preguntar al supervisor',
            'Es su derecho conocer los peligros y controles de su puesto.',
          ],
        ],
        2,
      ),
      decision(
        'Al acercarse, la manga de Lucía roza la faja, pero no se lastima. ¿Qué hacen?',
        [
          [
            'Reportan el incidente de inmediato',
            'Pudo ser una lesión grave. Reportarlo permite corregir la causa.',
          ],
          ['No dicen nada: no pasó nada', 'La próxima vez podría perder la mano.'],
          [
            'Lo comentan en el almuerzo para que todos sepan',
            'Si no se reporta, nadie corrige la causa.',
          ],
        ],
        0,
      ),
      decision(
        '¿Qué se busca al investigar lo ocurrido?',
        [
          ['Encontrar y sancionar a quien lo reportó', 'Nadie puede ser sancionado por reportar.'],
          [
            'Saber por qué la guarda estaba abierta',
            'Se busca la causa de fondo, con un responsable y un plazo.',
          ],
          ['Cerrar el caso rápido', 'Sin causa ni medidas, se repetirá.'],
        ],
        1,
      ),
      '<p>Lucía preguntó, reportó y ayudó a corregir la causa. Ahora la línea es más segura para todos.</p>',
    ],
  ],
  EPP: [
    [
      '<p>Te piden esmerilar una pieza metálica. Hay chispas, partículas y un ruido de más de 85 dB. Sobre la mesa hay varios equipos.</p>',
      decision(
        '¿Con qué proteges tus ojos y tu rostro?',
        [
          ['Solo con la careta facial', 'Las partículas pueden entrar por los bordes.'],
          [
            'Con lentes de seguridad y, encima, la careta facial',
            'La careta se usa sobre los lentes, no en su lugar.',
          ],
          ['Con mis lentes de medida', 'No resisten impactos ni protegen los lados.'],
        ],
        1,
      ),
      decision(
        '¿Y tus oídos?',
        [
          ['Me pongo algodón', 'No está certificado ni reduce el ruido lo suficiente.'],
          [
            'Me tapo solo cuando el ruido moleste de verdad',
            'Unos minutos sin protección reducen mucho la del turno.',
          ],
          [
            'Uso tapones u orejeras durante toda la tarea',
            'Con más de 85 dB, la protección es obligatoria.',
          ],
        ],
        2,
      ),
      decision(
        'Un compañero te ofrece guantes grandes y sueltos. ¿Qué haces?',
        [
          [
            'No los uso: pido los que indica el procedimiento',
            'Un guante holgado puede quedar atrapado en el disco.',
          ],
          [
            'Los uso: son más cómodos y protegen mejor que nada',
            'Cerca de partes que giran, pueden jalar tu mano.',
          ],
          ['Los ajusto con cinta', 'La cinta no evita que se enganchen.'],
        ],
        0,
      ),
      '<p>Elegiste cada equipo según el peligro. Recuerda: el EPP funciona junto con las guardas y el procedimiento.</p>',
    ],
    [
      '<p>Antes de entrar a la planta, revisas tu equipo. Tu casco tiene una fisura muy fina. Ayer le cayó una herramienta encima.</p>',
      decision(
        '¿Qué haces con el casco?',
        [
          ['Lo pego con cinta y sigo', 'La cinta no le devuelve la resistencia.'],
          [
            'Lo uso solo por hoy y mañana a primera hora lo reporto',
            'Un EPP dañado no se usa ni un turno más.',
          ],
          [
            'Lo reporto y pido su reemplazo antes de entrar',
            'Una fisura o un golpe fuerte bastan para cambiarlo.',
          ],
        ],
        2,
      ),
      decision(
        'Ya tienes casco nuevo. En la zona de pintura sientes olor a solvente dentro del respirador. ¿Qué haces?',
        [
          [
            'Salgo de la zona y cambio el filtro o el respirador',
            'El olor indica que el filtro ya no retiene el contaminante.',
          ],
          ['Lo aprieto más y continúo', 'El filtro saturado sigue dejando pasar el vapor.'],
          ['Respiro por la boca', 'Igual inhalas el contaminante.'],
        ],
        0,
      ),
      decision(
        'Termina el turno. ¿Dónde dejas tu EPP?',
        [
          ['En la luneta del auto', 'El sol y el calor degradan el plástico.'],
          ['Limpio, en el lugar seco designado', 'Así estará en buen estado mañana.'],
          ['Se lo presto a quien entra en el turno siguiente', 'El EPP es personal: no se presta.'],
        ],
        1,
      ),
      '<p>Revisaste, cambiaste a tiempo y guardaste bien. Tu equipo está listo para protegerte mañana.</p>',
    ],
  ],
  ALT: [
    [
      '<p>Vas a cambiar una luminaria a 5 metros de altura. Tienes tu arnés y tu compañero te espera abajo. Hay prisa por terminar.</p>',
      decision(
        'Al revisar el arnés, encuentras una costura rota. ¿Qué haces?',
        [
          [
            'Lo retiro de servicio, lo reporto y pido otro',
            'Una costura rota puede ceder en la caída.',
          ],
          ['Le hago un nudo y subo', 'Un nudo no reemplaza la costura y debilita la correa.'],
          [
            'Lo uso esta vez: es un trabajo de solo cinco minutos',
            'Una caída toma menos de un segundo.',
          ],
        ],
        0,
      ),
      decision(
        'Ya tienes un arnés en buen estado. ¿Dónde te anclas?',
        [
          ['A la tubería que está cerca', 'No está hecha para resistir una caída.'],
          [
            'A la baranda, a la altura de mis pies',
            'Caerías más distancia, y la baranda puede ceder.',
          ],
          [
            'Al punto de anclaje certificado, sobre mi cabeza',
            'Resiste 5,000 lb y acorta la caída.',
          ],
        ],
        2,
      ),
      decision(
        'Debes pasar a otro anclaje. ¿Cómo lo haces?',
        [
          ['Me suelto un momento y camino rápido', 'En ese momento nada te protege.'],
          [
            'Engancho la segunda línea antes de soltar la primera',
            'Así estás conectado el 100 % del tiempo.',
          ],
          [
            'Le pido a mi compañero que me sujete mientras cambio de punto',
            'Una persona no puede detener tu caída.',
          ],
        ],
        1,
      ),
      '<p>Inspeccionaste, anclaste bien y nunca te soltaste. La prisa no vale una caída.</p>',
    ],
    [
      '<p>Rosa y Miguel van a pintar un muro. El andamio está armado, pero no tiene tarjeta de inspección. El cielo está nublado y corre viento.</p>',
      decision(
        '¿Qué hacen con el andamio?',
        [
          ['Lo usan: se ve firme', 'A simple vista no se detectan todas las fallas.'],
          ['No suben y piden que lo inspeccionen', 'Sin tarjeta de inspección, no se usa.'],
          ['Sube solo Miguel, con arnés, para probar si resiste', 'Pones en riesgo a una persona.'],
        ],
        1,
      ),
      decision(
        'Ya tiene tarjeta verde y están arriba. Empieza a llover fuerte. ¿Qué hacen?',
        [
          ['Terminan rápido lo que falta', 'La superficie mojada y el viento aumentan el riesgo.'],
          [
            'Piden que muevan el andamio bajo techo con ellos encima',
            'Nunca se mueve con personas encima.',
          ],
          [
            'Suspenden el trabajo y bajan por la escalera de acceso',
            'Se vuelve solo después de evaluar de nuevo las condiciones.',
          ],
        ],
        2,
      ),
      decision(
        'Al bajar, Miguel resbala y queda colgado de su arnés. Está consciente. ¿Qué hace Rosa?',
        [
          [
            'Activa el plan de rescate y le pide que mueva las piernas',
            'Suspendido corre peligro: hay que bajarlo lo antes posible.',
          ],
          ['Espera a que se recupere y suba solo', 'Cada minuto suspendido empeora su estado.'],
          ['Corta la línea para que baje', 'Caería al piso.'],
        ],
        0,
      ),
      '<p>Miguel recibe atención médica aunque diga que se siente bien. El plan de rescate, listo desde el inicio, hizo la diferencia.</p>',
    ],
  ],
  LOTO: [
    [
      '<p>En el taller, una prensa dejó de funcionar. El operador presionó el botón de parada y te pide que saques la pieza atascada. La luz piloto está apagada.</p>',
      decision(
        '¿Es seguro meter la mano?',
        [
          [
            'Sí, porque la luz está apagada y nada se mueve',
            'El foco puede estar quemado: no demuestra que no haya energía.',
          ],
          ['Sí, porque presionó la parada', 'Apagado no es bloqueado: alguien puede encenderla.'],
          [
            'No: hay que aislar, bloquear y verificar',
            'Solo la energía cero comprobada permite intervenir.',
          ],
        ],
        2,
      ),
      decision(
        'Además de la electricidad, ¿qué otra energía revisas en la prensa?',
        [
          [
            'La presión hidráulica y la parte levantada',
            'Ambas pueden mover la prensa sin corriente.',
          ],
          [
            'Ninguna: sin corriente, la prensa no puede moverse',
            'La presión y el peso siguen ahí después del corte.',
          ],
          ['Solo la temperatura', 'Es importante, pero no es lo que puede aplastarte.'],
        ],
        0,
      ),
      decision(
        'Un compañero toca un cable pelado y no puede soltarse. ¿Qué haces?',
        [
          ['Lo jalo del brazo', 'La corriente pasaría también por ti.'],
          ['Corto la energía primero y pido ayuda', 'Solo entonces puedes acercarte y auxiliarlo.'],
          ['Le echo agua', 'El agua conduce la electricidad.'],
        ],
        1,
      ),
      '<p>Reconociste cada energía y no confiaste en un botón. Eso te mantiene con vida.</p>',
    ],
    [
      '<p>Vas a cambiar la faja de un transportador con Elena, técnica de una empresa contratista. Ya avisaron al operador y apagaron el equipo.</p>',
      decision(
        '¿Quién coloca candado?',
        [
          ['Solo yo, que soy de la planta', 'Elena quedaría sin protección propia.'],
          [
            'Cada uno coloca el suyo',
            'Una persona, un candado, una llave. Los contratistas también.',
          ],
          ['Basta con una tarjeta', 'La tarjeta avisa, pero no impide encender.'],
        ],
        1,
      ),
      decision(
        'Los candados están puestos. ¿Cómo confirman la energía cero?',
        [
          [
            'Miden que no haya tensión e intentan arrancar el equipo, con todos lejos',
            'Así comprueban que el aislamiento funciona. Luego regresan los mandos a apagado.',
          ],
          ['Confían en los candados', 'Pudo quedar otra fuente sin aislar.'],
          ['Esperan cinco minutos', 'El tiempo no garantiza que la energía se libere.'],
        ],
        0,
      ),
      decision(
        'Terminó tu turno y el trabajo sigue. ¿Qué haces con tu candado?',
        [
          [
            'Lo dejo puesto, me llevo la llave y regreso mañana temprano a retirarlo',
            'Nadie podría energizar el equipo cuando corresponda.',
          ],
          ['Le dejo mi llave a Elena', 'La llave es personal: no se entrega.'],
          [
            'Espero a que quien entra ponga el suyo y recién retiro el mío',
            'Así el equipo nunca queda sin bloqueo.',
          ],
        ],
        2,
      ),
      '<p>Cada uno puso su candado, verificaron y transfirieron bien el bloqueo. Nadie quedó expuesto.</p>',
    ],
  ],
  INC: [
    [
      '<p>En el comedor, una cafetera enchufada empieza a echar humo y aparece una llama pequeña. Hay un extintor de agua y otro de CO₂. La salida está detrás de ti.</p>',
      decision(
        '¿Qué haces primero?',
        [
          ['Aviso y activo la alarma', 'Así todos se ponen a salvo y llega ayuda.'],
          ['Busco a quién le pertenece la cafetera', 'Pierdes los segundos más importantes.'],
          ['Abro las ventanas y la puerta', 'El aire puede avivar el fuego.'],
        ],
        0,
      ),
      decision(
        '¿Qué extintor eliges?',
        [
          ['El de agua', 'En un equipo energizado, el agua puede electrocutarte.'],
          ['Cualquiera: todos sirven', 'Cada extintor sirve solo para algunas clases de fuego.'],
          ['El de CO₂', 'Sirve para fuegos de equipos eléctricos y no conduce la corriente.'],
        ],
        2,
      ),
      decision(
        'Lo usaste, pero la llama llega al techo. ¿Qué haces?',
        [
          [
            'Voy por otro extintor más grande y sigo',
            'El fuego ya no es pequeño: te pone en peligro.',
          ],
          ['Dejo todo, evacúo y llamo al 116', 'Cuando el fuego crece, tu vida es lo primero.'],
          ['Le echo agua', 'El equipo puede seguir energizado.'],
        ],
        1,
      ),
      '<p>Avisaste, elegiste bien y supiste cuándo salir. Esa última decisión es la más importante.</p>',
    ],
    [
      '<p>Suena la alarma mientras trabajas en una oficina del segundo piso. Tu mochila está en otro ambiente y en el pasillo empieza a entrar humo.</p>',
      decision(
        '¿Qué haces?',
        [
          ['Voy por mi mochila', 'Pierdes tiempo y puedes quedar atrapado.'],
          ['Espero a ver si es un simulacro', 'Toda alarma se atiende como real.'],
          ['Dejo todo, salgo y cierro la puerta sin llave', 'Cerrarla frena el humo y el fuego.'],
        ],
        2,
      ),
      decision(
        'Hay más humo en el pasillo, pero ves la salida. ¿Cómo avanzas?',
        [
          ['Agachado, por la ruta señalizada', 'Cerca del suelo hay más aire limpio.'],
          [
            'De pie y corriendo, para salir antes',
            'El humo caliente se acumula arriba y puedes caer.',
          ],
          ['Tomo el ascensor', 'Puede detenerse o abrirse frente al fuego.'],
        ],
        0,
      ),
      decision(
        'Llegas al punto de reunión y falta Jorge. ¿Qué haces?',
        [
          ['Regreso a buscarlo, porque conozco el camino', 'Serías otra persona en peligro.'],
          [
            'Aviso de inmediato a la brigada',
            'Ellos informan a los bomberos, que tienen el equipo para entrar.',
          ],
          ['Me voy a casa', 'También te contarían como desaparecido.'],
        ],
        1,
      ),
      '<p>Saliste a tiempo, por la ruta correcta, y avisaste. Vuelve solo cuando lo autoricen.</p>',
    ],
  ],
} satisfies Record<string, [string[], string[]]>;
