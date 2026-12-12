# API REST v1

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.2 · 10 de diciembre de 2026

127 endpoints en 17 dominios. Base `/v1`, JSON, JWT con refresh; OpenAPI 3 generado desde los DTO.

## Roles

**TR** Trabajador · **SU** Supervisor · **AE** Admin empresa · **AA** Admin aseguradora · **SA** Superadmin NOVIT · **EF** Emifast (máquina) · **PUB** Público

## 1. Autenticación y 2FA

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| POST | `/auth/login` | Login con correo o DNI + contraseña. Responde tokens o {requiere_2fa:true, canal, desafio_id}. | PUB | RN-SEG-01..03 |
| POST | `/auth/2fa/verificar` | Valida el código de 6 dígitos del desafío; opción recordar_dispositivo. | PUB | RN-SEG-05..07 |
| POST | `/auth/2fa/reenviar` | Reenvía el código (1 cada 60 s). | PUB | RN-SEG-06 |
| POST | `/auth/refresh` | Rota el refresh token (cookie httpOnly). | PUB | RN-SEG-09 |
| POST | `/auth/logout` | Revoca la sesión actual (o todas con ?todas=true). | TR SU AE AA SA |  |
| POST | `/auth/activar` | Activa la cuenta invitada y define contraseña. | PUB | RN-USR-05, RN-SEG-02 |
| POST | `/auth/recuperar` | Envía enlace de recuperación por correo o WhatsApp. | PUB |  |
| GET | `/auth/sso/{proveedor}` | Inicia SSO Microsoft/Google. | PUB | RN-SEG-10 |
| GET | `/me` | Perfil, roles, alcance y marca del portal. | TR SU AE AA SA |  |

## 2. Aseguradoras y empresas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/aseguradoras/{id}/marca` | Marca pública del portal (logo, colores, nombre, WhatsApp de ayuda). Sin token. | PUB | RN-ORG-07 |
| GET | `/empresas` | Lista empresas del alcance; filtros estado, rubro, origen. | AA SA | RN-ORG-02 |
| POST | `/empresas` | Crea empresa (manual). | AA SA | RN-ORG-01 |
| GET | `/empresas/{id}` | Detalle con indicadores de cumplimiento. | AE AA SA |  |
| PATCH | `/empresas/{id}` | Edita datos, nota mínima, vigencia, logo. | AE AA SA | RN-ORG-06 |
| POST | `/empresas/{id}/suspender` | Suspende o reactiva. | SA | RN-ORG-03 |
| GET · POST · PATCH · DELETE | `/sedes · /areas · /puestos` | CRUD de estructura de la empresa. | AE SA | RN-ORG-04, RN-ORG-05 |

## 3. Usuarios y roles

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/usuarios` | Lista con búsqueda (nombre, DNI), filtros sede, área, puesto, estado, rol. | SU AE AA SA | RN-SEG-08 |
| POST | `/usuarios` | Alta individual; envía invitación. | AE SA | RN-USR-01..05 |
| PATCH | `/usuarios/{id}` | Edita datos, puesto, sede, rol. | AE SA | RN-USR-08 |
| POST | `/usuarios/{id}/desactivar` | Baja lógica. | AE SA | RN-USR-06 |
| POST | `/usuarios/{id}/reenviar-invitacion` | Reenvía activación. | AE SA | RN-USR-05 |
| POST | `/usuarios/importaciones` | Sube Excel de usuarios (multipart); valida en cola. | AE SA | RN-USR-07 |
| GET | `/usuarios/importaciones/{id}` | Resultado por fila. | AE SA |  |
| GET | `/roles · /permisos` | Catálogo de roles y permisos. | AE SA |  |

## 4. Cursos y contenido

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/cursos` | Catálogo visible para el usuario (general + propios de la empresa). | TR SU AE AA SA |  |
| POST | `/cursos` | Crea curso en borrador. | AE SA | RN-CUR-01 |
| GET | `/cursos/{id}` | Detalle con módulos, lecciones y estado del usuario. | TR SU AE AA SA | RN-RUT-04 |
| PATCH | `/cursos/{id}` | Edita; si está publicado crea nueva versión. | AE SA | RN-CUR-05 |
| POST | `/cursos/{id}/publicar` | Publica si cumple requisitos; responde la lista de faltantes si no. | AE SA | RN-CUR-02, RN-BAN-07 |
| POST | `/cursos/{id}/archivar` | Archiva. | AE SA | RN-CUR-04 |
| POST · PATCH · DELETE | `/cursos/{id}/modulos · /modulos/{id}/lecciones` | Estructura y orden. | AE SA |  |
| POST | `/recursos/subidas` | Pide URL firmada S3 para subir archivo; luego POST /recursos/{id}/confirmar. | AE SA | RN-CUR-06 |
| POST | `/scorm` | Registra un ZIP SCORM subido y lo procesa en cola. | AE SA | RN-CUR-06 |
| GET | `/lecciones/{id}/reproducir` | URL firmada del video (HLS) y subtítulos. | TR SU AE SA | RN-CUR-07 |

## 5. Rutas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET · POST · PATCH | `/rutas` | CRUD de rutas. | AE SA | RN-RUT-01 |
| POST | `/rutas/{id}/asignaciones` | Asigna a puesto, área, sede o usuario; matricula en cola. | AE SA | RN-RUT-02, RN-RUT-03 |
| GET | `/me/rutas` | Rutas del trabajador con avance. | TR |  |

## 6. Matrícula y progreso

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/me/matriculas` | Mis cursos con avance y estado. | TR |  |
| POST | `/matriculas` | Matricula usuarios en un curso (lote hasta 1,000). | AE SA | RN-PRO-01, RN-RUT-03 |
| PUT | `/matriculas/{id}/lecciones/{leccionId}/progreso` | Guarda posición y % visto; idempotente. | TR | RN-PRO-02..06 |
| GET · POST · DELETE | `/lecciones/{id}/notas` | Notas personales (ancladas a segundo o generales). | TR | RN-PRO-08 |
| PUT | `/cursos/{id}/resena` | Crea o edita mi reseña. | TR | RN-PRO-09 |
| GET | `/cursos/{id}/resenas` | Reseñas públicas paginadas y promedio. | TR SU AE SA |  |

## 7. Banco de preguntas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/bancos` | Bancos por curso con número de preguntas y evaluaciones que los usan. | AE SA |  |
| GET | `/bancos/{id}/preguntas` | Preguntas con filtros tipo, dificultad y búsqueda. | AE SA |  |
| POST | `/bancos/{id}/preguntas` | Crea pregunta manual. | AE SA | RN-BAN-02..05 |
| PATCH · DELETE | `/preguntas/{id}` | Edita o elimina (borrado lógico). | AE SA | RN-BAN-06 |
| GET | `/bancos/plantilla.xlsx` | Descarga la plantilla oficial de importación. | AE SA | RN-BAN-08 |
| POST | `/bancos/{id}/importaciones` | Sube el .xlsx; devuelve importación en estado validando. | AE SA | RN-BAN-08 |
| GET | `/importaciones/{id}` | Vista previa: totales y filas con estado y errores. | AE SA | RN-BAN-09, RN-BAN-10 |
| POST | `/importaciones/{id}/confirmar` | Importa filas válidas; body {politica_repetidas: omitir\|reemplazar}. | AE SA | RN-BAN-09 |
| GET | `/importaciones/{id}/errores.xlsx` | Excel con las filas con error y su motivo. | AE SA | RN-BAN-11 |

## 8. Evaluación

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET · PUT | `/cursos/{id}/evaluacion` | Configura sorteo, nota mínima, intentos, espera y tiempo. | AE SA | RN-EVA-01 |
| POST | `/matriculas/{id}/intentos` | Inicia intento: sortea preguntas (sin revelar correctas). | TR | RN-PRO-05, RN-EVA-02, RN-EVA-05, RN-EVA-07 |
| PUT | `/intentos/{id}/respuestas` | Guarda respuestas parciales (autoguardado). | TR |  |
| POST | `/intentos/{id}/enviar` | Califica y devuelve nota, aprobado y retroalimentación. | TR | RN-EVA-03, RN-EVA-04, RN-EVA-09 |
| POST | `/matriculas/{id}/intento-extra` | Habilita un intento adicional. | AE SA | RN-EVA-05 |

## 9. Calificaciones y certificados

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/calificaciones/resumen` | KPIs, distribución de notas y aprobación por curso y sede (acepta los mismos filtros). | SU AE AA SA | RN-CER-07 |
| GET | `/calificaciones` | Lista por trabajador o detalle plano; filtros q, curso_id, sede_id, estado (incluye requieren_accion), page. | SU AE AA SA | RN-CER-07 |
| POST | `/calificaciones/exportaciones` | Genera Excel de todas las calificaciones o CSV filtrado. | AE AA SA | RN-CER-08, RN-CER-09 |
| GET | `/exportaciones/{id}` | Estado y URL firmada de descarga. | AE AA SA |  |
| GET | `/me/certificados` | Mis certificados. | TR |  |
| GET | `/certificados/{id}/pdf` | PDF del certificado. | TR AE SA |  |
| GET | `/verificar/{codigo}` | Verificación pública (QR). | PUB | RN-CER-01 |
| POST | `/certificados/{id}/revocar` | Revoca con motivo. | SA | RN-CER-06 |

## 10. Encuestas

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET · PUT | `/encuestas/actual` | Configuración: preguntas, disparadores, canales, recordatorio. | AE SA | RN-ENC-01, RN-ENC-03, RN-ENC-04 |
| GET · POST · PATCH · DELETE | `/encuestas/categorias` | Categorías de evaluación. | AE SA | RN-ENC-02 |
| GET | `/encuestas/resultados` | NPS, satisfacción, tasa de respuesta, promedio por categoría, cursos y comentarios. | AE AA SA | RN-ENC-09..11 |
| GET | `/e/{token}` | Abre la encuesta pública por enlace personal. | PUB | RN-ENC-06 |
| POST | `/e/{token}` | Envía respuestas. | PUB | RN-ENC-06, RN-ENC-08 |
| POST | `/encuestas/informe` | Genera el informe PDF. | AE AA SA | RN-REP-01 |

## 11. Comunidades

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/comunidades` | Comunidades del usuario. | TR SU AE |  |
| GET · POST | `/comunidades/{id}/publicaciones` | Feed (filtros tipo, sin_responder) y crear. | TR SU AE | RN-COM-01, RN-COM-02 |
| POST | `/publicaciones/{id}/comentarios` | Comentar o responder. | TR SU AE | RN-COM-08 |
| POST · DELETE | `/publicaciones/{id}/reaccion` | Marcar «útil». | TR SU AE |  |
| POST | `/publicaciones/{id}/voto · /asistencia · /lectura` | Votar, «Asistiré», «Leído». | TR SU AE | RN-COM-04..06 |
| POST | `/publicaciones/{id}/mejor-respuesta` | Marca resuelta. | TR SU AE | RN-COM-03 |
| POST | `/reportes-contenido` | Reportar contenido. | TR SU AE | RN-COM-07 |

## 12. Notificaciones y automatizaciones

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/me/notificaciones` | Campana; PATCH /me/notificaciones/{id}/leida. | TR SU AE AA SA |  |
| PATCH | `/me/preferencias` | Consentimiento WhatsApp e idioma. | TR SU AE |  |
| GET · POST · PATCH | `/automatizaciones` | Reglas de recordatorio. | AE SA |  |
| GET | `/envios` | Bitácora de envíos con estado de entrega. | AE SA | RN-NOT-03 |

## 13. Reportes

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/reportes/avance` | Datos del reporte de avance. | SU AE AA SA | RN-REP-01 |
| POST | `/reportes/avance/pdf` | Genera el PDF. | AE AA SA | RN-REP-03 |
| GET · POST · DELETE | `/reportes/programados` | Envíos programados. | AE SA | RN-REP-02 |

## 14. Activación de trabajadores · autoservicio por DNI

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/public/activacion/{codigo}` | Datos del enlace: empresa, póliza vigente y marca del portal. Sin token. | PUB | RN-ACT-02 |
| POST | `/public/activacion/{codigo}/buscar` | {dni} → {resultado: encontrado \| ya_activo \| no_en_planilla, desafio_id, nombre_enmascarado}. | PUB | RN-ACT-03 |
| POST | `/public/activacion/{desafio_id}/identidad` | {segundo_apellido}. Valida y avanza al paso celular. | PUB | RN-ACT-04 |
| POST | `/public/activacion/{desafio_id}/no-soy-yo` | Detiene la activación y alerta al admin de la empresa. | PUB | RN-ACT-04 |
| POST | `/public/activacion/{desafio_id}/correo` | {correo}. Envía el código de 6 dígitos por correo. | PUB | RN-ACT-05, RN-ACT-06 |
| POST | `/public/activacion/{desafio_id}/codigo` | {codigo}. Valida el código de 6 dígitos. | PUB | RN-ACT-06 |
| POST | `/public/activacion/{desafio_id}/pin` | {pin, acepta_privacidad}. Activa la cuenta y devuelve tokens. | PUB | RN-ACT-07, RN-ACT-08 |
| POST | `/auth/pin/recuperar · /auth/pin/restablecer` | Envía código al correo verificado y define un PIN nuevo. | PUB | RN-ACT-07 |
| POST | `/public/activacion/{codigo}/solicitudes` | Pide acceso si el DNI no está en la planilla (correo verificado). | PUB | RN-ACT-09 |
| GET | `/activacion/resumen` | % de activación, embudo, canales de origen, pendientes y estado del sello. | SU AE AA SA | RN-ACT-13, RN-ACT-14 |
| GET | `/activacion/trabajadores` | Planilla con estado de activación; filtros estado, sede, canal. | SU AE AA SA | RN-SEG-08 |
| POST | `/activacion/trabajadores/{usuario_id}/desbloquear` | Quita el bloqueo de 30 min de la activación. | AE SA | RN-ACT-04 |
| POST | `/activacion/trabajadores/{usuario_id}/reenviar-enlace` | Copia el enlace o lo envía al correo del trabajador si lo tiene. | SU AE | RN-ACT-15 |
| GET | `/activacion/solicitudes` | Solicitudes de acceso por estado. | SU AE AA SA | RN-ACT-09 |
| POST | `/activacion/solicitudes/{id}/aprobar · /rechazar` | Resuelve la solicitud. | SU AE | RN-ACT-10 |
| GET | `/activacion/kit` | Mensaje para compartir con el equipo, enlace, QR y afiche A4 (PDF). | AE AA SA | RN-ACT-16 |
| POST | `/charlas` | Crea una charla (curso, sede, fecha, duración). | SU AE | RN-ACT-12 |
| POST · DELETE | `/charlas/{id}/asistentes` | Agrega o quita un asistente por DNI. | SU AE | RN-ACT-12 |
| POST | `/charlas/{id}/cerrar` | Cierra y guarda la asistencia. | SU AE | RN-ACT-12 |
| GET | `/reportes/cumplimiento-sunafil` | Reporte con registro de capacitaciones y sello (?formato=pdf \| xlsx). | AE AA SA | RN-ACT-14, RN-REP-03 |
| GET | `/aseguradora/activacion` | Activación por empresa: %, sello, fuera de planilla, sin arranque. | AA SA | RN-ACT-13, RN-ACT-15 |
| POST | `/aseguradora/inclusiones/enviar-emifast` | Envía a Emifast las inclusiones SCTR pendientes para cotizar. | AA SA | RN-ACT-11 |

## 15. Leads FeSeguros

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| POST | `/public/leads` | Formulario del portal (captcha). | PUB | RN-LEA-01, RN-LEA-02 |
| GET | `/leads` | Bandeja con KPIs y filtros. | AA SA |  |
| PATCH | `/leads/{id}` | Cambia estado o asesor. | AA SA | RN-LEA-03 |
| POST | `/leads/{id}/notas` | Agrega seguimiento. | AA SA |  |
| POST | `/leads/{id}/convertir` | Crea empresa y admin. | AA SA | RN-LEA-04 |
| GET | `/leads/exportar.csv` | Exporta la bandeja. | AA SA |  |

## 16. Integraciones (consola superadmin)

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| GET | `/integraciones` | Estado de correo, WhatsApp, Emifast y token de seguridad. | SA | RN-INT-01 |
| PATCH | `/integraciones/{tipo}` | Activa, desactiva o edita configuración y flujos. | SA | RN-INT-01, RN-INT-04 |
| POST | `/integraciones/{tipo}/probar` | Prueba la conexión. | SA | RN-INT-03 |
| POST | `/integraciones/{tipo}/rotar` | Rota el secreto. | SA | RN-INT-02 |
| POST | `/integraciones/{tipo}/revelar` | Muestra el secreto (requiere 2FA reciente). | SA | RN-SEG-11 |
| POST | `/integraciones/emifast/sincronizar` | Sincronización manual. | SA | RN-INT-14 |
| GET | `/integraciones/emifast/sincronizaciones` | Historial y errores por corrida. | SA | RN-INT-15 |

## 17. API para Emifast (entrada) · servidor a servidor

| Método | Ruta | Qué hace | Roles | Reglas |
| --- | --- | --- | --- | --- |
| POST | `/oauth/token` | client_credentials: client_id + client_secret de Emifast → token de 1 hora con alcance emifast:write. | EF | RN-INT-01 |
| PUT | `/emifast/empresas/{ruc}` | Crea o actualiza la empresa cliente con su póliza SCTR (upsert por RUC). | EF | RN-INT-10, RN-ORG-01 |
| POST | `/emifast/empresas/{ruc}/trabajadores` | Envía la planilla (lote hasta 1,000) con DNI, nombres y apellidos: crea o actualiza usuarios como pre-matriculados y los matricula en el curso base y en la ruta de su puesto o en los cursos indicados. | EF | RN-INT-11, RN-ACT-01, RN-RUT-02 |
| POST | `/emifast/polizas/{numero}/activacion` | Devuelve el enlace corto y el QR (PNG base64 y SVG) de la empresa para imprimirlo en la constancia SCTR. Idempotente: siempre el mismo enlace para la póliza. | EF | RN-ACT-02 |
| POST | `/emifast/empresas/{ruc}/bajas` | Da de baja trabajadores por DNI. | EF | RN-INT-12 |
| GET | `/emifast/lotes/{lote_id}` | Resultado del lote: creados, actualizados, matriculados y errores por fila. | EF | RN-INT-15 |
| GET | `/emifast/empresas/{ruc}/cumplimiento` | % de cumplimiento SST y certificados (también se envía por webhook diario). | EF | RN-INT-13 |

## Integración Emifast: flujo

Emifast pide un token: POST /v1/oauth/token (client_credentials). Todas las llamadas llevan Authorization: Bearer, Idempotency-Key (UUID por lote) y X-Firma: HMAC-SHA256 del cuerpo con el secreto compartido.

1. Cliente: PUT /v1/emifast/empresas/{ruc} con los datos de la empresa y su póliza. Si no existe se crea (origen = emifast) con su admin inicial; si existe se actualiza.
2. Usuarios: POST /v1/emifast/empresas/{ruc}/trabajadores con la planilla (basta DNI, nombres, apellido paterno y materno; correo y celular son opcionales: si no vienen, el trabajador queda pre-matriculado y se activa solo). Cada trabajador se crea o actualiza por DNI, se le asigna sede y puesto (se crean si no existen) y se matricula: en los cursos enviados en «cursos», o si no vienen, en la ruta asignada a su puesto.
3. La respuesta es 202 con lote_id; el proceso corre en cola. Emifast consulta GET /v1/emifast/lotes/{lote_id} o recibe el webhook lote.procesado.
4. Enlace de activación: POST /v1/emifast/polizas/{numero}/activacion devuelve el enlace corto y el QR; Emifast los imprime en la constancia SCTR que entrega a la empresa.
5. Bajas: POST /v1/emifast/empresas/{ruc}/bajas con la lista de DNI.
6. Retorno: webhook diario certificados.emitidos y cumplimiento.actualizado hacia la URL configurada en Emifast (firmado con HMAC).

## Integración Emifast: ejemplos

### `PUT /v1/emifast/empresas/20512345678`

```json
{
  "razon_social": "Empresa Andina S.A.C.",
  "rubro": "mineria",
  "poliza_sctr": { "numero": "SCTR-2026-004512", "vigencia_desde": "2026-01-01", "vigencia_hasta": "2026-12-31" },
  "emifast_id": "EMP-88412",
  "admin": { "nombres": "María", "apellido_paterno": "Fuentes", "apellido_materno": "Ríos", "email": "maria.fuentes@andina.pe", "celular": "+51987654321" },
  "sedes": ["Planta Lima", "Unidad Minera Sur"]
}
→ 200 { "empresa_id": "5b0c…", "creada": false }
```

### `POST /v1/emifast/empresas/20512345678/trabajadores`

```json
{
  "trabajadores": [
    { "tipo_documento": "dni", "nro_documento": "45392423", "nombres": "Norma", "apellido_paterno": "Quispe", "apellido_materno": "Huamán",
      "celular": null, "email": null, "sede": "Unidad Minera Sur", "puesto": "Supervisor SST",
      "nivel": "supervision", "fecha_alta": "2026-12-01", "cursos": ["SST", "ALT"] },
    { "tipo_documento": "dni", "nro_documento": "4282888A", "nombres": "Juan", "apellido_paterno": "Apaza", "apellido_materno": "Cruz",
      "sede": "Unidad Minera Sur", "puesto": "Electricista" }
  ]
}
→ 202 { "lote_id": "lt_7f3a…", "recibidos": 2 }
```

### `POST /v1/emifast/polizas/SCTR-2026-004512/activacion`

```json
{}
→ 200 { "codigo": "ANDINA", "url": "https://escuela.fesegurosperu.com/a/ANDINA",
        "url_corta": "escuela.fesegurosperu.com/andina",
        "qr_png_base64": "iVBORw0KGgoAAAANS…", "qr_svg": "<svg …>", "vigente_hasta": "2026-12-31" }
```

### `GET /v1/emifast/lotes/lt_7f3a…`

```json
{
  "estado": "procesado", "recibidos": 2, "creados": 1, "actualizados": 0, "matriculas": 2,
  "errores": [ { "fila": 2, "nro_documento": "4282888A", "codigo": "DOCUMENTO_INVALIDO",
                 "mensaje": "El DNI debe tener 8 dígitos." } ]
}
```

## Códigos de error

Cuerpo: `{ "error": { "codigo", "mensaje", "fields"? } }`.

| Código | HTTP | Uso |
| --- | --- | --- |
| `CORREO_LIMITE` | 409 | El correo ya está verificado en 2 cuentas (RN-ACT-05). |
| `ACTIVACION_BLOQUEADA` | 423 | 3 intentos fallidos de identidad; reintentar en 30 min (RN-ACT-04). |
| `VALIDACION` | 422 | Campos inválidos; fields[] con campo, código y mensaje en español. |
| `NO_AUTENTICADO` | 401 |  |
| `SIN_PERMISO` | 403 | Fuera del alcance del rol o empresa. |
| `NO_ENCONTRADO` | 404 |  |
| `CONFLICTO` | 409 | Duplicado o estado no permite la acción. |
| `BLOQUEADO` | 423 | Cuenta bloqueada temporalmente. |
| `ENLACE_VENCIDO` | 410 | Encuesta o invitación vencida. |
| `ARCHIVO_GRANDE` | 413 |  |
| `LIMITE` | 429 | Rate limit; header Retry-After. |
| `ERROR_INTERNO` | 500 | Con request_id para soporte. |
