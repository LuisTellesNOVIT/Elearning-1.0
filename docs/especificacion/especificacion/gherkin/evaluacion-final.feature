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
