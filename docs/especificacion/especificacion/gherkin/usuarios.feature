# language: es
Característica: Usuarios

  @CP-USR-01 @alta
  Escenario: Alta de operario sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Completa DNI 41671945, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo
    Y Guarda
    Entonces Se crea en estado invitado
    Y Recibe la invitación por WhatsApp (aceptó) con enlace que vence en 7 días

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
    Dado un Excel con 100 filas, 3 con DNI inválido
    Cuando Sube el archivo
    Y Revisa el resultado
    Entonces 97 usuarios creados
    Y Descarga Excel con las 3 filas y el motivo de cada error
