// EXCAV · T-166 (#613): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000023',
  codigo: 'EXCAV',
  titulo: 'Excavaciones y zanjas',
  categoria: 'Seguridad',
  nivel: 'intermedio',
  obligatorio: false,
  alto_riesgo: true,
  duracion_min: 18,
  portada: '/muestra/cursos/excav.jpg',
  descripcion: muestra(
    'Por qué se derrumba una zanja, qué revisar antes de entrar y cuándo salir. Este curso te enseña a reconocer y prevenir. No te habilita a operar: eso exige práctica presencial y autorización de tu empresa.',
  ),
  aprendizajes: [
    'Reconocer las señales de un posible derrumbe',
    'Saber qué hacer si aparece una tubería o un cable enterrado',
    'Comprobar la protección, la escalera y el aire antes de entrar',
    'Actuar sin exponerte si alguien queda atrapado',
  ],
  habilidades: ['Prevención de derrumbes', 'Control de accesos', 'Respuesta ante emergencias'],
};

export const LECTURAS = [
  [
    parrafo(
      'Al excavar, la tierra pierde el apoyo que la sostenía. Puede caer <strong>de golpe y sin avisar</strong>. Un metro cúbico puede pesar tanto como un auto.',
    ),
    aviso(
      'Este curso te enseña a reconocer y prevenir. <strong>No te habilita a operar:</strong> eso exige práctica presencial y autorización de tu empresa.',
    ),
    seccion(
      '1. Qué hace caer una pared',
      lista(
        '<strong>Agua:</strong> lluvia, una fuga o agua del subsuelo.',
        '<strong>Peso cerca del borde:</strong> tierra acumulada, tubos, volquetes o máquinas.',
        '<strong>Vibración:</strong> tránsito, compactadoras o un sismo.',
        '<strong>Terreno ya removido:</strong> rellenos o zanjas antiguas.',
        '<strong>Tiempo:</strong> el sol y el aire también cambian el suelo.',
      ),
      parrafo(
        'Una zanja <strong>baja</strong> también puede derrumbarse, sobre todo encima de alguien agachado.',
      ),
    ),
    seccion(
      '2. Antes de excavar',
      '<ol><li>Ten el <strong>permiso de excavación</strong> completo y firmado.</li><li><strong>Ubica las redes</strong> de agua, desagüe, gas, electricidad y comunicaciones. Un plano antiguo no basta: se confirma con las empresas de servicios.</li><li>Retira del borde lo que pueda caer: piedras, materiales sueltos o árboles inestables.</li><li>Haz evaluar los muros, postes y edificios vecinos.</li><li>Pon barreras y señales.</li></ol>',
      parrafo(
        'No se excava con máquina cerca de una red si no se cortó antes su energía y se cerró su paso.',
      ),
    ),
    seccion(
      '3. Si aparece una tubería o un cable',
      '<ol><li><strong>Para todo</strong> el trabajo, no solo la máquina.</li><li>No lo toques, no lo muevas ni lo golpees. Trátalo como activo.</li><li>Aléjate con tu equipo y no dejes que otros se acerquen.</li><li>Avisa al prevencionista y espera su indicación.</li></ol>',
      parrafo(
        '¿Huele a gas? Aleja a todos, no enciendas nada que produzca chispas y llama a los bomberos: <strong>116</strong>.',
      ),
    ),
    seccion(
      '4. El borde se respeta',
      parrafo('En construcción, la Norma G.050 pide estas distancias:'),
      tabla(
        ['Qué', 'Distancia del borde'],
        ['Tierra excavada, en terreno estable', '<strong>2 m o más</strong>'],
        ['Barreras', '<strong>1.80 m</strong> como mínimo'],
        ['Barreras, si hay vibración o peso de vehículos', '<strong>3 m</strong> como mínimo'],
      ),
      lista(
        'Son mínimos. En un suelo débil o una zanja muy profunda, la persona responsable fija más distancia.',
        'En la vía pública, las señales se ven de día y llevan <strong>luces rojas de noche</strong>.',
        'No saltes la zanja ni camines por el borde. Usa el paso señalizado.',
      ),
    ),
    seccion(
      '5. Señales de alerta',
      tabla(
        ['Qué ves', 'Qué puede significar'],
        ['Grietas en el suelo, cerca del borde', 'La pared empieza a separarse'],
        ['Agua en el fondo o en las paredes', 'El suelo pierde resistencia'],
        ['Terrones que caen o un hueco en la pared', 'El derrumbe puede haber empezado'],
        ['Un puntal torcido o una tabla que se dobla', 'La protección está cediendo'],
      ),
      parrafo(
        'Ante cualquiera de ellas: <strong>salgan todos, no dejen entrar a nadie y avisen</strong>. No esperes una segunda señal: puede no haberla.',
      ),
    ),
    aviso(
      '<strong>Que ayer no haya pasado nada no prueba que hoy sea segura.</strong> El suelo cambia cada día.',
    ),
    MAS,
  ],
  [
    parrafo(
      'Nadie entra a una excavación si no tiene <strong>protección</strong> y si la persona responsable no la <strong>revisó</strong>.',
    ),
    seccion(
      '1. Tres formas de proteger',
      tabla(
        ['Protección', 'Cómo funciona'],
        ['<strong>Talud</strong>', 'Las paredes se cortan inclinadas, para que no caigan'],
        ['<strong>Entibado</strong>', 'Tablas y puntales sostienen las paredes'],
        ['<strong>Caja metálica</strong>', 'Protege a quien trabaja dentro de ella'],
      ),
      lista(
        'La define un profesional, según el <strong>estudio de suelos</strong>, la profundidad, el agua y lo que haya cerca.',
        'Trabaja solo dentro de la parte protegida.',
        'No quites ni muevas un puntal porque estorba. Pide que la persona responsable decida.',
      ),
      parrafo(
        'Como referencia internacional, OSHA (Estados Unidos) pide protección desde 1.50 m de profundidad, salvo en roca estable. No es una norma peruana ni significa que una zanja más baja sea segura.',
      ),
    ),
    seccion(
      '2. La revisión',
      parrafo('La hace la persona responsable, con experiencia en excavaciones:'),
      lista(
        'Cada día, <strong>antes de que alguien entre</strong>.',
        'Después de una <strong>lluvia</strong>, un <strong>sismo</strong> o una <strong>vibración</strong> fuerte.',
        'Cuando aparece una señal de alerta o cambia algo cerca.',
      ),
      parrafo('Se revisan las paredes, el borde, el agua, la protección, la escalera y el aire.'),
    ),
    seccion(
      '3. Entrar y salir',
      parrafo('En construcción, la Norma G.050 pide para la escalera:'),
      tabla(
        ['Punto', 'Requisito'],
        ['¿Desde cuándo?', 'Desde <strong>1.20 m</strong> de profundidad'],
        ['¿Cuántas?', 'Una más por cada <strong>7.60 m</strong> de zanja'],
        ['¿Qué tan alta?', 'Sobresale <strong>1 m</strong> como mínimo sobre el terreno'],
        ['¿Cómo queda?', 'Sujeta, para que no se mueva'],
      ),
      parrafo(
        'No bajes por los puntales, en la cuchara de la máquina ni saltando. La escalera también es tu salida rápida: mantenla libre.',
      ),
    ),
    seccion(
      '4. El aire y el asistente',
      lista(
        'Antes de entrar se comprueba que el <strong>aire se pueda renovar</strong>. En una zanja se acumulan gases de motores, desagües o fugas.',
        'No dejes motores encendidos junto a la zanja.',
        'Un <strong>asistente</strong> se queda arriba, en contacto con quienes están abajo. No baja ni hace otra tarea.',
        'Si la excavación es un <strong>espacio confinado</strong>, se aplica además ese procedimiento: permiso, medición y rescate. Mira el curso de espacios confinados.',
      ),
    ),
    seccion(
      '5. Fuera cuando trabaja la máquina',
      lista(
        'Nadie se queda dentro mientras la máquina excava ni durante el <strong>relleno</strong>.',
        'Nadie se pone <strong>debajo</strong> de la cuchara, ni de un tubo que baja.',
        'Usa casco, chaleco y botas, y lo que pida la evaluación de riesgos.',
      ),
    ),
    seccion(
      '6. Si alguien queda atrapado',
      '<ol><li><strong>No entres.</strong> Puede haber otro derrumbe.</li><li><strong>Aleja del borde</strong> a las personas y las máquinas.</li><li>Llama a los bomberos, <strong>116</strong>, y al SAMU, <strong>106</strong>. Di la dirección y cuántas personas son.</li><li>Señala desde lejos <strong>el punto exacto</strong> donde estaba.</li><li>Háblale, para que sepa que la ayuda está en camino.</li></ol>',
      parrafo('No la jales ni uses la máquina para sacarla: puedes causarle un daño mayor.'),
    ),
    aviso(
      '<strong>Si te piden entrar sin protección, no entres y avisa.</strong> Ante un peligro inminente puedes interrumpir el trabajo: artículo 63 de la Ley 29783.',
    ),
    parrafo('Fuente de las medidas para construcción: Norma G.050, numeral 23.'),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Trujillo, una calle angosta. Tu cuadrilla va a renovar una tubería de agua. La excavadora ya está en el lugar y los vecinos quieren que terminen pronto.</p>',
    decision(
      'El plano de las redes tiene diez años. ¿Qué propones?',
      [
        [
          'Empezar por donde el plano no marca nada',
          'Pueden haber instalado otras redes en estos diez años.',
        ],
        ['Confirmar con las empresas de servicios', 'Ellas saben qué instalaron y por dónde pasa.'],
        [
          'Excavar lento, con alguien que mire la cuchara',
          'Cuando se ve la red, la cuchara ya puede haberla golpeado.',
        ],
      ],
      1,
    ),
    decision(
      'A un metro de profundidad asoma un tubo que nadie conoce. Parece seco y abandonado. ¿Qué hacen?',
      [
        [
          'Darle un golpe suave para saber si está vacío',
          'Puede llevar gas o cables. Un golpe puede romperlo.',
        ],
        [
          'Dejarlo a un lado y seguir cavando a mano',
          'También a mano se puede dañar, y nadie sabe qué lleva.',
        ],
        ['Parar todo, alejarse y avisar', 'Se trata como activo hasta que se confirme qué es.'],
      ],
      2,
    ),
    decision(
      'Era un tubo de gas, y la empresa ya lo aseguró y autorizó a seguir. Ahora, ¿dónde ponen la tierra que sale?',
      [
        [
          'En un volquete, estacionado lejos del borde',
          'Se retira el peso y la calle queda libre.',
        ],
        [
          'Junto al borde, en un montón bajo y largo',
          'Aunque sea bajo, su peso empuja la pared y puede caer adentro.',
        ],
        [
          'Mitad a cada lado, para repartir el peso',
          'Así se cargan las dos paredes en lugar de una.',
        ],
      ],
      0,
    ),
    '<p>El trabajo tomó un día más. Marcaron el tubo en el plano para que la próxima cuadrilla sepa que está ahí.</p>',
  ],
  [
    '<p>Cusco, 7 de la mañana. Vas a instalar un tubo en una zanja de dos metros, con entibado. Anoche hubo un temblor.</p>',
    decision(
      'Ayer aprobaron la zanja y hoy se ve igual. ¿Qué hacen?',
      [
        [
          'Esperan una nueva revisión de la responsable',
          'Un sismo puede aflojar el suelo y los puntales sin que se note.',
        ],
        ['Entran, porque el entibado sigue en su lugar', 'Puede verse bien y haber perdido apoyo.'],
        [
          'Baja primero uno y avisa si ve algo raro',
          'Esa persona queda expuesta. La revisión se hace antes de entrar.',
        ],
      ],
      0,
    ),
    decision(
      'La responsable aprobó el ingreso. Al bajar el tubo, un puntal estorba. ¿Qué haces?',
      [
        ['Lo saco un momento y lo vuelvo a poner', 'La pared puede caer en ese momento.'],
        [
          'Lo corro un poco, mientras otro sostiene la tabla',
          'Nadie puede sostener el empuje de la tierra.',
        ],
        [
          'Salgo y pido a la responsable que lo resuelva',
          'Cambiar la protección requiere un plan, con la zanja vacía.',
        ],
      ],
      2,
    ),
    decision(
      'Al lado, en la zanja de otra empresa, la tierra atrapa a un trabajador hasta la cintura. Te pide que lo jales. ¿Qué haces?',
      [
        [
          'Le lanzo una soga y lo jalamos entre varios',
          'La tierra aprieta mucho. Jalarlo puede lesionarlo y hacer caer el borde.',
        ],
        [
          'Llamo al 116 y al 106, y le hablo desde lejos',
          'Llega el equipo preparado y nadie más queda atrapado.',
        ],
        [
          'Bajo solo a quitarle la tierra de las piernas',
          'Otro derrumbe podría atraparlos a los dos.',
        ],
      ],
      1,
    ),
    '<p>Los bomberos aseguraron las paredes y lo sacaron con vida. Tu cuadrilla mantuvo a todos lejos del borde y apagó las máquinas.</p>',
  ],
] as const;
