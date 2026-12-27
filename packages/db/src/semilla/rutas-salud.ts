// Rutas de salud (T-174 #627): se crean en cada plan de salud, activas y sin asignar. Solo llevan cursos
// publicados (RN-RUT-01): los «Próximamente» se suman cuando se publiquen. Sin prerrequisitos: cada
// persona empieza por el tema que necesita y nadie queda bloqueado.
import { muestra } from './datos-etapa-1.js';

export interface RutaSalud {
  nombre: string;
  descripcion: string;
  cursos: readonly string[];
  /** Cursos anunciados que completan la ruta al publicarse. */
  proximos: readonly string[];
}

export const RUTAS_SALUD: readonly RutaSalud[] = [
  {
    nombre: 'Corazón sano',
    descripcion: muestra('Presión, azúcar y señales de alerta: lo que más protege tu corazón.'),
    cursos: ['PRESIO', 'DIABET', 'INFART'],
    proximos: ['COMER'],
  },
  {
    nombre: 'Mamá y bebé',
    descripcion: muestra('Del embarazo a los primeros años: comida, controles y cuidados.'),
    cursos: ['ANEMIA'],
    proximos: ['EMBARA', 'LACTAN', 'VACUNA', 'NINOS', 'DIENTE'],
  },
  {
    nombre: 'Detección temprana',
    descripcion: muestra('Qué controles conversar con tu médico, según tu edad y tu familia.'),
    cursos: ['CHEQ'],
    proximos: ['MAMA', 'VPH', 'PROEST', 'PIEL'],
  },
  {
    nombre: 'Mente y descanso',
    descripcion: muestra('Cuida tu ánimo, duerme mejor y aprende a acompañar a quien lo necesita.'),
    cursos: ['ANIMO'],
    proximos: ['DORMIR'],
  },
  {
    // Sus tres cursos propios están anunciados: mientras tanto lleva los que más sirven a esa edad.
    nombre: 'Adulto mayor',
    descripcion: muestra('Para seguir activo: tu presión, tus controles y tus medicinas en orden.'),
    cursos: ['PRESIO', 'CHEQ'],
    proximos: ['MAYOR', 'MEDIC', 'DENGUE'],
  },
];
