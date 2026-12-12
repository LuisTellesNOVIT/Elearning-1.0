# language: es
Característica: Leads e integraciones

  @CP-LEA-01 @alta
  Escenario: Lead sin aceptar privacidad
    Dado el formulario del portal FeSeguros
    Cuando Completa todo sin marcar la casilla de privacidad y envía
    Entonces Muestra «Acepta la política de privacidad para continuar.»

  @CP-LEA-02 @alta
  Escenario: Convertir lead
    Dado un lead en seguimiento
    Cuando Pulsa «Convertir»
    Entonces Se crea la empresa (origen = lead) y su admin invitado
    Y Lead en estado convertido

  @CP-INT-01 @alta
  Escenario: Ver secreto exige 2FA reciente
    Dado último 2FA hace 30 minutos
    Cuando En Integraciones → WhatsApp pulsa «Mostrar»
    Entonces Pide código 2FA antes de mostrar
    Y Queda auditado

  @CP-INT-02 @media
  Escenario: Probar conexión
    Dado integración de correo activa
    Cuando Pulsa «Probar conexión»
    Entonces Envía correo de prueba y guarda resultado y hora

  @CP-EMI-01 @crítica
  Escenario: Emifast crea el cliente
    Dado token client_credentials válido
    Cuando PUT /v1/emifast/empresas/20512345671 con razón social, póliza y admin
    Entonces 200 con empresa_id y creada = true
    Y Empresa origen = emifast; admin invitado

  @CP-EMI-02 @crítica
  Escenario: Emifast envía trabajadores y se matriculan
    Dado la empresa ya existe y el puesto Electricista tiene ruta asignada
    Cuando POST /trabajadores con poliza_numero SCTR-2026-004512 (decisión #34) y 2 trabajadores sin correo ni celular: uno con cursos [SST, ALT] y otro sin cursos
    Entonces 202 con lote_id
    Y Ambos quedan pre_matriculado y en planilla_trabajador
    Y El 1.º queda matriculado en SST y ALT; el 2.º en la ruta de su puesto, ambos además en el curso base
    Y No se envía ninguna invitación

  @CP-EMI-03 @alta
  Escenario: Lote con DNI inválido
    Dado un lote con 1 DNI «4282888A»
    Cuando Consulta GET /emifast/lotes/{id}
    Entonces Estado procesado_con_errores
    Y Error DOCUMENTO_INVALIDO en la fila 2; las demás filas se procesan

  @CP-EMI-04 @alta
  Escenario: Reenvío idempotente
    Dado un lote ya procesado
    Cuando Reenvía el mismo cuerpo con la misma Idempotency-Key
    Entonces Devuelve el mismo lote_id y no duplica usuarios ni matrículas

  @CP-EMI-05 @crítica
  Escenario: Firma HMAC inválida
    Dado un cuerpo alterado después de firmar
    Cuando Envía el lote
    Entonces 401 y lote rechazado

  @CP-EMI-06 @alta
  Escenario: Trabajadores de empresa inexistente
    Dado RUC 20999999990, válido pero no registrado (decisión #13)
    Cuando POST /emifast/empresas/20999999990/trabajadores
    Entonces 404 EMPRESA_NO_EXISTE; no se crea nada

  @CP-EMI-07 @alta
  Escenario: No duplica matrícula aprobada
    Dado trabajador con SST aprobado y vigente
    Cuando Emifast lo reenvía con cursos [SST]
    Entonces No se crea una nueva matrícula de SST

  @CP-EMI-08 @alta
  Escenario: Baja desde Emifast
    Dado trabajador activo
    Cuando POST /bajas con su DNI
    Entonces Usuario inactivo; certificados conservados
