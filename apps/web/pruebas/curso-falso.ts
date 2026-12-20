/**
 * Datos de prueba del detalle del curso y de su comunidad (T-74 #419): los usan las pruebas de
 * componentes del curso y del reproductor.
 */
import type { Comunidad } from '../lib/comunidades';
import type { CursoDetalle } from '../lib/cursos';

export const CURSO = '00000000-0000-4000-8000-0000000000c1';
export const OTRO_CURSO = '00000000-0000-4000-8000-0000000000c2';
export const COMUNIDAD = '00000000-0000-4000-8000-0000000000d1';

export const cursoDePrueba = (avance = 40, estado = 'en_curso'): CursoDetalle =>
  ({
    id: CURSO,
    codigo: 'SST-ALT',
    titulo: 'Trabajos en altura',
    descripcion: 'Arnés, líneas de vida y rescate.',
    portada_url: '/portada.png',
    duracion_min: 90,
    nivel: 'basico',
    obligatorio: true,
    alto_riesgo: true,
    estado: 'publicado',
    propio: false,
    categoria: { id: 'cat', nombre: 'Seguridad' },
    modulos: [],
    mi_matricula: {
      id: 'mat',
      origen: 'empresa',
      estado,
      estado_visible: { codigo: 'en_curso', etiqueta: 'En curso' },
      avance_pct: avance,
      nota_final: null,
      nota_minima: 14,
      obligatorio: true,
      fecha_limite: null,
      puede_rendir_desde: null,
    },
    puede_inscribirse: false,
    bloqueo: { bloqueado: false, mensaje: null },
    continuar_leccion_id: null,
    puede_resenar: false,
    mi_resena: null,
  }) as unknown as CursoDetalle;

export const comunidadDePrueba = (cambios: Partial<Comunidad> = {}): Comunidad => ({
  id: COMUNIDAD,
  nombre: 'Trabajos en altura – Andina',
  descripcion: null,
  tipo: 'curso',
  sede: null,
  curso: { id: CURSO, titulo: 'Trabajos en altura' },
  abierta: false,
  estado: 'activa',
  archivada_en: null,
  miembros: 136,
  sin_responder: 3,
  soy_miembro: true,
  modero: false,
  moderadores: [],
  tipos_permitidos: ['pregunta'],
  ...cambios,
});
