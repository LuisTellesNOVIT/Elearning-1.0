// IZAJE · T-166 (#613): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000022',
  codigo: 'IZAJE',
  titulo: 'Izaje de cargas y señalero',
  categoria: 'Seguridad',
  nivel: 'intermedio',
  obligatorio: false,
  alto_riesgo: true,
  duracion_min: 18,
  portada: '/muestra/cursos/izaje.jpg',
  descripcion: muestra(
    'Qué revisar antes de levantar una carga, cómo se dan las señales y por qué nadie se pone debajo. Este curso te enseña a reconocer y prevenir. No te habilita a operar: eso exige práctica presencial y autorización de tu empresa.',
  ),
  aprendizajes: [
    'Reconocer eslingas, grilletes y ganchos que no se deben usar',
    'Comprobar el peso, la capacidad y la zona antes de izar',
    'Entender las señales de mano básicas y la señal de parada',
    'Mantenerte fuera de la zona donde la carga puede caer',
  ],
  habilidades: ['Inspección de aparejos', 'Señales de izaje', 'Control de la zona'],
};

export const LECTURAS = [
  [
    parrafo(
      'Izar es levantar, mover y bajar una carga con un equipo: una grúa, un puente grúa o un tecle. Casi todo lo que evita un accidente se hace <strong>antes de levantarla</strong>.',
    ),
    aviso(
      'Este curso te enseña a reconocer y prevenir. <strong>No te habilita a operar:</strong> eso exige práctica presencial y autorización de tu empresa.',
    ),
    seccion(
      '1. Planifica la maniobra',
      tabla(
        ['Pregunta', 'Qué se comprueba'],
        [
          '¿Cuánto pesa?',
          'El peso real: en la placa, la ficha o con el fabricante. Se suman el gancho y los aparejos',
        ],
        [
          '¿La grúa puede?',
          'Su tabla de carga. Mientras más lejos está la carga, menos puede levantar',
        ],
        ['¿Hay permiso?', 'El permiso de izaje, si tu obra o planta lo pide'],
        ['¿Quién participa?', 'Solo personas entrenadas y autorizadas operan y dan señales'],
      ),
      parrafo(
        'En construcción, la Norma G.050 pone un tope: <strong>80 % de la capacidad</strong> de la grúa para ese radio. El radio es la distancia entre el centro de giro de la grúa y la carga.',
      ),
    ),
    seccion(
      '2. Revisa cada aparejo antes de usarlo',
      tabla(
        ['Aparejo', 'No se usa si ves…'],
        [
          '<strong>Eslinga de tela</strong>',
          'Cortes, quemaduras, costuras rotas o una etiqueta que no se lee',
        ],
        ['<strong>Cable de acero</strong>', 'Alambres rotos, óxido, dobleces marcados o nudos'],
        ['<strong>Cadena</strong>', 'Eslabones estirados, gastados, deformados o con grietas'],
        ['<strong>Grillete</strong>', 'Deformaciones, o un pasador que no rosca hasta el fondo'],
        [
          '<strong>Gancho</strong>',
          'Un pestillo que falta o no cierra, grietas, o boca abierta de más',
        ],
      ),
      parrafo(
        '¿Encontraste un daño? <strong>Retíralo de inmediato</strong>, sepáralo para que nadie lo use y avisa. No lo repares con nudos, alambre ni pernos.',
      ),
    ),
    seccion(
      '3. Engancha bien',
      lista(
        'Usa <strong>guantes de cuero</strong>.',
        'Engancha en los puntos previstos para izar. Si no los hay, el responsable define dónde, según el centro de gravedad.',
        'Pon el ojal de la eslinga en el centro del gancho.',
        'Protege la eslinga de los filos de la carga.',
        'Saca las manos antes de que la eslinga se tense.',
        'Mientras <strong>más abierta</strong> queda la eslinga, <strong>más se esfuerza</strong>. Respeta el ángulo que indica su tabla.',
        'No arrastres eslingas, cadenas ni ganchos por el suelo: se dañan.',
      ),
    ),
    seccion(
      '4. Prepara la zona',
      lista(
        'Mira arriba. Si hay <strong>cables eléctricos</strong>, el prevencionista los evalúa antes de empezar.',
        'Comprueba que la grúa esté sobre suelo firme.',
        '<strong>Cierra y señaliza</strong> toda el área de maniobra. Un aviso de voz no reemplaza una barrera.',
        'Cierra también la parte de atrás de la grúa: al girar, puede golpear o atrapar.',
        'Define dónde se apoyará la carga y deja ese lugar libre.',
      ),
    ),
    aviso(
      '<strong>¿Falta un dato o algo está dañado?</strong> La carga se queda en el piso hasta resolverlo.',
    ),
    parrafo(
      'Fuentes: Norma G.050, numeral 22, para construcción, y Reglamento de Seguridad Industrial (D.S. 42-F), para la industria.',
    ),
    MAS,
  ],
  [
    parrafo(
      'En el aire, una carga se mueve por lo que indica una sola persona. Esa persona es el <strong>señalero</strong> o <em>rigger</em>.',
    ),
    seccion(
      '1. Una sola persona guía',
      lista(
        'Está <strong>entrenada y autorizada</strong> para dar señales.',
        'Está siempre <strong>a la vista del operador</strong> y fuera del camino de la carga.',
        'Usa un chaleco de color distinto, para que se la reconozca.',
        'Antes de dar la señal de subir, comprueba que la carga esté bien sujeta y equilibrada, y que no haya nadie en peligro.',
      ),
      parrafo(
        'Hay una excepción: <strong>cualquiera puede dar la señal de parada</strong>, y el operador la obedece de inmediato.',
      ),
    ),
    seccion(
      '2. Señales de mano básicas',
      parrafo('Así las muestra el Anexo H de la Norma G.050:'),
      tabla(
        ['Señal', 'Cómo se ve'],
        ['<strong>Atención</strong>', 'Un brazo estirado hacia arriba'],
        ['<strong>Subir</strong>', 'Un brazo doblado, con la mano arriba y en movimiento'],
        ['<strong>Bajar</strong>', 'Un brazo hacia un costado y hacia abajo, que se mueve'],
        [
          '<strong>Mover a un lado</strong>',
          'Un brazo que pasa de vertical a horizontal, hacia ese lado',
        ],
        ['<strong>Parada</strong>', 'Un brazo que se abre desde el pecho hacia un lado'],
        [
          '<strong>Parada urgente</strong>',
          'Los dos brazos que se abren desde el pecho hacia los lados',
        ],
        [
          '<strong>Fin de maniobra</strong>',
          'Las manos juntas frente al pecho; luego los brazos bajan en arco hacia los lados',
        ],
      ),
      parrafo(
        'Puede haber diferencias entre empresas. <strong>Usa el código de señales acordado en tu obra o planta</strong> y practícalo antes con el operador.',
      ),
    ),
    seccion(
      '3. Durante la maniobra',
      '<ol><li>El gancho queda <strong>justo encima</strong> de la carga. Si se jala de costado, se balancea.</li><li>Levanta un poco, <strong>para</strong> y comprueba que esté equilibrada.</li><li>Si se inclina, bájala y corrige el enganche. No la endereces con las manos.</li><li>Si hace falta guiarla, usa cuerdas desde afuera de la zona de caída.</li><li>Nadie viaja sobre la carga ni en el gancho.</li></ol>',
    ),
    seccion(
      '4. Nadie bajo la carga',
      parrafo(
        'La <strong>sombra de caída</strong> es toda la zona donde la carga puede caer. Es más ancha que la carga, porque también puede girar o balancearse. Nadie se queda ni pasa por ahí, aunque la carga esté quieta.',
      ),
    ),
    seccion(
      '5. Cuándo se para',
      tabla(
        ['Qué pasa', 'Qué se hace'],
        [
          'El operador no ve o no entiende la señal',
          'Para. <strong>Una duda es una parada</strong>',
        ],
        ['Alguien entra a la zona', 'Para hasta que salga'],
        ['El viento mueve la carga o no la controlas', 'Para y bájala en un lugar seguro'],
        ['El operador está cansado, enfermo o con sueño', 'No opera. Avisa al supervisor'],
      ),
    ),
    seccion(
      '6. Al terminar',
      lista(
        'Apoya la carga y comprueba que esté <strong>estable</strong> antes de soltarla.',
        '<strong>No dejes una carga suspendida</strong>, tampoco en un descanso o durante una reparación.',
        'Retira las eslingas, guárdalas y separa las que se dañaron.',
        'Quita las barreras recién cuando la grúa ya no esté trabajando.',
      ),
    ),
    aviso(
      '<strong>Ante un peligro inminente puedes interrumpir tu trabajo</strong> y alejarte. Lo dice el artículo 63 de la Ley 29783.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Taller de una planta de alimentos. Con el puente grúa van a sacar una bomba malograda para llevarla a reparar. Estás autorizado para enganchar cargas.</p>',
    decision(
      'La placa de la bomba está borrada y nadie sabe cuánto pesa. ¿Qué haces?',
      [
        [
          'Calculo el peso comparándola con otra bomba',
          'Dos bombas parecidas pueden pesar muy distinto.',
        ],
        [
          'La levanto un poco, a ver si el equipo puede',
          'Si pesa más de lo que resiste una eslinga, puede fallar en esa prueba.',
        ],
        [
          'Busco el peso en su ficha o con el fabricante',
          'Con el peso real se eligen la eslinga y el equipo.',
        ],
      ],
      2,
    ),
    decision(
      'La eslinga pasa por el filo de la base de metal. ¿Qué haces?',
      [
        [
          'Protejo el filo o cambio el punto de enganche',
          'La eslinga trabaja sin rozar una arista que la corte.',
        ],
        [
          'Pido que suban la bomba muy despacio',
          'El filo corta por el peso, aunque la velocidad sea baja.',
        ],
        [
          'Pongo otra eslinga igual sobre el mismo filo',
          'Ahora hay dos eslingas que se pueden cortar.',
        ],
      ],
      0,
    ),
    decision(
      'La bomba pasará sobre un pasillo y falta poco para el refrigerio. ¿Qué haces?',
      [
        [
          'Dejo a alguien que avise a quienes pasen',
          'Con ruido y apuro, un aviso no detiene a todos.',
        ],
        ['Cierro el pasillo y marco otro camino', 'La barrera impide que alguien quede debajo.'],
        [
          'Subo más la bomba para que pasen por debajo',
          'A más altura, el golpe sería peor si algo falla.',
        ],
      ],
      1,
    ),
    '<p>La bomba pesaba casi el doble de lo que alguien había calculado. Cambiaron la eslinga, cerraron el pasillo diez minutos y la sacaron sin apuros.</p>',
  ],
  [
    '<p>Obra de un colegio en Piura, por la tarde. Una grúa sube vigas al segundo piso. Tú eres la persona autorizada para dar las señales.</p>',
    decision(
      'La viga va a media altura. El capataz, apurado, le hace señas al operador para que suba más rápido. ¿Qué haces?',
      [
        [
          'Doy la parada y aclaramos quién guía',
          'Con dos personas dando señales, el operador puede confundirse.',
        ],
        [
          'Sigo sus señas, porque es quien manda en la obra',
          'Su cargo no lo reemplaza: el operador sigue a un solo señalero.',
        ],
        [
          'Hago mis señas más grandes para que me vean a mí',
          'El operador sigue viendo dos indicaciones distintas.',
        ],
      ],
      0,
    ),
    decision(
      'Empieza a soplar viento y la viga gira. Faltan dos metros para llegar. ¿Qué haces?',
      [
        [
          'Apuro la subida antes de que el viento sople más',
          'Una carga que gira puede golpear la estructura y a quienes esperan arriba.',
        ],
        ['Pido a los de arriba que la agarren', 'Podría atraparles las manos o hacerlos caer.'],
        [
          'Hago parar y la bajamos en la zona cerrada',
          'Si el viento mueve la carga, se detiene la maniobra.',
        ],
      ],
      2,
    ),
    decision(
      'Pasó el viento, pero es hora del descanso. Otra viga está enganchada, a un metro del piso. ¿Qué haces?',
      [
        ['La dejo ahí, con un compañero de guardia', 'Quien vigila no puede evitar que caiga.'],
        [
          'Pido que la apoyen y recién salimos',
          'Una carga apoyada y estable no puede caer sobre nadie.',
        ],
        [
          'La dejo ahí, porque la zona está cerrada',
          'Puede bajar o soltarse. No se deja una carga suspendida.',
        ],
      ],
      1,
    ),
    '<p>Al volver, el capataz reunió a todos: durante el izaje, las señales las da una sola persona. La parada, cualquiera.</p>',
  ],
] as const;
