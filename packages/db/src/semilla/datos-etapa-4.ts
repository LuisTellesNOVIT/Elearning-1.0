// Datos de la semilla de la etapa 4 (issue #262, T-33): comunidades de Empresa Andina con publicaciones
// de los 5 tipos, puntos para el ranking, leads de FeSeguros y un segundo admin de aseguradora. Lo que
// la especificación no fija va con la propuesta de #262 (P-140, #261) y se ajusta si NOVIT pide otra
// cosa. Los textos son de prueba, en español de Perú. Los documentos son los de la semilla de la
// etapa 0; las fechas de la comunidad se cuentan desde el día de la carga, para que el ranking de los
// últimos 30 días (RN-COM-10) siempre tenga datos.

import { CATALOGO_CORREOS } from '@novit/reglas';
import type { PlantillaSemilla } from './datos-etapa-2.js';
import type { CuentaSemilla } from './datos-etapa-0.js';

/** Documentos de la semilla de la etapa 0 que usa la de la etapa 4. */
export const DNI = {
  maria: '70000001', // admin_empresa
  rosa: '40112233', // supervisora, Planta Lima
  norma: '45392423', // trabajadora, Unidad Minera Sur; moderadora de «Seguridad en planta» (CP-COM-15)
  luis: '49249732', // Planta Lima
  ana: '42441057', // Planta Lima
  pedro: '44003402', // Planta Lima
  gloria: '43923498', // Planta Lima
  raul: '47807870', // Planta Lima
  miguel: '41656017', // Planta Lima
  rosaDiaz: '49242600', // Planta Lima
  victor: '46167228', // Planta Lima
  lucia: '45747119', // Planta Lima
  juan: '42828882', // Juan Apaza, Unidad Minera Sur
  hugo: '42442608', // Unidad Minera Sur
  teresa: '49907725', // Unidad Minera Sur
  diana: '41297935', // Unidad Minera Sur
} as const;
type Persona = keyof typeof DNI;

export interface ComunidadSemilla {
  nombre: string;
  descripcion: string;
  tipo: 'tema' | 'sede' | 'curso';
  abierta: boolean;
  sede?: string;
  curso?: string;
  /** Solo en la cerrada de tema: sus miembros, que asigna el admin. */
  miembros?: readonly Persona[];
  moderadores?: readonly Persona[];
}

/** Las 5 comunidades de Empresa Andina (#262 F). */
export const COMUNIDADES: readonly ComunidadSemilla[] = [
  {
    nombre: 'Seguridad en planta',
    descripcion: 'Dudas, buenas prácticas y avisos de seguridad para toda la empresa.',
    tipo: 'tema',
    abierta: true,
    moderadores: ['norma'],
  },
  {
    nombre: 'Planta Lima',
    descripcion: 'Comunidad de quienes trabajan en Planta Lima.',
    tipo: 'sede',
    abierta: false,
    sede: 'Planta Lima',
  },
  {
    nombre: 'Unidad Minera Sur',
    descripcion: 'Comunidad de quienes trabajan en Unidad Minera Sur.',
    tipo: 'sede',
    abierta: false,
    sede: 'Unidad Minera Sur',
  },
  {
    nombre: 'Trabajos en altura',
    descripcion: 'Para quienes llevan el curso de trabajos en altura.',
    tipo: 'curso',
    abierta: false,
    curso: 'ALT',
  },
  {
    nombre: 'Brigada de emergencias',
    descripcion: 'Coordinación de la brigada de emergencias de la empresa.',
    tipo: 'tema',
    abierta: false,
    miembros: ['luis', 'ana', 'juan'],
  },
];

export interface ComentarioSemilla {
  clave: string;
  autor: Persona;
  texto: string;
  /** Días antes de la carga. */
  dias: number;
}

export interface PublicacionSemilla {
  clave: string;
  comunidad: string;
  /** null: la primera persona miembro de la comunidad (la de curso, que depende de las matrículas). */
  autor: Persona | null;
  tipo: 'pregunta' | 'anuncio' | 'encuesta' | 'evento' | 'practica';
  texto: string;
  dias: number;
  comentarios?: readonly ComentarioSemilla[];
  /** Pregunta resuelta: clave del comentario que es la mejor respuesta. */
  mejor_respuesta?: string;
  opciones?: readonly string[];
  /** Encuesta: días después de la carga en que cierra. */
  cierra_en_dias?: number;
  /** Votos: persona → índice de la opción (0 a 3). */
  votos?: readonly (readonly [Persona, number])[];
  /** Evento: días después de la carga, a las 10:00 de Lima. */
  evento_en_dias?: number;
  evento_lugar?: string;
  evento_cupos?: number;
  asistentes?: readonly Persona[];
  requiere_confirmacion?: boolean;
  lecturas?: readonly Persona[];
  reacciones?: readonly Persona[];
  imagen_key?: string;
  /** Oculta por 3 reportes (RN-COM-07). */
  reportes?: readonly (readonly [Persona, 'ofensivo' | 'informacion_falsa' | 'spam' | 'otro'])[];
}

/** Publicaciones de los 5 tipos; 3 ocultas por 3 reportes para la moderación (CP-COM-15). */
export const PUBLICACIONES: readonly PublicacionSemilla[] = [
  {
    clave: 'arnes',
    comunidad: 'Seguridad en planta',
    autor: 'luis',
    tipo: 'pregunta',
    texto: '¿Cada cuánto se debe revisar el arnés de cuerpo entero?',
    dias: 6,
    comentarios: [
      {
        clave: 'arnes-rosa',
        autor: 'rosa',
        texto: 'Antes de cada uso, y una inspección formal cada 3 meses con su registro.',
        dias: 6,
      },
      {
        clave: 'arnes-pedro',
        autor: 'pedro',
        texto: 'En almacén tienen la ficha de inspección, pídela al entregar el arnés.',
        dias: 5,
      },
    ],
    mejor_respuesta: 'arnes-rosa',
    reacciones: ['ana', 'pedro', 'norma'],
  },
  {
    clave: 'lentes',
    comunidad: 'Seguridad en planta',
    autor: 'maria',
    tipo: 'anuncio',
    texto:
      'Desde el lunes es obligatorio usar lentes de seguridad en el patio de maniobras. Confirma que lo leíste.',
    dias: 4,
    requiere_confirmacion: true,
    lecturas: ['luis', 'ana', 'juan', 'norma', 'pedro'],
  },
  {
    clave: 'charla',
    comunidad: 'Seguridad en planta',
    autor: 'norma',
    tipo: 'encuesta',
    texto: '¿En qué horario prefieren la charla de 5 minutos?',
    dias: 2,
    opciones: ['07:00', '07:30', '13:00'],
    cierra_en_dias: 5,
    votos: [
      ['luis', 0],
      ['ana', 1],
      ['pedro', 1],
      ['juan', 0],
      ['gloria', 1],
      ['hugo', 2],
    ],
  },
  {
    clave: 'simulacro',
    comunidad: 'Seguridad en planta',
    autor: 'maria',
    tipo: 'evento',
    texto: 'Simulacro de sismo y evacuación. Participa toda la empresa.',
    dias: 3,
    evento_en_dias: 9,
    evento_lugar: 'Patio central, Planta Lima',
    evento_cupos: 40,
    asistentes: ['luis', 'ana', 'rosa', 'gloria', 'teresa'],
  },
  {
    clave: 'orden-epp',
    comunidad: 'Seguridad en planta',
    autor: 'ana',
    tipo: 'practica',
    texto: 'Así dejamos ordenada la zona de EPP al terminar el turno.',
    dias: 1,
    // Archivo de packages/db/muestras/; la API lo sube al almacenamiento fuera de producción
    // la primera vez que lo firma (HU-T09 #87, ArchivosMuestra).
    imagen_key: 'muestra/practica-orden-epp.jpg',
    reacciones: ['luis', 'pedro', 'gloria', 'rosa', 'norma', 'juan', 'lucia'],
    comentarios: [
      { clave: 'orden-gloria', autor: 'gloria', texto: 'Muy bien, así da gusto empezar.', dias: 1 },
    ],
  },
  // CP-COM-15: en la comunidad que modera Norma, una de otro trabajador y una suya, ocultas.
  {
    clave: 'oculta-juan',
    comunidad: 'Seguridad en planta',
    autor: 'juan',
    tipo: 'pregunta',
    texto: 'Vendo zapatos de seguridad usados, escríbanme por interno.',
    dias: 2,
    reportes: [
      ['raul', 'spam'],
      ['miguel', 'spam'],
      ['rosaDiaz', 'otro'],
    ],
  },
  {
    clave: 'oculta-norma',
    comunidad: 'Seguridad en planta',
    autor: 'norma',
    tipo: 'practica',
    texto: 'Hoy subimos al techo del almacén sin línea de vida porque era rápido.',
    dias: 3,
    reportes: [
      ['luis', 'informacion_falsa'],
      ['ana', 'otro'],
      ['victor', 'otro'],
    ],
  },
  {
    clave: 'extintores',
    comunidad: 'Planta Lima',
    autor: 'pedro',
    tipo: 'pregunta',
    texto: '¿Dónde se recargan los extintores de la planta?',
    dias: 5,
    comentarios: [
      {
        clave: 'extintores-rosa',
        autor: 'rosa',
        texto: 'Se coordinan con mantenimiento; la próxima recarga es a fin de mes.',
        dias: 4,
      },
    ],
  },
  // CP-COM-15: oculta en una comunidad que Norma no modera.
  {
    clave: 'oculta-lima',
    comunidad: 'Planta Lima',
    autor: 'victor',
    tipo: 'pregunta',
    texto: 'Gano dinero fácil desde casa, pregúntame cómo.',
    dias: 3,
    reportes: [
      ['gloria', 'spam'],
      ['lucia', 'spam'],
      ['raul', 'spam'],
    ],
  },
  {
    clave: 'tablero',
    comunidad: 'Unidad Minera Sur',
    autor: 'juan',
    tipo: 'pregunta',
    texto: '¿Quién tiene la llave del tablero de bloqueo del nivel 2?',
    dias: 8,
    comentarios: [
      {
        clave: 'tablero-hugo',
        autor: 'hugo',
        texto: 'La tiene el supervisor de turno; firma el registro al pedirla.',
        dias: 8,
      },
      {
        clave: 'tablero-diana',
        autor: 'diana',
        texto: 'Gracias, a mí también me servía saberlo.',
        dias: 7,
      },
    ],
  },
  {
    clave: 'andamios',
    comunidad: 'Trabajos en altura',
    autor: null,
    tipo: 'pregunta',
    texto: '¿La evaluación final de altura incluye preguntas sobre andamios?',
    dias: 10,
  },
  {
    clave: 'brigada',
    comunidad: 'Brigada de emergencias',
    autor: 'maria',
    tipo: 'anuncio',
    texto: 'Reunión de la brigada el jueves a las 16:00 en la sala de capacitación.',
    dias: 2,
  },
];

/** Segundo admin de FeSeguros (CP-LEA-07). */
export const CARLOS_ASEGURADORA: CuentaSemilla = {
  rol: 'admin_aseguradora',
  nro_documento: '70000004',
  nombres: 'Carlos',
  apellido_paterno: 'Mendoza',
  apellido_materno: 'León',
  email: 'carlos.mendoza@feseguros.test',
};

/** Empresa creada al convertir un lead (RN-LEA-04): sin admin todavía (P-156, #320). */
export const EMPRESA_CONVERTIDA = {
  razon_social: 'Transportes Cóndor S.A.C.',
  ruc: '20603456786',
  rubro: 'servicios',
} as const;

export interface NotaSemilla {
  autor: 'valeria' | 'carlos';
  texto: string;
  dias: number;
}

export interface LeadSemilla {
  empresa_nombre: string;
  ruc: string | null;
  contacto_nombre: string;
  cargo: string | null;
  email: string;
  celular: string;
  rango_trabajadores: '1_10' | '11_50' | '51_200' | '201_500' | 'mas_500';
  mensaje: string | null;
  estado: 'nuevo' | 'en_seguimiento' | 'convertido' | 'descartado';
  asesor: 'valeria' | 'carlos' | null;
  motivo_descarte: string | null;
  /** RN-LEA-02: el RUC es de una empresa cliente. */
  ya_es_cliente?: boolean;
  convertido?: boolean;
  utm: Record<string, string> | null;
  dias: number;
  notas: readonly NotaSemilla[];
}

/** 7 leads de FeSeguros: 3 nuevos, 2 en seguimiento, 1 convertido y 1 descartado (#262 F). */
export const LEADS: readonly LeadSemilla[] = [
  {
    empresa_nombre: 'Constructora Los Andes S.A.C.',
    ruc: '20601234565',
    contacto_nombre: 'Milagros Paredes',
    cargo: 'Jefa de SST',
    email: 'milagros.paredes@losandes.test',
    celular: '987650001',
    rango_trabajadores: '51_200',
    mensaje: 'Queremos capacitar a nuestras cuadrillas de obra.',
    estado: 'nuevo',
    asesor: null,
    motivo_descarte: null,
    utm: { utm_source: 'google', utm_medium: 'cpc', utm_campaign: 'sctr-2026' },
    dias: 1,
    notas: [],
  },
  {
    empresa_nombre: 'Agroexportadora Virú S.A.',
    ruc: null,
    contacto_nombre: 'Jorge Salinas',
    cargo: 'Gerente de operaciones',
    email: 'jorge.salinas@viru.test',
    celular: '987650002',
    rango_trabajadores: '201_500',
    mensaje: null,
    estado: 'nuevo',
    asesor: null,
    motivo_descarte: null,
    utm: null,
    dias: 2,
    notas: [],
  },
  {
    // CP-LEA-04: el RUC es el de Empresa Andina, que ya es cliente.
    empresa_nombre: 'Empresa Andina S.A.C.',
    ruc: '20512345671',
    contacto_nombre: 'Rocío Gamarra',
    cargo: 'Asistente de RR. HH.',
    email: 'rocio.gamarra@andina.test',
    celular: '987650003',
    rango_trabajadores: '11_50',
    mensaje: 'Queremos sumar a los trabajadores de una sede nueva.',
    estado: 'nuevo',
    asesor: null,
    motivo_descarte: null,
    ya_es_cliente: true,
    utm: { utm_source: 'portal' },
    dias: 3,
    notas: [],
  },
  {
    empresa_nombre: 'Minera Huaylas S.A.',
    ruc: '20602345671',
    contacto_nombre: 'Ricardo Ayala',
    cargo: 'Superintendente de seguridad',
    email: 'ricardo.ayala@huaylas.test',
    celular: '987650004',
    rango_trabajadores: 'mas_500',
    mensaje: 'Tenemos 3 unidades mineras y contratistas.',
    estado: 'en_seguimiento',
    asesor: 'valeria',
    motivo_descarte: null,
    utm: { utm_source: 'linkedin' },
    dias: 9,
    notas: [
      {
        autor: 'valeria',
        texto: 'Llamé al contacto; pide una demo para el comité de SST.',
        dias: 8,
      },
      { autor: 'valeria', texto: 'Demo agendada para el jueves a las 10:00.', dias: 6 },
    ],
  },
  {
    empresa_nombre: 'Pesquera Pacífico Sur S.A.C.',
    ruc: '20604567891',
    contacto_nombre: 'Lorena Castillo',
    cargo: null,
    email: 'lorena.castillo@pacificosur.test',
    celular: '987650005',
    rango_trabajadores: '51_200',
    mensaje: null,
    estado: 'en_seguimiento',
    asesor: 'carlos',
    motivo_descarte: null,
    utm: null,
    dias: 12,
    notas: [{ autor: 'carlos', texto: 'Envié la propuesta por correo.', dias: 10 }],
  },
  {
    empresa_nombre: 'Transportes Cóndor S.A.C.',
    ruc: '20603456786',
    contacto_nombre: 'Héctor Villanueva',
    cargo: 'Jefe de flota',
    email: 'hector.villanueva@condor.test',
    celular: '987650006',
    rango_trabajadores: '11_50',
    mensaje: 'Necesitamos certificar a los conductores.',
    estado: 'convertido',
    asesor: 'valeria',
    motivo_descarte: null,
    convertido: true,
    utm: { utm_source: 'google', utm_medium: 'organic' },
    dias: 20,
    notas: [{ autor: 'valeria', texto: 'Firmó la póliza; se dio de alta la empresa.', dias: 15 }],
  },
  {
    empresa_nombre: 'Bodega Don Lucho E.I.R.L.',
    ruc: null,
    contacto_nombre: 'Luciano Rojas',
    cargo: 'Dueño',
    email: 'luciano.rojas@donlucho.test',
    celular: '987650007',
    rango_trabajadores: '1_10',
    mensaje: '¿Tienen cursos para una bodega?',
    estado: 'descartado',
    asesor: 'carlos',
    motivo_descarte: 'Tiene 3 trabajadores y no realiza actividades de riesgo con SCTR.',
    utm: null,
    dias: 15,
    notas: [{ autor: 'carlos', texto: 'No califica para SCTR por ahora.', dias: 14 }],
  },
];

/** El mismo pie de las plantillas de las etapas 2 y 3. */
const PIE = 'Escuela de Prevención FeSeguros · Plataforma operada por NOVIT Learning';

/**
 * Plantillas de la etapa 4 (propuesta de #262; los textos los revisa NOVIT). La migración
 * 20261228000000_etapa_4_comunidad las inserta en todo ambiente con estos mismos textos
 * (migracion-etapa-4.test.ts los compara). Las de WhatsApp quedan inactivas hasta la aprobación de
 * Meta (#31, RN-NOT-04); el cambio de correo sale solo por correo (P-155, #319).
 */
export const PLANTILLAS_ETAPA_4: readonly PlantillaSemilla[] = [
  // RN-LEA-03 (HU-S03): aviso a los admin de la aseguradora.
  {
    clave: 'lead_nuevo',
    canal: 'correo',
    asunto: 'Nuevo lead: {{empresa}}',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'Llegó una solicitud nueva desde el formulario de {{portal}}.',
      'Empresa: {{empresa}}',
      'Contacto: {{contacto}} · {{celular}} · {{correo}}',
      'Trabajadores: {{rango}}',
      '',
      'Revísala en la bandeja de leads: {{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  // RN-LEA-02 (CP-LEA-04): el RUC es de una empresa cliente.
  {
    clave: 'lead_nuevo_cliente',
    canal: 'correo',
    asunto: 'Nuevo lead de un cliente: {{empresa}}',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'Llegó una solicitud nueva desde el formulario de {{portal}}. Esta empresa ya es cliente de la plataforma.',
      'Empresa: {{empresa}} (RUC {{ruc}})',
      'Contacto: {{contacto}} · {{celular}} · {{correo}}',
      'Trabajadores: {{rango}}',
      '',
      'Revísala en la bandeja de leads: {{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'lead_nuevo',
    canal: 'whatsapp',
    asunto: null,
    cuerpo:
      'Nuevo lead de {{empresa}} ({{rango}} trabajadores). Contacto: {{contacto}}. Revísalo en la bandeja de leads: {{enlace}}',
    activa: false,
  },
  {
    clave: 'lead_nuevo_cliente',
    canal: 'whatsapp',
    asunto: null,
    cuerpo:
      'Nuevo lead de {{empresa}}, que ya es cliente ({{rango}} trabajadores). Contacto: {{contacto}}. Revísalo en la bandeja de leads: {{enlace}}',
    activa: false,
  },
  // P-155 (#319, HU-T12): código al correo nuevo y aviso al anterior.
  {
    clave: 'correo_cambio_codigo',
    canal: 'correo',
    asunto: 'Confirma tu nuevo correo',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'Para confirmar este correo en tu cuenta de la Escuela de Prevención, ingresa el código {{codigo}}. Vence en {{minutos}} minutos.',
      '',
      'Si no pediste este cambio, ignora este correo.',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'correo_cambio_aviso',
    canal: 'correo',
    asunto: 'Cambiaste el correo de tu cuenta',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      'El correo de tu cuenta de la Escuela de Prevención cambió a {{correo_nuevo}} el {{fecha}}.',
      '',
      'Si no fuiste tú, comunícate con el administrador de tu empresa.',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
];

/**
 * HU-S01 (#90, P-160 #330): aviso a quien ya tenía contraseña en la empresa y recibe el rol
 * admin_empresa con «Nombrar admin». La migración 20261230100000_hu_s01_consola_clientes la inserta
 * con este mismo texto (migracion-hu-s01.test.ts). Solo por correo.
 */
export const PLANTILLAS_HU_S01: readonly PlantillaSemilla[] = [
  {
    clave: 'admin_nombrado',
    canal: 'correo',
    asunto: 'Ahora eres admin de {{empresa}}',
    cuerpo: [
      'Hola, {{nombre}}:',
      '',
      'Te nombraron admin de {{empresa}} en la Escuela de Prevención.',
      'Ingresa con tu contraseña de siempre para ver el panel de tu empresa:',
      '{{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
];

/**
 * T-79 (#434; P-178 #433, P-180 #443): recordatorio manual del admin (RN-NOT-07), mensaje fijo del
 * catálogo en correo y WhatsApp. La de WhatsApp queda inactiva y sin meta_template hasta que Meta la
 * apruebe (RN-NOT-04): mientras tanto sale por correo (RN-NOT-01, P-105 #203). La migración
 * 20261231000000_t79_recordatorios la inserta con este mismo texto (migracion-t79.test.ts).
 */
export const PLANTILLAS_T79: readonly PlantillaSemilla[] = [
  {
    clave: 'recordatorio_manual',
    canal: 'correo',
    asunto: '{{empresa}} te recuerda completar tus cursos',
    cuerpo: [
      'Hola, {{nombre}}.',
      '',
      '{{empresa}} te recuerda que tienes cursos pendientes en la Escuela de Prevención. Continúa aquí: {{enlace}}',
      '',
      PIE,
    ].join('\n'),
    activa: true,
  },
  {
    clave: 'recordatorio_manual',
    canal: 'whatsapp',
    asunto: null,
    cuerpo:
      'Hola, {{nombre}}. {{empresa}} te recuerda que tienes cursos pendientes en la Escuela de Prevención. Continúa aquí: {{enlace}}',
    activa: false,
  },
];

const NUEVAS: readonly PlantillaSemilla[] = CATALOGO_CORREOS.filter((p) => p.nueva).map((p) => ({
  clave: p.clave,
  canal: 'correo',
  asunto: p.asunto,
  cuerpo: [
    ...(p.saludo ? ['Hola, {{nombre}}.'] : []),
    p.mensaje,
    ...(p.boton === null ? [] : [`${p.boton}: {{enlace}}`]),
    PIE,
  ].join('\n\n'),
  activa: true,
}));

const CLAVES_T170 = new Set(['supervisor_practicas', 'empresa_practicas']);

/**
 * T-135 (#562): los 20 correos nuevos del catálogo (CATALOGO_CORREOS de @novit/reglas), solo de canal
 * correo. El correo se arma con el catálogo y el ajuste de NOVIT (RN-NOT-08); esta fila da la clave de
 * envio_mensaje y un texto de respaldo. La migración 20270102000000_t135_plantillas_correo las inserta
 * con este mismo texto (migracion-t135.test.ts).
 */
export const PLANTILLAS_T135 = NUEVAS.filter(
  (p) =>
    p.clave !== 'importacion_fallida' &&
    p.clave !== 'repaso_disponible' &&
    !CLAVES_T170.has(p.clave),
);

/** T-143 (#575): migración 20270103000000_t143_importacion_fallida, con este mismo texto. */
export const PLANTILLAS_T143 = NUEVAS.filter((p) => p.clave === 'importacion_fallida');

/** T-160 (#601): migración 20270104000000_t160_repasos, con este mismo texto. */
export const PLANTILLAS_T160 = NUEVAS.filter((p) => p.clave === 'repaso_disponible');

/** T-170 (#621): migración 20270105000000_t170_practicas, con este mismo texto. */
export const PLANTILLAS_T170 = NUEVAS.filter((p) => CLAVES_T170.has(p.clave));
