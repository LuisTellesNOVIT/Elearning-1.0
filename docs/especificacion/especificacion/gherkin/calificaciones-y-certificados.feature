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
