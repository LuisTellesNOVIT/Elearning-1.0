// Casos prácticos de PREV, CONF, MATPEL y MANDEF en 2 partes (T-131 #553): tres decisiones cada uno.
// Contenido de muestra.
import type { LECTURAS_RIESGO } from './lecturas-riesgo.js';
import { decision } from './partes.js';

export const CASOS_RIESGO = {
  PREV: [
    [
      '<p>Es tu primer día en una obra. Antes de empezar, recorres el área con Rosa, tu supervisora.</p>',
      decision(
        'Ves un charco en el pasillo y ninguna señal. ¿Qué es?',
        [
          ['Un acto inseguro', 'El acto lo comete una persona. Esto está en el entorno.'],
          ['Una condición insegura', 'Está en el entorno y puede causar una caída.'],
          ['Algo normal en una obra', 'Es un riesgo de caída y se debe corregir.'],
        ],
        1,
      ),
      decision(
        'Más adelante, una cinta roja rodea una zona. Tu camino es más corto por ahí. ¿Qué haces?',
        [
          ['Paso rápido por debajo', 'La cinta roja prohíbe el ingreso: hay un peligro.'],
          ['Paso si no veo a nadie', 'El peligro sigue ahí aunque no haya nadie.'],
          ['Doy la vuelta', 'Solo entra el personal autorizado para esa tarea.'],
        ],
        2,
      ),
      decision(
        'Un compañero corta concreto y se levanta polvo. ¿Qué tipo de riesgo es?',
        [
          ['Químico: el polvo puede dañar los pulmones', 'El polvo de sílice causa silicosis.'],
          [
            'Ninguno: ensucia la ropa, pero se limpia con agua',
            'El polvo de sílice daña los pulmones para siempre.',
          ],
          ['Psicosocial', 'Ese riesgo viene de la organización del trabajo y las relaciones.'],
        ],
        0,
      ),
      '<p>Reconociste los riesgos antes de empezar. Haz este recorrido todos los días.</p>',
    ],
    [
      '<p>Deben cambiar una lámpara a 5 metros de altura. Tu compañero ya trajo la escalera y dice: «Son dos minutos, para qué tanto papel».</p>',
      decision(
        '¿Qué control buscas primero?',
        [
          ['Usar casco y guantes', 'El equipo de protección es la última barrera.'],
          ['Poner un cartel', 'El cartel advierte, pero el peligro sigue ahí.'],
          [
            'Ver si la lámpara se puede bajar y cambiar desde el piso',
            'Si nadie sube, nadie se cae: eliminaste el peligro.',
          ],
        ],
        2,
      ),
      decision(
        'No se puede bajar: hay que subir. ¿Qué necesitas antes de empezar?',
        [
          [
            'El permiso firmado y sus controles listos',
            'El permiso confirma que los controles están en su lugar.',
          ],
          ['Hacerlo rápido', 'La prisa no quita el riesgo de caída.'],
          [
            'Que alguien sostenga la escalera todo el tiempo',
            'Eso no reemplaza el permiso ni sus controles.',
          ],
        ],
        0,
      ),
      decision(
        'Ya con el permiso, encuentras una baranda suelta. ¿Qué haces?',
        [
          ['Me apoyo con cuidado', 'Puede ceder y hacerte caer.'],
          [
            'Detengo la tarea, señalizo y aviso',
            'Las condiciones cambiaron: se corrige y se vuelve a evaluar.',
          ],
          [
            'Termino rápido y aviso después al supervisor',
            'Mientras tanto, tú u otra persona pueden caer.',
          ],
        ],
        1,
      ),
      '<p>Buscaste el mejor control, exigiste el permiso y te detuviste a tiempo.</p>',
    ],
  ],
  CONF: [
    [
      '<p>Van a limpiar un tanque que estuvo cerrado tres meses. Está vacío y no huele a nada. Iván dice: «Está limpio, entremos».</p>',
      decision(
        '¿Qué le respondes?',
        [
          [
            '«Entremos juntos y rápido: no huele a nada»',
            'Muchos gases no huelen y la falta de oxígeno no se nota.',
          ],
          ['«Nadie entra hasta medir el aire»', 'Solo el detector dice si el aire es seguro.'],
          ['«Entra tú y me avisas»', 'Puede desmayarse en segundos.'],
        ],
        1,
      ),
      decision(
        'Llega la persona capacitada con el detector. ¿Cómo debe medir?',
        [
          [
            'Desde afuera: arriba, al medio y abajo',
            'Unos gases suben y otros se quedan en el fondo.',
          ],
          ['Solo en la entrada', 'El fondo puede tener otro aire.'],
          [
            'Entrando despacio, con el detector en la mano',
            'Se expone a una atmósfera desconocida.',
          ],
        ],
        0,
      ),
      decision(
        'El detector marca 17 % de oxígeno. ¿Qué se hace?',
        [
          ['Entrar por poco tiempo', 'Está por debajo de 19.5 %: puede desmayarte.'],
          ['Echar oxígeno puro', 'El oxígeno puro aumenta el riesgo de incendio.'],
          ['Ventilar con aire limpio y volver a medir', 'Solo se entra con valores aceptables.'],
        ],
        2,
      ),
      '<p>Nadie entró a ciegas. Medir antes les salvó la vida.</p>',
    ],
    [
      '<p>Eres el vigía de un tanque. Adentro trabaja Marco, con arnés y línea de vida. El permiso está firmado y el aire se midió.</p>',
      decision(
        'Te llaman del almacén: «Ven un minuto, es urgente». ¿Qué haces?',
        [
          ['Voy y regreso rápido', 'Marco se quedaría sin nadie que lo cuide.'],
          ['Le aviso a Marco y voy', 'Si el vigía se retira, primero deben salir todos.'],
          ['Me quedo en mi puesto', 'El vigía nunca deja su puesto mientras hay alguien adentro.'],
        ],
        2,
      ),
      decision(
        'Marco dice por radio que está mareado. ¿Qué haces?',
        [
          ['Ordeno que salga y aviso al supervisor', 'El mareo puede indicar que el aire cambió.'],
          ['Le digo que descanse adentro', 'Sigue respirando el mismo aire.'],
          ['Espero a que suene la alarma para estar seguro', 'Cada segundo cuenta: que salga ya.'],
        ],
        0,
      ),
      decision(
        'Marco se desmaya antes de salir. ¿Qué haces?',
        [
          ['Entro por él', 'El mismo aire puede desmayarte: serían dos víctimas.'],
          [
            'Activo el rescate y lo saco con el trípode, desde afuera',
            'El arnés y la línea permiten sacarlo sin entrar.',
          ],
          ['Busco a otro compañero para que entre', 'También se expone sin equipo.'],
        ],
        1,
      ),
      '<p>Te quedaste en tu puesto y lo sacaste sin arriesgar a nadie más.</p>',
    ],
  ],
  MATPEL: [
    [
      '<p>Necesitas un desengrasante. En el estante hay un bidón con un rombo de colores y, al lado, una botella de gaseosa con un líquido transparente.</p>',
      decision(
        '¿Qué haces con la botella de gaseosa?',
        [
          ['La huelo para saber qué es', 'Podría dañarte con solo respirarla.'],
          [
            'No la uso: la aparto y la reporto',
            'Sin etiqueta no se sabe qué es, y alguien podría tomarla.',
          ],
          [
            'La uso si es transparente y parece agua',
            'Muchos productos peligrosos son transparentes.',
          ],
        ],
        1,
      ),
      decision(
        'El bidón tiene un 3 en el cuadrante rojo. ¿Qué te advierte?',
        [
          [
            'Se enciende con facilidad',
            'Rojo es inflamabilidad y 3 es un riesgo alto: lejos de chispas y calor.',
          ],
          ['Es corrosivo', 'El rojo indica inflamabilidad.'],
          ['No se debe mezclar con agua', 'Eso lo indica la W tachada, en el cuadrante blanco.'],
        ],
        0,
      ),
      decision(
        'Vas a usarlo por primera vez. ¿Cómo eliges los guantes?',
        [
          ['Los de látex que tengo a la mano', 'Algunos productos atraviesan el látex en minutos.'],
          ['Los más gruesos', 'Importa el material, no solo el grosor.'],
          ['Leo la hoja de seguridad', 'Indica el material adecuado para ese producto.'],
        ],
        2,
      ),
      '<p>Leíste antes de abrir. Esa es la mejor protección.</p>',
    ],
    [
      '<p>Llegas al almacén y ves un líquido en el piso, al pie de un estante. No sabes de qué envase salió.</p>',
      decision(
        '¿Qué haces primero?',
        [
          ['Lo limpio con un trapo antes de que se extienda', 'No sabes qué es ni cómo reacciona.'],
          ['Le echo agua', 'Algunos productos reaccionan con el agua.'],
          ['Me alejo, aviso y aíslo la zona', 'Primero protégete. Después se identifica.'],
        ],
        2,
      ),
      decision(
        'Lo identifican: es un poco de ácido. Tienes el equipo indicado y sabes usar el kit. ¿Qué haces?',
        [
          [
            'Lo rodeo con absorbente y lo recojo como residuo peligroso',
            'Primero se contiene, para que no se extienda.',
          ],
          ['Lo empujo al desagüe', 'Contamina y puede reaccionar en las tuberías.'],
          ['Le echo lejía', 'Lejía con ácido libera un gas tóxico.'],
        ],
        0,
      ),
      decision(
        'Descubren la causa: el ácido estaba en la repisa más alta, junto a una base. ¿Qué propones?',
        [
          [
            'Dejarlo ahí, pero con la tapa bien cerrada',
            'Si cae, puede salpicar la cara y reaccionar.',
          ],
          [
            'Pasarlo a una repisa baja, con bandeja y lejos de las bases',
            'Una fuga queda contenida y no se mezcla.',
          ],
          ['Pasar los dos a la repisa baja', 'Siguen juntos y pueden reaccionar.'],
        ],
        1,
      ),
      '<p>Respondiste al derrame y corregiste la causa para que no se repita.</p>',
    ],
  ],
  MANDEF: [
    [
      '<p>Son las 6 de la mañana. Debes llevar a tres compañeros al frente de trabajo. Están apurados.</p>',
      decision(
        '¿Qué haces antes de subir a la camioneta?',
        [
          [
            'Doy la vuelta de 360° y la anoto en la lista',
            'Así ves fugas, llantas dañadas o personas cerca.',
          ],
          ['Enciendo el motor para que caliente mientras reviso', 'Primero, la vuelta completa.'],
          ['Pregunto si ayer funcionaba bien', 'Se revisa al inicio de cada turno.'],
        ],
        0,
      ),
      decision(
        'El líquido de frenos está bajo. Te dicen: «Ve despacio, es cerca». ¿Qué haces?',
        [
          ['Voy despacio', 'Puede haber una fuga y quedarte sin frenos.'],
          ['No salgo: lo reporto y pido otra', 'Si algo falla, el vehículo no sale.'],
          [
            'Relleno el líquido, pruebo el pedal y salgo',
            'Si hay una fuga, volverá a faltar en el camino.',
          ],
        ],
        1,
      ),
      decision(
        'Llega otra camioneta, ya revisada, y solo tiene tres asientos libres. Se suma un cuarto compañero que quiere ir en la tolva. ¿Qué haces?',
        [
          ['Lo llevo, pero despacio', 'Puede caer incluso a baja velocidad.'],
          ['Le pido que vaya sentado y se sujete bien', 'Nadie viaja en la tolva.'],
          ['No lo llevo así: hago otro viaje', 'Cada pasajero va en un asiento, con cinturón.'],
        ],
        2,
      ),
      '<p>No te dejaste ganar por la prisa. Todos viajaron seguros.</p>',
    ],
    [
      '<p>Manejas una camioneta por una vía de tierra dentro de la mina. Adelante trabaja un camión minero.</p>',
      decision(
        'Necesitas pasar cerca del camión. ¿Qué haces?',
        [
          ['Toco la bocina y paso', 'No sabes si el operador te oyó o te vio.'],
          [
            'Pido autorización por radio y espero la respuesta',
            'El operador debe confirmar que te vio.',
          ],
          ['Paso rápido por detrás', 'Ahí está uno de sus puntos ciegos.'],
        ],
        1,
      ),
      decision(
        'Más adelante hay una bajada larga. ¿Cómo la bajas?',
        [
          ['En neutro, para ahorrar combustible', 'Pierdes el freno de motor y el control.'],
          ['Pisando el freno todo el tiempo', 'Se recalienta y deja de responder.'],
          ['Con marcha baja y freno de motor', 'Controlas la velocidad sin recalentar los frenos.'],
        ],
        2,
      ),
      decision(
        'Al estacionar, rozas una berma. No hay daños. ¿Qué haces?',
        [
          ['Lo reporto', 'Permite corregir la causa antes de un accidente.'],
          ['Sigo, porque no pasó nada', 'La próxima vez puede ser peor.'],
          ['Lo cuento al final de la semana', 'Se reporta de inmediato.'],
        ],
        0,
      ),
      '<p>Te anticipaste, controlaste la bajada y reportaste. Eso es manejo defensivo.</p>',
    ],
  ],
} satisfies Record<keyof typeof LECTURAS_RIESGO, [string[], string[]]>;
