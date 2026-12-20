# language: es
Característica: Comunidades

  @CP-COM-01 @media
  Escenario: Trabajador no publica anuncios
    Dado el compositor de la comunidad SST
    Cuando Busca el tipo «Anuncio»
    Entonces No aparece la opción; la API responde 403 si se fuerza

  @CP-COM-02 @media
  Escenario: Mejor respuesta
    Dado una pregunta propia con 2 respuestas
    Cuando Marca una como mejor respuesta
    Entonces La pregunta queda «Resuelta» y sale de «Sin responder»

  @CP-COM-03 @baja
  Escenario: Evento sin cupos
    Dado evento con 0 cupos libres
    Cuando Pulsa «Asistiré»
    Entonces Muestra «No quedan cupos.»

  @CP-COM-04 @media
  Escenario: Ocultar por 3 reportes
    Dado una publicación con 2 reportes
    Cuando Un tercer usuario la reporta
    Entonces La publicación se oculta hasta revisión

  @CP-COM-05 @media
  Escenario: Límites de una publicación
    Dado el compositor de una comunidad de la que es miembro
    Cuando Publica una práctica sin texto y otra con 2,001 caracteres
    Y Publica con una imagen GIF y con un JPG de 5.1 MB
    Y Publica con 1 carácter, y con 2,000 y un PNG de 5 MB
    Entonces Las cuatro primeras responden 422 y no se publican
    Y Las dos últimas se publican

  @CP-COM-06 @media
  Escenario: Encuesta rápida: opciones y voto
    Dado el compositor con el tipo «Encuesta»
    Cuando Publica con 1 opción, con 5 opciones y con una opción de 61 caracteres
    Y Publica con 4 opciones de hasta 60 caracteres, sin cambiar el plazo
    Y Otro miembro vota la opción 1 y luego cambia a la 3
    Y Pasan 7 días y el miembro intenta cambiar a la opción 2
    Y Intenta publicar encuestas con plazo de 0 y de 31 días
    Entonces Las tres primeras responden 422
    Y La de 4 opciones se publica y cierra a los 7 días
    Y El miembro tiene un solo voto, en la opción 3
    Y Después del cierre responde 409 CONFLICTO y su voto sigue en la 3
    Y Los plazos de 0 y 31 días responden 422

  @CP-COM-07 @media
  Escenario: Porcentaje de lectura de un anuncio
    Dado un anuncio con confirmación en una comunidad de 10 miembros
    Cuando 4 miembros pulsan «Leído»
    Y Uno de ellos lo pulsa otra vez
    Y El admin abre el anuncio
    Entonces Se guardan 4 lecturas, con su fecha
    Y El admin ve 40 % de lectura

  @CP-COM-08 @media
  Escenario: Límites y niveles de los comentarios
    Dado una publicación con un comentario y una respuesta a ese comentario
    Cuando Comenta sin texto y con 1,001 caracteres
    Y Comenta con 1 y con 1,000 caracteres
    Y Responde al comentario
    Y Intenta responder a la respuesta
    Entonces Sin texto y con 1,001 responde 422
    Y Con 1 y 1,000 se publica
    Y La respuesta al comentario se publica
    Y La respuesta de segundo nivel responde 422

  @CP-COM-09 @alta
  Escenario: Crear comunidades y nombrar moderadores
    Dado Empresa Andina sin comunidades
    Cuando Crea una comunidad de tema
    Y Nombra moderador a un miembro
    Y El moderador publica un anuncio
    Y Un trabajador intenta crear una comunidad
    Y El admin la archiva
    Entonces La comunidad se crea
    Y El moderador puede publicar el anuncio
    Y El trabajador recibe 403
    Y La comunidad queda archivada

  @CP-COM-10 @alta
  Escenario: Quién pertenece a cada comunidad
    Dado una comunidad abierta, una de la sede Planta Lima, una del curso ALT y una cerrada de tema
    Cuando Un trabajador pasa de Planta Lima a otra sede
    Y Otro se matricula en ALT
    Y El admin agrega a un tercero a la cerrada
    Entonces La abierta incluye a todos los usuarios activos de la empresa
    Y El primero sale de la comunidad de Planta Lima
    Y El segundo entra a la de ALT
    Y La cerrada solo tiene a quien agregó el admin

  @CP-COM-11 @media
  Escenario: Revisar contenido reportado
    Dado dos publicaciones ocultas, cada una por 3 reportes
    Cuando Abre la lista de contenido reportado
    Y Descarta los reportes de la primera
    Y Un trabajador que no es moderador intenta abrir esa lista
    Entonces Ve las dos publicaciones y sus motivos
    Y Los reportes de la primera quedan descartados y la publicación vuelve a mostrarse
    Y La segunda sigue oculta
    Y El trabajador recibe 403

  @CP-COM-12 @baja
  Escenario: Ranking de colaboradores
    Dado Norma con 45 puntos de comunidad de hace 10 días y 100 de hace 40, y Juan con 60 de hace 5 días y 200 por cursos
    Cuando Abre el ranking
    Entonces Juan va primero con 60 y Norma después con 45
    Y No cuentan los puntos de hace más de 30 días ni los de otros motivos

  @CP-COM-13 @alta
  Escenario: El supervisor modera solo en su sede
    Dado un supervisor de Planta Lima, y una publicación oculta por 3 reportes en la comunidad de Planta Lima y otra en la de Unidad Minera Sur
    Cuando Abre la lista de contenido reportado
    Y Descarta los reportes de la de Planta Lima
    Y Intenta descartar los de la de Unidad Minera Sur por su id
    Entonces Solo ve la de Planta Lima
    Y Esa publicación vuelve a mostrarse
    Y La otra responde 404 NO_ENCONTRADO y sigue oculta

  @CP-COM-14 @media
  Escenario: Archivar y reactivar una comunidad
    Dado la comunidad de la sede Planta Lima, activa y con publicaciones, y un trabajador de Planta Lima con puntos de comunidad
    Cuando Un supervisor de Planta Lima intenta archivarla
    Y El admin la archiva
    Y El trabajador y el supervisor listan sus comunidades
    Y El admin lista las comunidades con el filtro estado = archivada
    Y El trabajador intenta publicar, comentar y reportar en ella
    Y Llega un trabajador nuevo a Planta Lima
    Y El admin la reactiva
    Entonces El supervisor recibe 403 SIN_PERMISO
    Y La comunidad queda con estado archivada y archivada_en
    Y No aparece para el trabajador ni para el supervisor
    Y El admin la ve con su contenido, solo de lectura
    Y Publicar, comentar y reportar responden 409 CONFLICTO «Esta comunidad está archivada.»
    Y El trabajador nuevo no se agrega mientras está archivada
    Y El trabajador conserva sus puntos
    Y Al reactivarla vuelve a aparecer para el trabajador y puede publicar

  @CP-COM-15 @alta
  Escenario: El trabajador moderador revisa reportes solo donde modera
    Dado Norma, trabajadora nombrada moderadora de una comunidad de tema; en ella, una publicación de otro trabajador y una de Norma, ocultas por 3 reportes cada una; y una publicación oculta por 3 reportes en otra comunidad que Norma no modera
    Cuando Norma abre la lista de contenido reportado
    Y Descarta los reportes de la publicación del otro trabajador
    Y Intenta descartar los de la otra comunidad por su id
    Y Intenta descartar los reportes de su propia publicación
    Entonces No ve la publicación de la comunidad que no modera
    Y La publicación del otro trabajador vuelve a mostrarse
    Y La de la otra comunidad responde 404 NO_ENCONTRADO y sigue oculta
    Y Su propia publicación responde 403 SIN_PERMISO y sigue oculta

  @CP-COM-16 @media
  Escenario: Foto de una práctica subida por el trabajador
    Dado Norma, miembro de la comunidad de Planta Lima
    Cuando Sube una foto JPG de 2 MB con POST /v1/comunidades/{id}/imagenes y publica una práctica con ella
    Y Sube un PNG de 5.1 MB y un archivo GIF renombrado a .jpg
    Y Un trabajador que no es miembro intenta subir una foto a esa comunidad
    Entonces La práctica se publica con su foto, que se entrega con URL firmada
    Y El PNG grande y el GIF responden 422 «La imagen debe ser JPG o PNG de hasta 5 MB.»
    Y El que no es miembro recibe 404 NO_ENCONTRADO

  @CP-COM-17 @media
  Escenario: Eliminar contenido propio
    Dado una pregunta de Norma con un comentario de Juan, y 15 puntos de comunidad de cada uno por ese contenido
    Cuando Juan intenta eliminar la pregunta de Norma
    Y Juan elimina su comentario
    Y Norma elimina su pregunta
    Entonces Juan recibe 403 SIN_PERMISO
    Y El comentario y la pregunta quedan con eliminado_en y la pregunta con estado eliminada
    Y Ya no aparecen en el feed
    Y Norma y Juan conservan sus 15 puntos

  @CP-COM-18 @media
  Escenario: Un comentario se oculta con 3 reportes
    Dado un comentario de Juan con 2 reportes abiertos
    Cuando Un tercer miembro lo reporta
    Y El segundo que lo reportó intenta reportarlo de nuevo
    Y Juan intenta reportar su propio comentario
    Entonces El comentario queda con estado oculta y sale del feed, salvo para Juan, que ve «Oculto por moderación»
    Y El reporte repetido responde 409 «Ya reportaste este contenido.»
    Y Juan recibe 403 SIN_PERMISO

  @CP-COM-19 @baja
  Escenario: Fecha del evento y retiro de la asistencia
    Dado el admin de Empresa Andina en el compositor de la comunidad de Planta Lima
    Cuando Publica un evento con fecha de ayer
    Y Publica un evento para mañana sin cupos
    Y Norma marca «Asistiré» y luego lo retira
    Y Pasa la fecha del evento y Norma intenta marcar «Asistiré»
    Entonces El evento de ayer responde 422 «La fecha del evento debe ser futura.»
    Y El de mañana se publica sin límite de cupos
    Y Al retirarlo, Norma deja de contar en la asistencia
    Y Después de la fecha responde 409 «El evento ya pasó.»

  @CP-COM-20 @crítica
  Escenario: Las comunidades de otra empresa no existen para mí
    Dado Empresa Andina y otra empresa de FeSeguros, cada una con una comunidad abierta y una publicación
    Cuando Un trabajador de Andina pide la comunidad, la publicación y el ranking de la otra empresa por su id
    Y Un admin de Andina intenta nombrar moderador en la comunidad de la otra empresa
    Entonces Todas las peticiones responden 404 NO_ENCONTRADO
    Y GET /v1/comunidades y GET /v1/comunidades/ranking solo traen datos de Andina

  @CP-COM-21 @alta
  Escenario: El supervisor modera la comunidad de la sede que supervisa aunque no sea miembro
    Dado una supervisora de Andina que trabaja en Planta Lima (usuario.sede_id) y supervisa Unidad Minera Sur (usuario_rol.sede_id), y una publicación oculta por 3 reportes en la comunidad de Unidad Minera Sur
    Cuando Abre Comunidades
    Y En la comunidad de Unidad Minera Sur publica un anuncio y elige la mejor respuesta de una pregunta
    Y Abre la lista de contenido reportado y descarta los reportes de la publicación oculta
    Y En la comunidad de Planta Lima intenta publicar un anuncio
    Entonces Ve la comunidad de Unidad Minera Sur aunque no es miembro, y la de Planta Lima como miembro
    Y El anuncio se publica y la pregunta queda resuelta
    Y Ve el reporte de Unidad Minera Sur y la publicación vuelve a mostrarse
    Y En Planta Lima es un miembro más: el anuncio responde 403 SIN_PERMISO
    Y No aparece como miembro de la comunidad de Unidad Minera Sur

  @CP-COM-22 @media @propuesto
  Escenario: El curso y el reproductor llevan a la comunidad del curso y a la evaluación final
    Dado un trabajador de Empresa Andina matriculado en «Trabajos en altura» (2 lecciones, la primera completada: avance 50 %), la comunidad de tipo curso de ese curso y «Espacios confinados», un curso sin comunidad en el que también está matriculado
    Cuando Abre el detalle de «Trabajos en altura» y pulsa «Ir a la comunidad»
    Y Abre la primera lección del curso
    Y Abre la última lección y la lee hasta el final
    Y Pulsa «💬 Preguntar en la comunidad»
    Y Vuelve a la última lección y pulsa «Rendir evaluación →»
    Y Abre el detalle de «Espacios confinados» y una de sus lecciones
    Entonces El detalle muestra la tarjeta «Comunidad del curso» con el nombre de la comunidad y sus miembros
    Y «Ir a la comunidad» abre Comunidades con la comunidad del curso elegida
    Y Con avance 50 % la lección no ofrece «Rendir evaluación →»
    Y Al completar la última lección (avance 100 %) aparece «Rendir evaluación →»
    Y «Preguntar en la comunidad» abre Comunidades con la comunidad del curso elegida
    Y «Rendir evaluación →» lleva a la evaluación final del curso
    Y «Espacios confinados» no muestra la tarjeta «Comunidad del curso» ni «Preguntar en la comunidad»
    Y La pantalla funciona en 360 px de ancho

  @CP-COM-23 @media @propuesto
  Escenario: El reproductor muestra el historial de mis preguntas del curso
    Dado Carlos y Rosa, trabajadores de Empresa Andina matriculados en «Trabajos en altura», que preguntaron en la comunidad de ese curso, y Carlos también en la comunidad «Seguridad en planta», una vez con ese curso relacionado y otra sin curso
    Cuando Carlos abre una lección de «Trabajos en altura»
    Y Pulsa la pestaña «📋 Historial»
    Y Pulsa su pregunta de «Seguridad en planta»
    Y Pide GET /v1/comunidades/{id}/publicaciones con autor igual al id de Rosa
    Entonces La lección abre en «📝 Mis notas» y no pide el historial hasta abrir su pestaña
    Y El historial muestra sus 2 preguntas del curso, la más reciente primero, con su comunidad y «1 respuesta» en la que respondió Rosa
    Y No muestra la pregunta de Rosa ni la suya sin curso relacionado
    Y La pregunta abre Comunidades en «Seguridad en planta»
    Y La API responde 422 VALIDACION «El filtro autor solo admite «yo».»
    Y La pantalla funciona en 360 px de ancho

  @CP-COM-24 @baja @propuesto
  Escenario: El resumen de la comunidad dice quiénes moderan
    Dado Carlos, trabajador de Empresa Andina, miembro de «Seguridad en planta», donde el admin nombró moderadores a Rosa Delgado y Juan Pérez, y de «Planta Lima», sin moderadores nombrados
    Cuando Carlos abre Comunidades y elige «Seguridad en planta»
    Y Elige «Planta Lima»
    Entonces El resumen de «Seguridad en planta» muestra «Moderan: Juan Pérez, Rosa Delgado»
    Y El resumen de «Planta Lima» no muestra «Moderan:»
    Y La pantalla funciona en 360 px de ancho
