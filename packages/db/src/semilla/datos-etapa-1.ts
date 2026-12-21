// Datos semilla de la etapa 1 · Aprender (issue #164): categorías, los 6 cursos del catálogo general
// con contenido de muestra, sus bancos y evaluaciones finales, y las matrículas de Empresa Andina.
//
// Fuentes:
// - Cursos, categorías y duraciones: el prototipo (`prototipo/NOVIT Learning.dc.html`, COURSES) y el
//   Excel `plantillas/ejemplo-export-calificaciones.xlsx` (título y «Obligatorio»). El nivel no está en
//   la especificación: se eligió por el tema y queda para que NOVIT lo ajuste (como en la decisión #123).
// - Contenido: decisión #24. Hasta que NOVIT entregue el contenido final, todo lo que ve el trabajador
//   (lecciones, materiales, banco y enunciados) lleva «[MUESTRA]»; las portadas son las fotos de
//   `prototipo/fe-img/`, copiadas a `apps/web/public/muestra/cursos/`.
// - Matrículas, avance y notas: las 247 filas del Excel (DF §12). Los certificados son de la etapa 2.
//
// Todo es ficticio y de prueba. Los enunciados son de muestra: NOVIT los reemplaza antes de la puerta 1.

import type { CursoNivel } from '../generado/client.js';
import { MARCA_MUESTRA } from '../contenido-muestra.js';
import { multiple, unica, vf, type PreguntaSemilla } from './bancos/preguntas.js';
import { AMPLIACION as AMPLIACION_RCP } from './bancos/rcp.js';
import { AMPLIACION as AMPLIACION_INC } from './bancos/inc.js';
import { AMPLIACION as AMPLIACION_LOTO } from './bancos/loto.js';
import { AMPLIACION as AMPLIACION_ALT } from './bancos/alt.js';
import { AMPLIACION as AMPLIACION_EPP } from './bancos/epp.js';
import { AMPLIACION as AMPLIACION_SST } from './bancos/sst.js';

// Los helpers de las preguntas viven en bancos/preguntas.ts para que los bancos ampliados (T-104)
// puedan usarlos sin importar este archivo.
export { multiple, unica, vf, type PreguntaSemilla };

/** Prefijo de lo que ve el trabajador en el contenido de muestra (decisión #24). */
export const muestra = (texto: string): string => `${MARCA_MUESTRA} ${texto}`;

export const CATEGORIAS = [
  { nombre: 'Seguridad', orden: 1 },
  { nombre: 'Salud', orden: 2 },
  { nombre: 'Emergencias', orden: 3 },
  { nombre: 'Cumplimiento', orden: 4 },
] as const;

export type NombreCategoria = (typeof CATEGORIAS)[number]['nombre'];

/**
 * Archivos de muestra del almacenamiento (recurso.s3_key). El PDF y los subtítulos están en
 * `packages/db/muestras/`; subirlos al almacenamiento de cada ambiente es parte de HU-T05 (reproductor).
 * El video queda pendiente: no se descargó ninguno (los archivos de afuera requieren autorización) y
 * su formato depende de P-83 (#161, transcodificación a HLS).
 */
export const RECURSOS_MUESTRA = {
  video: {
    s3_key: 'muestra/video-muestra.mp4',
    nombre: muestra('Video de ejemplo'),
    mime: 'video/mp4',
    /** Pendiente hasta que exista el archivo (P-83, #161): 0 bytes. */
    bytes: 0n,
    duracion_seg: 60,
  },
  pdf: {
    s3_key: 'muestra/documento-muestra.pdf',
    nombre: muestra('Documento de ejemplo'),
    mime: 'application/pdf',
    /** Tamaño real de `packages/db/muestras/documento-muestra.pdf`. */
    bytes: 781n,
    duracion_seg: null,
  },
} as const;

/** Subtítulos del video de muestra (WebVTT en `packages/db/muestras/video-muestra.es.vtt`). */
export const SUBTITULO_MUESTRA = {
  vtt_key: 'muestra/video-muestra.es.vtt',
  transcripcion: `${MARCA_MUESTRA} Este es un video de ejemplo de la Escuela de Prevención. El contenido final de cada curso lo entrega NOVIT antes de la demo de la etapa 1.`,
};

/** URL de las lecciones de tipo enlace (https obligatorio, RN-CUR-09). */
export const URL_ENLACE_MUESTRA = 'https://www.gob.pe/mtpe';

export interface CursoSemilla {
  codigo: string;
  /** Título del Excel de calificaciones, tal cual. */
  titulo: string;
  categoria: NombreCategoria;
  nivel: CursoNivel;
  obligatorio: boolean;
  alto_riesgo: boolean;
  /** Suma de sus 20 lecciones (03-modelo-de-datos.md: «Suma de lecciones»). */
  duracion_min: number;
  /** Foto de `prototipo/fe-img/` copiada en `apps/web/public/muestra/cursos/`. */
  portada: string;
  descripcion: string;
  /** «Lo que aprenderás» de la ficha del curso (RN-CUR-11, T-80 #435): hasta 8 puntos. */
  aprendizajes?: readonly string[];
  /** «Habilidades que ganarás» (RN-CUR-11): hasta 10. */
  habilidades?: readonly string[];
  /** 4 módulos; cada uno con 5 lecciones generadas a partir de su tema (ver leccionesDelModulo). */
  modulos: readonly string[];
  /**
   * Banco de muestra con 60 preguntas (T-104, #498): cada intento sortea 20, así la nota es el número
   * de correctas y las 3 rondas no repiten preguntas (RN-EVA-02, P-188 #496).
   */
  preguntas: readonly PreguntaSemilla[];
}

/**
 * La evaluación final de los cursos de la semilla (RN-EVA-01 a RN-EVA-05). Cada intento sortea 20 de
 * las 60 preguntas del banco: con 20 preguntas la nota (correctas / total × 20, RN-EVA-03) es el número
 * de correctas, y así caben todas las notas del Excel (de 10 a 20, también las impares). Con 60 en el
 * banco, las 3 rondas (RN-EVA-05) no repiten ninguna pregunta (RN-EVA-02, P-188 #496).
 */
export const EVALUACION_SEMILLA = {
  cantidad_sorteo: 20,
  nota_minima: 14,
  intentos_max: 3,
  espera_horas: 24,
  tiempo_limite_min: 30,
  mostrar_respuestas: true,
} as const;

/** Lecciones por módulo y por curso: 4 × 5 = 20. El avance del Excel va de 5 en 5 % (RN-PRO-03). */
export const LECCIONES_POR_MODULO = 5;
export const LECCIONES_POR_CURSO = 20;

export const CURSOS: readonly CursoSemilla[] = [
  {
    codigo: 'SST',
    titulo: 'Seguridad y Salud en el Trabajo (SST)',
    categoria: 'Seguridad',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 360,
    portada: '/muestra/cursos/sst.jpg',
    descripcion: muestra(
      'Conceptos básicos de seguridad y salud en el trabajo: peligros y riesgos, derechos y deberes del trabajador, el comité de SST y cómo reportar incidentes.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer las obligaciones del empleador y del trabajador (Ley 29783)',
      'Identificar peligros y evaluar riesgos con la matriz IPERC',
      'Reportar incidentes y condiciones inseguras a tiempo',
      'Participar en el comité y en las inspecciones de SST',
    ],
    habilidades: ['Gestión de SST', 'IPERC', 'Reporte de incidentes'],
    modulos: [
      'Peligro, riesgo y accidente',
      'Derechos y deberes en SST',
      'Comité y supervisor de SST',
      'Reporte de incidentes',
    ],
    preguntas: [
      unica(
        'facil',
        '¿Qué es un peligro?',
        [
          'Una situación o fuente con potencial de causar daño',
          'La probabilidad de que ocurra un accidente',
          'Un accidente que ya ocurrió',
        ],
        0,
        'El peligro es la fuente; el riesgo combina probabilidad y consecuencia.',
      ),
      unica(
        'facil',
        '¿Qué combina el riesgo?',
        [
          'El costo y el tiempo del trabajo',
          'La probabilidad de que ocurra un daño y su gravedad',
          'El número de trabajadores y de turnos',
        ],
        1,
        'Riesgo = probabilidad × consecuencia.',
      ),
      unica(
        'facil',
        '¿Qué ley regula la seguridad y salud en el trabajo en el Perú?',
        ['Ley 29733', 'Ley 29783', 'Ley 27444'],
        1,
        'La Ley 29783 es la Ley de Seguridad y Salud en el Trabajo.',
      ),
      vf(
        'facil',
        'El trabajador puede negarse a realizar una tarea si existe un peligro inminente para su vida.',
        true,
        'Es un derecho del trabajador ante un peligro grave e inminente.',
      ),
      unica(
        'media',
        '¿Qué es un incidente?',
        [
          'Un suceso que causa una lesión grave',
          'Un suceso en el que no hubo lesión, pero pudo haberla',
          'Una enfermedad ocupacional',
        ],
        1,
        'Reportar los incidentes ayuda a evitar accidentes.',
      ),
      unica(
        'media',
        '¿Cuál es el primer paso de la jerarquía de controles?',
        ['Usar EPP', 'Eliminar el peligro', 'Señalizar el área'],
        1,
        'El EPP es la última barrera; primero se intenta eliminar el peligro.',
      ),
      vf(
        'media',
        'El equipo de protección personal es la primera medida de control del riesgo.',
        false,
        'Es la última medida de la jerarquía de controles.',
      ),
      unica(
        'facil',
        '¿Quién debe reportar un acto o condición insegura?',
        ['Solo el supervisor', 'Solo el comité de SST', 'Cualquier trabajador que lo observe'],
        2,
        'Todos somos responsables de reportar.',
      ),
      unica(
        'media',
        '¿Qué es el IPERC?',
        [
          'Un formato de asistencia',
          'La identificación de peligros, evaluación de riesgos y controles',
          'Un certificado médico',
        ],
        1,
        'El IPERC se elabora antes de iniciar las tareas.',
      ),
      unica(
        'media',
        '¿Desde cuántos trabajadores una empresa debe tener un comité de SST?',
        ['20 trabajadores', '50 trabajadores', '100 trabajadores'],
        0,
        'Con 20 o más trabajadores se conforma un comité; con menos, un supervisor de SST.',
      ),
      unica(
        'facil',
        '¿Qué debes hacer al ver un derrame de aceite en el pasillo?',
        [
          'Seguir caminando con cuidado',
          'Señalizar y avisar para que se limpie',
          'Esperar a que otro lo reporte',
        ],
        1,
        'Una condición insegura se señaliza y se reporta de inmediato.',
      ),
      vf(
        'facil',
        'Los accidentes de trabajo leves no necesitan reportarse.',
        false,
        'Todo accidente se reporta, aunque sea leve.',
      ),
      unica(
        'dificil',
        '¿Cuál es un acto inseguro?',
        [
          'Una escalera en mal estado',
          'Retirar una guarda de una máquina para trabajar más rápido',
          'Una iluminación deficiente',
        ],
        1,
        'El acto depende de la persona; la condición, del entorno.',
      ),
      unica(
        'media',
        '¿Qué derecho tiene el trabajador sobre su salud?',
        [
          'Recibir exámenes médicos ocupacionales',
          'Elegir a su supervisor',
          'No usar EPP si le incomoda',
        ],
        0,
        'El empleador debe practicar exámenes médicos ocupacionales.',
      ),
      multiple(
        'media',
        '¿Cuáles son deberes del trabajador en SST? Marca todas las correctas.',
        [
          'Usar correctamente el EPP',
          'Reportar incidentes',
          'Retirar guardas de las máquinas',
          'Participar en las capacitaciones',
        ],
        [0, 1, 3],
        'Retirar guardas es un acto inseguro.',
      ),
      unica(
        'dificil',
        '¿Qué se busca en la investigación de un accidente?',
        [
          'Encontrar al culpable',
          'Identificar las causas para que no se repita',
          'Calcular el costo del accidente',
        ],
        1,
        'La investigación busca causas, no culpables.',
      ),
      unica(
        'facil',
        '¿Qué color tienen las señales de obligación?',
        ['Azul', 'Rojo', 'Amarillo'],
        0,
        'Azul: obligación. Rojo: prohibición. Amarillo: advertencia.',
      ),
      vf(
        'media',
        'El comité de SST está formado por representantes del empleador y de los trabajadores.',
        true,
        'Es un órgano paritario.',
      ),
      unica(
        'media',
        '¿Qué significa una señal amarilla con borde negro?',
        ['Obligación', 'Advertencia de un peligro', 'Salida de emergencia'],
        1,
        'Las señales de advertencia son amarillas con borde negro.',
      ),
      multiple(
        'dificil',
        '¿Qué información lleva un reporte de incidente? Marca todas las correctas.',
        [
          'Lugar y hora',
          'Descripción de lo ocurrido',
          'Nombre del culpable',
          'Medidas inmediatas tomadas',
        ],
        [0, 1, 3],
        'El reporte describe los hechos; no busca culpables.',
      ),
      // T-104 (#498): 40 preguntas más, para 3 rondas de 20 sin repetir (P-188, #496).
      ...AMPLIACION_SST,
    ],
  },
  {
    codigo: 'EPP',
    titulo: 'Uso correcto de EPP',
    categoria: 'Seguridad',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 150,
    portada: '/muestra/cursos/epp.jpg',
    descripcion: muestra(
      'Selección, uso, inspección y cuidado del equipo de protección personal: casco, lentes, guantes, protección auditiva, respiratoria y calzado de seguridad.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Elegir el EPP adecuado para cada tarea',
      'Inspeccionar el EPP antes de usarlo',
      'Usar, limpiar y guardar correctamente casco, lentes, guantes y calzado',
    ],
    habilidades: ['Uso de EPP', 'Inspección de equipos'],
    modulos: [
      'Qué es el EPP',
      'Protección de cabeza, ojos y oídos',
      'Protección de manos, pies y vías respiratorias',
      'Inspección y cuidado',
    ],
    preguntas: [
      unica(
        'facil',
        '¿Qué debes hacer antes de usar un casco de seguridad?',
        [
          'Verificar fisuras y el estado de la suspensión',
          'Pintarlo para identificar tu área',
          'Perforarlo para mejorar la ventilación',
        ],
        0,
        'Un casco con fisuras o la suspensión dañada no protege.',
      ),
      unica(
        'facil',
        '¿Cada cuánto se inspecciona el arnés?',
        ['Una vez al mes', 'Antes de cada uso', 'Solo cuando se vea dañado'],
        1,
        'El EPP crítico se inspecciona antes de cada uso.',
      ),
      vf(
        'facil',
        'Los guantes de cuero protegen contra el riesgo eléctrico.',
        false,
        'Para riesgo eléctrico se usan guantes dieléctricos.',
      ),
      unica(
        'facil',
        '¿Cuándo es obligatoria la protección auditiva?',
        [
          'Solo en el turno noche',
          'Únicamente si lo indica el supervisor',
          'Cuando el ruido supera los 85 dB',
        ],
        2,
        'Desde 85 dB se exige protección auditiva.',
      ),
      unica(
        'media',
        '¿Quién debe entregar el EPP al trabajador?',
        ['El propio trabajador', 'El empleador, sin costo para el trabajador', 'El comité de SST'],
        1,
        'El empleador entrega el EPP sin costo.',
      ),
      unica(
        'facil',
        '¿Qué protege el calzado con puntera de acero?',
        [
          'Contra caídas de objetos sobre los pies',
          'Contra el frío',
          'Contra resbalones únicamente',
        ],
        0,
        'La puntera protege de golpes y aplastamiento.',
      ),
      vf(
        'media',
        'Un EPP dañado se puede seguir usando hasta el final del turno.',
        false,
        'Se cambia de inmediato.',
      ),
      unica(
        'media',
        '¿Qué protección usas al esmerilar?',
        ['Lentes de seguridad y careta facial', 'Solo guantes', 'Ninguna si el trabajo es corto'],
        0,
        'Las partículas proyectadas exigen protección de ojos y rostro.',
      ),
      unica(
        'media',
        '¿Qué respirador se usa contra polvo?',
        [
          'Un respirador con filtro para partículas',
          'Un barbijo de tela',
          'Ninguno, basta con ventilar',
        ],
        0,
        'Los filtros para partículas retienen el polvo.',
      ),
      unica(
        'facil',
        '¿Dónde se guarda el EPP al terminar el turno?',
        [
          'En el suelo del área de trabajo',
          'En un lugar limpio, seco y designado',
          'En el vehículo',
        ],
        1,
        'Un buen almacenamiento alarga su vida útil.',
      ),
      unica(
        'dificil',
        '¿Qué debe hacerse con un casco que recibió un impacto fuerte?',
        ['Seguir usándolo si no se ve daño', 'Reemplazarlo', 'Repararlo con cinta'],
        1,
        'Un casco que recibió un impacto fuerte se reemplaza.',
      ),
      vf(
        'facil',
        'El EPP es personal y no se presta.',
        true,
        'Por higiene y ajuste, el EPP es personal.',
      ),
      unica(
        'media',
        '¿Qué indica la fecha de fabricación del casco?',
        ['Su color', 'Su vida útil', 'Su talla'],
        1,
        'Permite saber cuándo reemplazarlo.',
      ),
      unica(
        'facil',
        '¿Qué EPP protege de salpicaduras químicas en los ojos?',
        ['Gafas o lentes de seguridad herméticos', 'Lentes de sol', 'Gorro'],
        0,
        'Las gafas herméticas evitan el ingreso de líquidos.',
      ),
      multiple(
        'media',
        '¿Qué revisas en los guantes antes de usarlos? Marca todas las correctas.',
        [
          'Cortes o agujeros',
          'Que sean del tipo adecuado al riesgo',
          'Su color',
          'Desgaste excesivo',
        ],
        [0, 1, 3],
        'El color no indica protección.',
      ),
      unica(
        'media',
        '¿Cómo se coloca un tapón auditivo moldeable?',
        [
          'Se enrolla, se inserta y se deja expandir',
          'Se coloca sin enrollar',
          'Se moja antes de usarlo',
        ],
        0,
        'Al expandirse sella el canal auditivo.',
      ),
      vf(
        'dificil',
        'Usar dos protectores auditivos (tapones y orejeras) puede ser necesario con ruido muy alto.',
        true,
        'La doble protección se usa con niveles de ruido muy altos.',
      ),
      unica(
        'dificil',
        '¿Qué haces si tu EPP no te queda bien?',
        ['Lo usas igual', 'Lo reportas para que te entreguen la talla correcta', 'Trabajas sin él'],
        1,
        'Un EPP mal ajustado no protege.',
      ),
      unica(
        'facil',
        '¿Qué protege el chaleco reflectivo?',
        [
          'Te hace visible para conductores y operadores',
          'Te protege del frío',
          'Te protege de cortes',
        ],
        0,
        'Es clave cerca de equipos móviles.',
      ),
      multiple(
        'dificil',
        '¿Cuándo se reemplaza un respirador o su filtro? Marca todas las correctas.',
        [
          'Cuando cuesta respirar a través de él',
          'Cuando se percibe olor o sabor del contaminante',
          'Cada vez que cambia el turno, aunque esté nuevo',
          'Cuando está dañado',
        ],
        [0, 1, 3],
        'Se reemplaza por saturación o daño, no por turno.',
      ),
      // T-104 (#498): 40 preguntas más, para 3 rondas de 20 sin repetir (P-188, #496).
      ...AMPLIACION_EPP,
    ],
  },
  {
    codigo: 'ALT',
    titulo: 'Trabajos en altura',
    categoria: 'Seguridad',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: true,
    duracion_min: 240,
    portada: '/muestra/cursos/alt.jpg',
    descripcion: muestra(
      'Prevención de caídas en trabajos en altura: permisos, sistemas de protección contra caídas, puntos de anclaje, escaleras, andamios y rescate.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer el riesgo de caída desde 1.8 m',
      'Inspeccionar y colocarse el arnés de cuerpo completo',
      'Elegir puntos de anclaje y líneas de vida',
      'Actuar ante una caída con el plan de rescate',
    ],
    habilidades: ['Trabajo en altura', 'Sistemas de detención de caídas', 'Rescate'],
    modulos: [
      'Riesgos del trabajo en altura',
      'Sistema de protección contra caídas',
      'Escaleras y andamios',
      'Permiso de trabajo y rescate',
    ],
    preguntas: [
      unica(
        'facil',
        '¿Desde qué altura se considera trabajo en altura según la norma peruana de construcción?',
        ['Desde 1.80 m', 'Desde 5 m', 'Desde 10 m'],
        0,
        'La norma G.050 considera trabajo en altura desde 1.80 m.',
      ),
      unica(
        'facil',
        '¿Qué documento se necesita antes de un trabajo en altura?',
        ['Permiso de trabajo en altura', 'Solo la orden verbal del supervisor', 'Ninguno'],
        0,
        'El permiso confirma que se evaluaron los riesgos.',
      ),
      vf(
        'facil',
        'El cinturón de seguridad sirve para detener una caída en altura.',
        false,
        'Para detener caídas se usa el arnés de cuerpo completo.',
      ),
      unica(
        'media',
        '¿Dónde se conecta la línea de vida al arnés?',
        ['En el anillo D dorsal', 'En la cintura', 'En la pierna'],
        0,
        'El anillo D dorsal distribuye la fuerza de la caída.',
      ),
      unica(
        'media',
        '¿Qué resistencia mínima debe tener un punto de anclaje?',
        ['5,000 lb (22.2 kN) por persona', '500 lb', '1,000 lb'],
        0,
        'Es la referencia habitual para anclajes de detención de caídas.',
      ),
      unica(
        'facil',
        '¿Cuántos puntos de apoyo mantienes al subir una escalera?',
        ['Uno', 'Tres', 'Ninguno si subes rápido'],
        1,
        'Dos manos y un pie, o dos pies y una mano.',
      ),
      vf(
        'media',
        'Un andamio sin tarjeta de inspección se puede usar si se ve en buen estado.',
        false,
        'Un andamio sin inspección vigente no se usa.',
      ),
      unica(
        'media',
        '¿Qué relación se usa para inclinar una escalera portátil?',
        ['1 a 4', '1 a 1', '1 a 10'],
        0,
        'Por cada 4 m de altura, la base se separa 1 m.',
      ),
      unica(
        'media',
        '¿Qué es la distancia libre de caída?',
        [
          'El espacio necesario para detener la caída sin golpear el nivel inferior',
          'La altura de la escalera',
          'La longitud del arnés',
        ],
        0,
        'Se calcula antes de elegir el equipo.',
      ),
      unica(
        'dificil',
        '¿Qué es el trauma por suspensión?',
        [
          'Un riesgo para quien queda colgado del arnés tras una caída',
          'Un dolor por cargar peso',
          'Una lesión en las manos',
        ],
        0,
        'Por eso el rescate debe ser rápido.',
      ),
      unica(
        'facil',
        '¿Qué haces si el arnés tiene costuras rotas?',
        ['Lo usas con cuidado', 'Lo retiras de servicio y lo reportas', 'Lo coses tú mismo'],
        1,
        'Un arnés dañado no se usa.',
      ),
      vf(
        'facil',
        'Las herramientas usadas en altura deben ir amarradas.',
        true,
        'Así se evita que caigan sobre otras personas.',
      ),
      unica(
        'media',
        '¿Qué se coloca debajo de un trabajo en altura?',
        ['Señalización y delimitación del área', 'Nada', 'Material apilado'],
        0,
        'Se protege a quienes pasan por debajo.',
      ),
      unica(
        'dificil',
        '¿Qué es el amortiguador de impacto de la línea de vida?',
        [
          'Un elemento que reduce la fuerza de detención sobre el cuerpo',
          'Un gancho',
          'Un tipo de casco',
        ],
        0,
        'Reduce la fuerza que llega al trabajador.',
      ),
      multiple(
        'media',
        '¿Qué se revisa en el arnés antes de usarlo? Marca todas las correctas.',
        ['Correas y costuras', 'Hebillas y anillos', 'El color', 'La etiqueta con la fecha'],
        [0, 1, 3],
        'El color no indica su estado.',
      ),
      unica(
        'media',
        '¿Con qué clima se suspende un trabajo en altura al aire libre?',
        ['Con tormenta eléctrica o vientos fuertes', 'Con sol', 'Con nubes'],
        0,
        'El clima adverso aumenta el riesgo de caída.',
      ),
      vf(
        'dificil',
        'Un arnés que detuvo una caída puede volver a usarse si no se ve dañado.',
        false,
        'Un equipo que detuvo una caída se retira de servicio.',
      ),
      unica(
        'facil',
        '¿Quién puede realizar trabajos en altura?',
        ['Personal capacitado y con aptitud médica', 'Cualquier trabajador', 'Solo los visitantes'],
        0,
        'Se exige capacitación y aptitud médica.',
      ),
      unica(
        'dificil',
        '¿Qué debe tener listo el equipo antes de iniciar el trabajo en altura?',
        ['Un plan de rescate', 'Un plan de vacaciones', 'Solo el EPP'],
        0,
        'El rescate se planifica antes de subir.',
      ),
      multiple(
        'dificil',
        '¿Qué condiciones debe cumplir un andamio? Marca todas las correctas.',
        ['Base firme y nivelada', 'Barandas y rodapiés', 'Plataforma completa', 'Ruedas sin freno'],
        [0, 1, 2],
        'Las ruedas se frenan antes de subir.',
      ),
      // T-104 (#498): 40 preguntas más, para 3 rondas de 20 sin repetir (P-188, #496).
      ...AMPLIACION_ALT,
    ],
  },
  {
    codigo: 'LOTO',
    titulo: 'Riesgo eléctrico y bloqueo LOTO',
    categoria: 'Seguridad',
    nivel: 'avanzado',
    obligatorio: false,
    alto_riesgo: true,
    duracion_min: 180,
    portada: '/muestra/cursos/loto.jpg',
    descripcion: muestra(
      'Riesgos de la energía eléctrica y de otras energías peligrosas, y el procedimiento de bloqueo y etiquetado (LOTO) para intervenir equipos de forma segura.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer los efectos de la corriente eléctrica',
      'Aplicar el bloqueo y etiquetado paso a paso',
      'Verificar la energía cero antes de intervenir',
    ],
    habilidades: ['Bloqueo y etiquetado (LOTO)', 'Riesgo eléctrico'],
    modulos: [
      'Riesgo eléctrico',
      'Energías peligrosas',
      'Procedimiento LOTO',
      'Verificación de energía cero',
    ],
    preguntas: [
      unica(
        'facil',
        '¿Qué significa LOTO?',
        ['Bloqueo y etiquetado (lockout/tagout)', 'Lista de tareas', 'Limpieza total'],
        0,
        'LOTO aísla las energías peligrosas.',
      ),
      unica(
        'facil',
        '¿Quién coloca su candado en el bloqueo?',
        ['Cada trabajador que interviene el equipo', 'Solo el supervisor', 'El operador de turno'],
        0,
        'Cada persona protege su vida con su propio candado.',
      ),
      vf(
        'facil',
        'Una tarjeta sola reemplaza al candado en el bloqueo.',
        false,
        'La tarjeta informa; el candado bloquea.',
      ),
      unica(
        'media',
        '¿Cuál es el paso posterior a bloquear el equipo?',
        ['Verificar la energía cero', 'Empezar a trabajar', 'Retirar el candado'],
        0,
        'Siempre se prueba que no haya energía.',
      ),
      unica(
        'media',
        '¿Qué energía puede quedar almacenada después de apagar un equipo?',
        ['Energía en resortes, condensadores o presión', 'Ninguna', 'Solo la luz'],
        0,
        'La energía residual se libera o se bloquea.',
      ),
      unica(
        'facil',
        '¿Quién retira el candado de un trabajador?',
        [
          'El mismo trabajador que lo colocó',
          'Cualquier compañero',
          'El operador para ganar tiempo',
        ],
        0,
        'Solo quien lo colocó lo retira, salvo el procedimiento de excepción.',
      ),
      vf(
        'media',
        'Antes de bloquear se avisa a las personas afectadas.',
        true,
        'La comunicación es parte del procedimiento.',
      ),
      unica(
        'media',
        '¿Qué haces si encuentras un equipo con candado y no sabes de quién es?',
        ['Lo reportas al supervisor', 'Lo cortas', 'Lo ignoras y operas el equipo'],
        0,
        'Nunca se retira un bloqueo ajeno.',
      ),
      unica(
        'dificil',
        '¿Qué es un bloqueo grupal?',
        [
          'Un dispositivo donde varios trabajadores colocan su candado',
          'Un candado compartido por todos',
          'Un bloqueo sin candado',
        ],
        0,
        'Cada persona coloca su propio candado en la caja o pinza.',
      ),
      unica(
        'facil',
        '¿Qué EPP se usa en trabajos eléctricos?',
        [
          'Guantes dieléctricos y protección contra arco',
          'Guantes de cuero',
          'Ninguno si se trabaja rápido',
        ],
        0,
        'El EPP dieléctrico protege del contacto eléctrico.',
      ),
      unica(
        'media',
        '¿Cuál es una regla de oro del trabajo eléctrico?',
        [
          'Cortar todas las fuentes de tensión',
          'Trabajar con las manos mojadas',
          'Puentear las protecciones',
        ],
        0,
        'Se corta, se bloquea, se verifica, se pone a tierra y se señaliza.',
      ),
      vf(
        'dificil',
        'Un equipo apagado desde el panel de control está bloqueado.',
        false,
        'Apagar no es aislar: se bloquea el dispositivo de aislamiento.',
      ),
      unica(
        'media',
        '¿Con qué se verifica la ausencia de tensión?',
        ['Con un detector o multímetro probado', 'Con la mano', 'Mirando la luz del panel'],
        0,
        'El instrumento se prueba antes y después.',
      ),
      unica(
        'dificil',
        '¿Qué se hace al terminar el trabajo, antes de retirar los bloqueos?',
        [
          'Retirar herramientas y verificar que nadie esté expuesto',
          'Energizar de inmediato',
          'Retirar solo la tarjeta',
        ],
        0,
        'Se confirma que el área está segura antes de energizar.',
      ),
      multiple(
        'media',
        '¿Qué energías se controlan con LOTO? Marca todas las correctas.',
        ['Eléctrica', 'Hidráulica', 'Neumática', 'Emocional'],
        [0, 1, 2],
        'LOTO controla energías físicas peligrosas.',
      ),
      unica(
        'facil',
        '¿Qué datos lleva la tarjeta de bloqueo?',
        ['Nombre del trabajador y fecha', 'Solo el color', 'Nada'],
        0,
        'La tarjeta identifica a quién protege el bloqueo.',
      ),
      vf(
        'facil',
        'Se puede trabajar en un tablero energizado sin autorización.',
        false,
        'El trabajo en tensión exige autorización y procedimiento.',
      ),
      unica(
        'dificil',
        '¿Qué es el arco eléctrico?',
        ['Una descarga con calor y luz intensos', 'Un tipo de cable', 'Una herramienta'],
        0,
        'Puede causar quemaduras graves a distancia.',
      ),
      unica(
        'media',
        '¿Qué haces ante una persona electrocutada aún en contacto con la fuente?',
        ['Cortar la energía antes de tocarla', 'Tocarla para separarla', 'Echarle agua'],
        0,
        'Primero se corta la energía.',
      ),
      multiple(
        'dificil',
        '¿Cuáles son pasos del procedimiento LOTO? Marca todas las correctas.',
        [
          'Preparar y avisar',
          'Aislar y bloquear',
          'Verificar energía cero',
          'Retirar las guardas sin bloquear',
        ],
        [0, 1, 2],
        'Ninguna guarda se retira sin bloqueo.',
      ),
      // T-104 (#498): 40 preguntas más, para 3 rondas de 20 sin repetir (P-188, #496).
      ...AMPLIACION_LOTO,
    ],
  },
  {
    codigo: 'INC',
    titulo: 'Prevención y control de incendios',
    categoria: 'Emergencias',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 165,
    portada: '/muestra/cursos/inc.jpg',
    descripcion: muestra(
      'Cómo se produce un incendio, cómo prevenirlo, tipos de fuego y de extintores, uso del extintor y evacuación segura.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Reconocer las clases de fuego',
      'Elegir y usar el extintor correcto',
      'Seguir el plan de evacuación de tu sede',
    ],
    habilidades: ['Uso de extintores', 'Evacuación'],
    modulos: [
      'El fuego y sus causas',
      'Clases de fuego y extintores',
      'Uso del extintor',
      'Evacuación',
    ],
    preguntas: [
      unica(
        'facil',
        '¿Qué elementos forman el triángulo del fuego?',
        ['Combustible, oxígeno y calor', 'Agua, aire y tierra', 'Humo, luz y calor'],
        0,
        'Sin uno de los tres, el fuego se apaga.',
      ),
      unica(
        'facil',
        '¿Qué clase de fuego involucra papel, madera y tela?',
        ['Clase A', 'Clase B', 'Clase C'],
        0,
        'Clase A: sólidos comunes.',
      ),
      unica(
        'facil',
        '¿Qué clase de fuego involucra líquidos inflamables?',
        ['Clase A', 'Clase B', 'Clase K'],
        1,
        'Clase B: líquidos y gases inflamables.',
      ),
      vf(
        'facil',
        'Se puede usar agua para apagar un fuego en un equipo eléctrico energizado.',
        false,
        'El agua conduce la electricidad.',
      ),
      unica(
        'media',
        '¿Qué extintor es el más común para fuegos A, B y C?',
        ['Polvo químico seco (PQS) ABC', 'Agua', 'Acetato de potasio'],
        0,
        'El PQS ABC cubre las tres clases.',
      ),
      unica(
        'media',
        '¿Qué significa la técnica PASS?',
        [
          'Halar, apuntar, apretar y barrer',
          'Parar, avisar, salir y seguir',
          'Prender, apagar, salir y sonar',
        ],
        0,
        'Son los pasos para usar el extintor.',
      ),
      unica(
        'facil',
        '¿A dónde se apunta el chorro del extintor?',
        ['A la base del fuego', 'A las llamas más altas', 'Al humo'],
        0,
        'Se ataca el combustible en la base.',
      ),
      vf(
        'media',
        'Antes de usar el extintor se debe tener una salida a la espalda.',
        true,
        'Nunca quedes atrapado entre el fuego y la pared.',
      ),
      unica(
        'media',
        '¿Qué haces si tu ropa se prende fuego?',
        ['Detenerte, tirarte al suelo y rodar', 'Correr', 'Agitar los brazos'],
        0,
        'Correr aviva el fuego.',
      ),
      unica(
        'facil',
        '¿Qué haces al escuchar la alarma de evacuación?',
        ['Dejar todo y salir por la ruta señalizada', 'Terminar tu tarea', 'Usar el ascensor'],
        0,
        'Se evacúa de inmediato sin usar ascensores.',
      ),
      unica(
        'media',
        '¿Qué haces si hay mucho humo en la ruta de salida?',
        ['Avanzar agachado, cerca del suelo', 'Correr de pie', 'Volver por tus cosas'],
        0,
        'El aire más limpio está cerca del suelo.',
      ),
      vf(
        'facil',
        'El punto de reunión sirve para contar a las personas después de evacuar.',
        true,
        'Así se sabe si falta alguien.',
      ),
      unica(
        'dificil',
        '¿Qué clase de fuego involucra aceites de cocina?',
        ['Clase K', 'Clase C', 'Clase A'],
        0,
        'Se usa un extintor de acetato de potasio.',
      ),
      unica(
        'media',
        '¿Cada cuánto se inspecciona visualmente un extintor?',
        ['Mensualmente', 'Cada cinco años', 'Nunca'],
        0,
        'Se revisa presión, precinto y estado.',
      ),
      multiple(
        'media',
        '¿Qué revisas en un extintor? Marca todas las correctas.',
        [
          'Que el manómetro esté en verde',
          'Que tenga el precinto',
          'Que no esté obstruido',
          'Su color favorito',
        ],
        [0, 1, 2],
        'El color no indica que funcione.',
      ),
      unica(
        'dificil',
        '¿Qué haces si el fuego crece y el extintor no basta?',
        ['Evacuar y avisar a los bomberos (116)', 'Seguir intentando', 'Abrir las ventanas'],
        0,
        'Tu vida es primero; los bomberos se llaman al 116.',
      ),
      vf(
        'media',
        'Las rutas de evacuación pueden usarse para almacenar material.',
        false,
        'Deben estar siempre libres.',
      ),
      unica(
        'facil',
        '¿Cuál es una buena práctica para prevenir incendios?',
        ['Mantener orden y limpieza', 'Sobrecargar los tomacorrientes', 'Fumar en el almacén'],
        0,
        'El orden reduce el material combustible.',
      ),
      unica(
        'dificil',
        '¿Qué agente extintor actúa principalmente por enfriamiento?',
        ['El agua', 'El CO2', 'El PQS'],
        0,
        'El agua absorbe calor del fuego clase A.',
      ),
      multiple(
        'dificil',
        '¿Qué haces durante una evacuación? Marca todas las correctas.',
        [
          'Seguir la señalización',
          'Ayudar a quien lo necesite',
          'Usar el ascensor',
          'Ir al punto de reunión',
        ],
        [0, 1, 3],
        'En una emergencia no se usan ascensores.',
      ),
      // T-104 (#498): 40 preguntas más, para 3 rondas de 20 sin repetir (P-188, #496).
      ...AMPLIACION_INC,
    ],
  },
  {
    codigo: 'RCP',
    titulo: 'Primeros auxilios y RCP',
    categoria: 'Emergencias',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 120,
    portada: '/muestra/cursos/rcp.jpg',
    descripcion: muestra(
      'Atención inicial de lesionados en el trabajo: evaluación de la escena, reanimación cardiopulmonar (RCP), uso del DEA, hemorragias, quemaduras y fracturas.',
    ),
    // Ficha del curso (T-80 #435, RN-CUR-11): se muestra en el detalle del curso.
    aprendizajes: [
      'Evaluar la escena antes de atender a un lesionado',
      'Aplicar RCP de alta calidad en adultos',
      'Usar el desfibrilador externo automático (DEA)',
      'Controlar hemorragias y atender quemaduras',
    ],
    habilidades: ['Primeros auxilios', 'RCP', 'Uso del DEA'],
    modulos: [
      'Evaluación de la escena',
      'Reanimación cardiopulmonar',
      'Hemorragias y quemaduras',
      'Fracturas y traslado',
    ],
    preguntas: [
      unica(
        'facil',
        '¿Qué haces primero ante una persona lesionada?',
        ['Verificar que la escena sea segura', 'Moverla de inmediato', 'Darle agua'],
        0,
        'Primero tu seguridad: no seas otra víctima.',
      ),
      unica(
        'facil',
        '¿A qué número llamas por una emergencia médica en el Perú?',
        ['106 (SAMU)', '105', '911 únicamente'],
        0,
        'El SAMU atiende emergencias médicas en el 106.',
      ),
      unica(
        'media',
        '¿Cuál es la relación de compresiones y ventilaciones en RCP de un adulto?',
        ['30 compresiones y 2 ventilaciones', '15 y 1', '5 y 5'],
        0,
        'Para un rescatador, 30:2.',
      ),
      unica(
        'media',
        '¿A qué ritmo se hacen las compresiones?',
        ['100 a 120 por minuto', '30 por minuto', '200 por minuto'],
        0,
        'Al ritmo de 100 a 120 por minuto.',
      ),
      vf(
        'facil',
        'El DEA solo puede usarlo personal médico.',
        false,
        'El DEA está diseñado para que cualquier persona lo use siguiendo sus instrucciones.',
      ),
      unica(
        'media',
        '¿Qué profundidad tienen las compresiones en un adulto?',
        ['Al menos 5 cm', '1 cm', '15 cm'],
        0,
        'Entre 5 y 6 cm.',
      ),
      unica(
        'facil',
        '¿Cómo controlas una hemorragia externa?',
        ['Presión directa sobre la herida', 'Lavando con alcohol', 'Dejándola sangrar'],
        0,
        'La presión directa es la primera medida.',
      ),
      vf(
        'media',
        'En una quemadura se aplica pasta dental o aceite.',
        false,
        'Se enfría con agua limpia a temperatura ambiente.',
      ),
      unica(
        'media',
        '¿Qué haces con una quemadura leve?',
        [
          'Enfriarla con agua limpia por varios minutos',
          'Reventar las ampollas',
          'Cubrirla con algodón',
        ],
        0,
        'Se enfría y se cubre con un apósito limpio.',
      ),
      unica(
        'facil',
        '¿Qué haces ante una posible fractura?',
        ['Inmovilizar la zona sin intentar acomodarla', 'Enderezar el hueso', 'Pedir que camine'],
        0,
        'Se inmoviliza como se encuentra.',
      ),
      unica(
        'dificil',
        '¿Cuándo no se mueve a un lesionado?',
        [
          'Si se sospecha lesión de columna, salvo peligro inminente',
          'Nunca se mueve',
          'Siempre se mueve',
        ],
        0,
        'Moverlo puede agravar una lesión de columna.',
      ),
      vf(
        'facil',
        'Se debe usar guantes al atender a un lesionado con sangrado.',
        true,
        'Te protegen de infecciones.',
      ),
      unica(
        'media',
        '¿Qué es la posición lateral de seguridad?',
        [
          'La posición de una persona inconsciente que respira',
          'La de una persona en paro',
          'La de una persona con fractura de pierna',
        ],
        0,
        'Mantiene libre la vía aérea.',
      ),
      unica(
        'dificil',
        '¿Qué haces si una persona se atraganta y no puede hablar ni toser?',
        ['Compresiones abdominales (maniobra de Heimlich)', 'Darle agua', 'Esperar'],
        0,
        'La maniobra de Heimlich expulsa el objeto.',
      ),
      multiple(
        'media',
        '¿Qué debe tener un botiquín de primeros auxilios? Marca todas las correctas.',
        ['Gasas y vendas', 'Guantes', 'Medicamentos sin receta para todos', 'Esparadrapo'],
        [0, 1, 3],
        'Los medicamentos los indica un profesional de salud.',
      ),
      unica(
        'facil',
        '¿Cómo compruebas si una persona responde?',
        ['Le hablas fuerte y le tocas los hombros', 'Le echas agua', 'La sacudes con fuerza'],
        0,
        'Se estimula sin causar daño.',
      ),
      vf(
        'dificil',
        'Si la persona no respira con normalidad, se inicia la RCP de inmediato.',
        true,
        'Cada minuto sin RCP reduce la probabilidad de sobrevivir.',
      ),
      unica(
        'media',
        '¿Dónde se colocan las manos para las compresiones?',
        ['En el centro del pecho', 'En el abdomen', 'En el cuello'],
        0,
        'En la mitad inferior del esternón.',
      ),
      unica(
        'dificil',
        '¿Cuándo se usa un torniquete?',
        [
          'Ante una hemorragia grave en una extremidad que no se controla con presión',
          'Ante cualquier herida',
          'Nunca',
        ],
        0,
        'Es el último recurso en extremidades.',
      ),
      multiple(
        'dificil',
        '¿Qué haces mientras llega la ayuda en un paro cardíaco? Marca todas las correctas.',
        [
          'Pedir un DEA',
          'Hacer compresiones sin detenerte',
          'Esperar sin hacer nada',
          'Usar el DEA cuando llegue',
        ],
        [0, 1, 3],
        'La RCP y el DEA salvan vidas.',
      ),
      // T-104 (#498): 40 preguntas más, para 3 rondas de 20 sin repetir (P-188, #496).
      ...AMPLIACION_RCP,
    ],
  },
];

export type CodigoCurso = 'SST' | 'EPP' | 'ALT' | 'LOTO' | 'INC' | 'RCP';

/** Curso base de FeSeguros (decisión #16): «Seguridad y Salud en el Trabajo (SST)». */
export const CODIGO_CURSO_BASE: CodigoCurso = 'SST';

export type TipoLeccionSemilla = 'video' | 'pdf' | 'texto' | 'enlace';

export interface LeccionSemilla {
  titulo: string;
  tipo: TipoLeccionSemilla;
  contenido_texto: string | null;
  url: string | null;
  permite_offline: boolean;
}

/**
 * Las 5 lecciones de muestra de un módulo: video, lectura en PDF, puntos clave (texto), caso práctico
 * (texto) y un enlace de referencia. sesion_vivo y presentacion no se usan (decisión #18).
 */
export function leccionesDelModulo(tema: string): LeccionSemilla[] {
  const parrafo = (titulo: string, texto: string) =>
    `<h2>${titulo}</h2><p>${MARCA_MUESTRA} ${texto}</p>`;
  return [
    {
      titulo: muestra(`Video: ${tema}`),
      tipo: 'video',
      contenido_texto: null,
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Lectura: ${tema}`),
      tipo: 'pdf',
      contenido_texto: null,
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Puntos clave: ${tema}`),
      tipo: 'texto',
      contenido_texto: parrafo(
        tema,
        'Texto de ejemplo con los puntos clave del tema. NOVIT entrega el contenido final.',
      ),
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Caso práctico: ${tema}`),
      tipo: 'texto',
      contenido_texto: parrafo(
        'Caso práctico',
        `Situación de ejemplo sobre ${tema.toLowerCase()} en una planta de Empresa Andina.`,
      ),
      url: null,
      permite_offline: true,
    },
    {
      titulo: muestra(`Para saber más: ${tema}`),
      tipo: 'enlace',
      contenido_texto: null,
      url: URL_ENLACE_MUESTRA,
      permite_offline: false,
    },
  ];
}

/** Estado de la fila del Excel. «por_vencer» es del certificado: la matrícula es aprobado (P-86, #166). */
export type EstadoExcel =
  'no_iniciado' | 'en_curso' | 'aprobado' | 'desaprobado' | 'vencido' | 'por_vencer';

/**
 * Las 247 filas de `plantillas/ejemplo-export-calificaciones.xlsx`, en su orden:
 * [DNI, curso, avance %, nota final, intentos, estado, fecha de evaluación (AAAA-MM-DD)].
 */
export type FilaCalificacion = readonly [
  dni: string,
  curso: CodigoCurso,
  avance: number,
  nota: number | null,
  intentos: number | null,
  estado: EstadoExcel,
  fecha: string | null,
];

export const CALIFICACIONES: readonly FilaCalificacion[] = [
  ['42810343', 'INC', 0, null, null, 'no_iniciado', null],
  ['42810343', 'RCP', 100, 19, 1, 'vencido', '2025-11-13'],
  ['42810343', 'SST', 55, null, null, 'en_curso', null],
  ['42810343', 'EPP', 100, 17, 1, 'aprobado', '2026-09-01'],
  ['45024115', 'INC', 100, 16, 1, 'aprobado', '2026-08-08'],
  ['45024115', 'RCP', 100, 14, 1, 'aprobado', '2026-10-01'],
  ['45024115', 'SST', 100, 19, 1, 'aprobado', '2026-05-23'],
  ['45024115', 'EPP', 100, 12, 1, 'desaprobado', '2026-06-15'],
  ['43097281', 'INC', 100, 16, 1, 'aprobado', '2026-01-18'],
  ['43097281', 'RCP', 100, 15, 1, 'por_vencer', '2025-12-11'],
  ['43097281', 'SST', 100, 20, 1, 'aprobado', '2026-02-26'],
  ['43097281', 'EPP', 100, 17, 1, 'vencido', '2025-11-22'],
  ['48997858', 'INC', 100, 17, 1, 'aprobado', '2026-06-28'],
  ['48997858', 'RCP', 0, null, null, 'no_iniciado', null],
  ['48997858', 'SST', 100, 14, 1, 'aprobado', '2026-10-05'],
  ['48997858', 'EPP', 100, 10, 1, 'desaprobado', '2026-11-07'],
  ['48617169', 'INC', 100, 14, 1, 'aprobado', '2026-09-16'],
  ['48617169', 'RCP', 100, 15, 1, 'aprobado', '2026-10-04'],
  ['48617169', 'SST', 100, 14, 2, 'aprobado', '2026-07-28'],
  ['48617169', 'EPP', 100, 14, 3, 'aprobado', '2026-06-14'],
  ['45107072', 'INC', 100, 14, 1, 'aprobado', '2026-09-28'],
  ['45107072', 'SST', 100, 14, 2, 'aprobado', '2026-02-24'],
  ['45107072', 'EPP', 0, null, null, 'no_iniciado', null],
  ['41976828', 'INC', 85, null, null, 'en_curso', null],
  ['41976828', 'RCP', 100, 14, 1, 'aprobado', '2026-06-16'],
  ['41976828', 'SST', 100, 12, 1, 'desaprobado', '2026-04-25'],
  ['41976828', 'EPP', 100, 11, 3, 'desaprobado', '2026-10-27'],
  ['44518934', 'INC', 100, 14, 2, 'aprobado', '2026-02-27'],
  ['44518934', 'SST', 0, null, null, 'no_iniciado', null],
  ['44518934', 'EPP', 0, null, null, 'no_iniciado', null],
  ['42441057', 'INC', 40, null, null, 'en_curso', null],
  ['42441057', 'LOTO', 100, 14, 1, 'aprobado', '2026-11-13'],
  ['42441057', 'SST', 100, 13, 3, 'desaprobado', '2026-06-09'],
  ['42441057', 'ALT', 100, 13, 1, 'desaprobado', '2026-10-30'],
  ['42441057', 'EPP', 0, null, null, 'no_iniciado', null],
  ['41967825', 'INC', 100, 13, 2, 'desaprobado', '2026-02-26'],
  ['41967825', 'RCP', 100, 15, 1, 'por_vencer', '2025-12-21'],
  ['41967825', 'LOTO', 70, null, null, 'en_curso', null],
  ['41967825', 'SST', 100, 16, 1, 'aprobado', '2026-10-31'],
  ['41967825', 'ALT', 100, 18, 1, 'aprobado', '2026-03-02'],
  ['41967825', 'EPP', 100, 13, 1, 'desaprobado', '2026-10-17'],
  ['40209031', 'INC', 0, null, null, 'no_iniciado', null],
  ['40209031', 'RCP', 100, 19, 1, 'aprobado', '2026-07-18'],
  ['40209031', 'LOTO', 100, 17, 2, 'aprobado', '2026-07-11'],
  ['40209031', 'SST', 100, 10, 1, 'desaprobado', '2026-09-22'],
  ['40209031', 'ALT', 100, 14, 2, 'aprobado', '2026-08-17'],
  ['40209031', 'EPP', 100, 17, 1, 'aprobado', '2026-09-11'],
  ['44537923', 'INC', 100, 16, 1, 'aprobado', '2026-06-29'],
  ['44537923', 'LOTO', 100, 20, 1, 'por_vencer', '2025-12-25'],
  ['44537923', 'SST', 100, 20, 1, 'aprobado', '2026-11-29'],
  ['44537923', 'ALT', 100, 16, 1, 'aprobado', '2026-04-23'],
  ['44537923', 'EPP', 100, 13, 1, 'desaprobado', '2025-12-21'],
  ['43923498', 'INC', 100, 16, 2, 'aprobado', '2026-05-14'],
  ['43923498', 'RCP', 100, 14, 1, 'aprobado', '2026-05-19'],
  ['43923498', 'LOTO', 0, null, null, 'no_iniciado', null],
  ['43923498', 'SST', 100, 14, 2, 'vencido', '2025-11-29'],
  ['43923498', 'ALT', 100, 19, 1, 'vencido', '2025-12-03'],
  ['43923498', 'EPP', 100, 14, 2, 'aprobado', '2026-08-03'],
  ['43798379', 'INC', 100, 13, 1, 'desaprobado', '2026-02-19'],
  ['43798379', 'LOTO', 100, 10, 1, 'desaprobado', '2026-01-20'],
  ['43798379', 'SST', 40, null, null, 'en_curso', null],
  ['43798379', 'ALT', 100, 14, 1, 'aprobado', '2026-09-10'],
  ['43798379', 'EPP', 100, 16, 1, 'aprobado', '2026-09-23'],
  ['47190293', 'INC', 100, 15, 1, 'aprobado', '2026-02-16'],
  ['47190293', 'RCP', 100, 16, 1, 'aprobado', '2026-07-31'],
  ['47190293', 'LOTO', 100, 14, 1, 'aprobado', '2026-11-09'],
  ['47190293', 'SST', 100, 13, 2, 'desaprobado', '2025-12-11'],
  ['47190293', 'ALT', 100, 14, 1, 'aprobado', '2026-09-25'],
  ['47190293', 'EPP', 100, 14, 1, 'aprobado', '2026-02-23'],
  ['45747119', 'INC', 100, 17, 1, 'aprobado', '2026-11-17'],
  ['45747119', 'LOTO', 100, 15, 1, 'aprobado', '2026-04-08'],
  ['45747119', 'SST', 100, 19, 1, 'aprobado', '2026-11-17'],
  ['45747119', 'ALT', 100, 17, 1, 'aprobado', '2026-11-10'],
  ['45747119', 'EPP', 100, 16, 2, 'por_vencer', '2025-12-22'],
  ['49249732', 'INC', 100, 16, 1, 'aprobado', '2026-05-07'],
  ['49249732', 'RCP', 40, null, null, 'en_curso', null],
  ['49249732', 'LOTO', 100, 16, 1, 'vencido', '2025-11-21'],
  ['49249732', 'SST', 100, 11, 1, 'desaprobado', '2026-02-07'],
  ['49249732', 'ALT', 100, 17, 1, 'aprobado', '2026-04-27'],
  ['49249732', 'EPP', 100, 14, 1, 'aprobado', '2026-04-01'],
  ['41671945', 'INC', 100, 18, 1, 'vencido', '2025-11-09'],
  ['41671945', 'LOTO', 0, null, null, 'no_iniciado', null],
  ['41671945', 'SST', 100, 15, 1, 'aprobado', '2026-04-14'],
  ['41671945', 'ALT', 100, 17, 1, 'aprobado', '2026-02-21'],
  ['41671945', 'EPP', 100, 15, 1, 'aprobado', '2026-10-22'],
  ['41656017', 'INC', 100, 18, 1, 'aprobado', '2026-06-22'],
  ['41656017', 'RCP', 100, 16, 1, 'aprobado', '2026-07-22'],
  ['41656017', 'LOTO', 100, 20, 1, 'aprobado', '2026-10-05'],
  ['41656017', 'SST', 100, 17, 1, 'aprobado', '2026-10-25'],
  ['41656017', 'ALT', 100, 18, 1, 'aprobado', '2026-10-01'],
  ['41656017', 'EPP', 100, 14, 1, 'aprobado', '2026-02-28'],
  ['49361704', 'INC', 100, 14, 2, 'vencido', '2025-11-10'],
  ['49361704', 'RCP', 100, 16, 1, 'aprobado', '2026-04-06'],
  ['49361704', 'LOTO', 100, 17, 1, 'vencido', '2025-11-27'],
  ['49361704', 'SST', 40, null, null, 'en_curso', null],
  ['49361704', 'ALT', 100, 17, 1, 'aprobado', '2026-03-31'],
  ['49361704', 'EPP', 100, 15, 1, 'aprobado', '2026-11-17'],
  ['44003402', 'INC', 100, 16, 2, 'aprobado', '2026-03-17'],
  ['44003402', 'LOTO', 100, 13, 3, 'desaprobado', '2025-11-12'],
  ['44003402', 'SST', 100, 10, 2, 'desaprobado', '2026-09-06'],
  ['44003402', 'ALT', 100, 12, 1, 'desaprobado', '2026-02-18'],
  ['44003402', 'EPP', 100, 14, 1, 'aprobado', '2026-04-11'],
  ['47807870', 'INC', 100, 15, 1, 'aprobado', '2026-04-01'],
  ['47807870', 'RCP', 100, 18, 1, 'por_vencer', '2025-12-25'],
  ['47807870', 'LOTO', 100, 20, 1, 'aprobado', '2026-04-23'],
  ['47807870', 'SST', 100, 15, 1, 'aprobado', '2026-09-25'],
  ['47807870', 'ALT', 100, 16, 1, 'aprobado', '2026-11-29'],
  ['47807870', 'EPP', 100, 18, 1, 'aprobado', '2026-05-19'],
  ['49242600', 'INC', 100, 15, 2, 'aprobado', '2026-05-11'],
  ['49242600', 'RCP', 100, 16, 2, 'aprobado', '2026-01-15'],
  ['49242600', 'LOTO', 100, 14, 2, 'aprobado', '2026-07-19'],
  ['49242600', 'SST', 100, 15, 1, 'aprobado', '2026-01-29'],
  ['49242600', 'ALT', 85, null, null, 'en_curso', null],
  ['49242600', 'EPP', 100, 15, 1, 'aprobado', '2026-08-01'],
  ['46167228', 'INC', 100, 13, 1, 'desaprobado', '2026-03-31'],
  ['46167228', 'RCP', 100, 16, 1, 'aprobado', '2026-03-08'],
  ['46167228', 'LOTO', 100, 17, 1, 'aprobado', '2026-02-22'],
  ['46167228', 'SST', 100, 11, 1, 'desaprobado', '2026-09-28'],
  ['46167228', 'ALT', 100, 11, 1, 'desaprobado', '2026-01-20'],
  ['46167228', 'EPP', 100, 16, 1, 'aprobado', '2026-02-16'],
  ['42021859', 'INC', 100, 20, 1, 'aprobado', '2026-09-23'],
  ['42021859', 'RCP', 100, 18, 1, 'aprobado', '2026-05-01'],
  ['42021859', 'SST', 100, 18, 1, 'por_vencer', '2025-12-16'],
  ['42021859', 'ALT', 0, null, null, 'no_iniciado', null],
  ['42021859', 'EPP', 100, 13, 1, 'desaprobado', '2026-01-03'],
  ['42420821', 'INC', 100, 18, 1, 'aprobado', '2026-05-20'],
  ['42420821', 'RCP', 100, 20, 1, 'por_vencer', '2025-12-07'],
  ['42420821', 'SST', 100, 20, 1, 'aprobado', '2026-07-16'],
  ['42420821', 'ALT', 100, 20, 1, 'aprobado', '2026-04-15'],
  ['42420821', 'EPP', 100, 19, 1, 'por_vencer', '2025-12-27'],
  ['47952574', 'INC', 100, 12, 1, 'desaprobado', '2026-10-06'],
  ['47952574', 'SST', 100, 19, 1, 'aprobado', '2026-04-05'],
  ['47952574', 'ALT', 100, 18, 1, 'aprobado', '2026-04-26'],
  ['47952574', 'EPP', 100, 17, 1, 'aprobado', '2026-06-06'],
  ['48379821', 'INC', 100, 14, 2, 'aprobado', '2026-10-09'],
  ['48379821', 'SST', 100, 16, 1, 'aprobado', '2026-11-07'],
  ['48379821', 'ALT', 100, 13, 1, 'desaprobado', '2026-03-21'],
  ['48379821', 'EPP', 100, 20, 1, 'vencido', '2025-12-03'],
  ['45807197', 'INC', 100, 13, 1, 'desaprobado', '2026-05-10'],
  ['45807197', 'RCP', 100, 14, 3, 'aprobado', '2026-02-03'],
  ['45807197', 'SST', 100, 14, 1, 'aprobado', '2026-05-26'],
  ['45807197', 'ALT', 100, 12, 1, 'desaprobado', '2026-08-06'],
  ['45807197', 'EPP', 100, 14, 3, 'aprobado', '2026-07-01'],
  ['46502509', 'INC', 100, 18, 1, 'aprobado', '2026-05-18'],
  ['46502509', 'RCP', 100, 16, 1, 'aprobado', '2026-04-08'],
  ['46502509', 'SST', 100, 14, 1, 'aprobado', '2026-07-02'],
  ['46502509', 'ALT', 25, null, null, 'en_curso', null],
  ['46502509', 'EPP', 100, 17, 1, 'aprobado', '2026-02-13'],
  ['42784052', 'INC', 100, 14, 1, 'aprobado', '2026-09-05'],
  ['42784052', 'RCP', 0, null, null, 'no_iniciado', null],
  ['42784052', 'SST', 100, 16, 1, 'aprobado', '2026-02-25'],
  ['42784052', 'ALT', 100, 18, 1, 'aprobado', '2026-04-21'],
  ['42784052', 'EPP', 100, 15, 1, 'aprobado', '2026-07-05'],
  ['49890057', 'INC', 100, 11, 1, 'desaprobado', '2026-05-01'],
  ['49890057', 'SST', 100, 15, 1, 'por_vencer', '2026-01-02'],
  ['49890057', 'ALT', 100, 10, 2, 'desaprobado', '2026-03-14'],
  ['49890057', 'EPP', 100, 14, 2, 'aprobado', '2026-04-02'],
  ['42664251', 'INC', 55, null, null, 'en_curso', null],
  ['42664251', 'RCP', 100, 10, 1, 'desaprobado', '2025-11-06'],
  ['42664251', 'SST', 100, 13, 1, 'desaprobado', '2026-09-11'],
  ['42664251', 'ALT', 100, 11, 1, 'desaprobado', '2026-01-01'],
  ['42664251', 'EPP', 55, null, null, 'en_curso', null],
  ['40292619', 'INC', 100, 18, 1, 'aprobado', '2026-07-06'],
  ['40292619', 'RCP', 100, 13, 1, 'desaprobado', '2026-01-16'],
  ['40292619', 'SST', 100, 20, 1, 'aprobado', '2026-02-08'],
  ['40292619', 'ALT', 100, 20, 1, 'aprobado', '2026-02-13'],
  ['40292619', 'EPP', 100, 16, 1, 'por_vencer', '2025-12-27'],
  ['44591946', 'INC', 85, null, null, 'en_curso', null],
  ['44591946', 'RCP', 40, null, null, 'en_curso', null],
  ['44591946', 'LOTO', 100, 16, 1, 'aprobado', '2026-01-11'],
  ['44591946', 'SST', 25, null, null, 'en_curso', null],
  ['44591946', 'ALT', 100, 17, 1, 'aprobado', '2026-03-30'],
  ['44591946', 'EPP', 100, 14, 1, 'aprobado', '2026-08-27'],
  ['41297935', 'INC', 100, 17, 1, 'aprobado', '2026-03-02'],
  ['41297935', 'RCP', 0, null, null, 'no_iniciado', null],
  ['41297935', 'LOTO', 100, 17, 1, 'aprobado', '2026-01-26'],
  ['41297935', 'SST', 100, 16, 1, 'aprobado', '2026-06-23'],
  ['41297935', 'ALT', 55, null, null, 'en_curso', null],
  ['41297935', 'EPP', 100, 17, 1, 'por_vencer', '2025-12-11'],
  ['45540561', 'INC', 100, 16, 1, 'aprobado', '2026-06-21'],
  ['45540561', 'RCP', 100, 19, 1, 'por_vencer', '2025-12-11'],
  ['45540561', 'LOTO', 100, 15, 1, 'aprobado', '2026-04-11'],
  ['45540561', 'SST', 100, 13, 1, 'desaprobado', '2026-10-13'],
  ['45540561', 'ALT', 100, 13, 1, 'desaprobado', '2026-06-13'],
  ['45540561', 'EPP', 100, 15, 2, 'aprobado', '2026-06-26'],
  ['41438687', 'INC', 100, 15, 1, 'aprobado', '2026-09-06'],
  ['41438687', 'RCP', 100, 14, 1, 'aprobado', '2026-03-01'],
  ['41438687', 'LOTO', 0, null, null, 'no_iniciado', null],
  ['41438687', 'SST', 0, null, null, 'no_iniciado', null],
  ['41438687', 'ALT', 100, 16, 3, 'aprobado', '2026-04-20'],
  ['41438687', 'EPP', 100, 17, 1, 'aprobado', '2026-04-29'],
  ['42442608', 'INC', 100, 17, 2, 'aprobado', '2026-03-11'],
  ['42442608', 'RCP', 100, 16, 1, 'aprobado', '2026-05-02'],
  ['42442608', 'LOTO', 100, 13, 1, 'desaprobado', '2025-11-05'],
  ['42442608', 'SST', 100, 16, 2, 'aprobado', '2026-01-08'],
  ['42442608', 'ALT', 100, 17, 1, 'por_vencer', '2025-12-09'],
  ['42442608', 'EPP', 100, 14, 2, 'aprobado', '2026-06-12'],
  ['42828882', 'INC', 85, null, null, 'en_curso', null],
  ['42828882', 'RCP', 100, 14, 1, 'aprobado', '2026-06-23'],
  ['42828882', 'LOTO', 100, 14, 1, 'vencido', '2025-11-02'],
  ['42828882', 'SST', 0, null, null, 'no_iniciado', null],
  ['42828882', 'ALT', 100, 12, 1, 'desaprobado', '2026-04-05'],
  ['42828882', 'EPP', 100, 16, 1, 'aprobado', '2026-11-19'],
  ['49444066', 'INC', 100, 14, 2, 'aprobado', '2026-10-17'],
  ['49444066', 'RCP', 100, 14, 1, 'vencido', '2025-11-06'],
  ['49444066', 'LOTO', 100, 17, 1, 'aprobado', '2026-07-20'],
  ['49444066', 'SST', 100, 19, 1, 'aprobado', '2026-04-13'],
  ['49444066', 'ALT', 100, 15, 1, 'aprobado', '2026-03-25'],
  ['49444066', 'EPP', 100, 16, 1, 'aprobado', '2026-02-11'],
  ['42496987', 'INC', 100, 15, 2, 'por_vencer', '2025-12-19'],
  ['42496987', 'RCP', 100, 11, 2, 'desaprobado', '2026-09-01'],
  ['42496987', 'LOTO', 100, 14, 1, 'aprobado', '2026-10-19'],
  ['42496987', 'SST', 55, null, null, 'en_curso', null],
  ['42496987', 'ALT', 100, 14, 2, 'aprobado', '2026-03-18'],
  ['42496987', 'EPP', 100, 14, 2, 'aprobado', '2026-06-25'],
  ['45392423', 'INC', 100, 17, 1, 'aprobado', '2026-02-19'],
  ['45392423', 'RCP', 70, null, null, 'en_curso', null],
  ['45392423', 'LOTO', 25, null, null, 'en_curso', null],
  ['45392423', 'SST', 100, 16, 1, 'aprobado', '2026-02-01'],
  ['45392423', 'ALT', 100, 14, 1, 'vencido', '2025-12-02'],
  ['45392423', 'EPP', 100, 14, 1, 'aprobado', '2026-10-09'],
  ['47706962', 'INC', 100, 12, 1, 'desaprobado', '2025-12-31'],
  ['47706962', 'LOTO', 100, 12, 2, 'desaprobado', '2026-11-03'],
  ['47706962', 'SST', 100, 15, 2, 'aprobado', '2026-09-21'],
  ['47706962', 'ALT', 100, 14, 1, 'vencido', '2025-11-09'],
  ['47706962', 'EPP', 100, 15, 2, 'aprobado', '2026-08-13'],
  ['49907725', 'INC', 100, 11, 1, 'desaprobado', '2026-06-23'],
  ['49907725', 'RCP', 100, 19, 1, 'aprobado', '2026-10-02'],
  ['49907725', 'LOTO', 100, 12, 1, 'desaprobado', '2026-01-22'],
  ['49907725', 'SST', 100, 10, 1, 'desaprobado', '2025-11-05'],
  ['49907725', 'ALT', 100, 16, 1, 'aprobado', '2026-09-23'],
  ['49907725', 'EPP', 0, null, null, 'no_iniciado', null],
  ['49061380', 'INC', 100, 16, 1, 'vencido', '2025-11-20'],
  ['49061380', 'LOTO', 100, 18, 1, 'aprobado', '2026-02-27'],
  ['49061380', 'SST', 100, 16, 1, 'aprobado', '2026-11-23'],
  ['49061380', 'ALT', 100, 20, 1, 'aprobado', '2026-04-21'],
  ['49061380', 'EPP', 100, 20, 1, 'aprobado', '2026-01-08'],
  ['45379418', 'INC', 100, 19, 1, 'aprobado', '2026-08-15'],
  ['45379418', 'LOTO', 100, 20, 1, 'aprobado', '2026-01-16'],
  ['45379418', 'SST', 70, null, null, 'en_curso', null],
  ['45379418', 'ALT', 100, 16, 1, 'aprobado', '2026-06-30'],
  ['45379418', 'EPP', 100, 20, 1, 'aprobado', '2026-01-17'],
  ['48475710', 'INC', 100, 18, 1, 'aprobado', '2026-10-02'],
  ['48475710', 'LOTO', 100, 13, 1, 'desaprobado', '2026-01-13'],
  ['48475710', 'SST', 40, null, null, 'en_curso', null],
  ['48475710', 'ALT', 100, 16, 1, 'aprobado', '2026-04-11'],
  ['48475710', 'EPP', 100, 16, 3, 'aprobado', '2026-07-03'],
];
