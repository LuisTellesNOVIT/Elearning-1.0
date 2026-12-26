/**
 * Guías de las charlas de 5 minutos del «Modo charla» (T-147 #580, RN-ACT-12): una por curso. Son
 * un apoyo opcional para quien dicta; no cambian la API, el curso base ni el registro.
 */
export interface GuiaCharla {
  /** Código del curso, p. ej. «LOTO». */
  codigo: string;
  /** Llena «Tema» (200 caracteres como máximo). */
  titulo: string;
  /** La idea central, en una frase. */
  idea: string;
  /** Qué llevar o mostrar. */
  mostrar: readonly string[];
  /** Cinco pasos. */
  guion: readonly { minuto: string; titulo: string; decir: readonly string[] }[];
  preguntas: readonly { pregunta: string; respuesta: string }[];
  /** Cuándo se detiene el trabajo; se lee después de «Detén el trabajo si…». */
  parar: string;
  /** Lo que el grupo acuerda. */
  compromiso: string;
}

/** Los textos requieren el visto bueno de un especialista en SST (#386). */
export const GUIAS_CHARLA: readonly GuiaCharla[] = [
  {
    codigo: 'SST',
    titulo: 'Reportar a tiempo evita el próximo accidente',
    idea: 'El incidente que hoy no lastimó a nadie es el aviso del accidente de mañana.',
    mostrar: ['Una foto de un peligro real de tu área', 'El formato o canal para reportar'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con un caso',
        decir: [
          'Hace poco algo cayó, resbaló o falló aquí y nadie salió herido.',
          'Si no lo contamos, va a volver a pasar.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Qué se reporta',
        decir: [
          'Un peligro: algo que puede causar daño, como un cable pelado.',
          'Un incidente: algo que pasó y pudo lastimar a alguien.',
          'Un accidente, aunque parezca leve.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Cómo se reporta',
        decir: [
          'Asegura la zona primero.',
          'Avisa en ese momento: qué viste, dónde y qué hiciste.',
          'No busques culpables: buscamos la causa.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Miremos nuestra área',
        decir: [
          'Cada uno mira alrededor y dice un peligro que ve ahora.',
          'Anotamos quién lo corrige y para cuándo.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Una caja cae cerca de alguien y no lo toca. ¿Se reporta?',
        respuesta: 'Sí. Es un incidente y la próxima vez puede golpear a alguien.',
      },
      {
        pregunta: '¿Te pueden sancionar por reportar?',
        respuesta: 'No. La Ley 29783 protege a quien reporta.',
      },
    ],
    parar: 'hay un peligro grave e inminente para ti o para otros. La ley te respalda.',
    compromiso: 'Hoy cada uno reporta al menos un peligro que vea.',
  },
  {
    codigo: 'EPP',
    titulo: 'Revisa tu EPP antes de usarlo',
    idea: 'El EPP solo protege si es el correcto, está sano y te queda bien.',
    mostrar: ['Un casco, unos lentes y unos guantes en buen estado', 'Un EPP dañado para comparar'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con el equipo',
        decir: [
          'Muestra el EPP dañado y pregunta: ¿lo usarían?',
          'El EPP es la última barrera. Si falla, no queda otra.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Qué mirar',
        decir: [
          'Casco: sin fisuras, con la suspensión firme y dentro de su vida útil.',
          'Lentes: sin rayaduras y con protección lateral.',
          'Guantes: del tipo que pide la tarea y sin agujeros.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Cómo usarlo',
        decir: [
          'Ajústalo a tu talla y combina bien los equipos.',
          'Debajo de la careta también van los lentes.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Revisión en parejas',
        decir: [
          'Cada uno revisa el EPP de su compañero durante un minuto.',
          'Lo dañado se separa ahora y se pide el cambio.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Tu casco recibió un golpe fuerte y se ve bien. ¿Lo usas?',
        respuesta: 'No. Puede tener un daño que no se ve. Pide el cambio.',
      },
      { pregunta: '¿Quién paga el EPP?', respuesta: 'La empresa. Nunca el trabajador.' },
    ],
    parar: 'te falta un EPP de la tarea o está dañado.',
    compromiso: 'Reviso mi EPP todos los días antes de empezar y pido el cambio si falla.',
  },
  {
    codigo: 'ALT',
    titulo: 'Antes de subir: anclaje, arnés y rescate',
    idea: 'Si no sabemos cómo bajar a un compañero colgado, no se sube.',
    mostrar: ['Un arnés y una línea con amortiguador', 'El permiso de trabajo en altura del día'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Cuánto creen que se demora en llegar un rescate de afuera?',
          'Una persona colgada del arnés empeora en minutos.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Tres revisiones',
        decir: [
          'Arnés: costuras, hebillas y anillos sanos. Si ya detuvo una caída, se retira.',
          'Anclaje: aprobado, resistente y, si se puede, sobre la cabeza.',
          'Espacio libre: que no golpees abajo si caes.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Siempre conectado',
        decir: [
          'Con doble línea: engancha la segunda y recién suelta la primera.',
          'Herramientas amarradas y zona de abajo cerrada.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'El plan de rescate',
        decir: [
          'Di quién rescata, con qué equipo y por dónde.',
          'Señala en el lugar dónde están los equipos.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Te puedes anclar a una tubería gruesa?',
        respuesta: 'No. Solo a un anclaje aprobado para detener caídas.',
      },
      {
        pregunta: '¿Qué haces si quedas colgado?',
        respuesta: 'Mueve las piernas o apóyalas en las cintas de alivio mientras te rescatan.',
      },
    ],
    parar: 'hay viento fuerte o lluvia, falta el permiso o nadie sabe cómo rescatar.',
    compromiso: 'Nadie sube sin permiso, arnés revisado y plan de rescate.',
  },
  {
    codigo: 'LOTO',
    titulo: 'Bloquea, etiqueta y comprueba',
    idea: 'Apagar no es bloquear: tu candado es tu vida y la llave la tienes tú.',
    mostrar: [
      'Un candado, una tarjeta y un dispositivo de bloqueo',
      'El procedimiento de bloqueo de una máquina del área',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con un caso',
        decir: [
          'Un compañero limpia una faja apagada. Otro llega y la enciende.',
          '¿Qué lo habría evitado? Un candado.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Los pasos',
        decir: [
          'Avisa a quienes usan el equipo.',
          'Apaga y aísla todas las energías: eléctrica, aire, aceite, gravedad y calor.',
          'Pon tu candado y tu tarjeta. Cada persona pone el suyo.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Comprueba la energía cero',
        decir: [
          'Libera lo que quedó guardado: purga, descarga, bloquea lo que puede caer.',
          'Aleja a todos, intenta arrancar y deja el mando en apagado.',
          'En electricidad, mide con un detector probado.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'En nuestra máquina',
        decir: [
          'Señalen juntos cada fuente de energía de un equipo del área.',
          'Digan dónde va el candado de cada una.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Puedes prestar la llave de tu candado?',
        respuesta: 'No. Cada uno retira su propio candado.',
      },
      {
        pregunta: '¿Basta con la tarjeta si no hay candado?',
        respuesta: 'No. La tarjeta avisa, pero no impide encender.',
      },
    ],
    parar: 'falta un candado, no conoces todas las energías o la máquina se mueve en la prueba.',
    compromiso: 'No meto las manos sin mi candado puesto y la energía cero comprobada.',
  },
  {
    codigo: 'INC',
    titulo: 'Tacho encendido: ¿apago o salgo?',
    idea: 'El extintor es para un fuego que recién empieza y con una salida a tu espalda.',
    mostrar: ['El extintor del área, sin descargarlo', 'El plano de evacuación'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Dónde está el extintor más cercano? Señálenlo sin moverse.',
          '¿Y la salida más cercana?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Primero avisa',
        decir: [
          'Activa la alarma o llama a la brigada. Bomberos: 116.',
          'Recién después piensa en el extintor.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Cómo se usa',
        decir: [
          'Jala el seguro, apunta a la base, presiona y barre.',
          'Empieza a 2 o 3 metros, con la salida a tu espalda.',
          'Agua nunca en equipos con energía ni en líquidos que arden.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Revisen el extintor',
        decir: [
          'Aguja en verde, precinto puesto, sin obstáculos y tarjeta al día.',
          'Lean en la etiqueta para qué clases sirve.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Usaste un extintor y el fuego sigue creciendo. ¿Traes otro?',
        respuesta: 'No. Sal, cierra la puerta sin llave y avisa.',
      },
      {
        pregunta: '¿Cómo sales por un pasillo con humo?',
        respuesta: 'Agachado, donde el aire es más limpio. Si puedes, usa otra ruta.',
      },
    ],
    parar: 'el fuego llega al techo, el humo no te deja ver o no tienes salida.',
    compromiso: 'Mantengo libres los extintores y las salidas de mi área.',
  },
  {
    codigo: 'RCP',
    titulo: 'Compañero en el suelo: asegura, llama y comprime',
    idea: 'Las manos de quien está cerca salvan más que esperar la ambulancia. Esta charla no reemplaza la práctica con un instructor certificado.',
    mostrar: [
      'Un maniquí o una almohada firme para practicar',
      'La ubicación del desfibrilador (DEA) y del botiquín',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: ['Si alguien se desploma aquí, ¿quién llama, quién trae el DEA y quién comprime?'],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Asegura y llama',
        decir: [
          'Mira si la zona es segura. Si hay electricidad, corta la energía.',
          'Toca sus hombros y háblale fuerte.',
          'Si no responde y no respira normal, llama al 106 con el altavoz.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Comprime',
        decir: [
          'Manos en el centro del pecho y brazos rectos.',
          'De 5 a 6 cm de profundidad, de 100 a 120 por minuto.',
          'Cambien cada 2 minutos y usen el DEA apenas llegue.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Si se atraganta',
        decir: [
          'No puede hablar ni toser: 5 golpes en la espalda y 5 compresiones en el abdomen.',
          'En un embarazo avanzado, las compresiones van en el pecho.',
          'Si deja de responder, inicien la RCP.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Solo da bocanadas. ¿Está respirando?',
        respuesta: 'No es respiración normal. Llama y comprime.',
      },
      {
        pregunta: '¿El DEA lo puede usar cualquiera?',
        respuesta: 'Sí. Se enciende y se sigue su voz.',
      },
    ],
    parar: 'la zona no es segura: primero protégete.',
    compromiso: 'Sé dónde están el DEA y el botiquín, y el número 106.',
  },
  {
    codigo: 'PREV',
    titulo: 'Primero elimina, al final el EPP',
    idea: 'El mejor control es el que quita el peligro, no el que confía en tu suerte.',
    mostrar: ['Un ATS o IPERC de una tarea del día'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con un caso',
        decir: [
          'Todos los días alguien sube a leer un medidor en lo alto.',
          '¿Le damos un arnés o bajamos el medidor?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'El orden',
        decir: [
          '1. Eliminar. 2. Sustituir. 3. Ingeniería: guardas, barandas, extractores.',
          '4. Señales, procedimientos y capacitación. 5. EPP.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Antes de la tarea',
        decir: [
          'Miren el lugar, no copien el ATS de ayer.',
          'Por cada paso: qué puede pasar y qué lo evita.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Con nuestra tarea',
        decir: [
          'Elijan un peligro de hoy y busquen un control más alto que el EPP.',
          'Anoten quién lo pide y cuándo.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Un cartel controla un hueco en el piso?',
        respuesta: 'No. Avisa, pero el hueco sigue ahí. Hay que taparlo o cercarlo.',
      },
      {
        pregunta: 'El permiso está firmado y cambió el clima. ¿Sigues?',
        respuesta: 'No. Se detiene y se evalúa otra vez.',
      },
    ],
    parar: 'la tarea cambió y el ATS o el permiso ya no la describe.',
    compromiso: 'Antes de pedir EPP, preguntamos si el peligro se puede eliminar.',
  },
  {
    codigo: 'CONF',
    titulo: 'Nadie entra a rescatar sin equipo',
    idea: 'El aire que desmayó a tu compañero también puede desmayarte a ti.',
    mostrar: ['Un detector de gases', 'El permiso de ingreso (PETAR)'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con un caso',
        decir: [
          'Un trabajador se desmaya en un pozo y otro baja a ayudarlo.',
          'Ahora son dos víctimas. Así ocurren muchas de estas muertes.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Antes de entrar',
        decir: [
          'Permiso firmado, energías bloqueadas y ventilación.',
          'Mide desde afuera: oxígeno, inflamables y tóxicos. Arriba, al medio y abajo.',
          'Oxígeno entre 19.5 % y 23.5 %. Inflamables por debajo del 10 % del LEL.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'El vigía',
        decir: [
          'Se queda siempre afuera y no hace otra tarea.',
          'Lleva la cuenta de quién está dentro y habla con ellos.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Si algo pasa',
        decir: [
          'Suena la alarma o alguien se marea: salen todos.',
          'Activen el rescate. Saquen a la persona con el trípode, sin entrar.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'No huele a nada. ¿El aire es seguro?',
        respuesta: 'No se sabe. La falta de oxígeno y el monóxido no huelen. Mide.',
      },
      { pregunta: 'Ayer midió bien. ¿Hoy entras?', respuesta: 'No sin medir otra vez.' },
    ],
    parar: 'no hay vigía, medición, permiso o equipo de rescate listo.',
    compromiso: 'Si alguien cae adentro, aviso y no entro.',
  },
  {
    codigo: 'MATPEL',
    titulo: 'Lee la etiqueta antes de abrir',
    idea: 'Si no sabes qué es, no lo abras, no lo huelas y no lo mezcles.',
    mostrar: ['Un envase con etiqueta y su hoja de seguridad'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: ['Muestra una botella de gaseosa: ¿qué pasaría si aquí guardamos solvente?'],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Lee la etiqueta',
        decir: [
          'Busca los pictogramas y la palabra «Peligro» o «Atención».',
          'La hoja de seguridad dice qué EPP usar y qué hacer si te cae encima.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Guarda y trasvasa bien',
        decir: [
          'Todo envase con su etiqueta.',
          'Oxidantes lejos de inflamables, y ácidos lejos de bases.',
          'Lejía con ácido suelta un gas tóxico.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Si se derrama',
        decir: [
          'Aléjate, avisa y aísla la zona, con el viento a tu espalda.',
          'Solo lo contiene quien conoce el producto y tiene el EPP.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Te salpica en los ojos. ¿Qué haces?',
        respuesta: 'Lávalos con agua al menos 15 minutos y pide atención médica.',
      },
      {
        pregunta: '¿El absorbente usado va al tacho común?',
        respuesta: 'No. Es residuo peligroso.',
      },
    ],
    parar: 'el envase no tiene etiqueta o no tienes el EPP de la hoja de seguridad.',
    compromiso: 'No uso ningún producto sin etiqueta.',
  },
  {
    codigo: 'MANDEF',
    titulo: 'La vuelta de 360° antes de arrancar',
    idea: 'Un minuto alrededor del vehículo evita un atropello.',
    mostrar: ['El vehículo que se usará', 'La lista de verificación'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con el punto ciego',
        decir: [
          'Una persona se agacha detrás del vehículo, apagado y con la llave afuera.',
          'Desde el asiento, ¿alguien la ve?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'La vuelta',
        decir: [
          'Llantas, luces, fugas, espejos y personas alrededor.',
          'Adentro: cinturones, bocina, frenos y equipos de emergencia.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'En la ruta',
        decir: [
          '3 segundos de distancia. Más con lluvia, polvo o carga.',
          'Celular: detente en un lugar seguro y recién contesta.',
          'Cerca de equipos pesados: pide permiso por radio y espera la respuesta.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Hoy, en nuestra ruta',
        decir: ['Digan el punto más peligroso del recorrido y cómo lo pasarán.'],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Los frenos fallan y tu destino está a 500 metros. ¿Vas?',
        respuesta: 'No. El vehículo queda fuera de servicio.',
      },
      {
        pregunta: 'En una bajada larga, ¿pones neutro?',
        respuesta: 'Nunca. Marcha baja y freno de motor.',
      },
    ],
    parar: 'los frenos, las llantas o las luces fallan, o tienes sueño.',
    compromiso: 'No muevo el vehículo sin mi vuelta de 360°.',
  },
  {
    codigo: 'RESP',
    titulo: 'El respirador correcto y bien sellado',
    idea: 'Un filtro para polvo no detiene los vapores, y ninguno de los dos da oxígeno.',
    mostrar: ['Un respirador con filtro y otro con cartucho'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza comparando',
        decir: ['Pasa los dos respiradores: ¿cuál sirve para lijar y cuál para pintar?'],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Elige bien',
        decir: [
          'Polvo y humo: filtro para partículas.',
          'Solventes: cartucho para vapores orgánicos.',
          'Donde falta oxígeno, solo un equipo que da aire limpio.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Comprueba el sello',
        decir: [
          'Afeitado en la zona del borde.',
          'Tapa las entradas e inhala: debe pegarse a la cara.',
          'Hazlo cada vez que te lo pones.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Cuídalo',
        decir: ['Lávalo con agua y jabón, sin los filtros.', 'Guárdalo seco, en bolsa cerrada.'],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Sientes el olor con el respirador puesto. ¿Qué haces?',
        respuesta: 'Sal de la zona, revisa el sello y cambia el cartucho.',
      },
      { pregunta: '¿Se puede prestar?', respuesta: 'No. Es personal y del tamaño de tu cara.' },
    ],
    parar: 'no sella, no sabes qué hay en el aire o puede faltar oxígeno.',
    compromiso: 'Compruebo el sello cada vez que me lo pongo.',
  },
  {
    codigo: 'RUIDO',
    titulo: 'Si debes gritar, ya hay demasiado ruido',
    idea: 'El oído no duele al dañarse y lo perdido no vuelve.',
    mostrar: ['Tapones de espuma para cada asistente', 'Unas orejeras'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una prueba',
        decir: [
          'Hablen a un metro, en la zona de trabajo.',
          'Si tienen que gritar, hace falta protección.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Cuánto es demasiado',
        decir: [
          '85 dB(A) es el límite para 8 horas.',
          'Cada 3 dB más, el tiempo permitido baja a la mitad: a 88, son 4 horas.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Ponte el tapón',
        decir: [
          'Manos limpias. Enróllalo, estira la oreja hacia arriba y atrás, e insértalo.',
          'Sostenlo mientras se expande. Tu voz debe oírse hueca.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Practiquen',
        decir: ['Cada uno se coloca sus tapones y su pareja revisa.'],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Te quitas un tapón un minuto para hablar?',
        respuesta: 'No. Usa señas o sal de la zona.',
      },
      {
        pregunta: 'Al salir oyes tapado y mañana ya oyes bien. ¿Es normal?',
        respuesta: 'Es un aviso de daño. Repórtalo.',
      },
    ],
    parar: 'la protección está dañada o el ruido subió de repente.',
    compromiso: 'Me pongo la protección antes de entrar, no adentro.',
  },
  {
    codigo: 'ERGO',
    titulo: 'Levanta con las piernas, no con la espalda',
    idea: 'Antes de levantar, pregunta si se puede empujar, dividir o pedir ayuda.',
    mostrar: ['Una caja liviana para practicar', 'Una carretilla'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿A quién le duele la espalda al terminar el turno?',
          'Ese dolor se reporta: es un aviso.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Antes de levantar',
        decir: [
          '¿Cuánto pesa? Hasta 25 kg los hombres y 15 kg las mujeres, según la R.M. 375-2008-TR.',
          '¿Puedo usar una carretilla? ¿El camino está libre?',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'La técnica',
        decir: [
          'Pies separados, rodillas dobladas y espalda recta.',
          'Carga pegada al cuerpo.',
          'Para girar, mueve los pies, no la cintura.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Practiquen',
        decir: [
          'Dos personas levantan la caja y el grupo corrige.',
          'Terminen estirando suave cuello, hombros y manos.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿La faja lumbar te deja levantar más?',
        respuesta: 'No. No reemplaza la técnica ni la ayuda mecánica.',
      },
      {
        pregunta: 'La caja pesa poco, pero la levantas cien veces. ¿Hay riesgo?',
        respuesta: 'Sí. Repetir también lesiona. Pide rotación y pausas.',
      },
    ],
    parar: 'la carga pasa el límite, no se puede agarrar bien o sientes dolor.',
    compromiso: 'Pido ayuda o uso carretilla cuando la carga lo necesita.',
  },
  {
    codigo: 'FATIGA',
    titulo: 'Con sueño no se opera',
    idea: 'Un microsueño dura segundos y no avisa, ni a los expertos.',
    mostrar: ['Nada: basta con un lugar tranquilo'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con honestidad',
        decir: [
          'Cada uno levanta los dedos: ¿cuántas horas durmió anoche?',
          'Quien dirige empieza primero.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Las señales',
        decir: [
          'Bostezos seguidos, ojos pesados, cabeceo.',
          'No recordar los últimos minutos o salirse del carril.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Lo que no sirve',
        decir: [
          'Música fuerte, ventana abierta o agua en la cara no quitan el sueño.',
          'El café ayuda un rato, pero no reemplaza dormir.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Lo que sí sirve',
        decir: [
          'Detente en un lugar seguro y avisa.',
          'Una siesta de 15 a 20 minutos, si está autorizada.',
          'Dormir de 7 a 9 horas.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Tomas un jarabe que da sueño. ¿Cuándo avisas?',
        respuesta: 'Antes de empezar a operar.',
      },
      {
        pregunta: '¿Se castiga a quien avisa que está cansado?',
        respuesta: 'No. Si se castiga, nadie vuelve a avisar.',
      },
    ],
    parar: 'cabeceas, se te cierran los ojos o no recuerdas el último tramo.',
    compromiso: 'Aviso antes de operar si no descansé.',
  },
  {
    codigo: 'DATOS',
    titulo: 'Piensa antes de hacer clic',
    idea: 'El engaño te apura. Tú, detente y comprueba.',
    mostrar: ['Un correo falso impreso, sin datos reales'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con el correo',
        decir: ['Muestra el correo falso: ¿qué les parece raro?'],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Las señales',
        decir: [
          'Te apura o te amenaza.',
          'El remitente tiene una dirección extraña.',
          'Te pide tu clave o un pago urgente.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Qué hacer',
        decir: [
          'No abras el enlace. Avisa a TI.',
          'Confirma por otro canal: llama al número que ya conoces.',
          'Nadie de la empresa necesita tu clave.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Los datos de tus compañeros',
        decir: [
          'No envíes listas con DNI por WhatsApp.',
          'Bloquea la pantalla y recoge lo que imprimes.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Hiciste clic y no pasó nada. ¿Avisas?',
        respuesta: 'Sí, de inmediato. El daño puede no verse.',
      },
      {
        pregunta: 'Enviaste una lista a la persona equivocada y dice que la borró. ¿Avisas?',
        respuesta: 'Sí. Es un incidente y se reporta.',
      },
    ],
    parar: 'un mensaje te pide clave, código o dinero con urgencia.',
    compromiso: 'Ante la duda, llamo antes de hacer clic.',
  },
  {
    codigo: 'RISST',
    titulo: 'El reglamento es para todos',
    idea: 'Las reglas valen igual para el gerente, el contratista y la visita.',
    mostrar: ['El reglamento interno de SST (RISST)', 'El mapa de riesgos del área'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Quién recibió su copia del reglamento?',
          'Anota a quien le falta: la empresa debe entregársela.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Tus derechos',
        decir: [
          'Recibir EPP y capacitación sin costo.',
          'Conocer los riesgos de tu puesto.',
          'Parar ante un peligro grave e inminente.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Tus obligaciones',
        decir: [
          'Cumplir las reglas y usar bien el EPP.',
          'Reportar peligros e incidentes.',
          'No operar equipos sin capacitación ni anular sus seguros.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Una regla de nuestra área',
        decir: [
          'Lean juntos una regla del reglamento que se aplique hoy.',
          'Digan qué la hace difícil de cumplir y cómo resolverlo.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Un jefe entra sin casco a una zona obligatoria. ¿Se le dice?',
        respuesta: 'Sí. El reglamento también lo obliga a él.',
      },
      {
        pregunta: 'El sensor detiene la máquina a cada rato. ¿Se anula?',
        respuesta: 'No. Se avisa para que lo revisen.',
      },
    ],
    parar: 'te piden una tarea para la que no estás capacitado.',
    compromiso: 'Cumplo la regla aunque nadie me esté mirando.',
  },
  {
    codigo: 'TCAL',
    titulo: 'La chispa que sigue viva',
    idea: 'El incendio puede empezar cuando la soldadura ya terminó.',
    mostrar: ['El permiso de trabajo en caliente', 'Un extintor y una manta ignífuga'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Se puede hacer en frío? Con pernos o corte manual.',
          'Si se puede, no hay chispa ni permiso.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Prepara el área',
        decir: [
          'Permiso firmado en el lugar.',
          'Retira lo que arde a 11 metros. Lo que no se mueve, cúbrelo con manta ignífuga.',
          'Tapa rejillas y huecos: la chispa cae a otro nivel.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'El vigía de fuego',
        decir: [
          'Solo vigila, con el extintor y un medio para dar la alarma.',
          'Puede detener el trabajo.',
          'Si las chispas caen a otro piso, hace falta otro vigía ahí.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Al terminar',
        decir: [
          'El vigía se queda el tiempo que fija el permiso, nunca menos de 30 minutos.',
          'Revisa también abajo y al otro lado de la pared.',
          'Cilindros cerrados y permiso cerrado.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'El tambor está vacío y seco. ¿Lo sueldas?',
        respuesta: 'No. Los vapores que quedan pueden explotar.',
      },
      {
        pregunta: '¿El soldador puede ser su propio vigía?',
        respuesta: 'No. Detrás de la careta no ve dónde caen las chispas.',
      },
    ],
    parar: 'falta el vigía, el extintor o el permiso, o sientes olor a gas.',
    compromiso: 'Nadie se va hasta que el vigía cumpla su tiempo.',
  },
  {
    codigo: 'EVAC',
    titulo: 'Mi ruta, mi punto de reunión',
    idea: 'Conoce hoy tu salida: en la emergencia no hay tiempo de buscarla.',
    mostrar: ['El plano de evacuación del área'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza caminando',
        decir: [
          'Señalen la salida más cercana y la ruta alterna.',
          'Si pueden, recorran juntos la ruta hasta el punto de reunión.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'En un sismo',
        decir: [
          'No corran. Vayan a la zona segura interna, lejos de ventanas y estantes.',
          'Si no llegan, agáchense, cúbranse y sujétense.',
          'Evacúen cuando termine el movimiento.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'En un incendio',
        decir: [
          'Dejen todo y salgan por la ruta señalizada. Nunca por el ascensor.',
          'Con humo, avancen agachados.',
          'Toquen la puerta con el dorso de la mano antes de abrir.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Afuera',
        decir: [
          'Repórtense y avisen si falta alguien.',
          'Nadie vuelve hasta que la brigada lo autorice.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Falta tu amigo en el conteo y sabes dónde estaba. ¿Entras?',
        respuesta: 'No. Avisa a la brigada dónde estaba.',
      },
      { pregunta: '¿A qué número llamas?', respuesta: 'Bomberos 116, SAMU 106 y Policía 105.' },
    ],
    parar: 'una ruta está bloqueada: despéjenla antes de seguir trabajando.',
    compromiso: 'Mantengo libre la ruta y sé quién necesita apoyo para salir.',
  },
  {
    codigo: 'MANOS',
    titulo: 'Antes de meter la mano, bloquea',
    idea: 'Ningún apuro vale un dedo: si se mueve, corta o gira, tu mano no entra.',
    mostrar: [
      'Una herramienta en buen estado y una dañada',
      'Una máquina del área, apagada y con sus guardas',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Qué no podrías hacer mañana sin tu mano derecha?',
          '¿Quién se golpeó o se cortó una mano este año? ¿Lo reportó?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Revisa la herramienta',
        decir: [
          'Pasa la herramienta dañada y pregunta: ¿qué tiene de malo?',
          'Mango flojo, boca gastada o punta rota: tarjeta de «No usar» y aviso.',
          'La pieza va en una prensa, nunca en la palma.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Frente a la máquina',
        decir: [
          'Señalen, sin tocar, dónde puede atrapar.',
          'Guardas puestas, mangas ajustadas, sin anillos ni reloj.',
          'Cerca de partes que giran, sin guantes.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Si se atasca',
        decir: [
          'El botón de parada no impide que otro la encienda.',
          'El personal autorizado bloquea, libera la energía y verifica. Recién ahí mete la mano.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Puedes usar guantes gruesos cerca de un eje que gira?',
        respuesta: 'No. El eje puede jalar el guante, y tu mano con él.',
      },
      { pregunta: '¿Se reporta un corte pequeño?', respuesta: 'Sí. El próximo puede ser grave.' },
    ],
    parar: 'falta una guarda, falla un sensor o la herramienta está dañada.',
    compromiso: 'No quito guardas y no meto la mano en una máquina sin bloquearla.',
  },
  {
    codigo: 'ORDEN',
    titulo: 'Piso libre y seco: nadie se cae',
    idea: 'Lo que dejas en el piso «por un momento» es la caída de otro.',
    mostrar: ['El pasillo más transitado del área', 'Una señal de piso mojado y un trapeador'],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Quién resbaló o tropezó aquí este mes?',
          '¿Lo reportaron? Sin lesión también se avisa.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Por qué nos caemos',
        decir: [
          'Resbalón: el zapato no agarra. Agua, grasa o polvo.',
          'Tropiezo: el pie choca con algo. Cables, cajas o mangueras.',
          'La prisa, el celular y la poca luz lo empeoran.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Qué hacemos con un líquido',
        decir: [
          'Si no sabes qué es: aléjate, aísla la zona y avisa.',
          'Si es agua: cuida el paso, señaliza, recoge y seca.',
          'Retira la señal cuando el piso esté seco.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Caminemos el pasillo',
        decir: [
          'Recorran juntos el pasillo y señalen lo que sobra.',
          'Retiren ahora lo que puedan. Lo demás, con responsable y fecha.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Basta con poner la señal de piso mojado?',
        respuesta: 'No. La señal avisa, pero el peligro se quita secando.',
      },
      {
        pregunta: '¿Puedes dejar una caja frente al extintor por cinco minutos?',
        respuesta: 'No. Extintores y salidas están siempre libres.',
      },
    ],
    parar: 'hay un líquido desconocido en el piso o una salida está bloqueada.',
    compromiso: 'Antes de irme, dejo mi área libre, seca y ordenada.',
  },
  {
    codigo: 'SOL',
    titulo: 'Agua, sombra y descanso antes de sentirnos mal',
    idea: 'Con sol y calor no se aguanta: se previene. El que avisa a tiempo termina bien el turno.',
    mostrar: [
      'El pronóstico del índice UV de hoy (página web del Senamhi)',
      'Un vaso y el bidón de agua del área',
      'Un casco con cubrenuca y unos lentes oscuros de seguridad',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Quién se ha sentido mareado trabajando al sol? ¿Qué hizo?',
          'El sol quema antes de que arda la piel, y la sed llega tarde.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Primero, la hora y la sombra',
        decir: [
          'Evitamos el sol directo de 10 a 4. En la Sierra, desde las 9.',
          'Lo que no se puede mover de hora se hace con toldo y rotando.',
          'Las nubes no nos protegen del todo.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Agua, ropa y bloqueador',
        decir: [
          'Un vaso de agua cada 15 a 20 minutos, aunque no haya sed.',
          'Manga larga, cubrenuca en el casco y lentes con filtro UV.',
          'Bloqueador FPS 30 o más, cada 2 horas, en la piel descubierta.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Miremos nuestra área',
        decir: [
          'Señalen dónde está el agua, dónde está la sombra y quién es la pareja de cada uno.',
          'Digan quién es nuevo o vuelve de vacaciones: empieza de a pocos.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Un compañero está confundido y tiene la piel muy caliente. ¿Qué hacemos?',
        respuesta:
          'Es un golpe de calor. Llamamos al 106 y lo enfriamos de inmediato: sombra, agua fría y aire. No le damos de beber y no lo dejamos solo.',
      },
      {
        pregunta: 'Hoy está nublado. ¿Usamos la protección?',
        respuesta: 'Sí. La radiación UV pasa entre las nubes.',
      },
    ],
    parar:
      'no hay agua fresca cerca, no hay dónde descansar en la sombra o alguien se siente mal por el calor.',
    compromiso: 'Hoy tomo agua seguido, descanso en la sombra y cuido a mi pareja de trabajo.',
  },
  {
    codigo: 'INCID',
    titulo: 'Cuenta los hechos y busquemos la causa',
    idea: 'Un buen reporte dice qué pasó. Una buena investigación corrige por qué pasó.',
    mostrar: [
      'El formato o canal de reporte de la empresa',
      'Una foto de un incidente real ya corregido, sin nombres ni rostros',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con un caso',
        decir: [
          'Cuenta el incidente de la foto en tres frases: qué pasó, dónde y qué se hizo.',
          'Pregunta: ¿qué habría ocurrido si nadie avisaba?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Qué hacemos apenas ocurre',
        decir: [
          'Protegemos la zona y ayudamos a quien lo necesite.',
          'Avisamos de inmediato al supervisor.',
          'No movemos nada, salvo para ayudar o evitar otro daño.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Hechos, no opiniones',
        decir: [
          '«El piso estaba mojado» es un hecho. «Fue un descuido» es una opinión.',
          'Decimos qué pasó, dónde, a qué hora, quién lo vio y qué se hizo.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Practiquemos el «¿por qué?»',
        decir: [
          'Con el caso de la foto, el grupo pregunta «¿por qué?» hasta llegar a algo que se pueda corregir.',
          'Digan una medida, quién la hace y para cuándo.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'El informe dice «se distrajo». ¿Ya terminó la investigación?',
        respuesta: 'No. Falta saber qué hay que corregir en el trabajo para que no se repita.',
      },
      {
        pregunta: '¿Por qué hay que avisar de inmediato?',
        respuesta:
          'Porque el peligro sigue ahí y las evidencias se pierden. Además, si es un incidente peligroso, la empresa tiene 24 horas como máximo para notificarlo al Ministerio de Trabajo.',
      },
    ],
    parar: 'ocurrió un incidente y la zona todavía no está asegurada.',
    compromiso: 'Si algo pasó o pudo pasar, aviso en ese momento y cuento solo los hechos.',
  },
  {
    codigo: 'IPERC',
    titulo: 'Los peligros de hoy se miran hoy',
    idea: 'El IPERC y el ATS protegen cuando describen la tarea real y se corrigen si algo cambia.',
    mostrar: [
      'El IPERC del puesto o el mapa de riesgos del área',
      'El formato de ATS de la empresa, en blanco',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con la tarea de hoy',
        decir: [
          'Nombra una tarea que el grupo hará hoy.',
          'Pregunta: ¿qué es distinto hoy: el lugar, el clima, el equipo o las personas?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Peligro, riesgo y control',
        decir: [
          'El peligro es lo que puede causar daño. El riesgo es lo que puede pasar.',
          'Atendemos primero lo más probable y lo más grave.',
          'Primero buscamos eliminar el peligro. El EPP es la última barrera.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Controles que se comprueban',
        decir: [
          '«Tener cuidado» no se puede verificar. «Cerrar el paso con barreras», sí.',
          'Antes de empezar, miramos que cada control esté puesto.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Practiquemos',
        decir: [
          'Con la tarea de hoy, el grupo dice un paso, un peligro y un control.',
          'Comparen con el IPERC del puesto. ¿Falta algo? Anótenlo y avisen.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'El ATS ya está firmado y empieza a llover. ¿Qué hacemos?',
        respuesta:
          'Paramos, revisamos el ATS y aseguramos los controles antes de seguir. Las condiciones cambiaron.',
      },
      {
        pregunta: '¿Cada cuánto se actualiza el IPERC?',
        respuesta:
          'Una vez al año como mínimo, y también cuando cambian las condiciones de trabajo o cuando hubo daños a la salud.',
      },
    ],
    parar: 'cambió algo que el ATS no consideró o falta un control.',
    compromiso: 'Miro mi tarea antes de empezar y, si algo cambia, paro y aviso.',
  },
  {
    codigo: 'ESTRES',
    titulo: 'Hablemos de lo que nos desgasta en el trabajo',
    idea: 'El estrés no es debilidad. Si el trabajo desgasta, primero se corrige el trabajo.',
    mostrar: [
      'La programación de turnos o de tareas de la semana',
      'Un cartel con la Línea 113, opción 5',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con respeto',
        decir: [
          'Hoy hablamos del trabajo, no de la vida privada de nadie.',
          'Nadie está obligado a contar algo personal.',
          'El estrés le puede pasar a cualquiera.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Lo que desgasta',
        decir: [
          'Demasiada carga, turnos sin aviso, funciones confusas, poco apoyo, gritos o burlas.',
          'Son factores de riesgo psicosocial: se corrigen, igual que una guarda que falta.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Las señales',
        decir: [
          'Dolor de cabeza, malestar de estómago, dormir mal, irritarse o no poder concentrarse.',
          'Si varias se juntan o duran, busca a un profesional de la salud.',
          'No le pongas un diagnóstico a nadie.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Miremos la semana',
        decir: [
          'Con la programación a la vista, pregunta: ¿en qué momento se junta demasiado trabajo?',
          'Elijan una mejora, quién la hace y para cuándo.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Recuerda dónde está el número de ayuda y lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Notas a un compañero muy distinto. ¿Qué haces?',
        respuesta:
          'Me acerco en privado, le digo lo que noté, lo escucho sin juzgar y le ofrezco acompañarlo a pedir ayuda.',
      },
      {
        pregunta: '¿Y si alguien dice que quiere hacerse daño?',
        respuesta:
          'Lo tomo en serio, no lo dejo solo y pido ayuda: al 106 si el peligro es inmediato, o a la Línea 113, opción 5.',
      },
    ],
    parar:
      'alguien dice que quiere hacerse daño o está tan agotado que no puede trabajar con seguridad.',
    compromiso: 'Hoy digo a tiempo lo que me desgasta y escucho sin juzgar a quien me lo cuenta.',
  },
  {
    codigo: 'HOSTIG',
    titulo: 'El respeto no se negocia: conoce el canal de quejas',
    idea: 'La responsabilidad es de quien hostiga. A quien lo vive se le escucha y se le protege.',
    mostrar: [
      'El canal y el formato de queja de la empresa',
      'El nombre de quien recibe las quejas en Recursos Humanos',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con reglas claras',
        decir: [
          'Hablaremos con respeto y sin bromas.',
          'No contaremos casos reales ni nombres. Quien necesite hablar puede buscarme después, a solas.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Qué es',
        decir: [
          'Es una conducta sexual o sexista que la persona no desea.',
          'Una sola vez puede bastar, y no hace falta que haya dicho que no.',
          'También cuenta en un viaje, en una celebración o por el celular.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'No es excusa',
        decir: [
          'Decir «era una broma» o «siempre fue así» no cambia lo que pasó.',
          'La ropa o el silencio de una persona no son un permiso.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Muestra el canal',
        decir: [
          'La queja va a Recursos Humanos, de palabra o por escrito. También puede presentarla un testigo.',
          'La empresa ofrece atención en 1 día hábil y dicta medidas de protección en 3 días hábiles como máximo.',
          'La Línea 1819 del Ministerio de Trabajo orienta gratis.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo, sin pedir ejemplos personales.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'La persona no dijo nada. ¿Puede ser hostigamiento?',
        respuesta:
          'Sí. No hace falta un rechazo expreso. Muchas personas callan por miedo o por sorpresa.',
      },
      {
        pregunta: 'Viste una conducta así. ¿Qué haces?',
        respuesta:
          'Me acerco en privado a la persona afectada, le ofrezco acompañarla e informo lo que vi, con reserva.',
      },
    ],
    parar:
      'alguien está siendo hostigado o se siente en riesgo: primero se protege a la persona y se avisa.',
    compromiso: 'No celebro ni callo una falta de respeto: acompaño y aviso.',
  },
  {
    codigo: 'COMITE',
    titulo: 'Tu comité te representa: cuéntale lo que ves',
    idea: 'El comité o el supervisor de SST puede ayudar a corregir un peligro si lo conoce y le hace seguimiento.',
    mostrar: [
      'Los nombres de los representantes de los trabajadores ante el comité, o del supervisor de SST',
      'Un acuerdo o una inspección reciente, sin datos personales',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con una pregunta',
        decir: [
          '¿Quién sabe el nombre de quien nos representa en seguridad y salud?',
          'Presenta a la persona o di su nombre y cómo encontrarla.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Qué hace',
        decir: [
          'Con 20 trabajadores o más, hay un comité. Con menos, un supervisor de SST.',
          'Los trabajadores eligen a sus representantes con voto secreto.',
          'Vigila, inspecciona y propone medidas. No está para sancionar.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'De un aviso a una solución',
        decir: [
          'Lee un acuerdo reciente: qué se hará, quién y para cuándo.',
          'Si ya venció la fecha, cuenta si se cumplió. Si no lo sabes, dilo y averígualo.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Miremos nuestra área',
        decir: [
          'Durante un minuto, cada uno mira arriba, abajo y alrededor.',
          'Digan un hallazgo con su lugar exacto. Alguien lo anota y lo entrega hoy.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Cuándo termina una inspección?',
        respuesta: 'Cuando el peligro está controlado y alguien lo comprobó en el lugar.',
      },
      {
        pregunta: '¿Qué debe decir un buen acuerdo?',
        respuesta: 'Qué se hará, quién se encarga y para cuándo.',
      },
    ],
    parar: 'encuentras un peligro inminente: no esperes a la reunión ni al informe.',
    compromiso: 'Conozco a quien me representa y le aviso de los peligros que veo.',
  },
  {
    codigo: 'LIDER',
    titulo: 'Primero pregunta, después corrige',
    idea: 'Si algo se hace de forma insegura, busquemos qué lo hizo difícil y corrijamos eso.',
    mostrar: [
      'Una herramienta o un paso de la tarea que al grupo le cueste usar o cumplir',
      'Un reporte del equipo que ya tenga respuesta, sin nombres',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza por ti',
        decir: [
          'Cuenta una vez en que alguien te corrigió a tiempo y te sirvió.',
          'Di: «Si me ven sin mi equipo de protección, díganmelo. Se los voy a agradecer».',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Para qué observamos',
        decir: [
          'Observamos la tarea, no a la persona. No es para sancionar.',
          'Miramos el lugar, las herramientas, el ritmo y el método.',
          'Las faltas graves siguen otro camino: el reglamento interno.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Pregunta y escucha',
        decir: [
          'Muestra la herramienta o nombra el paso.',
          'Pregunta: «¿Qué hace difícil trabajar seguro aquí?». Espera la respuesta.',
          'Anota lo que digan, sin discutirlo.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Acuerden un cambio',
        decir: [
          'Elijan uno solo: qué se hará, quién y para cuándo.',
          'Reconoce una acción segura que viste esta semana. Di qué viste, con permiso de esa persona.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Vemos a alguien en peligro grave. ¿Conversamos o detenemos?',
        respuesta:
          'Primero detenemos la tarea y alejamos a todos. Conversamos cuando estén a salvo.',
      },
      {
        pregunta: '¿Qué pasa si paro la tarea por un peligro inminente?',
        respuesta:
          'Está bien parar: la Ley 29783 lo respalda en su artículo 63. Avisa, y no se reanuda hasta reducir o controlar el riesgo.',
      },
    ],
    parar: 'alguien está en peligro grave o falta un control, aunque haya apuro.',
    compromiso: 'Pregunto antes de juzgar, cumplo lo que acuerdo y vuelvo a ver.',
  },
  {
    codigo: 'IZAJE',
    titulo: 'Una sola guía y nadie debajo',
    idea: 'Un izaje seguro empieza en el piso: aparejos revisados, zona cerrada y una sola persona que da las señales.',
    mostrar: [
      'Una eslinga y un grillete en buen estado, y uno retirado de uso',
      'El código de señales acordado en la obra o planta',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Encuentren el daño',
        decir: [
          'Pasa la eslinga retirada, sin decir qué tiene.',
          'Pregunta: ¿la usarían? ¿Qué daño ven?',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Antes de levantar',
        decir: [
          'Sabemos cuánto pesa la carga y si la grúa y las eslingas la resisten.',
          'Lo dañado se separa y se avisa. No se repara con nudos ni alambre.',
          'Cerramos la zona. Si hay cables eléctricos, el prevencionista evalúa antes.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Durante el izaje',
        decir: [
          'Una sola persona autorizada da las señales, a la vista del operador.',
          'Nadie se queda ni pasa por donde la carga puede caer.',
          'Una duda es una parada.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Practiquemos la parada',
        decir: [
          'Muestra la señal de parada del código de tu obra o planta. Todos la repiten.',
          'Recuerda: cualquiera puede darla y se obedece de inmediato.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: '¿Quién puede dar la señal de parada?',
        respuesta:
          'Cualquiera que vea un peligro. El operador la obedece de inmediato. Las demás señales las da solo el señalero autorizado.',
      },
      {
        pregunta: 'La carga está quieta en el aire. ¿Puedo pasar por debajo?',
        respuesta:
          'No. Quieta también puede caer. Se espera a que esté apoyada o se toma otro camino.',
      },
    ],
    parar:
      'hay un aparejo dañado, alguien dentro de la zona, una señal que no se entiende o viento que mueve la carga.',
    compromiso: 'No paso bajo una carga y, si veo un peligro, doy la parada.',
  },
  {
    codigo: 'EXCAV',
    titulo: 'La tierra no avisa',
    idea: 'Nadie entra a una zanja sin protección y sin la revisión de la persona responsable.',
    mostrar: [
      'El permiso de excavación y el plano de redes de hoy',
      'La zanja de la obra, desde atrás de las barreras, o una foto',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Miren la zanja',
        decir: [
          'Desde atrás de las barreras o con la foto, pregunta: ¿qué podría hacer caer esa pared?',
          'Comenta: un metro cúbico de tierra puede pesar tanto como un auto.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Antes de excavar',
        decir: [
          'Ubicamos las redes de agua, desagüe, gas y electricidad.',
          'Si aparece una tubería o un cable, paramos todo, nos alejamos y avisamos.',
          'La tierra y las máquinas van lejos del borde.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Antes de entrar',
        decir: [
          'La protección está puesta y la persona responsable revisó hoy.',
          'La escalera está sujeta y sobresale del borde. Arriba se queda un asistente.',
          'Nadie se queda dentro cuando trabaja la máquina o se rellena.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Practiquemos la salida',
        decir: [
          'Di: «Hay una grieta nueva». Cada uno explica por dónde sale y a quién avisa.',
          'Si alguien queda atrapado: no entramos, alejamos a todos y llamamos al 116 y al 106.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Lean juntos el compromiso.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'Llovió después de la revisión. ¿Podemos entrar?',
        respuesta:
          'No todavía. La lluvia cambia el terreno. La persona responsable revisa otra vez antes de que alguien entre.',
      },
      {
        pregunta: 'La zanja es baja y solo falta un minuto de trabajo. ¿Hace falta revisarla?',
        respuesta: 'Sí. Una zanja baja también se puede derrumbar, y un minuto basta.',
      },
    ],
    parar:
      'hay grietas, agua o tierra que cae, falta la protección o aparece una red que nadie esperaba.',
    compromiso: 'No entro a una zanja sin protección ni revisión, aunque sea por un minuto.',
  },
  {
    codigo: 'MONTAC',
    titulo: 'Si no te vio, no cruces',
    idea: 'El peatón va primero, pero cruza solo cuando el montacargas se detuvo y le dieron el paso.',
    mostrar: [
      'Un plano o una foto de la planta con las rutas y los cruces',
      'La lista de revisión del montacargas, si la empresa tiene uno',
    ],
    guion: [
      {
        minuto: '0:00 – 1:00',
        titulo: 'Empieza con un cruce',
        decir: [
          'Señala en el plano el cruce más transitado.',
          'Pregunta: ¿alguien tuvo un susto ahí? Escucha sin buscar culpables.',
        ],
      },
      {
        minuto: '1:00 – 2:00',
        titulo: 'Si caminas',
        decir: [
          'Ruta marcada, sin celular ni audífonos.',
          'En esquinas y puertas: detente y mira.',
          'Cruza cuando el equipo se detenga y te den el paso.',
        ],
      },
      {
        minuto: '2:00 – 3:00',
        titulo: 'Dónde nunca estar',
        decir: [
          'Debajo de las horquillas, aunque estén vacías.',
          'Entre el equipo y una pared, un estante o un camión.',
          'Subido al equipo como pasajero.',
        ],
      },
      {
        minuto: '3:00 – 4:00',
        titulo: 'Si operas',
        decir: [
          'Solo con entrenamiento y autorización de la empresa. Esta charla no habilita.',
          'Revisa antes de usar. Con un defecto, no se usa y se avisa.',
          'Carga baja, bocina en los cruces y las personas primero.',
          'Al dejarlo: horquillas al piso, freno, motor apagado y sin llave.',
        ],
      },
      {
        minuto: '4:00 – 5:00',
        titulo: 'Pregunta y cierra',
        decir: [
          'Haz las dos preguntas de abajo y escucha antes de responder.',
          'Elijan un punto ciego de la planta para mejorar y anoten quién lo reporta.',
        ],
      },
    ],
    preguntas: [
      {
        pregunta: 'El montacargas bajó la velocidad y tocó la bocina. ¿Ya puedo cruzar?',
        respuesta: 'Todavía no. Espera a que se detenga y te den el paso.',
      },
      {
        pregunta: 'La bocina no suena, pero el equipo anda bien. ¿Se usa?',
        respuesta:
          'No. Se avisa y queda fuera de servicio hasta que lo repare personal autorizado.',
      },
    ],
    parar: 'el equipo tiene un defecto, la ruta está tapada o hay personas en la zona de maniobra.',
    compromiso: 'Camino por la ruta marcada y no cruzo hasta que me den el paso.',
  },
];

/** La charla no guarda la guía: se reconoce porque el tema es igual al título. */
export const guiaPorTema = (tema: string): GuiaCharla | null =>
  GUIAS_CHARLA.find((g) => g.titulo === tema.trim()) ?? null;
