// Videos de muestra de los cursos (RCP: T-112 #519, T-114 #522 y T-118 #527; los otros seis: T-121 #532;
// pedidos de NOVIT del 22/12/2026). Aditivo: crea cada recurso y sus subtítulos y los pone en su lección.
// Lo usan la semilla base y `pnpm --filter @novit/db semilla:videos`, para una base ya cargada.
// Si la lección ya tiene otro recurso (NOVIT la editó), no se toca. Los archivos están en
// `apps/web/public/muestra/videos/`; sus créditos, en `apps/web/public/muestra/cursos/CREDITOS.md`.
import type { Prisma } from '../generado/client.js';
import { RECURSOS_MUESTRA } from './datos-etapa-1.js';
import { VIDEOS, type VideoSemilla } from './datos-videos.js';
import { huellaLeccion } from './huella-leccion.js';

type Tx = Prisma.TransactionClient;

export type AccionVideo = 'puesto' | 'creada' | 'al_dia' | 'editada' | 'con_avance' | 'sin_leccion';

export interface ResultadoVideo {
  video: VideoSemilla;
  accion: AccionVideo;
  /** El video también quedó como presentación del curso (RN-CUR-11, T-122 #536). */
  presentacion: boolean;
}

export async function cargarVideos(
  tx: Tx,
  videos: readonly VideoSemilla[] = VIDEOS,
): Promise<ResultadoVideo[]> {
  const resultado: ResultadoVideo[] = [];
  for (const video of videos) {
    const accion = await cargarVideo(tx, video);
    resultado.push({ video, accion, presentacion: await ponerPresentacion(tx, video) });
  }
  return resultado;
}

/**
 * Presentación del curso (RN-CUR-11, T-122 #536): el video se ve al entrar, sin buscar su lección. Solo
 * si el curso no tiene otra y el video ya está cargado. No cambia la versión: no es contenido.
 */
async function ponerPresentacion(tx: Tx, video: VideoSemilla): Promise<boolean> {
  const recurso = await tx.recurso.findUnique({
    where: { s3_key: video.s3_key },
    select: { id: true },
  });
  if (recurso === null) return false;
  const { count } = await tx.curso.updateMany({
    where: {
      codigo: video.curso,
      empresa_id: null,
      eliminado_en: null,
      video_presentacion_recurso_id: null,
    },
    data: { video_presentacion_recurso_id: recurso.id },
  });
  return count > 0;
}

async function cargarVideo(tx: Tx, video: VideoSemilla): Promise<AccionVideo> {
  const curso = await tx.curso.findFirst({
    where: { codigo: video.curso, empresa_id: null, eliminado_en: null },
    select: { id: true },
  });
  if (curso === null) return 'sin_leccion';
  const leccion = await tx.leccion.findFirst({
    where: { titulo: video.leccion, tipo: 'video', modulo: { curso_id: curso.id } },
    include: { recurso: { select: { s3_key: true } } },
  });
  if (leccion === null) {
    return video.crearLeccion === true ? crearLeccion(tx, curso.id, video) : 'sin_leccion';
  }

  const actual = leccion.recurso?.s3_key;
  const propias = [RECURSOS_MUESTRA.video.s3_key, video.s3_key, ...(video.reemplaza ?? [])];
  if (actual === undefined || !propias.includes(actual)) return 'editada';
  const recurso_id = await guardarRecurso(tx, video);
  if (actual === video.s3_key) return 'al_dia';
  await tx.leccion.update({
    where: { id: leccion.id },
    data: { recurso_id, hash_contenido: huella(video, leccion) },
  });
  return 'puesto';
}

/**
 * El curso no trae lección de video: se agrega al final de su primer módulo. Como en la consola
 * (RN-CUR-05), sube la versión del curso y la de sus matrículas no iniciadas. Si alguien ya tiene
 * avance no se toca nada: esa lección se agrega desde la consola, que recalcula los avances.
 */
async function crearLeccion(tx: Tx, curso_id: string, video: VideoSemilla): Promise<AccionVideo> {
  const conAvance = await tx.matricula.count({
    where: { curso_id, OR: [{ estado: { not: 'no_iniciado' } }, { avance_pct: { gt: 0 } }] },
  });
  if (conAvance > 0) return 'con_avance';
  const modulo = await tx.modulo.findFirst({
    where: { curso_id },
    orderBy: { orden: 'asc' },
    select: { id: true, _count: { select: { lecciones: true } } },
  });
  if (modulo === null) return 'sin_leccion';

  const datos = {
    titulo: video.leccion,
    tipo: 'video',
    duracion_min: 1,
    contenido_texto: null,
    url: null,
    permite_offline: true,
  } as const;
  await tx.leccion.create({
    data: {
      ...datos,
      modulo_id: modulo.id,
      orden: modulo._count.lecciones + 1,
      recurso_id: await guardarRecurso(tx, video),
      hash_contenido: huella(video, datos),
    },
  });
  const { version } = await tx.curso.update({
    where: { id: curso_id },
    data: { version: { increment: 1 }, duracion_min: { increment: datos.duracion_min } },
    select: { version: true },
  });
  await tx.matricula.updateMany({ where: { curso_id }, data: { version_curso: version } });
  return 'creada';
}

async function guardarRecurso(tx: Tx, video: VideoSemilla): Promise<string> {
  const datos = {
    s3_key: video.s3_key,
    nombre: video.nombre,
    mime: 'video/mp4',
    bytes: video.bytes,
    duracion_seg: video.duracion_seg,
    empresa_id: null,
    tipo: 'video',
  } as const;
  const { id: recurso_id } = await tx.recurso.upsert({
    where: { s3_key: video.s3_key },
    create: datos,
    update: datos,
    select: { id: true },
  });
  const subtitulo = {
    vtt_key: video.vtt_key,
    transcripcion: video.transcripcion,
    recurso_id,
    idioma: 'es',
  } as const;
  const previo = await tx.subtitulo.findFirst({
    where: { recurso_id, idioma: 'es' },
    select: { id: true },
  });
  if (previo === null) await tx.subtitulo.create({ data: subtitulo });
  else await tx.subtitulo.update({ where: { id: previo.id }, data: subtitulo });
  return recurso_id;
}

function huella(
  video: VideoSemilla,
  l: Pick<
    Prisma.LeccionUncheckedCreateInput,
    'titulo' | 'tipo' | 'duracion_min' | 'contenido_texto' | 'url' | 'permite_offline'
  >,
): string {
  return huellaLeccion({
    titulo: l.titulo,
    tipo: l.tipo,
    duracion_min: l.duracion_min,
    contenido_texto: l.contenido_texto,
    url: l.url,
    permite_offline: l.permite_offline,
    recurso: video.s3_key,
  });
}
