# language: es
Característica: Calificaciones y certificados

  @CP-CER-01 @alta
  Escenario: Vigencia de 1 año
    Dado certificado emitido el 05/12/2025
    Cuando Corre el job diario el 05/11/2026
    Entonces Pasa a por_vencer (faltan ≤ alerta_vencimiento_dias de la empresa: 30 por defecto, decisión #26)
    Y Se crea la matrícula de recertificación y se avisa al trabajador

  @CP-CER-02 @alta
  Escenario: Certificado vencido
    Dado vence_en = 04/12/2026
    Cuando Corre el job el 05/12/2026 00:05
    Entonces Estado vencido
    Y Aparece en «Requieren acción»

  @CP-CER-03 @media
  Escenario: Verificación pública por QR
    Dado un código FS-SST-2026-7KQ2M9XA (decisión #27)
    Cuando Abre /verificar/FS-SST-2026-7KQ2M9XA
    Entonces Muestra nombre, curso, fecha y vigencia
    Y No muestra el DNI completo

  @CP-CER-04 @alta
  Escenario: Formato y unicidad del código del certificado
    Dado un trabajador aprueba SST en 2026
    Cuando Se emite su certificado
    Y Otro trabajador aprueba SST y se emite el suyo
    Y Se intenta guardar en la base un certificado con un código ya usado
    Entonces El código cumple FS-SST-2026-<8 caracteres aleatorios>, sin I, L, O ni U
    Y Los dos códigos son distintos y no son consecutivos
    Y La base rechaza el código repetido

  @CP-CER-05 @crítica
  Escenario: Recertificación al pasar a por vencer
    Dado un certificado vigente de SST que vence en 30 días, en una empresa con la alerta en 30 días
    Cuando Corre el job diario de las 00:05
    Y Corre otra vez al día siguiente
    Entonces El certificado pasa a por_vencer
    Y La matrícula anterior sigue en aprobado
    Y Se crea una matrícula de SST en no_iniciado, con origen recertificacion, y su registro en recertificacion
    Y El trabajador y el admin de la empresa reciben el aviso
    Y La segunda corrida no crea otra matrícula

  @CP-CER-06 @alta
  Escenario: Revocar un certificado
    Dado un certificado vigente
    Cuando Un admin de empresa intenta revocarlo
    Y El superadmin lo revoca sin escribir el motivo
    Y El superadmin lo revoca con motivo
    Y Se abre /verificar/FS-SST-2026-7KQ2M9XA
    Entonces El admin de empresa recibe 403 SIN_PERMISO
    Y Sin motivo no se revoca
    Y Con motivo queda revocado y auditado, con actor y motivo
    Y La verificación pública muestra «Revocado»

  @CP-CER-07 @crítica
  Escenario: Aprobar la recertificación
    Dado un certificado de SST por vencer el 05/12/2026 y su matrícula de recertificación
    Cuando Aprueba la recertificación el 20/11/2026
    Y Corre el job diario el 06/12/2026
    Entonces El certificado nuevo vence el 20/11/2027, 12 meses desde su emisión
    Y El anterior sigue hasta el 05/12/2026 y después queda vencido
    Y RN-RUT-03 no impide la matrícula de recertificación

  @CP-CER-08 @alta
  Escenario: Días de alerta propios de la empresa
    Dado una empresa con alerta_vencimiento_dias = 60 y otra con 30, cada una con un certificado que vence en 60 días
    Cuando Corre el job diario
    Entonces El de la primera pasa a por_vencer, se crea la recertificación y sale el aviso
    Y El de la segunda sigue vigente

  @CP-CER-09 @media
  Escenario: Límite de consultas de verificación
    Dado un certificado vigente
    Cuando Consulta /verificar/{codigo} 31 veces en un minuto desde la misma IP
    Y Consulta desde otra IP
    Entonces Las primeras 30 responden
    Y La 31 responde 429
    Y La otra IP recibe respuesta

  @CP-CER-10 @alta
  Escenario: Contenido del certificado en PDF
    Dado un trabajador aprobado de Empresa Andina, que tiene logo propio
    Cuando Se emite el certificado
    Y Se escanea su QR
    Entonces Es A4 horizontal, con la marca FeSeguros y el logo de la empresa
    Y Muestra nombre, documento parcialmente oculto, curso, horas, nota, emisión, vencimiento y código
    Y Al pie dice «Plataforma operada por NOVIT Learning»
    Y El QR abre /verificar/{codigo} en el dominio del portal

  @CP-CER-11 @alta
  Escenario: Mis certificados y descarga solo del propio
    Dado Norma Quispe con SST aprobado (certificado vigente) y ALT vencido, y David Pari con RCP por vencer
    Cuando Norma abre «Mis certificados» (GET /v1/me/certificados)
    Y Descarga el PDF de su certificado de SST
    Y Pide el PDF del certificado de RCP de David (GET /v1/certificados/{id}/pdf)
    Entonces Ve SST «Vigente» y ALT «Vencido», con código, emisión y vencimiento
    Y No ve el certificado de David
    Y El PDF de SST se descarga
    Y El de David responde 404 NO_ENCONTRADO
    Y «Copiar enlace de verificación» copia /verificar/{codigo}

  @CP-CER-12 @crítica
  Escenario: El certificado se emite al aprobar
    Dado un trabajador de Empresa Andina (vigencia 12 meses) con EPP completado y sin certificado
    Cuando Aprueba la evaluación final con 16.0 el 10/12/2026 a las 23:30, hora de Lima
    Entonces En la misma respuesta la matrícula queda aprobado y existe su certificado vigente
    Y emitido_en es 10/12/2026 y vence_en es 10/12/2027
    Y El código cumple FS-EPP-2026-<8 caracteres>
    Y La pantalla de resultado muestra «Ver mi certificado», que abre Mis certificados
    Y En la campana aparece «Ya tienes tu certificado de Uso correcto de EPP»
    Y El único correo que sale es «¡Aprobaste Uso correcto de EPP!» (RN-NOT-08)

  @CP-CER-13 @media
  Escenario: Certificados por vencer en Inicio
    Dado David Pari con RCP por vencer y su matrícula de recertificación no_iniciado, y Norma Quispe sin certificados por vencer
    Cuando Cada uno abre Inicio
    Y David pulsa «Recertificar»
    Entonces David ve el bloque «Certificados por vencer» con RCP y su fecha de vencimiento
    Y Norma no ve el bloque
    Y «Recertificar» abre el curso de la matrícula de recertificación

  @CP-CER-14 @alta
  Escenario: Certificados de lo aprobado antes de la etapa 2
    Dado una base con la etapa 1 en la que hay tres matrículas aprobadas sin certificado, aprobadas hace 2 meses, hace 11 meses y 10 días, y hace 13 meses
    Cuando Se despliega la etapa 2 y corre la tarea de certificados pendientes
    Y La tarea corre otra vez
    Entonces Las tres tienen certificado, emitido en la fecha de su intento aprobado
    Y Quedan vigente, por vencer y vencido, en ese orden
    Y Las dos últimas tienen su matrícula de recertificación
    Y La matrícula de la vencida queda en vencido
    Y No sale ningún aviso
    Y La segunda corrida no crea nada

  @CP-CER-15 @alta
  Escenario: Lista de certificados del admin
    Dado la admin de Empresa Andina, la supervisora de Planta Lima y el admin de otra empresa con sesión iniciada
    Cuando La admin abre Certificados y filtra «Por vencer»
    Y Busca «FS-RCP» y luego «43097281»
    Y La supervisora llama a GET /v1/certificados
    Y El admin de la otra empresa pide un certificado de Empresa Andina
    Entonces La admin ve 14 certificados por vencer, ordenados por vencimiento
    Y Cada búsqueda trae los certificados que coinciden con el código o el documento
    Y La supervisora recibe 403 SIN_PERMISO
    Y El admin de la otra empresa recibe 404 NO_ENCONTRADO

  @CP-CER-16 @media
  Escenario: Reenviar un certificado
    Dado el certificado vigente de SST de Norma, que tiene correo, y uno de un trabajador sin correo ni WhatsApp
    Cuando La admin pulsa «Reenviar» en el de Norma
    Y Lo reenvía tres veces más el mismo día
    Y Reenvía el del trabajador sin correo
    Entonces Norma recibe «Tu certificado de Seguridad y Salud en el Trabajo (SST)» con el PDF adjunto y el enlace de verificación
    Y El envío queda en la bitácora
    Y El cuarto reenvío del día responde 429 LIMITE
    Y El del trabajador sin correo responde 409 «El trabajador no tiene correo ni WhatsApp registrado.»

  @CP-CER-17 @alta
  Escenario: Efectos de revocar un certificado
    Dado el certificado vigente de SST de Norma, su matrícula aprobado y el certificado vencido de ALT
    Cuando El superadmin revoca el de SST con el motivo «Emitido por error en la carga»
    Y Intenta revocar el de ALT
    Y La admin abre Calificaciones y el Tablero
    Y Norma abre Mis certificados y pide el PDF de SST
    Y La admin matricula otra vez a Norma en SST
    Entonces La matrícula de SST sigue en aprobado
    Y La revocación de ALT responde 409 TRANSICION_INVALIDA
    Y En Calificaciones, SST de Norma figura «Vencido», con «Revocado» en Certificado, y entra en «Requieren acción»
    Y El cumplimiento ya no cuenta SST de Norma
    Y Norma ve SST «Revocado» sin descarga, y el PDF responde 409
    Y La nueva matrícula se crea

  @CP-CAL-01 @alta
  Escenario: Dashboard de calificaciones
    Dado 48 trabajadores y 247 calificaciones (datos de prueba)
    Cuando Abre Calificaciones
    Entonces KPIs: promedio general, % aprobación, desaprobados, recertificación, pendientes
    Y Gráficos de distribución y aprobación por curso y sede
    Y Lista por trabajador ordenada: primero los que requieren acción

  @CP-CAL-02 @media
  Escenario: Filtro por gráfico
    Dado el dashboard abierto
    Cuando Pulsa «Trabajos en altura» en el gráfico por curso
    Entonces Toda la pantalla se filtra por ese curso
    Y El gráfico por curso sigue mostrando todos los cursos

  @CP-CAL-03 @media
  Escenario: Buscar por DNI
    Dado el dashboard abierto
    Cuando Escribe 47706962 en el buscador
    Entonces Aparece solo Silvia Ponce

  @CP-CAL-04 @crítica
  Escenario: Exportar Excel completo
    Dado filtros activos (curso = Trabajos en altura)
    Cuando Pulsa «Exportar Excel · todas las calificaciones»
    Entonces El Excel trae todas las filas (247), no solo las filtradas
    Y Columnas en el orden de RN-CER-08
    Y Notas < 14 en rojo; encabezado fijo; filtros en encabezado
    Y «Días para vencer» calculado con la fecha de corte

  @CP-CAL-05 @media
  Escenario: Exportar solo lo filtrado
    Dado filtro «Requieren acción» activo
    Cuando Pulsa «Exportar solo lo filtrado»
    Entonces Descarga CSV con separador ; y tildes correctas (UTF-8 con BOM)
    Y Mismo número de filas que la vista

  @CP-CAL-06 @baja
  Escenario: Exportación grande en cola
    Dado más de 5,000 calificaciones
    Cuando Exporta
    Entonces Mensaje «Te enviaremos el archivo por correo»
    Y Correo con enlace que vence en 24 h

  @CP-CAL-07 @alta
  Escenario: «Desaprobado» con intentos disponibles
    Dado un trabajador con avance 100 %, un intento con nota 12.0 y 2 intentos disponibles, y otro con avance 100 % sin intentos
    Cuando Abre Calificaciones y filtra «Requieren acción»
    Y Exporta el Excel
    Entonces El primero aparece como Desaprobado, con «Puede volver a rendir el {fecha}»
    Y El segundo figura En curso y no está en «Requieren acción»
    Y El Excel muestra lo mismo
    Y La matrícula del primero sigue en completado

  @CP-CAL-08 @alta
  Escenario: Calificaciones según el alcance
    Dado la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros, un trabajador y el admin de otra empresa
    Cuando Cada uno llama a GET /v1/calificaciones y a GET /v1/calificaciones/resumen
    Y La supervisora pide exportar (POST /v1/calificaciones/exportaciones)
    Y El admin de FeSeguros exporta sin empresa_id y luego con la de Empresa Andina
    Entonces La admin ve las 247 filas de su empresa
    Y La supervisora ve solo las filas de Planta Lima, y su exportación responde 403
    Y El admin de FeSeguros ve sus empresas; sin empresa_id la exportación responde 422 «Elige la empresa.» y con ella se genera
    Y El trabajador recibe 403 SIN_PERMISO
    Y El admin de la otra empresa no ve ninguna fila de Empresa Andina

  @CP-CAL-09 @crítica
  Escenario: Una fila por trabajador y curso con recertificación
    Dado David Pari con RCP por vencer (nota 15.0, 1 intento) y su matrícula de recertificación en_curso al 40 %
    Cuando La admin abre Calificaciones y exporta el Excel
    Y David aprueba la recertificación con 18.0
    Y La admin vuelve a abrir Calificaciones
    Entonces Hay una sola fila de David en RCP: «Por vencer», avance 100 %, nota 15.0, 1 intento y el certificado anterior
    Y La vista por trabajador muestra «Recertificación: En curso · 40 %»
    Y El Excel sigue con 247 filas
    Y Después de aprobar, la fila muestra «Aprobado», nota 18.0 y el certificado nuevo

  @CP-CAL-10 @media
  Escenario: Indicadores con notas decimales y nota mínima propia
    Dado cuatro filas con nota 10.5, 13.9, 14.0 y 17.0, todas con nota mínima 14.0, y una quinta con nota 15.0 y nota mínima 16.0
    Cuando La admin abre Calificaciones filtrada por esas filas
    Entonces La distribución cuenta 1 en 0–10, 1 en 11–13, 2 en 14–16 y 1 en 17–20
    Y La aprobación es 40 % (2 de 5)
    Y El promedio general es 14.1
