// Video de muestra de la lección de RCP (T-112, #519; voz, T-114 #522; animado, T-118 #527; pedido de NOVIT del 22/12/2026). Aditivo: crea el
// recurso y sus subtítulos y los pone en la lección «Video: Reanimación cardiopulmonar» del curso RCP.
// Lo usan la semilla base y `pnpm --filter @novit/db semilla:video-rcp`, para una base ya cargada.
// Si la lección ya tiene otro recurso (NOVIT la editó), no se toca. Los archivos están en
// `packages/db/muestras/`; sus créditos, en `apps/web/public/muestra/cursos/CREDITOS.md`.
import type { Prisma } from '../generado/client.js';
import { muestra, RECURSOS_MUESTRA } from './datos-etapa-1.js';
import { huellaLeccion } from './huella-leccion.js';

type Tx = Prisma.TransactionClient;

export const VIDEO_RCP = {
  s3_key: 'muestra/video-rcp-animado.mp4',
  nombre: muestra('Video de RCP en adultos'),
  mime: 'video/mp4',
  /** Tamaño real de `packages/db/muestras/video-rcp-animado.mp4`. */
  bytes: 2433010n,
  duracion_seg: 62,
} as const;

/** Video con fotos de T-112. La clave cambió: el almacenamiento no reemplaza un archivo ya subido. */
const CLAVE_VIDEO_CON_FOTOS = 'muestra/video-rcp.mp4';

export const SUBTITULO_RCP = {
  vtt_key: 'muestra/video-rcp-animado.es.vtt',
  transcripcion: muestra(
    '¡Un compañero se desploma! Cada minuto cuenta, y tú puedes salvarle la vida. Uno: asegura la zona. Hay un cable con corriente. ¡No lo toques! Pide que corten la energía, y acércate solo cuando sea seguro. Dos: comprueba. Toca sus hombros y háblale fuerte. Si no responde y no respira normal, o solo da bocanadas, actúa. Tres: pide ayuda. Llama al 106 o al 116, activa el altavoz y manda traer el desfibrilador. Cuatro: ubica tus manos. Talón de una mano en el centro del pecho, la otra encima, y brazos rectos. Cinco: comprime fuerte y rápido. Hunde de 5 a 6 cm, de 100 a 120 veces por minuto, y deja que el pecho vuelva a subir. Seis: usa el desfibrilador apenas llegue. Enciéndelo, pega los parches y sigue su voz. ¡Que nadie toque a la persona! Sigue comprimiendo hasta que llegue la ayuda. Recuerda: asegura, llama y comprime. ¡Tus manos salvan vidas! Video de muestra. No reemplaza la práctica con un instructor certificado. Voz generada por computadora.',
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
  const propias = [RECURSOS_MUESTRA.video.s3_key, CLAVE_VIDEO_CON_FOTOS, VIDEO_RCP.s3_key];
  if (actual === undefined || !propias.includes(actual)) return 'editada';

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
