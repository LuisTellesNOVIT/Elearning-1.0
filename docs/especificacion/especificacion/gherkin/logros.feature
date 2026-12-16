# language: es
Característica: Logros

  @CP-LOG-01 @alta
  Escenario: Puntos por lección, una vez por lección y matrícula
    Dado Norma con SST en_curso y 0 puntos
    Cuando Completa la lección 1
    Y Vuelve a abrirla y el reproductor la marca completada otra vez
    Y Un admin abre la misma lección en vista previa
    Entonces Norma tiene 50 puntos con un solo movimiento «leccion»
    Y El admin no recibe puntos

  @CP-LOG-02 @alta
  Escenario: Puntos por curso aprobado
    Dado Norma con 1,150 puntos en N3 «Practicante» y la evaluación final de SST pendiente
    Cuando Aprueba la evaluación final con 16
    Y Después un admin revoca su certificado
    Entonces Recibe 200 puntos y queda con 1,350 en N4 «Prevencionista», con 250 para el N5
    Y Recibe en la campana el aviso de su nuevo nivel
    Y Al revocar el certificado conserva sus puntos

  @CP-LOG-03 @media
  Escenario: Tope diario de puntos de comunidad
    Dado Juan sin puntos de comunidad hoy
    Cuando Publica 2 preguntas y escribe 4 comentarios antes de las 23:59 de Lima
    Y Reacciona «útil» a 3 publicaciones y vota en una encuesta
    Y Escribe un comentario a las 00:05 del día siguiente
    Entonces Recibe 75 puntos ese día, por los primeros 5 aportes
    Y Las reacciones y el voto no suman
    Y El comentario del día siguiente suma 15

  @CP-LOG-04 @media
  Escenario: Racha semanal
    Dado Juan con lecciones completadas 3 semanas seguidas, de lunes a domingo en hora de Lima
    Cuando Corre el job del lunes a las 00:15 al cerrar cada semana
    Y Juan no completa ninguna lección la cuarta semana
    Entonces La primera semana no paga y la segunda y la tercera suman 100 puntos cada una
    Y Al cerrar la cuarta semana su racha vuelve a 0
    Y Correr de nuevo el job de la misma semana no duplica los puntos

  @CP-LOG-05 @media
  Escenario: Insignias que se otorgan una sola vez
    Dado Norma sin insignias y con un curso obligatorio pendiente
    Cuando Aprueba su primer curso en el primer intento con 20
    Y Aprueba otro curso a la primera
    Entonces Recibe «Primer certificado», «A la primera» y «Puntaje perfecto», cada una una sola vez y con su fecha
    Y Recibe un aviso en la campana por cada una, sin correo ni WhatsApp
    Y Logros muestra 3 de 9 insignias

  @CP-LOG-06 @media
  Escenario: Puntos de lo hecho antes de la etapa 4
    Dado Juan con 12 lecciones completadas y 2 cursos aprobados antes del despliegue de la etapa 4
    Cuando Corre el proceso único de RN-LOG-07
    Y Corre otra vez por error
    Entonces Juan tiene 1,000 puntos (12 × 50 + 2 × 200) y las insignias que le corresponden
    Y No recibe avisos por ese proceso
    Y La segunda corrida no cambia nada

  @CP-LOG-07 @alta
  Escenario: Logros y rendimiento son solo propios
    Dado Norma y Juan de Empresa Andina con puntos e insignias
    Cuando Norma abre Logros y Mi rendimiento
    Y Pide GET /v1/me/logros?usuario_id= con el id de Juan
    Y Un admin de Andina pide GET /v1/me/logros
    Entonces Norma ve solo sus puntos, nivel, racha, insignias, notas y horas
    Y Esa petición ignora el parámetro y devuelve solo los datos de Norma
    Y El admin sin rol trabajador recibe 403 SIN_PERMISO

  @CP-LOG-08 @media @propuesto
  Escenario: Insignias «Al día» y «Colaborador destacado»
    Dado en Andina, un trabajador que cumple todos sus cursos obligatorios (certificado vigente o por vencer), otro recién activado sin cursos obligatorios, uno en el top 10 del ranking con puntos de comunidad y otro sin puntos de comunidad
    Cuando Corre el job diario de las 00:30, hora de Lima
    Y El recién activado recibe un curso obligatorio y lo aprueba
    Y Corre otra vez el job
    Y Corre el proceso retroactivo de RN-LOG-07 con los mismos datos
    Entonces El que cumple recibe «Al día» y el del top 10, «Colaborador destacado», cada uno con su aviso en la campana
    Y El recién activado no recibe «Al día» sin cursos obligatorios; la recibe al emitirse su certificado
    Y Quien no tiene puntos de comunidad no recibe «Colaborador destacado» aunque la empresa tenga menos de 10 personas con puntos
    Y Correr otra vez el job no duplica insignias ni avisos
    Y El proceso retroactivo otorga «Al día» sin avisos y no otorga «Colaborador destacado»
