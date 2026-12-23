// Videos nuevos de los cursos en 2 partes (T-127). `bytes` es el tamaño real de cada archivo de
// `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_PARTES = {
  SST: {
    curso: 'SST',
    leccion: muestra('Video: Derechos y reporte'),
    s3_key: 'muestra/video-derechos.mp4',
    vtt_key: 'muestra/video-derechos.es.vtt',
    nombre: muestra('Video de derechos y reporte'),
    bytes: 3136489n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Conocer tus derechos y reportar a tiempo puede evitar el próximo accidente. Uno: conoce tus derechos. Tu empresa te capacita, te da el equipo de protección sin costo y cuida tu salud con exámenes médicos. Dos: cumple tus deberes. Usa bien tu equipo, sigue los procedimientos y, si no entiendes una tarea, pregunta antes de empezar. Tres: conoce a tu comité. Lo forman la empresa y los trabajadores, y tú eliges a tus representantes con tu voto. Cuatro: ¿ocurrió un accidente? Asegura la zona y avisa de inmediato a la brigada o a tu supervisor. Cinco: reporta también los incidentes. Si alguien resbala y no se lastima, igual avisa: la próxima vez podría ser grave. Seis: da datos claros. Di el lugar, la hora, qué pasó y qué medidas se tomaron. Se buscan causas, no culpables. Recuerda: conoce, participa y reporta. ¡Tu aviso puede salvar una vida! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  EPP: {
    curso: 'EPP',
    leccion: muestra('Video: Revisa y cuida tu EPP'),
    s3_key: 'muestra/video-cuidado-epp.mp4',
    vtt_key: 'muestra/video-cuidado-epp.es.vtt',
    nombre: muestra('Video de revisión y cuidado del EPP'),
    bytes: 3136436n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Tu casco se ve bien. ¿Pero te protegería hoy? Un equipo dañado te da una falsa seguridad. Uno: casco. Busca fisuras y revisa la suspensión y la fecha. Si recibió un golpe fuerte, se cambia. ¡Nunca lo perfores! Dos: lentes. Que no estén rayados ni rotos, y con la montura completa. Límpialos con agua y jabón. Tres: guantes. Si tienen cortes, químicos o ya no agarran, cámbialos. Y usa el tipo correcto para cada riesgo. Cuatro: oídos. Con más de 85 dB, protégelos todo el tiempo. Unos minutos sin protección hacen la diferencia. Cinco: respirador. Si te cuesta respirar o sientes olor, sal de la zona y cámbialo. Con barba, no sella bien. Seis: guárdalo limpio y seco, lejos del sol. Si algo se daña o se pierde, avisa y no sigas la tarea sin él. Recuerda: inspecciona, limpia y guarda. ¡Cuida el equipo que te cuida! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  ALT: {
    curso: 'ALT',
    leccion: muestra('Video: Escaleras, andamios y rescate'),
    s3_key: 'muestra/video-escaleras.mp4',
    vtt_key: 'muestra/video-escaleras.es.vtt',
    nombre: muestra('Video de escaleras, andamios y rescate'),
    bytes: 3111150n,
    duracion_seg: 60,
    transcripcion: muestra(
      'Una escalera mal puesta o un andamio sin revisar pueden terminar en una caída grave. Uno: revisa la escalera. Peldaños completos y sin grasa, largueros sanos y zapatas firmes. Si está dañada, retírala y repórtala. Dos: colócala bien. Por cada 4 m de altura, sepárala 1 m de la pared, y que sobresalga 1 m arriba. Tres: sube de frente, con tres puntos de apoyo y las manos libres. Una sola persona a la vez. Cuatro: antes de subir al andamio, mira su tarjeta. Si está roja o no tiene, no subas. Cinco: exige base firme, plataforma completa, barandas y rodapiés. Sube por su escalera, y nunca lo muevas con gente encima. Seis: ¿lluvia fuerte, viento o mareo? Detén el trabajo. Si alguien queda colgado, activa el rescate de inmediato. Recuerda: revisa, sube seguro y ten listo el rescate. ¡Ninguna tarea vale una caída! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  LOTO: {
    curso: 'LOTO',
    leccion: muestra('Video: Riesgo eléctrico y energías'),
    s3_key: 'muestra/video-riesgo-electrico.mp4',
    vtt_key: 'muestra/video-riesgo-electrico.es.vtt',
    nombre: muestra('Video de riesgo eléctrico y energías'),
    bytes: 3130103n,
    duracion_seg: 60,
    transcripcion: muestra(
      'La electricidad no se ve, no huele y no avisa. Un solo contacto puede ser mortal. Uno: reconoce el peligro. Cables pelados, tableros abiertos, enchufes sobrecargados. Retira de uso lo dañado y repórtalo. Dos: manos secas y distancia. El agua aumenta el riesgo, y solo el personal autorizado abre un tablero. Tres: cuidado con el arco eléctrico. Es una descarga con calor y luz intensos. Exige guantes dieléctricos y protección especial. Cuatro: no solo hay electricidad. El aire a presión, el aceite hidráulico, el vapor y una carga suspendida también son energías peligrosas. Cinco: apagado no es seguro. Un condensador, un resorte o una tubería pueden guardar energía. Seis: si alguien recibe una descarga, no lo toques. Primero corta la energía y pide ayuda. Recuerda: reconoce, aléjate y corta la energía. ¡Apagado no es bloqueado! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
