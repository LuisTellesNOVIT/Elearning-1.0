// Videos nuevos de DATOS, RISST y TCAL (T-132 #555). `bytes` es el tamaño real de cada
// archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_CUMPLIMIENTO = {
  datos: {
    curso: 'DATOS',
    leccion: muestra('Video: Cuida los datos de las personas'),
    s3_key: 'muestra/video-datos-personales.mp4',
    vtt_key: 'muestra/video-datos-personales.es.vtt',
    nombre: muestra('Video de datos personales'),
    bytes: 2642790n,
    duracion_seg: 50,
    transcripcion: muestra(
      'Un nombre, un DNI, una huella. En malas manos, sirven para engañar. En tu trabajo, tú los cuidas. Uno: reconócelos. Es dato personal todo lo que identifica a alguien: nombre, DNI, foto o correo. Dos: algunos son sensibles, como la salud, la huella o los ingresos. Necesitan más cuidado y permiso por escrito. Tres: pide permiso. Explica para qué los usarás, y deja que la persona decida. Cuatro: pide solo lo necesario, y úsalo solo para lo que informaste. Cinco: comparte por el canal autorizado y solo con quien lo necesita. Nunca por un grupo de WhatsApp. Seis: cuida el papel. Recógelo de la impresora, guárdalo bajo llave y destrúyelo antes de botarlo. Recuerda: pide permiso, usa lo necesario y guarda bien. ¡Cuida los datos como si fueran tuyos! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  engano: {
    curso: 'DATOS',
    leccion: muestra('Video: Que no te engañen en línea'),
    s3_key: 'muestra/video-phishing.mp4',
    vtt_key: 'muestra/video-phishing.es.vtt',
    nombre: muestra('Video de contraseñas y phishing'),
    bytes: 2496569n,
    duracion_seg: 48,
    transcripcion: muestra(
      'Tu cuenta será bloqueada hoy. ¡Haz clic aquí! Ese apuro es la primera señal del engaño. Uno: revisa el mensaje. Remitente raro, mucha prisa o te piden tu clave: es una trampa. Dos: no abras el enlace. Repórtalo a Tecnología. Si ya hiciste clic, avisa de inmediato. Tres: ¿tu jefe pide un pago urgente por correo? Llámalo y confirma antes de hacer nada. Cuatro: usa una clave larga y distinta en cada cuenta. Y nunca se la des a nadie. Cinco: activa la verificación en dos pasos. Aunque roben tu clave, les faltará tu código. Seis: bloquea la pantalla cuando te levantes. ¿Encontraste una memoria USB? Entrégala sin conectarla. Recuerda: revisa, protege y reporta. ¡Un aviso a tiempo protege a todos! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  reglamento: {
    curso: 'RISST',
    leccion: muestra('Video: Tu reglamento te protege'),
    s3_key: 'muestra/video-reglamento.mp4',
    vtt_key: 'muestra/video-reglamento.es.vtt',
    nombre: muestra('Video del reglamento interno de SST'),
    bytes: 2503433n,
    duracion_seg: 48,
    transcripcion: muestra(
      'Este documento puede salvarte la vida. Pero solo si lo conoces. Es el Reglamento Interno de Seguridad y Salud. Uno: es tuyo. La empresa te entrega una copia, en papel o digital, sin costo. Dos: es para todos: operarios, jefes, contratistas y visitantes. Tres: mira qué trae. Las obligaciones de la empresa y las tuyas, los estándares de seguridad y qué hacer en una emergencia. Cuatro: cumple tu parte. Sigue las normas, usa tu equipo de protección y participa en las capacitaciones. Cinco: nunca quites una guarda, ni trabajes con alcohol, ni operes un equipo sin autorización. Seis: ¿no entiendes algo? Pregunta a tu supervisor o al comité de seguridad. Recuerda: léelo, cúmplelo y pregunta. ¡Un reglamento que se conoce cuida a todos! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  caliente: {
    curso: 'TCAL',
    leccion: muestra('Video: Trabajo en caliente sin incendios'),
    s3_key: 'muestra/video-trabajo-caliente.mp4',
    vtt_key: 'muestra/video-trabajo-caliente.es.vtt',
    nombre: muestra('Video de trabajos en caliente'),
    bytes: 2606060n,
    duracion_seg: 50,
    transcripcion: muestra(
      'Una sola chispa puede rodar varios metros y encender un incendio cuando ya nadie mira. Uno: reconócelo. Soldar, cortar con soplete y esmerilar son trabajos en caliente. Dos: ¿se puede hacer en frío? Es lo más seguro. Si no, pide el permiso firmado antes de empezar. Tres: despeja el área. Retira lo que puede arder a 11 m. Lo que no puedas mover, cúbrelo con mantas ignífugas. Cuatro: revisa tu equipo. Mangueras sanas, cilindros de pie y con cadena. Y nunca uses grasa con el oxígeno. Cinco: protégete con careta de soldar, guantes y mandil de cuero. Un biombo cuida a los demás. Seis: el vigía de fuego solo vigila, con el extintor listo. Y se queda al terminar, porque puede haber brasas. Recuerda: permiso, área limpia y vigía. ¡Sin permiso, ninguna chispa! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
