# NOVIT Learning — Documento funcional para PAX

Versión 2.3 · 12 de diciembre de 2026 · Luis Telles

> **Decisiones de NOVIT aplicadas (12/12/2026, #48).** Este .md y la especificación incluyen las decisiones de las preguntas funcionales; cada cambio cita su issue. Con ellas el paquete pasa a la versión 2.3. El `.docx` y el `.pdf` de esta carpeta y las páginas de `prototipo/` no se regeneraron y quedan desactualizados.

## 1. Propósito y alcance

PAX debe construir **NOVIT Learning**, la plataforma de capacitación en seguridad y salud en el trabajo (SST) que **FeSeguros** ofrece a las empresas que asegura. La usan **trabajadores de todos los niveles** (operarios, jefes y gerentes), los administradores de cada empresa, el equipo de FeSeguros y el equipo de NOVIT. El portal lleva la marca de FeSeguros («Escuela de Prevención») y al pie dice «Plataforma operada por NOVIT Learning».

**Versión 2.3 (12 de diciembre de 2026).** Reemplaza a la versión 2.2. Cambios principales:

- Se aplican las decisiones de NOVIT en las preguntas funcionales (#48); cada cambio cita su issue.
- **Stack actualizado:** Node.js 24, Next.js 16, NestJS 12, Prisma 7 y PostgreSQL 18; se aloja en Vercel con Neon, Vercel Queues, Vercel Blob y Resend, y luego migra a AWS (decisiones #1 y #2, #98; sección 12).
- **Autoactivación:** acepta CE y pasaporte además del DNI (#39); el QR de cada empresa es permanente y apunta a la póliza vigente (#35); la solicitud de acceso pide la sede (#58), y quien es aprobado recibe un enlace personal de 7 días para crear su PIN (#36), guardado en `token_acceso`; si lo pierde, lo pide de nuevo desde el QR de su empresa, hasta 3 veces por hora (#111).
- **Acceso:** una persona puede tener una cuenta separada en cada empresa y, si el documento y la clave coinciden en más de una, elige la empresa después de validar la clave (RN-SEG-01, #4). El primer superadmin se crea por comando y registra la app autenticadora con un QR, con 10 códigos de recuperación (#7). En la etapa 0 el código 2FA sale solo por correo (#3). El correo es único dentro de cada empresa en las cuentas que ingresan con contraseña y, si el correo y la clave coinciden en más de una, se elige la empresa (#5, #116); un correo puede estar como máximo en 2 cuentas en total, con contraseña o con PIN (#117). Entre las cuentas sin empresa el documento es único (#118). Se agrega restablecer la contraseña (#8), con un enlace de 1 hora que se puede pedir hasta 3 veces por hora. Los enlaces de invitación y de recuperación se guardan en la tabla `token_acceso`, solo con su hash y de un solo uso; el reenvío de la invitación se permite una vez por hora (#115).
- **Comunidades:** el admin de empresa archiva una comunidad y la puede reactivar; archivada, desaparece para trabajadores y supervisores y su contenido queda solo de lectura (#112). El trabajador nombrado moderador revisa los reportes de las comunidades que modera, nunca los de su propio contenido (#113).
- **Menús:** «Leads» sale del menú del admin de empresa y la consola agrega «Catálogo global», solo para el superadmin (#120).
- **Matrícula y usuarios:** estado `cerrado` en la matrícula y estados del usuario ajustados (#10).
- **Roles y auditoría:** el supervisor ve solo su sede (#58). La auditoría no tiene pantalla ni retención de 2 años: no se borra ningún registro hasta que el área legal de NOVIT confirme el plazo (#102). NOVIT confirmó después el plazo de 2 años (#102, 12/12/2026; ver §11).
- **Evaluación y certificados:** la nota mínima se copia en la matrícula (#21), el intento anulado no cuenta (#22), «por vencer» usa los días de alerta de cada empresa (#26) y el código del certificado pasa a `FS-<CÓDIGO CURSO>-<AÑO>-<8 caracteres aleatorios>` (#27).
- **Fuera de alcance ampliado:** sesiones en vivo, «Entrar como soporte», planes y pagos en la consola, portal público de FeSeguros e interfaz en quechua (decisiones #18, #45, #46 y #47).
- **Totales:** 156 reglas (antes 143), 142 endpoints (antes 127), 82 tablas (antes 79), 66 enums, 14 máquinas de estado y 91 casos de prueba. La versión 2.2 indicaba 90 casos por error: ya tenía 91.
- **Casos de prueba (#57):** se agregan los 129 casos que NOVIT aprobó para las etapas 0 a 4, con los datos de prueba de #122: CP-USR-01 usa el DNI 41671946, CP-ACT-09 usa a Rosa Díaz con DNI 49242600 y los correos de los casos pasan a dominios reservados (`@andina.test`, `@example.com`). También se agregan CP-ACT-25, CP-COM-14 y CP-COM-15 para #111, #112 y #113, propuestos por PAX y aprobados por NOVIT (#128). El total pasa a 223 casos; la cobertura de reglas está al final de `09-casos-de-prueba.md`.
- **Respuestas de P-67 a P-74 (#151):** los casos que ya ejercían las reglas nuevas citan su código y solo RN-USR-09 queda sin caso (#128); se fijan los detalles del acceso (#130), de usuarios, sedes y puestos (#136), del SSO con Microsoft y Google (#132 y #140) y de la empresa suspendida (#146), con el campo `sesion_acceso.familia_id`; la sincronización con RR.HH., la API de la empresa y el SSO por SAML o LDAP quedan fuera de alcance (#131), y `integracion` es única por tipo y aseguradora (#133).
- **Respuestas de P-75 a P-94 (#191):** NOVIT aprobó las 17 propuestas de la etapa 1 (#153 a #159, #162, #166, #168, #169, #171, #174, #176, #178, #180 y #182). Intentos (3) y espera (24 h) fijos, tiempo límite de 5 a 180 minutos y respuestas ocultas por defecto (#153); cuándo un curso es obligatorio para un trabajador (#154); qué muestra Inicio y qué ve el trabajador al aprobar en la etapa 1 (#155, #156 y #180); ciclo de vida del curso con su máquina de estados y eliminación (#157); cuándo se crea la versión nueva (#158); los endpoints que faltaban (#159, #171, #178, #180 y #182); el modo sin conexión de HU-T05 (#162); las matrículas «Vencido» de la semilla (#166), y los mensajes y límites del catálogo, el banco, el editor, las reseñas, la evaluación y el reproductor (#168, #169, #171, #174, #176, #178 y #182). `intento.preguntas_sorteadas` guarda la copia completa de cada pregunta y un índice único parcial deja un solo intento en curso por matrícula (#182). Totales: 154 endpoints (antes 142) y 15 máquinas de estado (antes 14).
- **Respuestas de P-96 a P-128 (#234):** NOVIT aprobó el 13/12/2026 las propuestas de las preguntas de detalle de la etapa 2 (#194 a #205, #227, #228 y #231) y de la etapa 3 (#208 a #222 y #224). Etapa 2: una fila por trabajador y curso con recertificación (#194), efectos de revocar un certificado (#195), lista y reenvío de certificados del admin (#196), uso de Tablero, Calificaciones y Reportes por el admin de aseguradora y el superadmin (#197), indicadores, PDF, Excel y envío programado del reporte de avance (#198, #199 y #200), emisión del certificado y certificados de lo aprobado antes de la etapa 2 (#201), correo no válido y envío cancelado (#202), WhatsApp que no puede salir (#203), alcance de HU-S04 con los webhooks de los proveedores (#204), indicadores y CSV de Calificaciones (#205), campana, remitentes y envíos de noche (#227), usuarios activos del cumplimiento (#228) y exportaciones de calificaciones (#231). Etapa 3: prerrequisitos, matrícula y ciclo de vida de las rutas (#208, #209 y #210), automatizaciones (#211 y #212), encuestas dentro de la plataforma y sus versiones (#213, #214 y #215), logo de la empresa (#216), modo offline (#217), registro de la charla (#218), inclusiones SCTR sin la API de Emifast (#219), retorno y reproceso de Emifast (#220), admin inicial y Kit de arranque por Emifast (#221), privacidad, primer curso y «Olvidé mi PIN» (#222) y verificación del correo de la solicitud de acceso (#224). También se incorporan los 77 casos aprobados de #163, #206 y #225. La migración a AWS (#98) sale de la etapa 2 y queda sin etapa; HLS (#161) y el dominio propio para SCORM (#187) llegan con ella. P-82 (#160) queda aprobada y se construye en T-26 (#233). Lo que cambia el modelo de la etapa 3 se documenta en «Modelo de datos» y lo migra T-25 (#223). Totales: 83 tablas (antes 82), 167 endpoints (antes 154), 17 máquinas de estado (antes 15) y 300 casos de prueba (antes 223).
- **Respuestas de P-129 a P-131 (#250):** NOVIT aprobó el 13/12/2026 las propuestas de P-129 (#235), P-130 (#239) y P-131 (#248). Matrícula por el admin (`POST /matriculas`): motivos y 409 en tercera persona, se omite a quien está de baja o no tiene el rol trabajador, 409 «Publica el curso antes de matricular.» con el curso en borrador y fecha límite opcional AAAA-MM-DD sin validar que sea futura (#235). Integraciones: correo y token de seguridad nacen activos y WhatsApp y Emifast desactivados; el correo desactivado detiene los avisos pero no los códigos 2FA, la recuperación ni las invitaciones; «Mostrar» con un 2FA de más de 10 minutos pide el código de la app autenticadora; NOVIT registra las plantillas aprobadas en Meta; el supervisor y el admin de empresa usan `GET/PATCH /me/preferencias` (#239). CP-NOT-08 usa un trabajador activo y CP-REP-08 trae los cursos críticos (hasta 5) (#248).
- **Respuestas de P-132 a P-140 (#265):** NOVIT aprobó el 14/12/2026 las propuestas de la etapa 4 (#253 a #261). Comunidades: foto subida por el miembro, eliminar lo propio, comentarios ocultos y reportes, supervisor en las comunidades de sede, membresía, retiro de la asistencia, % de lectura, ranking por empresa y avisos en la campana (#253). Logros: reglas RN-LOG-01 a RN-LOG-08 de puntos, racha, niveles, insignias, proceso retroactivo y visibilidad, con `registro_puntos.semana` y sus únicos (#254). Mi rendimiento con datos propios del año (#255). Perfil: correo con código y celular editables, `POST /me/pin`, Mi perfil en los portales del admin y de la consola, `/me/preferencias` para el admin de aseguradora y 2FA por correo (#256). Consola de clientes: indicadores de uso, tabla, detalle, suspensión con motivo y la máquina de `empresa.estado`, y datos del alta manual (#257). Leads: «Convertir» con el formulario del alta, `lead.empresa_existente_id`, `lead.motivo_descarte`, bandeja, CSV, formulario `/formulario-leads` y `GET /leads/{id}` (#258). Cotización SCTR detrás de la interfaz `CotizacionEmifast`, «sin conexión» hasta tener la API (#259). Catálogo global para todas las empresas, con la lista de la consola, el curso base protegido y la advertencia al guardar (#260). Se agregan los 26 casos de P-140 (#261). Totales: 164 reglas en 17 módulos (antes 156), 176 endpoints (antes 167), 18 máquinas de estado (antes 17), 326 casos (antes 300); siguen 83 tablas y 66 enums.
- **Respuestas de P-142 a P-146 (#291):** NOVIT aprobó el 14/12/2026 las propuestas de P-142 (#271), P-143 (#276), P-144 (#278), P-145 (#281) y P-146 (#284). Perfil y comunidades: PATCH /me con correo responde 202 y envía el código, y `POST /me/correo/confirmar` aplica el cambio; se agrega a 08 la máquina de `publicacion.estado`, que vale también para `comentario.estado` (#271). Rutas: mensajes del editor, resultado de la asignación en `registro_auditoria` y en `GET /rutas/{id}/asignaciones`, varios prerrequisitos pendientes, asignación repetida (409) y fecha límite en hora de Lima (#276). Activación: cookie de la sesión de activación de 30 minutos, mensaje del bloqueo, el primer código no es un reenvío, código de «Olvidé mi PIN» en la fila de activación, 410 `ENLACE_VENCIDO` con la póliza no vigente, cookie del dispositivo e ingreso con CE de 9 a 12 dígitos por la API (#278). Emifast: firma inválida sin guardar nada (el estado `rechazado` queda sin uso), códigos de error por fila, sin reactivar a quien está de baja, admin inicial inválido, flujo desactivado (409), bajas síncronas, Kit al admin que llega después, errores que se cierran y programaciones en Vercel (#281). Encuestas: periodo del dashboard y tasa de respuesta, recordatorio a «Mis certificados», cuándo nace la encuesta inicial, contenido del informe PDF y texto del correo (#284). Totales: 177 endpoints y 19 máquinas de estado; siguen 164 reglas, 326 casos, 83 tablas y 67 enums.
- **Respuestas de P-147 a P-149 (#298):** NOVIT aprobó el 14/12/2026 las propuestas de P-147 (#293), P-148 (#294) y P-149 (#295, abierta como «P-148» por error). Mis rutas: el avance cuenta los cursos en «Aprobado» o «Por vencer» (como RN-REP-04), un curso sin matrícula visible se muestra «No iniciado» y un curso eliminado no se muestra ni cuenta (#293). Encuesta del trabajador: 30 peticiones por minuto por IP en `/e/{token}`, mensajes de RN-ENC-08, 404 para un token inexistente, inválido o ajeno, 410 `ENLACE_VENCIDO` para la encuesta ya respondida, abrirla dentro de la plataforma no la pasa a `abierto` y la reseña desde el enlace pide iniciar sesión (#294). Activación por empresa: `POST /aseguradora/empresas/{empresa_id}/kit` para reenviar el Kit por correo, estado de la fila («Con sello», «Sin arranque», «En curso») y aviso «sin arranque» una sola vez por póliza, cálculo de los indicadores, motivo del descarte de 3 a 200 caracteres y envío a Emifast con `{ ids }` (409 `TRANSICION_INVALIDA` si alguna ya no está pendiente) y las columnas del Excel (#295). Totales: 178 endpoints; siguen 164 reglas, 326 casos, 83 tablas, 67 enums y 19 máquinas de estado.
- **Respuesta de P-150 (#305):** NOVIT aprobó el 15/12/2026 la propuesta de P-150 (#303) para Activación del admin (HU-A14). Charlas: `GET /charlas`, `GET /charlas/{id}`, `DELETE /charlas/{id}/asistentes` (204), `POST /charlas/{id}/anular` (solo abierta), `GET /charlas/{id}/lista-asistencia` (PDF para firmar) y `POST · GET /charlas/{id}/lista-firmada` (PDF o imagen, 10 MB), con el permiso `charla.gestionar` (SU de su sede, AE); una charla cerrada no se edita (409 `TRANSICION_INVALIDA`). En Vercel la lista firmada responde 413 por encima de 4,5 MB, hasta la subida directa a Blob de #98. Kit de arranque: `GET /activacion/kit?formato=json|afiche|qr`; la «Constancia SCTR con QR» del kit es el PNG del QR para pegarlo en la constancia de Emifast. El admin de la aseguradora y el superadmin eligen la empresa del panel con `?empresa_id=` (sin él, 422 `VALIDACION` «Elige la empresa.»). El recordatorio de 48 h sale con el job diario de las 02:00 y su correo a las 07:00, uno por solicitud y por admin (RN-ACT-09); el correo del lunes sale a todas las empresas con planilla vigente y, al 100 %, dice «¡Todo tu equipo está activado!» (RN-ACT-15); el correo de aprobación de una solicitud es un enlace de activación y sale también de noche (RN-NOT-02). La API pasa de 178 a 182 endpoints.
- **Respuesta de P-152 (#306):** NOVIT aprobó el 15/12/2026 la propuesta de P-152 (#310). Aceptar la invitación (`POST /auth/activar`, página `/activar/{token}`): define la contraseña, pasa la cuenta a activo, marca el enlace usado, anula los demás pendientes y la persona entra como después del login, con el 2FA de su rol; queda auditado como `usuario.activar`; no marca el correo verificado ni pide la política de privacidad. Token inexistente, de otro tipo o inválido, cuenta que ya no está invitada o empresa dada de baja: 410 `ENLACE_VENCIDO`; empresa suspendida: 403 de RN-ORG-03 sin consumir el enlace (RN-USR-05, RN-ORG-03, 07 §1, 08 usuario, CP-USR-08, CP-EMI-14). Siguen los totales.
- **Respuestas de P-151 y P-153 (#308):** NOVIT aprobó el 15/12/2026 las propuestas de P-151 (#307) y P-153 (#312). Activación por DNI: el código de la solicitud de acceso (`POST /public/activacion/{codigo}/solicitudes/correo`) tiene, además del límite por documento, el de RN-ACT-03, 10 cada 10 minutos por IP y dispositivo (429 `LIMITE` con `Retry-After`); con la empresa suspendida el enlace, la búsqueda y el PIN responden lo mismo que con la póliza no vigente (410 `ENLACE_VENCIDO`, RN-ACT-02). «No soy yo» sigue en el paso «¿Eres tú?» sin exigir la cookie de la activación (P-153 reemplaza el punto 2 de P-151): tiene el límite de RN-ACT-03 y, mientras la activación sigue bloqueada, responde 409 `TRANSICION_INVALIDA` sin repetir la alerta al admin (RN-ACT-04). Sin cambios en los totales.
- **Respuestas de P-154 a P-159 (#326):** NOVIT aprobó el 15/12/2026 las propuestas de P-154 (#316), P-155 (#319), P-156 (#320), P-157 (#321), P-158 (#322) y P-159 (#323). Supervisor con varias sedes: su alcance es la suma de las sedes de sus roles y, en «Modo charla», si tiene más de una elige la sede (422 `VALIDACION` «Elige la sede de la charla.» sin ella; 404 con una ajena) (#316). Cambio de correo del perfil: tabla nueva `cambio_correo`, máximo 3 pedidos por hora por usuario (429 `LIMITE` con `Retry-After`), RN-USR-03 y RN-ACT-05 al pedir y al confirmar, y la confirmación marca `correo_verificado_en`, así «Olvidé mi PIN» llega al correo nuevo (#319). «Nombrar admin» en el detalle de «Clientes» con `POST /empresas/{id}/admin` (AA SA), 409 «La empresa ya tiene un admin.» (#320). Menú «Equipo» de la consola, solo para el superadmin, para crear, desactivar y reinvitar a los admin de aseguradora y a los superadmin, con cuatro endpoints `/consola/usuarios` y la historia nueva HU-S06 (#325) en la etapa 4; el 409 al desactivar al último superadmin activo dice «Debe quedar al menos un superadmin activo.», texto que NOVIT aprobó en la puerta #97 (#321). El supervisor ve y modera las comunidades de tipo sede de las sedes de sus roles aunque no sea miembro; la membresía sigue con `usuario.sede_id` (#322). «Colaborador destacado» y «Al día» se revisan en un job diario a las 00:30 y «Al día» también al emitirse un certificado; exige al menos un curso obligatorio, y el proceso retroactivo no otorga «Colaborador destacado» (#323). Casos nuevos con `@propuesto`: CP-ACT-38, CP-USR-22 a 25, CP-ORG-18, CP-COM-21 y CP-LOG-08; CP-USR-19 se completa. Totales: 84 tablas (antes 83), 187 endpoints (antes 182) y 334 casos (antes 326); siguen 164 reglas, 67 enums y 19 máquinas de estado.
- **Respuestas de P-163 a P-167 (#362):** NOVIT aprobó el 16/12/2026 las propuestas de P-163 (#344), P-164 (#346), P-165 (#348, con la opción a del punto 1), P-166 (#351) y P-167 (#355), que ya estaban construidas en la etapa 4. Consola de clientes: textos de la suspensión, del alta manual y de «Nombrar admin», qué cuenta como «usuarios activos» y como «ya tiene admin», correo, aviso `admin_nombrado` y Kit al nombrar admin a quien ya tiene cuenta, y enlaces del detalle a Tablero, Reportes y Activación (#344). Logros: las últimas 5 notas son de todo el historial, quién recibe «Al día» y «Colaborador destacado», «Ruta completa», «A la primera», «Mentor», textos de los avisos y cuándo corre el proceso retroactivo (#346). Perfil: CP-USR-19 prueba el 409 entre cuentas con contraseña y se activa; el aviso al correo anterior espera a las 07:00, `cambio_correo` se limpia en la depuración de las 03:00 y textos de `POST /me/pin`, del código y de `CORREO_LIMITE` (#348). Comunidades: mensajes, `PATCH /reportes-contenido` por contenido, ranking con `empresa_id`, pestañas del feed, puntos, anuncio y foto; las pantallas del admin las construye T-50 (#361) en la etapa 4 (#351). Leads: textos, captcha Cloudflare Turnstile, límite por IP que cuenta solo los leads creados, orígenes del formulario, asesor, notas, fecha de conversión, «Ya es cliente» de otra aseguradora, RN-INT-16 y detalle en `/consola/leads/{id}` (#355). RN-USR-08 usa `usuario.aseguradora_id`, como `03`. Sin cambios en los totales.
- **Respuesta de P-181 (#449):** NOVIT aprobó el 20/12/2026 la propuesta tal como se construyó. Avance por ruta en la lista del admin (T-82, #437): promedio simple, en entero, del avance que ve en «Mis rutas» cada trabajador activo (`usuario.estado = activo`, con rol trabajador) que la tiene asignada por su puesto, área, sede o persona, contado una sola vez; una ruta que no está activa o no tiene trabajadores activos asignados muestra «—» (`avance_pct` nulo). Totales: 345 casos; CP-RUT-14 conserva `@propuesto` hasta la puerta de la etapa 5 (#386).
- **Pedidos de NOVIT del 20/12/2026 sobre el portal del trabajador:** en Mis certificados (4.8), «Ver certificado» muestra el PDF emitido dentro del portal, con «Exportar a PDF»; la página pública `/verificar/{codigo}` queda para el QR y el enlace de verificación. La pantalla resume los certificados vigentes, por vencer y vencidos, y cada uno indica los días de vigencia que le quedan. En Mi rendimiento (4.10), cada indicador abre su detalle: cómo se calcula y los datos que lo sustentan, curso por curso. No cambia ninguna regla RN.
- **Respuesta de P-185 (#464) y pedidos de NOVIT del 20/12/2026 sobre Mi perfil y la cabecera:** NOVIT aprobó el 20/12/2026 la propuesta de P-185, que reabre la foto que P-135 (#256) había dejado fuera. Cada persona sube su propia foto desde Mi perfil (JPG o PNG de hasta 5 MB, como las fotos de Comunidades, P-132 #253), recortada en cuadrado, y la cambia o la quita; es opcional y sin foto se ven las iniciales. Se ve en la cabecera de los tres portales, en Mi perfil, en Comunidades (publicaciones, comentarios y ranking) y en «Ver perfil» del admin, solo para la misma empresa y quienes la administran (RN-SEG-08), con URL firmada como los certificados. Modelo: `usuario.foto_url`; API: `POST /me/foto` y `DELETE /me/foto`, y `foto_url` en `GET /me` y en las respuestas que ya traen al autor. La cabecera de los tres portales muestra la foto (o las iniciales) y el nombre de la persona, con un menú «Mi perfil» y «Cerrar sesión»; en escritorio, una hamburguesa pliega el menú lateral a solo íconos (cada opción conserva su nombre accesible y lo muestra al pasar el mouse) y el navegador recuerda la elección; en el celular sigue el menú inferior. Mi perfil (4.12) se renueva: cabecera con el color de la marca y, en escritorio, dos columnas; las cifras del resumen abren su detalle. Se construye con T-89 (#465). No cambia ninguna regla RN.
- **Renovación visual aprobada por NOVIT el 20/12/2026 (#470 a #473):** NOVIT aprobó la muestra `docs/diseno/muestra-renovacion.html` (guía de estilo, Inicio del trabajador, Tablero del admin e Ingresar), dentro de la marca FeSeguros (RN-ORG-07: azul #287DA1, logo y Roboto). Cambia cómo se ve y cómo se navega; no cambian funciones, textos, permisos ni reglas. Base común (T-92, #470): escala del azul FeSeguros (noche #0B2A3A, profundo #123F55, marca #287DA1, claro #AED4E6, velo #EEF6FA), radios de 10 a 20 px, sombras suaves, espaciado de 4 y 8 px, un solo juego de íconos de línea y componentes comunes (siluetas de carga en lugar de «Cargando…», que se conserva como texto accesible; etiquetas de estado con punto; tablas que pasan a tarjetas en 360 px; vacíos, ventanas, indicadores con anillo). Navegación: el menú lateral va en azul noche con el logo blanco; el del admin (sección 5) agrupa las mismas opciones en Resumen (Tablero, Activación), Personas (Usuarios, Comunidades), Formación (Cursos, Contenido SCORM, Banco de preguntas, Calificaciones, Rutas), Seguimiento (Automatizaciones, Certificados, Reportes, Encuestas) y Empresa (Integraciones, Personalización), con «Mi perfil» al final; en el celular, el menú inferior del trabajador (4.13) pasa de Inicio, Cursos, Comunidad y Perfil a Inicio, Cursos, Catálogo, Certificados y «Más», que abre Comunidades, Logros, Rutas, Mi rendimiento y Perfil. Las pantallas se renuevan en T-93 (#471), T-94 (#472) y T-95 (#473). No cambia ninguna regla RN.
- **Respuestas de P-175, P-176 y P-177 (#424, #425 y #430):** NOVIT aprobó el 17/12/2026 las propuestas tal como se construyeron. Usuarios del admin (T-77, #422): «Asignar cursos» admite varios cursos (un `POST /matriculas` por curso), «Desactivar» en lote va uno por uno y un rechazo no detiene a los demás, la selección se conserva entre páginas y filtros, y «Último acceso» se muestra como «hoy, HH:MM», «ayer, HH:MM», «hace N días» hasta 30 días, fecha corta o «Nunca» (hora de Lima). Inicio (T-73, #418): las 3 publicaciones más recientes de sus comunidades, el próximo evento con Asistiré o Cancelar (RN-COM-05), nivel, puntos y hasta 3 insignias recientes, con textos para los bloques vacíos, cargados después de lo principal. «Ver certificado» (T-76, #421): no se muestra en los revocados y abre la verificación en la misma pestaña. Sin cambios en los totales.
- **Respuestas de P-182, P-183 y P-184 (#450, #454 y #456):** NOVIT aprobó el 20/12/2026 las propuestas tal como se construyeron. Comunidades (T-84, #439): «📋 Historial» junta hasta 50 preguntas propias del curso (todas las de la comunidad de ese curso y, en las demás, las que lo llevan como «Curso relacionado»), la más reciente primero, y se pide al abrir la pestaña; «Moderan:» nombra solo a los moderadores que nombró el admin. Reportes (T-83, #438): «Por curso» lista los cursos con al menos una matrícula no cerrada, con el cumplimiento de RN-REP-04 y la aprobación de Calificaciones; «Certificados y vencimientos» cuenta el certificado más reciente por trabajador y curso, incluye los por vencer en los vigentes y muestra los vencimientos del mes en curso y los 11 siguientes (hora de Lima); exportar y programar siguen siendo solo del reporte de avance. Usuarios (T-81, #436): «Avance» es el promedio, en entero, del avance de todos los cursos de la persona, o «—» sin cursos; «Ver perfil» muestra, en solo lectura, sus datos y los mismos cursos de Calificaciones, con el alcance de la lista (404 fuera de él) y sin auditoría. Totales: 354 casos; los CP nuevos conservan `@propuesto` hasta la puerta de la etapa 5 (#386).
- **Respuestas de P-179 y P-180 (#431 y #443):** NOVIT aprobó el 20/12/2026 las propuestas tal como se construyeron. «Mi perfil» (T-78, #423): la tarjeta de puntos, cursos (todos los de «Mis cursos», en cualquier estado) y certificados vigentes o por vencer solo la ven las cuentas con el rol trabajador, sin insignias de texto libre; la lista de Rutas del admin muestra «N cursos · X h» con las horas en un decimal. Recordatorios manuales (T-79, #434; RN-NOT-07): los envían el admin de empresa (su empresa) y el superadmin, solo a usuarios activos con matrícula pendiente, como máximo 1 al día de Lima por trabajador, con el mensaje fijo `recordatorio_manual`; a quien no activó su cuenta no se le envía. Sin cambios en los totales.
- **Respuesta de P-174 (#406):** NOVIT aprobó el 16/12/2026 la propuesta de alertas por correo construida en T-61 (#380): cada 5xx, ventana de 30 minutos, tope de 20 por hora y schedule sin correr tras su periodo más 60 minutos. Sin cambios en los totales.
- **Respuestas de P-172 y P-173 (#392 y #401):** NOVIT aprobó el 16/12/2026 ambas propuestas. Respaldo en el piloto: pérdida máxima de 24 horas, recuperación de Blob documentada sin copia y copia cifrada en artefactos de GitHub Actions por 30 días (T-62, #381). Rendimiento en 3G: «3G rápido» de Lighthouse, CPU ×4, 360 px, caché vacía y mediana de 3 cargas (T-66, #385; bug #400). Sin cambios en los totales.
- **Respuestas de P-170 y P-171 (#370 y #371):** NOVIT aprobó el 16/12/2026 las propuestas de P-170 (#370) y P-171 (#371), construidas con T-67 (#387). Video: se sale a producción con CP-CUR-07 (HLS) pendiente de la migración a AWS (#98), como excepción explícita de la puerta de la etapa 5; mientras tanto se reproduce el MP4 original y el editor de cursos recomienda subir el video en 720p como máximo, sin bloquear la subida (RN-CUR-07). Primer superadmin: `crear-superadmin --reemitir` vuelve a emitir el enlace vencido del único superadmin invitado cuando no hay ningún superadmin activo; anula los anteriores, emite uno de 7 días, lo imprime en la consola y queda auditado como reenvío con método `comando` (RN-USR-05). Sin cambios en los totales.
- **Respuesta de P-168 (#368, T-59 #378):** NOVIT aprobó el 16/12/2026 la propuesta recomendada. «Reenviar invitación» y «Copiar enlace» sirven también para el admin de empresa que quedó activo con PIN y sin contraseña porque se autoactivó con el QR antes de aceptar el enlace de «Nombrar admin»; cualquier otro activo sigue con 409. Lo hacen el admin de aseguradora (sus empresas) y el superadmin desde el detalle de la empresa en «Clientes», y otro admin de la misma empresa desde Usuarios, con el límite de 1 por hora y la vigencia de 7 días; el enlace anterior se anula. Al aceptarlo define su contraseña y su PIN deja de servir (P-163, punto 4). Queda auditado (RN-USR-05, CP-ORG-20).
- **Puerta de la etapa 4 y plazo de la auditoría (T-58, #377):** NOVIT aprobó el 16/12/2026, en la puerta #97, los casos que tenían `@propuesto` (CP-ACT-38, CP-CUR-18, CP-ORG-18, CP-ORG-19, CP-USR-22 a CP-USR-25, CP-COM-21 y CP-LOG-08) y los textos «Debe quedar al menos un superadmin activo.» y «Ya pediste 3 códigos. Espera una hora.» (cambio de correo). CP-ORG-20 (P-168) sigue con `@propuesto` hasta la puerta de la etapa 5 (#386). La auditoría se conserva 2 años y la depuración diaria de las 03:00 de Lima borra lo que cumple ese plazo (#102; RN-SEG-12, §11). CP-INT-12 queda con la etiqueta `@reemplazado`: lo reemplaza CP-EMI-10 (HU-E01, #76), y NOVIT lo confirma en la puerta de la etapa 5 (#386). Siguen 337 códigos CP.
- El `.docx`, el `.pdf` y las páginas de `prototipo/` no se regeneraron y quedan desactualizados.

**Versión 2.2 (10 de diciembre de 2026).** Reemplaza a la versión anterior. Cambios principales:

- El portal es de **FeSeguros** (antes GRANDIA), con su logo, colores y letra Roboto en toda la aplicación.
- Jerarquía **aseguradora → empresa cliente → sede**. FeSeguros ve a todas sus empresas; cada empresa ve solo lo suyo.
- **Integración con Emifast**: Emifast envía a NOVIT Learning el cliente (empresa) y sus trabajadores para que se matriculen, y recibe los certificados y el cumplimiento.
- **Banco de preguntas por curso**, con importación desde Excel (plantilla oficial).
- **Calificaciones tipo dashboard** con exportación a Excel de todas las calificaciones con detalle.
- **Encuestas** con categoría de evaluación obligatoria por pregunta y envío por correo o WhatsApp con enlace personal.
- **Integraciones** de la plataforma: correo, WhatsApp, Emifast y token de seguridad (verificación en dos pasos).
- Ingreso con **correo o DNI** y contraseña, o con **DNI + PIN**. **Autoactivación por DNI**: la planilla SCTR de Emifast es la lista de matrícula y cada trabajador se activa solo con el QR de su empresa, sin que nadie cargue correos ni celulares (secciones 4.14, 5.14 y 6.6).

**Fuera de alcance en esta versión (no construir):** funciones de inteligencia artificial, licencias y asientos, planes personales y «Mi plan», calendario, evaluación entre pares e integración con Odoo. Tampoco: sesiones en vivo (decisión #18), «Entrar como soporte» ni planes y pagos en la consola (decisión #45), el portal público de FeSeguros, del que solo se entrega el formulario insertable (decisión #46), ni la interfaz en quechua (decisión #47), ni la sincronización con un sistema de RR.HH. o de planilla, la API y los webhooks de la empresa o el SSO por SAML 2.0 o LDAP/AD (decisión #131).

## 2. Mapa de la documentación de desarrollo

La especificación técnica vive en el proyecto de diseño «Plataforma de cursos para trabajadores», en el índice **Documentación de desarrollo**. Este documento explica qué hace cada pantalla y por qué; ante una diferencia de detalle manda el documento técnico.

| Documento | Contenido | Cómo lo usa PAX |
| --- | --- | --- |
| Modelo de datos | Arquitectura técnica, 15 módulos, 84 tablas con tipos PostgreSQL, claves, nulos y regla de cada campo | Esquema Prisma y migraciones |
| Diagrama ER | Esquema núcleo con cardinalidades | Revisar llaves foráneas |
| Enums y catálogos | Valores de cada enum, roles, estados de pantalla, datos semilla y códigos de error | Tipos ENUM, semillas y errores de la API |
| Reglas de negocio y validación | 164 reglas RN-MÓDULO-NN con validación, mensaje exacto, capa y código HTTP | Validaciones de la API y de la UI; cada regla con su prueba |
| API REST · endpoints | 187 endpoints en 17 dominios con roles y reglas; API de entrada para Emifast y de activación por DNI con ejemplos | Contrato de la API (OpenAPI) |
| Máquinas de estado | 19 entidades con sus transiciones permitidas | Validar cambios de estado (409 si no está permitido) |
| Casos de prueba | 334 casos con pasos, resultado esperado y Gherkin | Pruebas de aceptación automatizadas |
| NOVIT Learning (prototipo) | Prototipo navegable con 3 vistas | Referencia de pantallas, textos y flujos |

## 3. Roles y permisos

| Rol | Quién es | Vista del prototipo | Qué ve |
| --- | --- | --- | --- |
| trabajador | Cualquier trabajador que se capacita: operario, jefe o gerente | Alumno | Sus cursos, notas, certificados y comunidades |
| supervisor | Jefe de una sede | Admin corporativo (limitado) | Avance y calificaciones de su sede (decisión #58) |
| admin\_empresa | Responsable SST o RR.HH. de la empresa cliente | Admin corporativo | Toda su empresa |
| admin\_aseguradora | Equipo FeSeguros | Superadmin (limitado a FeSeguros) | Sus empresas, leads y reportes consolidados |
| superadmin | Equipo NOVIT | Superadmin NOVIT | Toda la plataforma e integraciones |

En una IAFAS (T-172 #625), el admin\_empresa administra un plan de salud o una empresa cliente que contrató un plan (RN-ORG-10), y de los cursos de salud ve solo lo que permite RN-SEG-15.

Los permisos finos están en «Enums y catálogos» §4. El alcance lo aplica la API y, como segunda barrera, la base de datos con seguridad por fila (RN-SEG-08).

## 4. Portal del trabajador

### 4.1 Acceso e inicio de sesión (HU-T01)

Pantalla con la marca de FeSeguros: foto de obra a la izquierda con «Capacitación que te protege a ti y a tu familia» y el formulario a la derecha.

- Ingresa con **correo o DNI** y contraseña, o con DNI + PIN si se autoactivó (RN-SEG-01, RN-ACT-07). Los operarios suelen no tener correo. Bajo el formulario, un bloque informativo «¿Primera vez?», sin enlace ni botón, con el ícono de QR y el texto «Escanea el QR de tu empresa o abre su enlace para activar tu cuenta con tu DNI.»: la autoactivación (4.14) solo se abre con el QR o el enlace de la empresa (P-186, #477). Si el documento o el correo y la clave coinciden en más de una empresa, después de validar la clave se elige la empresa; cada cuenta es separada (decisiones #4 y #116).
- Ingreso con Microsoft o Google para empresas con SSO (RN-SEG-10). Al volver del proveedor, la web abre `/ingresar/sso`: entra al portal del rol, pide el código si el rol lo exige o muestra el selector de empresa, sin que ningún token viaje en la URL; si se rechaza, muestra «No pudimos iniciar tu sesión» con el motivo y el enlace «Volver a ingresar» (decisión #140). Los botones se mostrarán cuando el portal sepa de qué empresa es la persona (dominio del portal o empresa elegida); esa parte queda pendiente y, mientras tanto, el ingreso se inicia con el enlace `/v1/auth/sso/microsoft` o `/v1/auth/sso/google` (decisión #140, punto 5).
- Si el rol lo exige, pide un **código de 6 dígitos** por correo o WhatsApp, con opción de recordar el dispositivo 30 días (RN-SEG-04 a RN-SEG-07). En la etapa 0 el código y la recuperación salen solo por correo; WhatsApp desde la etapa 2 (decisión #3). El trabajador autoactivado al que se nombra supervisor o admin de empresa sigue ingresando con DNI + PIN y recibe el código por correo (decisión #110). El superadmin usa app autenticadora: la registra con un QR en su primer ingreso y recibe 10 códigos de recuperación de un solo uso (decisión #7). La casilla «Recordar este dispositivo por 30 días» va en el paso del código y vale para todos los roles; el login no muestra «Recordar sesión». El tercer código incorrecto bloquea la cuenta 15 minutos (decisión #130).
- Restablecer la contraseña: la persona pide el enlace con su correo y la respuesta es siempre la misma, exista o no la cuenta. El enlace vence en 1 hora, sirve una sola vez y se puede pedir hasta 3 veces por hora; si el correo está en cuentas de más de una empresa, llega un enlace por empresa. Al restablecer se revocan los dispositivos recordados (RN-SEG-14, RN-SEG-13, decisiones #8, #115 y #116).
- «¿Problemas para ingresar?» muestra el WhatsApp de ayuda de FeSeguros.

**Criterios de aceptación:** DNI de 8 dígitos o correo válido; mensaje genérico ante error; bloqueo de 15 minutos tras 5 intentos; el primer ingreso obliga a cambiar la contraseña y, hasta cambiarla, la API solo atiende `GET /me`, `POST /me/password` y `POST /auth/logout` (decisión #130); una empresa suspendida no ingresa, salvo que la clave abra también una cuenta de una empresa activa (RN-ORG-03, decisión #146).

### 4.2 Inicio (HU-T02)

Saludo, cursos obligatorios pendientes con su fecha límite, curso en progreso para continuar, certificados por vencer y novedades de sus comunidades.

**Por etapa (decisión #155):** en la etapa 1, el saludo, «Cursos obligatorios pendientes» y «Continúa donde lo dejaste» con «▶ Reanudar»; «Certificados por vencer» llega en la etapa 2 con HU-T08, y las novedades y eventos de sus comunidades y los logros, en la etapa 4 con HU-T09 y HU-T10. No se muestran «avance general» ni «meta del trimestre»: dependen de «Mi plan», que está fuera de alcance.

**Nuevo Inicio, fase 1 (pedido de NOVIT del 25/12/2026, T-159 #598):** la pantalla responde qué me toca, cómo estoy y qué me falta, con datos que ya existían. Lo que sigue en esta sección se conserva salvo lo que se indica aquí.

- **Tu siguiente paso: continúa donde lo dejaste:** con la foto del curso, la lección que sigue, su tipo, sus minutos, «N de M lecciones» y los minutos que faltan para el examen. Si terminó la última lección que abrió, muestra la siguiente pendiente. Sin cursos empezados, ofrece el obligatorio más urgente, si tiene, y «Ver catálogo».
- **Cómo estoy:** cuatro cifras: cursos por terminar, certificados vigentes, por vencer pronto y encuestas pendientes. Cada una abre una ventana con su detalle, y cada línea lleva a lo que corresponde: el curso, ese certificado abierto, el curso por recertificar (o su certificado si la recertificación no está abierta) o la encuesta (T-168 #615, pedido por NOVIT el 26/12/2026).
- **Lo que me falta:** los cursos obligatorios pendientes con foto y duración, sin repetir el que ya está arriba.
- **Mi ruta:** la ruta asignada con más avance entre las que le faltan, con sus cursos aprobados y el que sigue. Sin rutas, no aparece.
- **¿Te acuerdas?:** los repasos por responder, debajo del siguiente paso (T-160 #601). Sin ninguno, no aparece.
- **Tu práctica en el puesto:** el estado de su práctica, qué debe mejorar y hasta cuándo, debajo de los repasos (T-170 #621, sección 4.6). También está en Mi perfil. Sin ninguna, no aparece.
- **Mi racha:** las semanas de RN-LOG-04 y qué hacer esta semana para no perderla.
- **Próximo evento:** aparece solo si hay uno (cambia el vacío de P-175 y CP-INI-02).
- `GET /me/inicio` suma `continuar.resumen`, `continuar.leccion.duracion_min` y `situacion`; `GET /me/logros` suma `semana_activa`. No cambia ninguna regla RN.

- **Pendientes:** sus matrículas obligatorias (curso obligatorio asignado por la empresa, decisión #154) en cualquier estado salvo aprobado y cerrado: no iniciado, en curso, completado, desaprobado y vencido, cada una con su estado visible, su avance y «Fecha límite: dd/mm/aaaa» o «Sin fecha límite»; ordenadas por fecha límite (sin fecha al final) y luego por título, con el enlace «Ver mis cursos» (decisión #180).
- **Continúa donde lo dejaste:** la matrícula en curso con la actividad más reciente en sus lecciones (o la fecha en que la inició, si no tiene avance), con el título del curso, «{módulo} · {lección}», la barra de avance y «▶ Reanudar», que abre esa lección (decisión #180).
- **Textos (decisión #180):** «Hola, {nombres}» y «Te damos la bienvenida a la Escuela de Prevención. Aquí ves lo que tienes pendiente.»; vacíos: «No tienes cursos obligatorios pendientes.» y «Aún no empiezas ningún curso.» con «Ver catálogo».
- **Comunidades y logros (T-73 #418, pedido de NOVIT del 16/12/2026; propuesta de P-175, #425):** en escritorio, una columna a la derecha; en menos de 1024 px, debajo de los cursos. «Próximo evento»: el evento publicado de sus comunidades que todavía no pasó con la fecha más cercana, con su texto, «{día} {d} de {mes} · {hh:mm}» en hora de Lima, el lugar, la comunidad, «N inscritos» o «N de M inscritos» y «Asistiré», o «✓ Asistirás» con «Cancelar» (RN-COM-05); con los cupos llenos, «No quedan cupos.». «Novedades de tus comunidades»: las 3 publicaciones más recientes de sus comunidades activas, «{autor} publicó en {comunidad}» («preguntó en» si es pregunta), el texto recortado a 120 caracteres con enlace a la publicación y cuándo, y «Ver comunidades». «Tus logros»: «Nivel {n} · {nombre}», los puntos y los que faltan como en Logros, hasta 3 insignias obtenidas más recientes y «Ver mis logros»; sin el rol trabajador no se muestra (RN-LOG-08). Vacíos: «No hay eventos próximos en tus comunidades.», «Aún no hay novedades en tus comunidades.» con «Ver comunidades» y «Aún no tienes insignias.»; si un bloque falla, «No pudimos cargar este bloque.». Usa `GET /comunidades`, `GET /comunidades/{id}/publicaciones`, `POST` y `DELETE /publicaciones/{id}/asistencia` y `GET /me/logros`, sin endpoint nuevo, y se pide cuando lo principal de Inicio ya está en pantalla (§11, P-173). Tampoco se muestra «Meta semanal».
- Lo entrega `GET /me/inicio`, solo lectura y solo lo propio (decisión #180). En pantallas de menos de 768 px la cabecera de los portales queda en dos líneas: «Menú» y el logo arriba; el título y «Cerrar sesión» abajo (decisión #180).

### 4.3 Mis cursos y catálogo (HU-T03)

Lista de cursos matriculados con avance y estado; catálogo con búsqueda y filtros por categoría. Los cursos con prerrequisito aparecen bloqueados con «Primero aprueba X» (RN-RUT-04). El trabajador puede inscribirse solo, sin aprobación, en los cursos publicados de su empresa que no le son obligatorios (RN-PRO-10, decisión #20). Un curso es obligatorio para un trabajador cuando el curso está marcado obligatorio y la empresa le asignó la matrícula (ruta, admin, Emifast o recertificación); la marca «Obligatorio» se muestra solo en esas matrículas y un curso obligatorio que la empresa no le asignó aparece en el catálogo sin «Inscribirme», para no cambiar el cálculo de cumplimiento (decisión #154). Los rechazos de la autoinscripción tienen su mensaje (RN-PRO-01, RN-RUT-03, RN-PRO-10, RN-CUR-04, decisión #168). En la etapa 1 Mis cursos no muestra «Por vencer»: llega en la etapa 2 con los certificados (decisión #168).

**Mis cursos (NOVIT, 22/12/2026; T-109 #515):** los filtros van en una línea: los estados con su cantidad (los que no tienen cursos no aparecen), el buscador, la categoría, «Solo obligatorios» y «Sin señal», que abre el panel de «⬇ Descargar obligatorios» (RN-PRO-07). Cada tarjeta muestra la duración, las lecciones y la vigencia del certificado o, si no lo hay, la fecha límite y la nota mínima. El catálogo usa la misma línea de filtros (categorías, buscador, duración y orden) y las mismas tarjetas, con el nivel del curso.

**Mis cursos por ruta (NOVIT, 24/12/2026; T-133 #557):** los cursos se agrupan por las rutas activas del trabajador, en el orden de «Mis rutas». Cada bloque muestra el nombre, los cursos aprobados y el avance de la ruta (P-147 #293), se puede plegar y lleva sus cursos en orden, con su número. Un curso que está en varias rutas aparece en cada una, pero cuenta una sola vez en los filtros. Los cursos que no son de ninguna ruta van al final, en «Otros cursos». Los filtros se aplican dentro de cada bloque y el que queda sin cursos no se muestra. Sin rutas asignadas, la lista va sin agrupar.

**Recomendados y buscador (P-178 #433, puntos 8 y 9; T-85 #440):** arriba del catálogo, «Recomendados para tu puesto» muestra los cursos de las rutas activas asignadas al puesto del trabajador (RN-RUT-05). El buscador de la cabecera del trabajador busca solo cursos y lleva al catálogo con esa búsqueda.

### 4.4 Detalle del curso y reseña (HU-T04)

Portada (foto real), descripción, módulos y lecciones, duración, reseñas y botón continuar. **«Dejar reseña»** abre una ventana con estrellas y comentario; la reseña es pública con nombre y cargo, una por trabajador y curso (RN-PRO-09). Cada empresa ve solo las reseñas de sus trabajadores, con su promedio; una reseña oculta por moderación sigue oculta al editarla y su autor ve que «no se muestra a tus compañeros porque fue ocultada por moderación»; con avance 0 % se muestra «Podrás dejar tu reseña cuando avances en el curso.» en lugar de «Dejar reseña». Con todas las lecciones completadas, «Continuar curso» abre la primera lección (decisión #174); con el curso aprobado o vencido, el botón se llama «Repasar curso» (NOVIT, 25/12/2026, T-151 #586).

**Ficha del curso (P-178 #433, punto 2; T-80 #435):** si el curso los tiene, el detalle muestra el video de presentación sobre la portada (se descarga solo al pulsar «Ver presentación»), el instructor con su cargo, «Lo que aprenderás» y «Habilidades que ganarás». Son opcionales: sin dato no se muestran (RN-CUR-11, CP-CUR-19).

### 4.5 Reproductor de lecciones (HU-T05)

Video con velocidades 0.75× a 2×, subtítulos y transcripción; PDF y presentaciones; SCORM. Barra lateral con el temario, «Marcar como completada» (solo en lecciones de tipo enlace; en las demás la lección se completa sola, decisión #18), anterior y siguiente, materiales y notas personales ancladas a un minuto del video.

**Criterios:** el video se completa al 90 %, la presentación al mostrar la última diapositiva y el enlace al abrirlo (RN-PRO-02, decisión #18); no se puede adelantar más allá de lo visto la primera vez (RN-PRO-04); el avance se guarda cada 10 segundos y funciona offline (RN-PRO-06).

**Detalles (decisiones #162 y #178):**

- **Sin conexión:** si se corta la señal con la lección abierta, el avance queda en el navegador y se envía al volver la conexión; gana el valor mayor (RN-PRO-06). Se avisa «Sin conexión: guardaremos tu avance cuando vuelva la señal.» y, con conexión, «Avance guardado». La descarga de lecciones es de HU-T13 (decisión #162).
- **Presentaciones:** una en PDF se muestra diapositiva por diapositiva y se completa en la última; una PPTX o PPT se ofrece para descargar y se completa al descargarla.
- **Enlace:** abrirlo deja la lección en curso y habilita «Marcar como completada», que la completa.
- **SCORM:** completan la lección `completed` o `passed`; `failed` e `incomplete` no, y una lección completada no vuelve atrás.
- **Vista previa:** el supervisor, el admin de empresa y el superadmin ven la lección sin guardar avance ni notas.
- **Historial de preguntas** (P-178 #433, P-182 #450, T-84 #439): junto a «📝 Mis notas», la pestaña «📋 Historial» muestra las preguntas propias sobre el curso en sus comunidades, la más reciente primero, con la comunidad, cuándo y «N respuestas»; cada una abre su publicación. Se pide al abrir la pestaña (CP-COM-23).
- **Notas:** el trabajador borra sus notas; la de otra persona no la encuentra (404).
- **Matrícula cerrada:** la lección responde 404, como si no estuviera matriculado; una matrícula aprobada, vencida o desaprobada sí repasa sus lecciones.
- **Adelantar el video:** la primera vez se avisa «Puedes adelantar solo hasta donde ya viste. Después de completarla, podrás ir a cualquier punto.».

### 4.6 Evaluación final (HU-T06)

Se habilita con avance 100 % (RN-PRO-05). Cada intento sortea N preguntas del banco del curso y baraja el orden, sin repetir las que el trabajador ya vio en sus intentos anteriores mientras el banco alcance (RN-EVA-02, P-188). La **nota final del curso es la de la evaluación final**, de 0 a 20; aprueba con la nota mínima guardada en su matrícula, 14 por defecto (RN-EVA-03, RN-EVA-04, decisión #21). Tres intentos con 24 horas de espera; un intento anulado no cuenta (RN-EVA-05, decisión #22). Al aprobar se emite el certificado y aparece **«Responder encuesta del curso (1 min)»** junto a «Ver mi certificado».

**Por etapa (decisión #156):** en la etapa 1, la pantalla de resultado muestra la nota, «Aprobado» o «Desaprobado», la retroalimentación si la evaluación muestra las respuestas (RN-EVA-09), «Nuevo intento (N restantes)» cuando corresponde y «Volver al curso»; la matrícula pasa a aprobado y guarda su nota final. «Ver mi certificado» llega en la etapa 2 (HU-T08) y «Responder encuesta del curso (1 min)», en la etapa 3 (HU-T07). En la etapa 2 el certificado se emite en la misma transacción que aprueba la matrícula; la campana muestra «Ya tienes tu certificado de {curso}» y no se envía correo (P-103, #201).

**Detalles (decisiones #159 y #182):** un intento abierto se retoma en otro dispositivo con las mismas preguntas, en el mismo orden y con las respuestas guardadas. El servidor mide el tiempo: el intento vence con el tiempo límite o a las 24 horas sin límite, acepta el envío hasta 30 segundos después y, vencido, se cierra como expirado y se califica con lo respondido (al consultarlo o con un job cada 15 minutos). El intento guarda una copia completa de las preguntas sorteadas, así editar el banco no cambia lo rendido (RN-BAN-06). Los mensajes de cada rechazo están en RN-EVA-02, RN-EVA-05 y RN-EVA-07.

**Repaso después de aprobar (T-160 #601, aprobado por NOVIT el 25/12/2026; RN-RPS-01 a RN-RPS-07):** unas pocas preguntas del banco del curso, días después de aprobar, para que lo aprendido no se olvide. Aparece en Inicio («¿Te acuerdas?»), en la campana y, si está configurado, por correo.

- El trabajador responde una pregunta a la vez y ve al momento si acertó, la explicación y, si falló, el enlace a la lectura. No tiene que repetir nada y no cambia su nota, su certificado ni sus puntos.
- La aseguradora define la configuración general y cada empresa puede ajustar la suya: activado, días (7, 30 y 90 al inicio), preguntas (3), cursos (todos), plazo (7 días) y aviso por correo.
- El supervisor y los administradores ven cuántos respondieron y las preguntas que más se fallan, para reforzarlas en la charla.

**Práctica en el puesto (T-170 #621, aprobada por NOVIT el 26/12/2026; RN-PRA-01 a RN-PRA-10):** después de aprobar, el supervisor ve al trabajador hacer la tarea y lo registra desde su celular, en dos o tres minutos. Empieza con Bloqueo y etiquetado, con los seis pasos que enseña el curso.

- **Prácticas** (menú del supervisor y del admin de empresa): lista de trabajadores con lo que falta primero. Al elegir a uno, marca cada paso «Lo hizo bien» o «A reforzar». Con todos bien, queda «Demostrada»; si no, «Por reforzar», con una nota opcional, y se repite a los 7 días. Si falla un paso crítico, la pantalla pide detener la tarea.
- El supervisor registra solo en sus sedes y nadie registra la suya: la de un supervisor la registra el admin de empresa. Lo registrado no se edita ni se borra; si hay un error, se registra otra.
- El trabajador ve en Inicio y en Mi perfil su estado, qué debe mejorar, la próxima fecha y el enlace a la lección. Tiene 30 días desde que aprueba; después sigue pendiente, «Fuera de plazo», sin bloquear nada.
- Los resultados muestran por curso y por sede cuántas están demostradas, por reforzar y pendientes, y el paso que más se refuerza, para la charla. El admin de aseguradora y el superadmin los ven en la consola.
- La aseguradora define la configuración general y cada empresa puede ajustar la suya, como en el repaso. Los lunes sale un aviso con lo que falta.
- No cambia la nota, el certificado ni los puntos, y no autoriza a operar equipos: la pantalla lo dice siempre. Quedan para después los otros 11 cursos y el registro sin señal.

### 4.7 Encuesta de satisfacción (HU-T07)

Llega por correo o WhatsApp con un **enlace personal que no pide contraseña** y vence en 15 días; también aparece dentro de la plataforma al aprobar y como aviso en Certificados. Preguntas con estrellas, caritas o escala 0–10 y un comentario final. Es **privada**: solo la ven el admin de su empresa y NOVIT (RN-ENC-06, RN-ENC-11). Al terminar ofrece, opcionalmente, publicar una reseña pública.

**Detalle aprobado (P-114, #213):** dentro de la plataforma se responde con `GET /me/encuestas/pendientes` y `GET · POST /me/encuestas/{envio_id}`, con las mismas validaciones del enlace y canal_respuesta = plataforma; lo ajeno responde 404. Aparece como «Responder encuesta del curso (1 min)» al aprobar y como aviso en Mis certificados mientras el envío esté pendiente. Si responde antes de que salga el correo o el WhatsApp, ya no se envía, ni el recordatorio. El enlace guarda solo el SHA-256 de su token: un enlace perdido no se reconstruye y se responde dentro de la plataforma.

### 4.8 Certificados (HU-T08)

Lista con estado (vigente, por vencer, vencido), descarga en PDF y código QR de verificación pública. Vigencia de 1 año; al faltar los días de alerta de la empresa (30 por defecto) se crea la matrícula de recertificación (RN-CER-02 a RN-CER-05, decisión #26). Código FS-<CURSO>-<AÑO>-<8 caracteres aleatorios> (RN-CER-03, decisión #27).

**Detalle aprobado (P-103 #201, P-97 #195):** Mis certificados lista estado (vigente, por vencer, vencido o revocado), código, curso, emisión y vencimiento, con «Descargar PDF» y «Copiar enlace de verificación»; no se construyen «Enviar por WhatsApp» ni «Compartir en LinkedIn» del prototipo. Un revocado se ve «Revocado» y sin descarga. En Inicio, el bloque «Certificados por vencer» trae «Recertificar», que abre la matrícula de recertificación. El aviso de por vencer sale desde las 07:00: «Tu certificado de {curso} vence el {fecha}. Ya puedes hacer la recertificación.». Las matrículas aprobadas antes de la etapa 2 reciben su certificado con una tarea única, sin avisos.

### 4.9 Comunidades (HU-T09)

Comunidades por tema o sede. Tipos de publicación: pregunta (con mejor respuesta y «resuelta»), anuncio con confirmación de lectura, encuesta rápida, evento con «Asistiré» y cupos, y práctica con foto. Pestañas Todo, Preguntas, Sin responder, Anuncios y Eventos; reportar contenido; ranking de colaboradores (RN-COM-01 a RN-COM-10). El admin de la empresa crea las comunidades, asigna miembros y nombra moderadores; el supervisor modera en su sede (decisión #44) y el trabajador nombrado moderador, en las comunidades que modera, nunca su propio contenido (decisión #113). Una comunidad archivada desaparece para trabajadores y supervisores, su contenido queda solo de lectura para el admin y se puede reactivar (decisión #112). El resumen de la comunidad muestra su nombre, descripción, miembros y «Moderan: …» con los moderadores que nombró el admin (P-178 #433, P-182 #450, CP-COM-24).

**Detalle aprobado (P-132, #253):** la foto de una práctica se sube con `POST /comunidades/{id}/imagenes` (JPG o PNG de hasta 5 MB, con URL firmada). El autor elimina lo suyo y el admin y los moderadores, lo de su alcance, sin quitar puntos. Los comentarios también se ocultan con 3 reportes; un reporte por persona y contenido, sin reportar lo propio; «Revisado» lo deja oculto y su autor ve «Oculto por moderación». El supervisor modera solo las comunidades de tipo sede de su sede; cuentan las sedes de sus roles y las ve y modera aunque no sea miembro (P-158, #322). Son miembros solo los usuarios activos o bloqueados: en una de sede, los de esa sede; en una de curso, quienes tienen una matrícula no cerrada; `abierta` solo vale para las de tema; el admin no es miembro, pero administra y publica en todas. «Asistiré» se retira hasta la fecha del evento. El % de lectura no cuenta al autor y lo ven el admin, el autor y los moderadores. El ranking es por empresa, con los 10 que más puntos de comunidad sumaron en 30 días (`GET /comunidades/ranking`). Avisos solo en la campana: anuncio con confirmación a los miembros y respuesta o pregunta resuelta a su autor.

**Pantalla del trabajador más compacta (T-107 #511, pedido de NOVIT del 22/12/2026):** el formulario para publicar se abre al elegir un tipo; cada publicación muestra la mejor respuesta o la última, y las demás al abrir la conversación; «Reportar» y «Eliminar» de la publicación están en «Más opciones»; la cola de moderación es una línea con su número y solo aparece si hay reportes pendientes; el resumen lateral no muestra bloques vacíos y el ranking enseña los 3 primeros y la posición propia, con «Ver los N». No cambian permisos ni reglas. **Color (T-109 #515):** los tres primeros del ranking van en un podio de oro, plata y bronce, cada persona tiene un color fijo en sus iniciales y cada tipo de publicación el suyo; el azul queda para la marca y las acciones (RN-ORG-07).

**Detalle aprobado (P-166, #351):** mensajes de RN-COM-01, RN-COM-04, RN-COM-05, RN-COM-07, RN-COM-08 y RN-COM-09. «Revisado» o «descartado» resuelven todos los reportes abiertos de un contenido (`PATCH /reportes-contenido`). Las pestañas son las de este documento, no las 7 del prototipo, y «Sin responder» son las preguntas sin mejor respuesta. El ranking muestra nombre, sede y puntos de los últimos 30 días con la nota «Puntos de comunidad de los últimos 30 días en tu empresa: +15 por publicar o responder, hasta 5 aportes al día.». Los +15 los suma cualquier autor con puntos, también el supervisor y el moderador, pero no el admin de empresa. Un anuncio pide confirmación de lectura por defecto y su autor no ve «Confirmar lectura»; la foto se permite en preguntas y prácticas. Las pantallas del admin para crear, archivar, asignar miembros y moderadores y la cola de moderación del portal de gestión se construyen en la etapa 4 con T-50 (#361).

### 4.10 Logros y mi rendimiento (HU-T10)

Insignias, puntos y racha; gráfico de avance personal y notas por curso.

**Detalle aprobado (P-133 #254, P-134 #255):** puntos, racha, niveles e insignias según RN-LOG-01 a RN-LOG-08: +50 por lección (una vez por lección y matrícula), +200 por curso aprobado, +15 por publicación o comentario (hasta 5 al día) y +100 por semana de racha desde la segunda; niveles N1 «Aprendiz» a N6 «Referente SST»; 9 insignias que se otorgan una sola vez; «Colaborador destacado» (top 10 de su empresa con al menos 1 punto de comunidad) y «Al día» (al menos un curso obligatorio y todos cumplidos) se revisan cada día a las 00:30 y «Al día» también al emitirse un certificado (P-159, #323). Un proceso único da, sin avisos, los puntos y las insignias de lo hecho antes de la etapa 4. «Logros» (`GET /me/logros`) y «Mi rendimiento» (`GET /me/rendimiento`) muestran solo lo propio. Mi rendimiento trae avance general, promedio de notas, horas del año, certificados vigentes y por vencer, las últimas 5 notas, notas por curso y horas de los últimos 6 meses; no se construyen competencias, radar, comparaciones con la planta, puntualidad ni variaciones mensuales del prototipo.

**Detalle aprobado (P-164, #346):** la evolución de notas usa las 5 notas finales más recientes de todo el historial, con la fecha del envío del intento que dio la nota final; el promedio y las horas son del año. El job de las 00:30 revisa «Al día» y «Colaborador destacado» solo para trabajadores activos de empresas activas. «Ruta completa» pide todos los cursos vigentes de una ruta activa asignada, aprobados o vencidos; «A la primera», aprobar la evaluación final en el intento 1; «Mentor», comentar en preguntas de otras personas, una vez por publicación. Los avisos dicen «Obtuviste la insignia «Primer certificado».» y «Subiste al nivel 4 · Prevencionista.», con enlace a Logros, solo en la campana. El proceso retroactivo corre una sola vez en la primera corrida del job de las 00:30 después del despliegue y deja la marca `logros.retroactivo` en la auditoría.

### 4.11 Rutas (HU-T11)

Rutas asignadas a su puesto con sus cursos en orden y avance de cada uno. Muestra solo las rutas activas; un curso con prerrequisito aparece con candado y «Primero aprueba {curso}.» hasta aprobar el previo (P-109 #208, P-111 #210). Sin rutas: «Todavía no tienes rutas asignadas.» con el enlace a Mis cursos (CP-RUT-13).

### 4.12 Perfil y preferencias (HU-T12)

Datos personales, contraseña y consentimiento para recibir WhatsApp (RN-NOT-05). La interfaz queda solo en español y el selector de idioma se oculta mientras haya un solo idioma; se aceptan subtítulos en quechua (decisión #47).

**Mi perfil con portada (NOVIT, 22/12/2026; T-111 #518):** portada con foto, nivel del trabajador y su avance alrededor de la foto de la persona, los puntos, cursos y certificados en color con su detalle, hasta 6 insignias (primero las obtenidas) con acceso a Logros, y Contacto y Avisos y seguridad en filas; el celular se edita con «Cambiar celular». El nivel, las cifras y las insignias son solo del rol trabajador. No cambian permisos ni reglas.

**Detalle aprobado (P-135, #256):** «Perfil › Mis datos» muestra nombres, apellidos, documento, empresa, sede, área y puesto sin editar; la persona cambia solo su correo, que se confirma con un código de 6 dígitos al correo nuevo (hasta 3 pedidos por hora; al confirmarlo queda como correo verificado, P-155 #319), y su celular, que retira el consentimiento de WhatsApp. «Cambiar contraseña» aparece en las cuentas con contraseña y «Cambiar PIN» (`POST /me/pin`) en las cuentas con PIN. «Mi perfil» va también en el portal del admin (supervisor y admin de empresa) y en la consola (admin de aseguradora y superadmin), con Mis datos y Contraseña; «Notificaciones», para quienes pueden recibir WhatsApp, incluido el admin de aseguradora. El 2FA sigue por correo y el superadmin con la app autenticadora. Quedan fuera el perfil público, LinkedIn y los interruptores por tipo de aviso (la foto se agregó con P-185, #464).

**Detalle aprobado (P-185, #464; T-89 #465):** cabecera de Mi perfil con el color de la marca, la foto (o las iniciales), el nombre, el puesto, la sede y la empresa. En escritorio, dos columnas: «Mis datos» (sin editar) a la izquierda; «Contacto» (correo y celular), «Notificaciones» y «Seguridad» a la derecha; el celular se edita en Contacto y en Notificaciones solo se muestra. Para el trabajador, sus puntos, cursos y certificados vigentes son botones que abren una ventana con su detalle, sin llamadas nuevas a la API: los puntos con su nivel, lo que falta para el siguiente y los movimientos, con enlace a Logros; los cursos por estado y cada uno con su estado, fecha límite y avance, con enlace a Mis cursos; los certificados vigentes y por vencer con su código, vencimiento y días que quedan, con enlace a Mis certificados. Foto de perfil: «Subir foto» (o «Cambiar foto») elige un JPG o PNG de hasta 5 MB, el navegador lo recorta en cuadrado al centro (hasta 512 × 512, JPG), muestra la vista previa y se confirma con «Guardar foto» (`POST /me/foto`); «Quitar foto» la borra (`DELETE /me/foto`). Otro tipo o más de 5 MB: 422 `VALIDACION` «La foto debe ser JPG o PNG de hasta 5 MB.». El cambio queda en la auditoría como `usuario.editar_perfil`.

**Detalle aprobado (P-165, #348):** RN-USR-03 no cambia: el correo repetido responde 409 entre cuentas con contraseña de la misma empresa, y CP-USR-19 lo prueba así (opción a). El aviso «Cambiaste el correo de tu cuenta» al correo anterior espera a las 07:00 de noche; el código al correo nuevo sale de inmediato. Los pedidos de `cambio_correo` se borran a los 7 días en la depuración diaria de las 03:00. Textos: «El PIN actual no es correcto.», «Tu cuenta ingresa con contraseña. Usa «Cambiar contraseña».» y, para un código vencido, usado o con 3 errores, «Código incorrecto. Revisa tu correo (también Spam).» con «Pedir otro código». Pedir el mismo correo que ya se tiene no envía nada, y el celular no se puede dejar vacío.

### 4.13 Móvil y modo offline (HU-T13)

PWA instalable (en iPhone y iPad, Ingresar y Mi perfil muestran los pasos de Safari mientras no esté instalada: T-140, #571); lecciones descargables para obra o mina sin señal; el avance se sincroniza al reconectar (RN-PRO-06, RN-PRO-07). En el celular, el menú inferior lleva Inicio, Cursos, Catálogo, Certificados y «Más», que abre Comunidades, Logros, Rutas, Mi rendimiento y Perfil (renovación visual aprobada por NOVIT el 20/12/2026, T-92 #470). La descarga de lecciones con `permite_offline`, su vencimiento a los 30 días y CP-PRO-04 son de esta historia (etapa 3); HU-T05 solo guarda el avance en el navegador cuando se corta la señal con la lección abierta (decisión #162). Todas las pantallas del trabajador funcionan en 360 px de ancho.

**Detalle aprobado (P-118, #217):** «⬇ Descargar para ver offline» baja por curso las lecciones con `permite_offline` (video en MP4 de calidad media, PDF, presentación y texto; SCORM y enlace no), con el tamaño antes de confirmar y «3 de 5 lecciones disponibles sin conexión» si faltan algunas. El botón está en el detalle del curso, junto a «Continuar curso», y solo para quien tiene matrícula del curso; las tarjetas de Mis cursos ya no lo llevan y conservan «⬇ Descargar obligatorios» (decisión de NOVIT del 20/12/2026, T-90 #466). Sin conexión no funcionan la evaluación, las reseñas, las notas ni la autoactivación («Necesitas conexión»). La descarga se borra a los 30 días, al pasar la matrícula a vencido o cerrado y al cerrar sesión; no se comparte entre usuarios del mismo celular.

**Descargar obligatorios (P-178 #433, punto 10; T-85 #440):** «⬇ Descargar obligatorios», en Mis cursos, baja en secuencia los cursos obligatorios que aún no están en el celular, con la misma descarga por curso, y muestra antes el tamaño total (RN-PRO-07).

### 4.14 Autoactivación por DNI (HU-T14)

Como trabajador que llegó en la planilla SCTR, quiero activar mi cuenta solo con mi DNI desde el celular, para empezar mis cursos sin que mi empresa cargue mis datos. La empresa no registra correos ni celulares: así la venta del SCTR no se detiene.

El trabajador llega por el QR impreso en la constancia SCTR, el afiche de la obra o el enlace que su empresa comparte con su equipo (`escuela.fesegurosperu.com/andina`). Pantalla móvil en 5 pasos con barra de avance:

1. **DNI.** Selector de tipo de documento (DNI por defecto, CE o pasaporte, decisión #39). Se busca solo en la planilla vigente de la empresa del enlace y entre los aprobados por solicitud (RN-ACT-03, decisión #36).
2. **¿Eres tú?** Muestra solo primer nombre e iniciales («JUAN A. Q. M.»). «No soy yo» detiene el proceso y alerta a la empresa (RN-ACT-04).
3. **Segundo apellido.** Lo escribe sin que se le muestre; sin importar tildes ni mayúsculas. 3 errores bloquean 30 minutos (RN-ACT-04).
4. **Correo propio y código.** Código de 6 dígitos enviado por correo, vence en 10 minutos; la pantalla recuerda revisar Spam. Un correo sirve para máximo 2 cuentas en total, contando las que ingresan con contraseña (decisión #117). La activación no usa WhatsApp ni SMS, por costo (RN-ACT-05, RN-ACT-06).
5. **PIN de 6 dígitos.** No trivial ni parte del DNI. Al crearlo, entra directo a su primer curso y desde ahí ingresa con DNI + PIN (RN-ACT-07, RN-ACT-08).

Casos alternos:

- **DNI ya activo:** indica que ingrese con DNI + PIN y ofrece «Olvidé mi PIN» (código al correo verificado).
- **DNI fuera de planilla:** formulario «Pedir acceso» con nombres y apellidos, cargo, sede (decisión #58) y correo verificado. Si la aprueban, recibe un enlace personal de 7 días para crear su PIN (decisión #36). La solicitud llega al admin de la empresa (RN-ACT-09).
- **Aprobado por solicitud:** la búsqueda lo reconoce y ofrece «Reenviar enlace a mi correo», hasta 3 veces por hora; cada reenvío anula el enlace anterior y el nuevo, de 7 días, lleva directo a crear el PIN (RN-ACT-03, RN-ACT-10, decisión #111).
- **Sin correo propio:** la pantalla le sugiere crear uno gratis (Gmail u Outlook) o pedir a su supervisor el modo charla (5.14).

Criterios de aceptación: nada del nombre completo se muestra antes de verificar; el apellido no se revela ni se insinúa; activación completa en menos de un minuto en un celular de gama media; queda registrado el canal de origen (constancia, enlace de la empresa o afiche) y la aceptación de privacidad (Ley 29733). Prototipo: «Activación por DNI» (CP-ACT-03 a CP-ACT-10).

**Detalle aprobado (P-123 #222, P-124 #224):** la aceptación de privacidad se guarda en `usuario.privacidad_aceptada_en` y `privacidad_version` (sin aceptarla: «Debes aceptar la política de privacidad para continuar.»); mientras NOVIT entrega el texto se usa uno marcado «[BORRADOR]». Canal de origen: `o=qr_constancia`, `enlace_empresa` o `afiche`; sin `o=`, directo. El primer curso es el curso base si no está aprobado; si no, la matrícula abierta con la fecha límite más próxima; si no hay, Inicio. «Olvidé mi PIN» envía un código de 6 dígitos al correo con las reglas de RN-ACT-06, desbloquea la cuenta y cierra las demás sesiones; nunca por WhatsApp. El correo de la solicitud de acceso se verifica antes de crearla (`verificacion_correo`), y el límite de 2 cuentas se revisa al pedir el código y al aprobar.

## 5. Portal del admin corporativo

Menú: Tablero, Usuarios, Cursos, Contenido SCORM, Banco de preguntas, Calificaciones, Rutas, Automatizaciones, Certificados, Reportes, Encuestas, Comunidades, Integraciones y Personalización. «Leads» no está en este menú: los leads se ven en la consola (decisión #120). El menú lateral muestra el logo de FeSeguros, «Escuela de Prevención» y el nombre de la empresa. Desde la renovación visual aprobada por NOVIT el 20/12/2026 (T-92, #470), el menú lateral agrupa estas opciones en Resumen (Tablero, Activación), Personas (Usuarios, Comunidades), Formación (Cursos, Contenido SCORM, Banco de preguntas, Calificaciones, Rutas), Seguimiento (Automatizaciones, Certificados, Reportes, Encuestas) y Empresa (Integraciones, Personalización); cada persona ve solo las que su rol permite, y un grupo sin opciones no aparece.

### 5.1 Tablero (HU-A01)

Indicadores de cumplimiento, trabajadores al día, vencidos y por vencer, avance por sede y cursos críticos, con las fórmulas de RN-REP-04 (`GET /tablero`, decisión #30). Botón **⬇ PDF** que abre el reporte de avance. Muestra solo los indicadores de RN-REP-04, sin los extras del prototipo, salvo los de uso que NOVIT pidió después (abajo); «de N activos» cuenta a los usuarios no dados de baja (P-127, #228). En la etapa 2 lo usan el admin de empresa y, con su sede, el supervisor; el admin de aseguradora y el superadmin usan la API con `empresa_id` opcional hasta la consola de clientes (P-99, #197).

**Usuarios y métricas (T-169 #617, pedido de NOVIT del 26/12/2026):** antes del cumplimiento, el Tablero muestra «Usuarios de la plataforma»: usuarios activos, los que entraron en 30 días (y en 7), los que faltan activar su cuenta y los cursos aprobados del mes. Cada cifra abre una ventana con su detalle por empresa (en la consola, con enlace a su Tablero) o por sede. «Trabajadores al día» dice «de N con cursos obligatorios», porque solo cuenta a los que tienen alguno asignado. Los 100 usuarios de muestra se cargan con `semilla:usuarios-muestra`, solo en local y en pruebas: no tienen correo ni clave.

### 5.2 Usuarios, sedes y puestos (HU-A02)

Alta individual con documento, nombres, puesto, sede, celular y correo (opcional para operarios, obligatorio para jefatura y gerencia: RN-USR-03). Importación masiva por Excel (.xlsx con la plantilla oficial, decisión #11) con errores por fila (RN-USR-07). Desactivar conserva el historial y cierra sin nota las matrículas abiertas; al reactivar se crean matrículas nuevas (RN-USR-06, decisión #10). El correo es único dentro de cada empresa para las cuentas que ingresan con correo y contraseña; la misma persona puede usarlo en su cuenta de otra empresa (RN-USR-03, decisiones #5 y #116). Un correo puede estar como máximo en 2 cuentas en total, con contraseña o con PIN: si ya está en 2, el alta se rechaza con «Este correo ya está en 2 cuentas. Usa otro correo.» (RN-ACT-05, decisiones #110 y #117). La invitación vence en 7 días y se puede reenviar una vez por hora; reenviarla o copiar el enlace anula el anterior (RN-USR-05, decisión #115). También se reenvía al admin de empresa activo que solo tiene PIN, para que defina su contraseña y entre al portal admin (P-168, #368). La empresa siempre conserva al menos un admin activo: quitar o desactivar al último se rechaza con «La empresa debe tener al menos un admin activo. Nombra a otro admin antes de quitar este.»; si la baja llega de Emifast, se aplica y se avisa al admin de aseguradora y a NOVIT (RN-USR-09, decisión #109). Los trabajadores que llegan desde Emifast muestran su origen. Los mensajes que faltaban, la eliminación de sedes (baja lógica), áreas y puestos, el enlace de invitación, «Copiar enlace» y el resultado de la importación siguen la decisión #136 (RN-ORG-04, RN-ORG-05, RN-USR-01 a RN-USR-08); en esta versión no se reactiva manualmente a un usuario inactivo (decisión #136).

**Avance y «Ver perfil» (P-178 #433, punto 5; P-184 #456; T-81 #436):** la lista muestra en «Avance» el promedio del avance de los cursos de cada usuario, o «—» si no tiene. «Ver perfil» abre `/admin/usuarios/{id}`, solo lectura: sus datos y sus cursos con estado, avance, nota, fecha límite y vencimiento, los mismos de Calificaciones (RN-CER-07). El supervisor ve los de su sede; fuera del alcance responde 404 (RN-SEG-08).

**«Editar» (T-138 #569):** en cada fila de la lista, quien tiene `usuario.gestionar` abre `/admin/usuarios/{id}/editar` y edita los datos, la sede, el área, el puesto y los roles de empresa (trabajador, supervisor y admin de empresa) con `PATCH /usuarios/{id}`. El supervisor exige una sede y correo verificado, y se le puede habilitar «Aprueba solicitudes de acceso de su sede» (RN-ACT-10). El documento no se cambia, nadie cambia su propio rol (RN-USR-08) y la empresa conserva un admin activo (RN-USR-09). «Ver perfil» sigue siendo de solo lectura.

**Editar la estructura (T-141 #573):** en «Sedes, áreas y puestos», cada fila tiene «Editar»: la sede cambia nombre, región y dirección; el área, su nombre; el puesto, su nombre, nivel y alto riesgo (RN-ORG-04).

### 5.3 Cursos, editor y SCORM (HU-A03)

Editor por módulos y lecciones. Cada lección tiene un contenido principal según su tipo (texto, video, PDF, presentación, enlace o SCORM) y materiales de apoyo (imágenes, archivos y PDF); la evaluación final y la encuesta se configuran por curso (RN-CUR-09, decisión #17). Cada curso lleva un código de 2 a 6 caracteres (RN-CUR-08, decisión #15). Publicar exige portada, descripción, una lección y la evaluación final configurada; si falta algo, se lista (RN-CUR-02). Carga de paquetes SCORM 1.2 y 2004; su puntaje interno no cuenta (RN-CUR-10, decisión #19).

- **Ciclo de vida (decisión #157):** borrador → publicado → archivado, y un archivado se puede volver a publicar (vuelve a validar los requisitos); no vuelve a borrador. «Eliminar» hace borrado lógico y solo se permite en borrador o sin matrículas activas; si no, se archiva. Máquina de estados en «Máquinas de estado».
- **Versiones (decisión #158):** en un curso publicado, cada guardado que cambia el contenido de una lección crea la versión siguiente en ese momento; cambiar el título, la descripción, la portada o los materiales no la crea. Antes de guardar, el editor avisa: «Este curso está publicado. Guardar crea la versión N+1 y los trabajadores en curso deberán ver de nuevo las lecciones que cambien.». Una lección con avance de quien ya terminó o con notas no se elimina (decisión #171).
- **Lista y editor (decisión #171):** la lista muestra CURSO, CATEGORÍA, MATRICULADOS (matrículas del curso en la empresa del admin), FINALIZACIÓN (porcentaje de esas matrículas aprobadas; «—» sin matrículas) y ESTADO, con búsqueda y filtro por estado; el admin ve también los cursos del catálogo general publicados o archivados, solo de lectura. El editor muestra lo que falta para publicar y el estado y el motivo de cada paquete SCORM. Límites: imágenes 5 MB, materiales de apoyo 50 MB; el código del curso no se libera al archivarlo o eliminarlo.
- **Subtítulos (decisión #159):** un archivo .vtt por idioma y video, con transcripción opcional. En todos los cursos el video abre con los subtítulos en español; quien los desactiva o elige otro idioma conserva su elección en ese navegador (T-165).
- **Estándar de los videos (NOVIT, 25/12/2026, T-153 #589 y T-154 #590):** en todos los cursos, los actuales y los que vengan, la lección de video abre con una portada, un botón grande para verlo y su duración, y los subtítulos se leen sobre el video. Los videos de NOVIT traen además su imagen de portada, subtítulos en español y preguntas; en los que suben las empresas, la portada es el primer cuadro del video.
- **Estándar de los ejercicios (T-154 #590):** lo que el trabajador acierta va en verde y numerado, con su explicación; el rojo se reserva para una decisión equivocada.
- **Tres ejercicios por curso (T-155 #592):** los 30 cursos, y los que vengan, llevan «Encuentra el peligro» (4 peligros y 2 cosas que están bien) después de la lectura de la Parte 1, «Ordena los pasos» (5 o 6 pasos) después de la lectura de la parte que lo enseña y «Decide y mira» (2 decisiones de 3 opciones, con su consecuencia dibujada) al final de la Parte 2. Cada curso es una carpeta `apps/web/public/ejercicios/<código>/` con `ejercicio.json` y sus dibujos; la prueba `ejercicios-datos.test.ts` exige el formato completo.
- **Preguntas sin pistas y videos propios (T-158 #597, aprobado por NOVIT el 25/12/2026):** en los casos prácticos y en las preguntas de los videos de los 30 cursos, y de los que vengan, el largo de la opción no delata la respuesta, y ningún video se repite entre cursos. La prueba `estandar-preguntas.test.ts` lo exige. RISST, INC y TCAL tienen su propio video en la Parte 2. `pnpm --filter @novit/db semilla:revision` actualiza una base ya cargada: respeta lo que NOVIT editó y deja pendiente la lección cambiada solo en las matrículas abiertas (RN-CUR-05).
- **Cursos nuevos (T-156 #593, aprobados por NOVIT el 25/12/2026):** «Manos seguras: herramientas y máquinas» (MANOS), «Orden, limpieza y caídas al mismo nivel» (ORDEN), «Sol y calor: radiación UV e hidratación» (SOL, D.S. 003-2026-SA) y «Reporta e investiga incidentes» (INCID). Siguen el estándar de los demás: 2 partes con video con preguntas y subtítulos, lectura y caso práctico; tres ejercicios; guía de charla y banco de 60 preguntas. Se agregan a una base ya cargada con `pnpm --filter @novit/db semilla:nuevos` (con `-- --simular` no guarda nada), publicados y sin asignar. Son de muestra (decisión #24) hasta que los valide un especialista (#386).
- **Cursos de gestión y cumplimiento (T-164 #609, aprobados por NOVIT el 25/12/2026):** «IPERC y ATS en campo» (IPERC), «Estrés, carga de trabajo y salud mental» (ESTRES), «Prevención del hostigamiento sexual» (HOSTIG) y «Comité, supervisor de SST e inspecciones» (COMITE). Siguen el mismo estándar y se agregan con el mismo comando. ESTRES y HOSTIG necesitan la validación de un especialista antes del uso real (#386): no reemplazan la atención de salud ni la asesoría legal.
- **Cursos de liderazgo y alto riesgo, y rutas (T-166 #613, aprobados por NOVIT el 26/12/2026):** «Liderazgo y conducta segura» (LIDER), «Izaje de cargas y señalero» (IZAJE), «Excavaciones y zanjas» (EXCAV) y «Montacargas y peatones en planta» (MONTAC), con el mismo estándar; con ellos son 30 cursos. IZAJE, EXCAV y MONTAC enseñan a reconocer y prevenir y dicen que no habilitan a operar: eso exige práctica presencial y autorización de la empresa. Un especialista los valida antes del uso real (#386). Cuatro rutas nuevas reúnen los doce cursos nuevos: «Trabajo seguro todos los días» (ORDEN, MANOS, SOL, INCID), «Tareas de alto riesgo» (IPERC, IZAJE, EXCAV, MONTAC), «Bienestar y respeto en el trabajo» (HOSTIG, ESTRES) y «Líderes y comité de SST» (IPERC, COMITE, INCID, LIDER). Se crean activas y sin asignar; las rutas anteriores no cambian.
- **Ficha del curso (P-178 #433, punto 2; T-80 #435):** la tarjeta «Ficha del curso» del editor guarda el instructor y su cargo, «Lo que aprenderás» (un punto por línea, hasta 8), las habilidades (separadas por comas, hasta 10) y el video de presentación. Todo es opcional y no crea versión (RN-CUR-11, CP-CUR-19).
- **Historial de versiones (P-178 #433, punto 12; T-80 #435):** «Historial de versiones», en la cabecera del editor, lista de solo lectura cada versión con su fecha y hora, de la más reciente a la primera, desde la auditoría. No permite volver a una versión anterior (`GET /gestion/cursos/{id}/versiones`, CP-CUR-20).
- **Contenido SCORM (P-161, #339):** la opción «Contenido SCORM» del menú abre `/admin/scorm`, una lista de solo lectura de los paquetes SCORM de las lecciones de los cursos de la empresa, con curso, lección, versión (1.2 o 2004), tamaño, fecha de subida y estado del procesamiento (procesando, listo o con error y su motivo), filtro por curso y paginación de 50. «Abrir en el editor» lleva a la lección en el editor del curso, donde se sube y se reemplaza el paquete; la lista no sube ni reemplaza nada. Mismo permiso `curso.gestionar` (`GET /gestion/scorm`, CP-CUR-18).

### 5.4 Banco de preguntas (HU-A04)

- **Un banco por curso.** A la izquierda, los bancos con número de preguntas y en cuántas evaluaciones se usan; a la derecha, las preguntas del banco elegido con filtros por tipo y dificultad y buscador.
- Al hacer clic, la pregunta muestra sus alternativas con la correcta en verde, la retroalimentación y los botones Editar y Eliminar.
- Aviso del sorteo: «Cada intento sortea 5 de estas 7 preguntas», o alerta si el banco tiene menos preguntas de las que se sortean (RN-BAN-07).
- **«+ Nueva pregunta»**: opción única, opción múltiple o verdadero/falso, con validaciones (RN-BAN-02 a RN-BAN-05).
- **«⬆ Importar desde Excel»** en dos pasos: descargar la plantilla oficial y subir el archivo; vista previa con filas listas, repetidas y con error (con motivo); elegir omitir o reemplazar repetidas; importar solo las válidas y descargar las filas con error (RN-BAN-08 a RN-BAN-11).

**Plantilla .xlsx:** hojas Instrucciones, Preguntas (columnas Tipo, Dificultad, Enunciado, Alternativas A–D, Respuesta correcta con letras y Retroalimentación, con listas desplegables) y Ejemplo (no se importa).

**Detalles (decisiones #159 y #169):** el banco se crea solo al crear el curso, con su título como nombre, y el «+ Nuevo banco» del prototipo no se construye. La pantalla es `/admin/banco-de-preguntas`; la del superadmin para los bancos del catálogo general llega con «Catálogo global» (HU-S02). En Verdadero/Falso las alternativas son siempre «Verdadero» y «Falso». Reemplazar una repetida deja la original en borrado lógico. El motivo de cada fila va en minúscula con la columna al final, como «falta la respuesta correcta (columna H)». Mensajes y límites en RN-BAN-02 a RN-BAN-11.

### 5.5 Evaluación final (HU-A05)

Por curso: banco, cantidad de preguntas a sortear, nota mínima (14; en los cursos del catálogo general el banco y la evaluación son de NOVIT y se aplica la nota mínima de la empresa, decisión #21), intentos (3), espera (24 h), tiempo límite opcional y si se muestran las respuestas al terminar (RN-EVA-01 a RN-EVA-09).

**Detalles (decisiones #153, #176 y #182):** intentos (3) y espera (24 h) son fijos y se muestran sin editar; el tiempo límite queda vacío (sin límite) o de 5 a 180 minutos; «mostrar respuestas» empieza en no; la nota mínima va de 11.0 a 20.0 con un decimal y, si no se indica, toma la de la empresa. La pantalla es el «Editor de evaluación» en `/admin/cursos/{id}/evaluacion`, con el enlace «Configurar evaluación →» desde el banco de preguntas. La configuración se puede cambiar en cualquier estado del curso y no crea versión: un cambio de sorteo vale para los intentos nuevos y uno de nota mínima, para las matrículas nuevas. En los cursos del catálogo general la configura solo el superadmin; su pantalla llega con «Catálogo global» (HU-S02). En **Admin › Cursos › Matriculados** el admin ve el estado, el avance, los intentos y la nota de cada matrícula, habilita un intento extra y anula un intento en curso, siempre con motivo (decisión #182). En un curso publicado, el botón **«Matricular trabajadores»** permite elegir trabajadores de la empresa por sede o puesto, o marcarlos uno a uno, con una fecha límite opcional; se matriculan con origen admin y quien ya tiene el curso abierto o aprobado y vigente se omite con su motivo. La pantalla de matrícula de la etapa 1 es esta; en la etapa 2 Calificaciones (HU-A06) y el Tablero (HU-A01) reutilizan los mismos endpoints, y en la etapa 3 se suma «Asignar cursos» de Usuarios con las rutas (decisión #160).

### 5.6 Calificaciones (HU-A06)

Dashboard de las notas de todos los trabajadores en todos los cursos:

- **Indicadores:** promedio general, % de aprobación, desaprobados que deben volver a rendir, recertificación (vencidos y por vencer) y pendientes.
- **Gráficos:** distribución de notas (0–10, 11–13, 14–16, 17–20), aprobación por curso y por sede. Clic en un curso o sede filtra la pantalla.
- **Filtros:** buscar por nombre o DNI, curso, sede y estado (Todos, Requieren acción, Aprobado, Por vencer, Vencido, Desaprobado, En curso, No iniciado).
- **Dos vistas:** por trabajador (expandible con el detalle de cada curso) y detalle plano.
- **«⬇ Exportar Excel · todas las calificaciones»:** siempre exporta todo, una fila por trabajador y curso, con DNI, trabajador, cargo, sede, curso, obligatorio, avance, nota final, intentos, estado, fecha de evaluación, vence, días para vencer y certificado (RN-CER-08). Con filtros activos aparece además «Exportar solo lo filtrado» (CSV).

**Detalle aprobado (P-96 #194, P-107 #205, P-128 #231):** una sola fila por trabajador y curso; si hay certificados manda el más reciente, aunque exista la recertificación, cuyo avance se ve en la vista por trabajador («Recertificación: {estado} · {avance} %»). Las fórmulas de los indicadores y la distribución (0.0–10.9, 11.0–13.9, 14.0–16.9 y 17.0–20.0) están en RN-CER-07. El CSV tiene las columnas del Excel, separador «;», UTF-8 con BOM y fechas dd/mm/aaaa. Solo quien pidió la exportación la descarga, y vence a las 24 horas. Calificaciones es de lectura y exportación: desde una fila «Desaprobado», «Ver en Matriculados» abre la pestaña donde se habilita el intento extra (#160). El supervisor ve su sede y no exporta.

### 5.7 Rutas de aprendizaje (HU-A07)

Crear rutas con cursos ordenados y prerrequisitos; asignarlas a puesto, área, sede o persona; la asignación matricula automáticamente (RN-RUT-01 a RN-RUT-04). La lista muestra el «Avance» de cada ruta activa: el promedio del avance de «Mis rutas» (P-147 #293) de sus trabajadores activos asignados, o «—» si no tiene ninguno (P-178 #433, punto 3; P-181 #449; T-82 #437).

**Detalle aprobado (P-109 #208, P-110 #209, P-111 #210):** la ruta pasa de borrador a activa y de activa a archivada (y vuelve); solo una activa se asigna y matricula. La asignación matricula a los trabajadores no inactivos que coinciden, también a los pre-matriculados e invitados y a los que lleguen después, sin duplicar; con plazo fija la fecha límite. Quitar una asignación o archivar la ruta no cierra matrículas. El prerrequisito debe ser un curso anterior de la misma ruta y bloquea las lecciones y la evaluación del curso siguiente hasta aprobar el previo.

### 5.8 Automatizaciones (HU-A08)

Reglas «cuando pasa X, enviar Y»: matrícula creada, curso por vencer, certificado por vencer, inactividad, curso desaprobado; con canal y plantilla.

**Detalle aprobado (P-112 #211, P-113 #212):** cada evento tiene su significado y sus días (0 a 90); el destinatario es siempre el trabajador activo de la matrícula o del certificado, y cada automatización envía como máximo un mensaje por matrícula o certificado (`envio_mensaje.automatizacion_id` y `referencia_id`). Un job diario a las 07:00 las evalúa. El admin elige un mensaje del catálogo del evento, no un canal ni un texto propio: el canal lo decide RN-NOT-01 en cada envío. Cada empresa empieza con una automatización por evento, según el catálogo de correos, y sin avisos por lo ocurrido antes (RN-NOT-09, T-135 #562); no se borran, se desactivan.

**Plantillas de correo por rol (T-135 #562, aprobado por NOVIT el 24/12/2026):** 60 correos agrupados por quien los recibe. NOVIT edita el texto; el admin de aseguradora y el admin de empresa activan los suyos y eligen cuándo salen; 12 son de seguridad y acceso y siempre salen. Un correo desactivado deja el aviso en la campana. Al ocurrir el hecho, y una sola vez, salen la bienvenida al activar la cuenta, la ruta asignada (un correo por ruta, no uno por curso), el curso aprobado, la ruta completada, los intentos agotados (al supervisor de la sede y a los admins de la empresa) y la importación terminada o fallida (a quien la subió; T-143 #575). Mientras el modo de pruebas esté encendido, todo correo va solo al buzón de pruebas de NOVIT (RN-NOT-08 a RN-NOT-10). 13 de esos correos son avisos programados (resúmenes, atrasados, certificados, pólizas, bajo cumplimiento, integraciones y correos fallidos): salen solos en el momento configurado, con las cifras del Tablero y solo si hay algo que decir (RN-NOT-12).

**Recordatorio manual (P-178 #433, punto 1; P-180 #443; T-79 #434):** además de las automatizaciones, el admin envía a mano un recordatorio fijo del catálogo, sin texto libre: «Enviar recordatorio» a los usuarios elegidos en Usuarios, «Recordar a todos» (atrasados o vencidos de la lista filtrada) y 💬 por trabajador en Reportes, y «Recordar a los pendientes» (certificados por vencer o vencidos con los filtros) en Certificados. Sale por el canal de RN-NOT-01, solo a usuarios activos con cursos pendientes, nunca a quien no activó su cuenta, y como máximo uno al día por trabajador; queda auditado (RN-NOT-07).

### 5.9 Certificados (HU-A09)

Lista por estado con descarga y reenvío; verificación por código.

**Detalle aprobado (P-98, #196):** `/admin/certificados` con chips por estado y su conteo, «Descargar PDF» y «Reenviar» por fila, y «Verificar un código» que abre `/verificar/{codigo}`; sin los indicadores de cumplimiento del prototipo, que están en el Tablero. Lista con `GET /certificados` y reenvío con `POST /certificados/{id}/reenviar` (máximo 3 por día y certificado). El superadmin revoca con la API en la etapa 2; su pantalla llega con la consola de clientes (HU-S01).

### 5.10 Reportes (HU-A10)

Reporte de avance de capacitación con **⬇ PDF** (abre el documento con marca FeSeguros; se guarda con Imprimir → Guardar como PDF) y **⬇ Excel**. **🗓 Programar envío** semanal o mensual por correo o WhatsApp en PDF, Excel o ambos (RN-REP-01 a RN-REP-03).

**Detalle aprobado (P-100 #198, P-101 #199, P-102 #200):** los indicadores, el periodo y el detalle por trabajador están en RN-REP-04; no lleva «vs mes anterior». «⬇ PDF» abre la vista imprimible `/admin/reportes/avance/imprimir`, que también ve el supervisor con su sede; el PDF en servidor y el Excel (`POST /reportes/avance/excel`, hojas «Indicadores» y «Trabajadores») responden 202. El supervisor no exporta. En la etapa 2 solo se programa el reporte de avance, con un canal: de 1 a 10 correos, o de 1 a 10 celulares de usuarios que aceptaron WhatsApp con la integración conectada; para cambiarlo se elimina y se crea otro.

**«Por curso» y «Certificados y vencimientos» (P-178 #433, punto 4; T-83 #438, con los detalles de P-183 #454):** dos pestañas más en Reportes, también en la consola por empresa y con el mismo alcance del reporte de avance. «Por curso» muestra inscritos, avance (RN-REP-04), aprobación (RN-CER-07) y nota promedio de cada curso. «Certificados y vencimientos» muestra los certificados vigentes, por vencer y vencidos, y los vencimientos por mes a 12 meses. Son solo pantallas: sin exportación ni envío programado.

### 5.11 Encuestas (HU-A11)

- **Dashboard:** NPS, satisfacción, tasa de respuesta, **promedio por categoría de evaluación**, cursos mejor y peor evaluados y comentarios. Botones **⬇ Informe PDF**, **💬 Enviar por WhatsApp** y **👁 Previsualizar**.
- **Configuración → 1. Preguntas:** cada pregunta es una tarjeta que se ve como en la encuesta real. «✏️ Editar» pregunta «¿Qué quieres preguntar?», «¿Cómo responde el trabajador?» (estrellas, caritas o 0 a 10) y la **categoría de evaluación obligatoria** (elegir o crear). Botones ↑ ↓ y 🗑, «+ Agregar pregunta», ideas para agregar con un clic y aviso si hay más de 6 preguntas. A la derecha, vista en el celular del trabajador.
- **Configuración → 2. Cuándo y cómo se envía:** disparadores (al terminar el curso, al aprobar el examen, al emitir el certificado; se envía una sola vez por trabajador y curso), canales (correo, WhatsApp), recordatorio (2, 3, 5 días o ninguno) y vista previa del correo y del WhatsApp.

**Detalle aprobado (P-115 #214, P-116 #215):** toda empresa empieza con una encuesta inicial inactiva (5 categorías, 5 preguntas sugeridas, al aprobar el examen, por correo, recordatorio a los 3 días). Editar una encuesta con respuestas crea una versión nueva y deja la anterior inactiva; los resultados suman todas las versiones. «💬 Enviar por WhatsApp» abre WhatsApp del propio admin con NPS, satisfacción y tasa de respuesta, sin comentarios, nombres ni enlace público.

Reglas: RN-ENC-01 a RN-ENC-12.

**Administrar categorías (T-142 #574):** en la configuración de la encuesta, cada categoría se renombra o se elimina. La que usa una pregunta de cualquier versión no se elimina y la pantalla lo indica (RN-ENC-02, P-115 #214).

### 5.12 Integraciones de la empresa (HU-A12)

Inicio de sesión con Microsoft o Google por dominio (`conexion_sso`, RN-SEG-10). Hay una aplicación de NOVIT por proveedor, con sus claves en variables de entorno; solo se aceptan correos verificados por el proveedor y el dominio se compara exacto (decisión #132). El «sistema de RR.HH. de referencia», la sincronización con RR.HH. o planilla, la API y los webhooks de la empresa y el SSO por SAML 2.0 o LDAP/AD no se construyen en esta versión: la pantalla muestra solo el inicio de sesión con Microsoft y Google, y el personal llega por Emifast, la importación y el alta manual (decisión #131). Las integraciones de plataforma (correo, WhatsApp, Emifast, token) las configura el superadmin (6.4).

### 5.13 Personalización (HU-A13)

Logo de la empresa, nombre visible del portal de la empresa y parámetros: nota mínima, vigencia del certificado y días de alerta (RN-ORG-06, RN-ORG-07). En el menú lateral de los portales de la empresa, la ficha muestra el logo de la empresa (o sus iniciales, si no tiene logo) en un cuadro bajo el logo de FeSeguros, y el nombre de la empresa en negrita sobre «Escuela de Prevención»; en la barra superior del celular, el logo de la empresa va a la derecha del de FeSeguros (P-187, #491).

**Detalle aprobado (P-117, #216):** PNG, JPG o WebP de hasta 1 MB y de 64 a 2,000 px por lado, sin SVG; se entrega con URL firmada de 15 minutos. En los portales de la empresa va en el cuadro de la ficha del menú lateral, bajo el logo de FeSeguros, y a la derecha de este y más pequeño en la barra superior del celular (P-187, #491). También va en la activación por DNI, el afiche, el Kit de arranque, el reporte SUNAFIL y el certificado, con el diseño de RN-CER-01 (P-141, #269). Textos de los parámetros y del nombre del portal según P-141 (#269). Lo cambian el admin de empresa, el admin de aseguradora y el superadmin, con auditoría.

### 5.14 Activación de trabajadores (HU-A14)

Como admin de la empresa, quiero ver quién se activó y ayudar a los que faltan, para llegar al 80 % y obtener el sello «Capacitación SST al día». Menú «Activación», justo debajo de Tablero, con cinco pestañas:

| Pestaña | Qué hace | Reglas |
| --- | --- | --- |
| Resumen | Activados de la planilla («31 de 40», 78 %), barra con la marca del 80 %, estado del sello, embudo pre-matriculados → activados → Inducción aprobada → certificados, canales de origen y botón «Copiar recordatorio» para que la empresa lo comparta con su equipo | RN-ACT-13, RN-ACT-14, RN-ACT-15 |
| Trabajadores | Planilla con buscador por nombre o DNI y filtros: sin activar, en curso, aprobados, charla. Acciones «Reenviar enlace» y «Desbloquear» | RN-ACT-04 |
| Solicitudes de acceso | Personas fuera de planilla que pidieron acceso. «Aprobar» crea al usuario, le avisa por correo y marca la inclusión SCTR pendiente; «Rechazar» le avisa | RN-ACT-09, RN-ACT-10 |
| Modo charla | Curso, DNI de cada asistente y «Cerrar charla y guardar asistencia». Un DNI fuera de planilla se rechaza. No emite certificado. El campo obligatorio «Sede», con solo sus sedes, aparece únicamente si el supervisor tiene más de una (P-154, #316) | RN-ACT-12 |
| Kit de arranque | Mensaje listo para compartir con el equipo (la empresa puede reenviarlo desde su propio WhatsApp, sin costo para la plataforma), QR de la empresa, afiche A4 y constancia SCTR de ejemplo | RN-ACT-16 |

El botón «Reporte SUNAFIL» abre el reporte de cumplimiento con el registro de capacitaciones de la Ley 29783 y el sello si está otorgado; aclara que es un reconocimiento de FeSeguros, no una certificación de SUNAFIL.

**Registro de la charla (P-119, #218):** la charla lleva tipo (inducción, capacitación, entrenamiento o simulacro), tema, capacitador y horas; «Imprimir lista de asistencia» genera la hoja para firmar y, al cerrarla, se puede adjuntar la lista firmada escaneada. No es obligatoria, pero el reporte marca «Sin lista firmada». Una charla abierta se anula con `POST /charlas/{id}/anular` (#225).

Criterios de aceptación: el % se recalcula al guardar una charla o aprobar una solicitud; al cruzar el 80 % el panel muestra el sello en el momento; el admin recibe cada lunes su avance por correo; ninguna notificación automática de la activación sale por WhatsApp (CP-ACT-16); el supervisor ve solo su sede. Prototipo: NOVIT Learning → Admin corporativo → Activación, «Kit de arranque» y «Reporte de cumplimiento SUNAFIL» (CP-ACT-11, CP-ACT-13, CP-ACT-14).

### 5.15 Comunidades (HU-T09, P-166)

La opción «Comunidades» del menú abre `/admin/comunidades` (P-166 #351, punto 11; T-50 #361). La ven quienes tienen `comunidad.moderar` en el portal de administración: el admin de empresa y el supervisor.

- **Pestaña «Comunidades»** (admin de empresa, `comunidad.gestionar`): las comunidades activas o archivadas de la empresa con su tipo («Tema · abierta», «Tema · cerrada», «Sede · {sede}» o «Curso · {curso}»), miembros, preguntas sin responder, el % de lectura del último anuncio con confirmación (RN-COM-06) y su estado. **«+ Nueva comunidad»** pide nombre (hasta 80 caracteres), descripción opcional (hasta 300), tipo y, según el tipo, la sede, un curso publicado o si es abierta; al crearla abre su detalle (RN-COM-09).
- **Detalle** (`/admin/comunidades/{id}`): «Editar» (nombre, descripción y, en las de tema, abierta), «Archivar» con confirmación y «Reactivar» (decisión #112; `activa ⇄ archivada`). Miembros y moderadores: en las cerradas de tema el admin busca a los usuarios de la empresa y los agrega o los quita; en las demás los miembros se arman solos y la pantalla lo explica. «Nombrar moderador» y «Quitar moderador» por miembro (decisiones #44 y #113). Anuncios con su % de lectura, que no cuenta al autor. Una comunidad archivada queda solo de lectura: sin edición ni cambios de miembros.
- **Pestaña «Contenido reportado»**: la cola de moderación con el tipo, el autor, la comunidad, el texto, los reportes abiertos y sus motivos. «Ocultar» o «Mantener oculto» marca los reportes revisados (el contenido queda oculto para todos menos su autor) y «Descartar reportes» lo vuelve a mostrar (RN-COM-07). En el contenido propio no hay acciones: «Es tu contenido: lo revisa otro moderador.» El supervisor ve solo esta cola, con las comunidades de tipo sede de las sedes de sus roles (P-158, #322).

Usa los endpoints de 07 §11 (`/comunidades`, `/comunidades/{id}/miembros`, `/comunidades/{id}/moderadores`, el feed de anuncios y `/reportes-contenido`) y muestra sus mensajes tal cual (P-166, punto 1). Una comunidad de otra empresa responde 404 y la pantalla no muestra nada de ella (decisión #9). Funciona en 360 px.

## 6. Consola del superadmin NOVIT

Menú: Tablero (T-69 #410, decisión #45), Clientes, Activación, Catálogo global (solo superadmin), Leads, Integraciones (solo superadmin) (decisión #120) y Equipo (solo superadmin, P-157 #321). El admin de FeSeguros (admin\_aseguradora) usa esta misma consola limitada a sus empresas. Después del login, el superadmin y el admin de aseguradora entran al Tablero (sección 6.8).

### 6.1 Consola de clientes (HU-S01)

Empresas con indicadores de uso y cumplimiento (RN-REP-04), origen (manual, Emifast, lead), estado y acciones de suspender o reactivar (solo el superadmin, decisión #58). El alta manual pide los datos del admin inicial (RN-ORG-08, decisión #101). Sin planes, renovaciones, pagos ni «Entrar como soporte» (decisión #45).

**Detalle aprobado (P-136, #257):** indicadores de clientes activos, usuarios activos, usuarios que ingresaron en los últimos 30 días (el indicador de «uso») y cumplimiento consolidado. La tabla trae razón social y RUC, origen, estado, usuarios activos, % de ingreso en 30 días, % de cumplimiento y fecha de alta, con filtros, búsqueda y paginación de 50. El detalle muestra los admins con su contacto, la póliza vigente y enlaces a Tablero, Reportes y Activación de esa empresa. Suspender pide un motivo y una confirmación, queda auditado y sigue la máquina `activa ⇄ suspendida`. El alta manual pide RUC, razón social, rubro y los datos del admin inicial, que queda invitado; nace activa con los parámetros por defecto.

**Nombrar admin (P-156, #320):** si la empresa no tiene un admin de empresa activo o invitado (por ejemplo, llegó de Emifast sin admin o lo perdió con una baja), el detalle muestra «Nombrar admin» al admin de aseguradora (sus empresas) y al superadmin. Pide los mismos datos del admin inicial del alta manual (`POST /empresas/{id}/admin`). Si el documento ya es usuario de la empresa, se le agrega el rol admin de empresa y se le invita si no tiene contraseña; si no existe, se crea invitado. Al aceptar la invitación se le envía el Kit de arranque. Si la empresa ya tiene admin: 409 «La empresa ya tiene un admin.». Queda auditado (RN-ORG-08).

**Detalle aprobado (P-163, #344):** «Usuarios activos» cuenta las cuentas no dadas de baja (pre-matriculadas, invitadas, activas y bloqueadas) y el % de ingreso en 30 días se calcula sobre ese total, redondeado al entero. La empresa «ya tiene admin» si tiene un admin de empresa activo, invitado o bloqueado, o un pre-matriculado con el rol y una invitación vigente. Al nombrar admin a quien ya tiene cuenta (P-160, #330) se conserva su correo, si lo tiene; con contraseña recibe solo el aviso «Ahora eres admin de {empresa}», sin Kit, y la aseguradora puede usar «Reenviar kit»; con PIN, al aceptar el enlace define su contraseña, su PIN deja de servir e ingresa con el 2FA de su rol. Si se autoactiva con el QR antes de aceptar el enlace, el enlace se anula y queda activo con PIN; el detalle le muestra entonces «Reenviar invitación» y «Copiar enlace» para emitirle un enlace nuevo (P-168, #368). Tablero y Reportes del detalle abren `/consola/clientes/{id}/tablero` y `/consola/clientes/{id}/reportes`, y Activación abre `/consola/activacion?empresa_id=` con «Ver todas las empresas». Los textos de error están en RN-ORG-03 y RN-ORG-08.

**Accesos por fila (T-69 #410, decisión #45):** cada fila de la tabla de Clientes tiene accesos a Tablero, Reportes y Calificaciones de esa empresa (`/consola/clientes/{id}/tablero`, `/reportes` y `/calificaciones`), las mismas pantallas que enlaza su detalle.

### 6.2 Catálogo global de cursos (HU-S02)

Cursos del catálogo general disponibles para todas las empresas, con sus bancos de preguntas base. Se entra desde «Catálogo global» de la consola, visible solo para el superadmin (curso.gestionar) (decisión #120).

**Detalle aprobado (P-139, #260):** un curso general publicado lo ven todas las empresas; no se construye «Compartir un curso». «Catálogo global» lista solo los cursos generales, en todo estado, con código, título, estado, versión, empresas con matrículas, matriculados y % aprobado, y abre las mismas pantallas del editor, del banco y de la evaluación del portal del admin. El curso base de la aseguradora no se archiva ni se elimina, y al guardar el banco o la evaluación la consola advierte que el cambio aplica a todas las empresas.

### 6.3 Leads (HU-S03)

Bandeja de leads del portal público de FeSeguros: indicadores (recibidos, sin atender, en seguimiento, convertidos), filtros, contacto directo por WhatsApp, notas de seguimiento, convertir en empresa y exportar CSV (RN-LEA-01 a RN-LEA-05). En el menú se llama solo «Leads». El aviso de lead nuevo llega a todos los admin\_aseguradora y quien lo pasa a «en seguimiento» queda como asesor. No se construye el portal público: se entrega un formulario para insertar en el sitio de FeSeguros (decisión #46).

**Detalle aprobado (P-137 #258, P-138 #259):** el formulario es la página `/formulario-leads`, con la marca de FeSeguros, que se inserta con un iframe solo desde los dominios de la aseguradora; tiene captcha detrás de una interfaz y responde 429 al sexto envío de la misma IP en una hora. Un lead de una empresa que ya es cliente se marca con `lead.empresa_existente_id`. Descartar guarda el motivo en `lead.motivo_descarte`. «Convertir» abre el formulario del alta manual lleno con los datos del lead, y el asesor completa el RUC, el rubro y el documento y los apellidos del admin. Cada cambio de estado y de asesor deja una nota automática; las notas no se editan; el detalle se lee con `GET /leads/{id}`. El CSV usa los filtros de la bandeja y está protegido contra fórmulas. La cotización SCTR por lead va detrás de la interfaz `CotizacionEmifast`, «sin conexión» hasta que exista la API de Emifast.

**Landing de FeSeguros (NOVIT, 25/12/2026, T-161 #603; amplía la decisión #46):** la página pública `/feseguros` presenta los seguros y la Escuela de Prevención, abre la plataforma de cursos y cotiza en dos pasos. Los pedidos llegan a esta misma bandeja (RN-LEA-01). No es el portal comercial completo de FeSeguros, que sigue fuera de alcance. FeSeguros valida los textos de coberturas, los datos de contacto y los textos legales antes de producción.

**Detalle aprobado (P-167, #355):** el captcha es Cloudflare Turnstile, detrás de una interfaz, con las claves que entrega NOVIT; en Vercel y en producción no se admite el de prueba. El límite de 5 por hora cuenta solo los leads creados, por IP y aseguradora. El formulario se inserta desde `https://confiaenfeseguros.com.pe` y sus subdominios, y la URL de la política de privacidad es configurable. Queda como asesor el admin de aseguradora que pasa el lead a «en seguimiento», no el superadmin; solo se reasigna con el lead abierto. Las notas se admiten en cualquier estado. La fecha de conversión sale de la nota «Convertido en empresa». «Ya es cliente» con el RUC de una empresa de otra aseguradora no muestra su nombre ni su enlace. Para la cotización SCTR basta con activar el flujo. El detalle del lead va en su propia página, `/consola/leads/{id}`, en lugar del panel lateral del prototipo. Los textos están en RN-LEA-01 a RN-LEA-05.

### 6.4 Integraciones de la plataforma (HU-S04)

Cuatro integraciones, cada una con estado, interruptor, indicadores de 30 días, configuración con claves ocultas (Mostrar y Rotar), «Probar conexión», flujos con interruptores y actividad reciente:

- **Correo electrónico:** proveedor de correo con API (Resend mientras se aloja en Vercel; Amazon SES al migrar a AWS, decisión #2, #98; ver sección 12), remitente notificaciones@novitlearning.pe, verificación SPF/DKIM/DMARC.
- **WhatsApp Business:** número verificado de Meta y solo plantillas aprobadas; solo a quien aceptó recibir mensajes.
- **Emifast:** sincroniza clientes y trabajadores asegurados con SCTR y devuelve certificados y cumplimiento; botón «Sincronizar ahora» y errores por registro.
- **Token de seguridad:** verificación en dos pasos con código de 6 dígitos que vence en 5 minutos, 3 intentos y dispositivo recordado 30 días.

**Detalle aprobado (P-104 a P-106, #202 a #204; P-126, #227):** en la etapa 2 la tarjeta de Emifast tiene configuración, secreto, flujos y actividad; «Probar conexión» y «Sincronizar ahora» llegan con HU-E01 y se ven deshabilitados. El superadmin edita la vigencia (3 a 10 min) y los dígitos (6 a 8) del token, que lee el 2FA del login; el código sigue saliendo por correo. HU-S04 agrega `PATCH /me/preferencias`, la pantalla «Perfil» › «Notificaciones» y los webhooks `/webhooks/whatsapp` y `/webhooks/correo`. Un WhatsApp que no puede salir va por correo o queda en la app; uno que falla en Meta no se reenvía por correo. Un correo que rebota de forma permanente queda marcado como no válido y no recibe ningún correo. El remitente lo decide el mensaje (RN-NOT-06).

Reglas: RN-INT-01 a RN-INT-07 y RN-SEG-11.

### 6.5 API de entrada para Emifast (HU-E01)

Emifast **envía el cliente y sus usuarios para que se matriculen**, servidor a servidor:

1. Se autentica con usuario y clave de servidor (OAuth 2.0 client\_credentials) y firma cada envío (HMAC); cada lote lleva una clave para no duplicar si se reenvía (RN-INT-17).
2. **Cliente:** envía la empresa con su RUC, póliza SCTR y administrador; si no existe se crea, si existe se actualiza (RN-INT-10).
3. **Usuarios:** envía los trabajadores en lotes de hasta 1,000; cada uno se crea o actualiza por DNI y se matricula en los cursos indicados o, si no vienen, en la ruta de su puesto (RN-INT-11, RN-INT-18, RN-INT-19). Basta DNI, nombres y apellidos: sin correo ni celular el trabajador queda pre-matriculado y se activa solo (RN-ACT-01).
4. Consulta el resultado del lote con los errores por fila (p. ej. DNI inválido), que no detienen al resto (RN-INT-15).
5. Pide el enlace corto y el QR de activación de la empresa para imprimirlos en la constancia SCTR (RN-ACT-02). Envía bajas por DNI y recibe cada día certificados y cumplimiento (RN-INT-12, RN-INT-13).

**Detalle aprobado (P-121 #220, P-122 #221):** lo enviado a Emifast se marca por certificado y se reintenta hasta recibir 2xx; reprocesar un error vuelve a aplicar la fila del lote original; los webhooks de retorno usan la `webhook_url` de la integración. Una empresa nueva llega con su admin invitado (sin correo o con CORREO_LIMITE se crea sin admin y se avisa); en una existente se ignora el admin si ya tiene uno; Emifast no reactiva empresas. El Kit de arranque sale con la primera póliza y al renovar después de un hueco.

**Si Emifast no funciona (T-167 #614, aprobado por NOVIT el 26/12/2026; RN-INT-21):** el admin de aseguradora o el superadmin carga al cliente y a sus usuarios con un Excel, en Consola › Activación › «Cargar por Excel».

- Son tres pasos: descargar la plantilla (o el ejemplo lleno) y elegir el archivo; revisar; confirmar y ver el resultado. Hasta confirmar no se guarda ni se envía nada.
- El Excel tiene dos partes: la hoja Cliente (empresa, póliza y admin) y la hoja Usuarios (una persona por fila, hasta 5,000). Basta documento, nombres y apellido paterno.
- El resultado es el mismo que con Emifast. Solo agrega o actualiza: no da de baja a nadie. Cuando Emifast vuelva, las mismas personas no se duplican.
- Las filas con error se descargan en un Excel para corregirlas y volver a subirlas.

Endpoints, ejemplos de JSON y correspondencia de campos: documento «API REST», sección 17.

### 6.6 Activación por empresa (HU-S05)

Como FeSeguros, quiero ver qué empresas arrancan y cuáles no, para llamar a tiempo y cotizar la inclusión de quienes se capacitan sin estar en la planilla. Menú «Activación» de la consola:

- Indicadores: empresas con póliza activa, trabajadores pre-matriculados, % activado y empresas con sello.
- Alerta de inclusiones SCTR: trabajadores aprobados fuera de planilla. «Enviar a Emifast para cotizar inclusión» los manda a Emifast; cuando vuelven en una planilla, se concilian solos (RN-ACT-11).
- Tabla por empresa: póliza, trabajadores en planilla, % activado, fuera de planilla y estado (Con sello, En curso, Sin arranque). Filtros «Sin arranque» y «Con sello». Acción «Llamar al contacto» o «Reenviar kit» (RN-ACT-15).

**Inclusiones sin la API de Emifast (P-120, #219):** «Enviar a Emifast para cotizar inclusión» genera un Excel con las inclusiones seleccionadas y las marca enviada_emifast, con auditoría; la conciliación funciona desde ya, y el admin de aseguradora o el superadmin pueden descartar una inclusión con motivo.

Criterios de aceptación: una empresa con menos de 15 % a los 7 días de emitida la póliza aparece «Sin arranque» y todos los admin\_aseguradora reciben un aviso en la app y un correo (RN-ACT-15, decisión #41); el admin\_aseguradora ve solo sus empresas. Prototipo: NOVIT Learning → Superadmin NOVIT → Activación (CP-ACT-12, CP-ACT-15).

### 6.7 Equipo de la consola (HU-S06)

Como superadmin de NOVIT, quiero crear, ver, desactivar y reinvitar a los admin de aseguradora y a los demás superadmin desde la consola, para operar en producción sin depender de la semilla ni de comandos (P-157 #321, decisiones #7 y #136). Menú «Equipo», visible solo para el superadmin; sin prototipo, con el estilo de la lista de «Usuarios» del portal del admin.

- **Lista:** los usuarios con rol admin\_aseguradora o superadmin, con nombre, documento, correo, rol, aseguradora y estado (invitado, activo, inactivo).
- **«+ Agregar»:** tipo y número de documento, nombres, apellidos, correo, celular opcional, rol (admin\_aseguradora o superadmin) y, para admin\_aseguradora, la aseguradora (sin selector mientras haya una sola). La cuenta nace invitada con un enlace de 7 días (RN-USR-05) y se activa con la invitación y el 2FA de su rol (RN-SEG-04).
- **«Desactivar»** (RN-USR-06) y **«Reenviar invitación»** (RN-USR-05). Nadie se desactiva a sí mismo y no se puede desactivar al último superadmin activo: 409 «Debe quedar al menos un superadmin activo.» (texto aprobado por NOVIT en #97).

El primer superadmin sigue creándose por comando en el despliegue (T-46, #313). Si su enlace vence sin usarse y no hay ningún superadmin activo, el mismo comando lo reemite con `--reemitir` (P-171, #371). Todo queda auditado. Endpoints: `GET · POST /consola/usuarios`, `POST /consola/usuarios/{id}/desactivar` y `POST /consola/usuarios/{id}/reenviar-invitacion` (SA). Reglas: RN-USR-01 a RN-USR-08, RN-SEG-04. Casos: CP-USR-22 a CP-USR-25.

### 6.8 Tablero de la consola (T-69)

Decisión de NOVIT del 16/12/2026 (#45, opción A). «Tablero» es la primera opción del menú de la consola (permiso `tablero.ver`) y la pantalla a la que llegan el superadmin y el admin de aseguradora después del login; ya no hay una pantalla de bienvenida. Es el mismo Tablero de la sección 5.1, consolidado en el alcance (RN-SEG-08): el admin de aseguradora ve sus empresas y el superadmin todas (`GET /tablero` sin `empresa_id`, RN-REP-01).

- **Indicadores:** los de RN-REP-04 (cumplimiento general, trabajadores al día, vencidos y por vencer, avance por sede con la empresa de cada sede y cursos críticos), con los de uso de la plataforma (sección 5.1, #206 y T-169 #617).
- **Cumplimiento por empresa:** una tabla con cada empresa del alcance, su % de cumplimiento, cursos obligatorios al día, trabajadores al día, vencidos y por vencer, de mayor a menor cumplimiento; las que no tienen cursos obligatorios asignados van al final con «—». La razón social abre el detalle del cliente (sección 6.1). Sale de `por_empresa` de `GET /tablero`.
- **«⬇ PDF»:** abre la vista imprimible «Consolidado» del reporte de avance (`GET /reportes/avance` sin `empresa_id`, P-101 #199), que se guarda con Imprimir → Guardar como PDF. Sin Excel ni programación: esas exportaciones son por empresa (RN-REP-01, P-99 #197).

Funciona en 360 px. Caso: CP-REP-12 (y la parte de UI de CP-REP-06).

## 7. Flujos principales

El flujo central convierte cada alta de trabajador en evidencia verificable de cumplimiento SST y vuelve a empezar cuando el certificado está por vencer.

**Diagrama: cada capacitación termina en evidencia SST verificable**

```mermaid
flowchart LR
    A["Alta del usuario<br/>Emifast, Excel o manual"] --> B["Matrícula<br/>por ruta del puesto"]
    B --> C["Estudia lecciones<br/>web, móvil u offline"]
    C --> D{"Evaluación<br/>¿aprueba?"}
    D -- "no: reintento (admin reabre si se bloquea)" --> C
    D -- "sí" --> E["Certificado QR<br/>vigencia 1 año"]
    E --> F["Matriz SST<br/>cumple o vencido"]
    F --> G["Evidencia SUNAFIL<br/>PDF o Excel fechado"]
    E -- "por vencer (≤ N días por empresa): recertificación" --> B
```

Si el trabajador no aprueba, reintenta hasta 3 veces con 24 horas de espera; luego un admin puede habilitar un intento extra (RN-EVA-05).

**Otros flujos de punta a punta que PAX debe probar**

- **Emifast a matrícula:** Emifast envía el cliente → se crea la empresa y su admin → envía la planilla → se crean los trabajadores y se matriculan en la ruta de su puesto → quedan pre-matriculados y se activan solos con el QR de su empresa, con código por correo → al aprobar, el certificado vuelve a Emifast (CP-EMI-01, CP-EMI-02).
- **Lead a cliente:** formulario del portal FeSeguros → lead nuevo → aviso al asesor → contacto por WhatsApp → convertir → se crea la empresa y su admin (CP-LEA-02).
- **Banco desde Excel:** descargar la plantilla → llenarla → subirla → revisar la vista previa → importar las válidas → la evaluación sortea del banco (CP-BAN-05).
- **Encuesta:** el trabajador aprueba → se crea un único envío → recibe el enlace → responde sin contraseña → el admin ve el promedio por categoría y descarga el informe PDF (CP-ENC-03, CP-ENC-04, CP-ENC-07).
- **Calificaciones:** el admin filtra «Requieren acción» → revisa por trabajador → exporta el Excel completo (CP-CAL-01, CP-CAL-04).
- **Offline:** el trabajador descarga lecciones con señal → estudia en obra → al reconectar se sincroniza el avance (CP-PRO-04).
- **Verificación pública:** un inspector escanea el QR del certificado → ve nombre, curso, fecha y estado, sin datos sensibles (CP-CER-03).

## 8. Reglas de negocio y estados

Las 164 reglas están en el documento **Reglas de negocio y validación**, con código RN-MÓDULO-NN, validación, mensaje exacto al usuario, capa que la hace cumplir y código HTTP. Las más importantes para empezar:

| Tema | Regla |
| --- | --- |
| Nota y aprobación | Nota = correctas / total × 20, un decimal; aprueba con la nota mínima copiada en la matrícula (14 por defecto; la de la empresa en cursos generales y la de la evaluación en cursos propios, decisión #21); la nota final del curso es la de la evaluación final (RN-EVA-03, RN-EVA-04, RN-EVA-08) |
| Intentos | 3 intentos con 24 horas de espera, fijos (decisión #153); intento extra solo por admin (RN-EVA-05) |
| Banco | Un banco por curso; el banco debe tener al menos las preguntas que se sortean (RN-BAN-01, RN-BAN-07) |
| Certificado | Vigencia de 12 meses; por vencer a N días configurables por empresa (30 por defecto, decisión #26); recertificación automática (RN-CER-02 a RN-CER-05) |
| Encuesta | Categoría obligatoria; un envío por trabajador y curso; enlace de 15 días (RN-ENC-01, RN-ENC-05, RN-ENC-06) |
| Acceso | Correo o DNI; 2FA para administradores; aislamiento por empresa (RN-SEG-01, RN-SEG-04, RN-SEG-08) |
| Emifast | Upsert por RUC y por empresa + DNI; lotes de 1,000; idempotente; sin duplicar matrículas (RN-INT-17 a RN-INT-20) |

Los estados y transiciones permitidas de curso (decisión #157), ruta (P-111, #210), empresa (P-136, #257), matrícula, intento, certificado, importación de banco, envío de encuesta, inclusión SCTR (P-120, #219), lead, usuario, integración y lote de Emifast están en **Máquinas de estado**. Toda transición no listada se rechaza con 409.

## 9. Modelo de datos

Documento **Modelo de datos**: 15 módulos y 84 tablas (verificacion_correo llega con P-124, #224, y cambio_correo con P-155, #319) en PostgreSQL 18 con Prisma. Todas las tablas de negocio llevan empresa\_id y la empresa cuelga de la aseguradora. Tablas nuevas de esta versión: aseguradora, banco\_preguntas por curso, importacion\_banco e importacion\_fila, categoria\_evaluacion, envio\_encuesta, integracion, integracion\_flujo, sincronizacion\_emifast, sincronizacion\_error, lote\_emifast, codigo\_verificacion, dispositivo\_confiable, exportacion y resena\_curso. Se eliminaron las tablas de licencias, planes, pagos, evaluación entre pares, metas y calendario.

## 10. API REST

Documento **API REST · endpoints**: 187 endpoints en 17 dominios, con roles y reglas por endpoint. Convenciones: JWT de 15 minutos con refresh, JSON en snake\_case, paginación hasta 100, errores con código y mensaje en español, Idempotency-Key en importaciones, exportaciones y en toda la API de Emifast. La sección 14 es la activación por DNI y la sección 17 la **API de entrada para Emifast**, con ejemplos completos de petición y respuesta.

## 11. Requisitos no funcionales

La plataforma debe funcionar bien en un celular de gama media con señal débil, porque gran parte de los usuarios está en obra, mina o planta. NOVIT confirmó las metas marcadas «Confirmado (#14)». Mientras la plataforma esté en Vercel (decisión #2), la disponibilidad de 99.5 % y el respaldo diario con 30 días dependen del plan de Vercel y del proveedor de base de datos de su Marketplace; se miden y se exigen formalmente desde la migración a AWS (#98).

| Atributo | Requisito | Origen |
| --- | --- | --- |
| Rendimiento móvil | Pantallas del trabajador en menos de 3 s en 3G; JavaScript inicial menor a 250 KB comprimido. Se mide con el perfil «3G rápido» de Lighthouse, CPU 4 veces más lenta, 360 px de ancho, caché vacía y mediana de 3 cargas (P-173, #401) | Confirmado (#14) |
| Disponibilidad | 99.5 % mensual; mantenimiento de 00:00 a 05:00 hora de Lima | Confirmado (#14) |
| Escala inicial | 50 empresas y 10,000 usuarios activos; lotes de Emifast de 1,000 trabajadores en menos de 2 minutos | Confirmado (#14) |
| Offline | PWA instalable; lecciones descargables y sincronización al reconectar | RN-PRO-06, RN-PRO-07 |
| Seguridad | HTTPS; argon2id; JWT corto con refresh rotativo; 2FA para administradores; OWASP Top 10; secretos cifrados | RN-SEG-01 a RN-SEG-12 |
| Privacidad | Ley 29733 de protección de datos; consentimiento de WhatsApp registrado; encuestas privadas | RN-NOT-05, RN-ENC-11, RN-LEA-01 |
| Auditoría | Bitácora inmutable con actor, antes/después e IP; solo inserción: se borra al cumplir 2 años con la depuración diaria de las 03:00 de Lima (decisión #102). Sin pantalla de auditoría en esta versión: NOVIT la consulta en la base de datos (decisión #102); certificados conservados siempre | RN-SEG-12 |
| Accesibilidad | WCAG 2.1 AA: contraste 4.5:1, navegación por teclado, subtítulos | Confirmado (#14) |
| Marca | Logo, colores (#287DA1) y letra Roboto de FeSeguros; «Plataforma operada por NOVIT Learning» | RN-ORG-07, RN-REP-03 |
| Navegadores | Chrome, Edge, Safari y Firefox en sus dos últimas versiones; Android 9+ e iOS 15+ | Confirmado (#14) |
| Respaldo | Copia diaria, retención de 30 días y prueba de restauración mensual. En el piloto en planes gratuitos: pérdida máxima de 24 horas de datos; los archivos de Vercel Blob no se copian y su recuperación está documentada; la copia va cifrada como artefacto de GitHub Actions con 30 días de retención. El historial de 30 días y la copia de archivos se exigen al migrar a AWS (P-172, #392) | Confirmado (#14) |
| Observabilidad | Logs estructurados con request\_id, métricas de errores y alertas al equipo NOVIT. En el piloto las alertas llegan por correo (`ALERTAS_CORREO`): una por cada 5xx, schedule que falla o pasa su periodo más 60 minutos sin correr, mensaje de cola que agota reintentos y Emifast en `requiere_revision`; la misma alerta no se repite en 30 minutos y salen como máximo 20 por hora (P-174, #406) | Confirmado (#14) |

## 12. Stack técnico y repositorio en GitHub

Stack definido: monorepo TypeScript sobre **Node.js 24** con **Next.js 16.5.1** y **React 19.3.1** (PWA), API **NestJS 12.6.3** y **PostgreSQL 18** con **Prisma 7**: la última versión estable de cada uno (decisión #1). Las versiones exactas se fijan en los `package.json` del monorepo (#49). Se aloja primero en Vercel, con la base en Neon y sin Docker en local, y luego migra a AWS (decisión #2, #98). La migración salió de la etapa 2 y queda sin etapa hasta que NOVIT dé acceso a AWS; con ella llegan HLS (#161) y el dominio propio para los paquetes SCORM que no funcionan aislados (#187). PAX no lo cambia sin aprobación en un issue. Detalle por capa en «Modelo de datos», sección 1.

| Capa | Tecnología | Para qué |
| --- | --- | --- |
| Frontend | Next.js 16.5.1 + React 19.3.1 + TypeScript, PWA con service worker | Web responsive instalable con modo offline |
| API | NestJS 12.6.3 + TypeScript sobre Node.js 24, OpenAPI 3 desde los DTO | Un módulo por dominio de la API |
| Base de datos | PostgreSQL 18 + Prisma 7, seguridad por fila (Neon en Vercel, RDS en AWS) | Multiempresa aseguradora → empresa → sede |
| Tareas en segundo plano | Vercel Queues; BullMQ + Redis 7 al migrar a AWS | Correo, WhatsApp, importaciones, exportaciones, Emifast, recordatorios y reportes |
| Archivos y video | Vercel Blob; Amazon S3 al migrar a AWS + streaming HLS (con MediaConvert y CloudFront, #161; hasta entonces el MP4 original) | Videos, PDF, SCORM, certificados y exportaciones |
| Excel | Lectura y escritura .xlsx en servidor | Plantilla e importación de bancos, exportación de calificaciones |
| Certificados | PDF en servidor + QR de verificación pública | RN-CER-01 |
| Mensajería | Resend (en Vercel) o Amazon SES (en AWS) + Meta WhatsApp Cloud API | RN-NOT-01 a RN-NOT-05 |
| Integración | API de entrada para Emifast + webhooks firmados | RN-INT-10 a RN-INT-21 |
| CI/CD | GitHub Actions: lint, pruebas, build y despliegue | Ningún cambio entra sin pruebas en verde |

**Estructura del repositorio**

```
novit-learning/
├─ apps/
│  ├─ web/            # Next.js: trabajador, admin, superadmin, encuesta pública y verificación
│  └─ api/            # NestJS: un módulo por dominio (incluye emifast/)
├─ packages/
│  ├─ db/             # esquema Prisma, migraciones y datos semilla (Empresa Andina)
│  ├─ reglas/         # reglas RN como funciones puras + sus pruebas
│  └─ ui/             # componentes con la marca FeSeguros
├─ e2e/               # casos de prueba CP-… en Playwright (Gherkin)
└─ docs/especificacion/
```

**Forma de trabajo en GitHub**

- Una rama y un pull request por historia de usuario (hu/A04-banco-preguntas), con la HU y sus criterios en la descripción.
- Commits con formato convencional (feat:, fix:, test:).
- Cada PR incluye las pruebas de sus criterios, de las RN que toca (con el código en el nombre) y de los casos CP relacionados.
- Datos semilla: aseguradora FeSeguros, Empresa Andina con 4 sedes, 48 trabajadores, 6 cursos con sus bancos y 247 calificaciones, igual que el prototipo. En la semilla de la etapa 1, las 14 matrículas «Vencido» del Excel se cargan como vencido y las 14 «Por vencer», como aprobado; la semilla de la etapa 2 crea sus certificados con las fechas del Excel (decisión #166).
- Catálogo del prototipo (pedido de NOVIT del 20/12/2026, T-87 #458): `pnpm --filter @novit/db semilla:catalogo` agrega, aparte de la semilla base y sobre ella, los 12 cursos generales que faltan para los 18 del prototipo y tres rutas de Empresa Andina, activas y sin asignar, cada curso con el anterior de prerrequisito (RN-RUT-04): «Seguridad en construcción» (SST → EPP → Trabajos en altura → LOTO; SST va primero desde el 26/12/2026, T-171 #623), «Respuesta ante emergencias» (Primeros auxilios → Incendios → Guía de Evacuación) y «Salud ocupacional» (Ergonomía → Respiratoria → Auditiva → Fatiga). Todo lleva «[MUESTRA]» (decisión #24) y se bloquea en producción. «Alto riesgo» del prototipo es la categoría Seguridad con `alto_riesgo`. Con `--simular` muestra qué crearía y no guarda nada. No borra filas, no toca matrículas ni certificados y respeta lo que NOVIT haya editado. No forma parte de la semilla base: las cifras de la línea anterior no cambian.
- Las dudas funcionales se abren como issue con la etiqueta pregunta-funcional y no se resuelven por suposición.

## 13. Plan de construcción y definición de terminado

PAX construye en cinco fases y no empieza una fase hasta que NOVIT aprueba la anterior. Las fases 0 a 2 forman el piloto: una empresa real puede capacitar, evaluar, certificar y exportar sus calificaciones.

**Diagrama: cinco fases; las tres primeras forman el piloto.** Cada fase cierra con una puerta: demo a NOVIT y todas las pruebas de la fase en verde.

| Fase | Nombre | Alcance | Historias de usuario |
| --- | --- | --- | --- |
| 0 (piloto) | Cimientos | Monorepo, CI/CD, base multiempresa FeSeguros → empresa → sede, login con correo o DNI, SSO y 2FA, usuarios, roles, auditoría | HU-T01, A02, A12 |
| 1 (piloto) | Aprender | Cursos, reproductor video/PDF/SCORM, matrícula, progreso, banco por curso con importación Excel y evaluación final | HU-T02 a T06, HU-A03 a A05 |
| 2 (piloto) | Certificar y cumplir | Certificados QR, recertificación anual, calificaciones con Excel, reportes, correo y WhatsApp | HU-T08, HU-A01, A06, A09, A10, HU-S04 |
| 3 | Integrar y operar | Emifast, autoactivación por DNI + QR, encuestas, rutas, automatizaciones, offline y personalización | HU-E01, T14, A14, S05, A07, A08, A11, A13, T07, T11, T13 |
| 4 | Comunidad y consola | Comunidades, logros, consola de clientes, catálogo global, leads FeSeguros y equipo de la consola | HU-T09, T10, T12, HU-S01 a S03, S06 |

No se fijan fechas: NOVIT las define con PAX al iniciar cada fase.

**Una historia de usuario está terminada cuando:**

- Cumple todos sus criterios de aceptación y cada criterio tiene una prueba automática en verde.
- Las reglas RN que toca tienen su prueba con el código en el nombre, y los casos CP relacionados pasan.
- Sus endpoints aparecen en la especificación OpenAPI y respetan los roles del documento «API REST».
- La pantalla coincide con el prototipo en estructura, marca FeSeguros y textos, y funciona en un celular de 360 px de ancho.
- El PR fue revisado y fusionado a la rama principal con la CI en verde.

**Una fase está terminada cuando** todas sus HU están terminadas, está desplegada en un ambiente de pruebas con los datos semilla de «Empresa Andina» y NOVIT la aprueba tras una demo. Todos los casos de prueba de prioridad Crítica y Alta deben pasar antes de salir a producción.

## 14. Prototipos y entregables de referencia

| Entregable | Dónde | Para qué |
| --- | --- | --- |
| NOVIT Learning | Proyecto de diseño → NOVIT Learning | Prototipo navegable: Alumno, Admin corporativo y Superadmin NOVIT |
| FeSeguros | Proyecto de diseño → FeSeguros | Portal público con formulario de leads |
| Reporte de avance | Proyecto de diseño → Reporte de avance | Formato del PDF que abre «⬇ PDF» en Reportes y Tablero |
| Informe de encuesta | Proyecto de diseño → Informe de encuesta | Formato del PDF que abre «⬇ Informe PDF» en Encuestas |
| Plantilla del banco de preguntas | Botón «Importar desde Excel» del prototipo | Formato oficial de importación (plantilla-banco-preguntas.xlsx) |
| Excel de calificaciones | Botón «Exportar Excel» del prototipo | Formato oficial de exportación (calificaciones-empresa-andina.xlsx) |
| Documentación de desarrollo | Proyecto de diseño → Índice | Modelo, ER, enums, reglas, API, estados y casos de prueba |
| Activación por DNI | Proyecto de diseño → Activación por DNI | Flujo móvil del trabajador, con casos de ejemplo para probar |
| Kit de arranque | Proyecto de diseño → Kit de arranque | Afiche A4 con QR y guía con el mensaje para que la empresa lo comparta |
| Constancia SCTR con QR | Proyecto de diseño → Constancia SCTR con QR | Dónde imprime Emifast el QR de capacitación |
| Reporte de cumplimiento SUNAFIL | Proyecto de diseño → Reporte de cumplimiento SUNAFIL | Formato del reporte con registro de capacitaciones y sello |

Ante cualquier duda entre el prototipo y la documentación, manda la documentación de desarrollo; ante una duda entre documentos, se abre un issue.
