/** Contenido de la landing de Grandia (T-179 #635). Los cursos son los 30 que comparte con FeSeguros. */
export const TEMAS: readonly {
  id: string;
  titulo: string;
  cursos: readonly (readonly [codigo: string, titulo: string])[];
}[] = [
  {
    id: 'seguridad',
    titulo: 'Seguridad en la operación',
    cursos: [
      ['SST', 'Seguridad y Salud en el Trabajo (SST)'],
      ['PREV', 'Prevención de riesgos laborales'],
      ['IPERC', 'IPERC y ATS en campo'],
      ['ALT', 'Trabajos en altura'],
      ['LOTO', 'Riesgo eléctrico y bloqueo LOTO'],
      ['CONF', 'Trabajos en espacios confinados'],
      ['TCAL', 'Procedimiento de Trabajos en Caliente'],
      ['EXCAV', 'Excavaciones y zanjas'],
      ['IZAJE', 'Izaje de cargas y señalero'],
      ['MONTAC', 'Montacargas y peatones en planta'],
      ['MANDEF', 'Manejo defensivo en unidad minera'],
      ['MATPEL', 'Materiales peligrosos (MATPEL)'],
      ['MANOS', 'Manos seguras: herramientas y máquinas'],
      ['EPP', 'Uso correcto de EPP'],
      ['ORDEN', 'Orden, limpieza y caídas al mismo nivel'],
      ['INCID', 'Reporta e investiga incidentes'],
      ['LIDER', 'Liderazgo y conducta segura'],
    ],
  },
  {
    id: 'salud',
    titulo: 'Salud en el trabajo',
    cursos: [
      ['ERGO', 'Ergonomía y prevención de lesiones'],
      ['ESTRES', 'Estrés, carga de trabajo y salud mental'],
      ['FATIGA', 'Prevención de fatiga y somnolencia'],
      ['RESP', 'Protección respiratoria'],
      ['RUIDO', 'Protección auditiva y ruido'],
      ['SOL', 'Sol y calor: radiación UV e hidratación'],
    ],
  },
  {
    id: 'emergencias',
    titulo: 'Emergencias',
    cursos: [
      ['RCP', 'Primeros auxilios y RCP'],
      ['INC', 'Prevención y control de incendios'],
      ['EVAC', 'Guía de Evacuación y Señalización'],
    ],
  },
  {
    id: 'cumplimiento',
    titulo: 'Cumplimiento',
    cursos: [
      ['COMITE', 'Comité, supervisor de SST e inspecciones'],
      ['RISST', 'Reglamento Interno de SST'],
      ['HOSTIG', 'Prevención del hostigamiento sexual'],
      ['DATOS', 'Protección de datos y ciberseguridad'],
    ],
  },
];

export const TOTAL_CURSOS = TEMAS.reduce((n, t) => n + t.cursos.length, 0);

export const PASOS = [
  ['Contratas tu SCTR Salud', 'La planilla del seguro sirve como lista de matrícula.'],
  ['Cada trabajador se activa solo', 'Escanea el QR de su empresa e ingresa con su DNI.'],
  ['Lleva sus cursos en el celular', 'Videos, ejercicios, casos prácticos y evaluación final.'],
  ['Descargas la evidencia', 'Certificados con QR y reportes de avance por sede y por curso.'],
] as const;

export const PREGUNTAS = [
  [
    '¿Cómo ingresan mis trabajadores a los cursos?',
    'La primera vez se activan con el QR o el enlace de su empresa: DNI, segundo apellido, un correo y un PIN. Después entran desde esta página con el botón «Ingresar a mis cursos».',
  ],
  [
    '¿Los certificados se pueden comprobar?',
    'Sí. Cada certificado lleva un QR que muestra si está vigente. Duran 1 año.',
  ],
  [
    '¿Qué es el SCTR Salud?',
    'Es la parte de salud del Seguro Complementario de Trabajo de Riesgo: la atención médica de los trabajadores que realizan actividades de riesgo ante un accidente de trabajo o una enfermedad profesional. Un asesor te confirma qué corresponde a tu actividad.',
  ],
  [
    '¿Qué necesito para que me contacten?',
    'El RUC de tu empresa, tu celular, tu correo y cuántos trabajadores tienes. Un asesor revisa el caso contigo.',
  ],
] as const;
