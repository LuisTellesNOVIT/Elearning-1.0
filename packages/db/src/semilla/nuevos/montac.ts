// MONTAC · T-166 (#613): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000024',
  codigo: 'MONTAC',
  titulo: 'Montacargas y peatones en planta',
  categoria: 'Seguridad',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: true,
  duracion_min: 18,
  portada: '/muestra/cursos/montac.jpg',
  descripcion: muestra(
    'Para quienes operan un montacargas y para quienes caminan cerca. Este curso te enseña a reconocer y prevenir. No te habilita a operar: eso exige práctica presencial y autorización de tu empresa.',
  ),
  aprendizajes: [
    'Caminar y cruzar de forma segura donde circulan montacargas',
    'Reconocer los puntos ciegos y las zonas donde nadie debe estar',
    'Revisar el equipo antes de usarlo y no usarlo si tiene un defecto',
    'Mover una carga estable, bajar una rampa y estacionar bien',
  ],
  habilidades: [
    'Tránsito seguro en planta',
    'Inspección de montacargas',
    'Estabilidad de la carga',
  ],
};

const NO_HABILITA = aviso(
  '<strong>Este curso te enseña a reconocer y prevenir.</strong> No te habilita a operar: eso exige práctica presencial y autorización de tu empresa.',
);

export const LECTURAS = [
  [
    parrafo(
      'En una planta, las personas y los montacargas comparten el espacio. La regla es simple: <strong>el peatón va primero</strong>, y el peatón también se cuida.',
    ),
    NO_HABILITA,
    seccion(
      '1. Por qué un montacargas sorprende',
      tabla(
        ['Qué pasa', 'Qué significa para ti'],
        ['Es muy pesado', 'No se detiene de golpe, aunque vaya despacio'],
        ['El mástil y la carga tapan la vista', 'Quien maneja puede no verte, aunque tú lo veas'],
        ['Gira muy cerrado y la parte de atrás se abre', 'No te pares a su costado ni detrás'],
        ['Los eléctricos casi no suenan', 'No confíes solo en el oído'],
      ),
    ),
    seccion(
      '2. Si caminas',
      lista(
        'Usa siempre la <strong>ruta marcada</strong>, aunque sea más larga.',
        'Guarda el celular y quítate los audífonos.',
        'Cruza solo por los <strong>cruces señalizados</strong>. Si no hay, pide que marquen uno.',
        'Detente, mira a ambos lados y <strong>busca la mirada</strong> de quien opera.',
        'Cruza cuando el equipo se detenga y te den el paso. Que baje la velocidad no basta.',
        'Usa el chaleco y los zapatos de seguridad que pida tu planta. Ayudan a que te vean, pero no reemplazan lo anterior.',
      ),
    ),
    seccion(
      '3. Los puntos ciegos',
      tabla(
        ['Dónde', 'Qué haces'],
        ['Esquinas y final de los estantes', 'Detente antes de asomarte. Usa el espejo si lo hay'],
        ['Puertas y cortinas', 'Espera y mira antes de pasar: del otro lado no te ven'],
        ['Detrás de un equipo en reversa', 'Aléjate. La alarma puede no oírse o confundirse'],
        ['Junto a un camión en descarga', 'Espera fuera de la zona hasta que terminen'],
        ['De la luz al interior oscuro', 'Dale un momento a tu vista antes de seguir'],
      ),
    ),
    seccion(
      '4. Dónde nunca debes estar',
      lista(
        '<strong>Debajo de las horquillas</strong>, con carga o vacías, aunque el equipo esté apagado.',
        '<strong>Entre el equipo y algo fijo:</strong> una pared, un estante o un camión.',
        '<strong>Sobre el equipo</strong> como pasajero, ni parado en las horquillas o en una parihuela.',
        '<strong>Sujetando la carga</strong> con las manos mientras se mueve.',
      ),
    ),
    seccion(
      '5. Si operas',
      lista(
        'Cede el paso a las personas. Detente y hazles una señal clara.',
        'Respeta la <strong>velocidad de tu planta</strong>. Baja más en curvas, pisos mojados y cruces.',
        'Toca la bocina en esquinas, puertas y donde no se ve. La bocina avisa, pero no te da la prioridad.',
        'Nunca avances hacia alguien que tiene detrás una mesa, una pared u otro objeto fijo.',
        'Si alguien entra en tu zona de trabajo, <strong>para</strong> hasta que salga.',
      ),
    ),
    seccion(
      '6. Lo que ordena la planta',
      parrafo(
        'La mejor medida es <strong>separar</strong>: rutas distintas para personas y equipos, con barandas donde se pueda. Ayudan también los espejos, la buena luz, un límite de velocidad y un piso sin huecos.',
      ),
      parrafo(
        '¿Un cruce está despintado, hay un foco apagado o la ruta está tapada? <strong>Repórtalo.</strong> También si casi hubo un atropello, aunque nadie se haya lastimado.',
      ),
    ),
    aviso(
      '<strong>Si no estás seguro de que te vio, no cruces.</strong> Esperar unos segundos siempre es posible.',
    ),
    MAS,
  ],
  [
    parrafo(
      'Un turno seguro tiene cuatro momentos: <strong>revisar, cargar, circular y estacionar</strong>. Aunque no operes, conocerlos te ayuda a notar cuando algo está mal.',
    ),
    seccion(
      '1. Quién puede operar',
      lista(
        'Solo quien recibió <strong>entrenamiento, demostró que sabe hacerlo</strong> y tiene la autorización de su empresa.',
        'La Ley 29783 prohíbe operar equipos para los que no te autorizaron (artículo 79, inciso c).',
        'Un equipo de otro tipo es distinto: pide entrenamiento antes de usarlo.',
        'Después de un accidente, un casi accidente o un cambio en la planta, toca reforzar el entrenamiento.',
      ),
    ),
    seccion(
      '2. Revisa antes de usar',
      tabla(
        ['Qué', 'Qué buscas'],
        ['<strong>Frenos y dirección</strong>', 'Que respondan bien, sin juego raro'],
        ['<strong>Controles</strong>', 'Que suban, bajen e inclinen con suavidad'],
        ['<strong>Bocina, luces y alarma</strong>', 'Que funcionen'],
        ['<strong>Llantas</strong>', 'Sin cortes ni desgaste fuerte'],
        ['<strong>Horquillas y cadenas</strong>', 'Sin fisuras, dobladuras ni piezas sueltas'],
        [
          '<strong>Piso debajo del equipo</strong>',
          'Sin manchas de aceite, combustible u otra fuga',
        ],
        ['<strong>Cinturón, asiento y techo</strong>', 'Completos y en buen estado'],
        ['<strong>Placa de capacidad</strong>', 'Que esté y se pueda leer'],
      ),
      parrafo(
        '¿Encontraste un defecto? <strong>No se usa.</strong> Avisa, señalízalo como fuera de servicio y espera a que lo repare personal autorizado. No lo arregles tú ni lo uses «solo por hoy».',
      ),
      parrafo(
        'En la industria, el D.S. 42-F pide además que personas competentes inspeccionen estos equipos <strong>al menos una vez a la semana</strong>. Esa inspección no reemplaza tu revisión.',
      ),
    ),
    seccion(
      '3. Carga estable',
      lista(
        'Compara el peso con la <strong>placa de capacidad</strong>. Si no conoces el peso, averígualo antes.',
        'Una carga larga o muy alta puede reducir lo que el equipo levanta con seguridad.',
        'Mira la parihuela: si está rota, cambia la carga a otra.',
        'Mete las horquillas <strong>lo más al fondo posible</strong>, con el peso centrado.',
        'Pega la carga al respaldo e inclina un poco el mástil hacia atrás.',
        'Lo más pesado va abajo. Si algo está suelto, asegúralo antes.',
        'Nunca pongas personas ni pesos atrás como <strong>contrapeso</strong>.',
      ),
    ),
    seccion(
      '4. Circula',
      lista(
        'Lleva la carga <strong>baja</strong>, solo lo necesario para no rozar el piso.',
        'Si te tapa la vista, ve <strong>en reversa mirando hacia atrás</strong>. Si tampoco así ves bien, pide un guía.',
        'Sin pasajeros. Brazos y piernas dentro del equipo.',
        'No gires con la carga en alto. Baja la velocidad antes de la curva.',
        'Si pasas a un lugar oscuro, baja la velocidad y enciende las luces.',
        'Mantén distancia del borde de andenes y rampas.',
      ),
      tabla(
        ['En una rampa', 'Cómo vas'],
        [
          '<strong>Con carga</strong>',
          'La carga, del lado de arriba: subes de frente y bajas en reversa',
        ],
        [
          '<strong>Sin carga</strong>',
          'Las horquillas, del lado de abajo: subes en reversa y bajas de frente',
        ],
        ['<strong>Siempre</strong>', 'Despacio y sin girar en la pendiente'],
      ),
    ),
    seccion(
      '5. Si el equipo se vuelca',
      parrafo(
        'En un montacargas <strong>con asiento y contrapeso</strong>: no saltes. Sujétate fuerte del timón, apoya los pies e inclínate hacia el lado contrario a la caída. El cinturón tiene que estar puesto desde antes.',
      ),
      parrafo(
        'En los equipos donde se maneja de pie puede ser distinto. Pregunta en tu entrenamiento qué se hace con el tuyo.',
      ),
    ),
    seccion(
      '6. Estaciona, aunque sea por un minuto',
      '<ol><li>Llega a tu lugar asignado, sin tapar salidas, extintores ni rutas.</li><li>Baja las horquillas <strong>hasta el piso</strong>.</li><li>Pon la palanca en neutro y el freno.</li><li>Apaga el motor y <strong>llévate la llave</strong>.</li></ol>',
      parrafo('Evita dejarlo en una pendiente. Si no hay otra opción, pon cuñas en las ruedas.'),
    ),
    seccion(
      '7. Motores de combustión',
      lista(
        'No se usan en <strong>locales mal ventilados</strong>: los gases del escape pueden intoxicar.',
        'Tampoco cerca de vapores inflamables o polvos explosivos.',
        'No se llena el tanque con el motor encendido.',
      ),
    ),
    aviso(
      '<strong>¿Dolor de cabeza o mareo cerca de un equipo a combustión?</strong> Sal al aire libre y avisa.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Distribuidora de bebidas. Milagros trabaja en la oficina y debe llevar una guía de remisión al andén. En el almacén hay dos montacargas trabajando.</p>',
    decision(
      'La ruta de peatones da toda la vuelta. Por la zona de carga llegaría en la mitad del tiempo. ¿Qué hace?',
      [
        [
          'Cruza la zona y saluda al operador para que la vea',
          'Un saludo no confirma que la vio ni que va a detenerse.',
        ],
        [
          'Sigue la ruta marcada, aunque llegue más tarde',
          'Ahí los operadores esperan ver personas y los equipos no entran.',
        ],
        [
          'Cruza por detrás, mientras el equipo está levantando',
          'Puede retroceder al terminar, y por detrás casi no se ve.',
        ],
      ],
      1,
    ),
    decision(
      'La ruta pasa por una puerta con cortina de tiras. No se ve el otro lado. ¿Qué hace?',
      [
        [
          'Pasa rápido, para estar menos tiempo en la puerta',
          'Quien viene del otro lado tendría menos tiempo para verla.',
        ],
        [
          'Dice «¡Voy!» en voz alta y sigue caminando',
          'Con el ruido, quizá nadie la oye. No sabe si la escucharon.',
        ],
        [
          'Se detiene, separa las tiras y mira antes de pasar',
          'Es un punto ciego: primero se mira y luego se avanza.',
        ],
      ],
      2,
    ),
    decision(
      'Fidel, el operador, está acomodando el equipo junto a una pared. Milagros debe darle la guía. ¿Qué hace?',
      [
        [
          'Espera lejos hasta que él se detenga y la llame',
          'Fidel sabe dónde está ella y el equipo ya no se mueve.',
        ],
        [
          'Se acerca por la pared, para no estorbarle el paso',
          'Quedaría entre el equipo y la pared, sin salida.',
        ],
        [
          'Se acerca por atrás y golpea el techo para avisarle',
          'Fidel puede retroceder sin saber que ella está ahí.',
        ],
      ],
      0,
    ),
    '<p>Fidel bajó las horquillas, puso el freno y la llamó. Milagros también avisó que la cortina estaba opaca. La cambiaron por una transparente.</p>',
  ],
  [
    '<p>Fábrica de cerámica. Wilmer es operador autorizado y ya revisó su equipo. La placa dice que puede levantar 1500 kg.</p>',
    decision(
      'Le piden mover un cajón. La etiqueta dice 1800 kg. ¿Qué hace?',
      [
        [
          'No lo levanta y pide dividirlo u otro equipo',
          'Supera la capacidad de la placa. No hay forma segura de levantarlo con ese equipo.',
        ],
        [
          'Lo levanta apenas del piso y avanza muy despacio',
          'La capacidad se supera desde el primer centímetro. Puede irse de punta.',
        ],
        [
          'Pide que dos compañeros se suban atrás, como peso',
          'Los expone a caer y no hace segura una sobrecarga.',
        ],
      ],
      0,
    ),
    decision(
      'Un compañero cojea un poco y le pide que lo lleve al tópico. ¿Qué hace?',
      [
        [
          'Lo lleva a su lado, sujeto del techo protector',
          'No hay un asiento para él. En una curva puede caer.',
        ],
        [
          'Lo lleva sobre una parihuela, con las horquillas bajas',
          'Las horquillas son para cargas. Un frenazo lo tira al piso.',
        ],
        [
          'Le dice que espere sentado y llama a la brigada',
          'Recibe ayuda sin subir a un equipo hecho para un solo operador.',
        ],
      ],
      2,
    ),
    decision(
      'Wilmer necesita ir al baño. Volverá en dos minutos. ¿Cómo deja el equipo?',
      [
        [
          'Encendido, en neutro y con el freno puesto',
          'Cualquiera puede moverlo. Si se aleja, se apaga y se saca la llave.',
        ],
        [
          'Horquillas al piso, con freno, apagado y sin llave',
          'No importa cuánto demore: siempre se estaciona completo.',
        ],
        [
          'Apagado y sin llave, con la carga a media altura',
          'La carga puede bajar sola y alguien puede pasar por debajo.',
        ],
      ],
      1,
    ),
    '<p>El cajón se movió con un equipo de mayor capacidad. Al final del turno, Wilmer contó en la charla por qué dijo que no.</p>',
  ],
] as const;
