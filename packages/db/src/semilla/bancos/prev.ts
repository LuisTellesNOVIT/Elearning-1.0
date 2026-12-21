// PREV · Prevención de riesgos laborales: 40 preguntas que amplían el banco de 20 a 60 (T-104, #498).
// Fuentes: Ley 29783 y D.S. 005-2012-TR, D.S. 024-2016-EM (jerarquía de controles, PETS, ATS y
// PETAR), Norma G.050 y NTP 399.010-1 (señales de seguridad). Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Tipos de riesgos laborales
  unica(
    'facil',
    'Un trabajador levanta sacos de cemento todo el día. ¿Qué tipo de riesgo tiene principalmente?',
    ['Ergonómico', 'Biológico', 'Eléctrico'],
    0,
    'Los riesgos ergonómicos vienen de las posturas, los movimientos repetitivos y el esfuerzo físico.',
  ),
  unica(
    'facil',
    '¿Qué tipo de riesgo tiene una máquina con engranajes expuestos?',
    ['Mecánico', 'Psicosocial', 'Biológico'],
    0,
    'Los riesgos mecánicos causan golpes, cortes o atrapamientos con máquinas y herramientas.',
  ),
  unica(
    'facil',
    'La sobrecarga de trabajo y el acoso laboral, ¿qué tipo de riesgo son?',
    ['Psicosocial', 'Físico', 'Locativo'],
    0,
    'Los riesgos psicosociales vienen de la organización del trabajo y de las relaciones, y afectan la salud.',
  ),
  vf(
    'facil',
    'Un piso con huecos o desniveles es un riesgo locativo.',
    true,
    'Los riesgos locativos están en las instalaciones: pisos, escaleras, techos y espacios de trabajo.',
  ),
  unica(
    'media',
    'Un trabajador de laboratorio manipula muestras de sangre. ¿Qué tipo de riesgo tiene?',
    ['Biológico', 'Mecánico', 'Locativo'],
    0,
    'La sangre puede contener virus y bacterias. Se controla con procedimientos, EPP y vacunación.',
  ),
  unica(
    'media',
    '¿Qué riesgo produce trabajar muchas horas al sol en una obra?',
    ['Un riesgo físico por calor y radiación solar', 'Un riesgo químico', 'Un riesgo locativo'],
    0,
    'El calor y la radiación ultravioleta son agentes físicos. Se controlan con sombra, agua, pausas y bloqueador.',
  ),
  multiple(
    'media',
    '¿Cuáles son riesgos físicos? Marca todas las correctas.',
    ['La vibración', 'La radiación', 'Las temperaturas extremas', 'Los hongos'],
    [0, 1, 2],
    'Los hongos son agentes biológicos. Ruido, vibración, radiación y temperatura son agentes físicos.',
  ),
  unica(
    'dificil',
    '¿Por qué el polvo de sílice es un riesgo químico y no solo una molestia?',
    [
      'Porque al respirarlo daña los pulmones y puede causar silicosis',
      'Porque ensucia la ropa',
      'Porque reduce la visibilidad',
    ],
    0,
    'El polvo de sílice cristalina, que se produce al cortar concreto o piedra, causa una enfermedad pulmonar irreversible.',
  ),
  // Señalización en obra
  unica(
    'facil',
    '¿Qué indica una señal verde con una cruz blanca?',
    ['Primeros auxilios', 'Prohibido el paso', 'Riesgo eléctrico'],
    0,
    'Las señales verdes informan sobre condiciones de seguridad: salidas, primeros auxilios y puntos de reunión.',
  ),
  unica(
    'facil',
    '¿Qué indica una cinta roja que delimita un área?',
    ['Peligro: prohibido el ingreso', 'Área libre para todos', 'Zona de descanso'],
    0,
    'La cinta roja marca un peligro inminente: solo ingresa el personal autorizado para esa tarea.',
  ),
  unica(
    'media',
    '¿Qué indica una cinta amarilla en una obra?',
    ['Precaución: hay un riesgo en la zona', 'Zona de comida', 'Área terminada'],
    0,
    'La cinta amarilla advierte de un riesgo potencial: se ingresa con precaución y con autorización.',
  ),
  vf(
    'facil',
    'La señalización elimina el peligro.',
    false,
    'La señal advierte; el peligro sigue ahí. Por eso se combina con otros controles.',
  ),
  unica(
    'facil',
    '¿Qué forma tienen las señales de obligación?',
    ['Círculo azul', 'Triángulo amarillo', 'Rectángulo verde'],
    0,
    'Círculo azul con pictograma blanco: indica una conducta obligatoria, como usar casco.',
  ),
  unica(
    'media',
    'Una señal de obra se cayó o está tapada. ¿Qué haces?',
    [
      'La repongo si es parte de mi tarea o aviso al supervisor',
      'La dejo como está',
      'La guardo en el almacén',
    ],
    0,
    'Una señal que no se ve no protege. Se repone o se reporta de inmediato.',
  ),
  vf(
    'media',
    'Las señales temporales de una obra se retiran cuando el peligro ya no existe.',
    true,
    'Dejar señales que ya no corresponden hace que la gente deje de respetarlas.',
  ),
  unica(
    'dificil',
    'Según la NTP 399.010-1, ¿qué color de seguridad indica prohibición y también equipos contra incendios?',
    ['Rojo', 'Verde', 'Azul'],
    0,
    'El rojo se usa para prohibición, para detener y para identificar el equipo contra incendios.',
  ),
  // Controles y barreras
  unica(
    'facil',
    '¿Qué es una barrera dura?',
    [
      'Una protección física resistente, como una baranda o un muro',
      'Una cinta de señalización',
      'Una charla de seguridad',
    ],
    0,
    'La barrera dura detiene físicamente; la cinta o el cono solo advierten (barrera blanda).',
  ),
  unica(
    'facil',
    '¿En qué lugar de la jerarquía de controles está el EPP?',
    [
      'En el último lugar',
      'En el primer lugar, porque es el más efectivo',
      'Junto con los controles de ingeniería',
    ],
    0,
    'El EPP protege a una persona y depende de que se use bien: por eso es la última barrera.',
  ),
  vf(
    'facil',
    'Mantener el orden y la limpieza evita tropiezos, cortes e incendios.',
    true,
    'Un área ordenada reduce varios riesgos a la vez y facilita la evacuación.',
  ),
  unica(
    'dificil',
    'Una empresa cambia un solvente tóxico por uno a base de agua. ¿Qué control aplica?',
    ['Sustitución', 'Equipo de protección personal', 'Señalización'],
    0,
    'Sustituir es reemplazar un material o proceso peligroso por otro menos peligroso.',
  ),
  unica(
    'media',
    '¿Qué medida aísla al trabajador de los humos sin depender de su conducta?',
    [
      'Instalar un extractor localizado en la fuente de humos',
      'Rotar al personal',
      'Dar una charla de cinco minutos',
    ],
    0,
    'Los controles de ingeniería cambian el equipo o el ambiente para aislar a la persona del peligro.',
  ),
  unica(
    'media',
    'Elige el ejemplo de control administrativo.',
    [
      'Un procedimiento escrito de trabajo seguro (PETS)',
      'Una guarda fija en la máquina',
      'Un casco',
    ],
    0,
    'Los controles administrativos organizan cómo se hace el trabajo: procedimientos, permisos, capacitación y señalización.',
  ),
  multiple(
    'media',
    '¿Cuáles son barreras de protección colectiva? Marca todas las correctas.',
    ['Barandas', 'Redes de seguridad', 'Guardas de máquinas', 'Guantes'],
    [0, 1, 2],
    'Las protecciones colectivas protegen a todos los que están en el área; los guantes son EPP.',
  ),
  unica(
    'dificil',
    'Según el D.S. 024-2016-EM, ¿cuál es el orden correcto de la jerarquía de controles?',
    [
      'Eliminación, sustitución, ingeniería, señalización y controles administrativos, y EPP',
      'EPP, señalización, ingeniería, sustitución y eliminación',
      'Ingeniería, EPP, eliminación y sustitución',
    ],
    0,
    'Se empieza por el control más efectivo (eliminar) y se termina en el EPP.',
  ),
  vf(
    'dificil',
    'Un control administrativo es tan efectivo como uno de ingeniería, porque ambos están por escrito.',
    false,
    'El control administrativo depende de que las personas lo cumplan; el de ingeniería actúa aunque alguien se distraiga.',
  ),
  unica(
    'dificil',
    '¿Por qué se retira la guarda de una máquina solo con la máquina bloqueada?',
    [
      'Porque sin la guarda las partes en movimiento pueden atrapar a la persona',
      'Porque la guarda es cara',
      'Porque lo pide el área de compras',
    ],
    0,
    'Quitar la guarda con la máquina en marcha elimina el control de ingeniería. Primero se bloquean las energías.',
  ),
  // Permisos de trabajo
  unica(
    'facil',
    '¿Qué significa PETAR?',
    [
      'Permiso escrito para trabajo de alto riesgo',
      'Plan de entrenamiento técnico anual',
      'Programa de evaluación de trabajadores',
    ],
    0,
    'El PETAR autoriza una tarea de alto riesgo después de verificar sus controles.',
  ),
  unica(
    'media',
    '¿Qué es el ATS (análisis de trabajo seguro)?',
    [
      'Un análisis de los pasos de la tarea, sus peligros y controles, que se hace antes de empezar',
      'Un examen médico',
      'Un reporte de ventas',
    ],
    0,
    'El ATS lo hace el equipo en el lugar de trabajo, antes de iniciar, y lo firma cada participante.',
  ),
  vf(
    'facil',
    'Todos los que participan en una tarea de alto riesgo deben conocer el permiso y firmarlo.',
    true,
    'Firmar significa que conoces los peligros y los controles de la tarea.',
  ),
  unica(
    'dificil',
    '¿Qué diferencia hay entre el PETS y el PETAR?',
    [
      'El PETS describe cómo hacer la tarea paso a paso; el PETAR la autoriza en un lugar y momento concretos',
      'Son el mismo documento',
      'El PETS es solo para oficinas',
    ],
    0,
    'El PETS es el procedimiento de la tarea; el PETAR es el permiso que se emite cada vez que se ejecuta una tarea de alto riesgo.',
  ),
  multiple(
    'media',
    '¿Qué trabajos requieren un PETAR? Marca todas las correctas.',
    [
      'Trabajos en espacios confinados',
      'Trabajos en caliente',
      'Trabajos en altura',
      'Ordenar archivos en la oficina',
    ],
    [0, 1, 2],
    'El D.S. 024-2016-EM exige PETAR para espacios confinados, trabajos en caliente, en altura y excavaciones, entre otros.',
  ),
  unica(
    'media',
    'Uno de los controles del permiso no está disponible. ¿Qué haces?',
    [
      'No inicio la tarea hasta que el control esté implementado',
      'Inicio igual y tengo más cuidado',
      'Lo tacho del permiso',
    ],
    0,
    'El permiso solo es válido si todos sus controles están en el lugar.',
  ),
  unica(
    'media',
    '¿Qué se hace con el permiso de trabajo al terminar la tarea?',
    [
      'Se cierra: se verifica que el área quedó segura y se firma el cierre',
      'Se bota',
      'Se deja abierto para mañana',
    ],
    0,
    'El cierre confirma que no quedan peligros (herramientas, energías, aberturas) en el área.',
  ),
  unica(
    'dificil',
    'La tarea de alto riesgo se pasa al siguiente turno. ¿Qué pasa con el permiso?',
    [
      'El nuevo equipo revisa las condiciones y se emite o revalida el permiso según el procedimiento',
      'Sigue valiendo sin revisar',
      'Se continúa sin permiso porque ya empezó',
    ],
    0,
    'Cambian las personas y pueden cambiar las condiciones: el permiso se revisa con quienes ejecutan la tarea.',
  ),
  // Ante una condición insegura
  unica(
    'facil',
    'Ves un cable eléctrico en un charco de agua. ¿Qué haces?',
    [
      'No me acerco, aviso y aíslo la zona',
      'Retiro el cable con la mano',
      'Paso por encima con cuidado',
    ],
    0,
    'El agua puede estar energizada. Solo el personal autorizado corta la energía y retira el cable.',
  ),
  unica(
    'facil',
    '¿Qué es un acto inseguro?',
    [
      'Una acción de una persona que la expone a un accidente',
      'Un defecto del piso',
      'Una máquina sin mantenimiento',
    ],
    0,
    'El acto lo comete la persona; la condición insegura está en el entorno.',
  ),
  vf(
    'media',
    'Si una condición insegura se repite, basta con avisar de palabra cada vez.',
    false,
    'Se registra el reporte para que se corrija la causa de fondo y se le haga seguimiento.',
  ),
  unica(
    'media',
    'Un compañero te pide hacer una tarea sin el permiso para ganar tiempo. ¿Qué haces?',
    ['Me niego y aviso al supervisor', 'Acepto si es rápido', 'Lo hago y luego lleno el permiso'],
    0,
    'Ninguna urgencia justifica saltarse los controles de una tarea de alto riesgo.',
  ),
  multiple(
    'dificil',
    '¿Qué datos lleva un buen reporte de una condición insegura? Marca todas las correctas.',
    [
      'El lugar exacto',
      'Qué se observó y el riesgo que implica',
      'La acción inmediata que se tomó',
      'El nombre de un culpable',
    ],
    [0, 1, 2],
    'El reporte busca corregir el riesgo, no culpar. Una foto también ayuda.',
  ),
  unica(
    'dificil',
    'Corregiste una condición insegura de inmediato. ¿Igual la reportas?',
    [
      'Sí, para que se analice por qué ocurrió y no se repita',
      'No, ya está resuelta',
      'Solo si alguien se lastimó',
    ],
    0,
    'El reporte permite encontrar la causa (por ejemplo, falta de mantenimiento) y evitar que vuelva a pasar.',
  ),
];
