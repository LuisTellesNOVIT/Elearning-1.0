// Videos de los cuatro cursos de gestión y cumplimiento (T-164 #609). `bytes` es el tamaño real de cada
// archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_GESTION = {
  iperc: {
    curso: 'IPERC',
    leccion: muestra('Video: Mira tu tarea con otros ojos'),
    s3_key: 'muestra/video-iperc.mp4',
    vtt_key: 'muestra/video-iperc.es.vtt',
    nombre: muestra('Video de IPERC'),
    bytes: 3039433n,
    duracion_seg: 58,
    transcripcion: muestra(
      'Conoces tu tarea de memoria. Justo por eso, hay peligros que ya no ves. Hoy vas a mirarla de nuevo. Uno: piensa en tu tarea paso a paso. El IPERC empieza ahí: en lo que haces de verdad, no en un papel antiguo. Dos: identifica los peligros. Mira arriba, abajo y alrededor. Una rampa mojada puede causar daño: es un peligro. Tres: piensa qué podría pasar. Alguien puede resbalar con la carga y golpearse. Ese es el riesgo. Cuatro: evalúa. ¿Qué tan probable es? ¿Qué tan grave sería? Usa la tabla de tu empresa y atiende primero lo más alto. Cinco: controla en orden. Primero, elimina el peligro. Si no puedes, sustituye, aísla o cambia la forma de trabajar. El equipo de protección es la última barrera. Seis: avisa si falta un peligro en la lista. Si algo cambia o alguien se lastima, el IPERC se actualiza. Recuerda: mira, evalúa y controla. ¡Tu experiencia también previene! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  ats: {
    curso: 'IPERC',
    leccion: muestra('Video: Un ATS que sí te protege'),
    s3_key: 'muestra/video-ats.mp4',
    vtt_key: 'muestra/video-ats.es.vtt',
    nombre: muestra('Video de análisis de trabajo seguro'),
    bytes: 3033731n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Firmaron el ATS en la camioneta, sin mirar el lugar. Nadie anotó los cables que pasan junto al árbol. Uno: ve al lugar con tu equipo y míralo bien. Muchas empresas usan este análisis antes de una tarea de campo. Llena el formato de la tuya. Dos: divide la tarea en pasos. Por ejemplo: cerrar la zona, cortar, bajar las ramas y limpiar. Tres: anota los peligros de cada paso. ¿Qué puede causar daño? ¿Qué le podría pasar a cada uno? Cuatro: escribe controles que se puedan comprobar. «Ten cuidado» no sirve. «Cerrar el paso con barreras», sí. Cinco: comprueben que todo esté puesto y firmen juntos. Si algo no está claro, pregunta. Firmar es decir: lo entendí. Seis: si algo cambia, paren. Empezó a soplar un viento fuerte. Aléjense, revisen el análisis y aseguren los controles antes de seguir. Recuerda: mira, escribe y vuelve a mirar. ¡Los peligros de hoy se ven hoy! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  estres: {
    curso: 'ESTRES',
    leccion: muestra('Video: El estrés avisa: aprende a verlo'),
    s3_key: 'muestra/video-estres.mp4',
    vtt_key: 'muestra/video-estres.es.vtt',
    nombre: muestra('Video de factores de riesgo psicosocial'),
    bytes: 2983407n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Duermes mal, te duele la cabeza y todo te irrita. No es debilidad: puede ser estrés. Uno: entiende qué es. Es una reacción natural ante la presión. Si dura mucho y no descansas, puede dañar tu salud. Dos: mira cómo está organizado el trabajo. Demasiada carga, turnos largos o cambios sin aviso le pesan a cualquiera. Tres: mira el trato. Gritos, burlas, poco apoyo o funciones confusas también son factores de riesgo. Cuatro: reconoce las señales. Malestar de estómago, cambios en el apetito, irritabilidad o dificultad para concentrarte. Cinco: fíjate si duran o se juntan. Una señal sola no es un diagnóstico: eso lo hace un profesional de la salud. Seis: habla pronto con tu supervisor o con el comité de seguridad. Di qué pasa, desde cuándo y cómo te afecta a ti. Recuerda: mira el trabajo, mira las señales y habla a tiempo. ¡Pedir ayuda también es cuidarse! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  apoyo: {
    curso: 'ESTRES',
    leccion: muestra('Video: Cómo ayudar cuando alguien no está bien'),
    s3_key: 'muestra/video-apoyo-emocional.mp4',
    vtt_key: 'muestra/video-apoyo-emocional.es.vtt',
    nombre: muestra('Video de escucha y apoyo en el trabajo'),
    bytes: 3002712n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Rosa ya no conversa y se equivoca en tareas que domina. Algo le pasa. ¿Qué puedes hacer por ella? Uno: acércate en privado y sin apuro. Di lo que notaste, sin juzgar: te veo más callada, ¿cómo estás? Dos: escucha sin interrumpir ni juzgar. No diagnostiques, no compares y no digas: ya se te pasará. Tres: pregunta qué le pesa más en el trabajo. Puede ser la carga, el horario o una función que no está clara. Cuatro: si eres jefe, corrige primero el trabajo. Reparte las tareas, respeta los descansos y revisa el cambio en una fecha fija. Cinco: ofrece ayuda. La Línea 113, del Ministerio de Salud, orienta gratis sobre salud mental, las 24 horas. Seis: si alguien dice que quiere hacerse daño, tómalo en serio. No lo dejes solo. Si hay peligro, llama al 106. Recuerda: escucha, corrige y acompaña. ¡No tienes que ser psicólogo para ayudar! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  hostigamiento: {
    curso: 'HOSTIG',
    leccion: muestra('Video: Qué es el hostigamiento sexual'),
    s3_key: 'muestra/video-hostigamiento.mp4',
    vtt_key: 'muestra/video-hostigamiento.es.vtt',
    nombre: muestra('Video de prevención del hostigamiento sexual'),
    bytes: 2861499n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Un comentario sobre el cuerpo de Julia. Todos ríen, menos ella. ¿Fue solo una broma? No. Uno: conoce qué es. Es una conducta sexual o sexista que la persona no desea. La ley la reconoce como una forma de violencia. Dos: reconoce cómo aparece. Comentarios, gestos, mensajes, imágenes, roces, amenazas o promesas a cambio de favores sexuales. Tres: una sola vez puede bastar. Y no hace falta que la persona haya dicho que no: muchas callan por miedo. Cuatro: puede venir de un jefe, un compañero o alguien a tu cargo. Y le puede pasar a cualquier persona, sea hombre o mujer. Cinco: también cuenta fuera del horario y de la empresa, en un viaje, en una celebración o por el celular. Seis: no hay excusas. Una costumbre, un halago o la ropa no cambian lo que pasó. Recuerda: la responsabilidad es de quien hostiga, nunca de quien lo vive. ¡El respeto se practica cada día! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  denuncia: {
    curso: 'HOSTIG',
    leccion: muestra('Video: Cómo denunciar y qué te protege'),
    s3_key: 'muestra/video-queja-proteccion.mp4',
    vtt_key: 'muestra/video-queja-proteccion.es.vtt',
    nombre: muestra('Video de queja y medidas de protección'),
    bytes: 2830287n,
    duracion_seg: 54,
    transcripcion: muestra(
      'A Óscar le llegan mensajes sexuales de su jefa. No los quiere, pero teme perder su trabajo. ¿Qué puede hacer? Uno: busca apoyo en alguien de confianza. No es tu culpa y no tienes que pasarlo a solas. Dos: guarda los mensajes, si los tienes. Aunque no tengas pruebas, igual puedes presentar tu queja. Tres: acude a Recursos Humanos, de palabra o por escrito. También puede hacerlo otra persona que conozca los hechos. Cuatro: la empresa te ofrece atención médica y psicológica en 1 día hábil, y dicta medidas en 3 días hábiles, como máximo. Cinco: a ti no te mueven de puesto si no lo pides. Tampoco es válido ofrecerte vacaciones que no pediste. Seis: también puedes llamar gratis a la Línea 1819, del Ministerio de Trabajo, o acudir a la Policía. Recuerda: denunciar es tu derecho y tu caso se maneja con reserva. ¡Si lo viste, acompaña y avisa! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  comite: {
    curso: 'COMITE',
    leccion: muestra('Video: Un comité que sí funciona'),
    s3_key: 'muestra/video-comite-sst.mp4',
    vtt_key: 'muestra/video-comite-sst.es.vtt',
    nombre: muestra('Video del comité de SST'),
    bytes: 2886166n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Un comité que solo existe en el papel no evita ningún accidente. El tuyo puede hacer mucho más. Uno: con 20 trabajadores o más, hay un comité. Con menos, los trabajadores eligen a un supervisor de seguridad y salud. Dos: tú eliges a tus representantes con voto secreto. Son tantos como los de la empresa, y puedes ser candidato. Tres: el comité vigila que se cumpla el reglamento, inspecciona y propone medidas. No está para sancionar a nadie. Cuatro: se reúne una vez al mes, dentro del horario de trabajo. Para empezar, necesita a la mitad más uno de sus miembros. Cinco: busca primero el consenso. Si no lo logra, vota. Un buen acuerdo dice qué, quién y cuándo. Seis: todo queda en el libro de actas. En la siguiente reunión, revisan qué se cumplió y qué sigue pendiente. Recuerda: elige, participa y pregunta. ¡Un comité activo nos cuida a todos los trabajadores! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
  inspeccion: {
    curso: 'COMITE',
    leccion: muestra('Video: Inspecciona y no lo dejes en el papel'),
    s3_key: 'muestra/video-inspeccion-interna.mp4',
    vtt_key: 'muestra/video-inspeccion-interna.es.vtt',
    nombre: muestra('Video de inspecciones internas'),
    bytes: 2972270n,
    duracion_seg: 56,
    transcripcion: muestra(
      'El informe decía: cambiar la escalera rota. Seis meses después, la escalera seguía ahí. ¿Qué faltó? Uno: prepárate. Elige el área, lee la inspección anterior, usa tu equipo de protección y lleva tu lista de verificación. Dos: recorre toda el área. Mira arriba, abajo y detrás. La lista es una guía: anota también lo que no está en ella. Tres: escucha. Pregunta a quien hace la tarea qué es lo más difícil o peligroso ahí. No busques culpables. Cuatro: registra hechos, no opiniones, y el lugar exacto. Si el peligro es inminente, no esperes al informe: que paren ya. Cinco: cada hallazgo lleva una medida, un responsable y una fecha. Atiende primero lo más grave. Seis: vuelve y comprueba. Que te digan «ya está» no basta. Si la medida no funciona, el hallazgo sigue abierto. Recuerda: mira, registra y vuelve. ¡La inspección termina cuando el peligro está controlado! Video de muestra. No reemplaza la capacitación práctica de tu empresa. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
