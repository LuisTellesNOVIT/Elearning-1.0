# language: es
Característica: Usuarios

  @CP-USR-01 @alta
  Escenario: Alta de operario sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Completa DNI 41671945, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»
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
