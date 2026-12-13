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
