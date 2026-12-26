// Rutas de los cursos que no están en el prototipo (T-166 #613). Se agregan a Empresa Andina, activas y
// sin asignar: asignarlas matricula y avisa a los trabajadores (RN-RUT-02), y eso lo decide NOVIT. Las
// rutas de `datos-catalogo.ts` no cambian.
import type { RutaCatalogoSemilla } from './datos-catalogo.js';
import { muestra } from './datos-etapa-1.js';

export const RUTAS_NUEVAS: readonly RutaCatalogoSemilla[] = [
  {
    id: '45800000-0000-4000-8000-000000000107',
    nombre: 'Trabajo seguro todos los días',
    descripcion: muestra(
      'Para todos los trabajadores de planta y obra: orden, manos, sol y calor, y cómo reportar un incidente.',
    ),
    cursos: ['ORDEN', 'MANOS', 'SOL', 'INCID'],
  },
  {
    id: '45800000-0000-4000-8000-000000000108',
    nombre: 'Tareas de alto riesgo',
    descripcion: muestra(
      'Para quienes participan en izajes, zanjas o trabajan cerca de montacargas. No habilita a operar equipos.',
    ),
    cursos: ['IPERC', 'IZAJE', 'EXCAV', 'MONTAC'],
  },
  {
    id: '45800000-0000-4000-8000-000000000109',
    nombre: 'Bienestar y respeto en el trabajo',
    descripcion: muestra(
      'Para todos: prevención del hostigamiento sexual, y cuidado del estrés y la salud mental.',
    ),
    cursos: ['HOSTIG', 'ESTRES'],
  },
  {
    id: '45800000-0000-4000-8000-000000000110',
    nombre: 'Líderes y comité de SST',
    descripcion: muestra(
      'Para jefes, supervisores y miembros del comité: funciones, IPERC, investigación y liderazgo.',
    ),
    cursos: ['COMITE', 'IPERC', 'INCID', 'LIDER'],
  },
];
