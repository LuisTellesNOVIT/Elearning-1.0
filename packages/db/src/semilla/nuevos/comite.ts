// COMITE · T-164 (#609): ficha, lecturas y casos prácticos. Contenido de muestra: un especialista en
// seguridad lo valida antes del uso real (#386).
import { muestra } from '../datos-etapa-1.js';
import type { FichaCurso } from './ficha.js';
import { MAS, aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';

export const FICHA: FichaCurso = {
  id: '45800000-0000-4000-8000-000000000020',
  codigo: 'COMITE',
  titulo: 'Comité, supervisor de SST e inspecciones',
  categoria: 'Cumplimiento',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/comite.jpg',
  descripcion: muestra(
    'Cómo se elige y trabaja el comité o el supervisor de SST, y cómo inspeccionar un área hasta corregir lo encontrado.',
  ),
  aprendizajes: [
    'Explicar qué hacen el comité y el supervisor de SST, y quién los elige',
    'Llevar una reunión válida, con acuerdos claros y su acta',
    'Inspeccionar un área y registrar hechos, no opiniones',
    'Dar seguimiento a cada medida hasta comprobar que funciona',
  ],
  habilidades: [
    'Participación en el comité de SST',
    'Inspecciones internas',
    'Seguimiento de acuerdos',
  ],
};

export const LECTURAS = [
  [
    parrafo(
      'El comité y el supervisor de SST son la voz de los trabajadores en la prevención. Los regulan la <strong>Ley 29783</strong> (artículos 29 a 33) y su reglamento, el <strong>D.S. 005-2012-TR</strong> (artículos 38 a 73).',
    ),
    seccion(
      '1. ¿Comité o supervisor?',
      tabla(
        ['', 'Comité de SST', 'Supervisor de SST'],
        [
          '<strong>Cuándo</strong>',
          'Con <strong>20 o más</strong> trabajadores',
          'Con <strong>menos de 20</strong>',
        ],
        [
          '<strong>Quiénes</strong>',
          'De 4 a 12 miembros: la mitad de la empresa y la mitad de los trabajadores',
          'Un trabajador elegido por sus compañeros',
        ],
        [
          '<strong>Cuánto dura</strong>',
          'Los representantes de los trabajadores, de 1 a 2 años',
          'De 1 a 2 años',
        ],
      ),
      parrafo('El supervisor de SST no es tu jefe de área: es otra función.'),
    ),
    seccion(
      '2. La elección',
      lista(
        'Los trabajadores eligen a sus representantes, titulares y suplentes, con <strong>voto secreto y directo</strong>.',
        'El personal de dirección y de confianza no vota en esa elección. La empresa designa a sus propios representantes.',
        'Si hay sindicato, el más representativo convoca. Si no hay, convoca la empresa.',
        'Para ser representante debes ser trabajador de la empresa y tener 18 años o más. De preferencia, con capacitación en SST o en un puesto que conozca los riesgos.',
        'El propio comité elige a su presidente y a su secretario. Si no hay consenso en dos sesiones seguidas, la presidencia se sortea y la otra parte asume la secretaría.',
      ),
    ),
    seccion(
      '3. Qué hace y qué no hace',
      tabla(
        ['Sí', 'No'],
        [
          'Aprueba el reglamento interno y el plan anual, y vigila que se cumplan',
          'Fijar sueldos o turnos ajenos a la SST',
        ],
        ['Hace inspecciones periódicas', 'Decidir sanciones'],
        [
          'Participa en la investigación de incidentes y accidentes, y recomienda medidas',
          'Buscar culpables',
        ],
        [
          'Revisa cada mes las estadísticas y sigue sus acuerdos',
          'Esperar a que alguien se lastime',
        ],
      ),
      parrafo(
        'Las medidas las ejecuta la empresa: debe <strong>garantizar que se cumplan los acuerdos</strong> del comité. Que exista un comité no le quita su responsabilidad.',
      ),
    ),
    seccion(
      '4. Una reunión que vale',
      lista(
        '<strong>Una vez al mes</strong>, en un día fijado antes y dentro de la jornada de trabajo.',
        '<strong>Reunión extraordinaria:</strong> si la convoca el presidente, si la piden al menos dos miembros o si ocurre un accidente mortal.',
        '<strong>Quórum:</strong> la mitad más uno. En un comité de 8, son 5.',
        '<strong>¿No hay quórum?</strong> El presidente cita de nuevo dentro de los 8 días siguientes. Esa reunión se hace con los que asistan.',
        '<strong>Acuerdos:</strong> primero se busca el consenso. Si no se logra, decide la mayoría simple. Si hay empate, decide el voto del presidente.',
        '<strong>Acta:</strong> cada sesión se anota en el <strong>libro de actas</strong>. Reciben copia los miembros y la máxima autoridad de la empresa.',
      ),
      parrafo(
        'Un buen acuerdo dice <strong>qué, quién y cuándo</strong>. El supervisor de SST lleva un registro de lo que acuerda con la máxima autoridad de la empresa.',
      ),
      parrafo(
        'Si el sindicato es mayoritario, el comité suma un <strong>observador</strong> del sindicato. Asiste sin voz ni voto, pero puede pedir información.',
      ),
    ),
    seccion(
      '5. Lo que protege a los representantes',
      lista(
        '<strong>Licencia con goce</strong> de 30 días naturales al año para cumplir su función. La autoriza antes el comité. Al supervisor se la autoriza la empresa.',
        '<strong>Protección contra el despido sin causa</strong>, desde la convocatoria a elecciones hasta 6 meses después de terminar la función.',
        '<strong>Capacitación</strong> especializada, a cargo de la empresa y dentro de la jornada.',
        'Una <strong>tarjeta o distintivo</strong> visible, para que todos los reconozcan.',
      ),
      parrafo(
        'Pierde el cargo quien falta sin justificar a 3 sesiones seguidas o a 4 alternadas. Entonces entra su suplente.',
      ),
    ),
    aviso(
      '<strong>¿Sabes quién te representa?</strong> Averigua hoy su nombre y cuéntale un peligro de tu área.',
    ),
    MAS,
  ],
  [
    parrafo(
      'Inspeccionar es <strong>ir, mirar y comprobar</strong>. Sirve para encontrar un peligro antes de que lastime a alguien. No es una visita para sorprender ni para sancionar.',
    ),
    seccion(
      '1. Prepárate',
      lista(
        'Define el área, la fecha, la ruta y quiénes van.',
        'Lee el IPERC, el mapa de riesgos y los reportes recientes del área.',
        'Revisa la inspección anterior: ¿qué quedó pendiente?',
        'Lleva una <strong>lista de verificación</strong>. Es una guía: anota también lo que no aparece en ella.',
        'Usa el EPP que exige la zona. Si no lo tienes, no entres.',
      ),
    ),
    seccion(
      '2. Recorre y escucha',
      lista(
        'Mira arriba, abajo, atrás y adentro. Incluye los rincones que casi nadie visita: depósitos, techos, estacionamiento.',
        'Observa cómo se trabaja de verdad, no solo cómo están las cosas.',
        'Pregunta a quien hace la tarea: <strong>«¿Qué es lo más difícil o peligroso aquí?»</strong>. Hazlo sin distraer a quien opera un equipo.',
        'No manejes ni pruebes máquinas. Pide que lo haga quien está autorizado.',
        'Si no sabes evaluar algo, como un gas o el ruido, anótalo y pide una medición o la ayuda de un especialista.',
      ),
      aviso(
        '<strong>¿Hay un peligro inminente?</strong> No esperes al informe: haz que se detenga la tarea, aleja a las personas y avisa al responsable en ese momento.',
      ),
    ),
    seccion(
      '3. Registra hechos',
      tabla(
        ['No ayuda', 'Sí ayuda'],
        [
          '«Almacén en mal estado»',
          '«Almacén 2, pasillo C: tres focos apagados sobre la escalera»',
        ],
        [
          '«El personal es descuidado»',
          '«Dos personas cortaban sin lentes. No había lentes en el armario»',
        ],
        ['«Todo conforme»', '«Se revisó el pasillo C. No se revisó el altillo: estaba cerrado»'],
      ),
      parrafo(
        'Anota el lugar exacto en el momento, no de memoria. Una foto ayuda: enfoca la condición, no los rostros. La empresa debe llevar un <strong>registro de inspecciones internas</strong> (artículo 33 del reglamento).',
      ),
    ),
    seccion(
      '4. Ordena por riesgo',
      parrafo('Piensa qué tan probable y qué tan grave sería el daño. Un ejemplo para ordenar:'),
      tabla(
        ['Prioridad', 'Qué se hace'],
        ['<strong>Alta</strong>', 'Se actúa de inmediato'],
        ['<strong>Media</strong>', 'Se corrige en un plazo corto'],
        ['<strong>Baja</strong>', 'Se programa con una fecha'],
      ),
      parrafo('Tu empresa define sus niveles y sus plazos. Usa los suyos.'),
    ),
    seccion(
      '5. Haz seguimiento hasta el final',
      '<ol><li>Cada hallazgo lleva <strong>una medida, un responsable y una fecha</strong>.</li><li>El comité revisa el avance en su reunión mensual y lo anota en el acta.</li><li>Al vencer la fecha, <strong>vuelve al lugar</strong> y comprueba. «Me dijeron que ya está» no es comprobar.</li><li>Pregunta a quienes trabajan ahí si el problema se resolvió.</li><li>Si funciona, se cierra. Si no, sigue abierto y se busca otra medida.</li></ol>',
      lista(
        'Si el mismo hallazgo <strong>se repite</strong>, falta corregir la causa de fondo.',
        'Si una medida <strong>vence sin cumplirse</strong>, llévala a la reunión, déjala en el acta y pide respuesta a la gerencia.',
        'Si aun así no hay una respuesta satisfactoria, los representantes de los trabajadores pueden acudir a la autoridad de trabajo.',
        'Cuenta al área qué se corrigió. Quien ve resultados vuelve a avisar.',
      ),
    ),
    aviso(
      '<strong>Una inspección no termina con el informe.</strong> Termina cuando el peligro está controlado.',
    ),
    MAS,
  ],
] as const;

export const CASOS = [
  [
    '<p>Nilda trabaja en despacho y sus compañeros la eligieron para el comité, que tiene 6 miembros. Hoy es su primera reunión y solo llegaron 3. En la agenda está el humo de los camiones que entra al almacén.</p>',
    decision(
      '¿Qué corresponde hacer?',
      [
        [
          'Tomar los acuerdos y avisar a los que faltaron',
          'Sin quórum no se puede sesionar, aunque después se avise.',
        ],
        [
          'Pasar la agenda a la reunión del próximo mes',
          'La nueva cita no espera tanto: es dentro de 8 días.',
        ],
        [
          'Dejar un acta y que el presidente cite de nuevo',
          'El quórum es la mitad más uno: 4 de 6. La nueva reunión vale con los que asistan.',
        ],
      ],
      2,
    ),
    decision(
      'En la nueva reunión, unos quieren un extractor y otros, mover la zona de carga. Ya conversaron bastante y no hay consenso. ¿Qué sigue?',
      [
        [
          'Votan, y decide la mayoría simple',
          'Primero se busca el consenso. Si no se logra, se vota.',
        ],
        [
          'Decide la gerencia, porque ella pagará la medida',
          'El comité toma sus propios acuerdos. La empresa los hace cumplir.',
        ],
        [
          'Se retira el tema hasta que todos opinen igual',
          'El humo seguiría entrando mientras tanto.',
        ],
      ],
      0,
    ),
    decision(
      'Ganó la propuesta de mover la zona de carga. ¿Cómo debe quedar en el acta?',
      [
        [
          '«Se conversó sobre el humo y todos se comprometieron a mejorar»',
          'No dice qué se hará. Nadie podrá verificarlo.',
        ],
        [
          '«Mover la carga al patio norte. Operaciones, 15 de marzo»',
          'Dice qué, quién y cuándo. El próximo mes se puede revisar.',
        ],
        [
          '«Mover la zona de carga cuando haya presupuesto»',
          'Sin responsable ni fecha, el acuerdo se olvida.',
        ],
      ],
      1,
    ),
    '<p>El acuerdo quedó en el libro de actas y Nilda llevó la noticia a su área. En la siguiente reunión, lo primero fue revisar si se había cumplido.</p>',
  ],
  [
    '<p>Hugo es supervisor de SST en una lavandería de 14 trabajadores. Hoy inspecciona la zona de planchado. Lleva su lista de verificación y su distintivo.</p>',
    decision(
      'Delia, que plancha ahí, le comenta que al final del turno el calor se vuelve insoportable. En la lista no hay nada sobre eso. ¿Qué hace Hugo?',
      [
        [
          'Le pregunta más, lo anota y pide medir el calor',
          'La lista es una guía. Delia le mostró un peligro que no se ve en un recorrido de la mañana.',
        ],
        [
          'Termina la lista y le sugiere tomar más agua',
          'El agua ayuda, pero el problema queda sin registrar.',
        ],
        [
          'Le pide que lo converse con el área de personal',
          'También es un tema de seguridad y salud: le toca registrarlo.',
        ],
      ],
      0,
    ),
    decision(
      'Ve que el sensor que detiene la prensa está anulado con cinta. Una persona la está usando. ¿Qué hace?',
      [
        [
          'Lo anota como prioridad alta y sigue el recorrido',
          'El informe llega tarde: la prensa puede atrapar una mano ahora.',
        ],
        [
          'Retira la cinta y prueba él mismo la prensa',
          'No está autorizado para operarla y puede lastimarse.',
        ],
        [
          'Pide detenerla y avisa ya al responsable',
          'Ante un peligro inminente se actúa en ese momento.',
        ],
      ],
      2,
    ),
    decision(
      'Dos semanas después, vence el plazo para reparar el sensor. El encargado le escribe: «Ya quedó». ¿Qué hace Hugo?',
      [
        [
          'Cierra el hallazgo y guarda el mensaje como prueba',
          'El mensaje no demuestra que el sensor detenga la prensa.',
        ],
        [
          'Va a la prensa y pide que le muestren cómo se detiene',
          'Se comprueba en el lugar, con quien está autorizado para operarla.',
        ],
        [
          'Espera a la próxima inspección para revisarlo',
          'Si la reparación falló, el peligro sigue hasta entonces.',
        ],
      ],
      1,
    ),
    '<p>El sensor funcionaba y el hallazgo se cerró. La medición confirmó el calor, y la empresa instaló un extractor y programó pausas en un lugar fresco.</p>',
  ],
] as const;
