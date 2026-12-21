# language: es
Característica: Cursos y progreso

  @CP-CUR-01 @alta
  Escenario: Publicar curso incompleto
    Dado un curso sin portada ni evaluación final
    Cuando Pulsa «Publicar»
    Entonces Responde 422 «Para publicar falta: portada, evaluación final.»
    Y El curso sigue en borrador

  @CP-CUR-02 @media
  Escenario: Archivo de video demasiado grande
    Dado el editor de lección de video
    Cuando Sube un MP4 de 2.5 GB
    Entonces Rechaza con «El archivo supera el máximo de 2048 MB.»

  @CP-CUR-03 @media
  Escenario: Título de curso repetido o fuera de rango
    Dado Empresa Andina tiene el curso «Trabajos en altura»
    Cuando Crea otro curso propio con el título «Trabajos en altura»
    Y Crea cursos con títulos de 4 y de 121 caracteres
    Y Crea cursos con títulos de 5 y de 120 caracteres
    Y El admin de otra empresa crea «Trabajos en altura»
    Entonces El repetido responde 409 «Ya existe un curso con ese título.»
    Y Con 4 y 121 responde 422 VALIDACION
    Y Con 5 y 120 se crean
    Y La otra empresa sí puede crearlo

  @CP-CUR-04 @media
  Escenario: Portada que no cumple los requisitos
    Dado un curso en borrador
    Cuando Sube una portada GIF
    Y Sube un JPG de 1279×720
    Y Sube un PNG de 5.1 MB
    Y Sube un WebP de 1600×1200 y 2 MB
    Entonces Las tres primeras responden 422 y el curso no cambia de portada
    Y La cuarta se acepta y queda recortada a 16:9

  @CP-CUR-05 @alta
  Escenario: Curso publicado con matrículas activas
    Dado un curso publicado con 2 matrículas en curso
    Cuando Intenta eliminarlo
    Y Lo archiva
    Y Intenta matricular a otro trabajador
    Y Un trabajador ya matriculado continúa sus lecciones
    Entonces Eliminar responde 409 y el curso se conserva
    Y Archivar lo deja en estado archivado
    Y La matrícula nueva se rechaza con 409
    Y Las 2 matrículas siguen activas y guardan avance

  @CP-CUR-06 @alta
  Escenario: Nueva versión conserva el avance
    Dado un curso publicado en versión 1 con 10 lecciones y un trabajador en_curso con las lecciones 1 a 4 completadas (40 %)
    Cuando El admin cambia el contenido de la lección 4 y publica el cambio
    Y El trabajador abre el curso
    Entonces curso.version y matricula.version_curso pasan a 2
    Y Las lecciones 1 a 3 siguen completadas
    Y La lección 4 queda pendiente
    Y avance_pct se recalcula a 30

  @CP-CUR-07 @alta
  Escenario: Video en HLS para conexión lenta
    Dado un admin confirmó la subida de un MP4 de 1080p en una lección
    Cuando Termina el proceso de transcodificación
    Y Un trabajador matriculado llama a GET /v1/lecciones/{id}/reproducir
    Y Reproduce con la red limitada a 3G
    Entonces Existen las versiones HLS de 360p y 720p
    Y La respuesta trae la URL firmada de la lista HLS
    Y El reproductor usa 360p con la red lenta

  @CP-CUR-08 @alta
  Escenario: Código del curso
    Dado el catálogo general con el curso SST y Empresa Andina con el curso propio AND1
    Cuando Crea cursos con los códigos «S» y «SEGURID»
    Y Crea un curso con el código «SST» y otro con «AND1»
    Y Crea un curso con el código «AND2», lo cambia a «AND3» en borrador y lo publica
    Y Intenta cambiar el código del curso publicado
    Entonces «S» y «SEGURID» responden 422 VALIDACION
    Y «SST» y «AND1» responden 409 CONFLICTO
    Y En borrador el código se puede cambiar
    Y Publicado, el código no cambia

  @CP-CUR-09 @alta
  Escenario: Lecciones de texto, de enlace y materiales
    Dado el editor de un curso en borrador
    Cuando Guarda una lección de texto con un script incrustado
    Y Guarda una lección de texto de 50,001 caracteres
    Y Guarda una lección de enlace con una dirección http:// y otra con https://
    Y Adjunta un PDF como material a una lección de video
    Entonces El texto se guarda sin el script
    Y La de 50,001 caracteres responde 422
    Y La de http:// responde 422 y la de https:// se guarda
    Y El PDF aparece en «Materiales» del reproductor y no cambia el avance

  @CP-CUR-10 @alta
  Escenario: Una nueva versión no afecta a quien ya terminó
    Dado un curso en versión 1 con una matrícula completado, una aprobado y una desaprobado
    Cuando Cambia una lección, agrega otra y publica la versión 2
    Entonces Las 3 matrículas conservan su estado, su avance y la versión 1
    Y La completada puede rendir su evaluación
    Y El certificado del aprobado no cambia

  @CP-CUR-11 @media
  Escenario: Catálogo con búsqueda y filtros
    Dado el catálogo general publicado (SST, EPP, ALT, LOTO, INC y RCP) y el curso propio publicado AND1 de Empresa Andina
    Y Norma tiene SST en_curso
    Cuando Busca «ALTURA»
    Y Busca «prevencion»
    Y Filtra por la categoría de ALT
    Y Quita los filtros
    Entonces «ALTURA» devuelve «Trabajos en altura»
    Y «prevencion» devuelve «Prevención y control de incendios»
    Y El filtro muestra solo los cursos de esa categoría
    Y Sin filtros ve los 7 cursos
    Y SST muestra «Continuar» y no «Inscribirme»
    Y Los cursos no obligatorios sin matrícula muestran «Inscribirme»

  @CP-CUR-12 @alta
  Escenario: El catálogo muestra solo lo que el trabajador puede ver
    Dado un curso general publicado, un curso propio de Empresa Andina publicado, uno en borrador, uno archivado en el que Juan tiene una matrícula en_curso, y un curso publicado de otra empresa
    Cuando Norma abre el catálogo (GET /v1/cursos)
    Y Norma pide por id el borrador y el de la otra empresa (GET /v1/cursos/{id})
    Y Juan abre el curso archivado desde «Mis cursos»
    Entonces Norma ve solo el curso general y el propio publicados
    Y Las dos consultas por id responden 404 NO_ENCONTRADO
    Y Juan abre el curso archivado y sigue con sus lecciones (RN-CUR-04)

  @CP-CUR-13 @media
  Escenario: Detalle del curso
    Dado Norma matriculada en SST, con 3 módulos y 10 lecciones, las lecciones 1 a 4 completadas, 2 reseñas publicadas de 4 y 5 estrellas y 1 reseña oculta
    Cuando Abre el detalle del curso (GET /v1/cursos/{id})
    Y Pulsa «Continuar curso»
    Entonces Ve la portada, la descripción, la duración y los 3 módulos con sus lecciones en orden
    Y Las lecciones 1 a 4 tienen ✓
    Y Ve las 2 reseñas publicadas con nombre, cargo y estrellas, y el promedio 4.5
    Y No ve la reseña oculta
    Y «Continuar curso» abre la lección 5

  @CP-CUR-14 @media
  Escenario: Paquete SCORM inválido o demasiado grande
    Dado el editor de una lección SCORM en un curso en borrador
    Cuando Sube un ZIP de 510 MB
    Y Sube un ZIP sin imsmanifest.xml
    Y Sube un paquete xAPI (tincan.xml, sin imsmanifest.xml)
    Y Sube un ZIP SCORM 1.2 válido de 20 MB
    Entonces El de 510 MB se rechaza con «El archivo supera el máximo de 500 MB.»
    Y El ZIP sin manifiesto y el xAPI quedan en estado error, con el motivo visible en el editor, y no se pueden usar en la lección
    Y El SCORM 1.2 queda listo, con su versión y su punto de entrada

  @CP-CUR-15 @alta
  Escenario: Un curso del catálogo global llega a todas las empresas
    Dado Empresa Andina y otra empresa de FeSeguros
    Cuando El superadmin crea en Catálogo global el curso «Orden y limpieza» con código OYL, su banco y su evaluación, y lo publica
    Y Un trabajador de cada empresa abre el catálogo
    Y Un admin de Andina abre la lista de cursos y el banco de OYL
    Entonces Los dos trabajadores ven OYL
    Y El admin de Andina lo ve solo de lectura y editar su banco responde 403 SIN_PERMISO
    Y Catálogo global no aparece en el menú del admin de aseguradora

  @CP-CUR-16 @alta
  Escenario: El curso base de la aseguradora no se archiva
    Dado el curso SST, que es el curso base de FeSeguros
    Cuando El superadmin intenta archivarlo y eliminarlo
    Entonces Responde 409 «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.»
    Y SST sigue publicado

  @CP-CUR-17 @media
  Escenario: Lista del catálogo global con su uso
    Dado los 6 cursos generales de la semilla y el curso propio AND1 de Empresa Andina
    Cuando El superadmin abre Catálogo global
    Y Edita el banco de EPP
    Entonces Ve solo los 6 cursos generales con código, título, estado, versión, empresas con matrículas, matriculados y % aprobado
    Y Al guardar el banco ve «Este cambio aplica a todas las empresas. Quien ya está cursando conserva su versión.»

  @CP-CUR-18 @media
  Escenario: Contenido SCORM lista los paquetes de la empresa
    Dado el curso «Trabajos en altura» de Empresa Andina con un paquete SCORM 2004 listo y otro con error, y un curso de otra empresa con un paquete SCORM
    Cuando La admin de Andina abre «Contenido SCORM»
    Y Filtra por el curso «Trabajos en altura»
    Y Elige «Abrir en el editor» en el paquete listo
    Entonces Ve solo los paquetes de su empresa, con curso, lección, versión, tamaño, fecha de subida y estado
    Y El paquete con error muestra «Con error» y su motivo, sin versión
    Y Pedir los paquetes del curso de la otra empresa responde 404 NO_ENCONTRADO
    Y El editor del curso se abre en esa lección
    Y La pantalla no permite subir ni reemplazar paquetes y a 360 px no se desborda

  @CP-CUR-19 @media @propuesto
  Escenario: La ficha del curso se guarda en el editor y se muestra solo con dato
    Dado el curso publicado «Trabajos en altura» de Empresa Andina, con un trabajador matriculado, y «Espacios confinados», un curso sin ficha en el que también está matriculado
    Cuando La admin de Andina guarda en «Ficha del curso» el instructor «Ing. Lucía Paredes», su cargo, 2 puntos de «Lo que aprenderás» y 2 habilidades
    Y Intenta guardar 9 puntos en «Lo que aprenderás» y una habilidad de 41 caracteres
    Y Sube el video de presentación del curso
    Y El trabajador abre el detalle de «Trabajos en altura» y pulsa «Ver presentación»
    Y Abre el detalle de «Espacios confinados»
    Entonces La ficha se guarda y el curso sigue en la misma versión
    Y Los 9 puntos responden «Escribe hasta 8 puntos en «Lo que aprenderás».» y la habilidad larga «Cada habilidad admite hasta 40 caracteres.»
    Y El detalle muestra al instructor con sus iniciales y su cargo, «Lo que aprenderás» y «Habilidades que ganarás»
    Y El video de presentación se pide solo al pulsar «Ver presentación»
    Y «Espacios confinados» no muestra instructor, «Lo que aprenderás», habilidades ni video
    Y La pantalla funciona en 360 px de ancho

  @CP-CUR-20 @media @propuesto
  Escenario: «Historial de versiones» muestra cada versión del curso con su fecha
    Dado el curso publicado «Trabajos en altura» de Empresa Andina en la versión 1 y la admin de otra empresa
    Cuando La admin de Andina cambia la ficha del curso
    Y Agrega una lección al curso publicado
    Y Abre «Historial de versiones» en el editor
    Y La admin de la otra empresa pide el historial de ese curso
    Entonces Cambiar la ficha no crea versión
    Y El historial lista la versión 2 como actual y la versión 1, cada una con su fecha y hora de Lima
    Y La lista es de solo lectura: no ofrece volver a una versión anterior
    Y La otra empresa recibe 404 NO_ENCONTRADO
    Y La pantalla funciona en 360 px de ancho

  @CP-CUR-21 @media @propuesto
  Escenario: El catálogo recomienda los cursos de las rutas del puesto
    Dado Norma Quispe con el puesto Soldador de Empresa Andina, una ruta activa asignada a ese puesto con «Primeros auxilios» y «Trabajos en altura», en ese orden, y otra ruta activa asignada a otro puesto con «Riesgo eléctrico»
    Cuando Norma abre el catálogo
    Y Escribe «altura» en la búsqueda del catálogo
    Y Borra la búsqueda
    Y Un trabajador sin rutas para su puesto abre el catálogo
    Entonces «Recomendados para tu puesto» muestra el puesto, «Primeros auxilios» y «Trabajos en altura», en el orden de la ruta, y no «Riesgo eléctrico»
    Y El catálogo completo sigue debajo con todos los cursos
    Y Con la búsqueda los recomendados no se muestran y vuelven al borrarla
    Y Quien no tiene rutas para su puesto no ve la sección
    Y La pantalla funciona en 360 px de ancho

  @CP-CUR-22 @media @propuesto
  Escenario: El buscador de la cabecera lleva al catálogo
    Dado Norma Quispe en Inicio y los cursos publicados «Trabajos en altura» y «Primeros auxilios» de Empresa Andina
    Cuando Busca «altura» en el buscador de la cabecera
    Y Con el catálogo abierto, busca «auxilios» en la cabecera
    Y En un celular de 360 px abre el buscador con la lupa y busca «altura»
    Entonces Se abre el catálogo con «altura» en la búsqueda y solo los cursos que coinciden
    Y La segunda búsqueda reemplaza la primera
    Y En 360 px el buscador se abre en su propia fila, sin desbordar la pantalla
    Y El admin de empresa no ve este buscador

  @CP-RUT-01 @media
  Escenario: Cantidad de cursos de una ruta
    Dado el editor de rutas
    Cuando Guarda una ruta sin cursos
    Y Guarda una ruta con 31 cursos
    Y Guarda una ruta con el curso SST dos veces
    Y Guarda una ruta con 1 curso y otra con 30
    Entonces Las tres primeras responden 422 y no se guardan
    Y Las dos últimas se guardan

  @CP-RUT-02 @crítica
  Escenario: Asignar una ruta a un puesto matricula a su gente
    Dado el puesto Electricista con 3 trabajadores activos y 1 inactivo, y una ruta activa con 2 cursos que ninguno ha llevado
    Cuando Asigna la ruta al puesto Electricista
    Y Termina el proceso en cola
    Entonces Los 3 activos quedan matriculados en los 2 cursos, con origen ruta
    Y El inactivo no se matricula

  @CP-RUT-03 @alta
  Escenario: Quien llega después al puesto también se matricula
    Dado la ruta ya asignada al puesto Electricista
    Cuando Cambia a un trabajador activo del puesto Soldador a Electricista
    Y Crea un trabajador nuevo con el puesto Electricista y este activa su cuenta
    Entonces El evento usuario.puesto_cambiado matricula al primero en los cursos de la ruta
    Y El segundo también queda matriculado

  @CP-RUT-04 @alta
  Escenario: Curso bloqueado por prerrequisito
    Dado una ruta donde ALT exige aprobar SST, y un trabajador que no aprobó SST
    Cuando Abre Mis cursos
    Y Intenta abrir ALT por enlace directo
    Y Aprueba SST y vuelve a abrir ALT
    Entonces ALT aparece con candado y un texto con el formato «Primero aprueba X», donde X es el curso SST
    Y El acceso directo responde 409
    Y Después de aprobar SST, ALT se abre

  @CP-RUT-05 @alta
  Escenario: Asignar una ruta a un área, una sede y una persona
    Dado la ruta activa «Inducción operativa» con SST y ALT, y ninguna asignación
    Cuando María asigna la ruta al área Mantenimiento, a la sede Unidad Minera Sur y a Juan Quispe
    Y Termina el proceso en cola
    Entonces Quedan matriculados en SST y ALT, con origen ruta, los trabajadores no inactivos de esa área, de esa sede y Juan
    Y Quien coincide con dos asignaciones tiene una sola matrícula por curso
    Y Los inactivos no se matriculan

  @CP-RUT-06 @alta
  Escenario: La ruta no matricula en un curso aprobado y vigente
    Dado un Electricista con SST aprobado y certificado vigente, y otro con SST vencido
    Cuando Se asigna al puesto Electricista una ruta activa con SST y ALT
    Entonces El primero queda matriculado solo en ALT
    Y El segundo queda matriculado en SST y en ALT
    Y La respuesta de la asignación informa cuántas matrículas creó y cuántas omitió, con el motivo

  @CP-RUT-07 @media
  Escenario: El plazo de la asignación fija la fecha límite
    Dado la ruta «Inducción operativa» activa
    Cuando María la asigna al puesto Soldador con plazo de 30 días el 05/01/2027
    Entonces Las matrículas creadas ese día tienen fecha límite 04/02/2027
    Y Una asignación sin plazo crea matrículas sin fecha límite

  @CP-RUT-08 @alta
  Escenario: El prerrequisito debe ser un curso anterior de la misma ruta
    Dado el editor de una ruta con SST (orden 1) y ALT (orden 2)
    Cuando Guarda SST con prerrequisito ALT
    Y Guarda ALT con prerrequisito LOTO, que no está en la ruta
    Y Guarda ALT con prerrequisito SST
    Entonces Las dos primeras responden 422 «El prerrequisito debe ser un curso anterior de la ruta.»
    Y La tercera se guarda

  @CP-RUT-09 @media
  Escenario: Archivar una ruta o quitar una asignación no cierra matrículas
    Dado la ruta asignada al puesto Electricista, con 3 matrículas en curso
    Cuando María quita la asignación del puesto
    Y Llega un Electricista nuevo
    Y María archiva la ruta e intenta asignarla de nuevo
    Entonces Las 3 matrículas siguen en curso
    Y El Electricista nuevo no se matricula por esa ruta
    Y Asignar la ruta archivada responde 409 «Activa la ruta antes de asignarla.»

  @CP-RUT-10 @alta
  Escenario: Pre-matriculados e invitados del puesto también se matriculan
    Dado el puesto Electricista con 1 trabajador activo, 1 pre_matriculado de Emifast y 1 invitado
    Cuando Se le asigna una ruta activa con 2 cursos
    Entonces Los 3 quedan matriculados en los 2 cursos al terminar la cola, sin esperar a que se activen

  @CP-RUT-11 @alta
  Escenario: Las rutas de otra empresa no se ven ni se asignan
    Dado una ruta de otra empresa
    Cuando María pide GET /v1/rutas, la abre por su id y la asigna a un puesto de Andina
    Y Un supervisor y un trabajador de Andina llaman a POST /v1/rutas
    Entonces La lista no la trae y las llamadas por id responden 404 NO_ENCONTRADO
    Y El supervisor y el trabajador reciben 403 SIN_PERMISO

  @CP-RUT-12 @media
  Escenario: Mis rutas con cursos en orden y avance
    Dado Juan Quispe con la ruta «Inducción operativa» (SST aprobado y ALT no iniciado, ALT con prerrequisito SST) y una ruta archivada
    Cuando Abre «Mis rutas» en un celular de 360 px
    Entonces Ve solo «Inducción operativa», con avance 50 % y los cursos en orden: SST «Aprobado» y ALT «No iniciado», sin candado
    Y No ve la ruta archivada
    Y GET /v1/me/rutas no trae rutas de otros trabajadores

  @CP-RUT-13 @media
  Escenario: Mis rutas sin rutas asignadas
    Dado un trabajador sin rutas asignadas
    Cuando Abre «Mis rutas»
    Entonces Ve el mensaje «Todavía no tienes rutas asignadas.» y el enlace a Mis cursos

  @CP-RUT-14 @media @propuesto
  Escenario: Avance promedio de cada ruta en la lista del admin
    Dado María, admin de Empresa Andina, con la ruta activa «Inducción operativa» (SST y ALT) asignada al puesto Electricista: Juan aprobó los dos cursos, Rosa solo SST, Norma está pre-matriculada y Luis está inactivo; y la ruta en borrador «Ruta nueva»
    Cuando María abre Rutas
    Y El certificado de SST de Juan pasa a vencido y María vuelve a abrir Rutas
    Entonces La primera vez, «Inducción operativa» muestra «75 %» en la columna «Avance», el promedio de Juan (100 %) y Rosa (50 %)
    Y La segunda vez muestra «50 %», el promedio de lo que Juan y Rosa ven en «Mis rutas»
    Y «Ruta nueva» muestra «—»
    Y La pantalla funciona en 360 px de ancho

  @CP-PRO-01 @alta
  Escenario: Lección de video se completa al 90 %
    Dado un curso de 10 lecciones sin avance
    Cuando Reproduce el video de la lección 1 hasta el 90 %
    Entonces La lección queda completada con ✓
    Y avance_pct = 10

  @CP-PRO-02 @media
  Escenario: No adelantar el video la primera vez
    Dado una lección de video no vista
    Cuando Intenta arrastrar la barra al final
    Entonces El video no avanza más allá del punto máximo visto
    Y Sí permite retroceder

  @CP-PRO-03 @alta
  Escenario: Evaluación bloqueada sin 100 %
    Dado un curso con avance 80 %
    Cuando Pulsa «Rendir evaluación»
    Entonces Muestra «Completa todas las lecciones para rendir la evaluación.»

  @CP-PRO-04 @media
  Escenario: Progreso offline
    Dado una lección descargada en la PWA
    Cuando Sin conexión, mira el video hasta el final
    Y Recupera la conexión
    Entonces Al reconectar, la lección queda completada en el servidor

  @CP-PRO-05 @media
  Escenario: Reseña desde el detalle del curso
    Dado un curso con avance 40 %
    Cuando Pulsa «Dejar reseña»
    Y Elige 4 estrellas, escribe un comentario y publica
    Entonces Se abre la ventana de reseña
    Y La reseña aparece en el curso con nombre y cargo
    Y Un segundo intento edita la misma reseña

  @CP-PRO-06 @baja
  Escenario: Reseña sin estrellas
    Dado la ventana de reseña abierta
    Cuando Pulsa «Publicar reseña» sin elegir estrellas
    Entonces Muestra «Elige de 1 a 5 estrellas.»

  @CP-PRO-07 @alta
  Escenario: Una sola matrícula activa por curso
    Dado un trabajador con matrícula en curso en SST
    Cuando Matricula otra vez al trabajador en SST
    Y Otro trabajador con su matrícula de SST en estado cerrado es reactivado y se matricula en SST
    Entonces La primera responde 409 y sigue habiendo una sola matrícula
    Y La segunda crea una matrícula nueva y conserva la cerrada

  @CP-PRO-08 @alta
  Escenario: Notas personales: largo y privacidad
    Dado Norma y Juan matriculados en el mismo curso
    Cuando Norma guarda una nota de 1,000 caracteres en la lección 1
    Y Norma intenta guardar otra de 1,001
    Y Juan pide las notas de la lección 1
    Y Juan intenta borrar la nota de Norma
    Y El admin de la empresa pide las notas de la lección 1
    Entonces La de 1,000 se guarda
    Y La de 1,001 responde 422
    Y Juan no ve la nota de Norma
    Y El borrado responde 404 NO_ENCONTRADO y la nota se conserva
    Y El admin recibe 403

  @CP-PRO-09 @media
  Escenario: Completar presentaciones y enlaces
    Dado un curso con una lección de presentación, una de enlace y una de video
    Cuando Avanza la presentación hasta la penúltima diapositiva y luego hasta la última
    Y Abre la lección de enlace sin abrir el enlace
    Y Abre el enlace y pulsa «Marcar como completada»
    Y Abre la lección de video
    Entonces La presentación se completa al mostrar la última diapositiva
    Y El botón está deshabilitado hasta abrir el enlace
    Y Al pulsarlo, la lección de enlace queda completada
    Y La lección de video no muestra ese botón

  @CP-PRO-10 @alta
  Escenario: Retomar un SCORM y no contar su puntaje
    Dado una lección con un paquete SCORM 1.2 y otra con uno 2004
    Cuando Avanza a la mitad del paquete y cierra
    Y Lo abre otra vez
    Y Lo termina con un puntaje interno de 100
    Entonces Continúa donde lo dejó
    Y La lección se completa según cmi.completion_status
    Y El puntaje queda guardado y no cambia la nota del curso

  @CP-PRO-11 @alta
  Escenario: Inscribirse solo en un curso
    Dado un trabajador, un curso general publicado no obligatorio, un curso en borrador y un curso publicado de otra empresa
    Cuando Se inscribe en el curso general con POST /v1/me/matriculas
    Y Se inscribe otra vez en el mismo curso
    Y Intenta inscribirse en el borrador y en el de la otra empresa
    Entonces La matrícula se crea en el momento, sin aprobación y con origen autoinscripcion
    Y La segunda responde 409
    Y Las dos últimas se rechazan y no crean matrícula

  @CP-PRO-12 @alta
  Escenario: Lote de matrículas con repetidos
    Dado 200 trabajadores, de los que 1 tiene matrícula en curso en EPP y 1 lo tiene aprobado y vigente
    Cuando Matricula a los 200 en EPP en un solo envío
    Entonces Se crean 198 matrículas
    Y La respuesta indica 198 creadas y 2 omitidas, con el nombre y el motivo de cada una
    Y Los 2 omitidos conservan su matrícula

  @CP-PRO-13 @baja
  Escenario: Subtítulos en quechua
    Dado una lección de video con subtítulos en español y quechua, y otra solo en español
    Cuando Abre el menú de subtítulos en las dos lecciones
    Entonces La primera ofrece español y quechua
    Y La segunda ofrece solo español
    Y Los textos de la pantalla siguen en español

  @CP-PRO-14 @alta
  Escenario: Inicio del trabajador
    Dado Norma Quispe con SST obligatorio en_curso al 40 % y fecha límite 31/01/2027, EPP obligatorio no_iniciado con fecha límite 15/01/2027, ALT obligatorio aprobado y RCP por autoinscripción en_curso al 20 %, que fue la última lección que abrió
    Y Juan, de la misma empresa, con LOTO obligatorio no_iniciado
    Cuando Norma ingresa a Inicio
    Y Pulsa «Reanudar»
    Entonces Ve «Hola, Norma»
    Y En «Cursos obligatorios pendientes» ve EPP y luego SST, cada uno con su fecha límite
    Y No ve ALT, RCP ni el curso LOTO de Juan
    Y «Continúa donde lo dejaste» muestra RCP y la lección que abrió
    Y «Reanudar» abre esa lección en el punto donde quedó

  @CP-PRO-15 @media
  Escenario: Inicio sin pendientes ni cursos en progreso
    Dado un trabajador de Empresa Andina sin matrículas
    Cuando Ingresa a Inicio
    Entonces Ve el saludo con su nombre
    Y Ve «No tienes cursos obligatorios pendientes.»
    Y Ve «Aún no empiezas ningún curso.» con el botón «Ver catálogo»
    Y La pantalla funciona en 360 px de ancho

  @CP-INI-01 @alta @propuesto
  Escenario: Inicio con el próximo evento, las novedades de sus comunidades y sus logros
    Dado Norma de Empresa Andina, miembro de «Seguridad y Salud» y «Trabajos en altura» con 4 publicaciones, un evento próximo con 20 cupos y 3 inscritos y otro ya pasado, 1,250 puntos y 4 insignias, y una comunidad de Minera del Sur con publicaciones
    Cuando Ingresa a Inicio
    Y Pulsa «Asistiré» en el próximo evento y luego «Cancelar»
    Entonces Ve «Próximo evento» con el evento más cercano que no pasó, su día y hora de Lima, su lugar y «3 de 20 inscritos»
    Y «Asistiré» la inscribe y muestra «✓ Asistirás» con «4 de 20 inscritos»; «Cancelar» retira su asistencia
    Y Ve en «Novedades de tus comunidades» las 3 publicaciones más recientes de sus comunidades, con autor, comunidad y enlace a la publicación, sin las de Minera del Sur
    Y Ve en «Tus logros» «Nivel 4 · Prevencionista», «1,250 puntos · 350 pts para alcanzar el Nivel 5», sus 3 insignias más recientes y «Ver mis logros»
    Y La pantalla funciona en 360 px de ancho

  @CP-INI-02 @media @propuesto
  Escenario: Inicio sin comunidades ni insignias
    Dado un trabajador de Empresa Andina sin comunidades, sin puntos ni insignias
    Cuando Ingresa a Inicio
    Entonces Ve «No hay eventos próximos en tus comunidades.»
    Y Ve «Aún no hay novedades en tus comunidades.» con el enlace «Ver comunidades»
    Y Ve «Nivel 1 · Aprendiz», «0 puntos · 300 pts para alcanzar el Nivel 2» y «Aún no tienes insignias.»
    Y No ve «avance general» ni «Meta semanal»
    Y La pantalla funciona en 360 px de ancho

  @CP-PRO-16 @alta
  Escenario: Mis cursos con avance y estado
    Dado Norma con SST en_curso con 3 de 7 lecciones completadas, EPP no_iniciado, ALT aprobado con nota 16.0, LOTO completado sin intentos, INC completado con un intento de 12.0 enviado hace 2 horas y RCP cerrado
    Cuando Abre «Mis cursos» (GET /v1/me/matriculas)
    Entonces SST aparece «En curso» con avance 43 %
    Y EPP aparece «No iniciado» con 0 %
    Y ALT aparece «Aprobado» con nota 16.0
    Y LOTO aparece «En curso» con 100 %
    Y INC aparece «Desaprobado» con «Puede volver a rendir el {fecha}»
    Y RCP no aparece
    Y Los obligatorios llevan la marca «Obligatorio»

  @CP-PRO-17 @media
  Escenario: Reseña sin avance o con comentario largo
    Dado Norma con SST en avance 0 % y EPP en avance 30 %, y Juan sin matrícula en EPP
    Cuando Norma reseña SST con 5 estrellas (PUT /v1/cursos/{id}/resena)
    Y Norma reseña EPP con 4 estrellas y un comentario de 601 caracteres
    Y Lo repite con un comentario de 600 caracteres
    Y Lo repite con 3 estrellas y sin comentario
    Y Juan reseña EPP
    Entonces La reseña de SST responde 409 y no se guarda
    Y La de 601 caracteres responde 422
    Y La de 600 caracteres se guarda
    Y La última edita la misma reseña: EPP tiene una sola reseña de Norma, con 3 estrellas
    Y La de Juan responde 409 y no se guarda

  @CP-PRO-18 @alta
  Escenario: El avance guardado no retrocede
    Dado Norma en una lección de video de 10 minutos, en_curso, con el avance guardado en el segundo 300
    Cuando Mira hasta el segundo 360 y el reproductor guarda cada 10 segundos (PUT /v1/matriculas/{id}/lecciones/{leccionId}/progreso)
    Y Llega tarde un guardado anterior con el segundo 120
    Y Se repite el último guardado
    Y Se corta la conexión, mira hasta el segundo 420 y vuelve la conexión
    Y Vuelve al segundo 60, reproduce y cierra la lección
    Y Abre otra vez la lección
    Entonces El guardado tardío no baja el avance
    Y El guardado repetido no cambia nada
    Y Al volver la conexión el avance llega al segundo 420
    Y Retroceder no baja el porcentaje visto
    Y La lección se reanuda en el segundo 420
    Y El selector de velocidad ofrece de 0.75× a 2× y nada fuera de ese rango

  @CP-PRO-19 @media
  Escenario: PDF y texto se completan al llegar al final
    Dado un curso de 10 lecciones con una lección PDF de 12 páginas y una lección de texto largo
    Cuando Abre el PDF y llega a la página 11
    Y Llega a la página 12
    Y Abre la lección de texto y se desplaza hasta el final
    Entonces En la página 11 la lección sigue pendiente
    Y En la página 12 queda completada y avance_pct sube 10 puntos
    Y La lección de texto queda completada al llegar al final
    Y Ninguna de las dos muestra «Marcar como completada»

  @CP-PRO-20 @alta
  Escenario: Solo quien está matriculado abre las lecciones
    Dado Norma matriculada en SST y Juan, de la misma empresa, sin matrícula en SST
    Cuando Juan pide una lección de SST (GET /v1/lecciones/{id}/reproducir)
    Y Juan guarda progreso en la matrícula de Norma
    Y Norma pide la misma lección
    Entonces Las dos llamadas de Juan responden 404 NO_ENCONTRADO
    Y El avance de Norma no cambia
    Y Norma recibe la URL firmada, que vence a los 15 minutos

  @CP-PRO-21 @media
  Escenario: Instalar la plataforma en el celular
    Dado Juan Quispe en Chrome de Android con sesión iniciada
    Cuando Elige «Instalar» o «Agregar a la pantalla de inicio»
    Entonces Se instala con el nombre y el ícono de la Escuela de Prevención
    Y Al abrirla sin conexión ve sus cursos descargados y el aviso «Estás sin conexión»

  @CP-PRO-22 @media
  Escenario: Descargar un curso y estudiar sin conexión
    Dado el curso EPP con 5 lecciones: 3 con permite_offline (video, PDF y texto), 1 SCORM y 1 enlace
    Cuando Juan pulsa «⬇ Descargar para ver offline» en el detalle del curso y ve el tamaño antes de confirmar
    Y Corta la conexión y abre las lecciones
    Entonces La tarjeta dice «3 de 5 lecciones disponibles sin conexión»
    Y Las 3 descargadas se ven sin conexión; el SCORM, el enlace y la evaluación final dicen «Necesitas conexión»

  @CP-PRO-23 @media
  Escenario: La descarga vence
    Dado EPP descargado por Juan
    Cuando Pasan 30 días desde la descarga y abre la app con conexión
    Y Descarga SST y su matrícula pasa a cerrado por una baja
    Entonces EPP ya no está disponible sin conexión y se ofrece descargarlo otra vez
    Y SST se borra del celular

  @CP-PRO-24 @alta
  Escenario: Cerrar sesión borra las descargas
    Dado Juan con EPP descargado en un celular compartido
    Cuando Cierra sesión y Rosa inicia sesión en el mismo celular
    Entonces Rosa no ve ni abre las lecciones descargadas por Juan
    Y El avance pendiente de Juan que no se sincronizó se envía antes de cerrar la sesión o se le avisa que se perderá

  @CP-PRO-25 @media @propuesto
  Escenario: Descargar los cursos obligatorios en secuencia
    Dado Juan Quispe con dos cursos obligatorios con lecciones descargables, uno obligatorio bloqueado por un prerrequisito y uno opcional descargable
    Cuando Juan pulsa «⬇ Descargar obligatorios» en Mis cursos
    Y Confirma la descarga
    Y Corta la conexión y abre Mis cursos
    Entonces Antes de descargar ve el tamaño total, el de cada curso y que el bloqueado no se incluye
    Y Los dos obligatorios se descargan uno por uno y quedan «✓ Disponible sin conexión»; el opcional y el bloqueado no se descargan
    Y Sin conexión ve los dos cursos descargados
    Y La pantalla funciona en 360 px de ancho
