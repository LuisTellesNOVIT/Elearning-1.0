# language: es
Característica: Banco de preguntas

  @CP-BAN-01 @alta
  Escenario: Pregunta de opción múltiple con una sola correcta
    Dado el banco «Riesgo eléctrico y bloqueo LOTO»
    Cuando Pulsa «+ Nueva pregunta»
    Y Elige Opción múltiple, completa 4 alternativas, marca solo 1 correcta y guarda
    Entonces Muestra «Marca al menos 2 respuestas correctas.» y no guarda

  @CP-BAN-02 @media
  Escenario: Pregunta duplicada
    Dado existe «¿Qué significa LOTO?» en el banco
    Cuando Crea «¿que significa  loto?»
    Entonces Responde 409 «Esta pregunta ya existe en el banco.»

  @CP-BAN-03 @alta
  Escenario: Alerta de banco insuficiente
    Dado evaluación de Trabajos en altura sortea 10 y el banco tiene 7
    Cuando Abre el banco
    Entonces Aviso «La evaluación sortea 10 preguntas, pero el banco solo tiene 7.»
    Y El curso no se puede publicar

  @CP-BAN-04 @media
  Escenario: Descargar plantilla
    Dado el banco abierto
    Cuando Pulsa «Importar desde Excel» → «plantilla-banco-preguntas.xlsx»
    Entonces Descarga el .xlsx con hojas Instrucciones, Preguntas (encabezados A–I y listas desplegables) y Ejemplo

  @CP-BAN-05 @crítica
  Escenario: Importación con filas válidas, repetida y con error
    Dado un Excel con 6 filas: 3 válidas, 1 repetida, 1 sin respuesta correcta, 1 con tipo «Abierta»
    Cuando Sube el archivo
    Y Revisa la vista previa
    Y Elige «Omitir» repetidas y pulsa «Importar»
    Entonces Vista previa: 3 listas · 1 repetida · 2 con error, con motivo por fila
    Y Fila 5: «falta la respuesta correcta (columna H)»
    Y Se agregan solo 3 preguntas (origen = importacion)

  @CP-BAN-06 @media
  Escenario: Reemplazar repetidas
    Dado la vista previa con 1 repetida
    Cuando Elige «Reemplazar» e importa
    Entonces Se importan 4 preguntas; la repetida sustituye a la original
    Y Los intentos ya rendidos no cambian

  @CP-BAN-07 @alta
  Escenario: Archivo que no es la plantilla
    Dado un Excel cualquiera
    Cuando Lo sube
    Entonces Responde «El archivo no usa la plantilla oficial. Descárgala de nuevo.»
    Y Importación en estado fallida

  @CP-BAN-08 @baja
  Escenario: Descargar filas con error
    Dado una importación con 2 errores
    Cuando Pulsa «Descargar filas con error»
    Entonces Excel con las 2 filas y la columna «Error»

  @CP-BAN-09 @media
  Escenario: Hoja Ejemplo no se importa
    Dado la plantilla sin tocar la hoja Ejemplo y 2 filas en Preguntas
    Cuando Importa
    Entonces Se leen 2 filas, no 5

  @CP-BAN-10 @alta
  Escenario: Un solo banco por curso y empresa
    Dado Empresa Andina con el curso propio ALT y su banco, y el curso propio LOTO con el suyo
    Cuando Se intenta crear un segundo banco para ALT en la misma empresa
    Y Configura la evaluación final de ALT con el banco de LOTO
    Entonces La base rechaza el segundo banco (conflicto, 409)
    Y La evaluación no se guarda: responde 409

  @CP-BAN-11 @media
  Escenario: Largo de enunciado, alternativas y retroalimentación
    Dado el formulario «+ Nueva pregunta» con los demás datos correctos
    Cuando Guarda con un enunciado de 9 y luego de 501 caracteres
    Y Guarda con una alternativa vacía y luego de 251 caracteres
    Y Guarda con una retroalimentación de 501 caracteres
    Y Guarda con los límites: enunciado de 10 y de 500, alternativas de 1 y de 250, y retroalimentación de 500
    Entonces Los valores fuera de rango responden 422 y no se guardan
    Y Los valores límite se guardan

  @CP-BAN-12 @media
  Escenario: Dificultad obligatoria
    Dado el formulario «+ Nueva pregunta» con los demás datos correctos
    Cuando Guarda sin elegir dificultad
    Y Envía a la API la dificultad «extrema»
    Y Guarda con fácil, media y difícil
    Entonces Las dos primeras responden 422 y no se guardan
    Y Las tres últimas se guardan

  @CP-BAN-13 @crítica
  Escenario: Cambiar el banco no altera intentos rendidos
    Dado un intento enviado con nota 16.0 que incluyó las preguntas P1 y P2
    Cuando Edita el enunciado y la respuesta correcta de P1
    Y Elimina P2
    Y Consulta el intento ya rendido
    Entonces El intento conserva la nota 16.0
    Y Conserva P1 y P2 con el texto, las alternativas y las correctas que tenían al rendirlo
    Y Los intentos nuevos usan P1 corregida y no sortean P2

  @CP-BAN-14 @alta
  Escenario: La empresa no cambia el banco de un curso general
    Dado el curso SST del catálogo general con su banco y su evaluación
    Cuando El admin de empresa intenta crear, editar y borrar preguntas de ese banco
    Y El admin de empresa intenta cambiar su evaluación
    Y El superadmin edita una pregunta
    Entonces Los intentos del admin responden 403 SIN_PERMISO y nada cambia
    Y El admin sigue viendo el curso
    Y El cambio del superadmin se guarda
