// CHEQ · T-174 (#627): ficha, lecturas y casos prácticos. Contenido de demostración: un médico lo
// valida antes del uso real. Son preguntas para llevar al médico: no promete coberturas.
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import { CIERRE, demostracion, type FichaSalud } from './comun.js';

export const FICHA: FichaSalud = {
  id: '46270000-0000-4000-8000-000000000005',
  codigo: 'CHEQ',
  titulo: 'Tu chequeo preventivo según tu edad',
  categoria: 'Detección temprana',
  nivel: 'basico',
  obligatorio: true,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/cheq.jpg',
  descripcion: demostracion(
    'Qué preguntas llevar al médico en cada etapa de la vida y cómo preparar una consulta que de verdad te sirva.',
  ),
  aprendizajes: [
    'Saber qué controles conversar con tu médico según tu edad',
    'Reconocer qué datos de tu familia cambian tu plan',
    'Preparar tu consulta con preguntas, papeles y tu lista de medicinas',
    'Usar tus resultados para saber qué sigue',
  ],
  habilidades: [
    'Preparar una consulta',
    'Hacer preguntas claras',
    'Dar seguimiento a tus controles',
  ],
};

export const LECTURAS = [
  [
    parrafo(
      'Un chequeo preventivo busca problemas <strong>antes de que den molestias</strong>. No se trata de hacerse todos los exámenes, sino <strong>los que te tocan a ti</strong>.',
    ),
    seccion(
      '1. A toda edad',
      lista(
        'Vacunas al día.',
        'Presión, peso y talla.',
        'Dientes, vista y oído.',
        'Cómo comes, cómo duermes y cuánto te mueves.',
        'Cómo te sientes de ánimo.',
        'Si fumas o tomas alcohol, y si quieres ayuda para dejarlo.',
      ),
    ),
    seccion(
      '2. Preguntas para llevar, según tu edad',
      tabla(
        ['Etapa', 'Pregunta a tu médico'],
        [
          '<strong>Niños</strong>',
          '¿Está creciendo bien? ¿Qué vacunas le faltan? ¿Le toca control de hemoglobina?',
        ],
        [
          '<strong>Adolescentes</strong>',
          '¿Ya tiene la vacuna del papiloma? ¿Puede conversar a solas sobre sus dudas?',
        ],
        [
          '<strong>20 a 29</strong>',
          '¿Cada cuánto me mido la presión? ¿Qué métodos anticonceptivos me convienen? ¿Necesito alguna prueba?',
        ],
        [
          '<strong>30 a 39</strong>',
          'Mujeres: ¿me toca el despistaje de cuello uterino? Todos: ¿me toca glucosa o colesterol?',
        ],
        [
          '<strong>40 a 49</strong>',
          'Mujeres: ¿cuándo empiezo con la mamografía? Todos: ¿cómo está mi riesgo del corazón?',
        ],
        [
          '<strong>50 a 64</strong>',
          '¿Me toca el despistaje de colon? Varones: ¿me conviene el de próstata? ¿Cuáles son sus límites?',
        ],
        [
          '<strong>65 a más</strong>',
          '¿Cómo evito caídas? ¿Reviso mi memoria, vista y huesos? ¿Todas mis medicinas siguen siendo necesarias?',
        ],
      ),
      parrafo(
        'Las edades son una <strong>guía para conversar</strong>. Tu médico puede adelantar, repetir o no recomendar un examen, según tu caso.',
      ),
    ),
    seccion(
      '3. Tu familia también cuenta',
      parrafo('Averigua si tus padres, hermanos o abuelos tuvieron:'),
      lista(
        'Cáncer: de qué tipo y <strong>a qué edad</strong>.',
        'Infarto o derrame, sobre todo si fue joven.',
        'Diabetes, presión alta o colesterol alto.',
      ),
      parrafo('Con esos datos, quizá te toque empezar antes. Vale lo de papá y lo de mamá.'),
    ),
    seccion(
      '4. Lo que no espera al chequeo',
      lista(
        'Una bolita nueva, la piel hundida o una secreción en la mama.',
        'Sangre en las heces o en la orina.',
        'Bajar de peso sin querer.',
        'Un lunar que cambia, crece o sangra.',
        'Sangrado vaginal fuera de la regla o después de la menopausia.',
      ),
      parrafo(
        'No siempre es algo grave, pero <strong>se consulta pronto</strong>, a cualquier edad.',
      ),
    ),
    aviso(
      '<strong>Más no siempre es mejor.</strong> Un examen que no necesitas puede dar una falsa alarma. Pregunta siempre: «¿Para qué me sirve a mí?».',
    ),
    ...CIERRE,
  ],
  [
    parrafo(
      'Una consulta dura poco. Si llegas preparado, <strong>te llevas respuestas y no solo una receta</strong>.',
    ),
    seccion(
      '1. Antes de ir',
      lista(
        'Escribe <strong>tres preguntas</strong>. Empieza por la que más te preocupa.',
        'Anota desde cuándo tienes una molestia, qué la mejora y qué la empeora.',
        'Haz la lista de <strong>todo lo que tomas</strong>: medicinas, vitaminas, hierbas y suplementos.',
        'Junta tus análisis, informes y carné de vacunas.',
        'Pregunta si debes ir en <strong>ayunas</strong>, cuántas horas y qué hacer con tus medicinas ese día.',
      ),
    ),
    seccion(
      '2. En la consulta',
      tabla(
        ['Ayuda', 'No ayuda'],
        ['«Olvido la pastilla dos veces por semana»', '«Sí, la tomo siempre»'],
        ['«Me duele hace un mes, al subir escaleras»', '«Me duele a veces»'],
        ['«Me da vergüenza, pero quiero contarle algo»', '«No, nada más»'],
        ['«¿Me lo explica con otras palabras?»', '«Sí, sí, ya entendí»'],
      ),
      parrafo(
        'Puedes ir con alguien de confianza. También puedes pedir un momento a solas con el médico.',
      ),
    ),
    seccion(
      '3. Antes de salir',
      parrafo('Repite con tus palabras lo que harás. Revisa que tengas claro:'),
      lista(
        '¿Qué tengo o qué estamos buscando?',
        '¿Qué hago desde hoy?',
        '¿Qué examen me pidieron y para qué?',
        '¿Qué señales me harían volver antes?',
        '¿Cuándo es mi próxima cita?',
      ),
    ),
    seccion(
      '4. Tus resultados',
      lista(
        'Recógelos, aunque te sientas bien.',
        'Un número marcado <strong>no siempre es una enfermedad</strong>, y uno normal no siempre descarta un problema.',
        'No empieces un tratamiento por lo que leíste en internet.',
        'Guárdalos juntos, en una carpeta o en fotos ordenadas por fecha.',
      ),
    ),
    seccion(
      '5. Si te da miedo',
      parrafo(
        'Es normal. Muchas personas evitan el chequeo porque temen una mala noticia. Pero <strong>encontrar algo temprano suele dar más opciones</strong>. Cuéntale tu miedo a quien te atiende y ve acompañado.',
      ),
    ),
    aviso(
      '<strong>Sobre los exámenes de tu plan:</strong> este curso no define qué cubre tu plan. Consúltalo con tu asesor antes de tu cita.',
    ),
    ...CIERRE,
  ],
] as const;

export const CASOS = [
  [
    '<p>Cumpleaños de la abuela Hilda, en Arequipa. En la mesa están Hilda (70), su hijo Raúl (53), su nuera Jenny (41) y su nieta Camila (12). Alguien pregunta: «¿Y ustedes, cuándo fue su último chequeo?».</p>',
    decision(
      'Raúl se siente fuerte y nunca se hizo un examen de colon. ¿Qué le conviene?',
      [
        [
          'Esperar a tener alguna molestia',
          'Al inicio, los problemas del colon pueden no dar señales.',
        ],
        ['Preguntar a su médico cuál le toca', 'A su edad ya es momento de conversarlo.'],
        ['Tomar algo para limpiar el colon', 'No reemplaza un examen y puede hacerle daño.'],
      ],
      1,
    ),
    decision(
      'Jenny cuenta que su hermana tuvo cáncer de mama a los 39 años. ¿Qué hace con ese dato?',
      [
        [
          'Se lo cuenta a su médico en una cita pronta',
          'Un familiar directo joven puede cambiar su plan.',
        ],
        [
          'Lo guarda para no preocupar a la familia',
          'Sin ese dato, su médico no puede calcular bien su riesgo.',
        ],
        ['Lo deja para cuando cumpla 50', 'Tal vez sus controles deban empezar antes.'],
      ],
      0,
    ),
    decision(
      'Camila pregunta si a ella le toca algo. ¿Qué le responden?',
      [
        ['«A tu edad no, tú estás en crecimiento»', 'Justamente por eso tiene controles.'],
        ['«Sí, los mismos exámenes que tu papá»', 'Cada edad necesita cosas distintas.'],
        [
          '«Sí, revisemos tus vacunas y tu control»',
          'A los 12 años se revisan sus vacunas, también la del papiloma.',
        ],
      ],
      2,
    ),
    '<p>Antes de cortar la torta, cada uno anotó una pregunta en una servilleta. Hilda escribió: «¿Todas mis pastillas siguen siendo necesarias?».</p>',
  ],
  [
    '<p>Fermín tiene 47 años y es cocinero. Le dieron una cita para su chequeo el martes a las 8 de la mañana. El lunes en la noche recién se acuerda.</p>',
    decision(
      'No sabe si debe ir en ayunas. Ya son las nueve de la noche. ¿Qué hace?',
      [
        [
          'Revisa la orden y llama para preguntar',
          'Así sabe cuántas horas necesita y qué hacer con su medicina.',
        ],
        ['No come ni toma agua, por si acaso', 'Muchos exámenes permiten agua. Mejor confirmar.'],
        [
          'Cena normal, porque un día no cambia nada',
          'Algunos resultados sí cambian después de comer.',
        ],
      ],
      0,
    ),
    decision(
      'El médico le pregunta si toma algo. Fermín toma uña de gato y, a veces, pastillas para dormir de su esposa. ¿Qué dice?',
      [
        [
          'Solo que toma algo natural, sin detalles',
          'Falta un dato importante, y una medicina que no es suya.',
        ],
        ['Que no toma ninguna medicina', 'El médico podría indicar algo que choque con eso.'],
        ['Las dos cosas y cada cuánto las toma', 'Con todo el dato, puede cuidarlo mejor.'],
      ],
      2,
    ),
    decision(
      'Una semana después, su colesterol sale alto. Un compañero le ofrece sus pastillas. ¿Qué hace?',
      [
        [
          'Las acepta hasta conseguir una cita',
          'La medicina de otra persona puede no servirle o hacerle daño.',
        ],
        [
          'Lleva el resultado a su médico y pregunta',
          'Él ve el resultado junto con su historia y le indica qué sigue.',
        ],
        [
          'Deja el huevo y se olvida del tema',
          'Puede que no baste. Hay que saber su riesgo completo.',
        ],
      ],
      1,
    ),
    '<p>Fermín salió con tres indicaciones claras y una fecha de control. Pegó la hoja en su cocina, al lado de las comandas.</p>',
  ],
] as const;
