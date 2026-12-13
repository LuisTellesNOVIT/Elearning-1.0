# language: es
Característica: Reportes

  @CP-REP-01 @alta
  Escenario: Programación semanal y mensual
    Dado hoy es sábado 12/12/2026
    Cuando Programa el reporte de avance semanal a 1 destinatario
    Y Programa otro mensual a 10 destinatarios
    Entonces El semanal queda para el lunes 14/12/2026 a las 08:00, hora de Lima
    Y El mensual queda para el 01/01/2027 a las 08:00, hora de Lima
    Y Al llegar la hora se genera y se envía a todos los destinatarios

  @CP-REP-02 @media
  Escenario: Destinatarios inválidos
    Dado el formulario «Programar envío» por correo
    Cuando Guarda sin destinatarios
    Y Guarda con 11 destinatarios
    Y Guarda con el destinatario «maria@»
    Entonces Las tres veces responde 422 y no se programa nada

  @CP-REP-03 @crítica
  Escenario: Cálculo del cumplimiento
    Dado 10 pares de trabajador activo y curso obligatorio (6 Aprobado, 1 Por vencer, 1 Vencido, 1 En curso y 1 No iniciado); y además 1 matrícula cerrada, 1 de un usuario inactivo y 1 de un curso no obligatorio
    Cuando Abre el Tablero y el reporte de avance
    Y Revisa el avance por sede
    Entonces Los dos muestran 70 %
    Y Las 3 últimas matrículas no cuentan
    Y Cada sede usa la misma fórmula con sus trabajadores

  @CP-REP-04 @alta
  Escenario: Trabajadores al día y cursos críticos
    Dado 4 trabajadores con un curso obligatorio: uno aprobado, uno vencido, uno sin aprobar con fecha límite de ayer y uno en curso con fecha límite de mañana; y 7 cursos obligatorios con distinto cumplimiento
    Cuando Abre el Tablero
    Entonces Hay 2 al día: el aprobado y el que aún está en plazo
    Y Muestra los 5 cursos con menor cumplimiento
    Y Si dos empatan, primero va el de alto riesgo

  @CP-REP-05 @crítica
  Escenario: Cumplimiento con dos matrículas del mismo curso
    Dado dos trabajadores con el curso obligatorio SST: Norma con el certificado vigente, y Juan con el certificado por vencer y su matrícula de recertificación en no_iniciado
    Cuando Abre el Tablero y el reporte de avance
    Y Juan empieza la recertificación, sin aprobarla
    Y El certificado de Juan vence sin que haya aprobado
    Y Juan aprueba la recertificación
    Entonces Al inicio los dos muestran 100 %: Juan cuenta una sola vez y cumple
    Y Mientras cursa, sigue en 100 %
    Y Al vencer baja a 50 %, sobre 2 y no sobre 3
    Y Al aprobar vuelve a 100 %
