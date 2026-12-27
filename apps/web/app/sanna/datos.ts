/**
 * Textos de la landing de SANNA (T-173): los 20 cursos del plan aprobado por NOVIT el 27/12/2026.
 * Aquí no van cifras, coberturas, sedes ni precios de SANNA: no los tenemos confirmados.
 */
export type Tema = 'corazon' | 'hijos' | 'mente' | 'mayor' | 'deteccion';

export interface CursoSanna {
  codigo: string;
  titulo: string;
  resumen: string;
  tema: Tema;
  /** Con video, lecciones, caso y evaluación; los demás se muestran como «Próximamente». */
  disponible: boolean;
}

export const TEMAS: readonly {
  clave: Tema;
  etiqueta: string;
  titulo: string;
  texto: string;
}[] = [
  {
    clave: 'corazon',
    etiqueta: 'Mi corazón',
    titulo: 'Un corazón que te acompañe por mucho tiempo',
    texto:
      'Aprende a medirte la presión en casa, a comer mejor sin dejar tu sazón y a reconocer las señales que no pueden esperar.',
  },
  {
    clave: 'hijos',
    etiqueta: 'A mis hijos',
    titulo: 'Desde el embarazo hasta sus primeros años',
    texto:
      'Alimentos con hierro, vacunas al día y qué hacer ante una fiebre o un golpe. Para mamás, papás y cuidadores.',
  },
  {
    clave: 'mente',
    etiqueta: 'Mi mente',
    titulo: 'Pedir ayuda también es cuidarte',
    texto:
      'Reconoce cómo te sientes, acompaña a alguien cercano y mejora tu descanso con pasos pequeños.',
  },
  {
    clave: 'mayor',
    etiqueta: 'A mis padres y abuelos',
    titulo: 'Activos, seguros y acompañados',
    texto:
      'Una casa sin tropiezos, medicinas en orden y cuidados sencillos para quienes antes te cuidaron a ti.',
  },
  {
    clave: 'deteccion',
    etiqueta: 'Adelantarme a tiempo',
    titulo: 'Llega con tus preguntas listas',
    texto:
      'Conoce qué controles conversar con tu médico según tu edad y cómo prepararte para cada uno.',
  },
];

const curso = (
  codigo: string,
  titulo: string,
  resumen: string,
  tema: Tema,
  disponible = false,
): CursoSanna => ({ codigo, titulo, resumen, tema, disponible });

export const CURSOS: readonly CursoSanna[] = [
  curso(
    'PRESIO',
    'Presión alta: mídela y contrólala',
    'Mídete bien en casa y entiende los números.',
    'corazon',
    true,
  ),
  curso(
    'DIABET',
    'Diabetes: prevenir y vivir bien',
    'Señales, alimentación, controles y cuidado de los pies.',
    'corazon',
    true,
  ),
  curso(
    'INFART',
    'Infarto y derrame cerebral: actúa a tiempo',
    'Reconoce las señales y pide ayuda sin perder minutos.',
    'corazon',
    true,
  ),
  curso(
    'CHEQ',
    'Tu chequeo preventivo según tu edad',
    'Qué controles preguntar en cada etapa y cómo prepararte.',
    'deteccion',
    true,
  ),
  curso(
    'ANEMIA',
    'Niños sin anemia',
    'Alimentos con hierro, suplementos y controles.',
    'hijos',
    true,
  ),
  curso(
    'ANIMO',
    'Ansiedad, estrés y depresión: pedir ayuda',
    'Reconoce señales, apoya a otros y busca atención.',
    'mente',
    true,
  ),
  curso(
    'COMER',
    'Comer bien y cuidar tu peso',
    'Un plato saludable con comida peruana.',
    'corazon',
  ),
  curso(
    'MAMA',
    'Cáncer de mama: detectarlo a tiempo',
    'Señales de alerta, mamografía y a quién acudir.',
    'deteccion',
  ),
  curso(
    'VPH',
    'Cáncer de cuello uterino y VPH',
    'Vacuna, prueba y qué hacer con el resultado.',
    'deteccion',
  ),
  curso(
    'PROEST',
    'Próstata y estómago: conversa con tu médico',
    'Factores de riesgo y señales que no deben esperar.',
    'deteccion',
  ),
  curso(
    'PIEL',
    'Protege tu piel del sol',
    'Protección diaria y cómo revisar los lunares.',
    'deteccion',
  ),
  curso('EMBARA', 'Embarazo saludable', 'Controles, señales de peligro y plan de parto.', 'hijos'),
  curso(
    'LACTAN',
    'Lactancia y primeros meses',
    'Técnica, dificultades frecuentes y vuelta al trabajo.',
    'hijos',
  ),
  curso(
    'VACUNA',
    'Vacunas al día en toda la familia',
    'Calendario, dudas comunes y vacunas de adultos.',
    'hijos',
  ),
  curso(
    'NINOS',
    'Emergencias en niños',
    'Fiebre, atragantamiento, golpes e intoxicaciones en casa.',
    'hijos',
  ),
  curso(
    'DIENTE',
    'Dientes sanos desde pequeños',
    'Cepillado, azúcar y visitas al dentista.',
    'hijos',
  ),
  curso('DORMIR', 'Dormir bien', 'Hábitos que ayudan y cuándo consultar.', 'mente'),
  curso(
    'MAYOR',
    'Adulto mayor activo y sin caídas',
    'Casa segura, equilibrio y apoyo del cuidador.',
    'mayor',
  ),
  curso(
    'MEDIC',
    'Medicinas y antibióticos sin riesgos',
    'Por qué no automedicarse y cómo guardar las medicinas.',
    'mayor',
  ),
  curso(
    'DENGUE',
    'Dengue: casa sin zancudos',
    'Elimina criaderos y reconoce las señales de alarma.',
    'mayor',
  ),
];

export const PASOS = [
  [
    'Ingresa con tu DNI',
    'Usa el PIN que creaste al activar tu cuenta. No tienes que instalar nada.',
  ],
  [
    'Aprende a tu ritmo',
    'Videos y lecciones cortas, desde el celular o la computadora. Tu avance se guarda solo.',
  ],
  [
    'Lleva lo aprendido a casa',
    'Al aprobar la evaluación recibes un certificado con QR y ves el avance de tu familia.',
  ],
] as const;

export const PREGUNTAS = [
  [
    '¿Quién puede ingresar?',
    'Los afiliados que ya tienen una cuenta en la Escuela de Salud. Cada adulto de la familia usa su propia cuenta.',
  ],
  [
    '¿Mis hijos necesitan una cuenta?',
    'No. Los cursos sobre niños los llevan mamá, papá o la persona que los cuida.',
  ],
  [
    '¿Los cursos reemplazan una consulta médica?',
    'No. Te ayudan a entender, a preguntar mejor y a saber cuándo buscar atención. El diagnóstico y el tratamiento los define tu médico. Ante una emergencia, busca atención de inmediato.',
  ],
  [
    '¿La plataforma guarda mis datos de salud?',
    'No. Solo guarda tus cursos, tu avance y tus certificados. No te pide diagnósticos ni resultados médicos.',
  ],
  [
    '¿Qué significa «Próximamente»?',
    'Que ese curso está anunciado y todavía no se puede llevar. Lo verás en el catálogo con esa etiqueta.',
  ],
] as const;
