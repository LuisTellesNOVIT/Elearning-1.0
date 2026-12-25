// Lecturas de RESP, RUIDO, ERGO, FATIGA y EVAC en 2 partes (T-130 #551). Contenido de muestra: cubren lo
// que pregunta la evaluación final y un especialista en seguridad las valida antes del uso real (#386).
import { MAS, aviso, lista, parrafo, seccion, tabla } from './lecturas-partes.js';

export const LECTURAS_SALUD = {
  RESP: [
    [
      parrafo(
        'Lo que respiras en el trabajo puede dañar tus pulmones <strong>sin que lo veas</strong>. Primero, reconoce qué hay en el aire.',
      ),
      seccion(
        '1. Qué puede haber en el aire',
        tabla(
          ['Contaminante', 'Qué es', 'Ejemplo'],
          [
            '<strong>Polvo</strong>',
            'Partículas sólidas que se desprenden de un material',
            'Cortar concreto, moler, perforar',
          ],
          [
            '<strong>Humo metálico</strong>',
            'Partículas muy finas de metal que se funde y se enfría',
            'Soldadura',
          ],
          ['<strong>Neblina</strong>', 'Gotas muy pequeñas de líquido', 'Pintar con pistola'],
          ['<strong>Vapor</strong>', 'La forma gaseosa de un líquido', 'Solventes'],
          [
            '<strong>Gas</strong>',
            'Se mezcla con el aire y puede no tener olor',
            'Monóxido de carbono',
          ],
        ),
        parrafo(
          'Las tres primeras son <strong>partículas</strong>. Las más finas llegan a lo profundo del pulmón, aunque el aire se vea limpio.',
        ),
      ),
      seccion(
        '2. El daño a la salud',
        lista(
          'La <strong>neumoconiosis</strong> aparece cuando el polvo se acumula en los pulmones.',
          'La sílice causa <strong>silicosis</strong>. El asbesto causa <strong>asbestosis</strong> y cáncer.',
          'Son enfermedades irreversibles, pero <strong>se pueden prevenir</strong>.',
        ),
      ),
      seccion(
        '3. Cuánto es demasiado',
        parrafo(
          'El <strong>valor límite permisible</strong> es la concentración máxima permitida en el aire del trabajo. En el Perú lo fija el D.S. 015-2005-SA.',
        ),
        tabla(
          ['Límite', 'Qué indica'],
          ['TWA', 'El promedio para una jornada de 8 horas'],
          ['STEL', 'El máximo durante 15 minutos'],
          ['IDLH', 'Un ambiente inmediatamente peligroso para la vida o la salud'],
        ),
        lista(
          'Se mide con un equipo colocado cerca de tu zona de respiración.',
          'El límite es un máximo, no una meta: la exposición debe ser la más baja posible.',
        ),
      ),
      seccion(
        '4. Controla antes de ponerte el respirador',
        '<ol><li><strong>Sustituye</strong> el producto por uno menos tóxico.</li><li>Instala <strong>extracción</strong> en el punto donde sale el contaminante.</li><li><strong>Humedece</strong> el polvo.</li><li>Usa el <strong>respirador</strong>: es la última barrera.</li></ol>',
      ),
      aviso(
        '<strong>¿Falta oxígeno?</strong> Los filtros no agregan oxígeno. Solo entra personal autorizado, con un equipo que suministra aire limpio.',
      ),
      MAS,
    ],
    [
      parrafo(
        'El mejor respirador no sirve si no es el correcto o si no <strong>sella en tu cara</strong>.',
      ),
      seccion(
        '1. Elige según el contaminante',
        parrafo(
          'Se elige según el <strong>tipo de contaminante, su concentración y el nivel de oxígeno</strong>. La etiqueta y el color dicen contra qué protege, según el código NIOSH.',
        ),
        tabla(
          ['Filtro o cartucho', 'Contra qué protege'],
          ['N95', 'Al menos el 95 % de las partículas no aceitosas'],
          ['P100, magenta', 'Al menos el 99.97 % de las partículas, incluso con aceite'],
          ['Cartucho negro', 'Vapores orgánicos, como los solventes'],
          ['Cartucho blanco', 'Gases ácidos'],
          ['Cartucho verde', 'Amoniaco'],
        ),
        lista(
          'En los filtros, <strong>N</strong> no resiste el aceite, <strong>R</strong> es resistente y <strong>P</strong> es a prueba de aceite.',
          'Un respirador <strong>purificador</strong> filtra el aire del ambiente. Uno de <strong>suministro</strong> te da aire limpio de otra fuente.',
          'El de cara completa protege también los ojos y protege más que el de media cara.',
          'Una mascarilla quirúrgica no es un respirador: no sella.',
        ),
      ),
      seccion(
        '2. La prueba de ajuste',
        lista(
          'Comprueba que <strong>ese modelo y esa talla</strong> sellan en tu cara. Antes, una evaluación médica confirma que puedes usarlo.',
          'Se repite cada año, si cambias de modelo o talla, o si cambia tu rostro: peso, cirugía facial o dental.',
          '<strong>Cualitativa:</strong> avisas si percibes un sabor u olor de prueba. <strong>Cuantitativa:</strong> un equipo mide cuántas partículas entran.',
          'La barba, las patillas de los lentes bajo el borde y las bandas estiradas rompen el sello.',
        ),
      ),
      seccion(
        '3. Verifica el sello cada vez que te lo pones',
        '<ol><li><strong>Presión negativa:</strong> tapa las entradas de aire e inhala. La pieza debe hundirse un poco.</li><li><strong>Presión positiva:</strong> tapa la válvula de exhalación y exhala suave. La pieza se infla un poco y no sale aire por los bordes.</li><li>Si hay fugas, ajústalo y repite.</li></ol>',
      ),
      seccion(
        '4. Cuándo cambiar y cómo cuidar',
        tabla(
          ['Situación', 'Qué haces'],
          ['Cuesta respirar o el filtro está dañado', 'Cambia el filtro'],
          ['Sientes olor o irritación', 'Sal de la zona y cambia el cartucho'],
          ['Según el programa de la empresa', 'Cambia los cartuchos aunque no sientas olor'],
          ['Válvula deformada', 'Retíralo de uso y pide el repuesto'],
        ),
        lista(
          'Revisa bandas, válvulas y pieza facial antes de usarlo.',
          'Lávalo <strong>después de cada uso</strong>, sin los filtros, con agua tibia y jabón neutro. Nada de solventes.',
          'Guárdalo limpio, seco y sin aplastar, en una bolsa cerrada. Los cartuchos nuevos, en su empaque.',
          'Es personal. No lo dejes colgado del cuello en el área de trabajo.',
          'El desechable se bota cuando está sucio, dañado o cuesta respirar.',
        ),
      ),
      aviso(
        'Tu empresa debe tener un <strong>programa de protección respiratoria</strong>: evaluación, selección, pruebas de ajuste, capacitación y mantenimiento.',
      ),
      MAS,
    ],
  ],
  RUIDO: [
    [
      parrafo(
        'La pérdida auditiva por ruido avanza <strong>sin dolor y sin que lo notes</strong>. Es permanente: no se cura con descanso.',
      ),
      seccion(
        '1. Cuándo un sonido es peligroso',
        parrafo(
          'Depende de <strong>dos cosas</strong>: qué tan fuerte es y cuánto tiempo pasas expuesto. Se mide en decibeles, dB(A).',
        ),
        lista(
          'Señal práctica: debes gritar para que te oigan a un metro.',
          'Fuentes comunes: compresoras, esmeriles, amoladoras y martillos neumáticos.',
          'Algunos solventes también dañan el oído y se suman al ruido. Se llaman <strong>ototóxicos</strong>.',
        ),
      ),
      seccion(
        '2. El límite: 85 dB en 8 horas',
        parrafo(
          'Por cada <strong>3 dB más</strong>, la energía del sonido se duplica y el tiempo permitido baja a la mitad (R.M. 375-2008-TR).',
        ),
        tabla(
          ['Nivel', 'Tiempo máximo'],
          ['85 dB(A)', '8 horas'],
          ['88 dB(A)', '4 horas'],
          ['91 dB(A)', '2 horas'],
          ['94 dB(A)', '1 hora'],
        ),
        lista(
          'Los decibeles no se suman como números comunes: dos máquinas de 85 dB producen cerca de 88 dB.',
          'Al aire libre, si duplicas la distancia, el nivel baja unos 6 dB.',
        ),
      ),
      seccion(
        '3. Cómo se mide',
        tabla(
          ['Equipo', 'Qué mide'],
          ['Sonómetro', 'El ruido de un lugar'],
          [
            'Dosímetro',
            'Lo que recibe una persona en su jornada. 100 % es la dosis máxima; 200 % es el doble',
          ],
        ),
        parrafo('Lo hace personal competente, con equipos calibrados.'),
      ),
      seccion(
        '4. Primero, controla la fuente',
        '<ol><li><strong>Reemplaza</strong> o <strong>encierra</strong> la máquina ruidosa.</li><li>Pon silenciadores y soportes antivibratorios, y dale mantenimiento: las piezas sueltas hacen más ruido.</li><li><strong>Rota</strong> los puestos para reducir el tiempo de exposición.</li><li>Usa <strong>protección auditiva</strong>.</li></ol>',
      ),
      seccion(
        '5. Escucha a tu cuerpo',
        lista(
          'Oídos tapados o una baja pasajera de la audición: son un aviso. Si se repite, el daño queda.',
          'Un zumbido se llama <strong>tinnitus</strong>. Repórtalo.',
          'El ruido también causa estrés y cansancio, y no te deja oír las alarmas.',
          'La <strong>audiometría</strong> de ingreso es la base para comparar las siguientes. Evita el ruido alto en las horas previas.',
          'Si tu audición bajó, el médico ocupacional te evalúa y se revisan los controles.',
        ),
      ),
      aviso(
        '<strong>Círculo azul con orejeras:</strong> la protección es obligatoria, aunque el ruido no te moleste.',
      ),
      MAS,
    ],
    [
      parrafo(
        'Un protector mal puesto deja pasar el ruido. Con la técnica correcta, <strong>sí te protege</strong>.',
      ),
      seccion(
        '1. Elige el tuyo',
        tabla(
          ['Protector', 'Ventaja', 'Cuidado'],
          ['Tapón de espuma', 'Liviano, cómodo con casco y lentes', 'Se bota al terminar el turno'],
          ['Tapón reutilizable', 'Se lava y se guarda en su estuche', 'Agua, jabón suave y secar'],
          [
            'Orejeras',
            'Rápidas de poner y se ven de lejos',
            'Con casco, usa las que llevan adaptador',
          ],
        ),
        lista(
          'El algodón y los audífonos de música <strong>no protegen</strong>.',
          'El <strong>NRR</strong> indica cuánto reduce el ruido. En la práctica, la protección real es menor.',
          '¿Te causan dolor? Repórtalo para probar otro tipo o talla.',
        ),
      ),
      seccion(
        '2. Coloca bien un tapón de espuma',
        '<ol><li>Lávate las manos: la suciedad puede causar una infección.</li><li>Enróllalo hasta que quede delgado.</li><li>Pasa el otro brazo por detrás de la cabeza y estira la oreja hacia arriba.</li><li>Insértalo y sostenlo con el dedo hasta que se expanda.</li><li>Comprueba: tu voz se oye hueca y el ruido baja.</li></ol>',
        parrafo('Para sacarlo, gíralo despacio. Un jalón brusco puede lastimar el tímpano.'),
      ),
      seccion(
        '3. Coloca bien las orejeras',
        lista(
          'Retira el cabello y evita los lentes gruesos: rompen el sello.',
          'Las copas cubren toda la oreja.',
          'Revisa que las almohadillas no estén rotas ni duras, la diadema tenga tensión y las copas no tengan fisuras. Si algo falla, pide el cambio.',
        ),
      ),
      seccion(
        '4. Úsalos todo el tiempo',
        lista(
          'Quitártelos unos minutos reduce mucho su efecto. Para conversar, sal de la zona.',
          'Comunícate con señas acordadas o radios compatibles.',
          'La <strong>doble protección</strong>, tapón y orejera, se usa en exposiciones muy altas, según la evaluación. No suma los decibeles de ambos: agrega solo unos pocos.',
          'Son personales: no se prestan.',
        ),
      ),
      aviso(
        '<strong>Fuera del trabajo también cuenta.</strong> La música a volumen alto por muchas horas suma al daño.',
      ),
      MAS,
    ],
  ],
  ERGO: [
    [
      parrafo(
        'La <strong>ergonomía</strong> adapta el trabajo a la persona, no al revés. En el Perú la regula la R.M. 375-2008-TR.',
      ),
      seccion(
        '1. Reconoce los factores de riesgo',
        lista(
          '<strong>Postura forzada:</strong> brazos sobre los hombros, tronco doblado, muñeca torcida.',
          '<strong>Movimiento repetitivo:</strong> el mismo gesto muchas veces en la jornada.',
          '<strong>Esfuerzo excesivo:</strong> cargar, empujar o apretar con mucha fuerza.',
          '<strong>Postura estática:</strong> quedarte quieto mucho tiempo también cansa los músculos.',
          '<strong>Vibración:</strong> frecuente en operadores de equipos pesados.',
        ),
        parrafo(
          'Combinados, el riesgo es mucho mayor. La <strong>matriz de factores disergonómicos</strong> ayuda a detectarlos, y métodos como REBA o RULA evalúan las posturas.',
        ),
      ),
      seccion(
        '2. Ajusta tu puesto',
        tabla(
          ['Si trabajas…', 'Cómo debe quedar'],
          ['Sentado', 'Espalda apoyada, con soporte lumbar. Pies en el suelo o en un reposapiés'],
          [
            'Con teclado',
            'Codos cerca del cuerpo, a unos 90°. Muñeca recta y mouse al lado, a la misma altura',
          ],
          [
            'Con pantalla',
            'Borde superior a la altura de los ojos o un poco más abajo. De costado a la ventana',
          ],
          ['De pie', 'Alterna el apoyo de los pies y cambia de postura'],
          ['De pie y con fuerza', 'Superficie un poco más baja que los codos'],
        ),
        lista(
          'La silla regula la altura, el respaldo y el soporte lumbar.',
          'Elige herramientas con mango del tamaño de tu mano, que te dejen la muñeca recta.',
          'Descansa la vista: mira a lo lejos y parpadea.',
        ),
      ),
      seccion(
        '3. Pausas activas',
        lista(
          'Son unos minutos de movimientos suaves de cuello, hombros y manos.',
          'Reducen la fatiga y mejoran la circulación. Debes sentir tensión, <strong>nunca dolor</strong>.',
          'También ayuda <strong>rotar</strong> entre tareas que usan músculos distintos.',
          'No reemplazan un puesto bien diseñado: rediseñar la tarea es lo más efectivo.',
        ),
      ),
      seccion(
        '4. No ignores las señales',
        parrafo(
          'Una <strong>lesión musculoesquelética</strong> daña músculos, tendones, nervios o articulaciones. Por ejemplo, lumbalgia, tendinitis o túnel carpiano.',
        ),
      ),
      aviso(
        '<strong>¿Dolor que no se va, hormigueo o pérdida de fuerza?</strong> Avisa pronto. Es más fácil de tratar y permite corregir el puesto.',
      ),
      MAS,
    ],
    [
      parrafo(
        'La <strong>zona lumbar</strong> es la que más se lesiona al levantar mal una carga. La fuerza la hacen las piernas.',
      ),
      seccion(
        '1. Antes de levantar',
        lista(
          'Mira el peso, los puntos de agarre y el recorrido.',
          '¿No sabes cuánto pesa? Muévela un poco antes de levantarla.',
          '¿El contenido se mueve o está mal repartido? Acomódalo o asegúralo primero.',
        ),
      ),
      seccion(
        '2. El peso máximo',
        tabla(
          ['Quién', 'Hasta'],
          ['Hombres', '25 kg'],
          ['Mujeres y trabajadores adolescentes', '15 kg'],
        ),
        parrafo(
          'Lo fija la R.M. 375-2008-TR para buenas condiciones. Si levantas muchas veces por hora, lejos del cuerpo o desde el suelo, <strong>una carga menor también es riesgosa</strong>.',
        ),
      ),
      seccion(
        '3. La técnica, paso a paso',
        '<ol><li>Acércate y separa los pies.</li><li>Dobla las rodillas, con la espalda recta.</li><li>Agarra firme y pega la carga al cuerpo.</li><li>Levanta con las piernas, sin tirones.</li><li>Para girar, <strong>mueve los pies</strong>, no el tronco.</li><li>Baja la carga igual: doblando las rodillas.</li></ol>',
        lista(
          'No la subas por encima de los hombros: usa una plataforma.',
          'Entre dos personas, una sola da la voz para levantar, avanzar y bajar.',
        ),
      ),
      seccion(
        '4. Mejor, con ayuda mecánica',
        tabla(
          ['Ayuda', 'Para qué sirve'],
          ['Carretilla', 'Llevar cajas. Empújala con las piernas y los brazos cerca del cuerpo'],
          ['Transpaleta', 'Mover parihuelas. Revisa antes las ruedas y el mecanismo'],
          ['Polipasto o tecle', 'Levantar piezas pesadas. Verifica su capacidad'],
          ['Mesa elevadora', 'Trabajar a la altura de la cintura, sin agacharte'],
          ['Montacargas', 'Solo lo opera personal capacitado y autorizado'],
        ),
      ),
      aviso(
        '<strong>La faja lumbar no te da más fuerza.</strong> No reemplaza la técnica ni las ayudas mecánicas. Lo mejor es rediseñar la tarea para no levantar.',
      ),
      MAS,
    ],
  ],
  FATIGA: [
    [
      parrafo(
        'La <strong>fatiga</strong> es un cansancio que reduce tu atención y tu capacidad de reaccionar. Puede afectar tu juicio <strong>sin que te des cuenta</strong>.',
      ),
      seccion(
        '1. De dónde viene',
        lista(
          'Dormir poco o mal: es la causa más común. Las horas que faltan se acumulan como <strong>deuda de sueño</strong>.',
          'Turnos largos y viajes antes de empezar.',
          'Calor y poca agua: la deshidratación baja la concentración.',
          'Tareas monótonas o que exigen mucha atención.',
          'La altura: con menos oxígeno, el sueño es más ligero.',
          'La <strong>apnea del sueño</strong>: ronquidos, pausas al respirar y sueño de día. Tiene tratamiento, como el equipo CPAP.',
        ),
      ),
      seccion(
        '2. Las señales',
        tabla(
          ['En el cuerpo', 'En la conducta'],
          ['Bostezos seguidos y ojos pesados', 'Irritabilidad'],
          ['Cabeceo', 'Dificultad para concentrarte'],
          ['Mirada fija, sin enfocar', 'No recordar los últimos minutos'],
        ),
        parrafo(
          'Salirte del carril sin darte cuenta puede ser un <strong>microsueño</strong>. Dura segundos y llega sin aviso: a 80 km/h, en 3 segundos avanzas más de 60 metros.',
        ),
      ),
      seccion(
        '3. Las horas de más riesgo',
        lista(
          'Tu reloj interno, el <strong>ritmo circadiano</strong>, está hecho para dormir de noche.',
          'El mayor riesgo es de <strong>2 a 6 de la mañana</strong>. También baja la atención después del almuerzo.',
          'Los primeros turnos de noche son los más difíciles: el cuerpo aún no se adapta.',
          'Tras 17 horas despierto, reaccionas como si hubieras bebido alcohol. Tras 24 horas, como con un nivel por encima del permitido.',
        ),
      ),
      seccion(
        '4. Lo que no funciona',
        lista(
          'Subir la música, bajar la ventana, lavarte la cara o tomar energizantes: solo esconden el cansancio un rato.',
          'La fuerza de voluntad y la experiencia tampoco te protegen.',
        ),
      ),
      aviso(
        '<strong>¿Sientes sueño al operar?</strong> Detente en un lugar seguro y avisa. Lo único que quita el sueño es dormir.',
      ),
      parrafo(
        '¿Ves a un compañero cabecear? Avisa al supervisor para que lo evalúe. No es acusar: es prevenir.',
      ),
      MAS,
    ],
    [
      parrafo(
        'Un adulto necesita <strong>de 7 a 9 horas</strong> de sueño al día. Una sola noche buena no recupera una semana mala.',
      ),
      seccion(
        '1. Higiene del sueño',
        tabla(
          ['Ayuda', 'Evita'],
          [
            'Acostarte y levantarte a la misma hora',
            'Café en las horas previas: su efecto dura varias horas',
          ],
          ['Cuarto oscuro, fresco y sin ruido', 'Alcohol: da sueño, pero empeora el descanso'],
          [
            'Ejercicio regular, no justo antes de dormir',
            'El celular y las pantallas antes de acostarte',
          ],
          ['Cena ligera', 'Comidas pesadas'],
        ),
      ),
      seccion(
        '2. Si trabajas de noche',
        lista(
          'Para dormir de día, oscurece el cuarto, reduce el ruido y avisa a tu familia.',
          'En el turno, come ligero y toma agua con regularidad.',
        ),
      ),
      seccion(
        '3. Descansos programados',
        lista(
          'Sirven para recuperar la atención <strong>antes</strong> de que baje. No te los saltes para terminar antes.',
          'En un viaje largo, detente, baja, camina e hidrátate.',
          'Una siesta de <strong>15 a 20 minutos</strong> ayuda. Una más larga puede dejarte torpe al despertar: es la <strong>inercia del sueño</strong>.',
        ),
      ),
      seccion(
        '4. Repórtalo antes de operar',
        parrafo(
          'Dilo antes de empezar si dormiste mal o tomas un medicamento que da sueño, como algunos antialérgicos. El médico ocupacional indica si puedes operar.',
        ),
        parrafo(
          'El supervisor puede darte un descanso, asignarte una tarea sin riesgo crítico o derivarte al médico.',
        ),
      ),
      seccion(
        '5. Lo que hace la empresa',
        lista(
          'Programa turnos con descanso suficiente, en el orden mañana, tarde y noche. Las tareas críticas no van al final de la noche.',
          'Evalúa a los operadores antes del turno: horas dormidas en las últimas 24 y 48 horas, horas despierto y nivel de alerta.',
          'Puede usar detectores de fatiga en las cabinas. Alertan, pero no reemplazan el descanso.',
          'Capacita y recibe los reportes <strong>sin represalias</strong>: si se castiga, nadie avisa.',
        ),
      ),
      aviso(
        '<strong>Reportar la fatiga no es una falta.</strong> Protege tu vida y la de tu equipo.',
      ),
      MAS,
    ],
  ],
  EVAC: [
    [
      parrafo(
        'Las señales te dicen por dónde ir <strong>antes</strong> de que tengas que pensarlo. Sus colores están en la NTP 399.010-1.',
      ),
      seccion(
        '1. Lee el color y la forma',
        tabla(
          ['Señal', 'Qué indica', 'Ejemplo'],
          [
            '<strong>Verde</strong>',
            'Condición segura',
            'Salida, primeros auxilios (cruz blanca), zona segura (S blanca)',
          ],
          [
            '<strong>Roja, rectangular</strong>',
            'Equipo contra incendios',
            'Extintor, gabinete, pulsador de alarma',
          ],
          ['<strong>Círculo rojo con barra</strong>', 'Prohibición', 'Prohibido fumar'],
          [
            '<strong>Triángulo amarillo, borde negro</strong>',
            'Advertencia',
            'Rayo: riesgo eléctrico. Calavera: tóxico',
          ],
          ['<strong>Círculo azul</strong>', 'Obligación', 'Uso obligatorio de casco'],
        ),
        parrafo(
          'Las señales <strong>fotoluminiscentes</strong> se ven aunque se vaya la luz. Las luces de emergencia se encienden solas.',
        ),
      ),
      seccion(
        '2. Conoce tu ruta hoy',
        lista(
          'Busca el plano «Usted está aquí»: muestra tu ubicación y la salida. Aprende también la <strong>ruta alterna</strong>.',
          'Mantén libres las rutas y no tapes las señales.',
          'Las puertas de evacuación no se cierran con llave durante la jornada. En ambientes con más de 50 personas abren en el sentido de la salida.',
          'El punto de reunión está en un lugar abierto, lejos de edificios, cables y tránsito.',
        ),
      ),
      seccion(
        '3. Suena la alarma',
        '<ol><li>Deja todo y sal por la ruta más cercana, estés donde estés.</li><li>Camina rápido, sin correr ni empujar. En la escalera, usa el pasamanos. <strong>Nunca el ascensor.</strong></li><li>Sigue a la brigada: la reconoces por su chaleco o distintivo.</li><li>Acompaña a los visitantes y a quien necesite apoyo. El plan prevé quién ayuda a las personas con discapacidad.</li><li>En el punto de reunión, repórtate y avisa si falta alguien.</li></ol>',
      ),
      seccion(
        '4. Si hay humo o fuego',
        lista(
          'Avanza agachado: el aire más limpio está cerca del piso.',
          'Toca la puerta con el <strong>dorso de la mano</strong>. Si está caliente, no la abras.',
          'Si el humo bloquea la salida, usa la ruta alterna.',
        ),
        tabla(['Emergencia', 'Número'], ['Bomberos', '116'], ['Policía', '105'], ['SAMU', '106']),
      ),
      aviso(
        '<strong>No regreses</strong> por tus cosas ni a buscar a alguien. Avisa a la brigada y vuelve solo cuando lo autoricen, aunque la alarma ya no suene.',
      ),
      MAS,
    ],
    [
      parrafo(
        'Muchas lesiones en un sismo ocurren <strong>al correr</strong> durante el movimiento o por objetos que caen.',
      ),
      seccion(
        '1. Antes: prepárate',
        lista(
          'Ubica la <strong>zona segura interna</strong>: junto a columnas o muros estructurales, lejos de ventanas y sin objetos que puedan caer. Tiene una S blanca sobre verde.',
          'Ten una <strong>mochila de emergencia</strong> para 72 horas: agua, alimentos no perecibles, linterna, radio a pilas, botiquín y documentos.',
          'Participa en los simulacros. INDECI organiza los nacionales. Se mide el tiempo para mejorar lo que retrasa la salida.',
        ),
      ),
      seccion(
        '2. Durante: protégete',
        '<ol><li>Mantén la calma y no corras a la salida.</li><li>Ve a la zona segura más cercana.</li><li>Si no puedes llegar, <strong>agáchate, cúbrete y sujétate</strong>.</li><li>Aléjate de ventanas, vidrios y estantes.</li></ol>',
        parrafo(
          'La escalera <strong>no</strong> es zona segura mientras tiembla. Úsala para salir cuando termine.',
        ),
      ),
      seccion(
        '3. Después: evacúa',
        lista(
          'Sal con calma por la ruta señalizada, atento a las <strong>réplicas</strong>.',
          'No enciendas fósforos ni interruptores: puede haber una fuga de gas. Ventila y avisa.',
          'Ve al punto de reunión, repórtate y espera el <strong>conteo</strong>: así la brigada sabe si falta alguien y dónde buscarlo.',
          'Regresa solo cuando la brigada o la autoridad revise y autorice.',
        ),
      ),
      seccion(
        '4. Si estás en la costa',
        parrafo(
          'Si el sismo fue tan fuerte que no podías mantenerte de pie, puede venir un <strong>tsunami</strong>. No esperes la alerta: ve a una zona alta o alejada del mar por la ruta señalizada.',
        ),
      ),
      seccion(
        '¿Qué hago si…?',
        tabla(
          ['Situación', 'Qué haces'],
          ['Tiembla y estás lejos de la salida', 'Vas a la zona segura interna y te proteges'],
          [
            'Hay una visita contigo',
            'La acompañas hasta el punto de reunión y avisas a la brigada',
          ],
          ['Falta un compañero', 'No regresas: avisas a la brigada'],
        ),
      ),
      aviso('<strong>Hoy mismo:</strong> ubica tu zona segura y tu salida más cercana.'),
      MAS,
    ],
  ],
} satisfies Record<string, [string[], string[]]>;
