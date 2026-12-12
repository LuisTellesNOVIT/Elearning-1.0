# Reglas de negocio y validación

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.2 · 10 de diciembre de 2026

143 reglas en 16 módulos. Código RN-MÓDULO-NN; cada endpoint, prueba e historia de usuario las cita.

Capa: dónde se valida (UI, API, BD, JOB). HTTP: código de respuesta cuando se incumple.

## Fuera de alcance

- Funciones de IA (tutor, generación de preguntas, recomendaciones).
- Licencias, asientos, planes y pagos.
- «Mi plan» y calendario.
- Evaluación entre pares.
- Integración con Odoo.

## ORG · Organización y empresas

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-ORG-01** | El RUC tiene 11 dígitos, empieza con 10 o 20 y su dígito verificador es válido (módulo 11 SUNAT). Es único en la plataforma. | Mensaje: «El RUC no es válido.» / «Ya existe una empresa con ese RUC.» | API+BD | 422 / 409 |
| **RN-ORG-02** | Toda empresa pertenece a una aseguradora. Un admin_aseguradora solo ve empresas de su aseguradora. | Guard de alcance + RLS por aseguradora_id. | API+BD | 403 |
| **RN-ORG-03** | Una empresa suspendida no permite iniciar sesión a sus usuarios (salvo superadmin) ni enviar mensajes; conserva sus datos. | Login responde «Tu empresa no tiene acceso activo. Contacta a tu administrador.» | API | 403 |
| **RN-ORG-04** | Nombre de sede, área y puesto: 2 a 80 caracteres, únicos dentro de la empresa sin distinguir mayúsculas ni tildes. | Índice único sobre lower(unaccent(nombre)), empresa_id. | BD | 409 |
| **RN-ORG-05** | No se puede eliminar una sede, área o puesto con usuarios activos asignados; primero se reasignan. | Mensaje: «Hay N trabajadores en esta sede. Reasígnalos antes de eliminarla.» | API | 409 |
| **RN-ORG-06** | nota_minima de la empresa entre 11.0 y 20.0; vigencia_certificado_meses entre 6 y 36; alerta_vencimiento_dias entre 7 y 90. | Validación de DTO. | API | 422 |
| **RN-ORG-07** | La marca del portal (logo, colores, nombre) la define la aseguradora; la empresa solo puede subir su logo, que se muestra junto al de la aseguradora. | Personalización de empresa no edita colores. | UI+API |  |

## USR · Usuarios

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-USR-01** | Documento: DNI = exactamente 8 dígitos; CE = 9 a 12 alfanuméricos; pasaporte = 6 a 12 alfanuméricos. Único por empresa y tipo. | Mensaje: «Ingresa un DNI de 8 dígitos.» / «Ya existe un trabajador con ese documento.» | API+BD | 422 / 409 |
| **RN-USR-02** | Nombres y apellidos: 2 a 80 caracteres, solo letras (incluye tildes y ñ), espacios, apóstrofe y guion. | Regex ^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]{2,80}$ | API | 422 |
| **RN-USR-03** | El correo es opcional para trabajadores de nivel operativo (ingresan con documento) y obligatorio para supervisión, jefatura, gerencia y administradores. Formato RFC 5322, se guarda en minúscula, único en la plataforma. | Mensaje: «Ingresa un correo válido.» | API+BD | 422 / 409 |
| **RN-USR-04** | Celular peruano: 9 dígitos empezando en 9; se guarda como +519XXXXXXXX. Obligatorio si el usuario no tiene correo, salvo los trabajadores pre-matriculados desde Emifast, que registran y verifican su propio correo al activarse (RN-ACT-05). | Mensaje: «Ingresa un celular de 9 dígitos que empiece con 9.» | API | 422 |
| **RN-USR-05** | Un usuario creado manualmente o por Excel con correo o celular queda «invitado» y recibe el enlace de activación; el enlace vence en 7 días. Los que llegan de Emifast sin contacto quedan «pre_matriculado» y no reciben invitación: se activan solos con el enlace de su empresa (RN-ACT-01). | Job de invitación; reenvío manual permitido 1 vez por hora. | API+JOB | 429 |
| **RN-USR-06** | La baja de un trabajador (manual o por Emifast) lo pasa a «inactivo»: no puede ingresar, sus matrículas abiertas se cierran sin nota y sus certificados se conservan. | Nunca se borra físicamente un usuario con historial. | API |  |
| **RN-USR-07** | Importación masiva de usuarios por Excel: hasta 5,000 filas; mismas validaciones que el alta individual; las filas con error no se importan y se descargan en un Excel de errores. | Proceso en cola; resultado por fila. | JOB |  |
| **RN-USR-08** | Un usuario no puede cambiar su propio rol ni desactivarse a sí mismo. | Mensaje: «No puedes cambiar tu propio acceso.» | API | 403 |

## SEG · Acceso y seguridad

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-SEG-01** | Login con correo o número de documento + contraseña, o con DNI + PIN para trabajadores autoactivados (RN-ACT-07). Si el identificador tiene solo dígitos (8), se busca por DNI dentro del dominio del portal. | Mensaje genérico ante error: «Usuario o contraseña incorrectos.» (no revelar cuál falló). | API | 401 |
| **RN-SEG-02** | Contraseña: mínimo 8 caracteres, al menos una letra y un número; no puede ser igual al documento; se guarda con argon2id. | Mensaje: «La contraseña debe tener al menos 8 caracteres, con letras y números.» | API | 422 |
| **RN-SEG-03** | 5 intentos fallidos seguidos bloquean la cuenta 15 minutos. | Mensaje: «Demasiados intentos. Vuelve a intentar en 15 minutos.» | API | 423 |
| **RN-SEG-04** | 2FA obligatorio para superadmin (app autenticadora), admin_aseguradora, admin_empresa y supervisor (correo o WhatsApp). Opcional para trabajador, solo en dispositivo nuevo, si la empresa lo activa. | Configuración en integración token_2fa. | API |  |
| **RN-SEG-05** | El código 2FA tiene 6 dígitos y vence a los 5 minutos. Solo el último código emitido es válido. | Mensaje: «El código venció. Te enviamos uno nuevo.» | API | 401 |
| **RN-SEG-06** | 3 códigos incorrectos bloquean el ingreso 15 minutos. Reenvío de código: máximo 1 cada 60 segundos. | Mensaje: «Código incorrecto. Te quedan N intentos.» | API | 401 / 429 |
| **RN-SEG-07** | «Recordar dispositivo» evita el 2FA por 30 días en ese dispositivo; cambiar la contraseña revoca todos los dispositivos recordados. |  | API |  |
| **RN-SEG-08** | El alcance de datos se determina por rol: trabajador (lo propio), supervisor (su sede/área), admin_empresa (su empresa), admin_aseguradora (sus empresas), superadmin (todo). | Guard NestJS + Row Level Security. | API+BD | 403 |
| **RN-SEG-09** | Token de acceso JWT vence a los 15 min; refresh rotativo de 30 días. Cerrar sesión revoca el refresh. |  | API | 401 |
| **RN-SEG-10** | SSO Microsoft/Google solo si el dominio del correo está en conexion_sso.dominio_permitido y el usuario ya existe en la empresa (no crea usuarios). | Mensaje: «Tu cuenta no está registrada en esta empresa.» | API | 403 |
| **RN-SEG-11** | Las credenciales de integraciones se muestran enmascaradas (••••); «Mostrar» requiere 2FA reciente (< 10 min) y queda auditado. |  | API | 403 |
| **RN-SEG-12** | Se auditan: inicios de sesión, cambios de rol, importaciones, exportaciones, cambios en integraciones y eliminaciones. Retención 2 años. |  | API |  |

## CUR · Cursos y contenido

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-CUR-01** | Título del curso: 5 a 120 caracteres, único por empresa. | Mensaje: «Ya existe un curso con ese título.» | API+BD | 409 |
| **RN-CUR-02** | Para publicar, el curso necesita: portada, descripción ≥ 30 caracteres, al menos 1 módulo con 1 lección y una evaluación final configurada. | Mensaje lista lo que falta: «Para publicar falta: portada, evaluación final.» | API | 422 |
| **RN-CUR-03** | Portada: JPG/PNG/WebP, mínimo 1280×720, máx. 5 MB, proporción 16:9 (se recorta). |  | API | 422 |
| **RN-CUR-04** | Un curso publicado con matrículas activas no puede eliminarse; solo archivarse. Archivar impide nuevas matrículas y mantiene las existentes. |  | API | 409 |
| **RN-CUR-05** | Editar el contenido de un curso publicado crea una nueva versión; los trabajadores en curso conservan su avance en las lecciones que no cambiaron. |  | API |  |
| **RN-CUR-06** | Tamaños máximos: video 2 GB (MP4/H.264), PDF 50 MB, presentación 100 MB, SCORM 500 MB (ZIP con imsmanifest.xml válido). | Mensaje: «El archivo supera el máximo de N MB.» | API | 413 / 422 |
| **RN-CUR-07** | Los videos se transcodifican a HLS (360p/720p) para conexiones lentas de obra y mina. | Job de transcodificación. | JOB |  |

## RUT · Rutas de aprendizaje

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-RUT-01** | Una ruta tiene de 1 a 30 cursos, sin repetir curso. |  | API | 422 |
| **RN-RUT-02** | Asignar una ruta a un puesto matricula automáticamente a todos los trabajadores activos de ese puesto y a los que lleguen después. | Job + evento usuario.puesto_cambiado. | JOB |  |
| **RN-RUT-03** | Si un trabajador ya tiene el curso aprobado y vigente, no se crea una matrícula nueva. |  | API |  |
| **RN-RUT-04** | Un curso con prerrequisito aparece bloqueado hasta aprobar el curso previo. | UI: candado y texto «Primero aprueba X». | API+UI | 409 |

## PRO · Matrícula y progreso

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-PRO-01** | Un trabajador tiene como máximo una matrícula activa por curso (no vencida ni cerrada). | Índice único parcial (usuario_id, curso_id) WHERE estado NOT IN ('vencido'). | BD | 409 |
| **RN-PRO-02** | Un video se marca completado al ver el 90 %; PDF y texto al abrirlos y llegar al final; SCORM según cmi.completion_status. |  | API |  |
| **RN-PRO-03** | avance_pct = lecciones completadas / lecciones del curso × 100, redondeado a entero. |  | API |  |
| **RN-PRO-04** | No se puede adelantar el video más allá del punto máximo visto en la primera visualización (sí retroceder). Velocidades 0.75× a 2×. |  | UI |  |
| **RN-PRO-05** | La evaluación final se habilita solo con avance 100 %. | Mensaje: «Completa todas las lecciones para rendir la evaluación.» | API+UI | 409 |
| **RN-PRO-06** | El progreso se guarda cada 10 s de video y al salir; funciona offline y se sincroniza al recuperar conexión (último valor mayor gana). |  | UI+API |  |
| **RN-PRO-07** | Lecciones con permite_offline se pueden descargar a la PWA; la descarga vence a los 30 días o al vencer la matrícula. |  | UI |  |
| **RN-PRO-08** | Notas personales: máx. 1,000 caracteres; privadas, solo las ve su autor. |  | API | 422 |
| **RN-PRO-09** | Reseña: 1 por trabajador y curso; estrellas 1–5 obligatorias, comentario opcional hasta 600 caracteres. Es pública con nombre y cargo. Se puede editar; no se puede reseñar con avance 0 %. | Mensaje: «Elige de 1 a 5 estrellas.» | API | 422 / 409 |

## BAN · Banco de preguntas

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-BAN-01** | Cada curso tiene un solo banco por empresa. La evaluación final del curso solo puede usar su propio banco. |  | BD | 409 |
| **RN-BAN-02** | Enunciado: 10 a 500 caracteres. Alternativa: 1 a 250 caracteres. Retroalimentación: hasta 500. |  | API | 422 |
| **RN-BAN-03** | Opción única: 3–4 alternativas y exactamente 1 correcta. Opción múltiple: 3–4 alternativas y al menos 2 correctas. Verdadero/Falso: 2 alternativas fijas (Verdadero, Falso) y 1 correcta. | Mensajes: «Marca la respuesta correcta.» / «Marca al menos 2 respuestas correctas.» | API+UI | 422 |
| **RN-BAN-04** | Dificultad obligatoria: fácil, media o difícil. |  | API | 422 |
| **RN-BAN-05** | No se permiten enunciados repetidos en el mismo banco (comparación sin mayúsculas, tildes ni espacios dobles). | Mensaje: «Esta pregunta ya existe en el banco.» | API | 409 |
| **RN-BAN-06** | Eliminar o editar una pregunta no altera intentos ya rendidos (el intento guarda una copia de lo sorteado). |  | API |  |
| **RN-BAN-07** | El banco debe tener al menos tantas preguntas como cantidad_sorteo de su evaluación; si no, se muestra alerta y no se puede publicar el curso. | Mensaje: «La evaluación sortea 10 preguntas, pero el banco solo tiene 7.» | API+UI | 422 |
| **RN-BAN-08** | Importación: solo .xlsx con la plantilla oficial (hojas Instrucciones, Preguntas, Ejemplo; encabezados exactos A–I). Máx. 500 filas y 5 MB. La hoja Ejemplo no se importa. | Mensaje: «El archivo no usa la plantilla oficial. Descárgala de nuevo.» | API | 422 |
| **RN-BAN-09** | La importación es en dos pasos: 1) validar y mostrar vista previa sin guardar; 2) confirmar. Solo se importan filas válidas; las repetidas se omiten o reemplazan según lo elegido. |  | API+UI |  |
| **RN-BAN-10** | Validación por fila: tipo y dificultad dentro de la lista; enunciado obligatorio; mín. 3 alternativas (salvo V/F); respuesta correcta = letras A–D separadas por coma que existan; múltiple con ≥ 2 letras; única y V/F con 1 letra. Cada error indica columna y motivo. | Ej.: «Fila 7 · columna H: falta la respuesta correcta.» | JOB |  |
| **RN-BAN-11** | Las filas con error se pueden descargar en Excel con una columna «Error» para corregir y volver a importar. |  | API |  |

## EVA · Evaluación final

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-EVA-01** | cantidad_sorteo entre 5 y 50 y menor o igual a las preguntas del banco. |  | API | 422 |
| **RN-EVA-02** | Cada intento sortea al azar cantidad_sorteo preguntas del banco y baraja el orden de preguntas y alternativas (salvo V/F). Lo sorteado se congela en el intento. |  | API |  |
| **RN-EVA-03** | Nota = correctas / total × 20, redondeada a 1 decimal (media hacia arriba). Opción múltiple: correcta solo si marca exactamente todas las correctas; no hay puntaje parcial. |  | API |  |
| **RN-EVA-04** | Aprueba con nota ≥ nota_minima (por defecto 14.0). |  | API |  |
| **RN-EVA-05** | Máximo 3 intentos por matrícula; entre intentos se espera 24 horas. Agotados los intentos sin aprobar, la matrícula queda «desaprobado» y solo un admin puede habilitar un intento extra (queda auditado). | Mensaje: «Podrás volver a intentarlo el {fecha} a las {hora}.» | API | 409 |
| **RN-EVA-06** | Si hay tiempo límite, al vencer se envía automáticamente con lo respondido; preguntas sin responder cuentan como incorrectas. |  | API+JOB |  |
| **RN-EVA-07** | Un intento abierto se puede retomar en otro dispositivo; solo puede haber un intento en_curso por matrícula. |  | API | 409 |
| **RN-EVA-08** | La nota final del curso es la nota de la evaluación final: la mejor nota entre los intentos. |  | API |  |
| **RN-EVA-09** | La retroalimentación y las respuestas correctas se muestran al enviar el intento solo si mostrar_respuestas = true. |  | API |  |

## CER · Calificaciones y certificación

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-CER-01** | Al aprobar se emite el certificado en PDF con código único y QR de verificación pública (muestra nombre, curso, fecha y vigencia; no muestra documento completo). |  | JOB |  |
| **RN-CER-02** | Vigencia del certificado: 12 meses desde la emisión (configurable por empresa, RN-ORG-06). |  | API |  |
| **RN-CER-03** | Código del certificado: FS-<CÓDIGO CURSO>-<AÑO>-<4 dígitos>, único. |  | BD |  |
| **RN-CER-04** | Estados: vigente; por_vencer cuando faltan ≤ 30 días; vencido al pasar vence_en (job diario 00:05 hora de Lima). |  | JOB |  |
| **RN-CER-05** | Al pasar a por_vencer se crea la matrícula de recertificación y se avisa al trabajador y al admin. |  | JOB |  |
| **RN-CER-06** | Un certificado solo lo revoca el superadmin, con motivo; queda auditado y la verificación pública muestra «Revocado». |  | API |  |
| **RN-CER-07** | Estado de la calificación (pantalla Calificaciones): Aprobado, Por vencer, Vencido, Desaprobado, En curso, No iniciado. «Requieren acción» = Vencido + Desaprobado + Por vencer. |  | API |  |
| **RN-CER-08** | El Excel de calificaciones trae una fila por trabajador y curso con: DNI, trabajador, cargo, sede, curso, obligatorio, avance %, nota final, intentos, estado, fecha de evaluación, vence, días para vencer y certificado. Siempre exporta todo; la exportación filtrada es aparte (CSV). |  | API+JOB |  |
| **RN-CER-09** | Exportaciones de más de 5,000 filas se generan en cola y se avisan por correo con enlace que vence en 24 horas. |  | JOB |  |

## ENC · Encuestas de satisfacción

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-ENC-01** | Toda pregunta de encuesta tiene texto (10–200 caracteres), tipo de respuesta (estrellas, caritas o NPS 0–10) y una categoría de evaluación obligatoria. | Mensaje: «Elige la categoría de evaluación de la pregunta.» | API+UI | 422 |
| **RN-ENC-02** | Categorías: 2–50 caracteres, únicas por empresa. No se puede eliminar una categoría con preguntas asignadas. |  | API | 409 |
| **RN-ENC-03** | Una encuesta tiene de 1 a 10 preguntas; se recomienda máximo 6 (la UI avisa a partir de 7). El comentario libre final siempre se incluye. |  | API+UI | 422 |
| **RN-ENC-04** | Disparadores: al terminar el curso, al aprobar el examen o al emitir el certificado (uno o varios). |  | API |  |
| **RN-ENC-05** | Se envía una sola vez por trabajador y curso: el primer disparador que ocurra crea el envío; los siguientes se ignoran. | Índice único (encuesta_id, usuario_id, curso_id). | BD |  |
| **RN-ENC-06** | El enlace es personal (token aleatorio de 256 bits), no pide contraseña, vence a los 15 días y sirve para una sola respuesta. | Pantalla: «Esta encuesta ya fue respondida» / «Este enlace venció». | API | 410 |
| **RN-ENC-07** | Recordatorio opcional a los 2, 3 o 5 días si no respondió; máximo 1. |  | JOB |  |
| **RN-ENC-08** | Rangos válidos: estrellas 1–5, caritas 1–3, NPS 0–10. Todas las preguntas son obligatorias; el comentario es opcional (máx. 1,000). |  | API | 422 |
| **RN-ENC-09** | Promedio por categoría: se normaliza cada respuesta a escala 0–1 (estrellas/5, caritas/3, NPS/10), se promedia por categoría y se muestra sobre 5. |  | API |  |
| **RN-ENC-10** | NPS = % promotores (9–10) − % detractores (0–6), sobre respuestas NPS. |  | API |  |
| **RN-ENC-11** | Las respuestas son privadas: las ven el admin de la empresa y NOVIT; nunca otros trabajadores. Los comentarios se muestran con nombre corto (Nombre + inicial). |  | API |  |
| **RN-ENC-12** | Por WhatsApp solo se envía a trabajadores con acepta_whatsapp = true y con la plantilla aprobada encuesta_satisfaccion. |  | JOB |  |

## COM · Comunidades

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-COM-01** | Publicación: texto 1–2,000 caracteres; imagen opcional JPG/PNG ≤ 5 MB. |  | API | 422 |
| **RN-COM-02** | Solo admin y moderadores pueden publicar anuncios y eventos. Cualquier miembro puede publicar preguntas, encuestas y prácticas. |  | API | 403 |
| **RN-COM-03** | Una pregunta se marca resuelta al elegir mejor respuesta; solo el autor de la pregunta o un moderador puede elegirla. |  | API | 403 |
| **RN-COM-04** | Encuesta rápida: 2 a 4 opciones de 1–60 caracteres; un voto por usuario, modificable hasta su cierre. |  | API | 422 |
| **RN-COM-05** | Evento: fecha futura obligatoria; «Asistiré» se bloquea al llegar a los cupos. | Mensaje: «No quedan cupos.» | API | 409 |
| **RN-COM-06** | Anuncio con confirmación: cada miembro marca «Leído»; el admin ve % de lectura. |  | API |  |
| **RN-COM-07** | Un contenido con 3 reportes abiertos se oculta automáticamente hasta revisión del moderador. |  | API+JOB |  |
| **RN-COM-08** | Comentarios: 1–1,000 caracteres, un nivel de respuesta. |  | API | 422 |

## NOT · Notificaciones

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-NOT-01** | Canal por defecto: WhatsApp si el trabajador aceptó recibirlo; si no, correo; si no tiene ninguno, solo notificación en la app. |  | JOB |  |
| **RN-NOT-02** | No se envían mensajes de 21:00 a 07:00 (hora de Lima), salvo códigos 2FA. |  | JOB |  |
| **RN-NOT-03** | Reintentos ante fallo del proveedor: 3 veces (1, 5 y 30 min). Rebote permanente marca el correo como no válido. |  | JOB |  |
| **RN-NOT-04** | WhatsApp solo con plantillas aprobadas por Meta (fuera de la ventana de 24 h de conversación). |  | JOB |  |
| **RN-NOT-05** | El consentimiento de WhatsApp se registra con fecha; el trabajador puede retirarlo respondiendo «BAJA» o desde su perfil. |  | API |  |

## REP · Reportes

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-REP-01** | El reporte de avance y el informe de encuesta los ven admin_empresa (su empresa), admin_aseguradora (sus empresas) y superadmin. El trabajador no. |  | API | 403 |
| **RN-REP-02** | Reporte programado: frecuencia semanal (lunes 08:00) o mensual (día 1, 08:00); 1 a 10 destinatarios válidos. |  | API | 422 |
| **RN-REP-03** | Los PDF llevan la marca de la aseguradora y «Plataforma operada por NOVIT Learning». |  | JOB |  |

## LEA · Leads FeSeguros

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-LEA-01** | Formulario público: empresa, contacto, correo, celular, rango de trabajadores y aceptación de privacidad obligatorios. Protegido con captcha y límite de 5 envíos por IP por hora. | Mensaje: «Acepta la política de privacidad para continuar.» | API | 422 / 429 |
| **RN-LEA-02** | Si se ingresa RUC se valida (RN-ORG-01); si ya es empresa cliente, el lead se marca y se avisa al asesor. |  | API |  |
| **RN-LEA-03** | Transiciones: nuevo → en_seguimiento → convertido \| descartado. Descartar exige motivo. |  | API | 409 |
| **RN-LEA-04** | Convertir crea la empresa (origen = lead) y su admin inicial con los datos del lead. |  | API |  |
| **RN-LEA-05** | El asesor recibe aviso por correo y WhatsApp al llegar un lead nuevo. El botón WhatsApp abre wa.me con el celular del lead. |  | JOB |  |

## ACT · Activación de trabajadores (autoservicio por DNI)

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-ACT-01** | Pre-matrícula: todo trabajador que llega en la planilla de Emifast sin correo ni celular se crea con estado «pre_matriculado» (origen emifast), queda en planilla_trabajador y se matricula en el curso base «Inducción SST» más sus cursos o ruta (RN-INT-19). No se le envía nada. Requiere DNI, nombres y apellido paterno; el apellido materno se pide a Emifast siempre que exista. | Fila sin apellido paterno → error APELLIDO_REQUERIDO en el lote. | JOB |  |
| **RN-ACT-02** | Enlace de activación: al crear o renovar una póliza se genera un enlace y QR únicos por empresa y póliza (código corto A-Z0-9-, 3–20 caracteres, sin repetir). Emifast lo pide para imprimirlo en la constancia SCTR. Si la póliza vence, el enlace deja de activar cuentas pero sigue llevando al login. | Mensaje con póliza vencida: «La póliza de tu empresa no está vigente. Consulta con tu empresa.» | API | 410 |
| **RN-ACT-03** | Búsqueda por DNI: solo dentro de la planilla vigente de la empresa del enlace. Antes de verificar se muestra únicamente el primer nombre y las iniciales («JUAN A. Q. M.»). Respuestas con tiempo constante. Máximo 10 búsquedas cada 10 minutos por IP y dispositivo. Si el DNI ya está activo se indica que ingrese con DNI + PIN; si no está en la planilla, se ofrece pedir acceso. | Exceso → «Demasiados intentos. Espera unos minutos.» | API | 429 |
| **RN-ACT-04** | Verificación de identidad: el trabajador escribe su segundo apellido (si no tiene, su primer apellido). Se compara sin tildes, mayúsculas ni espacios dobles. 3 errores bloquean la activación de ese DNI 30 minutos y avisan al admin de la empresa. «No soy yo» detiene el proceso y genera la misma alerta. | Mensaje: «El apellido no coincide. Te quedan N intentos.» | API | 401 / 423 |
| **RN-ACT-05** | Correo propio: formato válido (texto@dominio.ext), se guarda en minúsculas. Un mismo correo puede estar verificado como máximo en 2 cuentas de toda la plataforma; al intentar la tercera se rechaza y se avisa al admin de la empresa (evita que un supervisor active a toda la cuadrilla con su correo). Si el trabajador no tiene correo, la pantalla le sugiere crear uno gratis o pedir el modo charla. | Mensaje: «Este correo ya activó 2 cuentas. Usa tu propio correo o pide a tu supervisor el modo charla.» → CORREO_LIMITE | API | 409 |
| **RN-ACT-06** | Código de verificación: 6 dígitos enviado por correo (SES), desde no-responder@ del dominio del portal, con SPF, DKIM y DMARC configurados para no caer en spam. No se usa WhatsApp ni SMS en la activación por costo. Vence a los 10 minutos; solo vale el último; 3 intentos por código; máximo 3 reenvíos por hora por DNI. La pantalla recuerda revisar Spam o Correo no deseado. | Mensaje: «Código incorrecto. Revisa tu correo (también Spam).» / «Ya pediste 3 códigos. Espera una hora.» | API | 401 / 429 |
| **RN-ACT-07** | PIN: 6 dígitos; no todos iguales; no secuencias (123456, 654321); no puede contener 4 dígitos seguidos del DNI; se guarda con argon2id. Login con DNI + PIN; 5 fallos bloquean 15 minutos (RN-SEG-03). «Olvidé mi PIN» envía un código al correo verificado y permite crear uno nuevo. | Mensaje: «Ese PIN es muy fácil de adivinar. Elige otro.» | API | 422 |
| **RN-ACT-08** | Al crear el PIN la cuenta pasa a «activo», se guardan correo y correo_verificado_en, el canal de origen (parámetro o= del enlace: qr_constancia, enlace_empresa, afiche) y la aceptación de la política de privacidad (Ley 29733). El trabajador entra directo a su primer curso. Queda auditado. |  | API |  |
| **RN-ACT-09** | Solicitud de acceso: si el DNI no está en la planilla, el trabajador envía nombres, apellidos, cargo y correo (verificado con código, RN-ACT-06). Solo una solicitud pendiente por empresa y DNI. El admin de la empresa recibe un correo con enlace para aprobar o rechazar. Recordatorio a las 48 h; vence a los 7 días. | Duplicada → «Ya tienes una solicitud en revisión.» | API+JOB | 409 |
| **RN-ACT-10** | Aprobar o rechazar una solicitud: admin_empresa (o supervisor con permiso activacion.aprobar). Al aprobar se crea el usuario (origen solicitud), se matricula en el curso base, se avisa al trabajador por correo y la solicitud queda con inclusion_sctr = pendiente. Al rechazar se avisa al trabajador; el motivo es opcional. |  | API | 403 |
| **RN-ACT-11** | Inclusión SCTR: la aseguradora ve las inclusiones pendientes y las envía a Emifast para cotizar. Cuando Emifast envía una planilla que contiene ese DNI, la solicitud se concilia sola (incluido). Mientras no esté incluido, el trabajador no cuenta en el % de activación. |  | API+JOB |  |
| **RN-ACT-12** | Modo charla: supervisor o admin_empresa crea una charla (curso, sede, fecha, duración 5–240 min) y registra asistentes por DNI de la planilla; un DNI fuera de planilla se rechaza. Al cerrar la charla, la asistencia queda en el registro de capacitaciones. No emite certificado: el certificado exige aprobar la evaluación. | Mensaje: «No está en tu planilla SCTR. Pídele que solicite acceso desde el QR.» | API | 422 |
| **RN-ACT-13** | % de activación = (trabajadores de la planilla vigente activados + registrados en una charla en los últimos 12 meses) ÷ trabajadores en la planilla vigente × 100, redondeado a entero. Se recalcula al instante en el panel y en el job diario de las 02:00. |  | API+JOB |  |
| **RN-ACT-14** | Sello «Capacitación SST al día»: se otorga al llegar al 80 %. Se pierde si pasa 7 días seguidos por debajo del 80 %. El reporte de cumplimiento (registro de capacitaciones de la Ley 29783) se descarga siempre; el sello solo aparece si está otorgado. El reporte aclara que es un reconocimiento de la aseguradora, no una certificación de SUNAFIL. |  | API+JOB |  |
| **RN-ACT-15** | Seguimiento: cada lunes a las 08:00 el admin de la empresa recibe por correo su avance y el mensaje listo para reenviar a los pendientes. Si a los 7 días de emitida la póliza la activación es menor al 15 %, la empresa queda «sin arranque» y se crea una tarea para el ejecutivo de la aseguradora. |  | JOB |  |
| **RN-ACT-16** | Kit de arranque: al emitirse la póliza el admin de la empresa recibe por correo el mensaje para compartir con su equipo (puede reenviarlo desde su propio WhatsApp sin costo para la plataforma) con el enlace corto, el afiche A4 con QR y un enlace a su panel. Es el único contacto que se necesita para arrancar. Ninguna notificación automática de la activación sale por WhatsApp. |  | JOB |  |

## INT · Integraciones

| Código | Regla | Mensaje / error | Capa | HTTP |
| --- | --- | --- | --- | --- |
| **RN-INT-01** | Solo el superadmin configura integraciones. Cada cambio queda auditado. |  | API | 403 |
| **RN-INT-02** | Los secretos se guardan cifrados; «Rotar» genera uno nuevo y el anterior deja de funcionar a las 24 horas. |  | API |  |
| **RN-INT-03** | «Probar conexión» ejecuta una llamada real de prueba y guarda resultado y hora. |  | API |  |
| **RN-INT-04** | Desactivar una integración detiene sus envíos y sincronizaciones; los mensajes en cola quedan cancelados. |  | API |  |
| **RN-INT-05** | Correo: el dominio remitente debe pasar SPF, DKIM y DMARC antes de activarse. |  | API | 422 |
| **RN-INT-06** | WhatsApp: número verificado en Meta; webhook para estados de entrega y respuestas «BAJA». |  | API |  |
| **RN-INT-07** | Token de seguridad: vigencia del código 5 min, 6 dígitos, 3 intentos, recordar dispositivo 30 días (parámetros editables dentro de esos rangos: 3–10 min, 6–8 dígitos). |  | API | 422 |
| **RN-INT-10** | Emifast → Learning: empresas con póliza SCTR vigente de la aseguradora; crea o actualiza la empresa (clave: RUC). |  | JOB |  |
| **RN-INT-11** | Emifast → Learning: trabajadores declarados en planilla SCTR; crea o actualiza el usuario (clave: empresa + DNI) y lo matricula en la ruta de su puesto. Llegan solo con DNI y nombres: quedan pre-matriculados (RN-ACT-01). |  | JOB |  |
| **RN-INT-12** | Emifast → Learning: bajas de planilla desactivan al usuario (RN-USR-06). |  | JOB |  |
| **RN-INT-13** | Learning → Emifast: certificados emitidos (código, nota, fecha, vence) y % de cumplimiento SST por empresa, diario 23:59. |  | JOB |  |
| **RN-INT-14** | Sincronización programada cada 6 horas + webhook en tiempo real; manual con «Sincronizar ahora» (máx. 1 cada 10 min). |  | JOB | 429 |
| **RN-INT-15** | Registros inválidos (p. ej. DNI con letras) no detienen la sincronización: se guardan en sincronizacion_error y la integración pasa a «requiere_revision». |  | JOB |  |
| **RN-INT-17** | La API de entrada para Emifast usa OAuth 2.0 client_credentials (token de 1 hora), firma HMAC-SHA256 del cuerpo en X-Firma e Idempotency-Key por lote: reenviar el mismo lote no duplica nada. | Firma inválida → 401; lote repetido → misma respuesta del primero. | API | 401 |
| **RN-INT-18** | Emifast envía primero el cliente (empresa, upsert por RUC) y luego sus trabajadores en lotes de hasta 1,000 (upsert por empresa + DNI). Si la sede o el puesto no existen se crean. | Lote > 1,000 → 413. | API+JOB | 413 |
| **RN-INT-19** | Matrícula desde Emifast: si el trabajador trae «cursos», se matricula en esos (códigos de curso); si no, en la ruta asignada a su puesto. No se duplican matrículas ni se matricula en cursos aprobados vigentes (RN-PRO-01, RN-RUT-03). Si el trabajador trae correo o celular recibe su invitación (RN-USR-05); si no, queda pre-matriculado y se activa con el enlace de su empresa (RN-ACT-01). |  | JOB |  |
| **RN-INT-20** | Si la empresa no existe al recibir trabajadores, el lote se rechaza completo. | Error EMPRESA_NO_EXISTE → 404. | API | 404 |
| **RN-INT-16** | Leads → cotización SCTR en Emifast: desactivado por defecto; al activarse, cada lead nuevo crea la cotización. |  | JOB |  |
