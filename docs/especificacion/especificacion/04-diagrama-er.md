# Diagrama entidad-relación

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.3 · 12 de diciembre de 2026

Generado desde las llaves foráneas del modelo de datos. Se ve como diagrama en GitHub (Mermaid).


## 1. Organización e identidad

```mermaid
erDiagram
    area ||--o{ usuario : "area_id"
    aseguradora ||--o{ empresa : "aseguradora_id"
    aseguradora ||--o{ usuario : "aseguradora_id"
    curso ||--o{ aseguradora : "curso_base_id"
    empresa ||--o{ area : "empresa_id"
    empresa ||--o{ puesto : "empresa_id"
    empresa ||--o{ rol : "empresa_id"
    empresa ||--o{ sede : "empresa_id"
    empresa ||--o{ token_acceso : "empresa_id"
    empresa ||--o{ usuario : "empresa_id"
    permiso ||--o{ rol_permiso : "permiso_id"
    puesto ||--o{ usuario : "puesto_id"
    rol ||--o{ rol_permiso : "rol_id"
    rol ||--o{ usuario_rol : "rol_id"
    sede ||--o{ usuario : "sede_id"
    sede ||--o{ usuario_rol : "sede_id"
    usuario ||--o{ cambio_correo : "usuario_id"
    usuario ||--o{ codigo_verificacion : "usuario_id"
    usuario ||--o{ dispositivo_confiable : "usuario_id"
    usuario ||--o{ sesion_acceso : "usuario_id"
    usuario ||--o{ token_acceso : "emitido_por"
    usuario ||--o{ token_acceso : "usuario_id"
    usuario ||--o{ usuario : "whatsapp_registrado_por"
    usuario ||--o{ usuario_rol : "usuario_id"
```

## 2. Catálogo y contenido

```mermaid
erDiagram
    categoria ||--o{ curso : "categoria_id"
    curso ||--o{ modulo : "curso_id"
    empresa ||--o{ curso : "empresa_id"
    empresa ||--o{ recurso : "empresa_id"
    leccion ||--o{ leccion_material : "leccion_id"
    modulo ||--o{ leccion : "modulo_id"
    recurso ||--o{ leccion : "recurso_id"
    recurso ||--o{ leccion_material : "recurso_id"
    recurso ||--o{ paquete_scorm : "recurso_id"
    recurso ||--o{ subtitulo : "recurso_id"
```

## 3. Rutas de aprendizaje

```mermaid
erDiagram
    curso ||--o{ ruta_curso : "curso_id"
    empresa ||--o{ ruta : "empresa_id"
    ruta ||--o{ ruta_asignacion : "ruta_id"
    ruta ||--o{ ruta_curso : "ruta_id"
```

## 4. Matrícula y progreso

```mermaid
erDiagram
    curso ||--o{ matricula : "curso_id"
    curso ||--o{ resena_curso : "curso_id"
    empresa ||--o{ matricula : "empresa_id"
    leccion ||--o{ nota_personal : "leccion_id"
    leccion ||--o{ progreso_leccion : "leccion_id"
    leccion ||--o{ scorm_ejecucion : "leccion_id"
    matricula ||--o{ progreso_leccion : "matricula_id"
    matricula ||--o{ scorm_ejecucion : "matricula_id"
    usuario ||--o{ matricula : "usuario_id"
    usuario ||--o{ nota_personal : "usuario_id"
    usuario ||--o{ resena_curso : "usuario_id"
```

## 5. Banco de preguntas y evaluación

```mermaid
erDiagram
    banco_preguntas ||--o{ evaluacion : "banco_id"
    curso ||--o{ banco_preguntas : "curso_id"
    curso ||--o{ evaluacion : "curso_id"
    empresa ||--o{ banco_preguntas : "empresa_id"
    evaluacion ||--o{ intento : "evaluacion_id"
    importacion_banco ||--o{ pregunta : "importacion_id"
    intento ||--o{ respuesta_intento : "intento_id"
    matricula ||--o{ intento : "matricula_id"
    pregunta ||--o{ alternativa : "pregunta_id"
    pregunta ||--o{ respuesta_intento : "pregunta_id"
    usuario ||--o{ importacion_banco : "usuario_id"
    aseguradora |o--o| repaso_config : "aseguradora_id"
    empresa |o--o| repaso_config : "empresa_id"
    usuario ||--o{ repaso_config : "actualizado_por"
    curso ||--o{ repaso : "curso_id"
    empresa ||--o{ repaso : "empresa_id"
    matricula ||--o{ repaso : "matricula_id"
    usuario ||--o{ repaso : "usuario_id"
    aseguradora |o--o| practica_config : "aseguradora_id"
    empresa |o--o| practica_config : "empresa_id"
    usuario |o--o{ practica_config : "actualizado_por"
    certificado ||--o{ practica : "certificado_id"
    curso ||--o{ practica : "curso_id"
    empresa ||--o{ practica : "empresa_id"
    matricula ||--o{ practica : "matricula_id"
    usuario ||--o{ practica : "usuario_id"
    usuario ||--o{ practica : "registrado_por"
```

## 6. Calificaciones y certificación

```mermaid
erDiagram
    curso ||--o{ certificado : "curso_id"
    empresa ||--o{ exportacion : "empresa_id"
    matricula ||--o{ certificado : "matricula_id"
    usuario ||--o{ certificado : "usuario_id"
    usuario ||--o{ exportacion : "usuario_id"
```

## 7. Encuestas de satisfacción

```mermaid
erDiagram
    categoria ||--o{ pregunta_encuesta : "categoria_id"
    curso ||--o{ envio_encuesta : "curso_id"
    empresa ||--o{ categoria_evaluacion : "empresa_id"
    empresa ||--o{ encuesta : "empresa_id"
    encuesta ||--o{ envio_encuesta : "encuesta_id"
    encuesta ||--o{ pregunta_encuesta : "encuesta_id"
    pregunta ||--o{ respuesta_item : "pregunta_id"
    usuario ||--o{ envio_encuesta : "usuario_id"
```

## 8. Comunidades

```mermaid
erDiagram
    comentario ||--o{ publicacion : "mejor_respuesta_id"
    comentario ||--o{ reporte_contenido : "comentario_id"
    comunidad ||--o{ miembro_comunidad : "comunidad_id"
    comunidad ||--o{ publicacion : "comunidad_id"
    curso ||--o{ comunidad : "curso_id"
    curso ||--o{ publicacion : "curso_id"
    empresa ||--o{ comunidad : "empresa_id"
    publicacion ||--o{ asistencia_evento : "publicacion_id"
    publicacion ||--o{ comentario : "publicacion_id"
    publicacion ||--o{ lectura_anuncio : "publicacion_id"
    publicacion ||--o{ reaccion : "publicacion_id"
    publicacion ||--o{ reporte_contenido : "publicacion_id"
    publicacion ||--o{ voto_encuesta : "publicacion_id"
    sede ||--o{ comunidad : "sede_id"
    usuario ||--o{ asistencia_evento : "usuario_id"
    usuario ||--o{ lectura_anuncio : "usuario_id"
    usuario ||--o{ miembro_comunidad : "usuario_id"
    usuario ||--o{ reaccion : "usuario_id"
    usuario ||--o{ reporte_contenido : "usuario_id"
    usuario ||--o{ voto_encuesta : "usuario_id"
```

## 9. Logros

```mermaid
erDiagram
    insignia ||--o{ insignia_usuario : "insignia_id"
    usuario ||--o{ insignia_usuario : "usuario_id"
    usuario ||--o{ registro_puntos : "usuario_id"
```

## 10. Notificaciones y automatizaciones

```mermaid
erDiagram
    empresa ||--o{ automatizacion : "empresa_id"
    plantilla_mensaje ||--o{ plantilla_ajuste : "plantilla_id"
    empresa |o--o{ plantilla_ajuste : "empresa_id"
    aseguradora |o--o{ plantilla_ajuste : "aseguradora_id"
    usuario ||--o{ plantilla_ajuste : "actualizado_por"
    empresa ||--o{ envio_mensaje : "empresa_id"
    usuario ||--o{ envio_mensaje : "usuario_id"
    usuario ||--o{ notificacion : "usuario_id"
```

## 11. Reportes

```mermaid
erDiagram
    empresa ||--o{ reporte_programado : "empresa_id"
```

## 12. Leads FeSeguros

```mermaid
erDiagram
    aseguradora ||--o{ lead : "aseguradora_id"
    empresa ||--o{ lead : "empresa_existente_id"
    empresa ||--o{ lead : "empresa_id"
    lead ||--o{ lead_nota : "lead_id"
    usuario ||--o{ lead : "asesor_id"
    usuario ||--o{ lead_nota : "usuario_id"
```

## 13. Activación de trabajadores

```mermaid
erDiagram
    charla ||--o{ charla_asistente : "charla_id"
    curso ||--o{ charla : "curso_id"
    empresa ||--o{ charla : "empresa_id"
    empresa ||--o{ enlace_activacion : "empresa_id"
    empresa ||--o{ poliza_sctr : "empresa_id"
    empresa ||--o{ sello_cumplimiento : "empresa_id"
    empresa ||--o{ solicitud_acceso : "empresa_id"
    empresa ||--o{ verificacion_correo : "empresa_id"
    enlace_activacion ||--o{ activacion : "enlace_id"
    lote_emifast ||--o{ planilla_trabajador : "lote_id"
    poliza_sctr ||--o{ enlace_activacion : "poliza_id"
    poliza_sctr ||--o{ planilla_trabajador : "poliza_id"
    sede ||--o{ charla : "sede_id"
    sede ||--o{ solicitud_acceso : "sede_id"
    usuario ||--o{ activacion : "usuario_id"
    usuario ||--o{ charla : "responsable_id"
    usuario ||--o{ charla_asistente : "usuario_id"
    usuario ||--o{ planilla_trabajador : "usuario_id"
    usuario ||--o{ solicitud_acceso : "resuelto_por"
    usuario ||--o{ solicitud_acceso : "usuario_id"
```

## 14. Integraciones

```mermaid
erDiagram
    aseguradora ||--o{ integracion : "aseguradora_id"
    empresa ||--o{ conexion_sso : "empresa_id"
    empresa ||--o{ lote_emifast : "empresa_id"
    integracion ||--o{ integracion_flujo : "integracion_id"
    integracion ||--o{ lote_emifast : "integracion_id"
    integracion ||--o{ sincronizacion_emifast : "integracion_id"
    poliza_sctr ||--o{ lote_emifast : "poliza_id"
```

## 15. Auditoría

```mermaid
erDiagram
    empresa ||--o{ registro_auditoria : "empresa_id"
    usuario ||--o{ registro_auditoria : "usuario_id"
```
