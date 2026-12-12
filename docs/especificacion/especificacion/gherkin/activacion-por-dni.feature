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
    Y Registra el correo juan.quispe@gmail.com y recibe el código por correo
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
    Dado el correo cuadrilla.andina@gmail.com ya verificado en 2 cuentas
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
