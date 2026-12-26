// Catálogo del prototipo (T-87, #458): los 12 cursos generales que faltan para llegar a los 18 del
// prototipo y seis rutas de Empresa Andina (tres del prototipo y tres por cargo, T-103 #497). Se cargan aparte de la semilla base, con
// `pnpm --filter @novit/db semilla:catalogo` (semilla-catalogo.ts).
//
// Fuentes: `prototipo/NOVIT Learning.dc.html` (COURSES, SYLLABI, LEARN, SKILLS y routes). Lo que el
// prototipo no trae (nivel, códigos, textos de las lecciones, parte de los bancos y las portadas) es
// de muestra y lo reemplaza NOVIT (decisión #24):
// - «Alto riesgo» no es una categoría del modelo: es Seguridad con alto_riesgo = true.
// - Las lecciones «Presentación» del prototipo son de texto (decisión #18).
// - Los tres cursos de lectura (`pdfCourse`) tienen 3 lecciones cortas.
// - Las portadas son fotos de Unsplash (licencia gratuita de uso comercial; créditos en
//   apps/web/public/muestra/cursos/CREDITOS.md), elegidas por NOVIT el 20/12/2026 (T-91).

import { MARCA_MUESTRA } from '../contenido-muestra.js';
import { muestra, type LeccionSemilla } from './datos-etapa-1.js';
import * as bancos from './datos-catalogo-preguntas.js';
import type { CursoConContenido } from './semilla-etapa-1.js';

export interface CursoCatalogoSemilla extends CursoConContenido {
  /** Id fijo del curso: así la carga reconoce los suyos y no sobrescribe los de NOVIT. */
  id: string;
}

export interface RutaCatalogoSemilla {
  id: string;
  nombre: string;
  descripcion: string;
  /** Códigos en orden; cada curso exige haber aprobado el anterior (RN-RUT-04). */
  cursos: readonly string[];
}

const leccion = (tipo: 'video' | 'pdf', titulo: string): LeccionSemilla => ({
  titulo: muestra(titulo),
  tipo,
  contenido_texto: null,
  url: null,
  permite_offline: true,
});
const video = (titulo: string) => leccion('video', titulo);
const pdf = (titulo: string) => leccion('pdf', titulo);
const texto = (titulo: string, puntos: readonly string[]): LeccionSemilla => ({
  titulo: muestra(titulo),
  tipo: 'texto',
  contenido_texto:
    `<h2>${titulo}</h2><p>${MARCA_MUESTRA} Puntos clave de la lección:</p>` +
    `<ul>${puntos.map((p) => `<li>${p}</li>`).join('')}</ul>`,
  url: null,
  permite_offline: true,
});
const modulo = (titulo: string, ...lecciones: LeccionSemilla[]) => ({
  titulo: muestra(titulo),
  lecciones,
});

export const CURSOS_CATALOGO: readonly CursoCatalogoSemilla[] = [
  {
    id: '45800000-0000-4000-8000-000000000001',
    codigo: 'PREV',
    titulo: 'Prevención de riesgos laborales',
    categoria: 'Seguridad',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 180,
    portada: '/muestra/cursos/prev.jpg',
    descripcion: muestra(
      'Cómo prevenir los riesgos laborales más frecuentes en obra y planta, y qué hacer ante una condición insegura.',
    ),
    aprendizajes: [
      'Identificar los riesgos laborales más frecuentes',
      'Interpretar la señalización en obra',
      'Aplicar controles y barreras de seguridad',
      'Actuar ante una condición insegura',
    ],
    habilidades: ['Identificación de riesgos', 'Señalización', 'Permisos de trabajo'],
    contenido: [
      modulo(
        'Reconocer el riesgo',
        video('Tipos de riesgos laborales'),
        pdf('Señalización en obra'),
      ),
      modulo('Prevenir', video('Controles y barreras'), video('Permisos de trabajo')),
      modulo(
        'Actuar',
        texto('Ante una condición insegura', [
          'Detén la tarea si hay un peligro grave e inminente.',
          'Señaliza la zona y avisa a tus compañeros.',
          'Reporta a tu supervisor y espera la confirmación para continuar.',
        ]),
      ),
    ],
    preguntas: bancos.PREV,
  },
  {
    id: '45800000-0000-4000-8000-000000000002',
    codigo: 'CONF',
    titulo: 'Trabajos en espacios confinados',
    categoria: 'Seguridad',
    nivel: 'avanzado',
    obligatorio: true,
    alto_riesgo: true,
    duracion_min: 210,
    portada: '/muestra/cursos/conf.jpg',
    descripcion: muestra(
      'Ingreso seguro a espacios confinados: monitoreo de atmósfera, permisos y roles de vigía.',
    ),
    aprendizajes: [
      'Reconocer un espacio confinado y sus peligros atmosféricos',
      'Medir oxígeno, gases inflamables y tóxicos antes de ingresar',
      'Completar el permiso de ingreso y cumplir el rol de vigía',
      'Activar el plan de rescate sin exponerte',
    ],
    habilidades: ['Espacios confinados', 'Monitoreo de gases', 'Rol de vigía'],
    contenido: [
      modulo(
        'Identificación',
        video('¿Qué es un espacio confinado?'),
        pdf('Peligros atmosféricos'),
      ),
      modulo('Control', video('Monitoreo de gases'), video('Permiso de ingreso y vigía')),
      modulo(
        'Rescate',
        texto('Plan de rescate', [
          'El plan y el equipo de rescate están listos antes del ingreso.',
          'El vigía no entra: avisa, mantiene la comunicación y pide ayuda.',
          'Se prefiere el rescate desde afuera, con trípode y línea de vida.',
        ]),
      ),
    ],
    preguntas: bancos.CONF,
  },
  {
    id: '45800000-0000-4000-8000-000000000003',
    codigo: 'MATPEL',
    titulo: 'Materiales peligrosos (MATPEL)',
    categoria: 'Seguridad',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 300,
    portada: '/muestra/cursos/matpel.jpg',
    descripcion: muestra(
      'Manejo seguro de materiales peligrosos: identificación, hojas de seguridad (MSDS) y respuesta a derrames.',
    ),
    aprendizajes: [
      'Leer el rombo NFPA y los pictogramas de peligro',
      'Consultar la hoja de seguridad antes de usar un producto',
      'Almacenar productos según su compatibilidad',
      'Responder ante un derrame sin exponerte',
    ],
    habilidades: ['Manejo de MATPEL', 'Hojas de seguridad', 'Respuesta a derrames'],
    contenido: [
      modulo('Identificación', video('Rombo NFPA y pictogramas'), pdf('Hoja de seguridad (MSDS)')),
      modulo('Manejo', video('Almacenamiento y compatibilidad'), video('EPP para químicos')),
      modulo(
        'Emergencia',
        texto('Respuesta ante derrames', [
          'Aléjate, avisa y aísla la zona.',
          'Identifica el producto con su etiqueta y su hoja de seguridad.',
          'Contén el derrame solo si estás capacitado y tienes el EPP adecuado.',
        ]),
      ),
    ],
    preguntas: bancos.MATPEL,
  },
  {
    id: '45800000-0000-4000-8000-000000000004',
    codigo: 'MANDEF',
    titulo: 'Manejo defensivo en unidad minera',
    categoria: 'Seguridad',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 210,
    portada: '/muestra/cursos/mandef.jpg',
    descripcion: muestra(
      'Conducción defensiva de vehículos y equipo pesado en vías de unidad minera.',
    ),
    aprendizajes: [
      'Hacer la inspección de 360° antes de conducir',
      'Respetar el reglamento interno de tránsito de la unidad minera',
      'Conducir con seguridad en vías no pavimentadas',
      'Reconocer la fatiga y evitar las distracciones',
    ],
    habilidades: ['Manejo defensivo', 'Inspección pre-uso', 'Seguridad vial minera'],
    contenido: [
      modulo(
        'Antes de conducir',
        video('Inspección pre-uso (360°)'),
        pdf('Reglamento de tránsito interno'),
      ),
      modulo('En ruta', video('Manejo en vías no pavimentadas'), video('Fatiga y distracciones')),
      modulo(
        'Cierre',
        texto('Reporte de incidentes', [
          'Detén el vehículo en un lugar seguro y señaliza.',
          'Avisa de inmediato al centro de control y a tu supervisor.',
          'Reporta también los incidentes sin daños: ayudan a prevenir accidentes.',
        ]),
      ),
    ],
    preguntas: bancos.MANDEF,
  },
  {
    id: '45800000-0000-4000-8000-000000000005',
    codigo: 'RESP',
    titulo: 'Protección respiratoria',
    categoria: 'Salud',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 105,
    portada: '/muestra/cursos/resp.jpg',
    descripcion: muestra(
      'Protección respiratoria: selección del respirador correcto y prueba de ajuste.',
    ),
    aprendizajes: [
      'Distinguir polvos, humos, gases y vapores',
      'Elegir el respirador y el filtro según el contaminante',
      'Hacer la prueba de ajuste y la verificación del sello',
      'Limpiar y guardar el respirador',
    ],
    habilidades: ['Protección respiratoria', 'Prueba de ajuste', 'Higiene ocupacional'],
    contenido: [
      modulo('Riesgo respiratorio', video('Polvos, gases y vapores'), pdf('Límites de exposición')),
      modulo(
        'Equipos',
        video('Tipos de respirador y filtros'),
        video('Prueba de ajuste (fit test)'),
      ),
      modulo(
        'Cuidado',
        texto('Limpieza y almacenamiento', [
          'Retira los filtros antes de lavar la pieza facial con agua tibia y jabón neutro.',
          'Déjala secar a la sombra y revisa válvulas y bandas.',
          'Guárdala en una bolsa limpia, lejos del polvo y del sol.',
        ]),
      ),
    ],
    preguntas: bancos.RESP,
  },
  {
    id: '45800000-0000-4000-8000-000000000006',
    codigo: 'RUIDO',
    titulo: 'Protección auditiva y ruido',
    categoria: 'Salud',
    nivel: 'basico',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 90,
    portada: '/muestra/cursos/ruido.jpg',
    descripcion: muestra('Protección auditiva y control del ruido ocupacional en planta.'),
    aprendizajes: [
      'Reconocer cuándo el ruido daña la audición',
      'Interpretar una medición y el límite de 85 dB para 8 horas',
      'Colocarte bien los tapones y las orejeras',
      'Cuidar tu audición dentro y fuera del trabajo',
    ],
    habilidades: ['Protección auditiva', 'Control de ruido', 'Autocuidado'],
    contenido: [
      modulo('El ruido', video('¿Qué es el ruido ocupacional?'), pdf('Medición y límites (85 dB)')),
      modulo('Protección', video('Tapones y orejeras'), video('Uso y mantenimiento')),
      modulo(
        'Salud',
        texto('Cuidado de la audición', [
          'La pérdida auditiva por ruido es permanente: se previene, no se cura.',
          'Asiste a tu audiometría ocupacional.',
          'Si escuchas zumbidos después del turno, avisa a salud ocupacional.',
        ]),
      ),
    ],
    preguntas: bancos.RUIDO,
  },
  {
    id: '45800000-0000-4000-8000-000000000007',
    codigo: 'ERGO',
    titulo: 'Ergonomía y prevención de lesiones',
    categoria: 'Salud',
    nivel: 'basico',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 120,
    portada: '/muestra/cursos/ergo.jpg',
    descripcion: muestra('Ergonomía y prevención de lesiones musculoesqueléticas en el trabajo.'),
    aprendizajes: [
      'Reconocer los factores de riesgo ergonómico',
      'Adoptar posturas de trabajo seguras',
      'Levantar cargas con la técnica correcta y usar ayudas mecánicas',
      'Incorporar pausas activas en tu turno',
    ],
    habilidades: ['Ergonomía', 'Manejo manual de cargas', 'Pausas activas'],
    contenido: [
      modulo('Fundamentos', video('Riesgo ergonómico'), pdf('Posturas de trabajo')),
      modulo('Manejo de cargas', video('Levantamiento seguro'), video('Ayudas mecánicas')),
      modulo(
        'Bienestar',
        texto('Pausas activas', [
          'Haz pausas cortas y frecuentes durante el turno.',
          'Moviliza cuello, hombros, muñecas y espalda sin forzar.',
          'Si sientes dolor, detente y avisa: no esperes a que empeore.',
        ]),
      ),
    ],
    preguntas: bancos.ERGO,
  },
  {
    id: '45800000-0000-4000-8000-000000000008',
    codigo: 'FATIGA',
    titulo: 'Prevención de fatiga y somnolencia',
    categoria: 'Salud',
    nivel: 'basico',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 75,
    portada: '/muestra/cursos/fatiga.jpg',
    descripcion: muestra('Prevención de la fatiga y la somnolencia para operadores y conductores.'),
    aprendizajes: [
      'Identificar las causas de la fatiga',
      'Reconocer las señales de somnolencia y el microsueño',
      'Aplicar hábitos de higiene del sueño',
      'Reportar la fatiga antes de operar un equipo',
    ],
    habilidades: ['Gestión de la fatiga', 'Higiene del sueño', 'Autocuidado'],
    contenido: [
      modulo('Fatiga', video('Causas de la fatiga'), pdf('Señales de somnolencia')),
      modulo('Prevención', video('Higiene del sueño'), video('Descansos programados')),
      modulo(
        'Control',
        texto('Reporte de fatiga', [
          'Si no descansaste bien, dilo antes de iniciar el turno.',
          'Si aparece el sueño al conducir, detente en un lugar seguro.',
          'Reportar la fatiga no es una falta: protege tu vida y la de tu equipo.',
        ]),
      ),
    ],
    preguntas: bancos.FATIGA,
  },
  {
    id: '45800000-0000-4000-8000-000000000009',
    codigo: 'DATOS',
    titulo: 'Protección de datos y ciberseguridad',
    categoria: 'Cumplimiento',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 105,
    portada: '/muestra/cursos/datos.jpg',
    descripcion: muestra(
      'Protección de datos personales y ciberseguridad básica en el entorno laboral.',
    ),
    aprendizajes: [
      'Aplicar los principios de la Ley 29733 en tu trabajo',
      'Pedir y respetar el consentimiento del titular de los datos',
      'Crear contraseñas seguras y reconocer el phishing',
      'Reportar a tiempo un incidente de seguridad',
    ],
    habilidades: ['Datos personales', 'Ciberseguridad básica', 'Detección de phishing'],
    contenido: [
      modulo(
        'Datos personales',
        video('Ley de protección de datos'),
        pdf('Tratamiento y consentimiento'),
      ),
      modulo(
        'Ciberseguridad',
        video('Contraseñas y phishing'),
        video('Uso seguro de dispositivos'),
      ),
      modulo(
        'Cierre',
        texto('Incidentes y reporte', [
          'Avisa de inmediato si perdiste un equipo o abriste un enlace sospechoso.',
          'No borres mensajes ni archivos: sirven para investigar.',
          'Cambia tu contraseña desde un equipo seguro.',
        ]),
      ),
    ],
    preguntas: bancos.DATOS,
  },
  {
    id: '45800000-0000-4000-8000-000000000010',
    codigo: 'RISST',
    titulo: 'Reglamento Interno de SST (PDF)',
    categoria: 'Cumplimiento',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 45,
    portada: '/muestra/cursos/risst.jpg',
    descripcion: muestra(
      'Lectura guiada del Reglamento Interno de Seguridad y Salud en el Trabajo: compromisos, obligaciones y qué hacer ante una emergencia.',
    ),
    aprendizajes: [
      'Ubicar en el reglamento tus derechos y obligaciones',
      'Conocer los estándares de seguridad de la empresa',
      'Saber a quién avisar ante un accidente o una emergencia',
    ],
    habilidades: ['Normativa SST', 'Ley 29783'],
    contenido: [
      modulo(
        'Lectura',
        pdf('Reglamento Interno de SST'),
        texto('Tus derechos y obligaciones', [
          'Recibes el reglamento y las capacitaciones sin costo.',
          'Cumples las normas, usas el EPP y reportas los peligros.',
          'Puedes interrumpir la tarea ante un peligro grave e inminente.',
        ]),
        texto('Emergencias y reporte', [
          'Avisa a tu supervisor y a la brigada.',
          'Sigue las rutas de evacuación y reúnete en el punto señalado.',
          'Reporta todo accidente o incidente, aunque sea leve.',
        ]),
      ),
    ],
    preguntas: bancos.RISST,
  },
  {
    id: '45800000-0000-4000-8000-000000000011',
    codigo: 'TCAL',
    titulo: 'Procedimiento de Trabajos en Caliente (PPT)',
    categoria: 'Seguridad',
    nivel: 'intermedio',
    obligatorio: false,
    alto_riesgo: false,
    duracion_min: 30,
    portada: '/muestra/cursos/tcal.jpg',
    descripcion: muestra(
      'Presentación del procedimiento para soldar, cortar y esmerilar sin provocar incendios: permiso, control del área y vigía de fuego.',
    ),
    aprendizajes: [
      'Reconocer qué tareas son trabajos en caliente',
      'Preparar el área y obtener el permiso',
      'Cumplir el rol del vigía de fuego',
    ],
    habilidades: ['Trabajos en caliente', 'Prevención de incendios', 'Permisos de trabajo'],
    contenido: [
      modulo(
        'Lectura',
        pdf('Procedimiento de trabajos en caliente'),
        texto('Antes de empezar', [
          'Verifica el permiso de trabajo vigente en el área.',
          'Retira o cubre los materiales combustibles.',
          'Ten un extintor operativo al alcance.',
        ]),
        texto('Vigía de fuego', [
          'Observa chispas y puntos calientes durante toda la tarea.',
          'Detiene el trabajo si cambian las condiciones.',
          'Permanece en el área al terminar, el tiempo que indica el permiso.',
        ]),
      ),
    ],
    preguntas: bancos.TCAL,
  },
  {
    id: '45800000-0000-4000-8000-000000000012',
    codigo: 'EVAC',
    titulo: 'Guía de Evacuación y Señalización (PDF)',
    categoria: 'Emergencias',
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: false,
    duracion_min: 20,
    portada: '/muestra/cursos/evac.jpg',
    descripcion: muestra(
      'Lectura rápida sobre señales de seguridad, rutas de evacuación y cómo actuar en un sismo o un incendio.',
    ),
    aprendizajes: [
      'Reconocer las señales por su color y su forma',
      'Ubicar las rutas de evacuación y el punto de reunión',
      'Evacuar con calma en un sismo o un incendio',
    ],
    habilidades: ['Señalización', 'Evacuación', 'Respuesta a emergencias'],
    contenido: [
      modulo(
        'Lectura',
        pdf('Guía de evacuación y señalización'),
        texto('Colores de las señales', [
          'Verde: evacuación y primeros auxilios.',
          'Rojo: prohibición y equipos contra incendios.',
          'Amarillo: advertencia. Azul: obligación.',
        ]),
        texto('Cómo evacuar', [
          'Mantén la calma y sigue a los brigadistas.',
          'No uses el ascensor ni regreses por tus cosas.',
          'Ve al punto de reunión y espera el conteo.',
        ]),
      ),
    ],
    preguntas: bancos.EVAC,
  },
];

/**
 * Rutas de Empresa Andina: las tres del prototipo y, desde T-103 (#497), una por cargo (operario,
 * jefe y gerente). Quedan activas y sin asignar: asignarlas matricula y avisa a los trabajadores
 * (RN-RUT-02), y eso lo decide NOVIT.
 */
export const RUTAS_CATALOGO: readonly RutaCatalogoSemilla[] = [
  // SST va primero (T-171 #623): al final cruzaba los prerrequisitos con «Inducción operativa».
  {
    id: '45800000-0000-4000-8000-000000000101',
    nombre: 'Seguridad en construcción',
    descripcion: muestra(
      'Para operarios de obra y planta: marco legal de SST, EPP, trabajos en altura y riesgo eléctrico.',
    ),
    cursos: ['SST', 'EPP', 'ALT', 'LOTO'],
  },
  {
    id: '45800000-0000-4000-8000-000000000102',
    nombre: 'Respuesta ante emergencias',
    descripcion: muestra(
      'Para supervisores y brigadistas: primeros auxilios, control de incendios y evacuación.',
    ),
    cursos: ['RCP', 'INC', 'EVAC'],
  },
  {
    id: '45800000-0000-4000-8000-000000000103',
    nombre: 'Salud ocupacional',
    descripcion: muestra(
      'Para cuidar tu salud en planta: ergonomía, protección respiratoria y auditiva, y prevención de la fatiga.',
    ),
    cursos: ['ERGO', 'RESP', 'RUIDO', 'FATIGA'],
  },
  // T-103 (#497): rutas por cargo, aprobadas por NOVIT el 21/12/2026. En la del jefe, RCP va antes
  // que INC, como en «Respuesta ante emergencias» (P-189 #500): con las dos rutas asignadas, un
  // orden contrario cruzaría los prerrequisitos (RN-RUT-04).
  {
    id: '45800000-0000-4000-8000-000000000104',
    nombre: 'Ruta del operario · Seguridad en el puesto de trabajo',
    descripcion: muestra(
      'Para operarios de obra, planta y mina: los riesgos del día a día y las tareas de alto riesgo.',
    ),
    cursos: ['PREV', 'EPP', 'ALT', 'LOTO', 'CONF', 'MANDEF', 'MATPEL'],
  },
  {
    id: '45800000-0000-4000-8000-000000000105',
    nombre: 'Ruta del jefe · Liderazgo en prevención',
    descripcion: muestra(
      'Para jefes y supervisores: marco legal, reglamento interno, permisos de trabajo, emergencias y gestión de la fatiga del equipo.',
    ),
    cursos: ['SST', 'RISST', 'TCAL', 'RCP', 'INC', 'EVAC', 'FATIGA'],
  },
  {
    id: '45800000-0000-4000-8000-000000000106',
    nombre: 'Ruta del gerente · Gestión de la SST en la empresa',
    descripcion: muestra(
      'Para gerentes: obligaciones del empleador (Ley 29783), protección de datos y salud ocupacional.',
    ),
    cursos: ['SST', 'RISST', 'DATOS', 'ERGO', 'RESP', 'RUIDO'],
  },
];
