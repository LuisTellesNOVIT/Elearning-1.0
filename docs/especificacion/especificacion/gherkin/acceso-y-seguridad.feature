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

  @CP-SEG-23 @alta
  Escenario: Nivel de privacidad según el rol y la empresa
    Dado una aseguradora de seguros y una IAFAS con un plan y una empresa cliente
    Cuando Consulta la API con cada rol
    Entonces En seguros todos ven el detalle
    Y En un plan, el admin y el supervisor ven solo cantidades de los cursos sensibles
    Y En una empresa cliente ven solo cantidades de todos los cursos

  @CP-SEG-24 @alta
  Escenario: En un plan solo se reservan los cursos sensibles
    Dado un plan con un curso sensible y uno corriente
    Cuando Consulta los cursos del plan
    Entonces El corriente sale con su detalle
    Y Del sensible salen solo las cifras

  @CP-SEG-25 @alta
  Escenario: Con menos de 5 personas no hay número
    Dado un grupo de 30 con un curso sensible de 4 personas y otro de 12, de las que faltan 3, y un grupo de 12 en que todos llevan el sensible
    Cuando Consulta sus cifras
    Entonces En el primero dice «Menos de 5 personas»
    Y En el segundo dice cuántas lo llevan y, en cuántas terminaron, «No se muestra por privacidad»; en el tercero no dice cuántas lo llevan

  @CP-SEG-26 @alta
  Escenario: Las cifras de una empresa cliente no se deducen
    Dado una empresa cliente con familiares y un curso con menos de 5 personas
    Cuando Suma y resta las cifras de sus cursos y sus totales
    Entonces Los familiares no entran a las cifras de los cursos
    Y El curso con menos de 5 no entra a ningún total
    Y Si un solo curso queda sin dato, también se reserva el siguiente más pequeño

  @CP-SEG-27 @alta
  Escenario: El curso sensible no aparece en ninguna salida
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta calificaciones, certificados, perfil, tablero, reportes, rutas, encuestas, repasos, prácticas, reseñas, envíos y comunidades
    Entonces Ninguna respuesta nombra el curso sensible ni a quien lo lleva
    Y El curso corriente sale con sus 13 personas

  @CP-SEG-28 @alta
  Escenario: Cantidades del curso sensible
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta GET /v1/reportes/cursos-privados
    Entonces Dice que 7 lo terminaron y no cuántas lo llevan, porque son todas las del plan
    Y El mensaje es «Por privacidad, este curso muestra solo cantidades.»

  @CP-SEG-29 @alta
  Escenario: Registros reservados de otra persona
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Pide el PDF y el reenvío de un certificado del curso sensible
    Y Da un intento extra en una matrícula de ese curso
    Y Abre la comunidad de ese curso
    Entonces Todo responde 404

  @CP-SEG-30 @alta
  Escenario: El afiliado ve todo lo suyo
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta GET /v1/me/matriculas
    Y Consulta GET /v1/me/certificados
    Entonces Ve el curso sensible, su avance y su certificado

  @CP-SEG-31 @alta
  Escenario: La administradora de la IAFAS y NOVIT conservan el detalle
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta las calificaciones del curso sensible
    Entonces Ve a cada persona con su nota

  @CP-SEG-32 @alta
  Escenario: La empresa cliente no ve cursos, notas ni familiares
    Dado una empresa cliente con 12 titulares en dos cursos, 6 los terminaron, y un familiar
    Cuando Consulta las mismas salidas de CP-SEG-27
    Y Abre la ficha del familiar
    Entonces Ninguna respuesta nombra un curso junto a una persona ni al familiar
    Y La ficha del familiar responde 404

  @CP-SEG-33 @alta
  Escenario: La empresa cliente ve cantidades
    Dado una empresa cliente con 12 titulares en dos cursos, 6 los terminaron, y un familiar
    Cuando Abre la ficha de un titular
    Y Consulta GET /v1/reportes/cursos-privados y los resultados de la encuesta
    Y Matricula a una persona y pide el Excel de calificaciones
    Entonces Por persona ve cuántos cursos tiene y cuántos terminó
    Y En el curso corriente ve 12 personas y 6 que terminaron; en el sensible, solo las 6; y de los familiares «Menos de 5 personas»
    Y La encuesta no muestra comentarios
    Y Matricular y exportar responden 403

  @CP-SEG-34 @alta
  Escenario: En seguros no cambia nada
    Dado una empresa cliente de una aseguradora de seguros con 13 trabajadores en un curso
    Cuando Consulta calificaciones, perfil, avance, certificados y matriculados
    Entonces Ve a cada persona con su curso, su nota y su certificado
