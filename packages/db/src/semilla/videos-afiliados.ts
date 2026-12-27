// Videos de los cursos de salud para afiliados y sus familias (T-174 #627). `bytes` es el tamaño real de
// cada archivo de `apps/web/public/videos-muestra/`; los subtítulos van en `packages/db/muestras/`.
import { muestra } from './datos-etapa-1.js';
import type { VideoSemilla } from './datos-videos.js';

export const VIDEOS_AFILIADOS = {
  presion: {
    curso: 'PRESIO',
    leccion: muestra('Video: Mídela bien en casa'),
    s3_key: 'muestra/video-medir-presion.mp4',
    vtt_key: 'muestra/video-medir-presion.es.vtt',
    nombre: muestra('Video de cómo medir la presión'),
    bytes: 2042149n,
    duracion_seg: 52,
    transcripcion: muestra(
      'Rosa se siente muy bien. Por eso no se mide la presión. Pero la presión alta casi nunca avisa: hay que medirla. Uno: prepárate. Media hora antes, nada de café, cigarro ni ejercicio. Y ve al baño antes de empezar. Dos: siéntate y descansa 5 minutos, en un lugar tranquilo. Respira normal, sin celular ni televisor. Tres: apoya la espalda en la silla y los dos pies en el piso. No cruces las piernas. Cuatro: pon el brazalete sobre la piel, no sobre la ropa. Apoya el brazo en la mesa, a la altura del corazón. Cinco: quédate en silencio mientras mide. Conversar puede subir el resultado. Espera un minuto y mide otra vez. Seis: anota los dos resultados, con la fecha y la hora. Lleva esa libreta a tu próxima consulta. Recuerda: descansa, apóyate y anota. ¡Medir bien es el primer paso para cuidarte! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  control: {
    curso: 'PRESIO',
    leccion: muestra('Video: Contrólala todos los días'),
    s3_key: 'muestra/video-controlar-presion.mp4',
    vtt_key: 'muestra/video-controlar-presion.es.vtt',
    nombre: muestra('Video de control de la presión'),
    bytes: 2174279n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Víctor dejó sus pastillas porque ya se sentía bien. Su presión volvió a subir, y él no notó nada. Uno: toma tu medicina como te la indicaron, todos los días. Si algo te cae mal, no la dejes: llama a tu médico. Dos: baja la sal. Prueba antes de echar más y saca el salero de la mesa. Usa limón, ajo, culantro o ají. Tres: cuidado con la sal escondida. Está en el sillao, los cubitos, los embutidos y las sopas instantáneas. Cuatro: muévete. Camina 30 minutos, 5 días a la semana. Puedes empezar con diez y subir de a pocos. Cinco: no fumes y evita el alcohol. Duerme bien y busca un rato para descansar. Tu corazón lo agradece. Seis: ¿marca 180 arriba, o 120 abajo, o más? Con dolor de pecho, falta de aire o confusión, llama ya al 106. Recuerda: tu medicina, menos sal y a caminar. ¡Tu presión se cuida todos los días! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  senales: {
    curso: 'INFART',
    leccion: muestra('Video: Reconoce las señales'),
    s3_key: 'muestra/video-senales-infarto-derrame.mp4',
    vtt_key: 'muestra/video-senales-infarto-derrame.es.vtt',
    nombre: muestra('Video de señales de infarto y derrame'),
    bytes: 2037847n,
    duracion_seg: 51,
    transcripcion: muestra(
      'Don Lucho siente un peso en el pecho. «Ya se me va a pasar», dice. Esperar es lo más peligroso. Uno: el infarto suele sentirse como presión, ardor o dolor en el centro del pecho. No siempre es un dolor fuerte. Dos: la molestia puede ir al brazo, la espalda, el cuello o la mandíbula. También puede haber sudor frío y falta de aire. Tres: en las mujeres, a veces aparece con náuseas, mucho cansancio o dolor de espalda. También es una emergencia. Cuatro: para reconocer un derrame, mira la cara. Pídele que sonría. ¿Un lado se queda caído? Cinco: pídele que levante los dos brazos. ¿Uno se cae? Dile que repita una frase. ¿Se le enreda la lengua? Seis: basta una sola señal que aparece de golpe. Aunque se le pase en unos minutos, pide ayuda de inmediato. Recuerda: pecho, cara, brazo y habla. ¡Ante la duda, llama al 106! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  actua: {
    curso: 'INFART',
    leccion: muestra('Video: Actúa en los primeros minutos'),
    s3_key: 'muestra/video-primeros-minutos.mp4',
    vtt_key: 'muestra/video-primeros-minutos.es.vtt',
    nombre: muestra('Video de los primeros minutos'),
    bytes: 2089632n,
    duracion_seg: 53,
    transcripcion: muestra(
      'Son las 8:20. A Carmen se le cae la taza y no le salen las palabras. Su familia sabe qué hacer. Uno: llama al 106, el SAMU. Di qué pasa, la dirección y una referencia. No cuelgues hasta que te lo indiquen. Dos: mira el reloj y anota a qué hora empezó. Ese dato ayuda a los médicos a decidir el tratamiento. Tres: que descanse, sentada o recostada, y afloja su ropa. No la dejes sola ni un momento. Cuatro: no le des comida, agua ni pastillas por tu cuenta. Puede atorarse, o la medicina puede hacerle daño. Cinco: no dejes que maneje. Si la ambulancia demora o no puede llegar, pregunta al 106 cómo trasladarla. Seis: ten listos su DNI, sus recetas y la hora. Si no responde ni respira normal, empieza el masaje que te indiquen por teléfono. Recuerda: llama, anota la hora y acompaña. ¡Cada minuto cuenta! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  hierro: {
    curso: 'ANEMIA',
    leccion: muestra('Video: Hierro en cada plato'),
    s3_key: 'muestra/video-plato-con-hierro.mp4',
    vtt_key: 'muestra/video-plato-con-hierro.es.vtt',
    nombre: muestra('Video de comida con hierro'),
    bytes: 2208609n,
    duracion_seg: 56,
    transcripcion: muestra(
      'Mateo tiene 8 meses. Juega poco y se cansa rápido. A veces la anemia no se nota: por eso se controla y se previene. Uno: desde los 6 meses, sigue con la leche materna y dale comida espesa, aplastada con tenedor. La sopa aguada llena, pero no alimenta. Dos: dale cada día un alimento de origen animal con hierro: sangrecita, bazo, hígado, pescado oscuro o carne. Tres: sírvelo bien cocido y picadito. Mézclalo con papa, camote o zapallo, hasta que quede suave y espeso. Cuatro: acompaña las menestras con fruta rica en vitamina C, como mandarina, naranja o papaya. Ayuda a aprovechar su hierro. Cinco: nada de té, café ni infusiones con la comida. Hacen que el cuerpo aproveche menos el hierro. Seis: si rechaza un sabor, no lo obligues. Ofrécelo otro día, con calma y en familia. Es normal que cueste varias veces. Recuerda: espeso, con hierro y con fruta. ¡Un plato pequeño puede hacer mucho! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  suplemento: {
    curso: 'ANEMIA',
    leccion: muestra('Video: Suplemento y controles'),
    s3_key: 'muestra/video-hierro-y-controles.mp4',
    vtt_key: 'muestra/video-hierro-y-controles.es.vtt',
    nombre: muestra('Video de suplemento y controles'),
    bytes: 2260684n,
    duracion_seg: 57,
    transcripcion: muestra(
      'Mateo come sangrecita, pero en su control le indican hierro. Su mamá pregunta por qué. A esta edad, solo con la comida puede no alcanzar. Uno: llévalo a todos sus controles de crecimiento. Ahí miden su hemoglobina con una gotita de sangre y lo pesan y tallan. Dos: da el hierro solo como te lo indicó el personal de salud. Ni más, ni menos, ni el frasco de otro niño. Tres: elige una hora fija y pregunta cómo separarlo de la leche. Un aviso en el celular ayuda a no olvidarlo. Cuatro: la caca puede ponerse oscura, y es esperable. Si vomita, se estriñe o lo rechaza, no lo dejes: consulta pronto. Cinco: guarda el frasco cerrado, en alto y lejos de los niños. Si alguno toma de más, vayan a emergencias de inmediato. Seis: completa el tiempo indicado, aunque ya lo veas mejor. En el control sabrán si su hemoglobina subió. Recuerda: controles, constancia y cuidado. ¡Sin anemia, juega y aprende mejor! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  riesgo: {
    curso: 'DIABET',
    leccion: muestra('Video: Reconoce el riesgo y prevén'),
    s3_key: 'muestra/video-riesgo-diabetes.mp4',
    vtt_key: 'muestra/video-riesgo-diabetes.es.vtt',
    nombre: muestra('Video de riesgo de diabetes'),
    bytes: 1994237n,
    duracion_seg: 50,
    transcripcion: muestra(
      'Nelly tiene sed a cada rato y se levanta de noche a orinar. Cree que es el calor. Podría ser azúcar alta. Uno: conoce las señales. Mucha sed, orinar seguido, cansancio, vista borrosa o bajar de peso sin querer. Dos: no esperes a sentirlas. Muchas personas no notan nada. Pregunta cuándo te toca tu análisis de glucosa. Tres: arma tu plato. La mitad, verduras. Un cuarto, pollo, pescado o menestra. Y un cuarto, arroz, papa o camote. Cuatro: cambia la gaseosa y los jugos con azúcar por agua. Come la fruta entera: llena más que en jugo. Cinco: muévete 30 minutos, 5 días por semana. Baila, camina o sube escaleras. Todo suma. Seis: no fumes. Y si tus padres o hermanos tienen diabetes, cuéntaselo a tu médico. Recuerda: tu análisis, tu plato y a moverte. ¡Mejor saberlo a tiempo! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  vivir: {
    curso: 'DIABET',
    leccion: muestra('Video: Vive bien con diabetes'),
    s3_key: 'muestra/video-vivir-con-diabetes.mp4',
    vtt_key: 'muestra/video-vivir-con-diabetes.es.vtt',
    nombre: muestra('Video de vida con diabetes'),
    bytes: 2364763n,
    duracion_seg: 59,
    transcripcion: muestra(
      'Óscar tiene diabetes. Antes del almuerzo empieza a temblar y a sudar frío. Su hija reconoce la señal: azúcar baja. Uno: temblor, sudor, hambre o confusión pueden ser azúcar baja. Si hay un medidor a la mano, mídanla. Si no, actúen igual. Dos: si está despierto y puede tragar, dale un poco de jugo o gaseosa con azúcar. Que se siente, y mide otra vez en 15 minutos. Tres: si no despierta o no puede tragar, no le des nada por la boca. Ponlo de costado y llama al 106. Cuatro: mucha sed y orinar seguido pueden ser azúcar alta. Si hay vómitos, mucho sueño o respira agitado, ve a emergencias. Cinco: mira tus pies cada noche, también la planta y entre los dedos. ¿Una herida, una ampolla o un cambio de color? Consulta pronto. Seis: no dejes ni cambies tu tratamiento por tu cuenta. Las hierbas no lo reemplazan. Lleva tus dudas a la consulta. Recuerda: conoce tus señales, cuida tus pies y sigue tu tratamiento. ¡Se puede vivir bien con diabetes! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  edades: {
    curso: 'CHEQ',
    leccion: muestra('Video: Qué preguntar según tu edad'),
    s3_key: 'muestra/video-chequeo-por-edad.mp4',
    vtt_key: 'muestra/video-chequeo-por-edad.es.vtt',
    nombre: muestra('Video de chequeo según tu edad'),
    bytes: 2171505n,
    duracion_seg: 55,
    transcripcion: muestra(
      'Toda la familia se siente sana. ¿Para qué ir al médico? Para encontrar a tiempo lo que todavía no se siente. Uno: a toda edad, revisa tus vacunas, tu presión, tu peso y tus dientes. Y cuenta cómo duermes y cómo te sientes. Dos: niños y adolescentes tienen sus controles y sus vacunas, también la del papiloma. Pregunta cuáles les faltan. Tres: si eres mujer, alrededor de los 30 pregunta por el despistaje de cuello uterino. Si tienes molestias, no esperes. Cuatro: desde los 40, pregunta por la mamografía. Si eres varón, cerca de los 50 conversa sobre la próstata. Cinco: cerca de los 50, pregunta por el despistaje de colon. No esperes a ver sangre ni a sentir dolor. Seis: ¿cáncer, diabetes o infartos en tu familia? Cuéntaselo al médico. Tal vez te toque empezar antes. Recuerda: tu edad, tu familia y tus preguntas. ¡Un chequeo a tiempo te da tranquilidad! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  consulta: {
    curso: 'CHEQ',
    leccion: muestra('Video: Prepara tu consulta'),
    s3_key: 'muestra/video-preparar-consulta.mp4',
    vtt_key: 'muestra/video-preparar-consulta.es.vtt',
    nombre: muestra('Video de cómo preparar tu consulta'),
    bytes: 2053465n,
    duracion_seg: 52,
    transcripcion: muestra(
      'Elena salió de su consulta y, ya en el micro, recordó tres preguntas. La próxima vez irá preparada. Uno: anota antes tus tres preguntas más importantes. Empieza por la que más te preocupa. Dos: lleva tus análisis, tu carné de vacunas y la lista de todo lo que tomas. También vitaminas y hierbas. Tres: pregunta si debes ir en ayunas y qué hacer con tus medicinas ese día. No las suspendas por tu cuenta. Cuatro: di la verdad, sin vergüenza: si fumas, si olvidas tus pastillas, si estás triste. Así te pueden ayudar mejor. Cinco: ¿no entendiste? Pide que te lo expliquen otra vez. Repite con tus palabras qué tienes que hacer. Seis: recoge tus resultados y llévalos a tu médico. No los interpretes a solas ni con una búsqueda en internet. Recuerda: anota, pregunta y vuelve por tus resultados. ¡El chequeo termina cuando sabes qué sigue! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  animo: {
    curso: 'ANIMO',
    leccion: muestra('Video: Reconoce cómo estás'),
    s3_key: 'muestra/video-como-esta-tu-animo.mp4',
    vtt_key: 'muestra/video-como-esta-tu-animo.es.vtt',
    nombre: muestra('Video de ansiedad, estrés y depresión'),
    bytes: 2243606n,
    duracion_seg: 56,
    transcripcion: muestra(
      'Diego duerme mal, ya no juega fútbol y contesta de mal humor. Dice: «Estoy bien». Su hermana Lucía nota que algo cambió. Uno: el estrés aparece ante una presión, como una deuda o un examen. Suele bajar cuando el problema pasa. Dos: la ansiedad es una preocupación que no se apaga. El corazón se acelera, el cuerpo se tensa y cuesta dormir. Tres: la depresión no es flojera. Es tristeza o desgano casi todo el día, por 2 semanas o más. Cuatro: mira los cambios en tu sueño, tu apetito, tu energía y tus ganas de ver gente. Si afectan tu vida, pide ayuda. Cinco: si la angustia sube de golpe, siéntate, apoya los pies y suelta el aire despacio. Si te duele el pecho, llama al 106. Seis: cuida lo básico. Duerme a la misma hora, camina, come bien, evita el alcohol y conversa con alguien de confianza. Recuerda: nota el cambio, respira y conversa. ¡Pedir ayuda también es cuidarte! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
  acompanar: {
    curso: 'ANIMO',
    leccion: muestra('Video: Pedir ayuda y acompañar'),
    s3_key: 'muestra/video-pedir-ayuda.mp4',
    vtt_key: 'muestra/video-pedir-ayuda.es.vtt',
    nombre: muestra('Video de pedir ayuda y acompañar'),
    bytes: 2075097n,
    duracion_seg: 53,
    transcripcion: muestra(
      'Diego escribe: «Ya no puedo más». Lucía deja lo que hace y lo llama. No tiene que saber qué decir. Tiene que estar. Uno: busca un lugar tranquilo y escucha sin juzgar. Evita decir «échale ganas» o «hay gente peor». Dos: si te preocupa su vida, pregúntale con calma si ha pensado en suicidarse. Preguntar no le da la idea: le permite hablar. Tres: si dice que sí, tómalo en serio. No lo dejes solo y no prometas guardar el secreto. Cuatro: llama a la Línea 113, opción 5. Es gratuita, atiende las 24 horas y también te orienta a ti. Cinco: si el peligro es inmediato, llama al 106 o vayan juntos a emergencias. Quédate hasta que lo atiendan. Seis: acompáñalo a su primera cita y vuelve a preguntar cómo está. Mejorar toma tiempo, y hay tratamiento. Recuerda: escucha, quédate y busca ayuda. ¡Nadie tiene que pasar por esto solo! Video de muestra. No reemplaza la consulta médica. Voz generada por computadora.',
    ),
  },
} satisfies Record<string, VideoSemilla>;
