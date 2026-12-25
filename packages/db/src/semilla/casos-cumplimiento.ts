// Casos prácticos de DATOS, RISST y TCAL en 2 partes (T-132 #555): tres decisiones cada uno.
// Contenido de muestra.
import type { LECTURAS_CUMPLIMIENTO } from './lecturas-cumplimiento.js';
import { decision } from './partes.js';

export const CASOS_CUMPLIMIENTO = {
  DATOS: [
    [
      '<p>Trabajas en la oficina de una obra. Te piden armar la lista de trabajadores para el seguro.</p>',
      decision(
        '¿Qué datos pides?',
        [
          ['Todos los que se puedan, por si acaso', 'Solo se piden los necesarios.'],
          ['Solo los que el seguro necesita', 'Es el principio de proporcionalidad.'],
          ['Los que cada uno quiera dar', 'Faltarían datos necesarios para el seguro.'],
        ],
        1,
      ),
      decision(
        'Tu jefe pregunta cómo enviarás la lista. ¿Qué respondes?',
        [
          ['Por el canal autorizado de la empresa', 'Así llega solo a quien la necesita.'],
          [
            'Por el grupo de WhatsApp de la obra, para avanzar',
            'La vería gente que no la necesita.',
          ],
          ['Desde mi correo personal', 'No es un canal autorizado para datos de trabajadores.'],
        ],
        0,
      ),
      decision(
        'Un compañero ve la lista y te pide el teléfono de Carla. ¿Qué haces?',
        [
          ['Se lo doy, son compañeros', 'El teléfono personal es un dato de Carla.'],
          ['Se lo doy solo si me dice que es urgente', 'La urgencia no reemplaza su autorización.'],
          ['No se lo doy y le consulto a Carla', 'Ella decide quién tiene su teléfono.'],
        ],
        2,
      ),
      '<p>Pediste lo necesario, lo enviaste bien y respetaste a Carla. Así se cuidan los datos.</p>',
    ],
    [
      '<p>Es viernes, 5:40 de la tarde. Llega un correo de tu gerente: «Paga esta factura ahora. Es confidencial, no llames».</p>',
      decision(
        '¿Qué te hace dudar?',
        [
          ['Que llegó un viernes', 'El día no indica un engaño.'],
          ['Que es corto y va directo al tema', 'Un correo corto puede ser real.'],
          ['La prisa y que pide no llamar', 'Quieren que actúes sin confirmar.'],
        ],
        2,
      ),
      decision(
        '¿Qué haces primero?',
        [
          ['Llamo a mi gerente al número que ya conozco', 'Confirmas por otro canal, seguro.'],
          ['Respondo el correo para preguntar', 'Le escribirías a quien te engaña.'],
          ['Pago, porque es urgente', 'La urgencia es parte del engaño.'],
        ],
        0,
      ),
      decision(
        'Tu gerente no envió nada. Recuerdas que abriste el enlace del correo. ¿Qué haces?',
        [
          ['Borro el correo y no digo nada', 'Callar le da más tiempo al atacante.'],
          ['Aviso a TI de inmediato', 'Pueden contener el daño a tiempo.'],
          ['Espero a ver si pasa algo', 'Cada minuto cuenta: avisa ya.'],
        ],
        1,
      ),
      '<p>Dudaste, confirmaste y avisaste. Un aviso a tiempo protege a toda la empresa.</p>',
    ],
  ],
  RISST: [
    [
      '<p>Diego empieza hoy. Es de una empresa contratista y recibe el reglamento en su celular. Te pregunta: «¿Esto también es para mí?».</p>',
      decision(
        '¿Qué le respondes?',
        [
          [
            'No, es solo para el personal de planta',
            'También alcanza a contratistas y visitantes.',
          ],
          ['Sí, es para todos', 'Todos lo conocen y lo cumplen.'],
          ['Solo si trabajas en altura', 'Se aplica a todas las tareas.'],
        ],
        1,
      ),
      decision(
        'Diego lee una parte que no entiende. ¿Qué debe hacer?',
        [
          ['Firmar ahora y leerla con calma otro día', 'Sin entenderlo, no podrá cumplirlo.'],
          ['Saltarse esa parte', 'Puede ser justo la que lo proteja.'],
          ['Preguntar a su supervisor o al comité', 'Ellos se la explican.'],
        ],
        2,
      ),
      decision(
        'Le piden mover un montacargas. Nunca ha manejado uno. ¿Qué hace?',
        [
          ['Avisa y no lo opera', 'Solo opera quien está capacitado y autorizado.'],
          ['Lo mueve despacio', 'Ir despacio no reemplaza la capacitación.'],
          ['Lo mueve con un compañero de guía', 'Sigue sin estar autorizado.'],
        ],
        0,
      ),
      '<p>Diego ya sabe qué exigir, qué cumplir y a quién preguntar.</p>',
    ],
    [
      '<p>Una caja cae de un estante, a un metro de Elena. Nadie se lastima.</p>',
      decision(
        '¿Qué debe hacer Elena?',
        [
          ['Reportarlo', 'Así se corrige la causa antes de un accidente.'],
          ['Nada, porque no hubo heridos', 'La próxima caja podría lastimar a alguien.'],
          ['Guardar la caja y seguir', 'La causa seguiría ahí.'],
        ],
        0,
      ),
      decision(
        'Un compañero le dice: «No reportes, te van a sancionar». ¿Es verdad?',
        [
          ['Sí, mejor callar', 'Callar mantiene el peligro.'],
          [
            'Solo si el jefe se molesta con el reporte',
            'La protección no depende del ánimo del jefe.',
          ],
          ['No: la ley protege a quien reporta', 'Reportar es tu derecho y tu deber.'],
        ],
        2,
      ),
      decision(
        'Elena vuelve y ve que todo el estante se inclina hacia el pasillo. ¿Qué hace?',
        [
          ['Lo sostiene con fuerza hasta que llegue ayuda', 'Podría caerle encima.'],
          [
            'Se aleja, aleja a los demás y avisa',
            'Ante un peligro grave, puedes parar y alejarte.',
          ],
          ['Termina su tarea rápido', 'Nada vale más que tu vida.'],
        ],
        1,
      ),
      '<p>Reportó, se alejó y avisó. El comité y su empresa ahora pueden corregir la causa.</p>',
    ],
  ],
  TCAL: [
    [
      '<p>Hay que reparar una baranda en el almacén. Tu compañero ya trajo el equipo de soldar.</p>',
      decision(
        '¿Qué preguntas primero?',
        [
          ['¿Cuánto demora?', 'Antes del tiempo está la seguridad.'],
          ['¿Se puede hacer sin calor o en el taller?', 'Evitar el calor es el mejor control.'],
          ['¿Quién trae el extintor?', 'Hace falta, pero antes busca evitar el riesgo.'],
        ],
        1,
      ),
      decision(
        'Hay que soldar ahí mismo. A 5 metros hay cajas de cartón. ¿Qué haces?',
        [
          ['Las dejo: están lejos', 'Las chispas pueden rodar varios metros.'],
          ['Las mojo un poco', 'Se secan y arden igual.'],
          [
            'Las retiro a 11 metros o las cubro con una manta ignífuga',
            'Así las chispas no encuentran qué encender.',
          ],
        ],
        2,
      ),
      decision(
        'El área está lista, pero el permiso aún no está firmado. ¿Qué haces?',
        [
          ['Espero la firma', 'Sin permiso no se empieza.'],
          ['Avanzo y lo firman después', 'El permiso va antes de la primera chispa.'],
          ['Empiezo si está el vigía', 'El vigía no reemplaza el permiso.'],
        ],
        0,
      ),
      '<p>Evitaste, despejaste y esperaste la firma. Así se suelda sin incendios.</p>',
    ],
    [
      '<p>Eres el vigía de fuego. El soldador trabaja en una plataforma y tú tienes el extintor listo.</p>',
      decision(
        'Te piden: «Alcánzame unas herramientas, no tardas nada». ¿Qué haces?',
        [
          ['Voy rápido', 'Un fuego puede empezar en ese momento.'],
          ['Voy y dejo el extintor', 'El extintor no vigila solo.'],
          ['Me quedo en mi puesto', 'El vigía solo vigila.'],
        ],
        2,
      ),
      decision(
        'Una chispa cae sobre un trapo y sale humo. ¿Qué haces?',
        [
          ['Detengo el trabajo y uso el extintor', 'Un fuego se controla mejor al empezar.'],
          ['Espero a ver si se apaga', 'Puede crecer en segundos.'],
          [
            'Lo piso varias veces hasta que deje de salir humo',
            'Puedes quemarte y esparcir las brasas.',
          ],
        ],
        0,
      ),
      decision(
        'La soldadura terminó y todos se van a almorzar. ¿Qué haces?',
        [
          [
            'Doy una mirada, veo todo apagado y me voy con ellos',
            'Puede quedar una brasa encendida.',
          ],
          ['Me quedo el tiempo que indica el permiso', 'Vigilas que nada se encienda después.'],
          ['Dejo el extintor y me voy', 'Nadie vería si empieza el fuego.'],
        ],
        1,
      ),
      '<p>No dejaste tu puesto y actuaste a tiempo. El área quedó segura.</p>',
    ],
  ],
} satisfies Record<keyof typeof LECTURAS_CUMPLIMIENTO, [string[], string[]]>;
