// Lecturas de los cursos en 2 partes (T-127). Contenido de muestra: cubren lo que pregunta la evaluación
// final y un especialista en seguridad las valida antes del uso real (#386).
export const lista = (...items: string[]) =>
  `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
export const tabla = (cabeza: string[], ...filas: string[][]) =>
  `<table><thead><tr>${cabeza.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${filas
    .map((f) => `<tr>${f.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;
export const seccion = (titulo: string, ...cuerpo: string[]) =>
  `<h3>${titulo}</h3>${cuerpo.join('')}`;
export const parrafo = (texto: string) => `<p>${texto}</p>`;
export const aviso = (texto: string) => `<blockquote><p>${texto}</p></blockquote>`;
export const MAS = parrafo(
  'Para saber más: <a href="https://www.gob.pe/mtpe">Ministerio de Trabajo y Promoción del Empleo</a>.',
);

export const LECTURAS = {
  SST: [
    [
      parrafo(
        'Prevenir empieza por distinguir dos palabras: <strong>peligro</strong> y <strong>riesgo</strong>.',
      ),
      seccion(
        '1. Peligro y riesgo no son lo mismo',
        tabla(
          ['Palabra', 'Qué es', 'Ejemplo'],
          [
            '<strong>Peligro</strong>',
            'Lo que puede causar daño',
            'Una escalera con un peldaño roto',
          ],
          [
            '<strong>Riesgo</strong>',
            'La probabilidad de ese daño y su gravedad',
            'Caer al subir por esa escalera',
          ],
        ),
        parrafo(
          'Hay peligros físicos (ruido), químicos (solventes) y ergonómicos (posturas forzadas), entre otros.',
        ),
      ),
      seccion(
        '2. El IPERC: identificar, evaluar y controlar',
        lista(
          'Identifica los peligros, evalúa los riesgos y define los controles.',
          'La probabilidad y la severidad, juntas, dan el <strong>nivel de riesgo</strong>.',
          'El riesgo que queda después de los controles se llama <strong>riesgo residual</strong>.',
          'Se actualiza si cambian las condiciones de trabajo o si ocurre un accidente.',
        ),
      ),
      seccion(
        '3. Controla en este orden',
        '<ol><li><strong>Elimina</strong> el peligro.</li><li><strong>Sustitúyelo</strong> por algo menos peligroso.</li><li><strong>Aíslalo</strong> con guardas o barreras.</li><li><strong>Señaliza, capacita</strong> y aplica procedimientos.</li><li>Usa <strong>EPP</strong>: es la última barrera, no la primera.</li></ol>',
      ),
      seccion(
        '4. Llama a cada cosa por su nombre',
        tabla(
          ['Suceso', 'Qué significa'],
          [
            'Acto inseguro',
            'Lo que hace una persona: retirar la guarda de una máquina para ir más rápido',
          ],
          ['Condición insegura', 'Lo que hay en el lugar: un piso con aceite'],
          ['Incidente', 'No hubo lesión, pero pudo haberla'],
          ['Incidente peligroso', 'Pudo causar lesiones graves, aunque no las haya causado'],
          [
            'Accidente de trabajo',
            'Suceso repentino, por causa o con ocasión del trabajo, que produce una lesión',
          ],
          ['Accidente incapacitante', 'La lesión requiere descanso médico'],
          ['Enfermedad ocupacional', 'La causa la exposición a agentes del trabajo'],
        ),
      ),
      seccion(
        '5. Lee las señales',
        lista(
          '<strong>Azul:</strong> obligación.',
          '<strong>Amarillo con borde negro:</strong> advertencia de un peligro.',
        ),
      ),
      aviso(
        '<strong>¿Ves un derrame en el pasillo?</strong> Señaliza y avisa para que lo limpien. No lo esquives y sigas.',
      ),
      MAS,
    ],
    [
      parrafo(
        'La <strong>Ley 29783</strong> protege tu vida y tu salud en el trabajo. Te da derechos y también deberes.',
      ),
      seccion(
        '1. Lo que te corresponde a ti y a tu empresa',
        tabla(
          ['Tu empresa', 'Tú'],
          ['Identifica los peligros y evalúa los riesgos', 'Sigues los procedimientos'],
          ['Te da el EPP sin costo', 'Lo usas bien y lo cuidas'],
          ['Te da al menos 4 capacitaciones al año, dentro de tu jornada', 'Participas en ellas'],
          ['Te hace exámenes médicos ocupacionales', 'Reportas incidentes y condiciones inseguras'],
        ),
        lista(
          'Quien empieza en un puesto recibe antes una <strong>inducción</strong>.',
          'Si no entiendes una tarea, pregunta a tu supervisor antes de empezar.',
          'Ante un <strong>peligro inminente</strong> para tu vida, puedes negarte a seguir.',
          'Nadie puede sancionarte por reportar.',
        ),
      ),
      seccion(
        '2. Dos principios de la ley',
        lista(
          '<strong>Prevención:</strong> el empleador garantiza condiciones que protejan la vida y la salud.',
          '<strong>Responsabilidad:</strong> el empleador asume las consecuencias de un accidente o una enfermedad en el trabajo.',
        ),
      ),
      seccion(
        '3. El comité de SST te representa',
        lista(
          'Es obligatorio desde <strong>20 trabajadores</strong>. En una empresa más pequeña, los trabajadores eligen a un supervisor de SST.',
          'Lo forman representantes de la empresa y de los trabajadores: entre <strong>4 y 12</strong> miembros.',
          'Tú eliges a tus representantes con tu voto. Su mandato dura de uno a dos años.',
          'Se reúne una vez al mes y anota sus acuerdos en un <strong>libro de actas</strong>.',
          'Aprueba el reglamento interno y el plan anual, hace inspecciones y participa en la investigación de accidentes.',
        ),
      ),
      seccion(
        '4. Reporta de inmediato',
        parrafo(
          'Cualquier trabajador reporta. También los accidentes leves y los casi accidentes: avisar hoy evita uno grave mañana.',
        ),
        lista('Lugar y hora.', 'Qué ocurrió.', 'Qué medidas se tomaron en el momento.'),
        aviso(
          '<strong>Si un compañero se accidenta:</strong> asegura la zona y avisa a la brigada o al supervisor.',
        ),
      ),
      seccion(
        '5. Después se investiga',
        lista(
          'Se buscan las causas para que no se repita, no culpables.',
          'No basta la causa inmediata, como un acto inseguro. La <strong>causa básica</strong> es la razón de fondo que lo permitió.',
          'Se recogen declaraciones, fotos, croquis, procedimientos y permisos.',
          'Cada medida correctiva tiene un responsable y un plazo, y se verifica.',
          'Un accidente mortal se notifica al Ministerio de Trabajo dentro de las <strong>24 horas</strong>.',
        ),
        parrafo(
          'La empresa lleva registros de accidentes, incidentes y enfermedades, de exámenes médicos y de inspecciones internas, entre otros.',
        ),
      ),
      MAS,
    ],
  ],
  EPP: [
    [
      parrafo(
        'El <strong>equipo de protección personal (EPP)</strong> te protege de los riesgos de tu tarea. Es el <strong>último control</strong>: no reemplaza el procedimiento de trabajo.',
      ),
      seccion(
        '1. Elige según el peligro',
        lista(
          'El EPP se define con el <strong>IPERC</strong> de la tarea.',
          'Debe ser adecuado al riesgo, de tu talla y con certificación.',
          'Si usas dos equipos juntos, deben ser compatibles entre sí.',
          'La empresa te lo entrega sin costo, registra la entrega y te capacita.',
        ),
      ),
      seccion(
        '2. Cabeza, ojos y oídos',
        tabla(
          ['Riesgo', 'Qué usas'],
          [
            'Golpes en la cabeza',
            'Casco firme, con espacio entre la cabeza y el casco, y barbiquejo para que no se caiga',
          ],
          ['Alta tensión eléctrica', 'Casco clase E'],
          ['Partículas', 'Lentes de seguridad con marca Z87 y protección lateral'],
          ['Salpicaduras químicas', 'Lentes herméticos'],
          ['Esmerilar', 'Lentes de seguridad y, encima, careta facial'],
          ['Soldar con arco', 'Careta de soldar con el tono adecuado y lentes debajo'],
          ['Sol intenso', 'Lentes de seguridad oscuros'],
          ['Ruido de más de 85 dB', 'Tapones u orejeras; con ruido muy alto, ambos'],
        ),
        lista(
          'Tapón moldeable: enróllalo, insértalo y espera a que se expanda.',
          'Orejeras: sin cabello entre la almohadilla y la oreja.',
          'El <strong>NRR</strong> indica cuántos decibeles reduce en laboratorio.',
        ),
      ),
      seccion(
        '3. Manos, pies y respiración',
        tabla(
          ['Riesgo', 'Qué usas'],
          ['Planchas con filo', 'Guantes anticorte'],
          ['Aceites e hidrocarburos', 'Guantes de nitrilo'],
          [
            'Electricidad',
            'Guantes dieléctricos, nunca de cuero solos, y calzado dieléctrico sin metal expuesto',
          ],
          ['Objetos que caen o clavos', 'Calzado con puntera y planta resistente'],
          ['Agua o barro', 'Botas de jebe con puntera'],
          ['Polvo', 'Respirador con filtro para partículas'],
        ),
        aviso(
          '<strong>¿Falta oxígeno?</strong> Un respirador con filtro no sirve: solo limpia el aire que hay, no agrega oxígeno.',
        ),
      ),
      seccion(
        '4. Cerca de máquinas y vehículos',
        lista(
          'Ropa ajustada, sin partes sueltas. Los guantes holgados pueden quedar atrapados.',
          'Con chaleco reflectivo, conductores y operadores te ven.',
        ),
      ),
      MAS,
    ],
    [
      parrafo('Un EPP dañado no protege. <strong>Revísalo antes de cada uso.</strong>'),
      seccion(
        '1. Qué revisar',
        tabla(
          ['Equipo', 'Revisa', 'Cámbialo si…'],
          [
            'Casco',
            'Fisuras, suspensión y fecha de fabricación, que indica su vida útil',
            'Tiene una fisura, aunque sea pequeña, o recibió un golpe fuerte',
          ],
          ['Lentes', 'Lunas, montura y protección lateral', 'Están rayados o rotos'],
          [
            'Guantes',
            'Que sean del tipo adecuado, sin cortes ni desgaste',
            'Tienen agujeros, químicos o perdieron agarre',
          ],
          [
            'Guantes dieléctricos',
            'Ínflalos con aire para detectar agujeros y míralos por fuera',
            'Pierden aire o están dañados',
          ],
          [
            'Respirador',
            'Sello, válvulas y filtro',
            'Cuesta respirar, sientes olor o sabor, está sucio, deformado o dañado',
          ],
          ['Arnés', 'Correas, costuras y hebillas', 'Tiene cortes o costuras rotas'],
        ),
      ),
      seccion(
        '2. Úsalo todo el tiempo',
        lista(
          'Quitarte el protector auditivo unos minutos reduce mucho la protección de todo el turno. Si te molesta, pide otro modelo.',
          'Con barba, un respirador de media cara no sella bien.',
          'Si no es de tu talla, repórtalo y pide la correcta.',
        ),
      ),
      seccion(
        '3. Limpia y guarda',
        lista(
          'Lentes: con agua y jabón o un paño adecuado.',
          'Todo el EPP: en un lugar limpio, seco y designado.',
          'Arnés: colgado, lejos del sol y de los químicos.',
          'Casco: nunca en la luneta del vehículo, porque el sol y el calor degradan el plástico. No lo perfores.',
        ),
      ),
      seccion(
        '4. Tu responsabilidad',
        lista(
          'El EPP es personal: no se presta.',
          'Si se daña o se pierde, avisa a tu supervisor y no sigas la tarea sin él. No esperes al final del turno.',
          'Si venció según el fabricante, se reemplaza aunque parezca en buen estado.',
        ),
        aviso(
          '<strong>Cuidarlo es parte de tu trabajo:</strong> úsalo bien, límpialo y avisa si se daña.',
        ),
      ),
      MAS,
    ],
  ],
  ALT: [
    [
      parrafo(
        'En construcción se considera trabajo en altura desde <strong>1.80 m</strong>. El principal riesgo es caer a un nivel inferior.',
      ),
      seccion(
        '1. Primero, evita la altura',
        '<ol><li>Si es posible, haz el trabajo <strong>desde el suelo</strong>.</li><li>Protege los bordes con <strong>barandas</strong>, travesaño intermedio y rodapié. Cubre las aberturas del piso con una tapa resistente y fija.</li><li>Usa un sistema de <strong>restricción</strong>, que te impide llegar al borde.</li><li>Usa un sistema de <strong>detención</strong>, que frena la caída.</li></ol>',
        parrafo('Una calamina o un techo frágil no soporta tu peso, aunque camines con cuidado.'),
      ),
      seccion(
        '2. Antes de subir',
        lista(
          'Solo sube personal capacitado y con <strong>aptitud médica</strong>: el vértigo o la epilepsia aumentan el riesgo.',
          'El <strong>permiso de trabajo</strong> lo firman quienes harán la tarea y el supervisor. Queda visible en el lugar.',
          'Si el trabajo dura varios días, el permiso se revisa y se renueva.',
          'Señaliza y delimita el área de abajo. Amarra tus herramientas: los objetos también caen.',
        ),
      ),
      seccion(
        '3. Tu sistema: anclaje, arnés y conector',
        tabla(
          ['Parte', 'Cómo debe estar'],
          [
            '<strong>Arnés</strong>',
            'De cuerpo completo. Revisa correas, costuras, hebillas, anillos y etiqueta. Un cinturón no detiene caídas.',
          ],
          [
            '<strong>Conector</strong>',
            'En el anillo D de la espalda, con ganchos de doble seguro. El amortiguador reduce la fuerza sobre tu cuerpo.',
          ],
          [
            '<strong>Anclaje</strong>',
            'Resiste 5,000 lb (22.2 kN, unos 2265 kg) por persona y está por encima del anillo D, en lo posible.',
          ],
        ),
        lista(
          'Ponte el arnés sin correas torcidas, con las piernas ajustadas y el anillo D entre los omóplatos.',
          'Nunca te ancles a una tubería ni a una baranda cualquiera.',
          'La línea de posicionamiento te sostiene mientras trabajas; la de detención frena una caída.',
          'El bloque retráctil se traba como un cinturón de auto.',
          'Una línea de vida horizontal la diseña e instala personal calificado.',
        ),
        aviso('<strong>100 % amarrado:</strong> siempre conectado, también al desplazarte.'),
      ),
      seccion(
        '4. Calcula la distancia libre de caída',
        parrafo(
          'Es el espacio necesario para frenar sin golpear abajo. Suma el largo de la línea, la apertura del amortiguador, tu estatura y un margen de seguridad.',
        ),
      ),
      aviso(
        '<strong>¿Costuras rotas o ya detuvo una caída?</strong> Retira el arnés de servicio y repórtalo, aunque se vea bien.',
      ),
      MAS,
    ],
    [
      parrafo(
        'Antes de subir, <strong>revisa</strong>. Mientras trabajas, <strong>observa</strong>. Y ten siempre un <strong>plan de rescate</strong>.',
      ),
      seccion(
        '1. Escaleras',
        lista(
          'Revisa que los peldaños estén completos y sin grasa, los largueros sin rajaduras y las zapatas antideslizantes en buen estado.',
          'Relación <strong>4 a 1</strong>: por cada 4 m de altura, separa la base 1 m de la pared.',
          'Debe sobresalir cerca de <strong>1 metro</strong> del apoyo superior.',
          'Sube de frente, con <strong>tres puntos de apoyo</strong> y las manos libres. Una persona a la vez.',
          'La de tijera se abre por completo, con los seguros trabados.',
          'Cerca de líneas eléctricas, nunca uses una escalera metálica.',
        ),
        aviso('<strong>¿Peldaño roto?</strong> Retírala de uso, señalízala y repórtala.'),
      ),
      seccion(
        '2. Andamios',
        tabla(
          ['Sí', 'No'],
          [
            'Base firme y nivelada, plataforma completa, barandas y rodapiés',
            'Usarlo sin tarjeta de inspección, aunque se vea bien',
          ],
          ['Subir por su escalera de acceso', 'Trepar por la estructura'],
          [
            'Que lo arme y modifique personal capacitado, con supervisión competente',
            'Moverlo con personas encima',
          ],
        ),
        parrafo('<strong>Tarjeta roja:</strong> no se debe usar.'),
      ),
      seccion(
        '3. Cuándo detenerte',
        lista(
          'Con tormenta eléctrica, vientos fuertes o lluvia fuerte: suspende y evalúa de nuevo antes de continuar.',
          'Si sientes mareo: asegúrate, detén la tarea y avisa para bajar con apoyo.',
        ),
      ),
      seccion(
        '4. Rescate',
        lista(
          'El plan está listo <strong>antes</strong> de empezar: personal entrenado, equipos disponibles y un método para cada lugar.',
          'Quien queda colgado del arnés puede sufrir <strong>trauma por suspensión</strong>. Activa el rescate de inmediato.',
          'Mientras espera, mueve las piernas o las apoya en las cintas de alivio.',
          'Después recibe atención médica, aunque diga que se siente bien.',
        ),
      ),
      MAS,
    ],
  ],
  LOTO: [
    [
      parrafo(
        'La corriente que pasa por el cuerpo puede causar <strong>quemaduras, paro cardíaco y caídas</strong>. No se ve, pero se puede controlar.',
      ),
      seccion(
        '1. Reconoce el riesgo eléctrico',
        lista(
          'Cable pelado: retira de uso la extensión y repórtala.',
          'Muchos equipos en un mismo tomacorriente: hay sobrecarga y posible incendio.',
          'Manos mojadas: aumenta el riesgo de electrocución.',
          'Tablero: siempre cerrado y señalizado. Solo lo abre personal autorizado, aunque otro sepa cómo.',
        ),
      ),
      seccion(
        '2. Lo que te protege',
        tabla(
          ['Protección', 'Para qué sirve'],
          ['Puesta a tierra', 'Desvía a tierra la corriente de una falla'],
          [
            'Interruptor diferencial',
            'Corta la energía si detecta una fuga, como la que pasa por una persona',
          ],
          ['Guantes dieléctricos y protección contra arco', 'EPP para trabajos eléctricos'],
          [
            'Herramientas aisladas',
            'Llevan el doble triángulo y la tensión máxima, por ejemplo 1000 V',
          ],
        ),
        parrafo(
          'El <strong>arco eléctrico</strong> es una descarga con calor y luz intensos. El valor en cal/cm² de la ropa indica cuánta energía térmica soporta.',
        ),
      ),
      seccion(
        '3. No solo hay electricidad',
        parrafo(
          'Una <strong>energía peligrosa</strong> puede poner en marcha un equipo o liberarse y causar daño.',
        ),
        tabla(
          ['Energía', 'Dónde está'],
          ['Neumática e hidráulica', 'Aire o aceite a presión'],
          ['Mecánica', 'Resortes comprimidos y piezas que siguen girando'],
          ['Gravitacional', 'Una carga suspendida o un brazo levantado'],
          ['Térmica', 'Vapor y equipos calientes'],
          ['Eléctrica almacenada', 'Un condensador, que conserva carga después del corte'],
        ),
      ),
      aviso(
        '<strong>Apagado no es bloqueado.</strong> Ni el botón de parada ni una luz piloto apagada demuestran que no hay energía.',
      ),
      seccion(
        'Si alguien recibe una descarga',
        parrafo('No lo toques. <strong>Corta la energía primero</strong> y pide ayuda.'),
      ),
      MAS,
    ],
    [
      parrafo(
        '<strong>LOTO</strong> significa bloqueo y etiquetado (<em>lockout/tagout</em>). Evita que un equipo se ponga en marcha mientras lo intervienes.',
      ),
      seccion(
        '1. Los pasos, en orden',
        '<ol><li><strong>Prepárate:</strong> identifica todas las energías en el procedimiento del equipo y avisa a las personas afectadas, que son quienes lo operan o trabajan cerca.</li><li><strong>Apaga</strong> el equipo con su parada normal.</li><li><strong>Aísla</strong> cada fuente de energía.</li><li><strong>Bloquea y etiqueta</strong> con tu candado y tu tarjeta.</li><li><strong>Libera</strong> la energía residual: purga el aire, descarga condensadores, suelta o bloquea resortes y asegura lo que pueda caer.</li><li><strong>Verifica</strong> la energía cero: ninguna energía puede mover el equipo ni liberarse.</li></ol>',
      ),
      seccion(
        '2. Tu candado',
        lista(
          'Cada trabajador que interviene pone el suyo. Solo tú tienes la llave y solo tú lo retiras.',
          'La tarjeta dice «Peligro: no operar», con tu nombre y la fecha. Sola no reemplaza al candado.',
          'Interruptor termomagnético: dispositivo que impide subirlo. Válvula de volante: cubierta sobre el volante. Siempre con candado y tarjeta.',
          'En un bloqueo grupal, todos ponen su candado en el mismo dispositivo. Los contratistas también.',
          'No lo uses para nada más, como tu casillero.',
        ),
      ),
      seccion(
        '3. Verifica la energía cero',
        lista(
          'Prueba el detector <strong>antes y después</strong> de medir: así sabes que la lectura de cero es real.',
          'En un circuito trifásico, mide entre todas las fases y entre cada fase y tierra.',
          'Con todos fuera de peligro, intenta arrancar el equipo y regresa los mandos a apagado.',
          'Si intenta moverse, detén todo y revisa el aislamiento con el supervisor.',
        ),
        aviso(
          '<strong>Cinco reglas de oro:</strong> corta todas las fuentes, bloquea, verifica la ausencia de tensión, pon a tierra y en cortocircuito, y señaliza la zona. La puesta a tierra te protege si la línea se energiza por error o por inducción.',
        ),
      ),
      seccion(
        '4. Al terminar',
        lista(
          'Retira las herramientas, coloca las guardas y confirma que nadie esté expuesto. Recién entonces quita tu candado.',
          '<strong>Cambio de turno:</strong> quien entra pone su candado antes de que retires el tuyo.',
          '<strong>Alguien se fue y dejó su candado:</strong> se le ubica y el supervisor autoriza el retiro especial, después de verificar.',
          '<strong>Candado sin dueño conocido, o alguien quiere quitar uno ajeno:</strong> pide que se detenga y avisa al supervisor.',
        ),
      ),
      MAS,
    ],
  ],
  INC: [
    [
      parrafo(
        'El fuego necesita <strong>combustible, oxígeno y calor</strong>: es el triángulo del fuego. Con la <strong>reacción en cadena</strong> forma el tetraedro. Si quitas uno, se apaga.',
      ),
      seccion(
        '1. Evita que empiece',
        lista(
          'Orden y limpieza. Los trapos con aceite o solvente van en un recipiente metálico con tapa.',
          'No sobrecargues las instalaciones eléctricas ni uses las que están en mal estado.',
          'Los vapores de un líquido inflamable se encienden aunque la llama esté lejos. El <strong>punto de inflamación</strong> es la temperatura mínima en que los desprende.',
          '¿Olor a gas? No enciendas luces ni equipos, ventila si puedes y avisa.',
        ),
        parrafo(
          'El calor viaja por una viga metálica (conducción) y el humo caliente sube al techo (convección).',
        ),
      ),
      seccion(
        '2. Cada fuego, su extintor',
        tabla(
          ['Clase', 'Qué arde', 'Con qué se apaga'],
          [
            '<strong>A</strong>',
            'Papel, madera, tela',
            'Agua, que enfría, o polvo químico seco (PQS) ABC, que aísla la brasa',
          ],
          ['<strong>B</strong>', 'Aceite, gasolina', 'PQS o CO₂. Nunca agua: esparce el fuego'],
          [
            '<strong>C</strong>',
            'Equipos eléctricos energizados',
            'CO₂ o PQS. Nunca agua. El polvo puede dañar los electrónicos',
          ],
          ['<strong>D</strong>', 'Metales como el magnesio', 'Agente especial'],
          [
            '<strong>K</strong>',
            'Aceites de cocina',
            'Agente húmedo, que forma una capa sobre el aceite',
          ],
        ),
        parrafo(
          'La etiqueta del extintor dice para qué clases sirve. Apagar es <strong>enfriar</strong>, quitar el oxígeno (<strong>sofocar</strong>) o cortar la reacción en cadena.',
        ),
      ),
      seccion(
        '3. Revisa el extintor',
        lista(
          'Visible, señalizado, sin obstáculos y cerca del riesgo.',
          'Con precinto y aguja en verde. En rojo, la presión no es la correcta.',
          'Se inspecciona cada mes. La tarjeta registra inspecciones, recargas y mantenimiento.',
        ),
      ),
      seccion(
        '4. Úsalo: hala, apunta, aprieta y barre (PASS)',
        lista(
          'Primero activa la alarma o avisa a la brigada.',
          'Solo si el fuego es pequeño y tienes una salida a tu espalda. Al aire libre, con el viento a tu espalda.',
          'Hala el pasador, apunta a la <strong>base del fuego</strong>, aprieta la manija y barre.',
          'Uno de 6 kg se descarga en pocos segundos.',
          'Al terminar, retrocede sin dar la espalda, vigila que no se reavive y pide la recarga.',
        ),
        aviso(
          '<strong>No lo intentes</strong> si el fuego llegó al techo, si no sabes de qué clase es o si el humo no te deja respirar o ver. Evacúa y llama a los bomberos: <strong>116</strong>.',
        ),
      ),
      parrafo(
        'El gabinete con manguera es para la brigada entrenada. Si un compañero intenta apagarlo solo, avisa a la brigada y acerca otro extintor si es seguro.',
      ),
      MAS,
    ],
    [
      parrafo('El <strong>humo</strong> causa más muertes que las llamas. Sal a tiempo.'),
      seccion(
        '1. Antes de una emergencia',
        lista(
          'Ubica tu salida más cercana y el punto de reunión.',
          'Mantén libres las rutas: no guardes material en ellas.',
          'Deja cerradas las puertas cortafuego: frenan el fuego y el humo.',
          'Los detectores de humo dan aviso temprano. No los cubras.',
        ),
      ),
      seccion(
        '2. Suena la alarma',
        '<ol><li>Deja todo y sal por la ruta señalizada. No uses el ascensor.</li><li>Si es seguro, cierra la puerta al salir, <strong>sin llave</strong>.</li><li>Ayuda a quien lo necesite.</li><li>Ve al <strong>punto de reunión</strong>: ahí se cuenta a las personas.</li></ol>',
      ),
      seccion(
        '3. Si algo se complica',
        tabla(
          ['Situación', 'Qué haces'],
          ['Hay mucho humo', 'Avanza agachado, cerca del suelo'],
          ['Tu ropa se prende', 'Detente, tírate al suelo y rueda'],
          [
            'Quedas atrapado',
            'Tapa las rendijas de la puerta con trapos, hazte visible en una ventana y pide ayuda',
          ],
        ),
      ),
      seccion(
        '4. La brigada',
        lista(
          'Combate los fuegos que recién empiezan.',
          'Apoya la evacuación.',
          'Recibe a los bomberos y les informa.',
        ),
      ),
      aviso(
        '<strong>No regreses</strong> cuando se apaguen las llamas. Vuelve solo cuando lo autoricen.',
      ),
      MAS,
    ],
  ],
} satisfies Record<string, [string[], string[]]>;
