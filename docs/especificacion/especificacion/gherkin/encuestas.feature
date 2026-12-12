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
