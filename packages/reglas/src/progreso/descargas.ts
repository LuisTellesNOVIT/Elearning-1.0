/**
 * Descargas para ver sin conexión (HU-T13 #86, RN-PRO-07; propuesta aprobada de P-118 #217).
 *
 * - Se descarga por curso: todas las lecciones con `permite_offline` de los tipos video (el MP4, no
 *   HLS), PDF, presentación y texto. SCORM y enlace no se descargan.
 * - La descarga vence a los 30 días o cuando la matrícula pasa a `vencido` o `cerrado`; también se
 *   borra al cerrar sesión.
 */

export type TipoLeccionDescarga =
  'video' | 'pdf' | 'presentacion' | 'texto' | 'scorm' | 'enlace' | 'sesion_vivo';

/** Tipos que se pueden guardar en el celular (P-118, punto 2). */
export const TIPOS_DESCARGABLES: readonly TipoLeccionDescarga[] = [
  'video',
  'pdf',
  'presentacion',
  'texto',
];

/** Días que dura una descarga (RN-PRO-07). */
export const VIGENCIA_DESCARGA_DIAS = 30;

/** Estados de la matrícula que borran la descarga (RN-PRO-07). */
export const ESTADOS_SIN_DESCARGA: readonly string[] = ['vencido', 'cerrado'];

export const MENSAJES_DESCARGA = {
  boton: '⬇ Descargar para ver offline',
  botonObligatorios: '⬇ Descargar obligatorios',
  obligatoriosListos: '✓ Tus cursos obligatorios están disponibles sin conexión.',
  disponible: '✓ Disponible sin conexión',
  sinEspacio: 'No hay espacio suficiente en tu celular para este curso.',
  necesitasConexion: 'Necesitas conexión',
  sinConexion: 'Estás sin conexión',
  fallo: 'No pudimos descargar el curso. Revisa tu conexión e inténtalo de nuevo.',
  vencida: 'La descarga venció. Descárgalo otra vez para verlo sin conexión.',
  avancePendiente:
    'Tienes avance sin sincronizar. Si cierras sesión sin conexión, ese avance se perderá. ¿Cerrar sesión de todos modos?',
} as const;

/** RN-PRO-07: la lección se puede descargar si la marcó el admin y su tipo se guarda en el celular. */
export function leccionDescargable(leccion: { tipo: string; permite_offline: boolean }): boolean {
  return (
    leccion.permite_offline && TIPOS_DESCARGABLES.includes(leccion.tipo as TipoLeccionDescarga)
  );
}

/** «3 de 5 lecciones disponibles sin conexión» (P-118, punto 2). */
export function textoLeccionesDisponibles(descargables: number, total: number): string {
  if (total === 1 && descargables === 1) return '1 de 1 lección disponible sin conexión';
  return `${descargables} de ${total} lecciones disponibles sin conexión`;
}

/**
 * «⬇ Descargar obligatorios» (T-85 #440; P-178 #433, punto 10): los cursos de Mis cursos que entran
 * en la descarga en secuencia. Son los obligatorios con lecciones descargables que aún no están en el
 * celular; no entran los vencidos (RN-PRO-07) ni los bloqueados por un prerrequisito, porque la API
 * no entrega sus lecciones (RN-RUT-04).
 */
export function cursosObligatoriosPorDescargar<
  T extends {
    obligatorio: boolean;
    estado: string;
    bloqueo: { bloqueado: boolean };
    curso: { id: string; lecciones_descargables: number };
  },
>(matriculas: readonly T[], descargados: readonly string[]): T[] {
  return matriculas.filter(
    (m) =>
      m.obligatorio &&
      m.curso.lecciones_descargables > 0 &&
      !m.bloqueo.bloqueado &&
      !ESTADOS_SIN_DESCARGA.includes(m.estado) &&
      !descargados.includes(m.curso.id),
  );
}

export type MotivoVencimiento = 'dias' | 'matricula' | null;

/**
 * RN-PRO-07: por qué se borra una descarga, o null si sigue vigente. `estadoMatricula` es null
 * cuando la matrícula ya no aparece en Mis cursos (las cerradas no se muestran, decisión #10).
 */
export function motivoVencimiento(
  descarga: { descargada_en: string | Date },
  estadoMatricula: string | null | undefined,
  ahora: Date = new Date(),
): MotivoVencimiento {
  const desde = new Date(descarga.descargada_en).getTime();
  if (Number.isNaN(desde)) return 'dias';
  if (ahora.getTime() - desde >= VIGENCIA_DESCARGA_DIAS * 86_400_000) return 'dias';
  if (estadoMatricula === null || ESTADOS_SIN_DESCARGA.includes(estadoMatricula ?? '')) {
    return 'matricula';
  }
  return null;
}

/** Tamaño legible para confirmar la descarga: «850 KB», «12.4 MB», «1.2 GB». */
export function tamanoLegible(bytes: number): string {
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;
  if (bytes >= gb) return `${(bytes / gb).toFixed(1)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / kb))} KB`;
}

/** P-118, punto 6: hay espacio si lo que queda libre alcanza para la descarga. */
export function hayEspacio(
  necesario: number,
  estimacion: { quota?: number; usage?: number } | null,
): boolean {
  if (estimacion?.quota === undefined) return true;
  return estimacion.quota - (estimacion.usage ?? 0) >= necesario;
}

/** «Última sincronización 9:38», en la hora de Lima (P-118, punto 4). */
export function textoUltimaSincronizacion(fecha: Date | string): string {
  const partes = new Intl.DateTimeFormat('es-PE', {
    timeZone: 'America/Lima',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(fecha));
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '0';
  return `Última sincronización ${Number(valor('hour'))}:${valor('minute')}`;
}
