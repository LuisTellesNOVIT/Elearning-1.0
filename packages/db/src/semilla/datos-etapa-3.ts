// Datos de la semilla de la etapa 3 (issue #223, T-25): póliza SCTR, enlace de activación, planilla,
// sello, solicitudes, charla, ruta, encuesta, plantillas y Emifast de Empresa Andina. Salen de DF §12,
// 07 §17 y los casos de 09-casos-de-prueba.md; lo que la especificación no da va como propuesta del
// issue #223 y se ajusta si NOVIT pide otra cosa.
//
// Cifras (CP-ACT-14, DF §5.14): 40 trabajadores operativos en la planilla con 31 activados o en charla
// (78 %). Son los 27 operativos que ya tiene la semilla en Planta Lima y Unidad Minera Sur (todos
// activos) más 13 nuevos que llegan de Emifast pre_matriculado: 2 ya activados (las cuentas de
// cuadrilla.andina@example.com, CP-ACT-06) y 2 registrados en una charla cerrada. 27 + 2 + 2 = 31.
//
// Los trabajadores nuevos no tienen matrículas: las cifras de las etapas 1 y 2 (247 matrículas, 168
// certificados) no cambian. La matrícula en el curso base que crea Emifast (CP-ACT-01) la crea la
// historia HU-E01, no la semilla.

import type { PlantillaSemilla } from './datos-etapa-2.js';

/** 07 §17: póliza de Empresa Andina. */
export const POLIZA = {
  numero: 'SCTR-2026-004512',
  emitida_en: '2026-01-01',
  vigencia_desde: '2026-01-01',
  vigencia_hasta: '2026-12-31',
} as const;

/** RN-ACT-02: enlace y QR permanentes de Empresa Andina. */
export const ENLACE = {
  codigo: 'ANDINA',
  url: 'https://escuela.fesegurosperu.com/a/ANDINA',
  // Claves en el almacenamiento. La semilla no genera los archivos (como los PDF de la etapa 2): los
  // crea HU-A14 al pedir el QR. Ver el README de packages/db.
  qr_png_key: 'activacion/ANDINA/qr.png',
} as const;

/** Sedes y puestos de la semilla de la etapa 0 cuyos trabajadores van a la planilla. */
export const SEDES_PLANILLA = ['Planta Lima', 'Unidad Minera Sur'] as const;

/** Tamaño de la planilla y activados o en charla (CP-ACT-14). */
export const PLANILLA_TOTAL = 40;
export const ACTIVADOS_O_EN_CHARLA = 31;
export const PORCENTAJE_ACTIVACION = 78;

/** PIN de prueba de las cuentas activadas por la semilla (RN-ACT-07: no trivial). Solo local y pruebas. */
export const PIN_PRUEBAS = '385926';

/** Versión de la política de privacidad aceptada (RN-ACT-08). El texto lo entrega NOVIT (P-123, #222). */
export const VERSION_PRIVACIDAD = '1.0';

/** CP-ACT-06: correo verificado en 2 cuentas. */
export const CORREO_CUADRILLA = 'cuadrilla.andina@example.com';

export type SituacionNuevo = 'pre_matriculado' | 'activado' | 'en_charla';

export interface TrabajadorNuevo {
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  sede: (typeof SEDES_PLANILLA)[number];
  puesto: string;
  situacion: SituacionNuevo;
}

/**
 * Los 13 trabajadores que llegan de Emifast (origen emifast). Juan Alberto Quispe Mamani, sin correo ni
 * celular, es el de CP-ACT-01, CP-ACT-03 y CP-ACT-13: queda pre_matriculado y fuera de toda charla.
 */
export const TRABAJADORES_NUEVOS: readonly TrabajadorNuevo[] = [
  {
    nro_documento: '45781236',
    nombres: 'Juan Alberto',
    apellido_paterno: 'Quispe',
    apellido_materno: 'Mamani',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '46382915',
    nombres: 'Wilmer',
    apellido_paterno: 'Huamán',
    apellido_materno: 'Ccori',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
    situacion: 'activado',
  },
  {
    nro_documento: '47219604',
    nombres: 'Edwin',
    apellido_paterno: 'Mamani',
    apellido_materno: 'Apaza',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
    situacion: 'activado',
  },
  {
    nro_documento: '44573820',
    nombres: 'Luz Marina',
    apellido_paterno: 'Condori',
    apellido_materno: 'Ticona',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
    situacion: 'en_charla',
  },
  {
    nro_documento: '48105372',
    nombres: 'Jhon',
    apellido_paterno: 'Ccahuana',
    apellido_materno: 'Quispe',
    sede: 'Planta Lima',
    puesto: 'Montacarguista',
    situacion: 'en_charla',
  },
  {
    nro_documento: '45930147',
    nombres: 'Alicia',
    apellido_paterno: 'Yupanqui',
    apellido_materno: 'Torres',
    sede: 'Unidad Minera Sur',
    puesto: 'Electricista',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '46851239',
    nombres: 'Frank',
    apellido_paterno: 'Sánchez',
    apellido_materno: 'Rojas',
    sede: 'Unidad Minera Sur',
    puesto: 'Operador de equipo',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '47462018',
    nombres: 'Nilda',
    apellido_paterno: 'Pacheco',
    apellido_materno: 'Huarca',
    sede: 'Planta Lima',
    puesto: 'Soldador',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '44208756',
    nombres: 'Elmer',
    apellido_paterno: 'Chambi',
    apellido_materno: 'Larico',
    sede: 'Unidad Minera Sur',
    puesto: 'Ayudante de mina',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '48731590',
    nombres: 'Yesenia',
    apellido_paterno: 'Arias',
    apellido_materno: 'Poma',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '45317462',
    nombres: 'Rubén',
    apellido_paterno: 'Cutipa',
    apellido_materno: 'Flores',
    sede: 'Unidad Minera Sur',
    puesto: 'Electricista',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '46094827',
    nombres: 'Gladys',
    apellido_paterno: 'Inga',
    apellido_materno: 'Soto',
    sede: 'Planta Lima',
    puesto: 'Operario de planta',
    situacion: 'pre_matriculado',
  },
  {
    nro_documento: '47685301',
    nombres: 'Percy',
    apellido_paterno: 'Vilca',
    apellido_materno: 'Ramos',
    sede: 'Unidad Minera Sur',
    puesto: 'Operador de equipo',
    situacion: 'pre_matriculado',
  },
];

/** CP-ACT-10 y CP-ACT-13: documentos que no están en la planilla ni en la base. */
export const DOCUMENTOS_FUERA_DE_PLANILLA = ['70123456', '11111111'] as const;

export interface SolicitudSemilla {
  nro_documento: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  cargo: string;
  sede: string;
  correo: string;
  estado: 'pendiente' | 'aprobada';
  /** AAAA-MM-DDTHH:MM:SSZ */
  creado_en: string;
  resuelto_en: string | null;
}

/**
 * Una solicitud pendiente (CP-ACT-11 la aprueba) y una aprobada con inclusión SCTR pendiente (bandeja de
 * la aseguradora, RN-ACT-11). Ninguna es el DNI 70123456 de CP-ACT-10.
 */
export const SOLICITUDES: readonly SolicitudSemilla[] = [
  {
    nro_documento: '72615384',
    nombres: 'Milagros',
    apellido_paterno: 'Huanca',
    apellido_materno: 'Quispe',
    cargo: 'Ayudante de mina',
    sede: 'Unidad Minera Sur',
    correo: 'milagros.huanca@example.com',
    estado: 'pendiente',
    creado_en: '2026-12-03T14:20:00Z',
    resuelto_en: null,
  },
  {
    nro_documento: '73948251',
    nombres: 'Kevin',
    apellido_paterno: 'Choque',
    apellido_materno: 'Mendoza',
    cargo: 'Operario de planta',
    sede: 'Planta Lima',
    correo: 'kevin.choque@example.com',
    estado: 'aprobada',
    creado_en: '2026-12-01T16:05:00Z',
    resuelto_en: '2026-12-02T15:30:00Z',
  },
];

/** Charla cerrada de Planta Lima (RN-ACT-12, decisión #40, P-119 #218). Sin lista firmada. */
export const CHARLA = {
  fecha: '2026-11-20T15:00:00Z',
  duracion_min: 45,
  tipo: 'induccion',
  tema: 'Inducción en seguridad y salud en el trabajo',
  capacitador: 'Rosa Delgado',
  curso: 'SST',
  sede: 'Planta Lima',
} as const;

/** Momento del último cálculo del job de las 02:00 de Lima a la fecha de corte (04/12/2026). */
export const ULTIMO_CALCULO = '2026-12-04T07:00:00Z';

/** Ruta «Inducción operativa» (CP-EMI-02 y CP-RUT-04): SST y luego ALT, que exige SST. */
export const RUTA = {
  nombre: 'Inducción operativa',
  descripcion: 'Cursos de inducción para el personal operativo.',
  cursos: [
    { codigo: 'SST', orden: 1, prerrequisito: null },
    { codigo: 'ALT', orden: 2, prerrequisito: 'SST' },
  ],
  puesto: 'Electricista',
} as const;

export type TipoRespuesta = 'estrellas' | 'caritas' | 'nps';

/**
 * RN-ENC-01 (P-115, #214): las 5 categorías semilla y una pregunta por categoría, 4 con estrellas y
 * «¿Recomendarías este curso a un compañero?» con NPS. Los textos de las 4 primeras son los del
 * prototipo.
 */
export const CATEGORIAS_ENCUESTA: readonly {
  nombre: string;
  pregunta: string;
  tipo: TipoRespuesta;
}[] = [
  {
    nombre: 'Contenido',
    pregunta: '¿Qué tan claro y útil fue el contenido del curso?',
    tipo: 'estrellas',
  },
  {
    nombre: 'Instructor',
    pregunta: '¿Cómo calificas la calidad de los videos y explicaciones?',
    tipo: 'estrellas',
  },
  { nombre: 'Plataforma', pregunta: '¿Qué tan fácil fue usar la plataforma?', tipo: 'estrellas' },
  {
    nombre: 'Aplicación en el trabajo',
    pregunta: '¿Podrás aplicar lo aprendido en tu trabajo diario?',
    tipo: 'estrellas',
  },
  {
    nombre: 'Satisfacción general',
    pregunta: '¿Recomendarías este curso a un compañero?',
    tipo: 'nps',
  },
];

/** Encuesta de Andina (RN-ENC-01): al aprobar el examen, por correo, recordatorio a los 3 días, 15 días. */
export const ENCUESTA = {
  nombre: 'Encuesta de satisfacción',
  disparador: 'al_aprobar_examen',
  canales: ['correo'],
  recordatorio_dias: 3,
  vigencia_enlace_dias: 15,
} as const;

/**
 * Envíos y respuestas (propuesta de #223, cerca del prototipo: NPS +72, 4.5/5 y 73 % de respuesta):
 * 34 envíos de las 34 aprobaciones más recientes del Excel, 25 respondidos (73.5 %). Valores NPS de las
 * respuestas: 19 promotores, 5 pasivos y 1 detractor → NPS 72; promedio NPS 9.0 → 4.5/5. Estrellas
 * alternan 5 y 4 → 4.5/5.
 */
export const ENVIOS_ENCUESTA = 34;
export const RESPUESTAS_ENCUESTA = 25;
export const VALORES_NPS: readonly number[] = [
  10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9, 9, 9, 9, 9, 9, 9, 9, 9, 8, 8, 8, 7, 7, 6,
];
export const COMENTARIOS: readonly string[] = [
  'Muy claro el curso, los videos ayudan bastante.',
  'Me sirvió para mi trabajo en planta.',
  'Faltan más ejemplos de casos reales.',
];

/** El mismo pie de las plantillas de la etapa 2. */
const PIE_TRABAJADOR = 'Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning';

/**
 * Plantillas de la etapa 3 (propuesta de #223; los textos los revisa NOVIT). Las de WhatsApp quedan
 * inactivas hasta la aprobación de Meta (#31, RN-NOT-04). Ningún aviso de la activación sale por
 * WhatsApp (RN-ACT-06, CP-ACT-16).
 */
export const PLANTILLAS_ETAPA_3: readonly PlantillaSemilla[] = [
  {
    clave: 'activacion_codigo',
    canal: 'correo',
    asunto: 'Tu código para activar tu cuenta',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Tu código de verificación es {{codigo}}. Vence en {{minutos}} minutos.',
      '',
      'Si no estás activando tu cuenta en la Escuela de Prevención, ignora este correo.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  // HU-T14 (#77, P-124 #224): código que verifica el correo de quien pide acceso fuera de planilla.
  // Aún no tiene usuario, por eso no saluda por el nombre.
  {
    clave: 'solicitud_codigo',
    canal: 'correo',
    asunto: 'Tu código para pedir acceso',
    cuerpo: [
      'Hola:',
      '',
      'Tu código para verificar tu correo es {{codigo}}. Vence en {{minutos}} minutos.',
      '',
      'Si no estás pidiendo acceso a la Escuela de Prevención, ignora este correo.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'activacion_alerta_identidad',
    canal: 'correo',
    asunto: 'Alerta de activación: {{documento}}',
    cuerpo: [
      'Se detuvo la activación de la cuenta del documento {{documento}} de {{empresa}}.',
      'Motivo: {{motivo}}.',
      '',
      'Revisa el caso en Activación. La activación de ese documento queda bloqueada {{minutos}} minutos.',
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'activacion_correo_limite',
    canal: 'correo',
    asunto: 'Un trabajador no pudo registrar su correo',
    cuerpo: [
      'El trabajador con documento {{documento}} intentó registrar un correo que ya usan 2 cuentas.',
      '',
      'Puedes registrarlo en una charla desde Activación (modo charla).',
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'solicitud_recibida',
    canal: 'correo',
    asunto: 'Nueva solicitud de acceso: {{nombre}}',
    cuerpo: [
      '{{nombre}} ({{documento}}, {{cargo}}, {{sede}}) pidió acceso a la Escuela de Prevención.',
      '',
      'Apruébala o recházala en Activación → Solicitudes: {{enlace}}',
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'solicitud_recordatorio',
    canal: 'correo',
    asunto: 'Tienes una solicitud de acceso por revisar',
    cuerpo: [
      'La solicitud de {{nombre}} ({{documento}}) espera tu revisión desde hace 48 horas.',
      'Si no se revisa, vence el {{vence_en}}.',
      '',
      '{{enlace}}',
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'solicitud_aprobada',
    canal: 'correo',
    asunto: 'Tu acceso a la Escuela de Prevención fue aprobado',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Tu empresa aprobó tu acceso. Crea tu PIN con este enlace personal (vence el {{vence_en}} y sirve una sola vez):',
      '{{enlace}}',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'solicitud_rechazada',
    canal: 'correo',
    asunto: 'Tu solicitud de acceso no fue aprobada',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Tu empresa no aprobó tu solicitud de acceso. Motivo: {{motivo}}.',
      'Si crees que es un error, consulta con tu empresa.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'solicitud_reenvio_enlace',
    canal: 'correo',
    asunto: 'Tu enlace para crear tu PIN',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Este es tu nuevo enlace personal para crear tu PIN (vence el {{vence_en}}):',
      '{{enlace}}',
      '',
      'El enlace anterior ya no sirve.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'pin_recuperacion',
    canal: 'correo',
    asunto: 'Tu código para crear un PIN nuevo',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Tu código es {{codigo}}. Vence en {{minutos}} minutos.',
      '',
      'Si no pediste cambiar tu PIN, ignora este correo.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'kit_arranque',
    canal: 'correo',
    asunto: 'Kit de arranque de {{empresa}} en la Escuela de Prevención',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Tus trabajadores ya pueden activar su cuenta con el QR o el enlace de tu empresa: {{enlace}}',
      'Adjuntamos el afiche y el instructivo para compartir.',
    ].join('\n'),
    activa: true,
  },
  // HU-E01 (#76): una empresa de Emifast quedó sin admin (RN-INT-10, RN-INT-12, RN-USR-09). Va al
  // admin de la aseguradora y a NOVIT. También en la migración 20261221100000_hu_e01_emifast_plantillas.
  {
    clave: 'empresa_sin_admin',
    canal: 'correo',
    asunto: '{{empresa}} no tiene admin en la Escuela de Prevención',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      '{{motivo}}',
      'Empresa: {{empresa}} (RUC {{ruc}}).',
      'Nombra un admin nuevo para la empresa desde la consola:',
      '{{enlace}}',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'activacion_seguimiento',
    canal: 'correo',
    asunto: 'Activación de {{empresa}}: {{porcentaje}} %',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      '{{activados}} de {{total}} trabajadores de la planilla ya activaron su cuenta o fueron a una charla ({{porcentaje}} %).',
      'Faltan {{faltan}}. Revisa quiénes en Activación: {{enlace}}',
      '',
      'Mensaje listo para reenviar a los que faltan:',
      '{{mensaje}}',
    ].join('\n'),
    activa: true,
  },
  // HU-A14 (#78): «Reenviar enlace» del panel a un trabajador de la planilla con correo (RN-ACT-15).
  // Solo por correo (RN-ACT-06). También en la migración 20261225000000_activacion_admin.
  {
    clave: 'activacion_enlace',
    canal: 'correo',
    asunto: 'Activa tu capacitación SST en {{empresa}}',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Tu empresa te inscribió en la Escuela de Prevención. Actívala desde tu celular con tu DNI (toma 1 minuto):',
      '{{enlace}}',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  // HU-S05 (#79): un aviso por empresa a cada admin de la aseguradora (RN-ACT-15, CP-ACT-24, P-149
  // #295). También en la migración 20261224000000_hu_s05_sin_arranque.
  {
    clave: 'activacion_sin_arranque',
    canal: 'correo',
    asunto: '{{empresa}} sigue sin arranque en la Escuela de Prevención',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      '{{empresa}} (RUC {{ruc}}) tiene {{porcentaje}} % de activación {{dias}} días después de emitida su póliza {{poliza}}: {{activados}} de {{total}} trabajadores de la planilla.',
      'Llama al admin de la empresa ({{contacto}}) para ayudarla a arrancar. Revisa el detalle en Activación por empresa:',
      '{{enlace}}',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'encuesta_satisfaccion',
    canal: 'correo',
    asunto: '¿Qué te pareció el curso {{curso}}?',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      // HU-A11 (#82): la encuesta tiene de 1 a 10 preguntas (RN-ENC-03); el texto no fija cuántas.
      'Cuéntanos qué te pareció el curso {{curso}}. Responde aquí: {{enlace}}',
      'El enlace vence el {{vence_en}}.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'encuesta_recordatorio',
    canal: 'correo',
    asunto: 'Recuerda responder la encuesta del curso {{curso}}',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Aún puedes responder la encuesta del curso {{curso}}: {{enlace}}',
      'El enlace vence el {{vence_en}}.',
      '',
      PIE_TRABAJADOR,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'encuesta_satisfaccion',
    canal: 'whatsapp',
    asunto: null,
    cuerpo: 'Hola, {{nombre}}. ¿Qué te pareció el curso {{curso}}? Responde aquí: {{enlace}}',
    activa: false,
  },
  {
    clave: 'encuesta_recordatorio',
    canal: 'whatsapp',
    asunto: null,
    cuerpo: 'Hola, {{nombre}}. Aún puedes responder la encuesta del curso {{curso}}: {{enlace}}',
    activa: false,
  },
  // Una por evento de automatización (P-112 #211, P-113 #212), en correo y WhatsApp.
  ...(
    [
      [
        'automatizacion_matricula_creada',
        'Tienes un curso nuevo: {{curso}}',
        'Tu empresa te matriculó en el curso {{curso}}. Empieza aquí: {{enlace}}',
      ],
      [
        'automatizacion_curso_por_vencer',
        'Tu curso {{curso}} vence pronto',
        'El plazo para terminar el curso {{curso}} vence el {{fecha_limite}}. Continúa aquí: {{enlace}}',
      ],
      [
        'automatizacion_certificado_por_vencer',
        'Tu certificado de {{curso}} vence el {{vence_en}}',
        'Tu certificado de {{curso}} vence el {{vence_en}}. Completa tu recertificación aquí: {{enlace}}',
      ],
      [
        'automatizacion_inactividad',
        'Te esperamos en la Escuela de Prevención',
        'Hace {{dias}} días que no avanzas en {{curso}}. Continúa aquí: {{enlace}}',
      ],
      [
        'automatizacion_curso_desaprobado',
        'Puedes volver a intentar {{curso}}',
        'No aprobaste la evaluación de {{curso}}. Repasa las lecciones y vuelve a intentarlo: {{enlace}}',
      ],
    ] as const
  ).flatMap(([clave, asunto, texto]): PlantillaSemilla[] => [
    {
      clave,
      canal: 'correo',
      asunto,
      cuerpo: ['Hola, {{nombre}}.', '', texto, '', PIE_TRABAJADOR].join('\n'),
      activa: true,
    },
    { clave, canal: 'whatsapp', asunto: null, cuerpo: `Hola, {{nombre}}. ${texto}`, activa: false },
  ]),
];

/** Integración Emifast de FeSeguros (RN-INT-01): client_id de prueba, sin secretos (RN-INT-02). */
export const CLIENT_ID_EMIFAST_PRUEBAS = 'emifast-feseguros-pruebas';
