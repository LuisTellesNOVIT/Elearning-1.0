// Lecturas de PREV, CONF, MATPEL y MANDEF en 2 partes (T-131 #553). Contenido de muestra: cubren lo que
// pregunta la evaluación final y un especialista en seguridad las valida antes del uso real (#386).
import { MAS, aviso, lista, parrafo, seccion, tabla } from './lecturas-partes.js';

const pasos = (...items: string[]) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;

export const LECTURAS_RIESGO = {
  PREV: [
    [
      parrafo(
        'Para prevenir, primero hay que <strong>reconocer</strong>. Recorre tu área y busca estos riesgos.',
      ),
      seccion(
        '1. Los tipos de riesgo',
        tabla(
          ['Tipo', 'De dónde viene', 'Ejemplo'],
          [
            '<strong>Físico</strong>',
            'Energía del ambiente',
            'Ruido, vibración, radiación, calor o frío extremos',
          ],
          [
            '<strong>Químico</strong>',
            'Gases, vapores, polvos y líquidos',
            'Vapores de solvente, polvo de sílice',
          ],
          [
            '<strong>Biológico</strong>',
            'Virus, bacterias y hongos',
            'Muestras de sangre en un laboratorio',
          ],
          [
            '<strong>Ergonómico</strong>',
            'Posturas, repetición y esfuerzo',
            'Levantar sacos todo el día',
          ],
          ['<strong>Mecánico</strong>', 'Máquinas y herramientas', 'Engranajes sin guarda'],
          [
            '<strong>Locativo</strong>',
            'Pisos, escaleras, techos y espacios',
            'Huecos o desniveles',
          ],
          [
            '<strong>Psicosocial</strong>',
            'Organización del trabajo y relaciones',
            'Sobrecarga o acoso laboral',
          ],
        ),
        lista(
          'El <strong>polvo de sílice</strong> no es solo una molestia: daña los pulmones y causa silicosis, que es irreversible.',
          'Trabajar al sol suma calor y radiación: usa sombra, agua, pausas y bloqueador.',
          'Con sangre o muestras se usan procedimientos, equipo de protección y vacunas.',
        ),
      ),
      seccion(
        '2. Acto y condición insegura',
        lista(
          '<strong>Acto inseguro:</strong> lo que hace una persona y la expone. Por ejemplo, quitar una guarda.',
          '<strong>Condición insegura:</strong> lo que está mal en el entorno. Por ejemplo, un piso mojado sin señalizar.',
          'Orden, limpieza, buena luz y calzado antideslizante evitan caídas, cortes e incendios.',
        ),
      ),
      seccion(
        '3. Lee las señales',
        parrafo('Los colores están en la NTP 399.010-1.'),
        tabla(
          ['Señal', 'Qué indica'],
          ['<strong>Amarillo</strong> con borde negro', 'Advertencia: hay un peligro'],
          ['<strong>Círculo azul</strong>', 'Obligación, como usar casco'],
          [
            '<strong>Rojo</strong>',
            'Prohibición, con círculo y barra diagonal. También identifica los equipos contra incendios',
          ],
          [
            '<strong>Verde</strong>',
            'Salidas, puntos de reunión y primeros auxilios (cruz blanca)',
          ],
          ['<strong>Cinta amarilla</strong>', 'Precaución: entra con cuidado y con autorización'],
          [
            '<strong>Cinta roja</strong>',
            'Prohibido el ingreso: solo pasa el personal autorizado para esa tarea',
          ],
        ),
        lista(
          'Si una señal se cayó o está tapada, repónla si es parte de tu tarea o avisa a tu supervisor.',
          'Las señales temporales se retiran cuando el peligro ya no existe. Si sobran, la gente deja de respetarlas.',
        ),
      ),
      aviso(
        '<strong>La señal avisa, pero no elimina el peligro.</strong> Por eso se combina con otros controles.',
      ),
      MAS,
    ],
    [
      parrafo(
        'Reconocer el peligro es el inicio. Ahora toca <strong>controlarlo</strong>, empezando por lo más efectivo.',
      ),
      seccion(
        '1. La jerarquía de controles',
        parrafo(
          'Este es el orden del D.S. 024-2016-EM, de minería, y se usa en todos los sectores. La Ley 29783 sigue la misma idea: <strong>primero eliminar el peligro y al final el EPP</strong>.',
        ),
        tabla(
          ['Orden', 'Control', 'Ejemplo'],
          ['1', '<strong>Eliminar</strong>', 'Hacer la tarea desde el piso'],
          ['2', '<strong>Sustituir</strong>', 'Cambiar un solvente tóxico por uno a base de agua'],
          [
            '3',
            '<strong>Ingeniería</strong>',
            'Guardas, barandas, extractor en la fuente de humos',
          ],
          [
            '4',
            '<strong>Señalización y controles administrativos</strong>',
            'Señales, procedimientos, capacitación, rotación de personal',
          ],
          ['5', '<strong>Equipo de protección (EPP)</strong>', 'Casco, guantes, lentes'],
        ),
        lista(
          'La <strong>ingeniería</strong> protege aunque alguien se distraiga. Un control <strong>administrativo</strong> depende de que las personas lo cumplan.',
          'Barandas, redes y guardas son <strong>protección colectiva</strong>: cuidan a todos. El EPP cuida solo a quien lo usa bien.',
          'Una <strong>barrera dura</strong>, como un muro, detiene. Una cinta o un cono solo advierten.',
          'Una guarda se retira solo con la máquina <strong>bloqueada</strong>.',
        ),
      ),
      seccion(
        '2. Los documentos que te protegen',
        tabla(
          ['Documento', 'Para qué sirve'],
          ['<strong>IPERC</strong>', 'Identifica peligros, evalúa riesgos y define controles'],
          [
            '<strong>ATS</strong>',
            'Analiza los pasos de la tarea. Lo hace y lo firma el equipo, en el lugar, antes de empezar',
          ],
          ['<strong>PETS</strong>', 'Explica cómo hacer la tarea paso a paso'],
          [
            '<strong>PETAR</strong>',
            'Autoriza una tarea de alto riesgo en un lugar y un momento concretos',
          ],
        ),
      ),
      seccion(
        '3. El permiso de trabajo',
        lista(
          'Se necesita en espacios confinados, trabajos en caliente, en altura y excavaciones, entre otros.',
          'Se firma <strong>antes</strong> de iniciar. Firmar significa que conoces los peligros y los controles.',
          'Si falta un control, no inicies. Si cambian las condiciones, detente y vuelve a evaluar.',
          'En el cambio de turno, el nuevo equipo revisa el área, y el permiso se emite o se revalida.',
          'Al terminar se <strong>cierra</strong>: se verifica que el área quedó segura y se firma.',
        ),
      ),
      seccion(
        '4. Si ves algo inseguro',
        pasos(
          'Detén la tarea si el peligro es grave. Es un derecho que reconoce la Ley 29783.',
          'Señaliza o aísla la zona. Si hay un cable en un charco, no te acerques.',
          'Avisa a tu supervisor de inmediato.',
          'Reporta el lugar exacto, qué viste, el riesgo y lo que hiciste. Una foto ayuda.',
        ),
        lista(
          'Reporta aunque ya lo hayas corregido: así se busca la causa y no se repite.',
          'Si te piden trabajar sin permiso para ganar tiempo, niégate y avisa.',
        ),
      ),
      aviso(
        'Tu empresa debe darte <strong>al menos cuatro capacitaciones al año</strong> en seguridad y salud.',
      ),
      MAS,
    ],
  ],
  CONF: [
    [
      parrafo(
        'Un espacio confinado puede parecer seguro y tener un aire <strong>mortal</strong>. Aprende a reconocerlo y a medirlo.',
      ),
      seccion(
        '1. Cómo reconocerlo',
        lista(
          'Tiene <strong>entradas y salidas limitadas</strong>.',
          'Su <strong>ventilación natural es deficiente</strong>.',
          'No está hecho para que una persona permanezca en él.',
        ),
        parrafo('Ejemplos: tanques, pozos, cámaras subterráneas, silos y tolvas.'),
        parrafo(
          '¿Ves un buzón abierto y sin señalizar? No te asomes ni ingreses. Señalízalo y avisa.',
        ),
      ),
      seccion(
        '2. Qué puede hacerte daño',
        tabla(
          ['Peligro', 'Qué debes saber'],
          [
            '<strong>Poco oxígeno</strong>',
            'Afecta tu juicio y te desmaya sin aviso. El nitrógeno, sin olor ni color, lo desplaza',
          ],
          [
            '<strong>Mucho oxígeno</strong>',
            'Todo se enciende con más facilidad. Por eso no se ventila con oxígeno puro',
          ],
          [
            '<strong>Monóxido de carbono</strong>',
            'No tiene color ni olor. Sale de motores: mantenlos lejos de la entrada',
          ],
          [
            '<strong>Sulfuro de hidrógeno</strong>',
            'Huele a huevo podrido, pero anula el olfato. Se queda abajo',
          ],
          ['<strong>Metano</strong>', 'Es inflamable y más liviano que el aire. Se acumula arriba'],
          ['<strong>Material suelto</strong>', 'Los granos de un silo pueden ceder y sepultarte'],
        ),
        lista(
          'La materia orgánica que se descompone, los residuos químicos y la soldadura producen gases.',
          'La soldadura, además, consume oxígeno.',
        ),
      ),
      seccion(
        '3. Mide bien',
        pasos(
          'Una persona <strong>capacitada</strong> hace la prueba de respuesta del detector, como indica el fabricante.',
          'Mide <strong>desde afuera</strong>, con una sonda: arriba, al medio y abajo.',
          'Espera unos segundos por cada metro de manguera, para que la muestra llegue al sensor.',
          'Sigue el orden: <strong>oxígeno, inflamables y tóxicos</strong>. Sin oxígeno suficiente, la lectura de inflamables puede fallar.',
          'Anota los resultados en el permiso.',
        ),
        tabla(
          ['Qué se mide', 'Para entrar'],
          ['Oxígeno', 'Entre 19.5 % y 23.5 %'],
          ['Gas inflamable', 'Menos de 10 % del límite inferior de explosividad (LEL)'],
          ['Gases tóxicos', 'Por debajo del límite permitido de cada gas'],
        ),
      ),
      aviso(
        '<strong>¿La medición no es buena?</strong> Nadie entra. Ventila con aire limpio y vuelve a medir.',
      ),
      MAS,
    ],
    [
      parrafo(
        'Nadie entra solo con un aviso. Se necesita <strong>permiso, vigía y un plan de rescate listo</strong>.',
      ),
      seccion(
        '1. Antes de entrar',
        pasos(
          'Ten el <strong>permiso escrito (PETAR)</strong> firmado por el supervisor responsable, que antes verifica los controles.',
          '<strong>Bloquea y etiqueta</strong> las energías.',
          '<strong>Ventila</strong> con aire limpio y <strong>mide</strong> la atmósfera.',
          'Coloca <strong>barreras y señales</strong> alrededor de la entrada.',
          'Ponte el arnés, conectado a la línea de recuperación.',
        ),
        parrafo(
          'El permiso lleva los nombres de quienes entran y del vigía, las mediciones, los bloqueos y el plan de rescate. Solo entra el personal capacitado que figura en él.',
        ),
        lista(
          'Si puede haber gases inflamables, usa iluminación a prueba de explosión y herramientas antichispa.',
        ),
      ),
      seccion(
        '2. El vigía',
        lista(
          'Se queda <strong>afuera</strong> y solo se dedica a vigilar.',
          'Registra quién entra y quién sale.',
          'Mantiene la comunicación y tiene cómo activar el rescate.',
          'Puede ordenar la salida de todos ante cualquier peligro.',
          '<strong>Nunca</strong> ingresa ni deja su puesto. Si debe retirarse, salen todos.',
        ),
      ),
      seccion(
        '3. Durante el trabajo',
        parrafo('El aire puede cambiar en minutos, así que se sigue midiendo.'),
        tabla(
          ['Qué pasa', 'Qué haces'],
          ['Suena la alarma del detector', 'Sales de inmediato'],
          ['El oxígeno baja a 19 %', 'Todos salen: está por debajo de 19.5 %'],
          ['Alguien se siente mareado', 'El vigía ordena la salida y avisa al supervisor'],
        ),
      ),
      seccion(
        '4. El rescate',
        lista(
          'El plan, los equipos y los rescatistas están listos <strong>antes</strong> del ingreso, y se practican en simulacros.',
          'La primera opción es sacar a la persona <strong>desde afuera</strong>, con el trípode, el arnés y la línea.',
          'Si un rescatista debe entrar, usa un equipo autónomo o con suministro de aire. Los filtros no sirven.',
          'Afuera, lleva a la persona a un lugar con aire limpio, evalúa si respira y pide atención médica. Si no respira con normalidad, inicia la RCP.',
        ),
      ),
      aviso(
        '<strong>No entres a rescatar sin equipo.</strong> El mismo aire que desmayó a tu compañero puede desmayarte a ti.',
      ),
      MAS,
    ],
  ],
  MATPEL: [
    [
      parrafo(
        'La etiqueta y la hoja de seguridad te dicen, <strong>antes de abrir</strong>, qué puede hacerte un producto.',
      ),
      seccion(
        '1. El rombo NFPA 704',
        tabla(
          ['Color', 'Qué indica'],
          ['<strong>Azul</strong>', 'Riesgo para la salud'],
          ['<strong>Rojo</strong>', 'Inflamabilidad'],
          ['<strong>Amarillo</strong>', 'Reactividad o inestabilidad'],
          [
            '<strong>Blanco</strong>',
            'Riesgo especial. W tachada: no mezclar con agua. OX: oxidante',
          ],
        ),
        parrafo(
          'Los números van de <strong>0, riesgo mínimo, a 4, riesgo máximo</strong>. Un 3 en amarillo advierte que el producto es muy inestable.',
        ),
      ),
      seccion(
        '2. Los pictogramas del SGA',
        parrafo(
          'El Sistema Globalmente Armonizado usa rombos con borde rojo, fondo blanco y símbolo negro.',
        ),
        tabla(
          ['Símbolo', 'Peligro'],
          ['Llama', 'Inflamable'],
          ['Llama sobre un círculo', 'Comburente: aviva el fuego'],
          ['Calavera con tibias', 'Toxicidad aguda: puede causar la muerte'],
          ['Líquido que daña una mano y una superficie', 'Corrosivo'],
          ['Silueta con estrella en el pecho', 'Daño grave a la salud, como cáncer'],
        ),
        lista(
          'La etiqueta lleva el nombre del producto y del proveedor, los pictogramas, las indicaciones de peligro y los consejos de prudencia.',
          'La palabra <strong>«Peligro»</strong> se usa para lo más grave y <strong>«Atención»</strong>, para lo menos grave.',
        ),
      ),
      seccion(
        '3. La hoja de seguridad',
        parrafo(
          'Tiene <strong>16 secciones</strong>. Debe estar en español, vigente y a la mano donde se usa el producto.',
        ),
        tabla(
          ['Necesitas saber', 'Sección'],
          ['Qué hacer si te salpica', '4 · Primeros auxilios'],
          ['Qué extintor usar', '5 · Lucha contra incendios'],
          ['Qué hacer en un derrame', '6 · Vertido accidental'],
          ['Cómo guardarlo', '7 · Manipulación y almacenamiento'],
          ['Qué EPP usar', '8 · Controles de exposición y protección personal'],
        ),
      ),
      seccion(
        '4. Envases',
        lista(
          'Usa el envase original. Si trasvasas, el nuevo envase también lleva etiqueta.',
          '<strong>Nunca</strong> uses una botella de bebida: alguien puede tomar el producto.',
          '¿No tiene etiqueta? No lo uses, no lo huelas ni lo pruebes. Apártalo y repórtalo.',
        ),
      ),
      seccion(
        '5. En el transporte',
        lista(
          'La ONU usa <strong>9 clases</strong>. Por ejemplo, 2: gases; 3: líquidos inflamables; 8: corrosivos.',
          'El <strong>número ONU</strong>, de 4 dígitos, identifica la sustancia. Con él buscas en la Guía de Respuesta en caso de Emergencia (GRE) los peligros, la distancia de aislamiento y las primeras acciones.',
          'En el Perú, la <strong>Ley 28256</strong> regula el transporte terrestre de materiales peligrosos.',
        ),
      ),
      MAS,
    ],
    [
      parrafo('Dos productos seguros por separado pueden ser peligrosos <strong>juntos</strong>.'),
      seccion(
        '1. Lo que no se junta',
        tabla(
          ['No juntes', 'Qué puede pasar'],
          ['Lejía con ácido muriático', 'Se libera gas cloro, que es tóxico'],
          ['Ácidos con bases', 'Reaccionan con calor y pueden salpicar'],
          ['Oxidantes con inflamables', 'El oxidante aviva el fuego'],
          [
            'Productos que reaccionan con agua y tuberías o rociadores',
            'Una fuga puede causar una reacción violenta',
          ],
          ['Químicos con alimentos o bebidas', 'Se contaminan, aunque estén tapados'],
        ),
        parrafo(
          'Para diluir un ácido, agrega <strong>el ácido al agua</strong>, lentamente. Nunca al revés.',
        ),
      ),
      seccion(
        '2. Un almacén seguro',
        lista(
          'Los <strong>corrosivos</strong> van en repisas bajas, para que no te salpiquen la cara.',
          'Las <strong>bandejas</strong> bajo los cilindros retienen las fugas.',
          'Los <strong>inflamables</strong> necesitan ventilación, extintores adecuados, señales y estar lejos de chispas.',
          'La <strong>ducha y el lavaojos</strong> están cerca y se revisan.',
          'Al trasvasar un inflamable, conecta el tambor a tierra para evitar chispas por electricidad estática.',
        ),
      ),
      seccion(
        '3. Protégete',
        tabla(
          ['Parte', 'Protección'],
          ['Ojos y cara', 'Gafas herméticas y careta, si es corrosivo'],
          ['Manos', 'Los guantes que indica la hoja. El látex no sirve para todo'],
          ['Respiración', 'Cartuchos para vapores orgánicos, si usas solventes'],
        ),
        lista(
          '¿Se rompió el guante? Detente, lávate las manos y cámbialo.',
          'Quítate los guantes volteándolos hacia adentro, sin tocar la parte de afuera.',
          'Lávate las manos antes de comer o fumar.',
        ),
      ),
      seccion(
        '4. Si hay un derrame',
        tabla(
          ['Si no lo conoces', 'Si es pequeño y lo conoces'],
          ['Aléjate y avisa', 'Usa el EPP que indica la hoja'],
          ['Aísla la zona', 'Rodéalo y contenlo con absorbente'],
          [
            'Quédate con el viento a tu espalda y en un lugar más alto',
            'Recógelo como residuo peligroso, igual que el agua de limpieza',
          ],
        ),
        lista(
          'Aleja toda chispa o llama.',
          'El kit lleva absorbente, guantes, lentes y bolsas para residuos peligrosos.',
          'Nada va al desagüe ni al tacho común. Se rotula y lo recoge una empresa autorizada.',
        ),
      ),
      aviso(
        '<strong>¿Te salpicó los ojos?</strong> Lávalos con abundante agua por al menos 15 minutos y pide atención médica.',
      ),
      MAS,
    ],
  ],
  MANDEF: [
    [
      parrafo(
        'El manejo defensivo es <strong>anticipar</strong> los errores de los demás y las condiciones de la vía. Empieza antes de encender el motor.',
      ),
      seccion(
        '1. ¿Puedes conducir hoy?',
        lista(
          'Necesitas licencia y <strong>autorización interna</strong> vigentes.',
          '<strong>Cero alcohol</strong>, ni una pequeña cantidad.',
          'Duerme lo suficiente, toma agua y respeta las pausas.',
          '¿Tienes gripe o tomas un medicamento que da sueño? Infórmalo antes de conducir.',
        ),
      ),
      seccion(
        '2. La inspección de 360°',
        parrafo(
          'Camina alrededor del vehículo <strong>antes de subir</strong>, al inicio de cada turno, y anótalo en tu lista de verificación.',
        ),
        tabla(
          ['Dónde', 'Qué revisas'],
          ['Afuera', 'Llantas, luces, espejos, daños y fugas debajo. Que no haya nadie cerca'],
          ['Cabina', 'Frenos, cinturones, bocina, alarma de retroceso e indicadores del tablero'],
          ['Emergencia', 'Extintor, botiquín, conos o triángulos y tacos'],
        ),
      ),
      seccion(
        '3. Si algo falla, no sale',
        lista(
          'Con los frenos malos o una llanta con un corte profundo, el vehículo <strong>queda fuera de servicio</strong> hasta su reparación.',
          'Si el líquido de frenos está bajo, repórtalo: puede haber una fuga.',
        ),
      ),
      seccion(
        '4. Que te vean',
        lista(
          'Lleva las luces encendidas <strong>de día y de noche</strong>.',
          'La <strong>pértiga con banderín y la circulina</strong> ayudan a los operadores de equipos pesados a ver tu camioneta.',
          'Todos van sentados en la cabina y con cinturón, también en trayectos cortos. Nadie viaja en la tolva.',
        ),
      ),
      seccion(
        '5. Al estacionar y al salir',
        lista(
          'Entra en <strong>retroceso</strong>, para salir de frente, y solo en una zona autorizada.',
          'Pon el freno de mano y los <strong>tacos</strong>. En una pendiente, van del lado hacia donde podría rodar.',
          'Antes de mover el vehículo, repite la vuelta de 360°, toca la bocina y verifica que nadie esté cerca.',
        ),
      ),
      MAS,
    ],
    [
      parrafo(
        'En la mina compartes la vía con equipos enormes. <strong>Nunca supongas que te vieron.</strong>',
      ),
      seccion(
        '1. Cerca de equipos pesados',
        lista(
          'El <strong>punto ciego</strong> es la zona que el operador no ve desde su cabina. En un camión minero es muy amplia.',
          'Pide autorización por radio y <strong>espera la respuesta</strong> antes de acercarte.',
          'El equipo pesado suele tener la preferencia, según el reglamento interno.',
        ),
      ),
      seccion(
        '2. Velocidad y distancia',
        lista(
          'El <strong>reglamento interno</strong> fija los límites de velocidad y la distancia con los equipos pesados.',
          'En vía seca, deja <strong>al menos 3 segundos</strong> con el vehículo de adelante. Con lluvia, barro o carga, deja más.',
          'Frena <strong>antes</strong> de la curva, no dentro de ella.',
          'No adelantes en curvas, en pendientes sin visibilidad ni donde esté prohibido.',
        ),
      ),
      seccion(
        '3. Qué hago si…',
        tabla(
          ['Situación', 'Qué haces'],
          ['Hay polvo y no ves', 'Bajas la velocidad o te detienes en un lugar seguro'],
          ['Hay neblina', 'Usas luces bajas: las altas rebotan'],
          ['Te encandilan de noche', 'Miras al borde derecho de la vía'],
          ['Bajas una pendiente larga', 'Usas marcha baja y freno de motor. Nunca neutro'],
          [
            'Los frenos responden menos',
            'Se recalentaron: usas marcha baja y te detienes en un lugar seguro',
          ],
          [
            'Se revienta una llanta',
            'Sujetas firme el volante, sueltas el acelerador y frenas suave',
          ],
          [
            'Derrapa la parte de atrás',
            'Sueltas el acelerador y giras suave hacia donde se va la parte trasera',
          ],
        ),
        lista(
          'Las <strong>bermas</strong> marcan el borde y contienen a un vehículo que se desvía.',
          'Las <strong>rampas de escape</strong> detienen a un vehículo sin frenos. Se mantienen libres.',
        ),
      ),
      seccion(
        '4. Fatiga y distracciones',
        lista(
          'A 60 km/h, 2 segundos sin mirar la vía son <strong>más de 30 metros</strong> a ciegas.',
          'No uses el celular ni comas al conducir. Para usar la radio, detente o pídeselo a tu copiloto.',
          'Un <strong>microsueño</strong> dura pocos segundos y no lo controlas. No recordar los últimos kilómetros es una señal.',
          '¿Tienes sueño? Detente en un lugar seguro y avisa. La música y el aire no lo quitan.',
        ),
      ),
      seccion(
        '5. Reporta todo',
        lista(
          'Reporta también un roce con la berma, un choque leve o un <strong>casi choque</strong>: ayuda a evitar el siguiente accidente.',
          'Si no hay peligro, no muevas el vehículo. Señaliza, porque la escena ayuda a investigar.',
          'Si hay una roca en la vía, detente de forma segura, señaliza y avisa por radio.',
          'Incluye el lugar, la hora, las condiciones de la vía, qué pasó, quiénes participaron y qué hiciste.',
        ),
      ),
      aviso('El reporte busca <strong>causas</strong>, no culpables.'),
      MAS,
    ],
  ],
} satisfies Record<string, [string[], string[]]>;
