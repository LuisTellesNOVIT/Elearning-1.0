// DIABET · T-174 (#627): ficha, lecturas y casos prácticos. Contenido de demostración: un médico lo
// valida antes del uso real.
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import { CIERRE, demostracion, type FichaSalud } from './comun.js';

export const FICHA: FichaSalud = {
  id: '46270000-0000-4000-8000-000000000002',
  codigo: 'DIABET',
  titulo: 'Diabetes: prevenir y vivir bien',
  categoria: 'Corazón sano',
  nivel: 'basico',
  obligatorio: false,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/diabet.jpg',
  descripcion: demostracion(
    'Descubre tu riesgo, arma un plato que te cuide y aprende qué hacer si el azúcar baja o sube demasiado.',
  ),
  aprendizajes: [
    'Reconocer las señales de azúcar alta y de azúcar baja',
    'Armar un plato equilibrado con comida peruana',
    'Ayudar a una persona con azúcar baja sin ponerla en riesgo',
    'Revisar y proteger los pies todos los días',
  ],
  habilidades: ['Armar un plato saludable', 'Actuar ante azúcar baja', 'Cuidar los pies'],
};

export const LECTURAS = [
  [
    parrafo(
      'En la diabetes, el <strong>azúcar (glucosa) se queda en la sangre</strong> en lugar de entrar a las células. Si está alta por mucho tiempo, daña el corazón, los ojos, los riñones, los nervios y los pies.',
    ),
    seccion(
      '1. No todas son iguales',
      tabla(
        ['Tipo', 'Qué debes saber'],
        [
          '<strong>Tipo 1</strong>',
          'El cuerpo casi no produce insulina. Suele aparecer en niños y jóvenes, y avanza rápido',
        ],
        [
          '<strong>Tipo 2</strong>',
          'Es la más común. Puede pasar años sin dar señales. Muchas veces se previene o se retrasa',
        ],
        [
          '<strong>Gestacional</strong>',
          'Aparece en el embarazo. Se cuida con controles para proteger a la mamá y al bebé',
        ],
      ),
    ),
    seccion(
      '2. Señales de azúcar alta',
      lista(
        'Mucha sed y orinar seguido, también de noche.',
        'Cansancio y vista borrosa.',
        'Bajar de peso sin querer.',
        'Heridas que demoran en sanar.',
      ),
      parrafo(
        'Si un <strong>niño o adolescente</strong> tiene estas señales, llévalo ese mismo día a que lo evalúen.',
      ),
    ),
    seccion(
      '3. ¿Quién tiene más riesgo?',
      lista(
        'Quien tiene padres o hermanos con diabetes.',
        'Quien tiene sobrepeso, sobre todo en la cintura, o se mueve poco.',
        'Quien tiene la presión o el colesterol altos.',
        'Quien tuvo diabetes en el embarazo.',
      ),
      parrafo(
        'Pregunta a tu médico cuándo te toca el análisis de glucosa. No esperes a sentirte mal.',
      ),
    ),
    seccion(
      '4. Tu plato en tres partes',
      tabla(
        ['Cuánto', 'Qué', 'Ejemplos'],
        ['<strong>La mitad</strong>', 'Verduras', 'Ensalada, caigua, zapallito, brócoli, vainita'],
        ['<strong>Un cuarto</strong>', 'Proteína', 'Pollo, pescado, huevo, lentejas'],
        [
          '<strong>Un cuarto</strong>',
          'Harinas',
          'Arroz, papa, camote, choclo o fideos: elige uno',
        ],
      ),
      parrafo('Arroz con papa y yuca en el mismo plato son tres harinas juntas. Quédate con una.'),
    ),
    seccion(
      '5. Cambios que se pueden mantener',
      lista(
        'Agua en lugar de gaseosa, jugo de caja o té embotellado.',
        'Fruta entera en lugar de jugo.',
        'Mira el octógono <strong>«Alto en azúcar»</strong>.',
        'Camina 30 minutos, 5 días por semana. Puedes repartirlos en tres paseos de 10.',
        'No fumes.',
      ),
    ),
    aviso(
      '<strong>Haz la prueba hoy:</strong> antes de comer, mira tu plato. ¿La mitad es de verduras?',
    ),
    ...CIERRE,
  ],
  [
    parrafo(
      'Con tratamiento, controles y apoyo de la familia, una persona con diabetes puede <strong>estudiar, trabajar, viajar y celebrar</strong>.',
    ),
    seccion(
      '1. Azúcar baja: actúa en minutos',
      parrafo(
        'Puede pasar si la persona usa insulina o ciertas pastillas y se saltó una comida, hizo más ejercicio o tomó alcohol. Señales: <strong>temblor, sudor frío, hambre, palpitaciones, mareo o confusión</strong>.',
      ),
      '<ol><li>Siéntala en un lugar seguro.</li><li>Si hay un medidor a la mano, mide. Si no, actúa igual.</li><li>Dale <strong>un poco de jugo o gaseosa con azúcar</strong>. No sirve la gaseosa sin azúcar.</li><li>Espera <strong>15 minutos</strong> y vuelve a medir. Si sigue baja, repite.</li><li>Cuando mejore, que coma. Anota lo que pasó y cuéntaselo al médico.</li></ol>',
      aviso(
        '<strong>Si no despierta, convulsiona o no puede tragar:</strong> nada por la boca. Ponla de costado y llama al <strong>106</strong>.',
      ),
    ),
    seccion(
      '2. Azúcar muy alta',
      tabla(
        ['Qué ves', 'Qué haces'],
        ['Mucha sed, orina seguido, cansancio', 'Mide y llama a tu médico'],
        [
          'Vómitos, mucho sueño, respiración agitada, aliento raro o confusión',
          '<strong>Es una emergencia: 106</strong>',
        ],
      ),
      parrafo(
        'Si estás con gripe u otra infección, el azúcar puede subir. Pregunta qué hacer con tu tratamiento.',
      ),
    ),
    seccion(
      '3. Tus pies, todos los días',
      parrafo(
        'El azúcar alta puede dañar los nervios. Por eso <strong>una herida puede no doler</strong>.',
      ),
      lista(
        'Míralos cada noche: la planta, los talones y entre los dedos. Usa un espejo o pide ayuda.',
        'Lávalos con agua tibia y sécalos bien, también entre los dedos.',
        'No camines descalzo, tampoco en casa ni en la playa.',
        'Revisa por dentro el zapato antes de ponértelo.',
        'No cortes callos ni uses bolsas de agua caliente.',
        'Si ves una herida, ampolla, hinchazón o cambio de color, consulta pronto.',
      ),
    ),
    seccion(
      '4. Tu tratamiento',
      lista(
        'No lo dejes ni lo cambies por tu cuenta, aunque te sientas bien.',
        'No juntes dosis ni uses la medicina de otra persona.',
        'Las hierbas y los extractos no lo reemplazan. Si tomas alguno, cuéntalo.',
        'La insulina no es un castigo ni una señal de fracaso. Es un tratamiento más.',
      ),
    ),
    seccion(
      '5. Controles que se olvidan',
      lista(
        'Los ojos.',
        'Los riñones.',
        'Los pies.',
        'La presión y el colesterol.',
        'Los dientes y las encías.',
      ),
      parrafo('Pregunta en tu consulta cuándo te toca cada uno.'),
    ),
    aviso(
      '<strong>Que tu familia lo sepa:</strong> enséñales las señales de azúcar baja y dónde guardas algo con azúcar.',
    ),
    ...CIERRE,
  ],
] as const;

export const CASOS = [
  [
    '<p>Wilfredo tiene 45 años y maneja un taxi en Trujillo. Almuerza en la calle, toma gaseosa para no dormirse y pasa doce horas sentado. Su mamá tiene diabetes.</p>',
    decision(
      'Hace un mes tiene más sed y se levanta tres veces a orinar. ¿Qué hace?',
      [
        [
          'Toma menos agua para no levantarse',
          'La sed avisa que algo pasa. Tomar menos agua no lo arregla.',
        ],
        [
          'Saca una cita y pide que lo evalúen',
          'Tiene señales y un familiar con diabetes: toca revisarlo.',
        ],
        ['Cambia a una gaseosa más pequeña', 'Ayuda un poco, pero sigue sin saber qué tiene.'],
      ],
      1,
    ),
    decision(
      'En el menú hay tallarines con papa a la huancaína, estofado de pollo con arroz, y arroz chaufa con wantán. ¿Qué elige?',
      [
        [
          'Los tallarines, porque la papa va de entrada',
          'Son dos harinas juntas y casi ninguna verdura.',
        ],
        [
          'El chaufa, porque trae cebollita china',
          'Es arroz con masa frita. La verdura es muy poca.',
        ],
        [
          'El estofado, con la mitad de arroz y ensalada',
          'Tiene proteína, una sola harina y suma verduras.',
        ],
      ],
      2,
    ),
    decision(
      'Le dicen que su azúcar está «un poco alta» y que debe moverse más. ¿Por dónde empieza?',
      [
        [
          'Camina diez minutos antes de cada turno',
          'Es posible en su rutina, y puede aumentar de a pocos.',
        ],
        ['Promete ir al gimnasio cuando tenga tiempo', 'Ese día puede no llegar nunca.'],
        [
          'Corre una hora el domingo hasta cansarse',
          'Una vez a la semana es poco, y empezar tan fuerte lo puede lesionar.',
        ],
      ],
      0,
    ),
    '<p>Wilfredo cambió la gaseosa por agua y camina con otros taxistas antes del turno. En su siguiente análisis, el azúcar bajó. Sigue con sus controles.</p>',
  ],
  [
    '<p>Amparo tiene 68 años, diabetes, y usa insulina. Pasa el fin de semana en la casa de su hijo Joel, en Huancayo.</p>',
    decision(
      'Salieron a pasear y el almuerzo se atrasó. Amparo suda frío y tiembla, pero conversa. ¿Qué hace Joel?',
      [
        [
          'Le da el jugo con azúcar que lleva en la mochila',
          'Está despierta y puede tragar. Necesita azúcar rápida.',
        ],
        [
          'La apura para llegar pronto al restaurante',
          'Caminar más puede bajarle todavía más el azúcar.',
        ],
        ['Le da agua y un caramelo sin azúcar', 'Ninguno de los dos sube la glucosa.'],
      ],
      0,
    ),
    decision(
      'En la noche hace mucho frío y Amparo pide algo para calentar sus pies. ¿Qué le ofrece?',
      [
        ['Una botella con agua recién hervida', 'Podría quemarse sin sentirlo.'],
        ['Sentarse con los pies cerca de la estufa', 'El calor directo también puede quemarla.'],
        ['Unas medias abrigadas que no aprieten', 'Abrigan sin riesgo de quemaduras.'],
      ],
      2,
    ),
    decision(
      'Al quitarse los zapatos, Joel ve una ampolla en su talón. A ella no le duele. ¿Qué hacen?',
      [
        ['La revientan y le ponen talco', 'Abrirla deja entrar gérmenes.'],
        [
          'La cubren limpia y consultan al día siguiente',
          'Una herida pequeña se cuida mejor cuando se ve temprano.',
        ],
        [
          'Esperan a que Amparo vuelva a su ciudad',
          'Que no duela no significa que no sea importante.',
        ],
      ],
      1,
    ),
    '<p>En la posta curaron la ampolla y revisaron sus zapatos: uno tenía una costura salida. Ahora Amparo pasa la mano por dentro antes de ponérselos.</p>',
  ],
] as const;
