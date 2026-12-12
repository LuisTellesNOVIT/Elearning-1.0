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
