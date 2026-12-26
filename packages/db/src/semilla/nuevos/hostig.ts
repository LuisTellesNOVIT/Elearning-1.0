// HOSTIG · T-164 (#609): ficha, lecturas y casos prácticos. Fuentes: Ley 27942 y su reglamento, D.S.
// 014-2019-MIMP con el D.S. 021-2021-MIMP. Contenido de muestra: un especialista lo valida (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000019',
  codigo: 'HOSTIG',
  titulo: 'Prevención del hostigamiento sexual',
  categoria: 'Cumplimiento',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/hostig.jpg',
  descripcion: muestra(
    'Qué es el hostigamiento sexual, cómo se presenta una queja y qué protección debe dar la empresa.',
  ),
  aprendizajes: [
    'Reconocer el hostigamiento sexual y sus manifestaciones',
    'Distinguir las excusas que no cambian lo ocurrido',
    'Presentar una queja o acompañar a quien la presenta',
    'Conocer los plazos y las medidas de protección',
  ],
  habilidades: ['Trato respetuoso', 'Canales de queja', 'Protección a la víctima'],
};

export const LECTURAS = [
  [
    parrafo(
      'El hostigamiento sexual es una <strong>forma de violencia</strong>. La responsabilidad es de quien lo hace, nunca de quien lo vive.',
    ),
    seccion(
      '1. Qué es',
      parrafo(
        'Es una conducta <strong>sexual o sexista no deseada</strong> por la persona que la recibe. Puede crear un ambiente que intimida o humilla, o afectar su trabajo. Aun si eso no ocurre, sigue siendo hostigamiento.',
      ),
      parrafo(
        'Una conducta <strong>sexista</strong> trata a alguien como inferior por ser mujer o por ser hombre. Por ejemplo: «Las mujeres no sirven para manejar maquinaria».',
      ),
      parrafo('Está en la Ley 27942 y en su reglamento, el D.S. 014-2019-MIMP.'),
    ),
    seccion(
      '2. Cómo se manifiesta',
      tabla(
        ['Conducta', 'Ejemplo'],
        ['<strong>Promesas</strong>', 'Ofrecer un ascenso a cambio de favores sexuales'],
        ['<strong>Amenazas</strong>', 'Insinuar un despido si no acepta'],
        ['<strong>Palabras y gestos</strong>', 'Comentarios sobre el cuerpo o gestos obscenos'],
        ['<strong>Imágenes y mensajes</strong>', 'Mostrar o enviar contenido sexual'],
        ['<strong>Contacto físico</strong>', 'Acercamientos o roces no deseados'],
        ['<strong>Represalias</strong>', 'Tratar mal a quien no aceptó'],
      ),
      parrafo('La lista no es cerrada: cuenta toda conducta que encaje en la definición.'),
    ),
    seccion(
      '3. Lo que no hace falta',
      lista(
        '<strong>Que se repita.</strong> Una sola vez puede ser hostigamiento.',
        '<strong>Que la víctima haya dicho «no».</strong> Muchas personas callan por miedo o por sorpresa.',
        '<strong>Que haya un jefe.</strong> Puede venir de alguien del mismo cargo o de un cargo menor.',
        '<strong>Que sea en la empresa o en el horario.</strong> También cuenta en un viaje, una celebración o el celular.',
      ),
      parrafo(
        'La víctima y quien hostiga pueden ser de cualquier sexo, identidad de género u orientación sexual.',
      ),
    ),
    seccion(
      '4. No es excusa',
      tabla(
        ['Lo que se dice', 'Lo que es cierto'],
        ['«Era una broma»', 'Que otros se rían no la hace aceptable'],
        ['«Así nos tratamos aquí»', 'Una costumbre no quita el derecho al respeto'],
        ['«Nunca se quejó»', 'El silencio no es un permiso'],
        ['«Mira cómo se viste»', 'La ropa no justifica ninguna conducta'],
        ['«Fue un halago»', 'No importa solo la intención: era una conducta no deseada'],
      ),
    ),
    seccion(
      '5. Qué puedes hacer desde hoy',
      lista(
        'No celebres ni reenvíes chistes o imágenes de ese tipo.',
        'Si es seguro, di con calma: «Eso no corresponde».',
        'Acércate a la persona afectada, en privado. Pregúntale cómo está y qué necesita.',
        'Informa lo que viste. No hace falta ser la víctima para avisar.',
      ),
    ),
    aviso(
      '<strong>El respeto es parte de la seguridad.</strong> El reglamento reconoce el hostigamiento sexual como un riesgo psicosocial.',
    ),
    MAS,
  ],
  [
    parrafo(
      'Si te pasó, <strong>no es tu culpa</strong> y no tienes que resolverlo a solas. Si lo viste, tu aviso puede detenerlo.',
    ),
    seccion(
      '1. Cómo se presenta la queja',
      tabla(
        ['Pregunta', 'Respuesta'],
        ['¿Quién?', 'La víctima u <strong>otra persona</strong> que conoce los hechos'],
        ['¿Cómo?', '<strong>De palabra o por escrito</strong>, en persona o por medio electrónico'],
        ['¿Ante quién?', 'Recursos Humanos o quien haga sus veces'],
        ['¿Y si el señalado dirige esa área?', 'Ante su <strong>superior inmediato</strong>'],
      ),
      lista(
        'Los canales y los formatos deben estar <strong>a la vista de todos</strong>. Ubícalos hoy.',
        'Cuenta qué pasó, cuándo, dónde y quién lo vio.',
        'Guarda los mensajes o las imágenes, si los tienes. No los compartas en grupos.',
        'Si no tienes pruebas, igual puedes presentar tu queja. Investigar le toca a la empresa.',
        'Si la empresa se entera por otro medio, <strong>también debe investigar</strong>.',
      ),
    ),
    seccion(
      '2. Los plazos de la empresa',
      tabla(
        ['Qué hace', 'Plazo máximo'],
        ['Ofrecer atención médica y psicológica', '<strong>1 día hábil</strong>'],
        ['Dictar las medidas de protección', '<strong>3 días hábiles</strong>'],
        ['Informar al Ministerio de Trabajo', '<strong>6 días hábiles</strong>'],
        ['Informe del Comité de Intervención', '<strong>15 días calendario</strong>'],
        [
          'Decisión de Recursos Humanos',
          '<strong>10 días calendario</strong> desde que recibe el informe',
        ],
      ),
      parrafo(
        'El <strong>Comité de Intervención frente al Hostigamiento Sexual</strong> investiga. Existe desde 20 trabajadores y tiene dos representantes de los trabajadores y dos del empleador. No es el comité de SST. Con menos de 20 trabajadores, esa función la cumple un <strong>delegado</strong>.',
      ),
    ),
    seccion(
      '3. Las medidas de protección',
      lista(
        'Cambiar de lugar o suspender por un tiempo a la persona <strong>señalada</strong>.',
        'Pedir a la autoridad que le impida acercarse o comunicarse con la víctima.',
        'Cambiar de lugar a la víctima, <strong>solo si ella lo pide</strong>.',
        'Proteger también a los testigos, cuando sea necesario.',
      ),
      parrafo(
        '<strong>No es válido</strong> ofrecer vacaciones a la víctima si no las pidió. La empresa le da facilidades para ir al centro de salud o a denunciar.',
      ),
    ),
    seccion(
      '4. Tus derechos en el proceso',
      lista(
        '<strong>Reserva:</strong> tu identidad no se cuenta a personas ajenas al caso. Un testigo puede pedir que no se dé su nombre.',
        '<strong>Respeto:</strong> no te pueden enfrentar cara a cara con la persona señalada, ni pedirte que repitas tu relato una y otra vez, ni cuestionar tu vida personal.',
        '<strong>Empleo:</strong> es nulo el despido, o que no te renueven, por haber presentado una queja o ser testigo a favor de la víctima.',
        '<strong>Continuidad:</strong> la investigación sigue aunque una de las partes deje la empresa.',
      ),
      parrafo(
        'La persona señalada también tiene derecho a conocer los hechos y a dar su versión. Según la gravedad, la sanción puede ser amonestación, suspensión o despido.',
      ),
    ),
    seccion(
      '5. Otras puertas',
      lista(
        '<strong>Línea 1819</strong> del Ministerio de Trabajo: es gratuita y da orientación legal y apoyo emocional.',
        'También puedes acudir a la inspección del trabajo, la Policía, el Ministerio Público o un juez.',
        'Nadie puede exigirte pasar primero por la empresa.',
        '¿Eres practicante o de una contratista? También te protege. Si el señalado es de la empresa principal, presenta tu queja ahí.',
      ),
      parrafo('Algunas acciones judiciales tienen plazos cortos. Pide orientación pronto.'),
    ),
    aviso(
      '<strong>¿Alguien te lo cuenta?</strong> Escucha, no le pidas detalles de más y ofrécele acompañarlo. No prometas resultados: dile qué canales existen.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Karina es electricista y empezó hace dos semanas. Cada vez que pide una herramienta, Rubén, del mismo cargo, dice en voz alta: «Este trabajo es para hombres. Mejor tráenos el café».</p>',
    decision(
      '¿Qué es esto?',
      [
        [
          'Un problema de compañerismo que ellos dos deben conversar',
          'No es un desacuerdo entre dos. La trata como inferior por ser mujer.',
        ],
        [
          'Una falta de respeto, pero no hostigamiento, porque no habla de sexo',
          'La ley también incluye las conductas sexistas, aunque no hablen de sexo.',
        ],
        [
          'Una conducta sexista, que la ley considera hostigamiento sexual',
          'La ley incluye las conductas sexistas no deseadas.',
        ],
      ],
      2,
    ),
    decision(
      'Rubén se defiende: «Ella nunca me dijo que le molestaba». ¿Qué opinas?',
      [
        [
          'Que eso no lo justifica: no hace falta un rechazo expreso',
          'Quien es nuevo puede callar por temor a perder el puesto.',
        ],
        [
          'Que tiene algo de razón: Karina debió avisarle la primera vez',
          'Así la responsabilidad pasa a ella. Le corresponde a quien ofende.',
        ],
        [
          'Que habría que ver si lo repite después de que ella le reclame',
          'Tampoco hace falta que se repita, ni que ella le reclame.',
        ],
      ],
      0,
    ),
    decision(
      'Tú lo escuchaste todo. ¿Qué haces?',
      [
        [
          'Le aconsejo a Karina que no le haga caso y siga trabajando',
          'Con buena intención, la dejas sola con el problema.',
        ],
        [
          'Hablo con ella a solas y le ofrezco ir juntos a Recursos Humanos',
          'La escuchas y la acompañas. Tú también puedes informar lo que viste.',
        ],
        [
          'Reúno a los dos en el almuerzo para que lo aclaren de una vez',
          'La expones y la pones cara a cara con quien la ofende.',
        ],
      ],
      1,
    ),
    '<p>Karina presentó la queja y tú contaste lo que escuchaste. La empresa actuó y el jefe recordó a todos una regla simple: el trabajo se asigna por capacidad.</p>',
  ],
  [
    '<p>Eres supervisor de almacén. Elías te cuenta que un compañero de su mismo cargo le hace comentarios sexuales desde hace días. Está nervioso y te pide que no se arme un escándalo.</p>',
    decision(
      '¿Qué haces con lo que te contó?',
      [
        [
          'Hablo con el compañero para que pare y dejo ahí el tema',
          'Elías queda sin protección y el caso, sin investigar.',
        ],
        [
          'Informo a Recursos Humanos, con reserva, y se lo explico a Elías',
          'La empresa ya conoce el hecho y debe actuar. Elías sabe qué viene.',
        ],
        [
          'Le pido que lo ponga por escrito y que traiga pruebas antes de avisar',
          'La queja puede ser de palabra, y a él no le toca investigar.',
        ],
      ],
      1,
    ),
    decision(
      'Alguien propone darle vacaciones a Elías «hasta que se calmen las cosas». Él no las pidió. ¿Qué dices?',
      [
        [
          'Que es buena idea, porque así no se cruza con el otro',
          'Quien se aleja de su trabajo sería la persona afectada.',
        ],
        [
          'Que mejor lo pasen a otro almacén mientras investigan',
          'Tampoco: a la víctima se la cambia de lugar solo si lo pide.',
        ],
        [
          'Que no es válido y que se evalúe mover al señalado',
          'La protección no debe convertirse en un castigo para la víctima.',
        ],
      ],
      2,
    ),
    decision(
      'En el comedor te preguntan: «¿Es verdad lo de Elías?». ¿Qué respondes?',
      [
        [
          'Que no puedo hablar de eso y cambio de tema',
          'La identidad de las personas se mantiene en reserva.',
        ],
        [
          'Que sí, pero que por favor no lo comenten con nadie',
          'Ya lo confirmaste. Mañana lo sabrá todo el almacén.',
        ],
        [
          'Que recién se investiga y que quizá fue un malentendido',
          'Revelas el caso y, además, pones en duda a Elías.',
        ],
      ],
      0,
    ),
    '<p>Recursos Humanos le ofreció atención psicológica al día siguiente y cambió de turno al compañero señalado. El Comité investigó y Elías siguió en su puesto.</p>',
  ],
] as const;
