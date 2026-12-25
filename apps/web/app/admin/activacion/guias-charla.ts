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
];

/** La charla no guarda la guía: se reconoce porque el tema es igual al título. */
export const guiaPorTema = (tema: string): GuiaCharla | null =>
  GUIAS_CHARLA.find((g) => g.titulo === tema.trim()) ?? null;
