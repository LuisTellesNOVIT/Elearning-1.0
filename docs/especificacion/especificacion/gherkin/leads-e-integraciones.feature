# language: es
Característica: Leads e integraciones

  @CP-LEA-01 @alta
  Escenario: Lead sin aceptar privacidad
    Dado el formulario del portal FeSeguros
    Cuando Completa todo sin marcar la casilla de privacidad y envía
    Entonces Muestra «Acepta la política de privacidad para continuar.»

  @CP-LEA-02 @alta
  Escenario: Convertir lead
    Dado un lead en seguimiento
    Cuando Pulsa «Convertir»
    Entonces Se crea la empresa (origen = lead) y su admin invitado
    Y Lead en estado convertido

  @CP-LEA-03 @media
  Escenario: Lead con RUC inválido
    Dado el formulario del portal FeSeguros completo y con la privacidad aceptada
    Cuando Envía con RUC 20512345678
    Y Envía sin RUC
    Entonces Con el RUC inválido responde 422 «El RUC no es válido.»
    Y Sin RUC, el lead se crea en estado nuevo

  @CP-LEA-04 @media
  Escenario: Lead de una empresa que ya es cliente
    Dado existe la empresa cliente con RUC 20512345671
    Cuando Envía el formulario con ese RUC
    Entonces El lead se crea y queda marcado como empresa cliente
    Y Todos los admin de aseguradora reciben el aviso de que ya es cliente

  @CP-LEA-05 @alta
  Escenario: Transiciones del lead
    Dado un lead en estado nuevo
    Cuando Intenta pasarlo directo a convertido
    Y Lo pasa a en_seguimiento
    Y Intenta descartarlo sin motivo
    Y Lo descarta con motivo
    Y Intenta devolverlo a nuevo
    Entonces El salto a convertido responde 409 TRANSICION_INVALIDA
    Y Pasa a en_seguimiento
    Y Sin motivo se rechaza y sigue en_seguimiento
    Y Con motivo queda descartado
    Y Volver a nuevo responde 409 TRANSICION_INVALIDA

  @CP-LEA-06 @alta
  Escenario: Aviso de lead nuevo y contacto por WhatsApp
    Dado FeSeguros con 2 admin de aseguradora, los dos con correo y WhatsApp aceptado, a las 10:00
    Cuando Llega un lead nuevo con celular 987654321
    Y Uno de ellos abre el lead y pulsa el botón WhatsApp
    Entonces Los 2 reciben el aviso por correo y por WhatsApp
    Y Se abre wa.me/51987654321

  @CP-LEA-07 @alta
  Escenario: Asignación del asesor
    Dado un lead nuevo y dos admin de aseguradora, Ana y Carlos
    Cuando Ana lo pasa a en_seguimiento
    Y Carlos lo reasigna a su nombre con PATCH /v1/leads/{id}
    Entonces lead.asesor_id queda con Ana
    Y Después de reasignarlo queda con Carlos

  @CP-INT-01 @alta
  Escenario: Ver secreto exige 2FA reciente
    Dado último 2FA hace 30 minutos
    Cuando En Integraciones → WhatsApp pulsa «Mostrar»
    Entonces Pide código 2FA antes de mostrar
    Y Queda auditado

  @CP-INT-02 @media
  Escenario: Probar conexión
    Dado integración de correo activa
    Cuando Pulsa «Probar conexión»
    Entonces Envía correo de prueba y guarda resultado y hora

  @CP-INT-03 @crítica
  Escenario: Solo el superadmin configura integraciones
    Dado un admin de empresa, un admin de aseguradora y un superadmin con sesión iniciada
    Cuando El admin de empresa y el de aseguradora llaman a PATCH /v1/integraciones/correo
    Y El superadmin cambia el remitente del correo
    Entonces Los dos primeros reciben 403 y nada cambia
    Y El cambio del superadmin se guarda y queda auditado, con antes y después

  @CP-INT-04 @crítica
  Escenario: Rotar un secreto
    Dado la integración Emifast con un secreto en uso
    Cuando Revisa en la base cómo está guardado el secreto
    Y Pulsa «Rotar»
    Y Usa el secreto anterior a las 23 horas y luego a las 25 horas
    Y Usa el secreto nuevo
    Entonces El secreto está cifrado y nunca en claro
    Y «Rotar» genera un secreto nuevo
    Y El anterior funciona a las 23 horas y deja de funcionar a las 25
    Y El nuevo funciona desde el inicio

  @CP-INT-05 @alta
  Escenario: Desactivar una integración
    Dado la integración de WhatsApp conectada y 5 mensajes de WhatsApp en cola
    Cuando Desactiva la integración
    Y Se genera un nuevo WhatsApp
    Entonces La integración queda desactivada
    Y Los 5 mensajes quedan cancelados y no salen
    Y No sale ningún WhatsApp nuevo

  @CP-INT-06 @alta
  Escenario: Activar correo sin SPF, DKIM y DMARC
    Dado la integración de correo desactivada y un dominio con SPF y DKIM correctos, sin DMARC
    Cuando Activa la integración
    Y Se publica DMARC y la activa de nuevo, con la prueba de conexión correcta
    Entonces La primera vez responde 422 y sigue desactivada
    Y La segunda vez queda conectada

  @CP-INT-07 @media
  Escenario: Estados de entrega de WhatsApp
    Dado un WhatsApp enviado desde el número verificado en Meta
    Cuando El webhook informa entregado
    Y El webhook informa leído
    Y Se intenta activar la integración con un número sin verificar
    Entonces envio_mensaje.estado pasa a entregado y luego a leido
    Y La bitácora de envíos muestra cada estado
    Y Con el número sin verificar, la integración no queda conectada

  @CP-INT-08 @alta
  Escenario: Parámetros del token de seguridad
    Dado la integración token_2fa con 5 min, 6 dígitos, 3 intentos y 30 días
    Cuando Guarda una vigencia de 2 y luego de 11 minutos
    Y Guarda códigos de 5 y luego de 9 dígitos
    Y Guarda 3 y 10 minutos, y 6 y 8 dígitos
    Entonces Fuera de rango responde 422 y no cambia nada
    Y Los valores límite se guardan

  @CP-INT-09 @media
  Escenario: Cotización SCTR por lead, desactivada por defecto
    Dado la integración Emifast recién configurada
    Cuando Revisa el interruptor «Leads → cotización SCTR»
    Y Llega un lead nuevo
    Y El superadmin activa el interruptor y llega otro lead
    Entonces El interruptor está desactivado
    Y Con el primer lead no se crea cotización
    Y Con el segundo se crea una cotización en Emifast

  @CP-INT-10 @media
  Escenario: Remitente según quién recibe
    Dado la integración de correo conectada en producción
    Cuando Sale un recordatorio a un trabajador
    Y Sale un aviso a un admin de empresa
    Entonces El del trabajador sale desde no-responder@ del dominio del portal
    Y El del admin sale desde notificaciones@novitlearning.pe

  @CP-INT-11 @alta
  Escenario: Rotar la clave de correo o WhatsApp
    Dado la integración de correo conectada
    Cuando Pulsa «Rotar» y pega una clave que el proveedor rechaza
    Y Pulsa «Rotar» y pega una clave válida
    Entonces La primera falla la prueba y la clave anterior sigue en uso
    Y La segunda pasa la prueba y reemplaza a la anterior en el momento
    Y Los cambios quedan auditados, sin mostrar las claves

  @CP-EMI-01 @crítica
  Escenario: Emifast crea el cliente
    Dado token client_credentials válido
    Cuando PUT /v1/emifast/empresas/20512345671 con razón social, póliza y admin
    Entonces 200 con empresa_id y creada = true
    Y Empresa origen = emifast; admin invitado

  @CP-EMI-02 @crítica
  Escenario: Emifast envía trabajadores y se matriculan
    Dado la empresa ya existe y el puesto Electricista tiene ruta asignada
    Cuando POST /trabajadores con poliza_numero SCTR-2026-004512 (decisión #34) y 2 trabajadores sin correo ni celular: uno con cursos [SST, ALT] y otro sin cursos
    Entonces 202 con lote_id
    Y Ambos quedan pre_matriculado y en planilla_trabajador
    Y El 1.º queda matriculado en SST y ALT; el 2.º en la ruta de su puesto, ambos además en el curso base
    Y No se envía ninguna invitación

  @CP-EMI-03 @alta
  Escenario: Lote con DNI inválido
    Dado un lote con 1 DNI «4282888A»
    Cuando Consulta GET /emifast/lotes/{id}
    Entonces Estado procesado_con_errores
    Y Error DOCUMENTO_INVALIDO en la fila 2; las demás filas se procesan

  @CP-EMI-04 @alta
  Escenario: Reenvío idempotente
    Dado un lote ya procesado
    Cuando Reenvía el mismo cuerpo con la misma Idempotency-Key
    Entonces Devuelve el mismo lote_id y no duplica usuarios ni matrículas

  @CP-EMI-05 @crítica
  Escenario: Firma HMAC inválida
    Dado un cuerpo alterado después de firmar
    Cuando Envía el lote
    Entonces 401 y lote rechazado

  @CP-EMI-06 @alta
  Escenario: Trabajadores de empresa inexistente
    Dado RUC 20999999990, válido pero no registrado (decisión #13)
    Cuando POST /emifast/empresas/20999999990/trabajadores
    Entonces 404 EMPRESA_NO_EXISTE; no se crea nada

  @CP-EMI-07 @alta
  Escenario: No duplica matrícula aprobada
    Dado trabajador con SST aprobado y vigente
    Cuando Emifast lo reenvía con cursos [SST]
    Entonces No se crea una nueva matrícula de SST

  @CP-EMI-08 @alta
  Escenario: Baja desde Emifast
    Dado trabajador activo
    Cuando POST /bajas con su DNI
    Entonces Usuario inactivo; certificados conservados

  @CP-EMI-09 @alta
  Escenario: Retorno diario a Emifast
    Dado hoy se emitieron 2 certificados en Empresa Andina, la integración Emifast está conectada y hay 10 pares de trabajador activo y curso obligatorio: 6 en Aprobado, 1 en Por vencer con su recertificación ya creada y 3 en No iniciado
    Cuando Corre el envío de las 23:59
    Entonces Emifast recibe los 2 certificados con código, nota, fecha y vencimiento
    Y Recibe 70 % de cumplimiento SST, el mismo valor que muestra el tablero
    Y El envío va firmado con HMAC

  @CP-EMI-10 @media
  Escenario: «Sincronizar ahora» una vez cada 10 minutos
    Dado la integración Emifast conectada, sin sincronizaciones en los últimos 10 minutos, con un registro corregido en sincronizacion_error y un retorno de certificado pendiente
    Cuando Pulsa «Sincronizar ahora»
    Y Lo pulsa otra vez a los 9 minutos
    Y Lo pulsa otra vez a los 11 minutos del primero
    Entonces La primera crea una sincronización de origen manual, reprocesa el registro con error y reenvía el certificado pendiente
    Y La segunda responde 429 y no crea otra
    Y La tercera crea una nueva

  @CP-EMI-11 @media
  Escenario: Sincronización programada cada 6 horas
    Dado la integración Emifast conectada, con un registro corregido en sincronizacion_error y un retorno pendiente
    Cuando Pasan 12 horas
    Entonces Hay 2 sincronizaciones de origen programada, con 6 horas entre ellas
    Y La primera reprocesa el registro con error y reenvía el retorno pendiente

  @CP-EMI-12 @crítica
  Escenario: La póliza del lote es obligatoria
    Dado Empresa Andina con la póliza SCTR-2026-004512
    Cuando Envía un lote sin poliza_numero
    Y Envía un lote con una póliza que no existe
    Y Envía un lote con SCTR-2026-004512
    Entonces El primero responde 422 VALIDACION
    Y El segundo responde 404 POLIZA_NO_EXISTE
    Y El tercero responde 202 y sus trabajadores quedan en esa planilla

  @CP-EMI-13 @crítica
  Escenario: Un lote nunca da de baja por ausencia
    Dado una planilla vigente con 40 trabajadores
    Cuando Envía un lote con 10 de ellos y 1 nuevo
    Y Envía la baja de 1 trabajador por su endpoint
    Entonces Los 30 que no vinieron siguen en la planilla
    Y trabajadores_planilla pasa a 41
    Y Tras la baja pasa a 40

  @CP-EMI-14 @crítica
  Escenario: Trabajador de Emifast con correo o solo con celular
    Dado una planilla con dos trabajadores con correo y uno solo con celular
    Cuando Se procesa el lote
    Y El primero con correo se activa por el QR y luego abre su invitación
    Y El segundo con correo se activa por la invitación
    Y El que solo tiene celular abre el QR
    Entonces Los que tienen correo quedan invitado y reciben la invitación por correo
    Y El de solo celular queda pre_matriculado y no se le envía nada
    Y Vale el primer camino que cada uno completa y el otro queda invalidado
    Y El de solo celular puede activarse con el QR

  @CP-EMI-15 @alta
  Escenario: Supervisor de Emifast sin correo
    Dado dos puestos que no existen en la empresa
    Cuando Envía a una persona con puesto «Supervisor SST», nivel supervision y sin correo
    Y Envía a otra con puesto «Ayudante» y sin nivel
    Entonces Las dos se aceptan y quedan con rol trabajador
    Y «Supervisor SST» se crea con nivel supervision
    Y «Ayudante» se crea con nivel operativo
