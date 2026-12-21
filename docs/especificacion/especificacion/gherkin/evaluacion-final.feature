# language: es
Característica: Evaluación final

  @CP-EVA-01 @alta
  Escenario: Sorteo distinto por intento
    Dado banco de 32 preguntas, sorteo de 10
    Cuando Inicia el intento 1 y anota las preguntas
    Y Inicia el intento 2 (después de 24 h)
    Entonces Cada intento tiene 10 preguntas
    Y El conjunto u orden difiere entre intentos

  @CP-EVA-02 @crítica
  Escenario: Cálculo de nota
    Dado un intento de 10 preguntas
    Cuando Responde 7 correctas y envía
    Entonces Nota 14.0 → Aprobado
    Y Se emite certificado

  @CP-EVA-03 @alta
  Escenario: Múltiple sin puntaje parcial
    Dado una pregunta múltiple con correctas A, B, D
    Cuando Marca A y B
    Entonces La pregunta cuenta como incorrecta

  @CP-EVA-04 @alta
  Escenario: Espera de 24 horas entre intentos
    Dado intento 1 desaprobado hace 2 horas
    Cuando Pulsa «Rendir evaluación»
    Entonces Muestra «Podrás volver a intentarlo el {fecha} a las {hora}.»

  @CP-EVA-05 @alta
  Escenario: Tres intentos desaprobados
    Dado intentos 1 y 2 con nota < 14
    Cuando Rinde el intento 3 con nota 12
    Entonces Matrícula en estado desaprobado
    Y El botón de evaluación desaparece
    Y El admin ve al trabajador en «Requieren acción»

  @CP-EVA-06 @media
  Escenario: Intento extra por admin
    Dado una matrícula desaprobada
    Cuando Pulsa «Habilitar intento extra»
    Entonces El trabajador puede rendir 1 vez más de inmediato, sin esperar 24 horas (decisión #22)
    Y Queda registro de auditoría con el motivo

  @CP-EVA-07 @media
  Escenario: Tiempo límite vence
    Dado evaluación con 15 min, 6 respondidas de 10
    Cuando Deja pasar el tiempo
    Entonces Se envía sola y califica 4 sin responder como incorrectas

  @CP-EVA-08 @media
  Escenario: Mejor nota cuenta
    Dado intento 1 = 15, intento 2 no aplica (ya aprobado)
    Cuando Revisa Calificaciones
    Entonces Nota final 15

  @CP-EVA-09 @alta
  Escenario: Cantidad de preguntas a sortear
    Dado un curso con un banco de 60 preguntas y otro con un banco de 32
    Cuando En el de 60, configura el sorteo en 4 y luego en 51
    Y En el de 60, configura 5 y luego 50
    Y En el de 32, configura 33 y luego 32
    Entonces 4, 51 y 33 de 32 responden 422 y no se guardan
    Y 5, 50 y 32 de 32 se guardan

  @CP-EVA-10 @alta
  Escenario: Retomar el intento en otro dispositivo
    Dado un intento en_curso con 4 de 10 preguntas respondidas en el celular
    Cuando Abre la evaluación en una computadora
    Y Llama a POST /v1/matriculas/{id}/intentos con ese intento todavía abierto
    Entonces Ve las mismas 10 preguntas, en el mismo orden y con sus 4 respuestas
    Y El segundo inicio responde 409 y no se crea otro intento

  @CP-EVA-11 @alta
  Escenario: Respuestas ocultas al enviar
    Dado una evaluación con mostrar_respuestas = false
    Cuando Envía el intento
    Entonces Ve su nota y si aprobó
    Y Ni la pantalla ni la respuesta de la API traen las correctas o la retroalimentación

  @CP-EVA-12 @media
  Escenario: Respuestas visibles al enviar
    Dado una evaluación con mostrar_respuestas = true
    Cuando Inicia el intento
    Y Responde y lo envía
    Entonces Antes de enviar, la API no revela las correctas
    Y Al enviar ve las respuestas correctas y la retroalimentación de cada pregunta

  @CP-EVA-13 @crítica
  Escenario: Nota mínima de la empresa, fija en la matrícula
    Dado Empresa Andina con nota mínima 14.0 y Juan matriculado en el curso general SST
    Cuando La empresa cambia su nota mínima a 16.0
    Y Norma se matricula en SST
    Y Juan y Norma obtienen 15.0
    Entonces La matrícula de Juan guarda 14.0 y la de Norma 16.0
    Y Juan aprueba
    Y Norma no aprueba

  @CP-EVA-14 @alta
  Escenario: Anular un intento y volver a rendir sin esperar
    Dado un trabajador con el intento 1 desaprobado hace 25 horas y el intento 2 en_curso
    Cuando Llama a POST /v1/intentos/{id}/anular sin motivo
    Y Lo llama con motivo
    Y El trabajador inicia un intento
    Entonces Sin motivo no se anula
    Y Con motivo el intento queda anulado y auditado
    Y El trabajador inicia otro intento de inmediato, sin esperar 24 horas
    Y El anulado no cuenta: lleva usado 1 intento y el nuevo es el segundo

  @CP-EVA-15 @alta
  Escenario: Intento sin tiempo límite abandonado
    Dado una evaluación sin tiempo límite y un intento en_curso iniciado hace 24 horas, con 6 de 10 respondidas, las 6 correctas
    Cuando Corre el proceso de cierre
    Entonces El intento pasa a expirado
    Y Se califica con 12.0
    Y Cuenta como uno de los 3 intentos

  @CP-EVA-16 @alta
  Escenario: El intento extra no espera 24 horas
    Dado una matrícula desaprobada cuyo tercer intento se envió hace 1 hora
    Cuando El admin habilita un intento extra con motivo
    Y El trabajador lo inicia de inmediato y desaprueba
    Y El admin habilita otro
    Entonces El trabajador puede rendir sin esperar
    Y Se habilitan de uno en uno y sin tope
    Y Cada uno queda auditado con su motivo

  @CP-EVA-17 @alta @propuesto
  Escenario: Tres intentos sin repetir preguntas
    Dado un trabajador con avance 100 %, un banco de 60 preguntas y un sorteo de 20
    Cuando Rinde el intento 1 y desaprueba
    Y Rinde el intento 2 después de 24 horas y desaprueba
    Y Rinde el intento 3 después de 24 horas
    Entonces Cada uno de los 3 intentos tiene 20 preguntas
    Y Los 3 intentos no repiten ninguna pregunta
    Y Entre los 3 intentos salen las 60 preguntas del banco

  @CP-EVA-18 @media @propuesto
  Escenario: Con un banco chico, completa con las preguntas ya vistas
    Dado un trabajador con avance 100 %, un banco de 25 preguntas, un sorteo de 20 y el intento 1 desaprobado hace 25 horas
    Cuando Inicia el intento 2
    Entonces El intento 2 trae las 5 preguntas que no salieron en el intento 1
    Y Lo completa con 15 preguntas del intento 1
    Y No repite ninguna pregunta dentro del intento
