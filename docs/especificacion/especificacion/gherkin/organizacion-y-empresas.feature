# language: es
Característica: Organización y empresas

  @CP-ORG-01 @alta
  Escenario: RUC inválido
    Dado el formulario de alta manual de empresa
    Cuando Guarda una empresa con RUC 2051234567 (10 dígitos)
    Y Repite con 15512345678 (no empieza con 10 ni 20)
    Y Repite con 20512345678 (dígito verificador incorrecto)
    Entonces Las tres veces responde 422 «El RUC no es válido.»
    Y No se crea ninguna empresa

  @CP-ORG-02 @alta
  Escenario: RUC repetido en la plataforma
    Dado existe una empresa con RUC 20512345671 en otra aseguradora
    Cuando Crea una empresa con RUC 20512345671
    Entonces Responde 409 «Ya existe una empresa con ese RUC.»
    Y No se crea la empresa

  @CP-ORG-03 @crítica
  Escenario: Empresa suspendida no permite ingresar
    Dado Empresa Andina con empresa.estado = suspendida y un trabajador activo
    Cuando El trabajador ingresa con sus credenciales correctas
    Y Un superadmin ingresa con sus credenciales y su 2FA
    Y Se ejecuta un envío de mensajes para usuarios de Empresa Andina
    Y Se reactiva la empresa y el trabajador vuelve a ingresar
    Entonces El trabajador recibe 403 «Tu empresa no tiene acceso activo. Contacta a tu administrador.»
    Y El superadmin ingresa
    Y No sale ningún mensaje a los usuarios de la empresa
    Y Al reactivarla, el trabajador ingresa y sus datos siguen completos

  @CP-ORG-04 @media
  Escenario: Nombre repetido de sede, área o puesto
    Dado Empresa Andina tiene la sede «Planta Lima», el área «Operaciones» y el puesto «Soldador»
    Cuando Crea la sede «PLANTA LÍMA»
    Y Crea el área «operaciones»
    Y Crea el puesto «SOLDADOR»
    Y El admin de otra empresa crea la sede «Planta Lima»
    Entonces Las tres primeras responden 409 y no se guardan
    Y La sede de la otra empresa sí se crea

  @CP-ORG-05 @baja
  Escenario: Largo del nombre de sede, área o puesto
    Dado el formulario de una sede nueva
    Cuando Guarda nombres de 1 y de 81 caracteres
    Y Guarda nombres de 2 y de 80 caracteres
    Y Repite en áreas y en puestos
    Entonces Con 1 y 81 responde 422 VALIDACION y no guarda
    Y Con 2 y 80 guarda

  @CP-ORG-06 @alta
  Escenario: Eliminar una sede con trabajadores asignados
    Dado la sede «Planta Lima» con 5 trabajadores asignados: uno activo, uno invitado, uno pre_matriculado, uno bloqueado y uno inactivo
    Cuando Elimina la sede
    Y Reasigna a los 4 trabajadores que no están inactivos
    Y Vuelve a eliminar la sede
    Y Repite con un área y con un puesto que tengan un trabajador invitado
    Entonces La primera vez responde 409 «Hay 4 trabajadores en esta sede. Reasígnalos antes de eliminarla.»
    Y Tras reasignarlos, la sede se elimina aunque siga el trabajador inactivo
    Y El área y el puesto también responden 409

  @CP-ORG-07 @alta
  Escenario: Parámetros de la empresa fuera de rango
    Dado la pantalla Personalización de Empresa Andina
    Cuando Guarda una nota mínima de 10.9 y luego de 20.1
    Y Guarda una vigencia de 5 y luego de 37 meses
    Y Guarda una alerta de 6 y luego de 91 días
    Y Guarda los límites: 11.0 y 20.0, 6 y 36, 7 y 90
    Entonces Los valores fuera de rango responden 422 y no cambian nada
    Y Los valores límite se guardan

  @CP-ORG-08 @media
  Escenario: La empresa no cambia la marca del portal
    Dado Empresa Andina en el portal de FeSeguros
    Cuando Sube el logo de la empresa
    Y Busca en Personalización dónde cambiar colores o el logo de FeSeguros
    Y Envía a PATCH /v1/empresas/{id} un color distinto
    Entonces El logo de la empresa aparece junto al de FeSeguros
    Y La pantalla no ofrece esos cambios
    Y El color y el logo de FeSeguros no cambian

  @CP-ORG-09 @media
  Escenario: Nombre del portal de la empresa
    Dado la pantalla Personalización de Empresa Andina, sin nombre de portal
    Cuando Abre el portal
    Y Guarda un nombre de 60 caracteres
    Y Intenta guardar uno de 61
    Entonces Sin nombre se ve la razón social
    Y El de 60 se muestra en negrita en la ficha del menú lateral, sobre «Escuela de Prevención»
    Y El de 61 responde 422

  @CP-ORG-10 @alta
  Escenario: Alta manual de empresa con su admin
    Dado el formulario de alta manual de empresa
    Cuando Guarda sin los datos del admin inicial
    Y Guarda con los datos completos
    Entonces Sin admin responde 422 VALIDACION y no se crea la empresa
    Y Con los datos se crea la empresa, con origen manual
    Y Su admin queda invitado y recibe el enlace por correo

  @CP-ORG-11 @alta
  Escenario: Solo el superadmin suspende empresas
    Dado una empresa activa de FeSeguros
    Cuando El admin de aseguradora intenta suspenderla
    Y El superadmin la suspende y luego la reactiva
    Entonces El admin de aseguradora recibe 403
    Y El superadmin puede suspenderla y reactivarla

  @CP-ORG-12 @media
  Escenario: Leer sedes, áreas y puestos según el alcance
    Dado un supervisor de Planta Lima y un admin de FeSeguros con sesión iniciada
    Cuando Cada uno consulta /v1/sedes, /v1/areas y /v1/puestos
    Y Cada uno intenta crear una sede
    Entonces El supervisor ve solo su sede, y todas las áreas y puestos de su empresa
    Y El admin de aseguradora ve las de sus empresas y ninguna de otra aseguradora
    Y Crear responde 403 a los dos

  @CP-ORG-13 @media
  Escenario: Formato y tamaño del logo de la empresa
    Dado la pantalla Personalización de Empresa Andina
    Cuando Sube un SVG, un PNG de 1.2 MB, un PNG de 40 × 40 px y un archivo .png que en realidad es un PDF
    Y Sube un PNG de 300 × 120 px y 200 KB
    Entonces Los cuatro primeros responden 422 con su mensaje y no cambian el logo
    Y El último se guarda y aparece en la ficha del menú lateral, a la derecha del logo de FeSeguros en la barra superior del celular y en la activación por DNI de Andina
    Y La URL del logo es firmada y vence a los 15 minutos

  @CP-ORG-14 @alta
  Escenario: Quién personaliza la empresa
    Dado Empresa Andina y otra empresa de FeSeguros
    Cuando Un supervisor y un trabajador de Andina envían PATCH /v1/empresas/{id} de Andina
    Y María (admin de Andina) envía PATCH /v1/empresas/{id} de la otra empresa
    Y Un admin de FeSeguros cambia la nota mínima de Andina a 15.0
    Entonces El supervisor y el trabajador reciben 403 SIN_PERMISO
    Y María recibe 404 NO_ENCONTRADO
    Y El cambio del admin de FeSeguros se guarda y queda en la auditoría

  @CP-ORG-15 @crítica
  Escenario: Cada aseguradora ve solo sus clientes
    Dado FeSeguros con Empresa Andina y otra aseguradora con una empresa
    Cuando Un admin de FeSeguros abre Clientes y pide el detalle de la empresa de la otra aseguradora por su id
    Y Un admin_empresa de Andina pide GET /v1/empresas
    Entonces El admin de FeSeguros ve solo Andina y la otra empresa responde 404 NO_ENCONTRADO
    Y El admin_empresa recibe 403 SIN_PERMISO
    Y El superadmin ve las dos empresas

  @CP-ORG-16 @alta
  Escenario: Indicadores de uso y cumplimiento de la consola
    Dado Empresa Andina con 48 usuarios activos, de los cuales 30 ingresaron en los últimos 30 días
    Cuando El superadmin abre Clientes
    Y Filtra por origen emifast y busca «andina» sin tilde ni mayúsculas
    Entonces La fila de Andina muestra 48 usuarios activos, 63 % de ingreso en 30 días y el mismo % de cumplimiento que GET /v1/tablero
    Y No aparecen planes, pagos, almacenamiento ni «Entrar como soporte»
    Y El filtro y la búsqueda traen solo las empresas que corresponden

  @CP-ORG-17 @alta
  Escenario: Suspender con motivo y reactivar
    Dado Empresa Andina activa
    Cuando El superadmin la suspende sin motivo
    Y La suspende con el motivo «Solicitud del cliente»
    Y Intenta suspenderla otra vez
    Y La reactiva
    Entonces Sin motivo responde 422 y la empresa sigue activa
    Y Con motivo queda suspendida y la auditoría guarda el motivo y quién lo hizo
    Y Suspenderla otra vez responde 409 TRANSICION_INVALIDA
    Y Al reactivarla sus usuarios vuelven a ingresar

  @CP-ORG-18 @alta
  Escenario: Nombrar el admin de una empresa que llegó sin admin
    Dado una empresa de FeSeguros que llegó de Emifast sin admin, y Empresa Andina, que tiene un admin activo
    Cuando Un admin de FeSeguros abre el detalle de la empresa sin admin y el de Empresa Andina
    Y En la empresa sin admin usa «Nombrar admin» con el documento, los nombres, los apellidos y el correo de una persona nueva
    Y La persona acepta la invitación
    Y Envía POST /empresas/{id}/admin para Empresa Andina
    Entonces «Nombrar admin» aparece solo en el detalle de la empresa sin admin
    Y La persona queda invitada con el rol admin_empresa y recibe la invitación por correo
    Y Al aceptarla queda activa y se le envía el Kit de arranque
    Y Empresa Andina responde 409 CONFLICTO «La empresa ya tiene un admin.»
    Y El nombramiento queda en registro_auditoria con quién lo hizo

  @CP-ORG-19 @alta
  Escenario: Nombrar admin a una persona que ya tiene cuenta en la empresa
    Dado tres empresas de FeSeguros sin admin: en una está Rosa, pre-matriculada; en otra, Juan, activo con PIN; y en la tercera, Carla, activa con contraseña
    Cuando Un admin de FeSeguros nombra admin a Rosa y Rosa acepta la invitación
    Y Nombra admin a Juan y Juan acepta la invitación
    Y Nombra admin a Carla
    Entonces Rosa y Juan reciben el rol admin_empresa en su misma cuenta, sin cuenta nueva, y el enlace de invitación de 7 días por correo
    Y Al definir su contraseña Rosa pasa de pre_matriculado a activo, Juan sigue activo y ya no ingresa con su PIN
    Y Carla recibe el rol admin_empresa y un aviso por correo, sin enlace, y sigue ingresando con su contraseña

  @CP-ORG-20 @alta @propuesto
  Escenario: Reenviar la invitación al admin activo que solo tiene PIN
    Dado una empresa de FeSeguros cuyo admin, Juan, se autoactivó con el QR antes de aceptar la invitación y quedó activo con PIN, y Rosa, trabajadora activa con PIN
    Cuando Un admin de FeSeguros abre el detalle de la empresa en Clientes y usa «Reenviar invitación» para Juan
    Y Juan acepta el enlace nuevo y define su contraseña
    Y El superadmin intenta reenviar la invitación a Rosa
    Entonces El detalle muestra «Reenviar invitación» y «Copiar enlace» para Juan
    Y Juan recibe por correo un enlace nuevo de 7 días y el anterior queda anulado
    Y Juan sigue activo, ingresa con su contraseña y ya no con su PIN
    Y El reenvío a Rosa responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»
    Y El reenvío queda en registro_auditoria con quién lo hizo
