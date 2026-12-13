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

  @CP-SEG-11 @alta
  Escenario: Contraseña que no cumple la regla
    Dado un trabajador con CE AB1234567 que define su contraseña
    Cuando Prueba «Plan1» (5 caracteres)
    Y Prueba «solamenteletras» y «1234567890»
    Y Prueba «AB1234567», igual a su documento
    Y Prueba «Planta2026»
    Entonces Las cuatro primeras responden 422 «La contraseña debe tener al menos 8 caracteres, con letras y números.»
    Y «Planta2026» se acepta
    Y password_hash empieza con «$argon2id$» y la contraseña no aparece en claro en la base ni en los logs

  @CP-SEG-12 @crítica
  Escenario: Vencimiento y rotación de la sesión
    Dado un usuario con sesión iniciada
    Cuando Llama a GET /v1/me con un token de acceso emitido hace 16 minutos
    Y Llama a POST /v1/auth/refresh
    Y Vuelve a usar el refresh anterior
    Y Usa un refresh emitido hace 31 días
    Entonces El token vencido responde 401
    Y El refresh entrega un token de acceso y un refresh nuevos
    Y El refresh anterior responde 401
    Y El refresh de 31 días responde 401

  @CP-SEG-13 @alta
  Escenario: Cerrar sesión revoca el refresh
    Dado un usuario con sesión iniciada
    Cuando Cierra sesión
    Y Usa el refresh de esa sesión en POST /v1/auth/refresh
    Entonces sesion_acceso.revocada_en queda con fecha
    Y El refresh responde 401

  @CP-SEG-14 @alta
  Escenario: SSO rechazado por dominio o usuario inexistente
    Dado Empresa Andina con conexión Microsoft activa y dominio_permitido = andina.test
    Cuando Ingresa con Microsoft usando una cuenta @otraempresa.pe
    Y Ingresa con Microsoft usando nuevo@andina.test, que no existe en la empresa
    Entonces Las dos veces responde 403 «Tu cuenta no está registrada en esta empresa.»
    Y No se crea ningún usuario

  @CP-SEG-15 @alta
  Escenario: SSO con dominio permitido y usuario existente
    Dado un trabajador activo con correo @andina.test y la conexión Google de su empresa activa para ese dominio
    Cuando Pulsa «Google» e inicia sesión con ese correo
    Entonces Entra a su Inicio con su cuenta existente
    Y No se crea otro usuario

  @CP-SEG-16 @crítica
  Escenario: Auditoría de acciones sensibles
    Dado un admin de empresa y un superadmin con sesión iniciada
    Cuando El admin inicia sesión, cambia el rol de un usuario, importa usuarios, exporta calificaciones y elimina una sede sin trabajadores
    Y El superadmin cambia una integración
    Entonces Hay un registro_auditoria por cada acción, con usuario_id, accion, entidad, ip y fecha
    Y Los cambios guardan los valores antes y después

  @CP-SEG-17 @alta
  Escenario: La auditoría no se altera y se conserva 2 años
    Dado un registro de auditoría creado hace 23 meses
    Cuando Intenta modificarlo y borrarlo en la base con el rol de la aplicación
    Y Corren los procesos automáticos de limpieza
    Entonces La base rechaza la modificación y el borrado
    Y El registro sigue disponible

  @CP-SEG-18 @crítica
  Escenario: SSO de un administrador también pide el código
    Dado María Fuentes (admin_empresa) con la conexión Microsoft de su empresa activa y sin dispositivo recordado
    Cuando Ingresa con Microsoft
    Y Escribe el código de 6 dígitos que recibe por correo y marca «Recordar dispositivo»
    Y Cierra sesión e ingresa otra vez con Microsoft desde el mismo navegador
    Entonces Después de Microsoft no recibe tokens hasta escribir el código
    Y Con el código correcto entra al Tablero
    Y La segunda vez no pide código

  @CP-SEG-19 @crítica
  Escenario: Un DNI en dos empresas
    Dado el DNI 45392423 con una cuenta activa en Empresa Andina y otra en otra empresa de FeSeguros, las dos con la misma contraseña
    Cuando Ingresa con el DNI y una contraseña incorrecta
    Y Ingresa con el DNI y la contraseña correcta
    Y Elige Empresa Andina
    Entonces Con la contraseña incorrecta ve «Usuario o contraseña incorrectos.» y ninguna empresa
    Y Con la correcta aparece el selector con las 2 empresas
    Y Entra a Empresa Andina y solo ve los datos de esa cuenta

  @CP-SEG-20 @crítica
  Escenario: Primer ingreso del superadmin con app autenticadora
    Dado un superadmin recién creado que nunca ingresó
    Cuando Ingresa su correo y contraseña
    Y Escanea el QR con su app y escribe el código
    Y En otro ingreso usa un código de recuperación
    Y Vuelve a usar ese mismo código de recuperación
    Entonces No recibe tokens hasta registrar la app
    Y Recibe 10 códigos de recuperación
    Y El código de recuperación funciona una vez
    Y La segunda vez se rechaza

  @CP-SEG-21 @alta
  Escenario: Recuperar y cambiar la contraseña
    Dado un usuario activo con correo, contraseña y un dispositivo recordado
    Cuando Pide recuperar su contraseña
    Y Abre el enlace del correo y define una nueva con POST /v1/auth/restablecer
    Y Ingresa con la nueva
    Y La cambia con POST /v1/me/password
    Entonces El enlace llega por correo
    Y La contraseña anterior deja de funcionar
    Y El dispositivo recordado queda revocado con cada cambio

  @CP-SEG-22 @alta
  Escenario: Dos roles en una misma cuenta
    Dado Rosa Díaz con los roles supervisor (Planta Lima) y trabajador
    Cuando Consulta los usuarios de su sede
    Y Consulta GET /v1/me/matriculas
    Y Un supervisor sin el rol trabajador consulta GET /v1/me/matriculas
    Entonces Rosa ve a los trabajadores de Planta Lima
    Y Rosa ve sus propios cursos
    Y El supervisor sin rol trabajador recibe 403
