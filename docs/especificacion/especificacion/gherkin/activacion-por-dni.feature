# language: es
Característica: Activación por DNI

  @CP-ACT-01 @crítica
  Escenario: Pre-matrícula sin contacto desde Emifast
    Dado la póliza SCTR-2026-004512 de Empresa Andina vigente
    Cuando Emifast envía la planilla con DNI 45781236, Juan Alberto, Quispe, Mamani, sin correo ni celular
    Entonces El usuario queda pre_matriculado (origen emifast) y en planilla_trabajador
    Y Tiene matrícula en el curso base de la aseguradora (SST en el piloto, decisión #16)
    Y No se envía correo ni WhatsApp

  @CP-ACT-02 @crítica
  Escenario: Emifast obtiene el QR para la constancia
    Dado la póliza creada
    Cuando POST /emifast/polizas/SCTR-2026-004512/activacion dos veces
    Entonces 200 con codigo ANDINA, url y QR
    Y La segunda llamada devuelve el mismo enlace

  @CP-ACT-03 @crítica
  Escenario: Activación completa del trabajador
    Dado Juan pre_matriculado y el enlace /a/ANDINA?o=qr_constancia
    Cuando Abre el enlace y escribe su DNI
    Y Confirma «Sí, soy yo»
    Y Escribe «mámani» como segundo apellido
    Y Registra el correo juan.quispe@example.com y recibe el código por correo
    Y Escribe el código
    Y Crea el PIN 274915
    Entonces Antes de verificar solo ve «JUAN A. Q. M.»
    Y Acepta el apellido sin importar tildes ni mayúsculas
    Y La cuenta pasa a activo con correo_verificado_en y canal_origen qr_constancia
    Y Entra al curso base (SST en el piloto, decisión #16)
    Y Puede volver a ingresar con DNI + PIN

  @CP-ACT-04 @crítica
  Escenario: Segundo apellido incorrecto 3 veces
    Dado Juan en el paso de identidad
    Cuando Escribe «Mendoza» tres veces
    Entonces Los dos primeros muestran «Te quedan N intentos»
    Y Al 3.º la activación queda bloqueada 30 min
    Y El admin de la empresa recibe la alerta

  @CP-ACT-05 @alta
  Escenario: «No soy yo»
    Dado el paso «¿Eres tú?»
    Cuando Pulsa «No soy yo»
    Entonces Se detiene la activación y se alerta al admin de la empresa

  @CP-ACT-06 @crítica
  Escenario: Correo usado en 2 cuentas
    Dado el correo cuadrilla.andina@example.com ya verificado en 2 cuentas
    Cuando Intenta registrarlo en una tercera
    Entonces 409 CORREO_LIMITE con el mensaje de modo charla
    Y El admin de la empresa recibe la alerta

  @CP-ACT-07 @alta
  Escenario: Código vencido y límite de reenvíos
    Dado un código emitido hace 11 min
    Cuando Escribe ese código
    Y Pide 4 reenvíos en la misma hora
    Entonces El código vencido se rechaza
    Y El 4.º reenvío responde 429

  @CP-ACT-08 @alta
  Escenario: PIN trivial
    Dado el paso PIN
    Cuando Prueba 123456, 111111 y 578123 (contiene 4 dígitos seguidos del DNI 45781236)
    Entonces Los tres se rechazan con el mensaje correspondiente

  @CP-ACT-09 @media
  Escenario: DNI ya activo
    Dado Rosa Díaz ya activada
    Cuando Escribe su DNI en el enlace
    Entonces Indica que ingrese con DNI + PIN y ofrece «Olvidé mi PIN»

  @CP-ACT-10 @crítica
  Escenario: Solicitud de acceso fuera de planilla
    Dado el DNI 70123456 no está en la planilla
    Cuando Escribe su DNI
    Y Completa nombres, cargo, sede y correo y verifica el código (decisión #58)
    Y Envía la solicitud
    Y Intenta enviar otra
    Entonces Se crea una solicitud pendiente y el admin recibe un correo con aprobar/rechazar
    Y La segunda responde 409 «Ya tienes una solicitud en revisión.»

  @CP-ACT-11 @crítica
  Escenario: Aprobación y alerta de inclusión SCTR
    Dado una solicitud pendiente
    Cuando María Fuentes aprueba en Activación → Solicitudes
    Entonces Se crea el usuario pre_matriculado (origen solicitud) con matrícula en el curso base (decisiones #16 y #36)
    Y El trabajador recibe un correo con un enlace personal de un solo uso, que vence en 7 días, para crear su PIN (decisión #36)
    Y inclusion_sctr = pendiente y aparece en la bandeja de la aseguradora
    Y No suma al % de activación hasta ser incluido

  @CP-ACT-12 @alta
  Escenario: Conciliación automática de la inclusión
    Dado una solicitud aprobada con inclusion_sctr = enviada_emifast
    Cuando Emifast envía una planilla que incluye ese DNI
    Entonces inclusion_sctr = incluido
    Y El trabajador entra al denominador y numerador del %

  @CP-ACT-13 @alta
  Escenario: Modo charla
    Dado Juan pre_matriculado sin correo ni celular
    Cuando Rosa Díaz crea una charla del curso base (SST en el piloto, decisión #16)
    Y Agrega el DNI 45781236 y el DNI 11111111
    Y Cierra la charla
    Entonces 11111111 se rechaza: no está en la planilla
    Y Juan queda registrado en charla y cuenta en el % de activación
    Y No se emite certificado

  @CP-ACT-14 @alta
  Escenario: Sello al 80 %
    Dado 40 en planilla y 31 activados o en charla (78 %)
    Cuando Registra a un trabajador más en una charla
    Entonces El panel muestra 32 de 40 (80 %) y el sello otorgado
    Y El reporte de cumplimiento muestra el sello y el registro de la Ley 29783

  @CP-ACT-15 @media
  Escenario: Empresa sin arranque
    Dado póliza con emitida_en hace 7 días y 6 % de activación (decisión #41)
    Cuando Corre el job diario
    Entonces La empresa aparece «Sin arranque» en Activación por empresa
    Y Todos los admin_aseguradora de la aseguradora reciben un aviso en la app y un correo; no se crea una tarea (decisión #41)

  @CP-ACT-16 @alta
  Escenario: La activación no usa WhatsApp
    Dado integración de WhatsApp activa en la plataforma
    Cuando Juan completa la activación
    Y María aprueba una solicitud
    Y Corre el job de recordatorios del lunes
    Entonces Todos los códigos y avisos de la activación salen por correo
    Y No se registra ningún envío de WhatsApp para activación en el log de notificaciones

  @CP-ACT-17 @crítica
  Escenario: Curso base de la aseguradora
    Dado aseguradora.curso_base_id apunta a SST
    Cuando Emifast envía un trabajador sin correo ni celular y sin cursos, con un puesto sin ruta
    Y Emifast envía otro con cursos [SST, ALT]
    Entonces El primero queda matriculado en SST
    Y El segundo queda en SST y ALT, con una sola matrícula de SST

  @CP-ACT-18 @crítica
  Escenario: Renovación continua de la póliza
    Dado Empresa Andina con el código ANDINA, sello otorgado y póliza hasta el 31/12/2026
    Cuando Emifast envía la póliza nueva desde el 01/01/2027
    Y El 02/01/2027 un trabajador de la planilla abre el QR impreso
    Entonces El código y el QR son los mismos
    Y Las activaciones y el sello se conservan con la póliza nueva
    Y El trabajador puede activarse

  @CP-ACT-19 @alta
  Escenario: Hueco entre pólizas y dos vigentes
    Dado Empresa Andina con póliza hasta el 31/12/2026 y la siguiente desde el 10/01/2027
    Cuando Un trabajador sin activar abre el QR el 05/01/2027
    Y Lo abre el 10/01/2027
    Y Emifast envía otra póliza vigente desde el 01/02/2027 y se abre el QR ese día
    Entonces El 05/01 responde 410 «La póliza de tu empresa no está vigente. Consulta con tu empresa.»
    Y El 10/01 puede activarse con el mismo código y el sello se recalcula
    Y El 01/02 cuenta la póliza que empezó más tarde

  @CP-ACT-20 @crítica
  Escenario: Activarse después de una solicitud aprobada
    Dado la solicitud del DNI 70123456 recién aprobada, con su correo ya verificado
    Cuando Revisa su estado
    Y Escribe su DNI en el QR de la empresa y pide «Reenviar enlace a mi correo» 4 veces en una hora
    Y Abre el último enlace y crea su PIN
    Y Vuelve a abrir ese enlace
    Entonces Está pre_matriculado, con origen solicitud
    Y La cuarta vez responde 429
    Y El enlace lleva directo a crear el PIN, sin repetir los otros pasos
    Y La cuenta pasa a activo
    Y El enlace usado ya no sirve

  @CP-ACT-21 @alta
  Escenario: Activarse con CE o pasaporte
    Dado un trabajador de la planilla con CE 001234567
    Cuando Abre el QR y elige CE en el tipo de documento
    Y Escribe un CE de 8 caracteres y luego el correcto
    Y Completa la activación
    Y Ingresa con su CE y su PIN
    Entonces DNI viene elegido por defecto
    Y El CE de 8 caracteres se rechaza
    Y La cuenta pasa a activo
    Y Puede ingresar

  @CP-ACT-22 @crítica
  Escenario: Supervisor habilitado para aprobar solicitudes
    Dado dos supervisores de Planta Lima y solicitudes pendientes de Planta Lima y de Unidad Minera Sur
    Cuando Un supervisor sin habilitar intenta aprobar la de Planta Lima
    Y El admin habilita solo a ese supervisor
    Y Aprueba la de Planta Lima e intenta aprobar la de Unidad Minera Sur
    Y El otro supervisor intenta aprobar una de Planta Lima
    Entonces Sin habilitar responde 403
    Y La habilitación queda auditada
    Y La de Planta Lima se aprueba
    Y La de la otra sede responde 404 NO_ENCONTRADO
    Y El otro supervisor recibe 403

  @CP-ACT-23 @alta
  Escenario: La solicitud de acceso pide la sede
    Dado el DNI 70123456 fuera de la planilla y el correo ya verificado
    Cuando Envía la solicitud sin elegir sede
    Y La envía con la sede Planta Lima
    Entonces Sin sede responde 422 VALIDACION
    Y Con sede se crea pendiente y guarda Planta Lima

  @CP-ACT-24 @alta
  Escenario: Aviso de empresa sin arranque
    Dado FeSeguros con 2 admin de aseguradora y dos empresas con 10 % de activación: una con poliza_sctr.emitida_en de hace 7 días y otra sin ese dato, con vigencia_desde de hace 7 días
    Cuando Corre el job diario
    Entonces Las dos aparecen en el filtro «Sin arranque»
    Y Los 2 admin de aseguradora reciben un aviso en la app y un correo por cada empresa
    Y No se crea ninguna tarea

  @CP-ACT-25 @alta
  Escenario: Enlace personal del aprobado por solicitud
    Dado la solicitud del DNI 70123456 aprobada, con su correo ya verificado y el enlace del correo de aprobación sin usar
    Cuando Escribe su DNI en el QR de la empresa
    Y Pide «Reenviar enlace a mi correo»
    Y Pide el reenvío con un DNI que no está en la planilla ni fue aprobado
    Y Abre el enlace del correo de aprobación
    Y Abre el enlace reenviado
    Entonces La búsqueda responde aprobado_por_solicitud, con el nombre enmascarado y sin desafio_id
    Y Los dos reenvíos responden 202 «Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.», en tiempo constante
    Y Solo el DNI aprobado recibe un correo, con un enlace nuevo de 7 días
    Y El enlace de la aprobación quedó anulado: responde 410 ENLACE_VENCIDO «Este enlace venció. Pide uno nuevo desde el QR de tu empresa.»
    Y El enlace reenviado devuelve desafio_id y el nombre enmascarado, y lleva al paso del PIN
