// Curso de RCP en 2 partes (T-125, plan aprobado por NOVIT el 23/12/2026). Contenido de muestra: un
// especialista en seguridad lo valida antes del uso real. Las lecturas cubren lo que pregunta la
// evaluación final. En los casos, la opción correcta va en negrita y cada una explica por qué.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';
import { type CursoEnPartes, decision } from './partes.js';

export const VIDEO_HERIDAS: VideoSemilla = {
  curso: 'RCP',
  leccion: muestra('Video: Heridas, quemaduras y fracturas'),
  s3_key: 'muestra/video-heridas.mp4',
  vtt_key: 'muestra/video-heridas.es.vtt',
  nombre: muestra('Video de heridas, quemaduras y fracturas'),
  bytes: 3148602n,
  duracion_seg: 60,
  transcripcion: muestra(
    'Un corte, una quemadura, un golpe fuerte. Lo que haces en los primeros minutos puede evitar un daño mayor. Uno: protégete y pide ayuda. Asegura la zona, ponte guantes y llama al 106. Dos: si sangra, presiona fuerte con una gasa o tela limpia. No la retires: si se moja, pon otra encima. Tres: si es una quemadura, enfríala al menos diez minutos con agua corriente. ¡Nada de hielo, cremas ni pasta dental! Cuatro: cubre la quemadura con un paño limpio, sin apretar. No revientes las ampollas ni jales la ropa pegada. Cinco: ¿posible fractura? No intentes acomodarla. Inmovilízala en la posición en que está. Seis: si se golpeó la cabeza, el cuello o la espalda, no lo muevas, salvo peligro inmediato. Acompáñalo hasta que llegue la ayuda. Recuerda: presiona, enfría e inmoviliza. ¡Con calma y sin demora! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
  ),
};

const LECTURA_REANIMA = `<p>Ante una emergencia, sigue la regla <strong>PAS: proteger, avisar y socorrer</strong>. Siempre en ese orden.</p>
<h3>1. Protege: primero tu seguridad</h3>
<ul><li>Mira si la zona es segura. Si no lo es, <strong>no te acerques</strong> hasta que lo sea.</li><li>Si hay electricidad, pide que corten la energía.</li><li>Usa guantes si hay sangre.</li></ul>
<h3>2. Avisa: llama al 106 (SAMU)</h3>
<ul><li>Di el lugar exacto, qué pasó, cuántos lesionados hay y cómo están.</li><li>Pon el altavoz y no cuelgues hasta que te lo indiquen.</li><li>Pide que alguien traiga el desfibrilador (DEA).</li></ul>
<h3>3. Comprueba en 10 segundos</h3>
<table><thead><tr><th>¿Qué ves?</th><th>¿Qué haces?</th></tr></thead><tbody><tr><td>Responde y no quiere ayuda</td><td>Respeta su decisión, quédate cerca y pide ayuda.</td></tr><tr><td>No responde, pero respira bien</td><td>Ponlo de costado (posición lateral de seguridad) y vigila su respiración.</td></tr><tr><td>No responde y no respira normal, o solo da bocanadas</td><td><strong>Inicia la RCP de inmediato.</strong></td></tr></tbody></table>
<p>Si hay varios lesionados, atiende primero a quien está en peligro de muerte: un paro o una hemorragia grave.</p>
<h3>4. Comprime fuerte y rápido</h3>
<ul><li>Sobre una superficie firme y plana, con las manos en el centro del pecho.</li><li>De <strong>5 a 6 cm</strong> de profundidad y de <strong>100 a 120</strong> veces por minuto.</li><li>Deja que el pecho vuelva a subir. No te detengas más de 10 segundos.</li><li>Si sabes ventilar: 30 compresiones y 2 ventilaciones, con la cabeza hacia atrás y el mentón arriba. Si no sabes, solo comprime.</li><li>Si son dos, cámbiense cada 2 minutos.</li></ul>
<h3>5. Usa el DEA apenas llegue</h3>
<ul><li>Lo puede usar cualquier persona: enciéndelo y sigue su voz.</li><li>Seca el pecho. Pega un parche bajo la clavícula derecha y otro en el costado izquierdo, bajo la axila.</li><li>Nadie toca a la persona mientras analiza o descarga.</li><li>Después de la descarga, sigue comprimiendo.</li></ul>
<blockquote><p><strong>No te detengas</strong> hasta que la persona reaccione, alguien te reemplace o ya no puedas más.</p></blockquote>
<h3>Si alguien se atraganta</h3>
<ul><li>Si puede toser, anímalo a seguir tosiendo y no le golpees la espalda.</li><li>Si no puede hablar ni toser, pide que llamen al 106. Alterna <strong>5 golpes en la espalda</strong>, entre los omóplatos, y <strong>5 compresiones en el abdomen</strong> (maniobra de Heimlich).</li><li>En un embarazo avanzado, o si no puedes rodear su abdomen, haz las compresiones en el <strong>centro del pecho</strong>.</li><li>Sigue hasta que salga el objeto. Si deja de responder, <strong>inicia la RCP</strong>.</li></ul>
<p>Para saber más: <a href="https://www.gob.pe/minsa">Ministerio de Salud</a>.</p>`;

const LECTURA_HERIDAS = `<p>Antes de ayudar, asegura la zona, ponte guantes y pide que llamen al <strong>106</strong>.</p>
<h3>Si sangra: presiona</h3>
<ul><li>Presiona directamente sobre la herida con una gasa limpia.</li><li>Si la gasa se moja, <strong>pon otra encima</strong>. No retires la primera.</li><li>Si hay un objeto clavado, no lo saques: fíjalo con gasas alrededor.</li><li>Si sangra la nariz, inclina la cabeza hacia adelante y presiona las fosas nasales.</li></ul>
<p>El <strong>torniquete</strong> es solo para una hemorragia grave de brazo o pierna que no para con presión. En ese caso colócalo <strong>sin demora</strong>, arriba de la herida y nunca sobre una articulación. Anota la hora y no lo aflojes.</p>
<h3>Si es una quemadura: enfría</h3>
<table><thead><tr><th>Sí</th><th>No</th></tr></thead><tbody><tr><td>Agua corriente al menos 10 minutos; si puedes, 20</td><td>Hielo, cremas, aceite ni pasta dental</td></tr><tr><td>Cubrir con un paño limpio, sin apretar</td><td>Reventar las ampollas</td></tr><tr><td>Dejar la ropa que está pegada y buscar atención médica</td><td>Jalar la ropa pegada</td></tr></tbody></table>
<ul><li><strong>Producto químico:</strong> retira la ropa contaminada y lava con abundante agua corriente.</li><li><strong>Electricidad:</strong> primero corta la energía. No toques a la persona antes.</li></ul>
<h3>Si puede ser una fractura: inmoviliza</h3>
<ul><li>No la acomodes. Inmovilízala como está, incluidas las articulaciones de arriba y de abajo.</li><li>Si se ve el hueso, cubre con una gasa limpia y no lo empujes.</li><li>En un esguince: reposo, frío envuelto en un paño y la pierna en alto.</li></ul>
<blockquote><p><strong>¿Golpe en la cabeza, el cuello o la espalda?</strong> No lo muevas, salvo peligro inmediato, como un incendio: ahí sácalo cuanto antes. En los demás casos, el traslado se hace en bloque, entre varias personas y con camilla rígida.</p></blockquote>
<h3>Otras señales de alarma</h3>
<ul><li><strong>Shock:</strong> piel pálida, fría y sudorosa, pulso rápido y débil, confusión. Llama al 106, abrígalo y mantenlo echado.</li><li><strong>Convulsión:</strong> retira los objetos cercanos y protege su cabeza. No lo sujetes ni pongas nada en su boca. Cuando pase, ponlo de costado. Llama al 106 si dura más de 5 minutos, si es la primera vez o si se golpeó.</li><li><strong>Golpe de calor:</strong> está confundido, habla raro o se desmaya, con la piel muy caliente. <strong>Llama al 106 y enfríalo de inmediato:</strong> a la sombra, sin ropa de más, con agua fría en todo el cuerpo o hielo envuelto en el cuello, las axilas y la ingle, y dale aire. No lo dejes solo ni le des de beber si no está bien despierto.</li></ul>
<h3>Tu botiquín</h3>
<p>Gasas, vendas, esparadrapo y guantes. Los medicamentos los indica un profesional de salud.</p>
<p>Para saber más: <a href="https://www.gob.pe/minsa">Ministerio de Salud</a>.</p>`;

const CASO_REANIMA =
  `<p>Son las 10 de la mañana en el almacén. Escuchas un golpe: Raúl está en el suelo, junto a una máquina con un cable pelado. No se mueve. Tú eres la persona más cercana.</p>` +
  decision(
    '¿Qué haces primero?',
    [
      [
        'Corro a moverlo: cada segundo cuenta y no puedo esperar',
        'El cable puede tener corriente: serías la segunda víctima.',
      ],
      [
        'Pido que corten la energía y no me acerco todavía',
        'Primero proteges. Solo puedes ayudar si tú estás a salvo.',
      ],
      ['Le echo agua para que despierte', 'El agua conduce la electricidad y no lo ayuda.'],
    ],
    1,
  ) +
  decision(
    'Ya cortaron la energía. Raúl no responde y solo da bocanadas. ¿Qué haces?',
    [
      [
        'Pido que llamen al 106 y traigan el DEA, y empiezo a comprimir',
        'Las bocanadas no son respiración normal: cada minuto cuenta.',
      ],
      ['Lo pongo de costado y espero', 'De costado se pone a quien respira bien. Raúl no lo hace.'],
      ['Le doy agua y le levanto las piernas', 'Puede atragantarse, y pierdes minutos valiosos.'],
    ],
    0,
  ) +
  decision(
    'Llega el DEA y dice «analizando». ¿Qué haces?',
    [
      [
        'Sigo comprimiendo para no perder ni un segundo',
        'El movimiento altera el análisis del equipo.',
      ],
      ['Le tomo la mano para calmarlo', 'Si descarga, la corriente también puede alcanzarte.'],
      [
        'Aviso que nadie lo toque y espero',
        'Así el equipo analiza bien y nadie recibe la descarga.',
      ],
    ],
    2,
  ) +
  `<p>Protegiste, avisaste y socorriste. Sigue comprimiendo y obedece la voz del DEA hasta que llegue la ayuda.</p>`;

const CASO_HERIDAS =
  `<p>En el taller, a Carmen se le cae una plancha de metal. Tiene un corte en el antebrazo que sangra y le duele mucho la muñeca, que se ve torcida. Está consciente y asustada.</p>` +
  decision(
    'Ya tienes los guantes puestos. ¿Cómo controlas el sangrado?',
    [
      ['Le pongo un torniquete de inmediato', 'Es solo para hemorragias graves que no paran.'],
      ['Lavo la herida y la dejo al aire', 'Primero hay que detener el sangrado.'],
      [
        'Presiono fuerte con una gasa limpia',
        'La presión directa es la primera medida para detener el sangrado.',
      ],
    ],
    2,
  ) +
  decision(
    'La gasa se moja. ¿Qué haces?',
    [
      ['Pongo otra encima y sigo presionando', 'Así no arrancas el coágulo que se está formando.'],
      [
        'La retiro con cuidado y pongo una nueva y limpia',
        'Al retirarla, la herida vuelve a sangrar.',
      ],
      ['Dejo de presionar para revisar', 'Si sueltas, el sangrado continúa.'],
    ],
    0,
  ) +
  decision(
    '¿Qué haces con la muñeca torcida?',
    [
      ['La jalo para enderezarla', 'Puedes dañar más el hueso, los nervios y los vasos.'],
      [
        'La inmovilizo como está, del codo a la mano',
        'Incluyes las articulaciones de arriba y de abajo, sin acomodarla.',
      ],
      ['Le pido que la mueva para probar', 'Moverla aumenta el daño y el dolor.'],
    ],
    1,
  ) +
  `<p>Controlaste el sangrado e inmovilizaste la muñeca. Acompaña a Carmen, háblale con calma y vigílala hasta que la atienda el personal de salud.</p>`;

export const PARTES_RCP: CursoEnPartes['partes'] = [
  {
    desde: muestra('Reanimación cardiopulmonar'),
    titulo: muestra('Parte 1 · Asegura y reanima'),
    lecciones: [
      {
        desde: muestra('Video: Reanimación cardiopulmonar'),
        titulo: muestra('Video: Reanimación cardiopulmonar'),
        duracion_min: 2,
      },
      {
        desde: muestra('Puntos clave: Reanimación cardiopulmonar'),
        titulo: muestra('Lectura: Protege, avisa y socorre'),
        duracion_min: 4,
        contenido_texto: LECTURA_REANIMA,
      },
      {
        desde: muestra('Caso práctico: Reanimación cardiopulmonar'),
        titulo: muestra('Caso práctico: Un compañero se desploma'),
        duracion_min: 3,
        contenido_texto: CASO_REANIMA,
      },
    ],
  },
  {
    desde: muestra('Hemorragias y quemaduras'),
    titulo: muestra('Parte 2 · Heridas, quemaduras y fracturas'),
    lecciones: [
      {
        desde: muestra('Video: Hemorragias y quemaduras'),
        titulo: VIDEO_HERIDAS.leccion,
        duracion_min: 2,
        video: VIDEO_HERIDAS,
      },
      {
        desde: muestra('Puntos clave: Hemorragias y quemaduras'),
        titulo: muestra('Lectura: Presiona, enfría e inmoviliza'),
        duracion_min: 4,
        contenido_texto: LECTURA_HERIDAS,
      },
      {
        desde: muestra('Caso práctico: Hemorragias y quemaduras'),
        titulo: muestra('Caso práctico: Un corte y una muñeca lastimada'),
        duracion_min: 3,
        contenido_texto: CASO_HERIDAS,
      },
    ],
  },
];
