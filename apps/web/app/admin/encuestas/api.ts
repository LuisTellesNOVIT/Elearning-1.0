/**
 * Cliente de Encuestas (HU-A11, #82; 07-api-rest.md §10): configuración de la encuesta y sus
 * categorías (RN-ENC-01 a RN-ENC-04), resultados (RN-ENC-09 a RN-ENC-11) y el informe PDF
 * (RN-REP-01), que se consulta con GET /exportaciones/{id} como el reporte de avance (P-101 #199).
 */
import { ErrorApi, pedir } from '../usuarios/api';

export { ErrorApi };

export type TipoRespuesta = 'estrellas' | 'caritas' | 'nps';
export type Disparador = 'al_terminar_curso' | 'al_aprobar_examen' | 'al_emitir_certificado';
export type CanalEncuesta = 'correo' | 'whatsapp';
export type DiasRecordatorio = 2 | 3 | 5 | null;

export interface Nps {
  nps: number | null;
  promotores: number;
  pasivos: number;
  detractores: number;
  total: number;
  pct_promotores: number | null;
  pct_pasivos: number | null;
  pct_detractores: number | null;
}

export interface CategoriaResultado {
  categoria_id: string;
  nombre: string;
  promedio: number | null;
  preguntas: number;
  respuestas: number;
  porcentaje: number | null;
}

export interface CursoResultado {
  curso_id: string;
  titulo: string;
  respuestas: number;
  puntaje: number;
}

export interface Comentario {
  texto: string;
  autor: string;
  curso: string;
  puntaje: number | null;
  respondido_en: string;
}

export interface Resultados {
  empresa: { id: string; razon_social: string } | null;
  periodo: { desde: string | null; hasta: string | null };
  envios: number;
  respondidas: number;
  tasa_respuesta: number | null;
  nps: Nps;
  satisfaccion: number | null;
  categorias: CategoriaResultado[];
  cursos: CursoResultado[];
  comentarios_total: number;
  /** null para el admin de aseguradora (decisión #58). */
  comentarios: Comentario[] | null;
  whatsapp: { texto: string; url: string };
}

export interface PreguntaEncuesta {
  id: string;
  texto: string;
  tipo_respuesta: TipoRespuesta;
  categoria_id: string;
  categoria: string;
  orden: number;
}

export interface Encuesta {
  id: string;
  empresa_id: string;
  nombre: string;
  activa: boolean;
  version: number;
  tiene_respuestas: boolean;
  disparadores: Disparador[];
  canales: CanalEncuesta[];
  recordatorio_dias: DiasRecordatorio;
  vigencia_enlace_dias: number;
  preguntas: PreguntaEncuesta[];
  version_nueva?: boolean;
}

export interface GuardarEncuesta {
  activa: boolean;
  disparadores: Disparador[];
  canales: CanalEncuesta[];
  recordatorio_dias: DiasRecordatorio;
  preguntas: { texto: string; tipo_respuesta: TipoRespuesta; categoria_id: string | null }[];
}

export interface Categoria {
  id: string;
  nombre: string;
  orden: number;
  preguntas: number;
  en_uso: boolean;
}

export interface ExportacionInforme {
  id: string;
  tipo: string;
  estado: 'pendiente' | 'procesando' | 'lista' | 'fallida';
  url: string | null;
  archivo: string | null;
}

/** La consola de clientes manda la empresa (T-70 #411); null en el portal admin. */
export const obtenerResultados = (empresaId: string | null = null) =>
  pedir<Resultados>(
    empresaId === null
      ? '/encuestas/resultados'
      : `/encuestas/resultados?empresa_id=${encodeURIComponent(empresaId)}`,
  );

export const obtenerEncuesta = () => pedir<Encuesta>('/encuestas/actual');

export const guardarEncuesta = (d: GuardarEncuesta) =>
  pedir<Encuesta>('/encuestas/actual', { method: 'PUT', body: JSON.stringify(d) });

export const listarCategorias = () => pedir<{ datos: Categoria[] }>('/encuestas/categorias');

export const crearCategoria = (nombre: string) =>
  pedir<Categoria>('/encuestas/categorias', { method: 'POST', body: JSON.stringify({ nombre }) });

export const renombrarCategoria = (id: string, nombre: string) =>
  pedir<Categoria>(`/encuestas/categorias/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ nombre }),
  });

export const eliminarCategoria = (id: string) =>
  pedir<undefined>(`/encuestas/categorias/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const pedirInforme = (empresaId: string | null = null) =>
  pedir<ExportacionInforme>('/encuestas/informe', {
    method: 'POST',
    body: JSON.stringify(empresaId === null ? {} : { empresa_id: empresaId }),
  });

export const obtenerExportacion = (id: string) =>
  pedir<ExportacionInforme>(`/exportaciones/${encodeURIComponent(id)}`);

/** RN-ENC-01: límites del texto de la pregunta. */
export const TEXTO_MIN = 10;
export const TEXTO_MAX = 200;
/** RN-ENC-03: la UI avisa a partir de 7 preguntas. */
export const RECOMENDADAS = 6;

export const MENSAJES = {
  sinCategoria: 'Elige la categoría de evaluación de la pregunta.',
  texto: 'La pregunta debe tener de 10 a 200 caracteres.',
} as const;

export const DISPARADORES: readonly { clave: Disparador; etiqueta: string }[] = [
  { clave: 'al_terminar_curso', etiqueta: 'Al terminar el curso' },
  { clave: 'al_aprobar_examen', etiqueta: 'Al aprobar el examen' },
  { clave: 'al_emitir_certificado', etiqueta: 'Al emitir el certificado' },
];

export const TIPOS: readonly {
  clave: TipoRespuesta;
  icono: string;
  titulo: string;
  detalle: string;
  escala: string;
}[] = [
  {
    clave: 'estrellas',
    icono: '⭐',
    titulo: 'Estrellas',
    detalle: '1 a 5',
    escala: 'Estrellas 1-5',
  },
  {
    clave: 'caritas',
    icono: '😀',
    titulo: 'Caritas',
    detalle: 'Mal · Regular · Bien',
    escala: 'Caritas 😞😐😀',
  },
  {
    clave: 'nps',
    icono: '🔟',
    titulo: '0 a 10',
    detalle: '¿Lo recomendarías?',
    escala: 'NPS 0-10',
  },
];

/** Ideas para agregar con un clic (prototipo). */
export const IDEAS: readonly { categoria: string; texto: string; tipo: TipoRespuesta }[] = [
  {
    categoria: 'Aplicación en el trabajo',
    texto: '¿Te sientes más seguro haciendo tu trabajo después de este curso?',
    tipo: 'estrellas',
  },
  { categoria: 'Contenido', texto: '¿La duración del curso fue adecuada?', tipo: 'caritas' },
  {
    categoria: 'Contenido',
    texto: '¿Los ejemplos se parecen a lo que ves en tu obra o planta?',
    tipo: 'estrellas',
  },
  { categoria: 'Contenido', texto: '¿El examen final fue claro?', tipo: 'caritas' },
];

/** «4» → «4.0 / 5». */
export const sobreCinco = (n: number | null): string =>
  n === null ? 'Sin respuestas' : `${n.toFixed(1)} / 5`;

/** NPS con signo: +30, −10, 0. */
export function textoNps(n: number | null): string {
  if (n === null) return '—';
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}

export function etiquetaNps(n: number | null): string {
  if (n === null) return 'Sin respuestas';
  if (n >= 50) return 'Excelente';
  if (n >= 0) return 'Bueno';
  return 'Por mejorar';
}

/** «4.5» → «★★★★★» redondeado a la estrella más cercana. */
export function estrellas(n: number | null): string {
  const llenas = n === null ? 0 : Math.max(0, Math.min(5, Math.round(n)));
  return '★'.repeat(llenas) + '☆'.repeat(5 - llenas);
}

export const NUMERO = new Intl.NumberFormat('es-PE');
