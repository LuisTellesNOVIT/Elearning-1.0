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

  @CP-USR-18 @alta
  Escenario: Lo que la persona edita en su perfil
    Dado Norma, trabajadora activa de Planta Lima con contraseña, celular +51987654321 y WhatsApp aceptado
    Cuando Abre Perfil › Mis datos
    Y Intenta cambiar sus apellidos, su documento y su sede con PATCH /v1/me
    Y Cambia su celular a 912345678
    Entonces Ve nombres, apellidos, documento, empresa, sede, área y puesto sin editar
    Y El cambio de apellidos, documento y sede responde 422 y no cambia nada
    Y El celular queda +51912345678, acepta_whatsapp pasa a false y Perfil › Notificaciones pide aceptarlo de nuevo
    Y El cambio queda en la auditoría

  @CP-USR-19 @alta
  Escenario: Cambiar el correo con un código
    Dado Norma con el correo norma@andina.test y un correo no válido marcado (correo_invalido_en)
    Cuando Pide cambiarlo a norma.ruiz@andina.test
    Y Escribe un código errado y luego el código correcto
    Y Otra persona de Andina con contraseña intenta usar el correo que ya tiene otra cuenta con contraseña de Andina
    Y Norma pide cambiar el correo tres veces más en la misma hora
    Y Norma usa «Olvidé mi PIN»
    Entonces El código llega solo al correo nuevo y vence a los 10 minutos
    Y Con el código errado no cambia nada y con el correcto queda norma.ruiz@andina.test y se limpia correo_invalido_en
    Y El correo anterior recibe el aviso del cambio
    Y La otra persona recibe 409 CONFLICTO
    Y El cuarto pedido de la hora responde 429 LIMITE con Retry-After y no envía ningún código
    Y El código de «Olvidé mi PIN» llega a norma.ruiz@andina.test, porque la confirmación marcó correo_verificado_en

  @CP-USR-20 @alta
  Escenario: Cambiar el PIN desde el perfil
    Dado Juan Alberto Quispe Mamani, autoactivado con DNI 45781236 y PIN, con sesión en dos celulares
    Cuando Abre Perfil y busca «Cambiar contraseña»
    Y Cambia el PIN con un PIN actual errado
    Y Lo cambia a 123456
    Y Lo cambia a un PIN válido con el PIN actual correcto
    Entonces No ve «Cambiar contraseña», solo «Cambiar PIN»
    Y El PIN actual errado responde 422 en pin_actual y no suma intentos de RN-SEG-03
    Y 123456 responde «Ese PIN es muy fácil de adivinar. Elige otro.»
    Y Con el PIN válido se guarda y se cierra la sesión del otro celular

  @CP-USR-21 @media
  Escenario: Mi perfil en los portales del admin y de la consola
    Dado un supervisor de Planta Lima y un admin de FeSeguros con celular
    Cuando El supervisor abre Mi perfil en el portal del admin y cambia su contraseña
    Y El admin de FeSeguros abre Mi perfil en la consola y acepta recibir WhatsApp
    Entonces El supervisor ve Mis datos, Contraseña y Notificaciones, y su contraseña cambia
    Y El admin de FeSeguros queda con acepta_whatsapp = true, la fecha y quién lo registró
    Y El superadmin no ve Notificaciones en su perfil

  @CP-USR-22 @crítica
  Escenario: Solo el superadmin gestiona el equipo de la consola
    Dado un admin de FeSeguros, el admin de Empresa Andina, un supervisor de Planta Lima y un trabajador de Andina, cada uno con su sesión
    Cuando Cada uno busca el menú «Equipo» en su portal o en la consola
    Y Cada uno llama a GET y POST /consola/usuarios, POST /consola/usuarios/{id}/desactivar y POST /consola/usuarios/{id}/reenviar-invitacion
    Y El superadmin abre «Equipo»
    Entonces Ninguno de los cuatro ve «Equipo»
    Y Todas sus llamadas responden 403 SIN_PERMISO y no cambia nada
    Y El superadmin ve solo a los admin de aseguradora y a los superadmin, con su rol y su estado, sin trabajadores, supervisores ni admins de empresa

  @CP-USR-23 @alta
  Escenario: Agregar un admin de aseguradora y un superadmin
    Dado el superadmin en «Equipo» de la consola
    Cuando Agrega a Carla Rojas, con carla.rojas@example.com, como admin de aseguradora
    Y Agrega a Diego Salas, con diego.salas@example.com, como superadmin
    Y Intenta agregar a otra persona sin correo
    Y Carla y Diego aceptan su invitación
    Entonces Las dos cuentas quedan invitadas, sin empresa, y reciben por correo un enlace de 7 días
    Y Carla queda con la aseguradora FeSeguros, sin selector
    Y Sin correo responde 422 VALIDACION en correo
    Y Carla entra con el código 2FA por correo y Diego registra la app autenticadora
    Y Cada alta queda en registro_auditoria con quién la hizo

  @CP-USR-24 @alta
  Escenario: No se desactiva a sí mismo ni al último superadmin activo
    Dado dos superadmin activos y un admin de FeSeguros activo
    Cuando Un superadmin intenta desactivarse a sí mismo desde «Equipo»
    Y Desactiva al admin de FeSeguros
    Y Los dos superadmin se desactivan uno al otro al mismo tiempo
    Entonces Desactivarse a sí mismo responde 403 «No puedes cambiar tu propio acceso.»
    Y El admin de FeSeguros queda inactivo, no puede ingresar y su historial se conserva
    Y Solo una desactivación pasa; la otra responde 409 CONFLICTO «Debe quedar al menos un superadmin activo.» (401 si la cuenta ya quedó inactiva antes de autenticarse) y queda un superadmin activo

  @CP-USR-25 @media
  Escenario: Reenviar la invitación del equipo solo a un invitado y una vez por hora
    Dado Carla Rojas, admin de aseguradora invitada, un superadmin activo y un trabajador de Andina
    Cuando Reenvía la invitación a Carla desde «Equipo»
    Y La reenvía otra vez en la misma hora
    Y Reenvía la invitación al superadmin activo
    Y Llama a POST /consola/usuarios/{id}/reenviar-invitacion con el id del trabajador de Andina
    Entonces Carla recibe un enlace nuevo de 7 días y el anterior queda anulado
    Y El segundo reenvío responde 429 LIMITE «Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.»
    Y Al superadmin activo responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»
    Y Con el trabajador responde 404 NO_ENCONTRADO

  @CP-USR-26 @media @propuesto
  Escenario: «Ver perfil» muestra los cursos y el avance de un trabajador
    Dado María, admin de Empresa Andina, con Rosa, que aprobó «SST» con nota 16.0 y va en 43 % de «Trabajos en altura», y Elena, sin cursos
    Cuando María abre Usuarios
    Y Pulsa «Ver perfil» de Rosa
    Entonces La columna «Avance» muestra «72 %» para Rosa y «—» para Elena
    Y El perfil muestra el documento, la sede, el puesto y el avance de 72 % de Rosa
    Y Muestra «SST» Aprobado, con 100 % y nota 16.0, y «Trabajos en altura» En curso, con 43 %
    Y El perfil no tiene botones para editar
    Y La pantalla funciona en 360 px de ancho

  @CP-USR-27 @alta @propuesto
  Escenario: El perfil de un usuario respeta el alcance de cada rol
    Dado Jorge, supervisor de Planta Lima, con Rosa en su sede, Elena en Planta Callao y José en otra empresa
    Cuando Jorge abre el perfil de Rosa desde Usuarios
    Y Abre la dirección del perfil de Elena
    Y Pide GET /v1/usuarios/{id} con el id de José
    Y Rosa pide GET /v1/usuarios/{id} con su propio id
    Entonces Ve el perfil de Rosa
    Y El perfil de Elena muestra «El recurso no existe.», sin sus datos
    Y La API responde 404 NO_ENCONTRADO con Elena, con José y con un id inexistente
    Y A Rosa le responde 403 SIN_PERMISO

  @CP-USR-28 @media @propuesto
  Escenario: Subir la foto de perfil y verla en la cabecera
    Dado Rosa, trabajadora de Empresa Andina, sin foto de perfil
    Cuando Abre Mi perfil
    Y Elige «Subir foto» con una foto JPG de 1200 × 800 px
    Y Pulsa «Guardar foto»
    Entonces Antes de guardar ve la vista previa de la foto recortada en cuadrado
    Y Mi perfil y la cabecera del portal muestran su foto en lugar de las iniciales
    Y La foto guardada mide 512 × 512 px
    Y El cambio de foto queda en la auditoría

  @CP-USR-29 @media @propuesto
  Escenario: Una foto de otro tipo o de más de 5 MB se rechaza
    Dado Rosa, trabajadora de Empresa Andina, sin foto de perfil
    Cuando Abre Mi perfil y elige «Subir foto» con un archivo GIF
    Y Pide POST /v1/me/foto con un PNG de 6 MB
    Entonces Ve «La foto debe ser JPG o PNG de hasta 5 MB.» y no se abre la vista previa
    Y La API responde 422 VALIDACION con el mismo mensaje
    Y Rosa sigue sin foto

  @CP-USR-30 @alta @propuesto
  Escenario: Quitar la foto y verla solo en la propia empresa
    Dado Rosa, trabajadora de Empresa Andina con foto de perfil, María, admin de Empresa Andina, y José, admin de otra empresa
    Cuando María abre «Ver perfil» de Rosa
    Y José pide GET /v1/usuarios/{id} con el id de Rosa
    Y Rosa pulsa «Quitar foto» en Mi perfil
    Entonces María ve la foto de Rosa
    Y A José le responde 404 NO_ENCONTRADO
    Y Rosa ve sus iniciales en Mi perfil y en la cabecera
    Y La pantalla funciona en 360 px de ancho
