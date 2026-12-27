# Máquinas de estado

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.3 · 12 de diciembre de 2026

20 entidades. Cualquier transición no listada se rechaza con 409 TRANSICION_INVALIDA.


## Curso · `curso.estado`

Ciclo de vida del curso (RN-CUR-02, RN-CUR-04, RN-BAN-07, decisión #157). No vuelve a borrador: las ediciones de un curso publicado crean una versión nueva (RN-CUR-05, decisión #158). DELETE /cursos/{id} hace borrado lógico (eliminado_en) sin cambiar el estado, en borrador o sin matrículas activas; con matrículas activas responde 409 CONFLICTO (decisión #157). Un curso puede nacer anunciado con la carga de contenido, sin lecciones; no hay endpoint para anunciarlo (T-172 #625).

Estados: `borrador` (inicial), `anunciado` (proceso), `publicado` (ok), `archivado` (alerta)

```mermaid
stateDiagram-v2
    [*] --> borrador
    borrador --> publicado : POST /cursos/{id}/publicar, si cumple RN-CUR-02 y RN-BAN-07 (decisión #157)
    publicado --> archivado : POST /cursos/{id}/archivar (RN-CUR-04, decisión #157)
    archivado --> publicado : POST /cursos/{id}/publicar otra vez; vuelve a validar RN-CUR-02 y RN-BAN-07 (decisión #157)
    anunciado --> publicado : POST /cursos/{id}/publicar, si cumple RN-CUR-02 y RN-BAN-07 (T-172 #625)
    anunciado --> archivado : POST /cursos/{id}/archivar (T-172 #625)
```

| De | A | Cuándo |
| --- | --- | --- |
| `borrador` | `publicado` | POST /cursos/{id}/publicar, si cumple RN-CUR-02 y RN-BAN-07 (decisión #157) |
| `publicado` | `archivado` | POST /cursos/{id}/archivar (RN-CUR-04, decisión #157) |
| `archivado` | `publicado` | POST /cursos/{id}/publicar otra vez; vuelve a validar RN-CUR-02 y RN-BAN-07 (decisión #157) |
| `anunciado` | `publicado` | POST /cursos/{id}/publicar, si cumple RN-CUR-02 y RN-BAN-07 (T-172 #625) |
| `anunciado` | `archivado` | POST /cursos/{id}/archivar (T-172 #625) |

## Ruta · `ruta.estado`

Ruta de aprendizaje (RN-RUT-01, RN-RUT-02, P-111 #210). Solo una ruta activa matricula; asignar una en borrador o archivada responde 409 CONFLICTO «Activa la ruta antes de asignarla.». No se borra una ruta: se archiva. Archivar no cierra las matrículas creadas.

Estados: `borrador` (inicial), `activa` (ok), `archivada` (alerta)

```mermaid
stateDiagram-v2
    [*] --> borrador
    borrador --> activa : PATCH /rutas/{id} con estado = activa, con 1 a 30 cursos (RN-RUT-01, P-111 #210)
    activa --> archivada : PATCH /rutas/{id} con estado = archivada: deja de matricular a quienes lleguen después y deja de verse en «Mis rutas» (P-111, #210)
    archivada --> activa : PATCH /rutas/{id} con estado = activa: vuelve a matricular (P-111, #210)
```

| De | A | Cuándo |
| --- | --- | --- |
| `borrador` | `activa` | PATCH /rutas/{id} con estado = activa, con 1 a 30 cursos (RN-RUT-01, P-111 #210) |
| `activa` | `archivada` | PATCH /rutas/{id} con estado = archivada: deja de matricular a quienes lleguen después y deja de verse en «Mis rutas» (P-111, #210) |
| `archivada` | `activa` | PATCH /rutas/{id} con estado = activa: vuelve a matricular (P-111, #210) |

## Matrícula · `matricula.estado`

Inscripción de un trabajador a un curso (RN-PRO-01..05, RN-EVA-05, RN-CER-04, RN-USR-06).

Estados: `no_iniciado` (inicial), `en_curso` (proceso), `completado` (proceso), `aprobado` (ok), `desaprobado` (bad), `vencido` (alerta), `cerrado` (bad)

```mermaid
stateDiagram-v2
    [*] --> no_iniciado
    no_iniciado --> en_curso : abre 1.ª lección
    en_curso --> completado : avance 100 %
    completado --> aprobado : nota ≥ matricula.nota_minima (decisión #21)
    completado --> desaprobado : 3 intentos (enviado o expirado) < nota mínima (decisión #22)
    desaprobado --> completado : admin da intento extra, con un intento disponible y sin espera (decisión #182)
    aprobado --> vencido : certificado vence
    no_iniciado --> cerrado : baja del trabajador (RN-USR-06, decisión #10)
    en_curso --> cerrado : baja del trabajador (RN-USR-06, decisión #10)
    completado --> cerrado : baja del trabajador (RN-USR-06, decisión #10)
    desaprobado --> cerrado : baja del trabajador (RN-USR-06, decisión #10)
```

| De | A | Cuándo |
| --- | --- | --- |
| `no_iniciado` | `en_curso` | abre 1.ª lección |
| `en_curso` | `completado` | avance 100 % |
| `completado` | `aprobado` | nota ≥ matricula.nota_minima (decisión #21) |
| `completado` | `desaprobado` | 3 intentos (enviado o expirado) < nota mínima (decisión #22) |
| `desaprobado` | `completado` | admin da intento extra, con un intento disponible y sin espera (decisión #182) |
| `aprobado` | `vencido` | certificado vence |
| `no_iniciado` | `cerrado` | baja del trabajador (RN-USR-06, decisión #10) |
| `en_curso` | `cerrado` | baja del trabajador (RN-USR-06, decisión #10) |
| `completado` | `cerrado` | baja del trabajador (RN-USR-06, decisión #10) |
| `desaprobado` | `cerrado` | baja del trabajador (RN-USR-06, decisión #10) |

Solo fuera de producción, cualquier estado pasa a `cerrado` con «Volver a empezar (solo pruebas)» (RN-PRO-11, T-151 #586).

## Intento de evaluación · `intento.estado`

Una rendición del examen final (RN-EVA-02..07).

Estados: `en_curso` (inicial), `enviado` (ok), `expirado` (alerta), `anulado` (bad)

```mermaid
stateDiagram-v2
    [*] --> en_curso
    en_curso --> enviado : trabajador envía
    en_curso --> expirado : vence el tiempo límite, o 24 h sin límite → se califica (decisión #22); se cierra al consultarlo o actuar sobre él y con el job evaluacion-cierre cada 15 min, y el envío se acepta hasta 30 s después del vencimiento (decisión #182)
    en_curso --> anulado : admin anula con motivo (POST /intentos/{id}/anular, decisión #22)
```

| De | A | Cuándo |
| --- | --- | --- |
| `en_curso` | `enviado` | trabajador envía |
| `en_curso` | `expirado` | vence el tiempo límite, o 24 h sin límite → se califica (decisión #22); se cierra al consultarlo o actuar sobre él y con el job evaluacion-cierre cada 15 min, y el envío se acepta hasta 30 s después del vencimiento (decisión #182) |
| `en_curso` | `anulado` | admin anula con motivo (POST /intentos/{id}/anular, decisión #22) |

## Certificado · `certificado.estado`

Vigencia de 12 meses y recertificación (RN-CER-02..06).

Estados: `vigente` (inicial), `por_vencer` (alerta), `vencido` (bad), `revocado` (bad)

```mermaid
stateDiagram-v2
    [*] --> vigente
    vigente --> por_vencer : faltan ≤ alerta_vencimiento_dias de la empresa (decisión #26)
    por_vencer --> vencido : pasa vence_en; la matrícula que lo obtuvo pasa a vencido (job 00:05, P-103 #201)
    vigente --> revocado : superadmin revoca con motivo; la matrícula sigue en aprobado (P-97, #195)
    por_vencer --> revocado : superadmin revoca con motivo; la matrícula sigue en aprobado (P-97, #195)
```

| De | A | Cuándo |
| --- | --- | --- |
| `vigente` | `por_vencer` | faltan ≤ alerta_vencimiento_dias de la empresa (decisión #26) |
| `por_vencer` | `vencido` | pasa vence_en; la matrícula que lo obtuvo pasa a vencido (job 00:05, P-103 #201) |
| `vigente` | `revocado` | superadmin revoca con motivo; la matrícula sigue en aprobado (P-97, #195) |
| `por_vencer` | `revocado` | superadmin revoca con motivo; la matrícula sigue en aprobado (P-97, #195) |

## Repaso · `repaso.estado`

Repaso después de aprobar (RN-RPS-03 a RN-RPS-05).

Estados: `pendiente` (inicial), `respondido` (ok), `no_respondido` (bad)

```mermaid
stateDiagram-v2
    [*] --> pendiente
    pendiente --> respondido : responde la última pregunta
    pendiente --> no_respondido : pasa el plazo
```

| De | A | Cuándo |
| --- | --- | --- |
| `pendiente` | `respondido` | responde la última pregunta |
| `pendiente` | `no_respondido` | pasa el plazo |

## Importación de banco · `importacion_banco.estado`

Carga de preguntas desde Excel en dos pasos (RN-BAN-08..11).

Estados: `validando` (inicial), `lista` (proceso), `importada` (ok), `fallida` (bad), `cancelada` (bad)

```mermaid
stateDiagram-v2
    [*] --> validando
    validando --> lista : validación terminada
    validando --> fallida : archivo no es la plantilla; la API la registra así al recibirlo (decisión #169)
    lista --> importada : admin confirma
    lista --> cancelada : admin cancela (POST /importaciones/{id}/cancelar, decisión #159)
```

| De | A | Cuándo |
| --- | --- | --- |
| `validando` | `lista` | validación terminada |
| `validando` | `fallida` | archivo no es la plantilla; la API la registra así al recibirlo (decisión #169) |
| `lista` | `importada` | admin confirma |
| `lista` | `cancelada` | admin cancela (POST /importaciones/{id}/cancelar, decisión #159) |

## Envío de encuesta · `envio_encuesta.estado`

Invitación personal a responder (RN-ENC-05..07). También se responde dentro de la plataforma, con GET · POST /me/encuestas/{envio_id}; si responde antes de que salga el correo o el WhatsApp, ya no se envía ni el recordatorio (P-114, #213). Abrir la encuesta dentro de la plataforma no pasa el envío a abierto (esa transición es solo del enlace): pasa directo a respondido al responder (P-148, #294).

Estados: `programado` (inicial), `enviado` (proceso), `abierto` (proceso), `respondido` (ok), `vencido` (bad)

```mermaid
stateDiagram-v2
    [*] --> programado
    programado --> enviado : se entrega correo/WhatsApp
    enviado --> abierto : abre el enlace
    abierto --> respondido : envía respuestas
    programado --> respondido : responde dentro de la plataforma antes de que salga (P-114, #213)
    enviado --> respondido : responde dentro de la plataforma sin abrir el enlace (P-114, #213)
    enviado --> vencido : 15 días
    abierto --> vencido : 15 días
    programado --> vencido : pasan los días de vigencia sin que salga, por no tener canal (P-114, #213)
```

| De | A | Cuándo |
| --- | --- | --- |
| `programado` | `enviado` | se entrega correo/WhatsApp |
| `enviado` | `abierto` | abre el enlace |
| `abierto` | `respondido` | envía respuestas |
| `programado` | `respondido` | responde dentro de la plataforma antes de que salga (P-114, #213) |
| `enviado` | `respondido` | responde dentro de la plataforma sin abrir el enlace (P-114, #213) |
| `enviado` | `vencido` | 15 días |
| `abierto` | `vencido` | 15 días |
| `programado` | `vencido` | pasan los días de vigencia sin que salga, por no tener canal (P-114, #213) |

## Empresa · `empresa.estado`

Suspensión y reactivación de una empresa desde la consola de clientes (RN-ORG-03, P-136 #257). Solo el superadmin, con POST /empresas/{id}/suspender y { "accion", "motivo" }; el motivo es obligatorio al suspender (5 a 300 caracteres) y queda en registro_auditoria. Suspender una ya suspendida o reactivar una activa responde 409 TRANSICION_INVALIDA «La empresa no puede pasar a ese estado.» (P-163, #344). baja no se alcanza desde la consola en esta versión.

Estados: `activa` (inicial), `suspendida` (alerta)

```mermaid
stateDiagram-v2
    [*] --> activa
    activa --> suspendida : el superadmin la suspende con motivo (accion = suspender, P-136 #257)
    suspendida --> activa : el superadmin la reactiva (accion = reactivar, P-136 #257); sus usuarios vuelven a ingresar (RN-ORG-03)
```

| De | A | Cuándo |
| --- | --- | --- |
| `activa` | `suspendida` | el superadmin la suspende con motivo (accion = suspender, P-136 #257) |
| `suspendida` | `activa` | el superadmin la reactiva (accion = reactivar, P-136 #257); sus usuarios vuelven a ingresar (RN-ORG-03) |

## Comunidad · `comunidad.estado`

Archivado y reactivación de una comunidad (RN-COM-09, decisión #112).

Estados: `activa` (inicial), `archivada` (alerta)

```mermaid
stateDiagram-v2
    [*] --> activa
    activa --> archivada : admin_empresa archiva (DELETE /comunidades/{id}, decisión #112)
    archivada --> activa : admin_empresa reactiva (PATCH con estado = activa, decisión #112)
```

| De | A | Cuándo |
| --- | --- | --- |
| `activa` | `archivada` | admin_empresa archiva (DELETE /comunidades/{id}, decisión #112) |
| `archivada` | `activa` | admin_empresa reactiva (PATCH con estado = activa, decisión #112) |

## Publicación · `publicacion.estado`

Moderación y eliminación del contenido de una comunidad (RN-COM-07, RN-COM-09, P-142 #271). Vale también para comentario.estado, que usa el mismo enum publicacion_estado. «Revisado» no cambia el estado: lo deja oculta. Cualquier otra transición, por ejemplo eliminar lo ya eliminado, responde 409 TRANSICION_INVALIDA. PATCH /reportes-contenido resuelve todos los reportes abiertos de un contenido; «descartado» lo vuelve a publicada solo si no le quedan reportes abiertos ni revisados, y resolver un contenido sin reportes abiertos responde 409 TRANSICION_INVALIDA (P-166, #351).

Estados: `publicada` (inicial), `oculta` (alerta), `eliminada` (bad)

```mermaid
stateDiagram-v2
    [*] --> publicada
    publicada --> oculta : 3 reportes abiertos (RN-COM-07)
    oculta --> publicada : se descartan los reportes (RN-COM-07)
    publicada --> eliminada : DELETE del autor, del admin_empresa o de un moderador (RN-COM-09)
    oculta --> eliminada : DELETE del autor, del admin_empresa o de un moderador (RN-COM-09)
```

| De | A | Cuándo |
| --- | --- | --- |
| `publicada` | `oculta` | 3 reportes abiertos (RN-COM-07) |
| `oculta` | `publicada` | se descartan los reportes (RN-COM-07) |
| `publicada` | `eliminada` | DELETE del autor, del admin_empresa o de un moderador (RN-COM-09) |
| `oculta` | `eliminada` | DELETE del autor, del admin_empresa o de un moderador (RN-COM-09) |

## Lead · `lead.estado`

Solicitud del portal FeSeguros (RN-LEA-03, RN-LEA-04). El asesor solo se reasigna mientras el lead está abierto (nuevo o en_seguimiento); con el lead convertido o descartado responde 409 CONFLICTO «El lead ya está cerrado: no se puede reasignar.» (P-167, #355).

Estados: `nuevo` (inicial), `en_seguimiento` (proceso), `convertido` (ok), `descartado` (bad)

```mermaid
stateDiagram-v2
    [*] --> nuevo
    nuevo --> en_seguimiento : asesor contacta
    en_seguimiento --> convertido : convertir → crea empresa
    en_seguimiento --> descartado : descartar con motivo
    nuevo --> descartado : descartar con motivo
```

| De | A | Cuándo |
| --- | --- | --- |
| `nuevo` | `en_seguimiento` | asesor contacta |
| `en_seguimiento` | `convertido` | convertir → crea empresa |
| `en_seguimiento` | `descartado` | descartar con motivo |
| `nuevo` | `descartado` | descartar con motivo |

## Usuario · `usuario.estado`

Ciclo de acceso de una persona (RN-USR-05, RN-USR-06, RN-SEG-03, RN-ACT-01, RN-ACT-08). Las cuentas de admin_aseguradora y superadmin del menú «Equipo» de la consola (P-157, #321) usan las mismas transiciones: nacen `invitado`, pasan a `activo` al aceptar la invitación y a `inactivo` con «Desactivar», como la baja manual; cualquier otra responde 409 TRANSICION_INVALIDA.

Estados: `pre_matriculado` (inicial), `invitado` (inicial), `activo` (ok), `bloqueado` (alerta), `inactivo` (bad)

```mermaid
stateDiagram-v2
    [*] --> pre_matriculado
    [*] --> invitado
    pre_matriculado --> activo : se autoactiva con documento + apellido + correo + PIN (RN-ACT-08), crea el PIN con el enlace de aprobación de su solicitud (decisión #36) o acepta la invitación de «Nombrar admin» (P-160, #330)
    pre_matriculado --> inactivo : baja en planilla Emifast o manual (decisión #10)
    invitado --> activo : activa su cuenta con la invitación o con el QR, lo que ocurra primero; si es con el QR, la invitación pendiente se anula (decisiones #37 y #115)
    invitado --> inactivo : baja manual o Emifast; la invitación pendiente se anula (decisiones #10 y #115)
    activo --> bloqueado : 5 intentos fallidos (RN-SEG-03) o 3 códigos 2FA incorrectos (RN-SEG-06, decisión #130)
    bloqueado --> activo : pasan 15 min
    bloqueado --> inactivo : baja manual o Emifast (decisión #10)
    activo --> inactivo : baja manual o Emifast
    inactivo --> activo : admin reactiva; se crean matrículas nuevas, las cerradas no se reabren (decisión #10). En esta versión la API no tiene una ruta para reactivar a un usuario y la reactivación manual no se construye (decisión #136)
```

| De | A | Cuándo |
| --- | --- | --- |
| `pre_matriculado` | `activo` | se autoactiva con documento + apellido + correo + PIN (RN-ACT-08), o crea el PIN con el enlace de aprobación de su solicitud (decisión #36). Nombrado admin de su empresa (P-160, #330), también pasa a `activo` al aceptar con POST /auth/activar el enlace de invitación y definir su contraseña; una cuenta `activo` con PIN que recibe ese enlace sigue `activo` al aceptarlo, define su contraseña y su PIN deja de servir. Si se autoactiva con el QR antes de aceptar ese enlace, el enlace se anula y queda `activo` con PIN y con el rol admin_empresa (P-163, #344); «Reenviar invitación» o «Copiar enlace» le emiten un enlace nuevo y, al aceptarlo, sigue `activo`, define su contraseña y su PIN deja de servir (P-168, #368) |
| `pre_matriculado` | `inactivo` | baja en planilla Emifast o manual (decisión #10) |
| `invitado` | `activo` | activa su cuenta con la invitación o con el QR, lo que ocurra primero; si es con el QR, la invitación pendiente se anula (decisiones #37 y #115). Con la invitación, POST /auth/activar define la contraseña y anula los demás enlaces pendientes (P-152, #310) |
| `invitado` | `inactivo` | baja manual o Emifast; la invitación pendiente se anula (decisiones #10 y #115) |
| `activo` | `bloqueado` | 5 intentos fallidos (RN-SEG-03) o 3 códigos 2FA incorrectos (RN-SEG-06, decisión #130) |
| `bloqueado` | `activo` | pasan 15 min |
| `bloqueado` | `inactivo` | baja manual o Emifast (decisión #10) |
| `activo` | `inactivo` | baja manual o Emifast |
| `inactivo` | `activo` | admin reactiva; se crean matrículas nuevas, las cerradas no se reabren (decisión #10). En esta versión la API no tiene una ruta para reactivar a un usuario y la reactivación manual no se construye (decisión #136) |

## Activación por DNI · `activacion.paso`

Pasos de la autoactivación del trabajador (RN-ACT-03..08). La de un aprobado por solicitud empieza en pin (RN-ACT-10, decisión #111). Al validar el segundo apellido (o al abrir el enlace del aprobado) la API deja una cookie httpOnly firmada de 30 minutos que solo viaja a /v1/public/activacion; los pasos correo, código y PIN la exigen y sin ella responden 409 TRANSICION_INVALIDA. Si la persona cambia de celular, vuelve a escribir su apellido, con los mismos 3 intentos, y sigue donde quedó (P-144, #278).

Estados: `dni` (inicial), `identidad` (proceso), `correo` (proceso), `codigo` (proceso), `pin` (proceso), `completada` (ok), `bloqueada` (bad)

```mermaid
stateDiagram-v2
    [*] --> dni
    [*] --> pin : solicitud aprobada: el enlace de aprobación lleva directo al PIN (decisiones #36 y #111)
    dni --> identidad : documento encontrado en planilla (decisión #39)
    identidad --> correo : segundo apellido correcto
    identidad --> bloqueada : 3 errores o «No soy yo»
    bloqueada --> identidad : pasan 30 min o admin desbloquea
    correo --> codigo : código enviado al correo
    codigo --> correo : cambiar correo
    codigo --> pin : código correcto
    pin --> completada : PIN válido creado
```

| De | A | Cuándo |
| --- | --- | --- |
| `[*]` | `pin` | solicitud aprobada: el enlace de aprobación lleva directo al PIN (decisiones #36 y #111) |
| `dni` | `identidad` | documento encontrado en planilla (decisión #39) |
| `identidad` | `correo` | segundo apellido correcto |
| `identidad` | `bloqueada` | 3 errores o «No soy yo» |
| `bloqueada` | `identidad` | pasan 30 min o admin desbloquea |
| `correo` | `codigo` | código enviado al correo |
| `codigo` | `correo` | cambiar correo |
| `codigo` | `pin` | código correcto |
| `pin` | `completada` | PIN válido creado |

## Solicitud de acceso · `solicitud_acceso.estado`

Pedido de quien no está en la planilla SCTR (RN-ACT-09..11).

Estados: `pendiente` (inicial), `aprobada` (ok), `rechazada` (bad), `vencida` (alerta)

```mermaid
stateDiagram-v2
    [*] --> pendiente
    pendiente --> aprobada : admin o supervisor habilitado aprueba → crea usuario pre_matriculado e inclusión SCTR pendiente (decisiones #36 y #58)
    pendiente --> rechazada : admin rechaza
    pendiente --> vencida : 7 días sin respuesta
```

| De | A | Cuándo |
| --- | --- | --- |
| `pendiente` | `aprobada` | admin o supervisor habilitado aprueba → crea usuario pre_matriculado e inclusión SCTR pendiente (decisiones #36 y #58) |
| `pendiente` | `rechazada` | admin rechaza |
| `pendiente` | `vencida` | 7 días sin respuesta |

## Inclusión SCTR · `solicitud_acceso.inclusion_sctr`

Inclusión en la póliza SCTR de quien fue aprobado fuera de planilla (RN-ACT-11, P-120 #219). Una inclusión descartada no vuelve a pendiente.

Estados: `no_aplica` (inicial), `pendiente` (proceso), `enviada_emifast` (proceso), `incluido` (ok), `descartado` (bad)

```mermaid
stateDiagram-v2
    [*] --> no_aplica
    no_aplica --> pendiente : se aprueba la solicitud (RN-ACT-10)
    pendiente --> enviada_emifast : la aseguradora la envía a Emifast para cotizar: Excel mientras no haya API (P-120, #219)
    enviada_emifast --> incluido : llega el documento en una planilla de la empresa (conciliación, P-120 #219)
    pendiente --> incluido : llega el documento en una planilla de la empresa (conciliación, P-120 #219)
    descartado --> incluido : llega el documento en una planilla de la empresa (conciliación, P-120 #219)
    pendiente --> descartado : AA o SA la descarta con motivo, o el usuario se da de baja (RN-USR-06, P-120 #219)
    enviada_emifast --> descartado : AA o SA la descarta con motivo, o el usuario se da de baja (RN-USR-06, P-120 #219)
```

| De | A | Cuándo |
| --- | --- | --- |
| `no_aplica` | `pendiente` | se aprueba la solicitud (RN-ACT-10) |
| `pendiente` | `enviada_emifast` | la aseguradora la envía a Emifast para cotizar: Excel mientras no haya API (P-120, #219) |
| `enviada_emifast` | `incluido` | llega el documento en una planilla de la empresa (conciliación, P-120 #219) |
| `pendiente` | `incluido` | llega el documento en una planilla de la empresa (conciliación, P-120 #219) |
| `descartado` | `incluido` | llega el documento en una planilla de la empresa (conciliación, P-120 #219) |
| `pendiente` | `descartado` | AA o SA la descarta con motivo, o el usuario se da de baja (RN-USR-06, P-120 #219) |
| `enviada_emifast` | `descartado` | AA o SA la descarta con motivo, o el usuario se da de baja (RN-USR-06, P-120 #219) |

## Sello de cumplimiento · `sello_cumplimiento.estado`

Reconocimiento por activación ≥ 80 % (RN-ACT-13, RN-ACT-14).

Estados: `en_progreso` (inicial), `otorgado` (ok), `perdido` (alerta)

```mermaid
stateDiagram-v2
    [*] --> en_progreso
    en_progreso --> otorgado : activación ≥ 80 %
    otorgado --> perdido : 7 días seguidos < 80 %
    perdido --> otorgado : vuelve a ≥ 80 %
```

| De | A | Cuándo |
| --- | --- | --- |
| `en_progreso` | `otorgado` | activación ≥ 80 % |
| `otorgado` | `perdido` | 7 días seguidos < 80 % |
| `perdido` | `otorgado` | vuelve a ≥ 80 % |

## Charla · `charla.estado`

Sesión de capacitación grupal (RN-ACT-12). Una charla cerrada no se edita: agregar o quitar asistentes, anularla o volver a cerrarla responde 409 TRANSICION_INVALIDA (P-150, #303).

Estados: `abierta` (inicial), `cerrada` (ok), `anulada` (bad)

```mermaid
stateDiagram-v2
    [*] --> abierta
    abierta --> cerrada : responsable cierra con ≥ 1 asistente
    abierta --> anulada : responsable anula (POST /charlas/{id}/anular, supuesto 2 de P-125 #225)
```

| De | A | Cuándo |
| --- | --- | --- |
| `abierta` | `cerrada` | responsable cierra con ≥ 1 asistente |
| `abierta` | `anulada` | responsable anula (POST /charlas/{id}/anular, supuesto 2 de P-125 #225) |

## Integración · `integracion.estado`

Salud de cada servicio externo (RN-INT-03, RN-INT-04, RN-INT-15).

Estados: `desactivada` (inicial), `conectada` (ok), `requiere_revision` (alerta)

```mermaid
stateDiagram-v2
    [*] --> desactivada
    desactivada --> conectada : activar + prueba OK
    conectada --> requiere_revision : errores de sync o prueba falla
    requiere_revision --> conectada : errores resueltos
    conectada --> desactivada : superadmin desactiva
```

| De | A | Cuándo |
| --- | --- | --- |
| `desactivada` | `conectada` | activar + prueba OK |
| `conectada` | `requiere_revision` | errores de sync o prueba falla |
| `requiere_revision` | `conectada` | errores resueltos |
| `conectada` | `desactivada` | superadmin desactiva |

## Lote Emifast · `lote_emifast.estado`

Lote de trabajadores recibido desde Emifast (RN-INT-17..20). El estado rechazado queda sin uso: con firma inválida responde 401 y no se guarda nada, ni lote ni payload (P-145, #281).

Estados: `recibido` (inicial), `procesando` (proceso), `procesado` (ok), `procesado_con_errores` (alerta), `rechazado` (bad)

```mermaid
stateDiagram-v2
    [*] --> recibido
    recibido --> procesando : entra a la cola
    procesando --> procesado : todas las filas OK
    procesando --> procesado_con_errores : alguna fila inválida
    recibido --> rechazado : empresa o póliza no existe, o firma inválida (decisión #34)
```

| De | A | Cuándo |
| --- | --- | --- |
| `recibido` | `procesando` | entra a la cola |
| `procesando` | `procesado` | todas las filas OK |
| `procesando` | `procesado_con_errores` | alguna fila inválida |
| `recibido` | `rechazado` | empresa o póliza no existe, o firma inválida (decisión #34) |
