// Los 14 cursos de salud «Próximamente» (T-174 #627): solo ficha y portada, con estado `anunciado`.
import { demostracion, type FichaSalud } from './comun.js';

type Anunciado = Pick<FichaSalud, 'codigo' | 'titulo' | 'categoria'> & {
  /** Orden en la lista aprobada: da el id fijo. */
  n: number;
  resumen: string;
  aprendizajes: readonly string[];
};

const LISTA: readonly Anunciado[] = [
  {
    n: 4,
    codigo: 'COMER',
    titulo: 'Comer bien y cuidar tu peso',
    categoria: 'Corazón sano',
    resumen: 'Platos peruanos ricos y equilibrados, sin dietas extremas ni culpas.',
    aprendizajes: [
      'Armar un plato equilibrado con comida de casa',
      'Leer los octógonos y elegir mejor en el mercado',
      'Hacer cambios pequeños que se puedan mantener',
    ],
  },
  {
    n: 6,
    codigo: 'MAMA',
    titulo: 'Cáncer de mama: detectarlo a tiempo',
    categoria: 'Detección temprana',
    resumen:
      'Conoce tu cuerpo, reconoce los cambios que se consultan y conversa sobre tu mamografía.',
    aprendizajes: [
      'Reconocer cambios en la mama que se consultan pronto',
      'Saber para qué sirve la mamografía y cómo prepararte',
      'Contarle a tu médico tu historia familiar',
    ],
  },
  {
    n: 7,
    codigo: 'VPH',
    titulo: 'Cáncer de cuello uterino y VPH',
    categoria: 'Detección temprana',
    resumen: 'La vacuna y el despistaje a tiempo previenen la mayoría de los casos.',
    aprendizajes: [
      'Entender qué es el virus del papiloma humano',
      'Saber quiénes se vacunan y para qué',
      'Preguntar por tu despistaje sin miedo ni vergüenza',
    ],
  },
  {
    n: 8,
    codigo: 'PROEST',
    titulo: 'Próstata y estómago: conversa con tu médico',
    categoria: 'Detección temprana',
    resumen: 'Dos temas que se evitan y que conviene conversar antes de tener molestias.',
    aprendizajes: [
      'Saber cuándo conversar sobre tu próstata',
      'Reconocer molestias del estómago que se consultan pronto',
      'Preguntar por los beneficios y los límites de cada examen',
    ],
  },
  {
    n: 9,
    codigo: 'PIEL',
    titulo: 'Protege tu piel del sol',
    categoria: 'Detección temprana',
    resumen: 'Cuida tu piel y la de tus hijos en la playa, la sierra y la ciudad.',
    aprendizajes: [
      'Protegerte del sol en la costa, la sierra y la selva',
      'Revisar tus lunares y notar los cambios',
      'Cuidar la piel de los niños desde pequeños',
    ],
  },
  {
    n: 11,
    codigo: 'EMBARA',
    titulo: 'Embarazo saludable',
    categoria: 'Mamá y bebé',
    resumen: 'Tus controles, tu alimentación y las señales que no esperan.',
    aprendizajes: [
      'Llevar al día los controles del embarazo',
      'Reconocer las señales de alarma y pedir ayuda',
      'Preparar el parto con tu familia',
    ],
  },
  {
    n: 12,
    codigo: 'LACTAN',
    titulo: 'Lactancia y primeros meses',
    categoria: 'Mamá y bebé',
    resumen: 'Apoyo para amamantar, cuidar al recién nacido y cuidarte tú también.',
    aprendizajes: [
      'Lograr una postura cómoda y un buen agarre',
      'Reconocer si tu bebé se alimenta bien',
      'Saber cuándo llevarlo de inmediato al médico',
    ],
  },
  {
    n: 13,
    codigo: 'VACUNA',
    titulo: 'Vacunas al día en toda la familia',
    categoria: 'Mamá y bebé',
    resumen: 'Qué revisar en cada carné, desde el recién nacido hasta los abuelos.',
    aprendizajes: [
      'Revisar el carné de vacunas de cada integrante',
      'Distinguir las molestias comunes de una reacción que se consulta',
      'Responder con datos a los mitos sobre las vacunas',
    ],
  },
  {
    n: 14,
    codigo: 'NINOS',
    titulo: 'Emergencias en niños',
    categoria: 'Mamá y bebé',
    resumen: 'Qué hacer ante un atoro, una fiebre alta, una caída o una intoxicación.',
    aprendizajes: [
      'Reconocer cuándo un niño necesita ayuda inmediata',
      'Actuar ante un atoro, una quemadura o una caída',
      'Dejar tu casa más segura para los niños',
    ],
  },
  {
    n: 15,
    codigo: 'DIENTE',
    titulo: 'Dientes sanos desde pequeños',
    categoria: 'Mamá y bebé',
    resumen: 'Del primer diente a la adolescencia: cepillado, comida y visitas al dentista.',
    aprendizajes: [
      'Limpiar la boca de tu hijo según su edad',
      'Elegir loncheras que cuidan sus dientes',
      'Saber cuándo es su primera visita al dentista',
    ],
  },
  {
    n: 17,
    codigo: 'DORMIR',
    titulo: 'Dormir bien',
    categoria: 'Mente y descanso',
    resumen: 'Ordena tus noches y reconoce cuándo un mal sueño necesita consulta.',
    aprendizajes: [
      'Preparar tu cuarto y tu rutina para dormir',
      'Cambiar los hábitos que te quitan el sueño',
      'Reconocer los ronquidos y el insomnio que se consultan',
    ],
  },
  {
    n: 18,
    codigo: 'DENGUE',
    titulo: 'Dengue: casa sin zancudos',
    categoria: 'Adulto mayor',
    resumen: 'Elimina los criaderos de tu casa y reconoce a tiempo las señales de alarma.',
    aprendizajes: [
      'Encontrar y eliminar los criaderos en tu casa',
      'Reconocer las señales de alarma del dengue',
      'Saber por qué no debes automedicarte',
    ],
  },
  {
    n: 19,
    codigo: 'MEDIC',
    titulo: 'Medicinas y antibióticos sin riesgos',
    categoria: 'Adulto mayor',
    resumen: 'Toma tus medicinas como te las indicaron y guárdalas sin peligro.',
    aprendizajes: [
      'Entender tu receta y hacer las preguntas correctas',
      'Saber por qué un antibiótico no cura una gripe',
      'Guardar y desechar las medicinas sin riesgo',
    ],
  },
  {
    n: 20,
    codigo: 'MAYOR',
    titulo: 'Adulto mayor activo y sin caídas',
    categoria: 'Adulto mayor',
    resumen: 'Fuerza, equilibrio y una casa segura para seguir haciendo lo que te gusta.',
    aprendizajes: [
      'Practicar ejercicios simples de fuerza y equilibrio',
      'Quitar de tu casa lo que provoca caídas',
      'Cuidar la memoria, la vista y el ánimo',
    ],
  },
];

export const CURSOS_ANUNCIADOS: readonly FichaSalud[] = LISTA.map(({ n, resumen, ...c }) => ({
  ...c,
  id: `46270000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  // Duración prevista, la misma que la de los cursos completos.
  duracion_min: 26,
  portada: `/muestra/cursos/${c.codigo.toLowerCase()}.jpg`,
  descripcion: demostracion(resumen),
}));
