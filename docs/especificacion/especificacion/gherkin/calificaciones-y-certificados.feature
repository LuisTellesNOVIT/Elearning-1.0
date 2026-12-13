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
