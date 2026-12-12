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
