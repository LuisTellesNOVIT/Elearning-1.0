# language: es
Característica: Encuestas

  @CP-ENC-01 @alta
  Escenario: Pregunta sin categoría
    Dado Encuestas → Configuración → Preguntas
    Cuando Pulsa «+ Agregar pregunta»
    Y Escribe el texto, elige Estrellas y pulsa «Guardar» sin categoría
    Entonces Muestra «Elige la categoría de evaluación de la pregunta.»

  @CP-ENC-02 @media
  Escenario: Crear categoría nueva
    Dado una pregunta en edición
    Cuando Escribe «Seguridad» y pulsa «+ Crear categoría»
    Y Guarda
    Entonces La categoría se crea y queda elegida
    Y Aparece en el resumen de categorías y en el promedio del dashboard

  @CP-ENC-03 @alta
  Escenario: Un solo envío por trabajador y curso
    Dado disparadores «al aprobar» y «al emitir certificado» activos
    Cuando El trabajador aprueba y se emite el certificado
    Entonces Se crea un único envio_encuesta

  @CP-ENC-04 @crítica
  Escenario: Responder por enlace sin contraseña
    Dado un envío por WhatsApp
    Cuando Abre el enlace en el celular
    Y Responde todas las preguntas y envía
    Entonces Ve la encuesta sin iniciar sesión
    Y Estado respondido
    Y Al reabrir el enlace: «Esta encuesta ya fue respondida»

  @CP-ENC-05 @media
  Escenario: Enlace vencido
    Dado un envío de hace 16 días
    Cuando Abre el enlace
    Entonces Pantalla «Este enlace venció» (410)

  @CP-ENC-06 @media
  Escenario: Recordatorio único
    Dado recordatorio a 3 días y sin respuesta
    Cuando Pasan 3 y luego 6 días
    Entonces Se envía 1 recordatorio a los 3 días y ninguno más

  @CP-ENC-07 @alta
  Escenario: Promedio por categoría
    Dado Contenido con 2 preguntas: estrellas 4 y NPS 8
    Cuando Abre el dashboard de encuestas
    Entonces Contenido = ((4/5 + 8/10)/2) × 5 = 4.0 / 5 y se indica «(2 preguntas)»

  @CP-ENC-08 @alta
  Escenario: WhatsApp sin consentimiento
    Dado trabajador con acepta_whatsapp = false y con correo
    Cuando Se dispara la encuesta
    Entonces Se envía solo por correo

  @CP-ENC-09 @media
  Escenario: Abrir informe PDF
    Dado Encuestas → Dashboard
    Cuando Pulsa «⬇ Informe PDF»
    Entonces Abre el informe con marca FeSeguros y «Plataforma operada por NOVIT Learning»
    Y Sección 3 con promedio por categoría de evaluación

  @CP-ENC-10 @media
  Escenario: Cantidad de preguntas de la encuesta
    Dado Encuestas → Configuración → Preguntas
    Cuando Guarda la encuesta sin preguntas
    Y Guarda la encuesta con 11 preguntas
    Y Agrega la pregunta 7 y guarda
    Y Guarda con 10 preguntas
    Y Abre la vista previa
    Entonces Con 0 y 11 responde 422
    Y Con 7 la pantalla avisa que se recomiendan 6 como máximo y permite guardar
    Y Con 10 se guarda
    Y El comentario libre aparece siempre al final

  @CP-ENC-11 @alta
  Escenario: Cada disparador crea el envío
    Dado tres empresas, cada una con un solo disparador activo y distinto
    Cuando En cada empresa, un trabajador llega al 100 % de avance
    Y Aprueba el examen
    Y Se emite su certificado
    Entonces En la primera, el envío se crea al llegar al 100 %
    Y En la segunda, al aprobar
    Y En la tercera, al emitirse el certificado
    Y envio_encuesta.disparador guarda el que corresponde

  @CP-ENC-12 @alta
  Escenario: Cálculo del NPS
    Dado una pregunta NPS con 10 respuestas: 10, 10, 9, 9, 9, 8, 8, 7, 6 y 0
    Cuando Abre el dashboard de encuestas
    Entonces NPS = 50 % promotores − 20 % detractores = 30
    Y Las respuestas de estrellas y caritas no cambian el NPS

  @CP-ENC-13 @crítica
  Escenario: Privacidad de las respuestas
    Dado Juan Quispe respondió una encuesta con un comentario
    Cuando Otro trabajador llama a GET /v1/encuestas/resultados
    Y El admin de Empresa Andina abre los resultados
    Y El admin de otra empresa abre los suyos
    Y El admin de aseguradora abre los resultados y genera el informe
    Entonces El trabajador recibe 403
    Y El admin de Empresa Andina ve el comentario firmado «Juan Q.»
    Y El admin de la otra empresa no ve nada de Empresa Andina
    Y El admin de aseguradora ve promedios, NPS e informe, sin comentarios ni respuestas individuales, tampoco en la respuesta de la API

  @CP-ENC-14 @media
  Escenario: No se elimina una categoría con preguntas
    Dado la categoría «Instructor» con 1 pregunta y la categoría «Seguridad» sin preguntas
    Cuando María elimina «Instructor» y luego «Seguridad»
    Y Crea la categoría «instructor» en minúsculas
    Entonces Eliminar «Instructor» responde 409 y no cambia nada
    Y «Seguridad» se elimina
    Y Crear «instructor» responde 409 porque ya existe

  @CP-ENC-15 @alta
  Escenario: Editar la encuesta con respuestas conserva los resultados
    Dado la encuesta de Andina con 10 respuestas y satisfacción 4.5 sobre 5
    Cuando María cambia el texto de una pregunta y borra otra
    Entonces Se crea una versión nueva de la encuesta y la anterior queda inactiva
    Y El dashboard sigue mostrando 4.5 para las 10 respuestas anteriores
    Y Un envío creado antes del cambio se responde con las preguntas con que se creó

  @CP-ENC-16 @media
  Escenario: Una encuesta inactiva no crea envíos
    Dado una empresa nueva con su encuesta inicial inactiva
    Cuando Un trabajador aprueba un curso
    Y El admin activa la encuesta y otro trabajador aprueba
    Entonces El primero no recibe encuesta
    Y El segundo sí

  @CP-ENC-17 @media
  Escenario: Compartir el resumen por WhatsApp sin datos privados
    Dado el dashboard de Encuestas de Andina con comentarios de trabajadores
    Cuando María pulsa «💬 Enviar por WhatsApp»
    Entonces Se abre WhatsApp con el NPS, la satisfacción y la tasa de respuesta del periodo
    Y El texto no lleva comentarios, nombres ni enlaces públicos
    Y La plataforma no registra ningún envío de WhatsApp

  @CP-ENC-18 @alta
  Escenario: Responder la encuesta dentro de la plataforma
    Dado Juan Quispe aprueba EPP a las 22:00 y su envío de encuesta queda programado para las 07:00
    Cuando Pulsa «Responder encuesta del curso (1 min)» y responde todas las preguntas
    Entonces La respuesta queda con canal plataforma y el envío pasa a respondido
    Y A las 07:00 no sale el correo ni, después, el recordatorio
    Y El aviso desaparece de Mis certificados
    Y GET /v1/me/encuestas/{envio_id} de otro trabajador responde 404

  @CP-ENC-19 @alta
  Escenario: Respuestas incompletas o fuera de rango
    Dado un enlace de encuesta vigente con una pregunta de estrellas, una de caritas y una NPS
    Cuando Envía estrellas 6, caritas 0, NPS 11
    Y Envía sin responder la pregunta NPS
    Y Envía un comentario de 1,001 caracteres
    Y Envía estrellas 5, caritas 3, NPS 10 y un comentario de 1,000 caracteres
    Entonces Los tres primeros responden 422 y el envío sigue sin responder
    Y El último se guarda y el envío queda respondido

  @CP-ENC-20 @media
  Escenario: Reseña pública opcional al terminar la encuesta
    Dado Juan respondió la encuesta de EPP desde la plataforma
    Cuando Ve la invitación a publicar una reseña y la omite
    Y Vuelve otro día y publica una reseña de 4 estrellas desde el detalle del curso
    Entonces Omitirla no cambia la encuesta respondida
    Y La reseña aparece en las reseñas públicas del curso, y las respuestas de la encuesta no
