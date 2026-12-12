# Enums y catálogos

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.2 · 10 de diciembre de 2026

64 enums de PostgreSQL derivados del modelo, con la descripción de cada valor.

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

Usado en: `usuario.tipo_documento`

| Valor | Significado |
| --- | --- |
| `dni` |  |
| `ce` |  |
| `pasaporte` |  |

### `usuario_estado`

Usado en: `usuario.estado`

| Valor | Significado |
| --- | --- |
| `pre_matriculado` | Llegó en la planilla de Emifast; aún no se autoactiva |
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
| `qu` |  |

### `canal_2fa`

Usado en: `codigo_verificacion.canal`

| Valor | Significado |
| --- | --- |
| `correo` |  |
| `whatsapp` |  |
| `app` |  |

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
| `borrador` |  |
| `publicado` |  |
| `archivado` |  |

### `leccion_tipo`

Usado en: `leccion.tipo`

| Valor | Significado |
| --- | --- |
| `video` |  |
| `pdf` |  |
| `presentacion` |  |
| `texto` |  |
| `scorm` |  |
| `enlace` |  |
| `sesion_vivo` |  |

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
| `1` |  |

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
| `borrador` |  |
| `activa` |  |
| `archivada` |  |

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
| `autoinscripcion` |  |
| `emifast` |  |
| `recertificacion` |  |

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
| `en_curso` |  |
| `enviado` |  |
| `expirado` |  |
| `anulado` |  |

### `certificado_estado`

Usado en: `certificado.estado`

| Valor | Significado |
| --- | --- |
| `vigente` | Dentro de vigencia |
| `por_vencer` | Faltan ≤ 30 días |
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
| `plataforma` |  |

### `comunidad_tipo`

Usado en: `comunidad.tipo`

| Valor | Significado |
| --- | --- |
| `tema` |  |
| `sede` |  |
| `curso` |  |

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

Usado en: `publicacion.estado`

| Valor | Significado |
| --- | --- |
| `publicada` |  |
| `oculta` |  |
| `eliminada` |  |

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
| `rechazado` |  |

### `sso_proveedor`

Usado en: `conexion_sso.proveedor`

| Valor | Significado |
| --- | --- |
| `microsoft` |  |
| `google` |  |

## 3. Estados en la exportación de calificaciones

| Estado en Excel | Regla |
| --- | --- |
| Aprobado | aprobado + certificado vigente |
| Por vencer | certificado por_vencer |
| Vencido | certificado vencido |
| Desaprobado | matrícula desaprobado |
| En curso | en_curso o completado |
| No iniciado | no_iniciado |
