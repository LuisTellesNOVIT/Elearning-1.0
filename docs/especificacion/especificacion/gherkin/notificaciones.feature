# language: es
Característica: Notificaciones

  @CP-NOT-01 @alta
  Escenario: Qué mensajes salen de noche
    Dado el servicio de mensajes activo
    Cuando Se genera un recordatorio de curso a las 20:59
    Y Se generan recordatorios a las 21:00, 22:30 y 06:59
    Y A las 22:30, distintas personas piden su código 2FA, su código de activación, recuperar su PIN, recuperar su contraseña, verificar su correo y el reenvío de su enlace de activación
    Entonces El recordatorio de las 20:59 sale
    Y Los otros tres recordatorios no salen de noche y salen a las 07:00
    Y Los seis códigos y enlaces que pidió la propia persona salen a las 22:30

  @CP-NOT-02 @alta
  Escenario: Reintentos ante fallo del proveedor
    Dado un correo en cola y el proveedor respondiendo con error temporal
    Cuando El primer envío falla
    Y Fallan también los reintentos
    Entonces Se reintenta 3 veces: al minuto, a los 5 y a los 30
    Y No hay un cuarto reintento
    Y El envío queda fallido, con el error guardado, y se ve en la bitácora

  @CP-NOT-03 @media
  Escenario: Rebote permanente del correo
    Dado un correo enviado a una dirección que no existe
    Cuando El proveedor informa un rebote permanente
    Entonces El envío queda rebotado
    Y El correo del usuario queda marcado como no válido

  @CP-NOT-04 @alta
  Escenario: WhatsApp solo con plantilla aprobada
    Dado un trabajador con acepta_whatsapp = true y sin conversación en las últimas 24 horas
    Cuando Se genera un WhatsApp con una plantilla sin aprobar en Meta
    Y Se genera un WhatsApp con una plantilla aprobada
    Entonces El primero no se envía
    Y El segundo se envía con la plantilla aprobada

  @CP-NOT-05 @alta
  Escenario: Dar y retirar el consentimiento desde el perfil
    Dado un trabajador con celular, correo y acepta_whatsapp = false
    Cuando Acepta WhatsApp en su perfil
    Y Se genera una notificación
    Y Retira el consentimiento en su perfil
    Y Se genera otra notificación
    Entonces Al aceptar, acepta_whatsapp = true y fecha_aceptacion_whatsapp guarda la fecha
    Y La primera sale por WhatsApp
    Y Al retirarlo, acepta_whatsapp = false
    Y La segunda sale por correo

  @CP-NOT-06 @alta
  Escenario: Respuesta «BAJA» por WhatsApp
    Dado un trabajador con acepta_whatsapp = true
    Cuando Responde «BAJA» a un mensaje
    Y El webhook de Meta entrega la respuesta
    Y Se genera una notificación
    Entonces acepta_whatsapp = false
    Y La notificación no sale por WhatsApp

  @CP-NOT-07 @alta
  Escenario: Consentimiento declarado por el admin
    Dado el alta de un trabajador con celular
    Cuando Marca «El trabajador aceptó recibir WhatsApp» y guarda
    Y Importa otro trabajador con «acepta WhatsApp» en Sí
    Y El trabajador retira el consentimiento en su perfil
    Entonces En los dos casos se guardan acepta_whatsapp, la fecha y quién lo registró
    Y Al retirarlo, acepta_whatsapp = false

  @CP-NOT-08 @media
  Escenario: Sin correo ni WhatsApp, solo la notificación en la app
    Dado un trabajador activo sin correo y sin WhatsApp aceptado, con un certificado que pasa a por vencer
    Cuando Corre el job diario y llegan las 07:00
    Entonces No se crea ningún envío de correo ni de WhatsApp
    Y El trabajador ve el aviso en la campana al ingresar

  @CP-NOT-09 @media
  Escenario: Un WhatsApp que no puede salir va por correo
    Dado Norma con correo y acepta_whatsapp = true, y la plantilla de WhatsApp del aviso de por vencer sin aprobar en Meta
    Cuando Se genera su aviso de por vencer
    Y Se aprueba la plantilla y se genera otro aviso
    Y Meta rechaza ese WhatsApp con un error del proveedor tres veces
    Entonces El primer aviso sale por correo y la actividad de WhatsApp registra la plantilla sin aprobar
    Y El segundo se intenta por WhatsApp
    Y Tras 3 reintentos queda fallido y no se reenvía por correo

  @CP-NOT-10 @alta
  Escenario: Matrícula creada dispara su automatización una sola vez
    Dado la automatización activa «Bienvenida al curso» de Andina, evento matricula_creada con 0 días
    Cuando María matricula a Juan Quispe (activo, con correo y sin WhatsApp) en EPP a las 10:00
    Y La cola entrega el evento dos veces
    Entonces Juan recibe un solo correo con la plantilla de ese evento
    Y La bitácora de envíos muestra un envío «enviado» por correo
    Y Una matrícula de un trabajador pre_matriculado no genera envío

  @CP-NOT-11 @alta
  Escenario: Inactividad después de N días
    Dado la automatización activa «Te extrañamos», evento inactividad con 7 días
    Y Juan con EPP en curso y su último avance hace 7 días, y Rosa con su último avance hace 6 días
    Cuando Corre el job de las 07:00
    Y Vuelve a correr al día siguiente sin que Juan avance
    Entonces Juan recibe un solo mensaje y Rosa ninguno

  @CP-NOT-12 @media
  Escenario: Curso por vencer según la fecha límite
    Dado la automatización activa evento curso_por_vencer con 3 días
    Y Juan con SST en curso y fecha límite 15/01/2027, y Rosa con SST aprobado y la misma fecha límite
    Cuando Corre el job del 12/01/2027 a las 07:00
    Entonces Juan recibe el recordatorio y Rosa no

  @CP-NOT-13 @media
  Escenario: Validaciones y desactivación de una automatización
    Dado el editor de automatizaciones de Andina
    Cuando Guarda una automatización de inactividad sin días y otra con 91 días
    Y Desactiva «Te extrañamos» y corre el job
    Entonces Las dos primeras responden 422
    Y La automatización desactivada no envía nada

  @CP-NOT-14 @alta
  Escenario: Automatizaciones y bitácora solo de la propia empresa
    Dado una automatización y envíos de otra empresa
    Cuando María pide GET /v1/automatizaciones, GET /v1/envios y PATCH /v1/automatizaciones/{id} de la otra empresa
    Y Un supervisor de Andina pide GET /v1/automatizaciones
    Entonces María no ve nada de la otra empresa y el PATCH responde 404 NO_ENCONTRADO
    Y El supervisor recibe 403 SIN_PERMISO

  @CP-NOT-15 @alta
  Escenario: El canal de la automatización sale del consentimiento
    Dado la automatización activa evento curso_desaprobado con 0 días, con su plantilla de WhatsApp aprobada y activa
    Y Juan aceptó WhatsApp, Rosa solo tiene correo y Pedro no tiene correo ni WhatsApp
    Cuando Los tres quedan desaprobados a las 22:30
    Entonces A las 07:00 Juan recibe un WhatsApp, Rosa un correo y Pedro solo la notificación en la app

  @CP-NOT-16 @alta
  Escenario: Recordatorio manual desde Usuarios, por el canal de RN-NOT-01 y uno al día
    Dado María, admin de Empresa Andina, con WhatsApp conectado y la plantilla recordatorio_manual aprobada; Juan aceptó WhatsApp y tiene un curso en curso, Rosa solo tiene correo y un curso sin iniciar, Norma está pre-matriculada con WhatsApp aceptado y un curso sin iniciar, y Carlos tiene todos sus cursos aprobados
    Cuando En Usuarios elige a Juan, Rosa, Norma y Carlos, pulsa «Enviar recordatorio» y confirma
    Y Elige otra vez a Juan y pulsa «Enviar recordatorio» el mismo día
    Entonces Ve «Enviamos el recordatorio a 2 trabajadores.» y, en «No se envió a:», «Norma Quispe: Aún no activa su cuenta.» y «Carlos Quispe: No tiene cursos pendientes.»
    Y A Juan le sale el recordatorio por WhatsApp y a Rosa por correo, con el mensaje fijo recordatorio_manual, y los dos ven «Tu empresa te recuerda completar tus cursos pendientes.» en la campana
    Y Norma no recibe ningún WhatsApp, correo ni aviso en la campana
    Y El segundo envío muestra «No se envió ningún recordatorio.» con «Juan Quispe: Ya recibió un recordatorio hoy.» y no sale otro mensaje
    Y Cada recordatorio enviado queda en registro_auditoria como usuario.recordatorio

  @CP-NOT-17 @alta
  Escenario: Recordatorios solo de la propia empresa y de quien puede enviarlos
    Dado Rosa de Empresa Andina con un curso pendiente, José de otra empresa con un curso pendiente y un supervisor de Andina
    Cuando María pide POST /v1/recordatorios con Rosa y José
    Y María pide POST /v1/recordatorios con una lista vacía
    Y El supervisor pide POST /v1/recordatorios con Rosa
    Entonces El primer pedido responde 404 NO_ENCONTRADO y no se envía a nadie, tampoco a Rosa
    Y El segundo responde 422 VALIDACION «Elige al menos un trabajador.»
    Y El supervisor recibe 403 SIN_PERMISO

  @CP-NOT-18 @media
  Escenario: Recordar desde Reportes y Certificados
    Dado Empresa Andina con el curso obligatorio «Uso correcto de EPP»: Juan lo tiene desaprobado, Rosa en curso con la fecha límite vencida, Pedro aprobado con su certificado vigente y Elena con su certificado por vencer y su recertificación sin iniciar
    Cuando María abre Reportes, pulsa «Recordar a todos» y confirma
    Y Pulsa 💬 en la fila de Pedro y confirma
    Y Abre Certificados, pulsa «Recordar a los pendientes» y confirma
    Entonces «Recordar a todos» pregunta por 2 trabajadores atrasados o vencidos y envía el recordatorio a Juan y Rosa
    Y 💬 en la fila de Pedro muestra «Pedro Quispe: No tiene cursos pendientes.»
    Y «Recordar a los pendientes» envía el recordatorio solo a Elena
    Y La pantalla funciona en 360 px de ancho

  @CP-NOT-19 @alta @propuesto
  Escenario: Cada rol gestiona sus plantillas de correo
    Dado Empresa Andina y otra empresa de FeSeguros, con las plantillas del catálogo
    Cuando El superadmin, el admin de aseguradora, María (admin de Andina) y un supervisor piden GET /v1/plantillas-correo
    Y María desactiva «Restablecer contraseña», que es fija
    Y María cambia el asunto de «Curso desaprobado»
    Y María desactiva «Curso desaprobado»
    Entonces El superadmin recibe 57 plantillas, el admin de aseguradora solo las suyas y las de todos, y María, las del trabajador, el supervisor, las suyas y las de todos
    Y El supervisor recibe 403 SIN_PERMISO
    Y Desactivar la fija responde 409 «Este correo es de seguridad y acceso: no se puede desactivar.»
    Y Cambiar el asunto responde 403 SIN_PERMISO
    Y «Curso desaprobado» queda inactiva solo en Andina: en la otra empresa sigue activa

  @CP-NOT-20 @alta @propuesto
  Escenario: Correo desactivado: queda la campana
    Dado María, admin de Empresa Andina, desactivó el correo «Recordatorio de la empresa» y Juan, con correo, tiene un curso pendiente
    Cuando María envía un recordatorio a Juan
    Entonces No sale ningún correo a Juan
    Y Juan ve «Tu empresa te recuerda completar tus cursos pendientes.» en la campana

  @CP-NOT-21 @alta @propuesto
  Escenario: NOVIT edita el texto de un correo
    Dado la plantilla «Recordatorio de la empresa» con su texto original y Juan, de Empresa Andina, con un curso pendiente
    Cuando Guarda un mensaje con {{documento}}, que ese correo no tiene
    Y Guarda el asunto «Retoma tus cursos»
    Y María envía un recordatorio a Juan
    Y Restablece la plantilla y abre el historial
    Entonces El mensaje con {{documento}} responde 422 «{{documento}} no existe en este correo.»
    Y El correo de Juan sale con el asunto «Retoma tus cursos»
    Y La plantilla vuelve a su texto original
    Y El historial muestra la edición y el restablecimiento, con quién los hizo

  @CP-NOT-22 @media @propuesto
  Escenario: Momento de envío configurable
    Dado Empresa Andina con sus correos del catálogo
    Cuando María pone 91 días en «Curso por vencer»
    Y María pone 5 días en «Curso por vencer»
    Y María pone las 06:30 como hora de su resumen semanal
    Entonces 91 días responde 422 «Los días van de 1 a 90.»
    Y Con 5 días se guarda, y su automatización de curso por vencer queda en 5 días
    Y Las 06:30 responde 422 «La hora va de 07:00 a 20:00.»

  @CP-NOT-23 @alta @propuesto
  Escenario: Una empresa empieza con sus automatizaciones y sin avisos atrasados
    Dado una empresa sin automatizaciones, con una matrícula de hace 30 días sin avanzar
    Cuando Corre la evaluación diaria de las 07:00
    Y Se matricula a otro trabajador
    Y Corre otra vez la evaluación diaria
    Entonces La empresa queda con una automatización por cada uno de los 5 eventos
    Y No sale ningún mensaje por la matrícula de hace 30 días
    Y El trabajador nuevo recibe su correo de curso asignado una sola vez

  @CP-NOT-24 @crítica @propuesto
  Escenario: Modo de pruebas del correo
    Dado la plataforma con el modo de pruebas encendido, pruebas@novit.test como buzón y el dominio de correo sin verificar, y Juan con un curso pendiente
    Cuando María envía un recordatorio a Juan
    Y El superadmin intenta apagar el modo de pruebas
    Entonces El correo del recordatorio llega solo a pruebas@novit.test, con su asunto de siempre y la nota «Correo de prueba. En producción le llega a j***@dominio.» al final
    Y Ningún correo sale a Juan
    Y Apagarlo responde 409 «El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.» y sigue encendido

  @CP-NOT-25 @media @propuesto
  Escenario: El botón del correo lleva a la página de su asunto
    Dado la plantilla «Curso por vencer», cuyo botón abre un curso, y la de la encuesta, con enlace personal
    Cuando Se envía una prueba de «Curso por vencer»
    Y Se envía una prueba de la encuesta
    Entonces El botón de la primera lleva a /mis-cursos, sin inventar un curso
    Y La segunda dice que es una muestra y no trae ningún enlace de encuesta

  @CP-NOT-26 @media @propuesto
  Escenario: Bienvenida al activar la cuenta
    Dado Juan, pre-matriculado en Empresa Andina, con 2 cursos pendientes
    Cuando Juan activa su cuenta con el código de su correo y su PIN
    Entonces Juan recibe un solo correo «¡Bienvenido a la Escuela de Prevención, Juan!», con sus 2 cursos y el enlace a /mis-cursos
    Y El mismo aviso queda en su campana

  @CP-NOT-27 @media @propuesto
  Escenario: Una ruta asignada, un solo correo
    Dado Juan, activo en Empresa Andina, y una ruta activa con 2 cursos que él no tiene
    Cuando María asigna la ruta al puesto de Juan
    Y Corre la evaluación diaria después de la asignación
    Entonces Juan queda matriculado en los 2 cursos y recibe un solo correo, «Tienes una ruta nueva», con el enlace a la ruta
    Y No recibe ningún correo de curso asignado por esos cursos

  @CP-NOT-28 @media @propuesto
  Escenario: Curso aprobado, con su certificado
    Dado Juan, de Empresa Andina, con la evaluación final de un curso por rendir
    Cuando Juan aprueba la evaluación
    Entonces Juan recibe un solo correo «¡Aprobaste …!», con su nota, el vencimiento del certificado y el enlace a /certificados
    Y En la campana hay un solo aviso de ese curso: «Ya tienes tu certificado de …»

  @CP-NOT-29 @media @propuesto
  Escenario: Ruta completada al aprobar el último curso
    Dado Juan, de Empresa Andina, con una ruta de 2 cursos y solo el primero aprobado
    Cuando Juan aprueba la evaluación
    Entonces Juan recibe un solo correo «¡Completaste la ruta …!», con el enlace a /logros

  @CP-NOT-30 @media @propuesto
  Escenario: Sin más intentos: avisa a su supervisor y a su empresa
    Dado Juan, de Planta Lima, con 2 intentos desaprobados, y un supervisor en Planta Lima y otro en Planta Callao
    Cuando Juan desaprueba su tercer intento
    Entonces El supervisor de Planta Lima recibe un solo correo, con el enlace a la ficha de Juan
    Y María, admin de la empresa, recibe un solo correo, con el enlace a los matriculados del curso
    Y El supervisor de Planta Callao no recibe nada

  @CP-NOT-31 @media @propuesto
  Escenario: Importación terminada
    Dado María con un Excel de 3 trabajadores, uno de ellos con una sede que no existe
    Cuando María importa el Excel
    Entonces María recibe un solo correo «Tu importación terminó: 2 trabajadores cargados», que dice que 1 fila tiene errores, con el enlace a /admin/usuarios
    Y Otro admin de la empresa no recibe ese correo

  @CP-NOT-32 @media @propuesto
  Escenario: El interruptor de Integraciones no detiene los correos fijos
    Dado la integración de correo de la plataforma, con su interruptor por mensaje
    Cuando El superadmin abre los mensajes de la integración de correo
    Y Intenta apagar ahí «Restablecer contraseña»
    Entonces Los 12 correos fijos figuran siempre activos y sin interruptor
    Y Apagarlo responde 422 VALIDACION y sigue activo

  @CP-NOT-33 @media @propuesto
  Escenario: Una automatización sin cambios sigue a NOVIT
    Dado Empresa Andina y otra empresa, con sus automatizaciones de base sin cambios
    Cuando María, admin de Andina, pone 5 días en «Certificado por vencer (segundo aviso)»
    Y El superadmin pone 12 días en ese mismo correo
    Entonces La otra empresa ve 12 días en Plantillas y en Automatizaciones
    Y Andina sigue con los 5 días que eligió

  @CP-NOT-36 @alta @propuesto
  Escenario: Resumen semanal del supervisor y del admin de empresa
    Dado la empresa Andina con 2 trabajadores activos con cursos obligatorios: Rosa, de Planta Lima, atrasada, y Elena, de Planta Callao, al día; y los dos resúmenes en su momento original, los lunes a las 08:00
    Cuando Llega el lunes a las 08:00
    Y La tarea vuelve a correr a las 08:15
    Entonces El admin de Andina recibe un correo con el % de cumplimiento, los trabajadores al día y los atrasados de su Tablero
    Y El supervisor de Planta Lima recibe un correo con «0 % al día» y 1 trabajador atrasado: no cuenta a Elena
    Y Nadie recibe un segundo correo esa semana
    Y Una empresa sin trabajadores con cursos obligatorios no recibe ninguno

  @CP-NOT-37 @alta @propuesto
  Escenario: Atrasados: solo cuando hay casos nuevos
    Dado Rosa, de Planta Lima, con un curso obligatorio que vence el 04/03
    Cuando Llegan las 08:00 del 05/03
    Y Llegan las 08:00 del 06/03 sin nuevos atrasos
    Entonces El 05/03 el supervisor de Planta Lima y el admin de la empresa reciben el aviso con el total de atrasados de su Tablero
    Y El 06/03 no sale ninguno
    Y El supervisor de otra sede no recibe nada

  @CP-NOT-38 @alta @propuesto
  Escenario: Certificados vencidos y del equipo por vencer
    Dado Rosa, de Planta Lima, con un certificado que vence el 04/03 y otro que vence el 05/04, y la empresa con 30 días de alerta de vencimiento
    Cuando Llegan las 08:00 del 05/03
    Y Llegan las 08:00 del 06/03
    Entonces El 05/03 Rosa recibe «Tu certificado de {{curso}} venció», con la fecha 04/03 y el botón al curso
    Y El 06/03 el supervisor recibe «1 certificado de tu equipo vence pronto»
    Y Ninguno se repite al día siguiente
    Y Si Rosa ya se recertificó, no recibe el aviso

  @CP-NOT-39 @alta @propuesto
  Escenario: Pólizas SCTR por vencer
    Dado la póliza de Andina, que vence el 05/04, sin renovar, y el aviso con 30 días
    Cuando Llegan las 08:00 del 06/03
    Y Llegan las 08:00 del 07/03
    Entonces El 06/03 el admin de Andina recibe el aviso con el número y la fecha de la póliza
    Y El admin de la aseguradora recibe un solo correo con la cantidad de sus empresas
    Y El 07/03 no sale ninguno
    Y Una póliza renovada sin cortes no se avisa

  @CP-NOT-40 @alta @propuesto
  Escenario: Avisos del admin de aseguradora
    Dado la aseguradora FeSeguros con dos empresas activas y el umbral de bajo cumplimiento en 60 %
    Cuando Llega el día 1 del mes a las 08:00
    Y Andina baja de 100 % a 0 % de cumplimiento y llegan las 08:00
    Y Llegan las 08:00 del día siguiente
    Entonces El día 1 recibe el resumen del mes anterior, con el cumplimiento de su Tablero y las empresas que necesitan seguimiento
    Y Al bajar Andina recibe un aviso con su nombre, su % y el botón a sus reportes
    Y Al día siguiente no se repite; vuelve a salir solo si Andina sube del umbral y baja otra vez
    Y El admin de otra aseguradora no recibe nada de estas empresas

  @CP-NOT-41 @alta @propuesto
  Escenario: Integración caída: un aviso por caída
    Dado la integración de Emifast en «Conectada»
    Cuando La integración pasa a «Requiere revisión»
    Y La tarea corre otras dos veces
    Y La integración vuelve a «Conectada» y cae otra vez
    Entonces El superadmin recibe un aviso con la integración, la fecha y el motivo
    Y Las corridas siguientes no lo repiten
    Y La segunda caída genera otro aviso
    Y Si la que cae es la de correo, el aviso queda solo en la campana

  @CP-NOT-42 @media @propuesto
  Escenario: Correos fallidos y resumen de la plataforma
    Dado 2 correos de ayer que no llegaron y un aviso de correos fallidos que también falló
    Cuando Llegan las 08:00
    Y Llega el lunes a las 08:00
    Entonces El superadmin recibe «2 correos no llegaron ayer»: el propio aviso no cuenta
    Y Un día sin fallos no sale ninguno
    Y El lunes recibe el resumen con empresas activas, trabajadores activos, cursos aprobados y correos enviados

  @CP-NOT-43 @alta @propuesto
  Escenario: La tarea corre tarde, dos veces o falla
    Dado la plataforma recién desplegada, con trabajadores atrasados desde antes
    Cuando La tarea corre por primera vez
    Y El lunes la tarea no corre a las 08:00 y vuelve a las 22:00
    Y Llegan las 07:00 del martes
    Y Dos corridas coinciden
    Entonces La primera corrida no envía nada
    Y A las 22:00 no sale ningún correo
    Y A las 07:00 salen los resúmenes del lunes, uno por persona
    Y Dos corridas a la vez no envían dos veces
    Y Un aviso desactivado no sale por correo y queda en la campana
