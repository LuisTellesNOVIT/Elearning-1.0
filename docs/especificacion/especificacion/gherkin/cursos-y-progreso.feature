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
