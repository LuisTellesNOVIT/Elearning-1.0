// Lecturas de DATOS, RISST y TCAL en 2 partes (T-132 #555). Contenido de muestra: cubren lo que
// pregunta la evaluación final y un especialista las valida antes del uso real (#386).
import { MAS, aviso, lista, parrafo, seccion, tabla } from './lecturas-partes.js';

const pasos = (...items: string[]) => `<ol>${items.map((i) => `<li>${i}</li>`).join('')}</ol>`;

export const LECTURAS_CUMPLIMIENTO = {
  DATOS: [
    [
      parrafo(
        'En el Perú, los datos personales están protegidos por la <strong>Ley 29733</strong>, en digital y en papel.',
      ),
      seccion(
        '1. Las palabras clave',
        tabla(
          ['Palabra', 'Qué es'],
          [
            '<strong>Dato personal</strong>',
            'Lo que identifica a una persona o permite identificarla: nombre, DNI, teléfono, correo, foto',
          ],
          [
            '<strong>Dato sensible</strong>',
            'Salud, huella y otros datos biométricos, ingresos económicos, afiliación sindical, opiniones políticas, entre otros',
          ],
          ['<strong>Titular</strong>', 'La persona a quien se refieren los datos'],
          [
            '<strong>Tratamiento</strong>',
            'Cualquier operación: recoger, guardar, usar, enviar o borrar',
          ],
          [
            '<strong>Encargado</strong>',
            'Quien trata los datos por cuenta de la empresa, como un proveedor de planillas',
          ],
          [
            '<strong>Banco de datos</strong>',
            'Un conjunto organizado de datos, como una planilla. Se inscribe en el Registro Nacional de Protección de Datos Personales',
          ],
        ),
      ),
      seccion(
        '2. Las reglas para usarlos',
        lista(
          '<strong>Consentimiento:</strong> libre, previo, informado, expreso e inequívoco. Para datos sensibles, además, por escrito.',
          '<strong>Informar:</strong> para qué se usarán, quién los tratará y cómo ejercer los derechos.',
          'La persona marca la casilla por sí misma: nunca viene marcada.',
          '<strong>Finalidad:</strong> se usan solo para lo que se informó.',
          '<strong>Proporcionalidad:</strong> se piden solo los necesarios.',
          '<strong>Calidad:</strong> deben ser exactos y estar actualizados.',
          'Se conservan el tiempo necesario o el que exija la ley. Después se eliminan o se <strong>anonimizan</strong>: ya no identifican a nadie.',
        ),
      ),
      seccion(
        '3. Los derechos ARCO y la portabilidad',
        tabla(
          ['Derecho', 'Ejemplo'],
          ['<strong>Acceso</strong>', 'Saber qué datos míos tiene la empresa'],
          ['<strong>Rectificación</strong>', 'Corregir mi dirección equivocada'],
          ['<strong>Cancelación</strong>', 'Pedir que se eliminen'],
          ['<strong>Oposición</strong>', 'Pedir que no usen mi foto en publicidad interna'],
          [
            '<strong>Portabilidad</strong>',
            'Pedir mis datos en un archivo para llevarlos a otra empresa',
          ],
        ),
      ),
      seccion(
        '4. Al compartir y guardar',
        lista(
          'Usa el canal autorizado, envía lo mínimo y solo a quien lo necesita. Nunca por un grupo de WhatsApp.',
          'No des el teléfono de un compañero sin su autorización.',
          'Enviar datos fuera del Perú es un <strong>flujo transfronterizo</strong>: exige una protección adecuada.',
          'Recoge de inmediato lo que imprimes, guárdalo bajo llave y destrúyelo antes de botarlo.',
        ),
      ),
      aviso(
        'La <strong>Autoridad Nacional de Protección de Datos Personales</strong>, del Ministerio de Justicia y Derechos Humanos, supervisa que se cumpla la ley.',
      ),
      parrafo(
        'Para saber más: <a href="https://www.gob.pe/anpd">Autoridad Nacional de Protección de Datos Personales</a>.',
      ),
    ],
    [
      parrafo('La mayoría de los engaños busca que actúes <strong>rápido y sin pensar</strong>.'),
      seccion(
        '1. Reconoce el engaño',
        tabla(
          ['Engaño', 'Cómo llega'],
          ['<strong>Phishing</strong>', 'Un correo que imita a un banco, una empresa o un jefe'],
          ['<strong>Smishing</strong>', 'Un mensaje de texto (SMS)'],
          ['<strong>Vishing</strong>', 'Una llamada que pide tu clave'],
          [
            '<strong>Ransomware</strong>',
            'Un programa que bloquea la información y pide un rescate',
          ],
        ),
        lista(
          'Señales: te apura o amenaza, el remitente tiene un dominio raro o te pide la contraseña.',
          'Pasa el cursor sobre el enlace: si la dirección no coincide con el remitente, desconfía.',
          'El candado indica que la conexión está cifrada. <strong>No</strong> garantiza que la página sea legítima.',
          '¿Llaman del banco? Cuelga y llama al número oficial.',
          '¿Tu gerente pide una transferencia urgente? Confirma por otro canal, como una llamada.',
        ),
      ),
      seccion(
        '2. Protege tus cuentas',
        lista(
          'Usa una frase <strong>larga y única</strong> en cada cuenta, difícil de adivinar. Un gestor de contraseñas te ayuda.',
          'No la anotes en un papel ni se la des a nadie, tampoco al área de Tecnología (TI).',
          'Activa la <strong>verificación en dos pasos</strong>: pide una segunda prueba además de la clave.',
        ),
      ),
      seccion(
        '3. Cuida tus equipos',
        lista(
          'Bloquea la pantalla y guarda los documentos al dejar tu puesto: es el <strong>escritorio limpio</strong>.',
          'Instala las actualizaciones, porque corrigen fallas de seguridad. Usa solo programas que autoriza TI.',
          '¿Un USB desconocido? Entrégalo a TI sin conectarlo.',
          'En una red pública, usa la VPN o los datos de tu celular.',
          'No dejes la laptop sola ni a la vista en el auto. Con el disco <strong>cifrado</strong>, nadie la lee sin la clave.',
        ),
      ),
      seccion(
        '4. Si algo pasa, avisa',
        parrafo(
          'Un <strong>incidente</strong> compromete la confidencialidad, la integridad o la disponibilidad de la información.',
        ),
        pasos(
          'Avisa de inmediato a TI. Si perdiste el celular o la laptop, también a tu jefe.',
          'Cuenta qué pasó y cuándo, qué equipos o datos afecta y qué hiciste.',
          'No borres mensajes ni archivos: sirven para investigar.',
        ),
        parrafo(
          'No esperes al día siguiente. Si el incidente afecta datos personales, la empresa tiene un plazo corto, de <strong>48 horas</strong>, para comunicarlo a la Autoridad (D.S. 016-2024-JUS).',
        ),
        parrafo(
          'También se reporta un error, como enviar un archivo con datos a la persona equivocada. La <strong>Ley 30096</strong> sanciona el acceso ilícito a sistemas informáticos.',
        ),
      ),
      aviso(
        '<strong>¿Hiciste clic por error?</strong> Avisa enseguida. Callar le da más tiempo al atacante.',
      ),
    ],
  ],
  RISST: [
    [
      parrafo(
        'El <strong>Reglamento Interno de Seguridad y Salud en el Trabajo (RISST)</strong> reúne las reglas que todos cumplen en la empresa.',
      ),
      seccion(
        '1. Lo básico',
        tabla(
          ['Pregunta', 'Respuesta'],
          [
            '¿Qué ley lo exige?',
            'La <strong>Ley 29783</strong> y su reglamento, el D.S. 005-2012-TR',
          ],
          [
            '¿Qué empresas deben tenerlo?',
            'Las que tienen <strong>20 o más</strong> trabajadores. Las demás igual cumplen la ley',
          ],
          ['¿Quién lo aprueba?', 'El comité de SST'],
          [
            '¿A quién se entrega?',
            'A todos, en físico o digital y con cargo: trabajadores, contratistas y practicantes',
          ],
          [
            '¿Cuándo se actualiza?',
            'Cuando cambian los procesos. La nueva versión también se entrega',
          ],
          ['¿Quién fiscaliza?', 'SUNAFIL'],
        ),
        parrafo(
          'Los visitantes también lo cumplen y reciben una inducción breve antes de entrar a las áreas operativas.',
        ),
      ),
      seccion(
        '2. Qué trae',
        lista(
          'Objetivos, alcances y la política de SST.',
          'Obligaciones del empleador, los supervisores, el comité, los trabajadores y los contratistas.',
          'Estándares de seguridad.',
          'Preparación y respuesta ante emergencias: cómo actuar, a quién avisar y cuáles son las brigadas.',
        ),
      ),
      seccion(
        '3. Tu parte',
        tabla(
          ['Debes', 'Está prohibido'],
          ['Cumplir las normas y usar el EPP', 'Retirar o anular guardas y sensores'],
          [
            'Ir a las capacitaciones y simulacros',
            'Trabajar bajo los efectos del alcohol o drogas',
          ],
          ['Pasar los exámenes médicos obligatorios', 'Hacer bromas pesadas'],
          [
            'Cooperar cuando se investiga un accidente',
            'Operar equipos sin estar capacitado y autorizado',
          ],
        ),
        parrafo(
          'Incumplirlo puede traer una medida disciplinaria. Su fin es prevenir, no castigar.',
        ),
      ),
      seccion(
        '4. Los documentos que lo acompañan',
        lista(
          '<strong>Política de SST:</strong> el compromiso escrito de proteger la salud, cumplir la ley y dar participación. La firma el empleador y se publica en un lugar visible.',
          '<strong>IPERC:</strong> identifica peligros, evalúa riesgos y define controles.',
          '<strong>Mapa de riesgos:</strong> muestra en un plano los peligros de cada área.',
          '<strong>Línea de base:</strong> la evaluación inicial de la SST en la empresa.',
          '<strong>Plan y programa de capacitación anuales:</strong> los aprueba el comité.',
          '<strong>Auditoría:</strong> una evaluación independiente que verifica si el sistema cumple y funciona.',
        ),
      ),
      aviso(
        '<strong>¿No entiendes algo?</strong> Pregunta a tu supervisor o al comité de SST. Conocer el reglamento es tu derecho y tu deber.',
      ),
      MAS,
    ],
    [
      parrafo(
        'El empleador garantiza la seguridad y todos colaboran. El reglamento dice <strong>qué puedes exigir</strong> y <strong>qué hacer</strong> si algo pasa.',
      ),
      seccion(
        '1. Tus derechos',
        lista(
          'Recibir información sobre los riesgos de tu puesto y sus controles.',
          'Recibir el EPP y las capacitaciones <strong>sin costo</strong>. Si tu EPP se daña, pide el cambio.',
          '<strong>Interrumpir la tarea y alejarte</strong> ante un peligro grave e inminente.',
          'Reportar un peligro sin recibir una sanción.',
          'Elegir a tus representantes ante el comité, o ser candidato.',
          'Si estás gestando o dando de lactar, el empleador evita que hagas labores que pongan en riesgo tu salud o la del bebé.',
        ),
      ),
      seccion(
        '2. El comité de SST',
        lista(
          'Es <strong>paritario</strong>: igual número de representantes del empleador y de los trabajadores.',
          'Aprueba el reglamento y los planes, y vigila que se cumplan.',
          'Participa en la investigación de los accidentes, que realiza el empleador.',
          '¿En tu área no se cumple una norma? Comunícalo al supervisor o al comité.',
        ),
      ),
      seccion(
        '3. Reporta siempre',
        tabla(
          ['Qué ves', 'Qué haces'],
          [
            'Un <strong>acto inseguro</strong>, como quitar una guarda',
            'Avisa al supervisor antes de que cause un accidente',
          ],
          ['Un incidente sin heridos', 'Repórtalo: permite corregir la causa'],
          ['Un accidente', 'Avisa de inmediato a tu supervisor o a la brigada'],
          ['Un compañero en estado de ebriedad', 'Avisa al supervisor: no debe hacer tareas'],
        ),
        parrafo(
          'El empleador notifica a la autoridad los accidentes mortales y los incidentes peligrosos en un máximo de <strong>24 horas</strong>.',
        ),
      ),
      seccion(
        '4. En una emergencia',
        lista(
          'Sigue a la <strong>brigada</strong> y al responsable de la emergencia. Suele haber brigadas de primeros auxilios, evacuación y lucha contra incendios.',
          'Usa las rutas de evacuación y ve al punto de reunión.',
          'Busca hoy los números de emergencia: están en el reglamento, en los paneles y en las señales de tu sede.',
          'Todos participan en los simulacros. Luego se evalúan para corregir lo que falló.',
        ),
      ),
      seccion(
        '5. Cuánto se guardan los registros',
        tabla(
          ['Registro', 'Tiempo'],
          ['Enfermedades ocupacionales', '20 años'],
          ['Accidentes de trabajo e incidentes peligrosos', '10 años'],
          ['Los demás, como el de capacitación y simulacros', '5 años'],
        ),
      ),
      aviso('<strong>Reportar protege.</strong> Nadie puede sancionarte por avisar de un peligro.'),
      MAS,
    ],
  ],
  TCAL: [
    [
      parrafo(
        'Un <strong>trabajo en caliente</strong> produce llama, chispas o calor capaz de encender materiales: soldar, cortar con oxicorte, esmerilar o calentar con soplete.',
      ),
      seccion(
        '1. Los peligros',
        lista(
          'Incendio o explosión, quemaduras, y humos y gases tóxicos.',
          'El oxicorte lanza <strong>escoria fundida</strong> que rueda o cae lejos, incluso a otros niveles.',
          'Mirar el arco sin protección inflama la córnea: es el «ojo de arco».',
          'Las piezas galvanizadas sueltan humos de zinc, que causan la fiebre de humos metálicos.',
        ),
      ),
      seccion(
        '2. Antes de empezar',
        pasos(
          'Pregunta si se puede hacer <strong>en frío</strong>, por ejemplo con pernos. Si no, lleva la pieza al taller de soldadura.',
          'Fuera del taller, ten el <strong>permiso escrito (PETAR)</strong> autorizado.',
          'Retira los combustibles a <strong>11 metros</strong> (NFPA 51B). Cubre con mantas ignífugas lo que no puedas mover.',
          'Tapa las aberturas del piso. Protege el otro lado de los muros metálicos: el calor los atraviesa.',
          'Si puede haber inflamables, mide la atmósfera.',
          'Ten el extintor operativo al alcance y al vigía asignado. Avisa a las áreas vecinas.',
        ),
        parrafo(
          'Nunca sueldes un tambor que tuvo combustible, aunque parezca vacío. Primero se limpia y se verifica que no queden vapores.',
        ),
      ),
      seccion(
        '3. Revisa el equipo',
        lista(
          'Cilindros de pie, con cadena y con su tapa. Los vacíos se marcan. El oxígeno va separado del gas combustible.',
          'Abre la válvula lentamente y busca fugas con <strong>agua jabonosa</strong>, nunca con una llama.',
          'Una manguera dañada se reemplaza: no se repara con cinta.',
          'La <strong>válvula antirretorno</strong> y el arrestallamas frenan el retroceso de la llama hacia el cilindro.',
          'Sin aceite ni grasa en las conexiones de oxígeno. No lo uses para refrescarte: la ropa arde con facilidad.',
          'El acetileno no debe superar <strong>15 psi</strong>.',
          'Al soldar con arco, pon la pinza de masa cerca del punto de soldadura.',
        ),
      ),
      seccion(
        '4. Protégete',
        tabla(
          ['Parte', 'Protección'],
          ['Ojos y cara', 'Careta de soldar con el filtro adecuado'],
          ['Manos y cuerpo', 'Guantes y mandil de cuero'],
          ['Pies y piernas', 'Escarpines o polainas'],
          ['Ropa', 'Cuero o algodón tratado, sin grasa. La sintética se derrite sobre la piel'],
          ['Pulmones', 'Extracción cerca del punto de soldadura o ventilación forzada'],
          ['Los demás', 'Biombos o cortinas de soldadura'],
        ),
      ),
      aviso('<strong>¿Huele a gas?</strong> Detén el trabajo, avisa, ventila y vuelve a evaluar.'),
      MAS,
    ],
    [
      parrafo(
        'El fuego puede empezar cuando la soldadura ya terminó. Por eso hay un <strong>vigía de fuego</strong>.',
      ),
      seccion(
        '1. El vigía de fuego',
        lista(
          'Se dedica <strong>solo a vigilar</strong>. No puede ser el mismo soldador, que mira a través del filtro.',
          'Sabe usar el extintor y dar la alarma, y tiene ambos medios a la mano.',
          'Observa dónde caen las chispas. Si llegan a otro nivel, hace falta otro vigía ahí.',
          'Puede <strong>detener el trabajo</strong>. Por ejemplo, si cambia el viento y las chispas van hacia unos tambores.',
        ),
      ),
      seccion(
        '2. Si algo empieza a arder',
        pasos(
          'Detén el trabajo y da la alarma.',
          'Si el fuego recién empieza y tienes una salida a tu espalda, usa el extintor a <strong>2 o 3 metros</strong>.',
          '<strong>Jala</strong> el seguro, <strong>apunta</strong> a la base, <strong>presiona</strong> y <strong>barre</strong>.',
          'Si no se controla, evacúa.',
        ),
        parrafo(
          '¿Se incendió una manguera de oxicorte? Cierra las válvulas de los cilindros si es seguro y da la alarma.',
        ),
      ),
      seccion(
        '3. El extintor correcto',
        tabla(
          ['Clase', 'Qué arde', 'Recuerda'],
          [
            '<strong>A</strong>',
            'Sólidos, como madera o trapos',
            'El CO₂ no es el más adecuado: no enfría las brasas',
          ],
          ['<strong>B</strong>', 'Líquidos inflamables', 'Polvo químico seco o CO₂. Nunca agua'],
          ['<strong>C</strong>', 'Equipos eléctricos energizados', 'Nunca agua'],
        ),
        parrafo('Antes de empezar, revisa la presión, el seguro y la fecha del extintor.'),
      ),
      seccion(
        '4. Al terminar',
        lista(
          'Cierra las válvulas, enrolla las mangueras y ordena el área.',
          'El vigía <strong>se queda</strong> el tiempo que fija el permiso, <strong>nunca menos de 30 minutos</strong>: algo puede arder sin llama y encenderse después. Hay empresas que piden 60.',
          'Revisa también los niveles de abajo y los alrededores, buscando brasas o humo.',
        ),
        parrafo(
          'El permiso se cierra cuando no quedan brasas ni puntos calientes, los equipos están apagados, los cilindros están cerrados y el vigía cumplió su tiempo.',
        ),
      ),
      aviso(
        '<strong>Terminar de soldar no es terminar el trabajo.</strong> Termina cuando el área quedó segura.',
      ),
      MAS,
    ],
  ],
} satisfies Record<string, [string[], string[]]>;
