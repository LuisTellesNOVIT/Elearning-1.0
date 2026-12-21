// DATOS · Protección de datos y ciberseguridad: 40 preguntas que amplían el banco de 20 a 60
// (T-104, #498). Fuentes: Ley 29733 de Protección de Datos Personales, Ley 30096 de Delitos
// Informáticos y buenas prácticas de ciberseguridad. Todas son de muestra (decisión #24).

import { multiple, unica, vf, type PreguntaSemilla } from './preguntas.js';

export const AMPLIACION: readonly PreguntaSemilla[] = [
  // Ley de protección de datos
  unica(
    'facil',
    'Según la Ley 29733, ¿quién es el titular de los datos personales?',
    [
      'La persona a quien se refieren los datos',
      'La empresa que guarda los datos',
      'El área de TI',
    ],
    0,
    'El titular es la persona dueña de sus datos; la empresa los trata con su consentimiento y para una finalidad.',
  ),
  unica(
    'facil',
    '¿Qué es un banco de datos personales?',
    [
      'Un conjunto organizado de datos de personas, en papel o digital',
      'Una entidad financiera',
      'Un solo documento sin datos de personas',
    ],
    0,
    'Una planilla, un archivo de legajos o una base de clientes son bancos de datos personales.',
  ),
  vf(
    'facil',
    'El número de DNI de una persona es un dato personal.',
    true,
    'El DNI identifica a la persona: se protege como cualquier dato personal.',
  ),
  unica(
    'facil',
    '¿Para qué se pueden usar los datos que la empresa recogió de un trabajador?',
    [
      'Solo para la finalidad que se le informó',
      'Para cualquier fin que la empresa decida después',
      'Para venderlos a otras empresas',
    ],
    0,
    'El principio de finalidad impide usar los datos para un fin distinto del informado.',
  ),
  unica(
    'media',
    '¿Qué es el encargado del tratamiento de datos?',
    [
      'Quien trata los datos por cuenta del responsable, como un proveedor de planillas',
      'El titular de los datos',
      'El juez que resuelve un caso',
    ],
    0,
    'El encargado trata los datos solo según las instrucciones del responsable y con las mismas medidas de seguridad.',
  ),
  unica(
    'media',
    '¿Qué principio de la Ley 29733 exige que los datos sean exactos y estén actualizados?',
    ['Principio de calidad', 'Principio de legalidad', 'Principio de disposición de recurso'],
    0,
    'Por el principio de calidad, los datos deben ser veraces, exactos y, en lo posible, actualizados.',
  ),
  multiple(
    'media',
    '¿Cuáles son datos sensibles según la Ley 29733? Marca todas las correctas.',
    [
      'Los datos de salud',
      'Los datos biométricos, como la huella dactilar',
      'Los ingresos económicos',
      'El nombre del área de trabajo',
    ],
    [0, 1, 2],
    'La Ley 29733 también considera sensibles la afiliación sindical, las opiniones políticas, las convicciones religiosas y la vida sexual.',
  ),
  unica(
    'dificil',
    '¿Cómo debe darse el consentimiento para tratar datos sensibles?',
    ['Por escrito', 'De palabra basta', 'No hace falta consentimiento'],
    0,
    'Para los datos sensibles, la Ley 29733 exige que el consentimiento sea por escrito.',
  ),
  unica(
    'dificil',
    '¿Dónde se inscriben los bancos de datos personales de una empresa?',
    [
      'En el Registro Nacional de Protección de Datos Personales',
      'En los Registros Públicos de vehículos',
      'En la municipalidad',
    ],
    0,
    'Los bancos de datos personales se inscriben en el registro a cargo de la Autoridad Nacional de Protección de Datos Personales.',
  ),
  vf(
    'dificil',
    'La protección de la Ley 29733 alcanza también a los datos personales en archivos de papel.',
    true,
    'La ley protege los datos en cualquier soporte: digital o físico.',
  ),
  unica(
    'dificil',
    '¿Qué es el flujo transfronterizo de datos personales?',
    [
      'El envío de datos personales a un destinatario fuera del Perú',
      'El envío de datos entre dos áreas de la misma sede',
      'La copia de seguridad en un disco de la oficina',
    ],
    0,
    'La Ley 29733 exige que el país o el destinatario ofrezcan un nivel de protección adecuado, o que se cumplan sus excepciones.',
  ),
  // Tratamiento y consentimiento
  unica(
    'facil',
    '¿Qué es el tratamiento de datos personales?',
    [
      'Cualquier operación con los datos: recoger, guardar, usar, enviar o borrar',
      'Solo borrar los datos',
      'Un tratamiento médico',
    ],
    0,
    'Desde que se recoge un dato hasta que se elimina, todo es tratamiento y se rige por la ley.',
  ),
  unica(
    'facil',
    'Un compañero te pide el teléfono personal de otro trabajador. ¿Qué haces?',
    [
      'No lo doy sin la autorización del titular',
      'Se lo doy porque es compañero',
      'Lo publico en el grupo del área',
    ],
    0,
    'El teléfono personal es un dato personal: solo se comparte con el consentimiento del titular.',
  ),
  vf(
    'facil',
    'El titular puede pedir que se corrijan sus datos si están equivocados.',
    true,
    'Es el derecho de rectificación, parte de los derechos ARCO.',
  ),
  unica(
    'media',
    '¿Cuánto tiempo se conservan los datos personales?',
    [
      'Solo el tiempo necesario para la finalidad o el que exija la ley',
      'Para siempre',
      'Hasta que se llene el disco',
    ],
    0,
    'Cumplida la finalidad y los plazos legales, los datos se eliminan o anonimizan.',
  ),
  unica(
    'media',
    'Debes enviar la planilla de trabajadores a un proveedor externo. ¿Qué es lo correcto?',
    [
      'Enviarla por el canal seguro que autoriza la empresa y solo con los datos necesarios',
      'Enviarla desde mi correo personal',
      'Subirla a una carpeta pública',
    ],
    0,
    'Se comparte lo mínimo necesario, por canales seguros y con proveedores que tienen un contrato de encargo.',
  ),
  multiple(
    'media',
    '¿Qué debe informarse al titular al pedir sus datos? Marca todas las correctas.',
    [
      'Para qué se usarán',
      'Quién los tratará',
      'Cómo ejercer sus derechos',
      'El sueldo de quien los recoge',
    ],
    [0, 1, 2],
    'El consentimiento solo es informado si el titular sabe qué pasará con sus datos.',
  ),
  vf(
    'media',
    'Un formulario puede marcar por defecto la casilla de aceptación para usar los datos con fines publicitarios.',
    false,
    'El consentimiento debe ser expreso: el titular marca la casilla por sí mismo.',
  ),
  unica(
    'dificil',
    '¿Qué es anonimizar un dato?',
    [
      'Tratarlo de forma que ya no se pueda identificar a la persona',
      'Cambiarle el nombre al archivo',
      'Enviarlo sin firma',
    ],
    0,
    'Un dato anonimizado ya no identifica a nadie. Sirve, por ejemplo, para estadísticas.',
  ),
  unica(
    'dificil',
    'El titular pide que dejen de usar su foto en la publicidad interna. ¿Qué derecho ejerce?',
    ['Oposición', 'Acceso', 'Rectificación'],
    0,
    'Con el derecho de oposición, el titular se opone a un tratamiento específico de sus datos.',
  ),
  // Contraseñas y phishing
  unica(
    'facil',
    '¿Qué es el smishing?',
    [
      'Un engaño por mensaje de texto (SMS) para robar datos o dinero',
      'Una red social',
      'Un tipo de antivirus',
    ],
    0,
    'Es el phishing por SMS: mensajes que piden hacer clic o dar datos con urgencia.',
  ),
  unica(
    'facil',
    'Te llaman diciendo que son del banco y te piden tu clave. ¿Qué haces?',
    [
      'Cuelgo y llamo al número oficial del banco',
      'Doy la clave porque es el banco',
      'Doy solo la mitad de la clave',
    ],
    0,
    'Ningún banco pide tu clave por teléfono. Es un engaño telefónico (vishing).',
  ),
  vf(
    'facil',
    'Un gestor de contraseñas ayuda a tener claves distintas y seguras para cada cuenta.',
    true,
    'Así no tienes que recordar todas ni repetir la misma clave.',
  ),
  unica(
    'facil',
    '¿Dónde no debes anotar tus contraseñas?',
    ['En un papel pegado en el monitor', 'En un gestor de contraseñas', 'En ninguna parte visible'],
    0,
    'Cualquiera que pase por tu escritorio podría verla y usarla.',
  ),
  unica(
    'media',
    'Recibes un correo de tu gerente pidiendo una transferencia urgente y confidencial. ¿Qué haces?',
    [
      'Confirmo por otro canal, como una llamada, antes de hacer nada',
      'Hago la transferencia de inmediato',
      'Respondo al mismo correo pidiendo los datos de la cuenta',
    ],
    0,
    'Los delincuentes suplantan a los jefes para pedir pagos urgentes. Verifica siempre por otro canal.',
  ),
  unica(
    'media',
    '¿El candado en la barra de direcciones garantiza que una página es legítima?',
    [
      'No: indica que la conexión está cifrada, pero la página puede ser falsa',
      'Sí, siempre',
      'Solo si la página es bonita',
    ],
    0,
    'Muchas páginas falsas usan conexiones cifradas. Revisa bien la dirección antes de ingresar datos.',
  ),
  multiple(
    'media',
    '¿Cómo es una contraseña robusta? Marca todas las correctas.',
    ['Larga', 'Única para cada cuenta', 'Difícil de adivinar', 'Tu fecha de nacimiento'],
    [0, 1, 2],
    'Las fechas, los nombres y las palabras comunes se adivinan con facilidad.',
  ),
  unica(
    'dificil',
    'Pasas el cursor sobre un enlace y la dirección no coincide con la del remitente. ¿Qué indica?',
    [
      'Que puede ser un enlace engañoso de phishing',
      'Que la página está en mantenimiento',
      'Que es más seguro',
    ],
    0,
    'Revisar la dirección real del enlace antes de hacer clic es una buena defensa contra el phishing.',
  ),
  // Uso seguro de dispositivos
  unica(
    'facil',
    '¿Por qué hay que instalar las actualizaciones del sistema?',
    [
      'Porque corrigen fallas de seguridad',
      'Porque cambian el fondo de pantalla',
      'No hace falta instalarlas',
    ],
    0,
    'Muchas actualizaciones cierran puertas que los atacantes ya conocen.',
  ),
  unica(
    'facil',
    '¿Puedes instalar programas no autorizados en la computadora del trabajo?',
    [
      'No, solo los que autoriza TI',
      'Sí, si son gratis',
      'Sí, si los descargo de cualquier página',
    ],
    0,
    'Los programas no autorizados pueden traer virus o abrir accesos a la red de la empresa.',
  ),
  vf(
    'facil',
    'Al terminar de imprimir un documento con datos personales, lo recoges de inmediato.',
    true,
    'Un documento olvidado en la impresora puede verlo cualquiera.',
  ),
  unica(
    'media',
    '¿Qué es el ransomware?',
    [
      'Un programa malicioso que bloquea o cifra la información y pide un rescate',
      'Un programa para hacer copias de seguridad',
      'Un tipo de impresora',
    ],
    0,
    'Las copias de seguridad, las actualizaciones y no abrir adjuntos sospechosos ayudan a prevenirlo.',
  ),
  unica(
    'media',
    '¿Qué es la política de escritorio limpio?',
    [
      'No dejar documentos con información sensible a la vista al retirarte',
      'Limpiar el escritorio con alcohol',
      'No tener plantas en el escritorio',
    ],
    0,
    'Se guardan los documentos bajo llave y se bloquea la pantalla al dejar el puesto.',
  ),
  multiple(
    'media',
    '¿Cómo proteges la laptop del trabajo fuera de la oficina? Marca todas las correctas.',
    [
      'No la dejo sola en lugares públicos ni en el auto a la vista',
      'La bloqueo con contraseña',
      'Uso la VPN en redes públicas',
      'Se la presto a familiares',
    ],
    [0, 1, 2],
    'La laptop del trabajo es solo para uso laboral y contiene información de la empresa.',
  ),
  unica(
    'dificil',
    '¿Para qué sirve cifrar el disco de una laptop?',
    [
      'Para que, si la roban, no se pueda leer la información sin la clave',
      'Para que funcione más rápido',
      'Para que ocupe menos espacio',
    ],
    0,
    'El cifrado protege los datos aunque el equipo caiga en manos de otra persona.',
  ),
  // Incidentes y reporte
  unica(
    'facil',
    'Hiciste clic en un enlace sospechoso por error. ¿Qué haces?',
    [
      'Aviso de inmediato a TI',
      'No digo nada para no tener problemas',
      'Apago la computadora y me voy',
    ],
    0,
    'Avisar rápido permite contener el daño. Callar deja más tiempo al atacante.',
  ),
  vf(
    'media',
    'Enviar por error un archivo con datos de trabajadores a una persona externa es un incidente que se reporta.',
    true,
    'Aunque haya sido un error, se reporta para tomar medidas y evaluar el impacto.',
  ),
  unica(
    'media',
    '¿Qué es un incidente de seguridad de la información?',
    [
      'Un hecho que compromete la confidencialidad, integridad o disponibilidad de la información',
      'Un corte de luz programado',
      'Cambiar de contraseña',
    ],
    0,
    'Ejemplos: un correo con datos enviado a la persona equivocada, un equipo robado o una infección por virus.',
  ),
  multiple(
    'dificil',
    '¿Qué datos incluyes al reportar un incidente de seguridad? Marca todas las correctas.',
    [
      'Qué pasó y cuándo',
      'Qué equipos o datos pueden estar afectados',
      'Qué hiciste después',
      'Una suposición de quién tiene la culpa, sin hechos',
    ],
    [0, 1, 2],
    'El reporte describe hechos para que TI contenga el incidente rápido.',
  ),
  unica(
    'dificil',
    '¿Qué ley peruana sanciona el acceso ilícito a sistemas informáticos?',
    ['Ley 30096', 'Ley 29783', 'Ley 28256'],
    0,
    'La Ley 30096, de Delitos Informáticos, sanciona el acceso ilícito, el fraude informático y otros delitos.',
  ),
];
