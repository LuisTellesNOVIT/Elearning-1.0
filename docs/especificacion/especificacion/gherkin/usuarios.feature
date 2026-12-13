# language: es
Característica: Usuarios

  @CP-USR-01 @alta
  Escenario: Alta de operario sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Completa DNI 41671946, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»
    Y Guarda
    Entonces Se crea en estado invitado, con acepta_whatsapp y whatsapp_registrado_por = el admin (decisión #12)
    Y Como no tiene correo, no se envía la invitación: el admin copia el enlace de activación, que vence en 7 días, y se lo entrega (decisión #12)

  @CP-USR-02 @media
  Escenario: Gerente sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Elige un puesto de nivel gerencia
    Y Deja el correo vacío y guarda
    Entonces Muestra «Ingresa un correo válido.» y no guarda

  @CP-USR-03 @alta
  Escenario: Documento duplicado en la empresa
    Dado existe el DNI 45392423 en la empresa
    Cuando Crea otro usuario con el mismo DNI
    Entonces Responde 409 «Ya existe un trabajador con ese documento.»

  @CP-USR-04 @media
  Escenario: Celular inválido
    Dado el formulario «Nuevo usuario»
    Cuando Escribe celular 887001001 y guarda
    Entonces Muestra «Ingresa un celular de 9 dígitos que empiece con 9.»

  @CP-USR-05 @alta
  Escenario: Baja de trabajador conserva certificados
    Dado un trabajador con 2 certificados y 1 curso en curso
    Cuando Pulsa «Desactivar»
    Entonces Estado inactivo; ya no puede ingresar
    Y La matrícula en curso se cierra sin nota
    Y Los 2 certificados siguen verificables

  @CP-USR-06 @media
  Escenario: Importación masiva con errores
    Dado un .xlsx con la plantilla oficial, 100 filas y 3 con DNI inválido (decisión #11)
    Cuando Sube el archivo
    Y Revisa el resultado
    Entonces 97 usuarios creados
    Y Descarga Excel con las 3 filas y el motivo de cada error

  @CP-USR-07 @media
  Escenario: Nombres y apellidos inválidos
    Dado el formulario «Nuevo usuario» con los demás datos correctos
    Cuando Guarda con nombres «J»
    Y Guarda con «Juan2» y luego con «Juan@»
    Y Guarda con un nombre de 81 letras
    Y Guarda con nombres «María-José» y apellido paterno «D'Angelo»
    Entonces Los cuatro primeros valores responden 422 y no se guardan
    Y «María-José» «D'Angelo» se guarda

  @CP-USR-08 @alta
  Escenario: Enlace de activación vencido
    Dado un usuario creado a mano con correo, en estado invitado, con enlace emitido hace 8 días
    Cuando Abre el enlace e intenta definir su contraseña
    Entonces Responde 410 ENLACE_VENCIDO
    Y El usuario sigue invitado y no puede ingresar

  @CP-USR-09 @media
  Escenario: Reenvío de invitación una vez por hora
    Dado un usuario invitado con correo, cuya invitación se reenvió hace 10 minutos
    Cuando Pulsa «Reenviar invitación»
    Y Vuelve a pulsarlo cuando ya pasó una hora del último reenvío
    Entonces La primera vez responde 429 y no sale ningún correo
    Y La segunda vez sale el correo con un enlace que vence en 7 días

  @CP-USR-10 @alta
  Escenario: No cambiar el propio acceso
    Dado María Fuentes (admin_empresa) con sesión iniciada
    Cuando Intenta cambiar su propio rol
    Y Intenta desactivarse a sí misma
    Entonces Las dos veces responde 403 «No puedes cambiar tu propio acceso.»
    Y Conserva su rol y su estado activo

  @CP-USR-11 @alta
  Escenario: Plantilla de importación de usuarios
    Dado Empresa Andina con la sede «Planta Lima» y los puestos Soldador (operativo) y Gerente (gerencia)
    Cuando Sube un archivo CSV
    Y Sube la plantilla .xlsx con 5 filas: una correcta, una con una sede que no existe, una con un puesto que no existe, una de Gerente sin correo y una de Soldador sin correo ni celular
    Entonces El CSV se rechaza
    Y Solo se crea el usuario de la fila correcta, con rol trabajador
    Y Las otras 4 filas van al Excel de errores con su motivo
    Y No se crean sedes ni puestos nuevos

  @CP-USR-12 @alta
  Escenario: Invitar a un trabajador sin correo
    Dado el alta de un Soldador (operativo) con celular 987001001 y sin correo
    Cuando Guarda el usuario
    Y Copia el enlace de activación
    Y El trabajador abre el enlace y define su contraseña
    Entonces El usuario queda invitado
    Y No sale ningún WhatsApp
    Y El admin puede copiar el enlace para entregarlo
    Y El trabajador queda activo

  @CP-USR-13 @crítica
  Escenario: Roles que puede asignar un admin de empresa
    Dado María y Pedro, admin de Empresa Andina, y un usuario con correo verificado
    Cuando María le asigna supervisor con sede Planta Lima y luego admin de empresa
    Y María intenta asignarle admin_aseguradora y superadmin
    Y María intenta cambiar el rol de un usuario de otra empresa
    Y María y Pedro se quitan el rol de admin el uno al otro al mismo tiempo
    Entonces Los dos primeros cambios se guardan y quedan auditados
    Y Los roles de aseguradora y superadmin se rechazan
    Y El de la otra empresa responde 404 NO_ENCONTRADO
    Y Empresa Andina conserva al menos un admin activo

  @CP-USR-14 @alta
  Escenario: El rol supervisor exige sede y correo verificado
    Dado un trabajador activo sin correo
    Cuando Intenta asignarle el rol supervisor con una sede
    Y El trabajador queda con un correo verificado
    Y Asigna el rol supervisor sin elegir sede
    Y Asigna el rol supervisor con la sede Planta Lima
    Entonces Sin correo verificado no se asigna
    Y Sin sede tampoco se asigna
    Y Con los dos datos queda como supervisor de Planta Lima

  @CP-USR-15 @alta
  Escenario: Correo único para quien ingresa con contraseña
    Dado un usuario con contraseña y correo jose.ramos@andina.test
    Cuando Crea otro usuario con el correo JOSE.RAMOS@andina.test
    Entonces Responde 409 y no se crea el usuario

  @CP-USR-16 @baja
  Escenario: Selector de idioma oculto
    Dado un trabajador en su perfil
    Cuando Abre sus preferencias
    Entonces No aparece el selector de idioma
    Y Sí aparece el consentimiento de WhatsApp

  @CP-USR-17 @alta
  Escenario: El consentimiento se guarda sin enviar WhatsApp
    Dado la plantilla de importación con dos trabajadores con correo y celular: uno con «acepta WhatsApp» en Sí y otro en No
    Cuando Importa el archivo
    Y Revisa los dos usuarios y la bitácora de envíos
    Entonces El primero queda con acepta_whatsapp = true, la fecha y quién lo registró
    Y El segundo queda con acepta_whatsapp = false
    Y Los dos reciben la invitación por correo
    Y No sale ningún WhatsApp
