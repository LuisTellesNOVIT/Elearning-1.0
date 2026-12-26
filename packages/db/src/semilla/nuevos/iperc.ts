// IPERC · T-164 (#609): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000017',
  codigo: 'IPERC',
  titulo: 'IPERC y ATS en campo',
  categoria: 'Seguridad',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/iperc.jpg',
  descripcion: muestra(
    'Cómo identificar, evaluar y controlar los riesgos de tu tarea real, y cómo llenar un ATS que sirva.',
  ),
  aprendizajes: [
    'Distinguir el peligro, el riesgo y el control en tu propia tarea',
    'Evaluar qué tan probable y qué tan grave sería un daño',
    'Llenar un ATS paso a paso, con controles que se pueden comprobar',
    'Detenerte y actualizar el análisis cuando algo cambia',
  ],
  habilidades: [
    'Identificación de peligros',
    'Evaluación de riesgos',
    'Análisis de trabajo seguro',
  ],
};

export const LECTURAS = [
  [
    parrafo(
      'El <strong>IPERC</strong> es la identificación de peligros, la evaluación de riesgos y la determinación de controles. Funciona cuando describe <strong>lo que haces de verdad</strong>, no lo que dice un papel antiguo.',
    ),
    seccion(
      '1. Cuatro palabras, un ejemplo',
      parrafo('Tarea: limpiar una cortadora de fiambre.'),
      tabla(
        ['Palabra', 'Qué es', 'En el ejemplo'],
        ['<strong>Peligro</strong>', 'Lo que puede causar daño', 'La cuchilla'],
        ['<strong>Riesgo</strong>', 'Qué puede pasar con ese peligro', 'Cortarte al limpiarla'],
        ['<strong>Daño</strong>', 'La consecuencia', 'Una herida en la mano'],
        [
          '<strong>Control</strong>',
          'Lo que evita el daño o lo reduce',
          'Desenchufar la máquina y usar la herramienta de limpieza del fabricante',
        ],
      ),
    ),
    seccion(
      '2. Identifica: mira toda la tarea',
      lista(
        'Recorre la tarea <strong>paso a paso</strong>, en el lugar donde se hace.',
        'Mira arriba, abajo, atrás y a los costados. Fíjate también en lo que hacen los demás cerca de ti.',
        'Incluye lo que <strong>no haces todos los días</strong>: limpiar, reparar, destrabar.',
        'Piensa en las emergencias: ¿y si hay un derrame, un incendio o un sismo?',
        'Piensa en las personas: alguien nuevo, una compañera embarazada o alguien con una discapacidad puede necesitar otras medidas.',
        'Considera también el ruido, los productos químicos, las posturas y la sobrecarga de trabajo.',
      ),
    ),
    seccion(
      '3. Evalúa: ¿qué atiendes primero?',
      tabla(
        ['Pregunta', 'En qué te fijas'],
        [
          '<strong>Probabilidad:</strong> ¿qué tan posible es que pase?',
          'Cuántas personas se exponen, cada cuánto y si los controles funcionan',
        ],
        [
          '<strong>Severidad:</strong> ¿qué tan grave sería el daño?',
          'Un raspón, una lesión que deja secuelas o una muerte',
        ],
      ),
      parrafo(
        'Las dos juntas dan el <strong>nivel de riesgo</strong>. Se atiende primero el más alto. Un daño muy grave merece atención aunque parezca poco probable.',
      ),
      parrafo(
        'Cada empresa tiene su propia tabla, con sus números y colores. Usa la tuya y pide que te la expliquen.',
      ),
    ),
    seccion(
      '4. Controla en orden',
      '<ol><li><strong>Elimina</strong> el peligro.</li><li><strong>Sustitúyelo</strong> por algo menos peligroso.</li><li><strong>Aíslalo</strong> con guardas, barreras o extractores.</li><li><strong>Señaliza, capacita</strong> y organiza el trabajo.</li><li>Usa <strong>EPP</strong>: es la última barrera.</li></ol>',
      lista(
        'Se pueden combinar varios controles.',
        'Revisa que el control nuevo no traiga otro peligro. Una manta que tapa el ruido, pero también la salida, no sirve.',
        'Lo que queda después de aplicar los controles es el <strong>riesgo residual</strong>. Si sigue alto, faltan controles.',
      ),
    ),
    seccion(
      '5. Quién lo hace y cuándo se actualiza',
      tabla(
        ['Pregunta', 'Respuesta'],
        [
          '¿Quién lo elabora?',
          'La empresa, para <strong>cada puesto de trabajo</strong>, con personal competente',
        ],
        [
          '¿A quién consulta?',
          'A los trabajadores y a sus representantes en el comité, o al supervisor de SST',
        ],
        [
          '¿Cuándo se actualiza?',
          '<strong>Una vez al año</strong> como mínimo, cuando cambian las condiciones de trabajo o cuando hubo daños a la salud',
        ],
        ['¿Dónde está?', 'En un lugar visible del centro de trabajo'],
      ),
      parrafo(
        'Está en el artículo 57 de la Ley 29783 y en los artículos 32 y 77 de su reglamento (D.S. 005-2012-TR). El <strong>mapa de riesgos</strong> también se elabora con participación de los trabajadores y se exhibe.',
      ),
    ),
    aviso(
      '<strong>¿Tu tarea tiene un peligro que no figura en el IPERC?</strong> Avisa a tu supervisor o al comité. Nadie conoce tu puesto como tú.',
    ),
    MAS,
  ],
  [
    parrafo(
      'El <strong>análisis de trabajo seguro (ATS)</strong> sirve para pensar la tarea antes de hacerla. Muchas empresas lo usan antes de las tareas de campo. Usa siempre el formato de tu empresa.',
    ),
    seccion(
      '1. IPERC y ATS no son lo mismo',
      tabla(
        ['', 'IPERC', 'ATS'],
        [
          '<strong>Qué analiza</strong>',
          'Todo el puesto de trabajo',
          'Una tarea, en un lugar y un momento',
        ],
        [
          '<strong>Quién lo hace</strong>',
          'La empresa, en consulta con los trabajadores',
          'El equipo que hará la tarea',
        ],
        [
          '<strong>Cuándo</strong>',
          'Una vez al año como mínimo, y si algo cambia',
          'Antes de empezar, y si algo cambia',
        ],
      ),
      parrafo(
        'El ATS no reemplaza al IPERC: lo aterriza. Tampoco reemplaza al permiso (PETAR) en las tareas de alto riesgo.',
      ),
    ),
    seccion(
      '2. Cómo se llena',
      '<ol><li><strong>Ve al lugar</strong> con tu equipo. No lo llenes desde la oficina.</li><li><strong>Divide la tarea en pasos.</strong> Suele bastar con menos de diez.</li><li><strong>Anota los peligros de cada paso</strong> y qué podría pasar.</li><li><strong>Define un control para cada peligro</strong> y quién se encarga.</li><li><strong>Comprueba que los controles estén puestos.</strong> En el papel no protegen a nadie.</li><li><strong>Revísenlo juntos y firmen.</strong> Firmar significa que lo entendiste.</li></ol>',
      parrafo(
        'Si salen demasiados pasos, separa el trabajo en dos análisis. Si un paso dice «hacer el trabajo», es muy general: ahí se esconden los peligros.',
      ),
    ),
    seccion(
      '3. Escribe controles que se puedan comprobar',
      tabla(
        ['No ayuda', 'Sí ayuda'],
        ['«Tener cuidado con los autos»', '«Cerrar el carril con barreras. Encargada: Ana»'],
        ['«Usar EPP»', '«Usar guantes contra cortes al retirar la plancha»'],
        ['«Levantar bien»', '«Mover el motor con la carretilla»'],
      ),
      parrafo('Haz la prueba: ¿otra persona podría mirar y decir si está hecho o no?'),
    ),
    seccion(
      '4. Detente y actualízalo si algo cambia',
      lista(
        'Cambia el <strong>clima</strong>: lluvia, viento, neblina o poca luz.',
        'Cambia el <strong>equipo</strong>, la herramienta o el material.',
        'Cambian las <strong>personas</strong>: llega alguien nuevo u otra cuadrilla trabaja al lado.',
        'Cambia la <strong>forma</strong> de hacer la tarea o aparece un peligro que nadie anotó.',
        'Ocurre un <strong>incidente</strong>, aunque nadie se lastime.',
      ),
      parrafo(
        'Entonces: <strong>para, conversa, corrige el ATS y asegura el control</strong>. Quien llega después también lo conoce y lo firma antes de empezar.',
      ),
    ),
    seccion(
      '5. Si el peligro es inminente, sal',
      parrafo(
        'Ante un peligro inminente puedes <strong>interrumpir la tarea</strong> y, si hace falta, abandonar el lugar. No se reanuda mientras el riesgo no se haya reducido o controlado. Lo dice el artículo 63 de la Ley 29783. Primero te alejas y avisas; el papel viene después.',
      ),
    ),
    seccion(
      '6. Al terminar',
      parrafo(
        'Cuenta qué peligro apareció y no estaba previsto. Con ese aviso se mejora el próximo ATS y se corrige el IPERC.',
      ),
    ),
    aviso(
      '<strong>Un ATS copiado describe otro día y otro lugar.</strong> Los peligros de hoy se miran hoy.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Panadería industrial, 5 de la mañana. Vas a sacar bandejas calientes del horno y llevarlas a la zona de enfriado. El pasillo es angosto y por ahí también pasa el coche con la harina.</p>',
    decision(
      'Te piden ayudar a revisar los peligros de tu tarea. ¿Qué analizas?',
      [
        [
          'El horno, porque es lo que más quema',
          'También hay peligros en el camino y al apoyar la bandeja.',
        ],
        [
          'Todo el recorrido, paso a paso',
          'Así aparece lo que no se ve desde el horno, como el cruce con el coche.',
        ],
        [
          'Los accidentes que ya ocurrieron ahí',
          'Ayudan, pero dejan fuera lo que todavía no ha pasado.',
        ],
      ],
      1,
    ),
    decision(
      'Anotas tres riesgos. ¿Cuál atiendes primero?',
      [
        [
          'Quemarme al chocar con el coche, que pasa a cada rato',
          'Es probable y el daño sería grave: tiene el nivel más alto.',
        ],
        [
          'Mancharme el uniforme con harina, que pasa todos los días',
          'Es muy probable, pero no te lastima.',
        ],
        [
          'Rasparme con la repisa del fondo, que casi nadie usa',
          'Es poco probable y el daño sería leve. Se corrige después.',
        ],
      ],
      0,
    ),
    decision(
      'El equipo propone tres controles para el cruce. ¿Cuál es mejor?',
      [
        [
          'Guantes más largos para quienes llevan bandejas',
          'Protegen las manos, pero el choque puede ocurrir igual.',
        ],
        [
          'Un aviso de «Bandejas calientes» en el pasillo',
          'Depende de que todos lo lean y se detengan a tiempo.',
        ],
        [
          'Que el coche entre por la otra puerta',
          'Si ya no se cruzan, no hay choque. Se atacó el origen.',
        ],
      ],
      2,
    ),
    '<p>La harina ahora entra por la otra puerta y el cambio quedó en el IPERC del puesto. Todo empezó porque alguien contó cómo se hace la tarea de verdad.</p>',
  ],
  [
    '<p>Tu cuadrilla va a romper un tramo de vereda frente a un colegio. En la camioneta está el ATS de ayer: la misma tarea, pero en otra calle.</p>',
    decision(
      '¿Qué hacen con el ATS?',
      [
        [
          'Usan el de ayer y le cambian la fecha',
          'Describe otra calle. Los peligros de esta no están.',
        ],
        [
          'Empiezan y lo llenan en el refrigerio',
          'Sirve antes de la tarea. Después ya no evita nada.',
        ],
        ['Miran el lugar y hacen uno nuevo', 'Cada lugar tiene sus propios peligros.'],
      ],
      2,
    ),
    decision(
      'En el paso «romper el concreto» alguien escribió: «Cuidado con los fragmentos». ¿Cómo lo mejoras?',
      [
        [
          '«Poner una malla que los detenga. Encargado: Raúl»',
          'Dice qué se hace y quién lo hace. Se puede comprobar.',
        ],
        [
          '«Mucho cuidado con los fragmentos y trabajar concentrados»',
          'Sigue siendo un consejo. Nadie puede verificarlo.',
        ],
        [
          '«Cumplir las normas de seguridad de la empresa»',
          'Es tan general que no dice qué hacer con los fragmentos.',
        ],
      ],
      0,
    ),
    decision(
      'A la una, el colegio abre una puerta justo a ese lado y empiezan a salir niños. Nadie lo había previsto. ¿Qué haces?',
      [
        [
          'Sigo, pero un compañero les avisa que se alejen',
          'Un aviso no detiene a un grupo de niños. El peligro sigue activo.',
        ],
        [
          'Paro, aseguro la zona y revisamos el ATS',
          'Las condiciones cambiaron. Primero se controla; después se continúa.',
        ],
        [
          'Termino el tramo que falta y luego lo anoto',
          'Mientras terminas, los niños pasan junto a los fragmentos.',
        ],
      ],
      1,
    ),
    '<p>Pararon veinte minutos, cerraron el paso con barreras y acordaron no romper concreto a la hora de salida. Lo escribieron en el ATS y todos firmaron.</p>',
  ],
] as const;
