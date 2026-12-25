// INCID · T-156 (#593): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000016',
  codigo: 'INCID',
  titulo: 'Reporta e investiga incidentes',
  categoria: 'Seguridad',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/incid.jpg',
  descripcion: muestra(
    'Cómo reportar a tiempo lo que pasó o pudo pasar, y cómo encontrar la causa para que no se repita.',
  ),
  aprendizajes: [
    'Reconocer qué se reporta, aunque nadie salga herido',
    'Contar los hechos con claridad, sin opiniones ni culpables',
    'Reunir evidencias y escuchar bien a los testigos',
    'Encontrar la causa de fondo y proponer medidas que funcionen',
  ],
  habilidades: ['Reporte de incidentes', 'Investigación de causas', 'Medidas correctivas'],
};

export const LECTURAS = [
  [
    parrafo(
      'Un incidente es un <strong>aviso gratis</strong>: te muestra una falla antes de que alguien se lastime. Solo sirve si lo cuentas.',
    ),
    seccion(
      '1. Qué se reporta',
      tabla(
        ['Qué es', 'Qué significa', 'Ejemplo'],
        [
          '<strong>Peligro</strong>',
          'Todavía no pasó nada, pero puede causar daño',
          'Una baranda floja',
        ],
        [
          '<strong>Incidente</strong>',
          'Pasó algo. No hubo lesión, pero pudo haberla',
          'Una escalera se desliza y nadie cae',
        ],
        [
          '<strong>Incidente peligroso</strong>',
          'Pudo causar lesiones graves, aunque nadie haya salido herido',
          'Se desploma un andamio vacío',
        ],
        [
          '<strong>Accidente de trabajo</strong>',
          'Produjo una lesión, aunque parezca leve',
          'Un golpe en la mano al mover una pieza',
        ],
      ),
      parrafo('Si solo se dañó un equipo, <strong>también se reporta</strong>.'),
    ),
    seccion(
      '2. Qué haces apenas ocurre',
      '<ol><li><strong>Protege:</strong> asegura la zona para que nadie más salga dañado.</li><li><strong>Ayuda:</strong> si hay un herido, avisa a la brigada o llama al 106. No lo dejes solo.</li><li><strong>Avisa de inmediato</strong> a tu supervisor. No esperes al final del turno.</li><li><strong>Conserva el lugar:</strong> no muevas ni limpies nada, salvo para ayudar a alguien o evitar otro daño.</li><li><strong>Cuenta lo que pasó</strong> en el formato o canal de tu empresa.</li></ol>',
    ),
    seccion(
      '3. Un buen reporte cuenta hechos',
      parrafo(
        'Di <strong>qué pasó, dónde, a qué hora, quién lo vio y qué se hizo</strong> en el momento.',
      ),
      tabla(
        ['Hecho: sí va', 'Opinión: no va'],
        ['«El piso estaba mojado»', '«Fue un descuido»'],
        ['«Llevaba una caja que le tapaba la vista»', '«Siempre anda distraído»'],
        ['«No vi por qué cayó»', '«Seguro la dejaron mal puesta»'],
      ),
      parrafo(
        'Un hecho se puede ver o comprobar. Si no sabes la causa, no la adivines: escribe lo que viste.',
      ),
    ),
    seccion(
      '4. Quién avisa y cuándo',
      tabla(
        ['Quién', 'A quién', 'Cuándo'],
        ['Cualquier trabajador', 'A su supervisor', 'De inmediato'],
        [
          'La empresa',
          'Al Ministerio de Trabajo, si hubo un accidente mortal o un incidente peligroso',
          'En <strong>24 horas</strong> como máximo desde que ocurrió',
        ],
      ),
      parrafo(
        'El plazo de la empresa no espera a que termine la investigación. Está en el artículo 110 del reglamento de la Ley 29783 (D.S. 005-2012-TR). Por eso tu aviso inmediato es tan importante.',
      ),
    ),
    seccion(
      '5. No te quedes callado',
      lista(
        '<strong>«No pasó nada»:</strong> la próxima vez puede pasar.',
        '<strong>«Ya lo reportará otro»:</strong> si todos piensan igual, nadie avisa.',
        '<strong>«Me van a sancionar»:</strong> nadie puede sancionarte por reportar.',
        '<strong>«Nunca me cuentan qué hicieron»:</strong> pregunta a tu supervisor o al comité de SST.',
      ),
    ),
    aviso('<strong>Reportar no es acusar.</strong> Es cuidar al que viene después de ti.'),
    MAS,
  ],
  [
    parrafo(
      'Investigar es descubrir <strong>por qué</strong> pasó algo, para corregirlo y que no se repita. Se buscan causas, no culpables.',
    ),
    seccion(
      '1. Los pasos',
      '<ol><li><strong>Conserva el lugar.</strong> Ciérralo hasta registrar todo.</li><li><strong>Reúne evidencias.</strong> Fotos, medidas, testigos y documentos.</li><li><strong>Ordena los hechos.</strong> Qué pasó primero, qué pasó después.</li><li><strong>Busca las causas.</strong> Pregunta por qué hasta llegar al fondo.</li><li><strong>Define las medidas.</strong> Con responsable y fecha.</li><li><strong>Comprueba que funcionan.</strong> Y comparte lo aprendido.</li></ol>',
      parrafo(
        'El comité o el supervisor de SST participa en la investigación y sigue el avance de las medidas. Tú aportas lo que viste y lo que conoces de la tarea.',
      ),
    ),
    seccion(
      '2. Las evidencias se pierden: empieza pronto',
      lista(
        '<strong>Primero, lo que se borra:</strong> huellas, manchas, posición de las cosas, luz.',
        '<strong>Luego:</strong> estado de los equipos y las herramientas.',
        '<strong>Después, los documentos:</strong> procedimiento, permisos, mantenimiento, capacitaciones.',
      ),
      parrafo('Los rumores no son evidencia: no se pueden comprobar.'),
    ),
    seccion(
      '3. Escucha a los testigos',
      tabla(
        ['Sí', 'No'],
        ['Lo antes posible, porque los recuerdos cambian', 'Días después'],
        ['A solas y con calma', 'En grupo: unos repiten lo que dicen otros'],
        ['Preguntas abiertas: «¿Qué viste?»', 'Preguntas que empujan: «¿Verdad que corría?»'],
        ['Pedir que cuente todo paso a paso', 'Darle tu versión o amenazarlo'],
      ),
      parrafo(
        'Si dos versiones no coinciden, compáralas con las fotos y las medidas. Cada uno vio desde su lugar.',
      ),
    ),
    seccion(
      '4. Llega a la causa de fondo',
      parrafo(
        'Una persona resbala en el pasillo. Casi siempre hay <strong>más de una causa</strong>:',
      ),
      tabla(
        ['Tipo de causa', 'Qué es', 'En el ejemplo'],
        [
          '<strong>Inmediata</strong>',
          'Lo que se ve justo antes: un acto o una condición insegura',
          'Había agua en el piso',
        ],
        [
          '<strong>Básica</strong>',
          'La razón de fondo. Puede ser un factor del trabajo o uno personal',
          'La tubería goteaba por falta de mantenimiento',
        ],
        [
          '<strong>Falta de control</strong>',
          'Una falla en la gestión de la empresa',
          'Nadie verificaba el plan de mantenimiento',
        ],
      ),
      lista(
        '<strong>Factores del trabajo:</strong> turnos, ritmo, equipos, mantenimiento, procedimientos, comunicación.',
        '<strong>Factores personales:</strong> poca experiencia, temores, tensiones.',
      ),
      parrafo(
        'Pregunta <strong>«¿por qué?»</strong> varias veces. No hay un número fijo: sigue hasta llegar a algo que se pueda corregir. Si la respuesta es «se distrajo» o «no siguió el procedimiento», pregunta qué lo hizo posible.',
      ),
    ),
    seccion(
      '5. Medidas que sí funcionan',
      lista(
        'Cada medida responde a una causa. Una charla no repara una escalera.',
        'Primero, <strong>eliminar</strong> el peligro o <strong>separarlo</strong> de las personas. Los avisos y el EPP van después.',
        'Cada medida lleva <strong>acción, responsable y fecha</strong>.',
        'Luego se comprueba. Si el problema sigue, falta otra causa.',
        'Lo aprendido se comparte con las otras áreas: ahí puede existir el mismo peligro.',
      ),
    ),
    aviso(
      '<strong>¿El informe termina en el nombre de una persona?</strong> Todavía no termina. Falta saber qué hay que corregir.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Zona de despacho, 7:40 de la mañana. El portón enrollable baja de golpe y choca contra el piso. Nadie estaba debajo, pero Iván había pasado hacía unos segundos.</p>',
    decision(
      '¿Qué haces primero?',
      [
        ['Subo el portón para que pase el camión', 'Puede volver a caer, esta vez sobre alguien.'],
        [
          'Alejo a todos y cierro el paso',
          'Primero, que nadie salga dañado. Luego avisas de inmediato.',
        ],
        [
          'Busco el formato para llenarlo',
          'El reporte es importante, pero antes se protege a las personas.',
        ],
      ],
      1,
    ),
    decision(
      'Un compañero trae una escoba y un martillo: «Lo enderezamos y nadie se entera». ¿Qué respondes?',
      [
        [
          'Que limpie y junte las piezas, pero que no toque el portón',
          'También se perderían las piezas que muestran qué falló.',
        ],
        ['Que lo arregle, si termina pronto', 'Nadie sabría por qué cayó, y volvería a caer.'],
        [
          'Que nadie mueva nada y que ya avisé al supervisor',
          'El lugar se conserva hasta la investigación.',
        ],
      ],
      2,
    ),
    decision(
      '¿Qué escribes en el reporte?',
      [
        [
          '«A las 7:40, el portón del despacho bajó solo. No había nadie debajo. Cerramos el paso»',
          'Dice qué pasó, dónde, cuándo y qué se hizo. Son hechos.',
        ],
        [
          '«El portón cayó porque los de mantenimiento no hacen su trabajo»',
          'Es una acusación. La causa todavía no se conoce.',
        ],
        [
          '«Hubo un problema con un portón, pero ya está todo bien»',
          'No dice dónde ni cuándo, y el peligro sigue ahí.',
        ],
      ],
      0,
    ),
    '<p>Protegiste a todos, conservaste el lugar y contaste los hechos. Con eso, la investigación puede empezar bien.</p>',
  ],
  [
    '<p>En tres meses, tres personas tropezaron en la misma grada del comedor. La última fue Mirtha, que se torció el tobillo. Te piden apoyar en la investigación.</p>',
    decision(
      'El encargado quiere pintar la grada ahora mismo. ¿Qué haces primero?',
      [
        [
          'Dejo que la pinten, para que se vea ordenado',
          'Se perdería la evidencia de cómo estaba.',
        ],
        [
          'Espero al informe médico de Mirtha',
          'Mientras tanto, el lugar cambia y otra persona puede tropezar.',
        ],
        ['Cierro el paso y tomo fotos y medidas', 'Proteges a los demás y guardas la evidencia.'],
      ],
      2,
    ),
    decision(
      'Las medidas muestran que esa grada es más alta que las otras. El borrador del informe dice: «Mirtha no miró». ¿Qué opinas?',
      [
        [
          'Que falta preguntar por qué ahí tropiezan todos',
          'Tres personas en la misma grada: la causa está en el lugar, no en Mirtha.',
        ],
        [
          'Que está bien, porque ella no lo negó',
          'Aunque no mirara, la grada seguirá haciendo tropezar a otros.',
        ],
        ['Que hay que añadir los nombres de los otros dos', 'Más nombres no explican la causa.'],
      ],
      0,
    ),
    decision(
      '¿Qué medida propones?',
      [
        [
          'Un correo que pida bajar con cuidado',
          'La grada sigue igual y depende de que todos la recuerden.',
        ],
        [
          'Rehacer la grada, con un responsable y una fecha, y verificar después',
          'Corrige la causa y se puede comprobar.',
        ],
        ['Rehacer la grada cuando haya tiempo', 'Sin responsable ni fecha, no se cumple.'],
      ],
      1,
    ),
    '<p>Rehicieron la grada y, un mes después, nadie más había tropezado. También revisaron las gradas de las otras sedes.</p>',
  ],
] as const;
