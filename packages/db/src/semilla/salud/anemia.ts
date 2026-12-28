// ANEMIA · T-174 (#627): ficha, lecturas y casos prácticos. Contenido de demostración: un médico lo
// valida antes del uso real.
import { aviso, lista, parrafo, seccion, tabla } from '../lecturas-partes.js';
import { decision } from '../partes.js';
import { CIERRE, demostracion, type FichaSalud } from './comun.js';

export const FICHA: FichaSalud = {
  id: '46270000-0000-4000-8000-000000000010',
  codigo: 'ANEMIA',
  titulo: 'Niños sin anemia',
  categoria: 'Mamá y bebé',
  nivel: 'basico',
  obligatorio: true,
  alto_riesgo: false,
  duracion_min: 18,
  portada: '/muestra/cursos/anemia.jpg',
  descripcion: demostracion(
    'Para mamás, papás y quienes cuidan a niños de 6 a 35 meses: comida con hierro, suplemento bien dado y controles al día.',
  ),
  aprendizajes: [
    'Preparar comidas espesas con alimentos ricos en hierro',
    'Elegir qué acompaña la comida y qué estorba al hierro',
    'Dar el suplemento solo como lo indicó el personal de salud',
    'Llevar al día los controles de crecimiento y de hemoglobina',
  ],
  habilidades: ['Cocinar con hierro', 'Dar bien el suplemento', 'Seguir los controles'],
};

export const LECTURAS = [
  [
    parrafo(
      'La anemia más común en los niños aparece cuando <strong>les falta hierro</strong>. Sin hierro, la sangre lleva menos oxígeno. El niño se cansa, se enferma más y le cuesta aprender.',
    ),
    seccion(
      '1. A veces no se nota',
      parrafo(
        'Puede estar pálido, con sueño, sin ganas de jugar o con poco apetito. Pero muchos niños con anemia <strong>se ven bien</strong>, y un niño gordito también puede tenerla. Por eso se mide la hemoglobina en sus controles.',
      ),
    ),
    seccion(
      '2. Desde los seis meses: leche materna y comida espesa',
      lista(
        'Sigue con la <strong>leche materna</strong>, de preferencia hasta los dos años o más.',
        'Empieza con comida <strong>espesa, aplastada con tenedor</strong>. Si se cae de la cuchara, está muy aguada.',
        'Aumenta de a pocos la cantidad, y pasa de aplastado a picado.',
        'Antes del año, <strong>sin sal, sin azúcar y sin miel</strong>. La miel puede causar una enfermedad grave a esa edad.',
      ),
    ),
    seccion(
      '3. Un alimento con hierro cada día',
      tabla(
        ['Se aprovecha más (origen animal)', 'Se aprovecha menos (necesita ayuda)'],
        ['Sangrecita y bazo', 'Lentejas, pallares y frejoles'],
        ['Hígado de pollo o de res', 'Espinaca y acelga'],
        ['Bonito, caballa y anchoveta', 'Quinua y cereales con hierro'],
        ['Carnes rojas y pollo oscuro', 'Huevo'],
      ),
      parrafo(
        'Todo va <strong>bien cocido</strong> y picadito. La betarraga y los extractos rojos no curan la anemia: el color no es hierro.',
      ),
    ),
    seccion(
      '4. Qué lo ayuda y qué lo estorba',
      tabla(
        ['Ayuda', 'Estorba'],
        ['Mandarina, naranja, papaya, maracuyá', 'Té, café e infusiones con la comida'],
        ['Un poco de carne junto con la menestra', 'Llenarlo de leche antes de comer'],
        ['Agua para tomar', 'Gaseosas y golosinas'],
      ),
    ),
    seccion(
      '5. Ideas para la semana',
      lista(
        'Puré de papa con sangrecita.',
        'Camote aplastado con hígado de pollo.',
        'Lentejas espesas con bazo y gajos de mandarina.',
        'Puré de zapallo con bonito bien desmenuzado, sin espinas.',
      ),
    ),
    seccion(
      '6. Si no quiere comer',
      parrafo(
        'Ofrécele poquito, sin obligarlo. Un bebé puede necesitar <strong>muchos intentos</strong> para aceptar un sabor. Come con él, háblale y apaga el televisor. Si está enfermo, ofrécele más seguido y consulta.',
      ),
    ),
    ...CIERRE,
  ],
  [
    parrafo(
      'Entre los 6 y los 35 meses, el niño crece muy rápido y necesita mucho hierro. A veces la comida sola no alcanza. Por eso, en sus controles pueden indicarle un <strong>suplemento</strong>, para prevenir o para tratar.',
    ),
    seccion(
      '1. Los controles',
      lista(
        'En el control de crecimiento y desarrollo (<strong>CRED</strong>) lo pesan, lo tallan, revisan su desarrollo y sus vacunas.',
        'Le miden la hemoglobina con una gotita de sangre. Pregunta <strong>cuándo le toca la primera vez</strong> y cada cuánto se repite.',
        'Si viven en altura, el personal de salud ajusta el resultado. No lo compares con el de otro niño.',
      ),
    ),
    seccion(
      '2. El hierro, solo como te lo indicaron',
      parrafo(
        'La cantidad depende de su edad, su peso y su análisis. Por eso no se comparte el frasco ni se copia lo que toma otro niño. Antes de salir del consultorio, pregunta:',
      ),
      lista(
        '¿Cuánto le doy y con qué lo mido?',
        '¿A qué hora, y qué tan separado de la leche y las comidas?',
        '¿Hasta cuándo?',
        '¿Qué hago si lo vomita o si olvido un día?',
      ),
    ),
    seccion(
      '3. Lo que puede pasar',
      tabla(
        ['Qué ves', 'Qué haces'],
        ['Caca oscura', 'Es esperable. Sigue igual'],
        [
          'Estreñimiento, náuseas o rechazo',
          'No lo dejes. Consulta: pueden ajustar la forma de darlo',
        ],
        ['Vómitos repetidos o mucho decaimiento', 'Busca atención pronto'],
        [
          'Tomó más de lo indicado',
          '<strong>Ve a emergencias de inmediato</strong> y lleva el frasco',
        ],
      ),
      parrafo('Los olvidos no se compensan con doble cantidad.'),
    ),
    seccion(
      '4. Guárdalo seguro',
      lista(
        'Cerrado, en alto y lejos de los niños.',
        'En su envase, nunca en una botella de gaseosa.',
        'Fíjate en la fecha de vencimiento.',
      ),
    ),
    seccion(
      '5. Hasta el final',
      parrafo(
        'A las pocas semanas puede verse mejor. Todavía falta: el cuerpo tiene que <strong>llenar sus reservas</strong>. Completa el tiempo indicado y ve al control. Al terminar, sigue con comida rica en hierro para que la anemia no regrese.',
      ),
    ),
    seccion(
      '6. También la mamá',
      parrafo(
        'Durante el embarazo y después del parto, la mamá también puede tener anemia. En sus controles le indican qué tomar. Cuidar su hierro es cuidar las reservas del bebé.',
      ),
    ),
    aviso(
      '<strong>Un truco simple:</strong> pega un calendario en la refrigeradora y marca cada día que le diste su hierro. Llévalo al control.',
    ),
    ...CIERRE,
  ],
] as const;

export const CASOS = [
  [
    '<p>Maribel cuida a su nieta Luana, de nueve meses, mientras los papás trabajan. Luana ya se sienta sola y quiere probar todo lo que hay en la mesa.</p>',
    decision(
      'Hoy hay sopa de res con papa y zapallo. ¿Cómo le sirve a Luana?',
      [
        [
          'Solo el caldo, que ahí queda todo lo bueno',
          'El caldo tiene poco hierro. Lo que alimenta está en lo sólido.',
        ],
        [
          'La carne bien picada con el zapallo aplastado',
          'Queda espeso y lleva hierro de origen animal.',
        ],
        [
          'La papa entera, para que la agarre ella misma',
          'No lleva hierro y un trozo grande la puede atorar.',
        ],
      ],
      1,
    ),
    decision(
      'Al terminar, Luana mira la taza de té de su abuela. ¿Qué le ofrece Maribel?',
      [
        [
          'Un poquito de té con bastante agua',
          'Aunque sea poco, estorba al hierro que acaba de comer.',
        ],
        ['Una galleta dulce remojada en leche', 'Le quita el hambre y casi no tiene hierro.'],
        ['Unos trocitos de papaya bien madura', 'Es suave y su vitamina C ayuda.'],
      ],
      2,
    ),
    decision(
      'Una vecina dice: «Luana está gordita, ella no puede tener anemia». ¿Qué piensa Maribel?',
      [
        ['Igual hay que medirle la hemoglobina', 'El peso no muestra cuánto hierro tiene.'],
        [
          'Tiene razón, con ese peso ya no hace falta',
          'Un niño con buen peso también puede tener anemia.',
        ],
        [
          'Mejor darle extracto de betarraga, por si acaso',
          'La betarraga no la previene. Hay que hacer el análisis.',
        ],
      ],
      0,
    ),
    '<p>Maribel pegó en la cocina una lista con siete platos espesos, uno para cada día. El favorito de Luana es el camote con hígado.</p>',
  ],
  [
    '<p>A Ian, de 14 meses, le encontraron anemia en su control. Le indicaron hierro y una cita en un mes. Sus papás, Rubén y Katy, se turnan para dárselo.</p>',
    decision(
      'Rubén no recuerda si Katy ya se lo dio hoy. No logra ubicarla. ¿Qué hace?',
      [
        [
          'Se lo da igual, para no perder el día',
          'Podría recibir el doble. De más, el hierro es peligroso.',
        ],
        ['Le da solo la mitad, por si acaso', 'Sigue siendo una cantidad que nadie indicó.'],
        [
          'Espera a confirmar, y desde hoy lo anotan',
          'Un día sin tomarlo es menos riesgoso que tomarlo dos veces.',
        ],
      ],
      2,
    ),
    decision(
      'Ian está estreñido desde hace unos días. ¿Qué hacen?',
      [
        [
          'Consultan sin dejar pasar más días',
          'Pueden ajustar la forma de darlo y orientarlos con la comida.',
        ],
        ['Dejan el hierro hasta que se le pase', 'Suspenderlo sin avisar retrasa su mejoría.'],
        ['Le dan un laxante que tienen en casa', 'Las medicinas de adultos pueden hacerle daño.'],
      ],
      0,
    ),
    decision(
      'Al mes, Ian corre por toda la casa. El control es mañana, pero coincide con un cumpleaños. ¿Qué hacen?',
      [
        [
          'No van, porque se nota que ya está curado',
          'Verse bien no confirma que la hemoglobina subió.',
        ],
        ['Van temprano y luego al cumpleaños', 'El control muestra si el tratamiento funciona.'],
        ['Lo dejan para cuando se acabe el frasco', 'Si algo no va bien, se enterarían tarde.'],
      ],
      1,
    ),
    '<p>La hemoglobina de Ian subió. Todavía le falta completar el tiempo indicado. En la refrigeradora hay un calendario con una carita feliz por cada día cumplido.</p>',
  ],
] as const;
