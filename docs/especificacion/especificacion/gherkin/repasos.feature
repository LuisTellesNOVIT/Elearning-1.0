# language: es
Característica: Repasos

  @CP-RPS-01 @alta @propuesto
  Escenario: Configuración general y de la empresa
    Dado la configuración inicial del repaso en una aseguradora con dos empresas
    Cuando El admin de aseguradora guarda la general con 10 y 45 días y 2 preguntas
    Y María, admin de Andina, guarda la suya con 5 preguntas
    Y María elige «Usar la general»
    Entonces Antes de guardar, las dos empresas ven 7, 30 y 90 días y 3 preguntas
    Y Con la suya, Andina ve 5 preguntas y la otra empresa sigue la general
    Y Al volver a la general, Andina ve 10 y 45 días y 2 preguntas
    Y El supervisor recibe 403 SIN_PERMISO al pedir la configuración

  @CP-RPS-02 @media @propuesto
  Escenario: Valores que no se aceptan
    Dado la pantalla Repasos de María
    Cuando Agrega el día 366
    Y Agrega el día 7, que ya está
    Y Quita los días hasta dejar uno e intenta quitar ese
    Y Elige «Los que elija» sin marcar ningún curso y guarda
    Entonces Muestra «Escribe un número de 1 a 365.»
    Y Muestra «Ese día ya está en la lista.»
    Y Muestra «Debe quedar al menos un repaso. Para no enviar ninguno, desactívalo arriba.»
    Y Muestra «Elige al menos un curso.» y no se guarda nada

  @CP-RPS-03 @crítica @propuesto
  Escenario: Responder el repaso
    Dado Norma con un repaso de 2 preguntas por responder
    Cuando Ingresa a Inicio y pulsa «Responder» en su repaso
    Y Falla la primera pregunta
    Y Acierta la segunda y termina
    Entonces Al fallar ve la respuesta correcta, la explicación y el enlace a la lectura
    Y Al terminar ve «Recordaste 1 de 2»
    Y Inicio ya no muestra el repaso
    Y Su nota, su certificado y sus puntos no cambian

  @CP-RPS-04 @alta @propuesto
  Escenario: Repaso vencido o de otra persona
    Dado Norma con un repaso cuyo plazo terminó ayer
    Cuando Norma responde una pregunta de ese repaso
    Y Carlos abre el repaso de Norma
    Entonces Responde 410 «El plazo para responder este repaso terminó.»
    Y Carlos recibe 404 NO_ENCONTRADO

  @CP-RPS-05 @alta @propuesto
  Escenario: El supervisor ve qué reforzar
    Dado dos trabajadores de Lima y uno de Callao que respondieron su repaso
    Cuando El supervisor de Lima abre Repasos
    Entonces Ve «2 de 2» respondidos, sin contar el de Callao
    Y Ve primero la pregunta que más fallaron, con su explicación
    Y No ve la configuración ni nombres de trabajadores

  @CP-RPS-06 @crítica @propuesto
  Escenario: El repaso llega a los días configurados
    Dado Rosa aprobó hace 7 días y Elena hace 60
    Cuando La tarea corre a las 10:00
    Y La tarea vuelve a correr ese día y el siguiente
    Y La tarea corre a las 22:00 con otro repaso por crear
    Entonces Rosa recibe un repaso, un correo y un aviso en la campana, una sola vez
    Y Elena no recibe repasos atrasados
    Y A las 22:00 no se crea ni se avisa nada

  @CP-RPS-07 @alta @propuesto
  Escenario: Cuándo no hay repaso
    Dado trabajadores que aprobaron hace 7 días
    Cuando El repaso está desactivado
    Y El curso no está entre los elegidos
    Y El certificado fue revocado
    Y El trabajador volvió a aprobar hace 2 días
    Entonces En ninguno de los cuatro casos se crea un repaso
    Y El que volvió a aprobar lo recibe a los 7 días de la fecha más reciente
