# language: es
Característica: Acceso y seguridad

  @CP-SEG-01 @alta
  Escenario: Ingreso con DNI y contraseña
    Dado un trabajador activo con DNI 45392423 y contraseña «Planta2026»
    Cuando Abre el login del portal FeSeguros
    Y Escribe 45392423 en «Correo o DNI»
    Y Escribe la contraseña y pulsa «Ingresar»
    Entonces Entra a su Inicio
    Y Se registra ultimo_acceso y un registro de auditoría «login»

  @CP-SEG-02 @media
  Escenario: DNI con menos de 8 dígitos
    Dado el login abierto
    Cuando Escribe 4539242 y una contraseña
    Y Pulsa «Ingresar»
    Entonces Muestra «Ingresa un correo válido o tu DNI de 8 dígitos.»
    Y No se llama a la API

  @CP-SEG-03 @alta
  Escenario: Bloqueo tras 5 intentos fallidos
    Dado un usuario activo
    Cuando Ingresa 5 veces una contraseña incorrecta
    Entonces El 5.º intento responde 423 «Demasiados intentos. Vuelve a intentar en 15 minutos.»
    Y usuario.estado = bloqueado y bloqueado_hasta = ahora + 15 min
    Y Con la contraseña correcta antes de 15 min sigue bloqueado

  @CP-SEG-04 @alta
  Escenario: Mensaje genérico ante credenciales erradas
    Dado un correo que no existe
    Cuando Intenta ingresar con ese correo
    Entonces Muestra «Usuario o contraseña incorrectos.» igual que con contraseña errada
    Y El tiempo de respuesta es similar en ambos casos

  @CP-SEG-05 @alta
  Escenario: 2FA obligatorio para admin
    Dado María Fuentes (admin_empresa) sin dispositivo recordado
    Cuando Ingresa correo y contraseña
    Y Recibe el código por correo
    Y Escribe el código
    Entonces Antes del código no recibe tokens (requiere_2fa = true)
    Y Con el código correcto entra al Tablero
    Y En la etapa 0 el código llega solo por correo; la variante por WhatsApp se prueba desde la etapa 2 (decisión #3)

  @CP-SEG-06 @alta
  Escenario: Código 2FA vencido
    Dado un código emitido hace 6 minutos
    Cuando Escribe ese código
    Entonces Responde 401 «El código venció. Te enviamos uno nuevo.»
    Y Se emite un código nuevo y el anterior queda inválido

  @CP-SEG-07 @media
  Escenario: Tres códigos incorrectos
    Dado un desafío 2FA activo
    Cuando Escribe 3 códigos incorrectos
    Entonces Tras el 3.º, bloqueo de 15 minutos
    Y El contador muestra «Te quedan N intentos» en los dos primeros

  @CP-SEG-08 @media
  Escenario: Recordar dispositivo 30 días
    Dado un ingreso con «Recordar dispositivo» marcado
    Cuando Cierra sesión y vuelve a ingresar desde el mismo navegador
    Entonces No pide código
    Y Tras cambiar la contraseña vuelve a pedir código

  @CP-SEG-09 @crítica
  Escenario: Aislamiento entre empresas
    Dado admin de Empresa Andina con token válido
    Cuando Llama GET /v1/usuarios/{id} con el id de un usuario de otra empresa
    Entonces Responde 404 (no revela que existe)
    Y La consulta directa en BD con el rol de la app tampoco lo devuelve (RLS)

  @CP-SEG-10 @alta
  Escenario: Supervisor solo ve su sede
    Dado un supervisor con alcance Planta Lima
    Cuando Abre Calificaciones
    Entonces Solo aparecen trabajadores de Planta Lima
    Y El filtro de sede muestra solo su sede
