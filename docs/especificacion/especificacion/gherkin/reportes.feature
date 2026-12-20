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

  @CP-REP-06 @alta
  Escenario: Tablero según el alcance
    Dado la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros y un trabajador
    Cuando Cada uno llama a GET /v1/tablero
    Y El admin de FeSeguros lo pide con el empresa_id de una empresa de otra aseguradora
    Entonces La admin ve los indicadores de toda su empresa y el avance de sus 4 sedes
    Y La supervisora ve los de Planta Lima
    Y El admin de FeSeguros ve el consolidado de sus empresas
    Y El trabajador recibe 403 SIN_PERMISO
    Y La empresa de otra aseguradora responde 404 NO_ENCONTRADO

  @CP-REP-07 @media
  Escenario: «⬇ PDF» del Tablero abre el reporte de avance
    Dado la admin de Empresa Andina en el Tablero
    Cuando Pulsa «⬇ PDF»
    Entonces Se abre el reporte de avance de Empresa Andina con la marca FeSeguros
    Y Su cumplimiento coincide con el del Tablero
    Y Se puede guardar con Imprimir → Guardar como PDF
    Y La pantalla funciona en 360 px de ancho

  @CP-REP-08 @alta
  Escenario: Contenido del reporte de avance
    Dado la semilla de Empresa Andina
    Cuando La admin abre el reporte de avance
    Entonces Muestra la razón social, el RUC 20512345671, el periodo y la fecha de emisión
    Y Muestra cumplimiento general, trabajadores al día «X de N», con cursos vencidos, certificados por vencer, horas de capacitación, nota promedio, cursos activos y certificados vigentes
    Y No muestra «vs mes anterior»
    Y Trae cumplimiento por área, ranking de las 4 sedes, los cursos críticos (hasta 5, los obligatorios con menor cumplimiento) y los 10 trabajadores con menor cumplimiento
    Y El pie dice «Plataforma operada por NOVIT Learning»
    Y Cada cifra de cumplimiento coincide con GET /v1/tablero

  @CP-REP-09 @media
  Escenario: Excel del reporte de avance
    Dado la semilla de Empresa Andina
    Cuando La admin pulsa «⬇ Excel» en Reportes (POST /v1/reportes/avance/excel)
    Y Consulta la exportación hasta que esté lista
    Entonces El archivo tiene las hojas «Indicadores» y «Trabajadores»
    Y «Trabajadores» trae los 48 trabajadores, con su avance, por vencer, nota promedio y estado (Al día, Atrasado o Vencido)
    Y El enlace de descarga vence a las 24 horas

  @CP-REP-10 @media
  Escenario: Reporte programado por WhatsApp solo a quien aceptó
    Dado la integración de WhatsApp conectada, Norma con acepta_whatsapp = true y otro trabajador con acepta_whatsapp = false
    Cuando La admin programa el reporte semanal por WhatsApp al celular de Norma
    Y Programa otro al celular del otro trabajador
    Y Programa uno de tipo calificaciones por correo
    Y Desactivan la integración de WhatsApp y programa otro por WhatsApp
    Entonces El primero se guarda para el próximo lunes a las 08:00, hora de Lima
    Y El segundo responde 422 con «{celular} no aceptó recibir WhatsApp de la plataforma.»
    Y El de calificaciones responde 422 «Por ahora solo se programa el reporte de avance.»
    Y Con la integración desactivada responde 409 «WhatsApp no está activo en la plataforma.»

  @CP-REP-11 @alta
  Escenario: Quién ve y quién exporta el reporte de avance
    Dado un trabajador, la supervisora de Planta Lima, la admin de Empresa Andina y el admin de FeSeguros
    Cuando Cada uno llama a GET /v1/reportes/avance
    Y Cada uno pide el Excel (POST /v1/reportes/avance/excel)
    Y La supervisora pide programar un envío
    Entonces El trabajador recibe 403 en todo
    Y La supervisora ve el reporte de Planta Lima, y el Excel y la programación le responden 403
    Y La admin y el admin de FeSeguros (con empresa_id) ven el reporte y generan el Excel

  @CP-REP-12 @alta @propuesto
  Escenario: El superadmin y el admin de aseguradora entran al Tablero consolidado después del login
    Dado el admin de FeSeguros, el superadmin, Empresa Andina y Constructora Arequipa de FeSeguros con cursos obligatorios asignados, y Minera del Sur de otra aseguradora
    Cuando El admin de FeSeguros ingresa con su correo, su contraseña y el código 2FA
    Y Abre Empresa Andina desde la tabla «Cumplimiento por empresa» y vuelve al Tablero
    Y Pulsa «⬇ PDF»
    Y El superadmin ingresa con su correo, su contraseña y el código de su app autenticadora
    Entonces El admin de FeSeguros llega a «Tablero», la primera opción del menú de la consola, y no a una pantalla de bienvenida
    Y Ve el consolidado de sus empresas y el cumplimiento de Empresa Andina y Constructora Arequipa, sin Minera del Sur
    Y Empresa Andina abre su detalle en Clientes
    Y «⬇ PDF» abre la vista imprimible «Consolidado» con el mismo cumplimiento del Tablero
    Y El superadmin también llega al Tablero, con el consolidado de todas las empresas
    Y La pantalla funciona en 360 px de ancho

  @CP-REP-13 @media @propuesto
  Escenario: Avance y aprobación por curso en Reportes
    Dado María, admin de Empresa Andina, con el curso obligatorio «Uso correcto de EPP»: Juan y Rosa lo aprobaron con 16 y 18 y tienen su certificado vigente, Pedro lo desaprobó con 10 y Elena no lo inició; y el curso opcional «Primeros auxilios», que Juan tiene en curso
    Cuando María abre Reportes y elige la pestaña «Por curso»
    Entonces «Uso correcto de EPP» va primero, con 4 inscritos, avance «2/4 · 50 %», aprobación «67 %» y nota promedio «14.7/20»
    Y «Primeros auxilios» lleva la etiqueta «Opcional», con 1 inscrito y «—» en avance, aprobación y nota promedio
    Y La pantalla funciona en 360 px de ancho

  @CP-REP-14 @media @propuesto
  Escenario: Certificados vigentes, por vencer y vencimientos por mes
    Dado María, admin de Empresa Andina, con el certificado de Juan por vencer dentro de 10 días, el de Rosa vigente por unos 6 meses más, el de Elena vigente hasta el mismo mes del próximo año y el de Pedro vencido
    Cuando María abre Reportes y elige la pestaña «Certificados y vencimientos»
    Entonces Ve 3 vigentes, que incluyen el que está por vencer, 1 por vencer y 1 vencido, igual que los indicadores de «Cumplimiento»
    Y El gráfico trae 12 meses desde el mes en curso, con 1 certificado en el mes de Juan, 1 en el de Rosa y 0 en los demás
    Y El de Elena se cuenta aparte, como «1 certificado vence después» del último mes
    Y La pantalla funciona en 360 px de ancho

  @CP-REP-15 @alta @propuesto
  Escenario: Alcance de «Por curso» y «Certificados y vencimientos»
    Dado Empresa Andina con «Uso correcto de EPP» asignado a Juan, de Planta Lima, que tiene su certificado vigente, y a Rosa, de Planta Callao, que lo tiene en curso; la supervisora de Planta Lima, el superadmin, un trabajador de Andina y el admin de otra empresa
    Cuando La supervisora abre las dos pestañas de Reportes
    Y El superadmin abre las dos pestañas de los Reportes de Empresa Andina en la consola
    Y El trabajador y el admin de la otra empresa piden GET /v1/reportes/cursos y GET /v1/reportes/certificados de Empresa Andina
    Entonces La supervisora ve solo Planta Lima: 1 inscrito con avance «1/1 · 100 %» y 1 certificado vigente
    Y El superadmin ve toda Empresa Andina: 2 inscritos con avance «1/2 · 50 %» y 1 certificado vigente
    Y El trabajador recibe 403 SIN_PERMISO y el admin de la otra empresa, 404 NO_ENCONTRADO
