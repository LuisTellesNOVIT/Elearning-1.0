// Video de muestra de la lección de RCP (T-112, #519; voz, T-114 #522; pedido de NOVIT del 22/12/2026). Aditivo: crea el
// recurso y sus subtítulos y los pone en la lección «Video: Reanimación cardiopulmonar» del curso RCP.
// Lo usan la semilla base y `pnpm --filter @novit/db semilla:video-rcp`, para una base ya cargada.
// Si la lección ya tiene otro recurso (NOVIT la editó), no se toca. Los archivos están en
// `packages/db/muestras/`; las fotos y su licencia, en `apps/web/public/muestra/cursos/CREDITOS.md`.
import type { Prisma } from '../generado/client.js';
import { muestra, RECURSOS_MUESTRA } from './datos-etapa-1.js';
import { huellaLeccion } from './huella-leccion.js';

type Tx = Prisma.TransactionClient;

export const VIDEO_RCP = {
  s3_key: 'muestra/video-rcp.mp4',
  nombre: muestra('Video de RCP en adultos'),
  mime: 'video/mp4',
  /** Tamaño real de `packages/db/muestras/video-rcp.mp4`. */
  bytes: 2616386n,
  duracion_seg: 74,
} as const;

export const SUBTITULO_RCP = {
  vtt_key: 'muestra/video-rcp.es.vtt',
  transcripcion: muestra(
    'Reanimación cardiopulmonar en adultos: qué hacer mientras llega la ayuda médica. Primero, tu seguridad. Mira antes de acercarte: ¿hay electricidad, tránsito, riesgo de caídas o gases? ¿Responde? ¿Respira? Tócale los hombros y háblale fuerte. Si no responde y no respira con normalidad, ¡actúa ya! Pide ayuda. Llama al 106 o al 116 y activa el altavoz. Pide que traigan un desfibrilador. Coloca el talón de una mano en el centro del pecho y la otra encima. Brazos rectos, hombros sobre las manos. Comprime fuerte y rápido: hunde de 5 a 6 cm, de 100 a 120 veces por minuto. Sigue este ritmo, y deja que el pecho vuelva a subir cada vez. Si sabes dar ventilaciones, haz 30 compresiones y 2 ventilaciones. Si no sabes, comprime sin parar hasta que llegue la ayuda. Usa el desfibrilador apenas llegue. Enciéndelo y sigue sus indicaciones. Nadie toca a la persona durante la descarga. ¡No te detengas! Continúa hasta que llegue la ayuda, la persona reaccione o ya no puedas seguir. Video de muestra. No reemplaza la práctica con un instructor certificado. Voz generada por computadora.',
  ),
} as const;

export const LECCION_RCP = {
  curso: 'RCP',
  titulo: muestra('Video: Reanimación cardiopulmonar'),
} as const;

export type AccionVideoRcp = 'puesto' | 'al_dia' | 'editada' | 'sin_leccion';

export async function cargarVideoRcp(tx: Tx): Promise<AccionVideoRcp> {
  const leccion = await tx.leccion.findFirst({
    where: {
      titulo: LECCION_RCP.titulo,
      tipo: 'video',
      modulo: { curso: { codigo: LECCION_RCP.curso, empresa_id: null, eliminado_en: null } },
    },
    include: { recurso: { select: { s3_key: true } } },
  });
  if (leccion === null) return 'sin_leccion';
  const actual = leccion.recurso?.s3_key;
  if (actual !== RECURSOS_MUESTRA.video.s3_key && actual !== VIDEO_RCP.s3_key) return 'editada';

  const datos = { ...VIDEO_RCP, empresa_id: null, tipo: 'video' } as const;
  const { id: recurso_id } = await tx.recurso.upsert({
    where: { s3_key: VIDEO_RCP.s3_key },
    create: datos,
    update: datos,
    select: { id: true },
  });
  const subtitulo = { ...SUBTITULO_RCP, recurso_id, idioma: 'es' } as const;
  const previo = await tx.subtitulo.findFirst({
    where: { recurso_id, idioma: 'es' },
    select: { id: true },
  });
  if (previo === null) await tx.subtitulo.create({ data: subtitulo });
  else await tx.subtitulo.update({ where: { id: previo.id }, data: subtitulo });
  if (actual === VIDEO_RCP.s3_key) return 'al_dia';

  await tx.leccion.update({
    where: { id: leccion.id },
    data: {
      recurso_id,
      hash_contenido: huellaLeccion({
        titulo: leccion.titulo,
        tipo: leccion.tipo,
        duracion_min: leccion.duracion_min,
        contenido_texto: leccion.contenido_texto,
        url: leccion.url,
        permite_offline: leccion.permite_offline,
        recurso: VIDEO_RCP.s3_key,
      }),
    },
  });
  return 'puesto';
}
