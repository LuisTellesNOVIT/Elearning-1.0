# language: es
Característica: Prácticas

  @CP-PRA-01 @crítica @propuesto
  Escenario: Registrar una práctica demostrada
    Dado Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro
    Cuando Pedro abre Prácticas y elige a Rosa
    Y Marca «Lo hizo bien» en los seis pasos y guarda
    Entonces Antes de marcar, el botón dice «Faltan 6 pasos» y no se puede pulsar
    Y Al guardar ve que Rosa demostró la tarea
    Y La nota, el certificado, la matrícula y los puntos de Rosa no cambian
    Y Rosa ve «Demostrada» en Inicio, con el aviso de que no la autoriza a operar equipos

  @CP-PRA-02 @crítica @propuesto
  Escenario: Un paso crítico por reforzar
    Dado Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro
    Cuando Pedro marca «A reforzar» en Libera y «Lo hizo bien» en los demás
    Y Escribe qué debe mejorar y guarda
    Y Rosa abre Inicio y Mi perfil
    Entonces Al marcar Libera ve «Detén la tarea. Corrijan este paso antes de seguir.»
    Y Pedro ve que Rosa debe reforzar y que la próxima práctica es en 7 días
    Y Rosa ve en los dos lugares el paso por reforzar, la nota de Pedro, la próxima fecha y «Repasar la lección»

  @CP-PRA-03 @alta @propuesto
  Escenario: Guardar una sola vez
    Dado Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro
    Cuando Pedro marca los seis pasos y se corta la conexión al guardar
    Y Vuelve la conexión y guarda de nuevo
    Y La misma práctica se envía otras dos veces a la vez
    Y Se envía otra práctica sin un paso
    Entonces Sin conexión, la pantalla conserva los seis pasos marcados
    Y Queda una sola práctica registrada
    Y La práctica incompleta responde 422 «Marca todos los pasos antes de guardar.»

  @CP-PRA-04 @alta @propuesto
  Escenario: Plazo para demostrar
    Dado trabajadores que aprobaron en distintas fechas un curso con práctica y un plazo de 30 días
    Cuando Rosa aprobó hace 5 días
    Y Luego se mira a quien aprobó hace 31 días
    Y Luego se mira a quien aprobó antes de que se activara la práctica
    Entonces Rosa tiene 25 días más
    Y Quien aprobó hace 31 días sigue pendiente, marcada «Fuera de plazo», y puede seguir usando la plataforma
    Y Quien aprobó antes cuenta 30 días desde la activación
    Y Quien ya no tiene el certificado vigente no tiene práctica

  @CP-PRA-05 @media @propuesto
  Escenario: Vencimiento de una práctica demostrada
    Dado prácticas demostradas con vigencia de 1 año y de 6 meses
    Cuando Llega el último día de vigencia
    Y Pasa el último día
    Y Se revoca el certificado
    Entonces El último día sigue demostrada
    Y Al día siguiente vuelve a pendiente, con un plazo nuevo
    Y Con el certificado revocado deja de contar
    Y Cambiar la vigencia no cambia lo ya registrado

  @CP-PRA-06 @crítica @propuesto
  Escenario: Nadie registra la suya
    Dado Pedro, supervisor de Lima, y María, admin de empresa, que aprobaron Bloqueo y etiquetado
    Cuando Pedro intenta registrar la suya
    Y María intenta registrar la suya
    Y María registra la de Pedro
    Entonces Pedro ve la suya sin poder abrirla y la API responde 403 «Nadie registra su propia práctica.»
    Y María recibe el mismo 403
    Y La de Pedro queda demostrada

  @CP-PRA-07 @crítica @propuesto
  Escenario: Cada uno en su alcance
    Dado trabajadores de Lima, de Callao y de otra empresa que aprobaron Bloqueo y etiquetado
    Cuando El supervisor de Lima abre Prácticas
    Y Intenta registrar al de Callao y al de otra empresa
    Y Lo intentan un trabajador, el admin de aseguradora y el superadmin
    Entonces Solo ve a los de Lima
    Y Recibe 404 en los dos casos y no se guarda nada
    Y Los tres reciben 403 SIN_PERMISO

  @CP-PRA-08 @alta @propuesto
  Escenario: Configuración general y de la empresa
    Dado la configuración inicial de la práctica en una aseguradora con dos empresas
    Cuando El admin de aseguradora guarda la general con 60 días de plazo
    Y María, admin de Andina, desactiva la suya
    Y María vuelve a la general
    Entonces Antes de guardar, las dos empresas ven 30 días y Bloqueo y etiquetado
    Y Con la suya, los trabajadores de Andina no tienen práctica y los de la otra empresa tienen 60 días
    Y Al volver a la general, Andina tiene 60 días
    Y El supervisor recibe 403 SIN_PERMISO al pedir la configuración de la práctica

  @CP-PRA-09 @media @propuesto
  Escenario: Solo registra el supervisor
    Dado la configuración de Andina con «Solo supervisor»
    Cuando María intenta registrar a Rosa
    Y María registra a Pedro, que es supervisor
    Y María guarda la configuración sin cursos y con 20 días de plazo
    Entonces Recibe 403 «En tu empresa, la práctica la registra el supervisor de la sede.»
    Y La de Pedro se guarda
    Y Responde 422 con «Elige al menos un curso.» y «Elige un plazo de 7, 15, 30 o 60 días.»

  @CP-PRA-10 @alta @propuesto
  Escenario: Dónde reforzar
    Dado prácticas registradas en Lima y en Callao, con Libera por reforzar en Callao
    Cuando María abre los resultados de Prácticas
    Y El supervisor de Lima abre los suyos
    Y El admin de aseguradora pide el reporte
    Entonces María ve las dos sedes, primero la que tiene menos demostradas, y que Libera es el paso que más se refuerza
    Y El supervisor ve solo Lima
    Y El admin de aseguradora ve también la empresa de cada sede y ningún nombre de trabajador

  @CP-PRA-11 @alta @propuesto
  Escenario: Aviso de los lunes
    Dado prácticas pendientes en Lima, con supervisor, y en Callao, sin supervisor
    Cuando Es lunes a las 08:00
    Y La tarea vuelve a correr el mismo lunes y el martes
    Y La empresa elige solo campana y llega otro lunes
    Y La empresa desactiva la práctica y llega otro lunes
    Entonces El supervisor recibe las de Lima, sin la suya
    Y El admin de empresa recibe las de Callao y la del supervisor
    Y Cada uno recibe un solo correo y un aviso en la campana, sin nombres
    Y Con solo campana no sale correo, y desactivada no sale nada
