# Enums y catálogos

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.3 · 12 de diciembre de 2026

75 enums de PostgreSQL derivados del modelo, con la descripción de cada valor.

## 1. Roles

| Código | Rol |
| --- | --- |
| TR | Trabajador |
| SU | Supervisor |
| AE | Admin empresa |
| AA | Admin aseguradora |
| SA | Superadmin NOVIT |
| EF | Emifast (máquina) |
| PUB | Público |

## 2. Enums

### `aseguradora_estado`

Usado en: `aseguradora.estado`

| Valor | Significado |
| --- | --- |
| `activa` |  |
| `suspendida` |  |

### `aseguradora_tipo`

Usado en: `aseguradora.tipo`

| Valor | Significado |
| --- | --- |
| `seguros` | Compañía de seguros: empresas, trabajadores, supervisores y SCTR |
| `iafas` | Institución de aseguramiento en salud: planes, afiliados y asesores de salud. Sin SCTR ni Emifast (T-172 #625) |

### `empresa_tipo`

Usado en: `empresa.tipo`

| Valor | Significado |
| --- | --- |
| `cliente` | Empresa asegurada, con RUC y rubro |
| `plan_salud` | Plan de una IAFAS, sin RUC, rubro ni póliza SCTR (T-172 #625) |

### `parentesco`

Usado en: `usuario.parentesco`

| Valor | Significado |
| --- | --- |
| `conyuge` | Cónyuge o conviviente |
| `hijo` | Hijo o hija mayor de edad |
| `padre_madre` | Padre o madre |
| `otro` |  |

### `empresa_rubro`

Usado en: `empresa.rubro`

| Valor | Significado |
| --- | --- |
| `mineria` |  |
| `construccion` |  |
| `industria` |  |
| `servicios` |  |
| `otro` |  |

### `empresa_origen`

Usado en: `empresa.origen`

| Valor | Significado |
| --- | --- |
| `manual` |  |
| `emifast` |  |
| `lead (RN-INT-12)` |  |

### `empresa_estado`

Usado en: `empresa.estado`

| Valor | Significado |
| --- | --- |
| `activa` |  |
| `suspendida` |  |
| `baja` |  |

### `puesto_nivel`

Usado en: `puesto.nivel`

| Valor | Significado |
| --- | --- |
| `operativo` |  |
| `supervision` |  |
| `jefatura` |  |
| `gerencia` |  |

### `tipo_documento`

Usado en: `usuario.tipo_documento`, `solicitud_acceso.tipo_documento`

| Valor | Significado |
| --- | --- |
| `dni` |  |
| `ce` |  |
| `pasaporte` |  |

### `usuario_estado`

Usado en: `usuario.estado`

| Valor | Significado |
| --- | --- |
| `pre_matriculado` | Llegó en la planilla de Emifast sin correo, o fue aprobado por solicitud; aún no se autoactiva (decisiones #36 y #37) |
| `invitado` | Creado, aún no activa su cuenta |
| `activo` | Puede ingresar |
| `bloqueado` | Bloqueo temporal por intentos |
| `inactivo` | Baja; no ingresa, conserva historial |

### `usuario_origen`

Usado en: `usuario.origen`

| Valor | Significado |
| --- | --- |
| `manual` |  |
| `importacion` |  |
| `emifast` |  |
| `sso` |  |
| `solicitud` |  |

### `idioma`

Usado en: `usuario.idioma`, `subtitulo.idioma`

| Valor | Significado |
| --- | --- |
| `es` |  |
| `qu` | Solo subtítulos; la interfaz queda en español (decisión #47) |

### `canal_2fa`

Usado en: `codigo_verificacion.canal`

| Valor | Significado |
| --- | --- |
| `correo` |  |
| `whatsapp` |  |
| `app` |  |

### `token_acceso_tipo`

Usado en: `token_acceso.tipo`

| Valor | Significado |
| --- | --- |
| `invitacion` | Enlace de activación de la cuenta invitada; vence en 7 días (RN-USR-05, decisión #115) |
| `recuperacion` | Enlace para restablecer la contraseña; vence en 1 hora (RN-SEG-14, decisión #115) |
| `solicitud_aprobada` | Enlace personal del aprobado por solicitud para crear su PIN; vence en 7 días (RN-ACT-10, decisiones #111 y #115). Lo crea la migración de la etapa 3 (T-25, #223) |

### `curso_nivel`

Usado en: `curso.nivel`

| Valor | Significado |
| --- | --- |
| `basico` |  |
| `intermedio` |  |
| `avanzado` |  |

### `curso_estado`

Usado en: `curso.estado`

| Valor | Significado |
| --- | --- |
| `borrador` | En edición; no aparece en el catálogo y se puede eliminar (decisión #157) |
| `publicado` | En el catálogo y admite matrículas; los cambios de contenido de sus lecciones crean versión (decisiones #157 y #158) |
| `archivado` | No admite matrículas nuevas y mantiene las existentes; se puede volver a publicar (RN-CUR-04, decisión #157) |
| `anunciado` | «Próximamente»: se ve en el catálogo y en su ficha; no admite matrículas ni abre lecciones, y no exige los requisitos de publicación (RN-CUR-04, T-172 #625) |

### `leccion_tipo`

Usado en: `leccion.tipo`

| Valor | Significado |
| --- | --- |
| `video` |  |
| `pdf` |  |
| `presentacion` |  |
| `texto` |  |
| `scorm` |  |
| `enlace` | Se completa al abrirlo; único tipo con «Marcar como completada» (decisión #18) |
| `sesion_vivo` | Fuera de esta versión: no aparece en el editor (decisión #18) |

### `recurso_tipo`

Usado en: `recurso.tipo`

| Valor | Significado |
| --- | --- |
| `video` |  |
| `pdf` |  |
| `imagen` |  |
| `scorm` |  |
| `otro` |  |

### `scorm_version`

Usado en: `paquete_scorm.version_scorm`

| Valor | Significado |
| --- | --- |
| `1.2` | SCORM 1.2 (decisión #19) |
| `2004` | SCORM 2004, 3.ª y 4.ª edición (decisión #19) |

### `scorm_estado`

Usado en: `paquete_scorm.estado`

| Valor | Significado |
| --- | --- |
| `procesando` |  |
| `listo` |  |
| `error` |  |

### `ruta_estado`

Usado en: `ruta.estado`

| Valor | Significado |
| --- | --- |
| `borrador` | En edición; no se puede asignar (P-111, #210). |
| `activa` | Matricula a quienes la tienen asignada (P-111, #210). |
| `archivada` | Deja de matricular y no se ve en «Mis rutas»; las matrículas creadas siguen (P-111, #210). |

### `asignacion_tipo`

Usado en: `ruta_asignacion.tipo`

| Valor | Significado |
| --- | --- |
| `puesto` |  |
| `area` |  |
| `sede` |  |
| `usuario` |  |

### `matricula_origen`

Usado en: `matricula.origen`

| Valor | Significado |
| --- | --- |
| `ruta` |  |
| `admin` |  |
| `autoinscripcion` | El trabajador se inscribe solo (POST /me/matriculas, decisión #20) |
| `emifast` |  |
| `recertificacion` | Creada al pasar el certificado a por_vencer; no aplica RN-RUT-03 (decisión #25) |

### `matricula_estado`

Usado en: `matricula.estado`

| Valor | Significado |
| --- | --- |
| `no_iniciado` | Sin abrir lecciones |
| `en_curso` | Con avance < 100 % |
| `completado` | Avance 100 %, falta aprobar |
| `aprobado` | Nota ≥ mínima |
| `desaprobado` | Intentos agotados sin aprobar |
| `vencido` | Certificado vencido |
| `cerrado` | Cerrada sin nota por la baja del trabajador; no se reabre (RN-USR-06, decisión #10) |

### `progreso_estado`

Usado en: `progreso_leccion.estado`

| Valor | Significado |
| --- | --- |
| `pendiente` |  |
| `en_curso` |  |
| `completada` |  |

### `resena_estado`

Usado en: `resena_curso.estado`

| Valor | Significado |
| --- | --- |
| `publicada` |  |
| `oculta (moderación)` |  |

### `pregunta_tipo`

Usado en: `pregunta.tipo`

| Valor | Significado |
| --- | --- |
| `unica` | Opción única: 3–4 alternativas, 1 correcta |
| `multiple` | Opción múltiple: 3–4 alternativas, ≥ 2 correctas |
| `verdadero_falso` | Verdadero / Falso |

### `dificultad`

Usado en: `pregunta.dificultad`

| Valor | Significado |
| --- | --- |
| `facil` |  |
| `media` |  |
| `dificil` |  |

### `pregunta_origen`

Usado en: `pregunta.origen`

| Valor | Significado |
| --- | --- |
| `manual` |  |
| `importacion` |  |

### `importacion_estado`

Usado en: `importacion_banco.estado`

| Valor | Significado |
| --- | --- |
| `validando` |  |
| `lista` |  |
| `importada` |  |
| `fallida` |  |
| `cancelada` |  |

### `politica_repetidas`

Usado en: `importacion_banco.politica_repetidas`

| Valor | Significado |
| --- | --- |
| `omitir` |  |
| `reemplazar` |  |

### `fila_estado`

Usado en: `importacion_fila.estado`

| Valor | Significado |
| --- | --- |
| `valida` |  |
| `repetida` |  |
| `error` |  |

### `intento_estado`

Usado en: `intento.estado`

| Valor | Significado |
| --- | --- |
| `en_curso` | Abierto; uno solo por matrícula, garantizado por un índice único parcial (RN-EVA-07, decisión #182) |
| `enviado` |  |
| `expirado` | Cerrado por tiempo límite o a las 24 h sin límite; consume intento (decisión #22) |
| `anulado` | Anulado por un admin con motivo; no consume intento (decisión #22) |

### `repaso_alcance`

Usado en: `repaso_config.alcance`

| Valor | Significado |
| --- | --- |
| `todos` | Todos los cursos publicados |
| `alto_riesgo` | Solo los cursos marcados como de alto riesgo |
| `elegidos` | Los de curso_ids |

### `repaso_estado`

Usado en: `repaso.estado`

| Valor | Significado |
| --- | --- |
| `pendiente` | Por responder |
| `respondido` | Respondió todas las preguntas |
| `no_respondido` | Pasó el plazo |

### `practica_quien_registra`

Usado en: `practica_config.quien_registra`

| Valor | Significado |
| --- | --- |
| `supervisor_y_admin` | El supervisor, en sus sedes, y el admin de empresa |
| `supervisor` | Solo el supervisor; la de un supervisor la registra el admin de empresa |

### `practica_vigencia`

Usado en: `practica_config.vigencia`

| Valor | Significado |
| --- | --- |
| `certificado` | Vence con el certificado del curso (1 año) |
| `seis_meses` | Vence a los 6 meses, sin pasar del certificado |

### `practica_resultado`

Usado en: `practica.resultado`

| Valor | Significado |
| --- | --- |
| `demostrada` | Hizo bien todos los pasos |
| `por_reforzar` | Al menos un paso quedó «A reforzar» |

### `certificado_estado`

Usado en: `certificado.estado`

| Valor | Significado |
| --- | --- |
| `vigente` | Dentro de vigencia |
| `por_vencer` | Faltan ≤ N días, con N = empresa.alerta_vencimiento_dias (30 por defecto) (RN-CER-04, decisión #26) |
| `vencido` | Pasó vence_en |
| `revocado` | Anulado por superadmin |

### `exportacion_tipo`

Usado en: `exportacion.tipo`

| Valor | Significado |
| --- | --- |
| `calificaciones_xlsx` |  |
| `calificaciones_csv` |  |
| `reporte_avance_pdf` |  |
| `informe_encuesta_pdf` |  |
| `reporte_avance_xlsx` | Excel del reporte de avance, con las hojas «Indicadores» y «Trabajadores» (P-101, #199). |

### `trabajo_estado`

Usado en: `exportacion.estado`, `ejecucion_reporte.estado`, `sincronizacion_emifast.estado`

| Valor | Significado |
| --- | --- |
| `pendiente` |  |
| `procesando` |  |
| `lista` |  |
| `fallida` |  |

### `disparador_encuesta`

Usado en: `encuesta.disparadores`, `envio_encuesta.disparador`

| Valor | Significado |
| --- | --- |
| `al_terminar_curso` |  |
| `al_aprobar_examen` |  |
| `al_emitir_certificado` |  |

### `canal_envio`

Usado en: `encuesta.canales`, `plantilla_mensaje.canal`, `envio_mensaje.canal`, `reporte_programado.canal`

| Valor | Significado |
| --- | --- |
| `correo` |  |
| `whatsapp` |  |

### `tipo_respuesta_encuesta`

Usado en: `pregunta_encuesta.tipo_respuesta`

| Valor | Significado |
| --- | --- |
| `estrellas` | 1 a 5 |
| `caritas` | 1 a 3 (😞 😐 😀) |
| `nps` | 0 a 10 |

### `envio_encuesta_estado`

Usado en: `envio_encuesta.estado`

| Valor | Significado |
| --- | --- |
| `programado` |  |
| `enviado` |  |
| `abierto` |  |
| `respondido` |  |
| `vencido` |  |

### `canal_respuesta`

Usado en: `respuesta_encuesta.canal_respuesta`

| Valor | Significado |
| --- | --- |
| `enlace` |  |
| `plataforma` | Respondida dentro de la plataforma con GET · POST /me/encuestas/{envio_id} (P-114, #213). |

### `comunidad_tipo`

Usado en: `comunidad.tipo`

| Valor | Significado |
| --- | --- |
| `tema` |  |
| `sede` |  |
| `curso` |  |

### `comunidad_estado`

Usado en: `comunidad.estado`

| Valor | Significado |
| --- | --- |
| `activa` | Visible para sus miembros, que publican e interactúan en ella (decisión #112) |
| `archivada` | No aparece para trabajadores ni supervisores; el admin la ve con el filtro estado y su contenido queda solo de lectura (RN-COM-09, decisión #112) |

### `miembro_rol`

Usado en: `miembro_comunidad.rol`

| Valor | Significado |
| --- | --- |
| `miembro` |  |
| `moderador` |  |

### `publicacion_tipo`

Usado en: `publicacion.tipo`

| Valor | Significado |
| --- | --- |
| `pregunta` |  |
| `anuncio` |  |
| `encuesta` |  |
| `evento` |  |
| `practica` |  |

### `publicacion_estado`

Usado en: `publicacion.estado`, `comentario.estado`

| Valor | Significado |
| --- | --- |
| `publicada` |  |
| `oculta` | 3 reportes abiertos (RN-COM-07) o un reporte marcado «Revisado»; el autor ve «Oculto por moderación» (P-132, #253). |
| `eliminada` | La eliminó su autor, el admin_empresa o un moderador (DELETE /publicaciones/{id}); el comentario usa eliminado_en (P-132, #253). |

### `motivo_reporte`

Usado en: `reporte_contenido.motivo`

| Valor | Significado |
| --- | --- |
| `ofensivo` |  |
| `informacion_falsa` |  |
| `spam` |  |
| `otro` |  |

### `reporte_estado`

Usado en: `reporte_contenido.estado`

| Valor | Significado |
| --- | --- |
| `abierto` |  |
| `revisado` |  |
| `descartado` |  |

### `motivo_puntos`

Usado en: `registro_puntos.motivo`

| Valor | Significado |
| --- | --- |
| `leccion` |  |
| `curso_aprobado` |  |
| `racha` |  |
| `comunidad` |  |

### `envio_estado`

Usado en: `envio_mensaje.estado`

| Valor | Significado |
| --- | --- |
| `en_cola` |  |
| `enviado` |  |
| `entregado` |  |
| `leido` |  |
| `rebotado` |  |
| `fallido` |  |
| `cancelado` | Envío en cola de una integración desactivada (RN-INT-04, P-104 #202) o de una empresa suspendida (RN-ORG-03, P-126 #227); no se reintenta. |

### `evento_automatizacion`

Usado en: `automatizacion.evento`

| Valor | Significado |
| --- | --- |
| `matricula_creada` |  |
| `curso_por_vencer` |  |
| `certificado_por_vencer` |  |
| `inactividad` |  |
| `curso_desaprobado` |  |

### `reporte_tipo`

Usado en: `reporte_programado.tipo`

| Valor | Significado |
| --- | --- |
| `avance` |  |
| `encuesta` |  |
| `calificaciones` |  |

### `frecuencia`

Usado en: `reporte_programado.frecuencia`

| Valor | Significado |
| --- | --- |
| `semanal` |  |
| `mensual` |  |

### `formato_reporte`

Usado en: `reporte_programado.formato`

| Valor | Significado |
| --- | --- |
| `pdf` |  |
| `excel` |  |
| `pdf_excel` |  |

### `rango_trabajadores`

Usado en: `lead.rango_trabajadores`

| Valor | Significado |
| --- | --- |
| `1_10` |  |
| `11_50` |  |
| `51_200` |  |
| `201_500` |  |
| `mas_500` |  |

### `lead_estado`

Usado en: `lead.estado`

| Valor | Significado |
| --- | --- |
| `nuevo` | Sin atender |
| `en_seguimiento` | Asesor en contacto |
| `convertido` | Se creó la empresa |
| `descartado` | Con motivo |

### `poliza_estado`

Usado en: `poliza_sctr.estado`

| Valor | Significado |
| --- | --- |
| `vigente` |  |
| `vencida` |  |
| `anulada` |  |

### `canal_activacion`

Usado en: `activacion.canal_origen`

| Valor | Significado |
| --- | --- |
| `qr_constancia` |  |
| `enlace_empresa` |  |
| `afiche` |  |
| `directo` |  |
| `solicitud` |  |

### `activacion_paso`

Usado en: `activacion.paso`

| Valor | Significado |
| --- | --- |
| `dni` |  |
| `identidad` |  |
| `correo` |  |
| `codigo` |  |
| `pin` |  |
| `completada` |  |
| `bloqueada` |  |

### `solicitud_estado`

Usado en: `solicitud_acceso.estado`

| Valor | Significado |
| --- | --- |
| `pendiente` |  |
| `aprobada` |  |
| `rechazada` |  |
| `vencida` |  |

### `inclusion_estado`

Usado en: `solicitud_acceso.inclusion_sctr`

| Valor | Significado |
| --- | --- |
| `no_aplica` |  |
| `pendiente` |  |
| `enviada_emifast` |  |
| `incluido` |  |
| `descartado (RN-ACT-11)` |  |

### `charla_estado`

Usado en: `charla.estado`

| Valor | Significado |
| --- | --- |
| `abierta` |  |
| `cerrada` |  |
| `anulada` |  |

### `charla_tipo`

Usado en: `charla.tipo`

| Valor | Significado |
| --- | --- |
| `induccion` | Como en la RM 050-2013-TR (decisión #40, P-119 #218). |
| `capacitacion` |  |
| `entrenamiento` |  |
| `simulacro` |  |

### `sello_estado`

Usado en: `sello_cumplimiento.estado`

| Valor | Significado |
| --- | --- |
| `en_progreso` |  |
| `otorgado` |  |
| `perdido` |  |

### `integracion_tipo`

Usado en: `integracion.tipo`

| Valor | Significado |
| --- | --- |
| `correo` |  |
| `whatsapp` |  |
| `emifast` |  |
| `token_2fa` |  |

### `integracion_estado`

Usado en: `integracion.estado`

| Valor | Significado |
| --- | --- |
| `conectada` |  |
| `requiere_revision` |  |
| `desactivada` |  |

### `sync_origen`

Usado en: `sincronizacion_emifast.origen`

| Valor | Significado |
| --- | --- |
| `programada` |  |
| `manual` |  |
| `webhook` |  |

### `lote_tipo`

Usado en: `lote_emifast.tipo`

| Valor | Significado |
| --- | --- |
| `empresa` |  |
| `trabajadores` |  |
| `bajas` |  |

### `lote_estado`

Usado en: `lote_emifast.estado`

| Valor | Significado |
| --- | --- |
| `recibido` |  |
| `procesando` |  |
| `procesado` |  |
| `procesado_con_errores` |  |
| `rechazado` | Sin uso: un envío rechazado no guarda lote (P-145, #281). |

### `sso_proveedor`

Usado en: `conexion_sso.proveedor`

| Valor | Significado |
| --- | --- |
| `microsoft` | Microsoft Entra ID, con la aplicación de NOVIT; exige xms_edov = true (RN-SEG-10, decisión #132). |
| `google` | Google, con la aplicación de NOVIT; exige email_verified = true (RN-SEG-10, decisión #132). |

## 3. Estados en la exportación de calificaciones

| Estado en Excel | Regla |
| --- | --- |
| Aprobado | el certificado más reciente del curso está vigente (P-96, #194) |
| Por vencer | el certificado más reciente está por_vencer, aunque exista la matrícula de recertificación (P-96, #194) |
| Vencido | el certificado más reciente está vencido, o revocado: entonces la columna Certificado dice «Revocado» (P-97 #195, P-128 #231) |
| Desaprobado | matrícula desaprobado, o completado con al menos un intento calificado y mejor nota < nota mínima; agrega «Puede volver a rendir el {fecha}» (decisión #29) |
| En curso | en_curso, o completado sin intentos (decisión #29) |
| No iniciado | no_iniciado |

## 4. Permisos por rol

Matriz aprobada por NOVIT (decisión #58). Sin roles personalizados (decisión #6). Alcance: propio = sus datos · sede = las sedes asignadas al supervisor en sus roles (usuario_rol.sede_id; si tiene varias, la suma, P-154 #316) · empresa = su empresa · aseguradora = las empresas de su aseguradora · todo = toda la plataforma · comunidades que modera = las comunidades donde el trabajador es moderador (miembro_comunidad.rol = moderador, decisión #113) · — = sin permiso. Un registro fuera del alcance responde 404 y una función sin permiso, 403 (decisión #9). Un supervisor o admin que también se capacita lleva además el rol trabajador; los permisos se suman.

| Permiso | TR | SU | AE | AA | SA | Endpoints | Notas |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `usuario.gestionar` | — | — | empresa | — | todo | POST /usuarios, PATCH /usuarios/{id}, POST /usuarios/{id}/desactivar, POST /usuarios/{id}/reenviar-invitacion, GET /roles · /permisos | Solo el superadmin asigna admin_aseguradora y superadmin. El admin_empresa asigna trabajador, supervisor y admin_empresa (decisión #100). El admin_aseguradora, sin esta clave, usa POST /usuarios/{id}/reenviar-invitacion solo con los admin_empresa de sus empresas, desde «Clientes» (P-168 #368). |
| `usuario.importar` | — | — | empresa | — | todo | POST /usuarios/importaciones, GET /usuarios/importaciones/{id} |  |
| `curso.gestionar` | — | — | empresa | — | todo | POST /cursos, PATCH · DELETE /cursos/{id}, POST /cursos/{id}/archivar, POST · PATCH · DELETE /cursos/{id}/modulos · /modulos/{id}/lecciones, POST /recursos/subidas, GET /recursos/{id}, POST /scorm, POST /recursos/{id}/subtitulos, DELETE /subtitulos/{id}, GET /gestion/cursos, GET /gestion/cursos/{id}, GET /gestion/categorias, GET /cursos con ?estado (borrador o archivado) | El admin_empresa, solo en los cursos propios de su empresa; en la lista del editor ve también los del catálogo general publicados o archivados, solo de lectura (decisiones #157, #159, #168 y #171). «Catálogo global» de la consola usa GET /gestion/cursos?catalogo=general, solo el superadmin (P-139, #260). |
| `curso.publicar` | — | — | empresa | — | todo | POST /cursos/{id}/publicar | Igual que curso.gestionar. |
| `banco.gestionar` | — | — | empresa | — | todo | GET /bancos, GET /bancos/{id}/preguntas, POST /bancos/{id}/preguntas, PATCH · DELETE /preguntas/{id} | En cursos del catálogo general solo el superadmin (decisión #21). |
| `banco.importar` | — | — | empresa | — | todo | GET /bancos/plantilla.xlsx, POST /bancos/{id}/importaciones, GET /importaciones/{id}, POST /importaciones/{id}/confirmar, POST /importaciones/{id}/cancelar, GET /importaciones/{id}/errores.xlsx | Igual que banco.gestionar. POST /importaciones/{id}/cancelar, decisión #159. |
| `evaluacion.configurar` | — | — | empresa | — | todo | GET · PUT /cursos/{id}/evaluacion | Igual que banco.gestionar: en cursos del catálogo general, 403 SIN_PERMISO al admin_empresa (decisión #176). |
| `evaluacion.intento_extra` | — | — | empresa | — | todo | POST /matriculas/{id}/intento-extra |  |
| `evaluacion.anular_intento` | — | — | empresa | — | todo | POST /intentos/{id}/anular | Derivada de la columna Roles de la API (método de la decisión #6). |
| `calificacion.ver` | — | sede | empresa | aseguradora | todo | GET /calificaciones/resumen, GET /calificaciones | En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `calificacion.exportar` | — | — | empresa | aseguradora | todo | POST /calificaciones/exportaciones, GET /exportaciones/{id} | Para el admin_aseguradora y el superadmin la exportación es de una empresa, con empresa_id; solo quien la pidió ve GET /exportaciones/{id} (P-99 #197, P-128 #231). En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `encuesta.configurar` | — | — | empresa | — | todo | GET · PUT /encuestas/actual, GET · POST · PATCH · DELETE /encuestas/categorias |  |
| `encuesta.ver_resultados` | — | — | empresa | aseguradora (solo promedios, NPS e informe) | todo | GET /encuestas/resultados, POST /encuestas/informe | Sin comentarios ni respuestas individuales para la aseguradora. En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `comunidad.moderar` | comunidades que modera | sede | empresa | — | — | GET · PATCH /reportes-contenido | El supervisor modera solo en su sede (decisión #44), es decir, las comunidades de tipo sede de las sedes de sus roles (usuario_rol.sede_id; todas si tiene varias), aunque no sea miembro (P-158, #322); en las de tema y de curso es un miembro más, salvo que el admin lo nombre moderador (P-132, #253); el trabajador, solo en las comunidades donde es moderador (miembro_comunidad.rol = moderador). Nadie resuelve los reportes de su propio contenido: 403 SIN_PERMISO (decisión #113). |
| `comunidad.gestionar` | — | — | empresa | — | — | POST · PATCH · DELETE /comunidades, GET · POST · DELETE /comunidades/{id}/miembros, GET · POST · DELETE /comunidades/{id}/moderadores | Derivada de la columna Roles de la API (método de la decisión #6); la API no da este permiso al superadmin. |
| `reporte.ver` | — | sede | empresa | aseguradora | todo | GET /reportes/avance, GET /reportes/cursos, GET /reportes/certificados, GET /repasos/resultados, GET /practicas/reporte | En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `tablero.ver` | — | sede | empresa | aseguradora | todo | GET /tablero | Derivada de la columna Roles de la API (método de la decisión #6). En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `reporte.programar` | — | — | empresa | — | todo | GET · POST · DELETE /reportes/programados |  |
| `lead.gestionar` | — | — | — | aseguradora | todo | GET /leads, GET /leads/{id}, PATCH /leads/{id}, POST /leads/{id}/notas, POST /leads/{id}/convertir, GET /leads/exportar.csv | GET /leads/{id}, P-137 (#258). El superadmin reasigna, pero no queda como asesor (P-137, #258). |
| `integracion.gestionar` | — | — | — | — | todo | GET /integraciones, PATCH /integraciones/{tipo}, POST /integraciones/{tipo}/probar · /rotar · /revelar, POST /integraciones/emifast/sincronizar, GET /integraciones/emifast/sincronizaciones | «Mostrar» exige además 2FA de menos de 10 minutos (RN-SEG-11). |
| `certificado.revocar` | — | — | — | — | todo | POST /certificados/{id}/revocar |  |
| `activacion.aprobar` | — | sede, solo si el admin lo habilita | empresa | — | — | POST /activacion/solicitudes/{id}/aprobar · /rechazar | Empieza desactivado; el admin lo habilita a cada supervisor (usuario_rol.aprueba_activacion) y queda auditado. |
| `empresa.listar` | — | — | — | aseguradora | todo | GET /empresas |  |
| `empresa.crear` | — | — | — | aseguradora | todo | POST /empresas, POST /empresas/{id}/admin | «Nombrar admin» de una empresa sin admin_empresa activo o invitado, desde el detalle de «Clientes» (P-156, #320). |
| `empresa.ver` | — | — | empresa | aseguradora | todo | GET /empresas/{id} |  |
| `empresa.configurar` | — | — | empresa | aseguradora | todo | PATCH /empresas/{id}, GET · PUT · DELETE /repasos/configuracion, GET · PUT · DELETE /practicas/configuracion | No edita los colores ni la marca de la aseguradora (RN-ORG-07). Incluye el logo de la empresa, con auditoría (P-117, #216). |
| `empresa.suspender` | — | — | — | — | todo | POST /empresas/{id}/suspender | Solo el superadmin suspende o reactiva empresas. Suspender exige motivo (P-136, #257). |
| `organizacion.gestionar` | — | — | empresa | — | todo | POST · PATCH · DELETE /sedes · /areas · /puestos | La lectura (GET) la tienen también el supervisor y el admin_aseguradora según su alcance; el supervisor ve todas las áreas y puestos de su empresa. |
| `usuario.ver` | — | sede | empresa | aseguradora | todo | GET /usuarios | En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `ruta.gestionar` | — | — | empresa | — | todo | GET · POST · PATCH /rutas, POST /rutas/{id}/asignaciones, GET /rutas/{id}/asignaciones, DELETE /rutas/{id}/asignaciones/{asignacion_id} | P-111 (#210). |
| `matricula.gestionar` | — | — | empresa | — | todo | POST /matriculas, GET /cursos/{id}/matriculas | GET /cursos/{id}/matriculas, decisión #182. En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `certificado.ver` | propio | — | empresa | — | todo | GET /certificados/{id}/pdf, GET /certificados, POST /certificados/{id}/reenviar | La lista y el reenvío del admin, sin dárselos al supervisor ni al admin_aseguradora (P-98, #196). En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `automatizacion.gestionar` | — | — | empresa | — | todo | GET · POST · PATCH /automatizaciones, GET /envios, POST /recordatorios | POST /recordatorios: recordatorio manual de Usuarios, Reportes y Certificados (RN-NOT-07, T-79 #434, P-180 #443). |
| `plantilla.gestionar` | — | — | empresa | aseguradora | todo | GET · PATCH /plantillas-correo, PATCH /plantillas-correo/{clave}, POST /plantillas-correo/{clave}/prueba, POST /plantillas-correo/{clave}/restablecer, PATCH /plantillas-correo/modo-pruebas, GET /plantillas-correo/historial | Correos por rol (RN-NOT-08, T-135 #562). El texto, restablecer, el modo de pruebas y el historial, solo el superadmin. |
| `practica.registrar` | — | sede | empresa | — | — | GET /practicas, GET /practicas/{usuario_id}/{curso}, POST /practicas | Nadie registra la suya; la de un supervisor, solo el admin de empresa (RN-PRA-05). La clave la agregó T-170 (#621) con su migración. |
| `reporte.exportar` | — | — | empresa | aseguradora | todo | POST /reportes/avance/pdf, GET /reportes/cumplimiento-sunafil, POST /reportes/avance/excel | El supervisor no exporta (P-101, #199). Para el admin_aseguradora la exportación es de una empresa, con empresa_id (P-99, #197). En una IAFAS, RN-SEG-15 limita lo que ven el admin de empresa y el supervisor (T-172 #625). |
| `activacion.ver` | — | sede | empresa | aseguradora | todo | GET /activacion/resumen, GET /activacion/trabajadores, GET /activacion/solicitudes |  |
| `activacion.desbloquear` | — | — | empresa | — | todo | POST /activacion/trabajadores/{usuario_id}/desbloquear |  |
| `activacion.reenviar_enlace` | — | sede | empresa | — | — | POST /activacion/trabajadores/{usuario_id}/reenviar-enlace |  |
| `activacion.kit` | — | — | empresa | aseguradora | todo | GET /activacion/kit |  |
| `charla.gestionar` | — | sede | empresa | — | — | GET /charlas, GET /charlas/{id}, POST /charlas, POST · DELETE /charlas/{id}/asistentes, POST /charlas/{id}/cerrar, GET /charlas/{id}/lista-asistencia, POST · GET /charlas/{id}/lista-firmada, POST /charlas/{id}/anular | P-119 (#218) y supuesto 2 de P-125 (#225). Consultas, lista de asistencia y descarga de la lista firmada, P-150 (#303). |
| `activacion.aseguradora` | — | — | — | aseguradora | todo | GET /aseguradora/activacion, POST /aseguradora/empresas/{empresa_id}/kit, POST /aseguradora/inclusiones/enviar-emifast, POST /aseguradora/inclusiones/{id}/descartar, POST /aseguradora/planilla-excel/revision, POST /aseguradora/planilla-excel, GET /aseguradora/planilla-excel/{id} | P-120 (#219). Reenviar kit, P-149 (#295). Cargar por Excel, T-167 (#614). |
| `sso.gestionar` | — | — | empresa | — | todo | GET · POST · PATCH · DELETE /sso (decisión #8) |  |
| `equipo.gestionar` | — | — | — | — | todo | GET · POST /consola/usuarios, POST /consola/usuarios/{id}/desactivar, POST /consola/usuarios/{id}/reenviar-invitacion | «Equipo» de la consola: crear, desactivar y reinvitar a los admin_aseguradora y superadmin (P-157 #321, HU-S06 #325). La clave la agregó HU-S06 con su migración. |

Funciones sin clave de permiso (se controlan por rol y alcance): sesión, `GET /me`, notificaciones y el catálogo de cursos (los 5 roles); cambiar contraseña y editar perfil (los 5 roles); reproducir lecciones y leer reseñas (TR, SU, AE, SA); mis matrículas, Inicio (`GET /me/inicio`, decisión #180), autoinscripción, rutas, progreso, notas, reseña, intentos (con `GET /matriculas/{id}/evaluacion` y `GET /intentos/{id}`, decisión #159) y certificados (TR); ver un intento rendido con sus correctas, `GET /intentos/{id}` (AE, SA, decisión #182); participar en comunidades, con `POST /comunidades/{id}/imagenes`, `DELETE /publicaciones/{id}`, `DELETE /comentarios/{id}`, `DELETE /publicaciones/{id}/asistencia` y `GET /comunidades/ranking` (TR, SU, AE, P-132 #253); `GET · PATCH /me/preferencias` (TR, SU, AE y AA, P-135 #256); cambiar el PIN, `POST /me/pin`, y los logros y el rendimiento propios, `GET /me/logros` y `GET /me/rendimiento` (TR, P-133 #254, P-134 #255); responder la encuesta dentro de la plataforma, `GET /me/encuestas/pendientes` y `GET · POST /me/encuestas/{envio_id}` (TR, P-114 #213); avisos de los proveedores, `GET · POST /webhooks/whatsapp` y `POST /webhooks/correo`, con la firma de cada proveedor (P-106, #204); endpoints públicos (PUB) y API de entrada de Emifast (token `emifast:write`).

Las claves `evaluacion.anular_intento`, `tablero.ver` y `comunidad.gestionar` se derivaron de la columna Roles de la API, con el método de la decisión #6.
