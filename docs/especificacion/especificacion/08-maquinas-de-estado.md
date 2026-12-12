# Máquinas de estado

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.2 · 10 de diciembre de 2026

13 entidades. Cualquier transición no listada se rechaza con 409 TRANSICION_INVALIDA.


## Matrícula · `matricula.estado`

Inscripción de un trabajador a un curso (RN-PRO-01..05, RN-EVA-05, RN-CER-04).

Estados: `no_iniciado` (inicial), `en_curso` (proceso), `completado` (proceso), `aprobado` (ok), `desaprobado` (bad), `vencido` (alerta)

```mermaid
stateDiagram-v2
    [*] --> no_iniciado
    no_iniciado --> en_curso : abre 1.ª lección
    en_curso --> completado : avance 100 %
    completado --> aprobado : nota ≥ 14
    completado --> desaprobado : 3 intentos < 14
    desaprobado --> completado : admin da intento extra
    aprobado --> vencido : certificado vence
```

| De | A | Cuándo |
| --- | --- | --- |
| `no_iniciado` | `en_curso` | abre 1.ª lección |
| `en_curso` | `completado` | avance 100 % |
| `completado` | `aprobado` | nota ≥ 14 |
| `completado` | `desaprobado` | 3 intentos < 14 |
| `desaprobado` | `completado` | admin da intento extra |
| `aprobado` | `vencido` | certificado vence |

## Intento de evaluación · `intento.estado`

Una rendición del examen final (RN-EVA-02..07).

Estados: `en_curso` (inicial), `enviado` (ok), `expirado` (alerta), `anulado` (bad)

```mermaid
stateDiagram-v2
    [*] --> en_curso
    en_curso --> enviado : trabajador envía
    en_curso --> expirado : vence tiempo límite → se califica
    en_curso --> anulado : admin anula
```

| De | A | Cuándo |
| --- | --- | --- |
| `en_curso` | `enviado` | trabajador envía |
| `en_curso` | `expirado` | vence tiempo límite → se califica |
| `en_curso` | `anulado` | admin anula |

## Certificado · `certificado.estado`

Vigencia de 12 meses y recertificación (RN-CER-02..06).

Estados: `vigente` (inicial), `por_vencer` (alerta), `vencido` (bad), `revocado` (bad)

```mermaid
stateDiagram-v2
    [*] --> vigente
    vigente --> por_vencer : faltan ≤ 30 días
    por_vencer --> vencido : pasa vence_en
    vigente --> revocado : superadmin revoca
    por_vencer --> revocado : superadmin revoca
```

| De | A | Cuándo |
| --- | --- | --- |
| `vigente` | `por_vencer` | faltan ≤ 30 días |
| `por_vencer` | `vencido` | pasa vence_en |
| `vigente` | `revocado` | superadmin revoca |
| `por_vencer` | `revocado` | superadmin revoca |

## Importación de banco · `importacion_banco.estado`

Carga de preguntas desde Excel en dos pasos (RN-BAN-08..11).

Estados: `validando` (inicial), `lista` (proceso), `importada` (ok), `fallida` (bad), `cancelada` (bad)

```mermaid
stateDiagram-v2
    [*] --> validando
    validando --> lista : validación terminada
    validando --> fallida : archivo no es la plantilla
    lista --> importada : admin confirma
    lista --> cancelada : admin cancela
```

| De | A | Cuándo |
| --- | --- | --- |
| `validando` | `lista` | validación terminada |
| `validando` | `fallida` | archivo no es la plantilla |
| `lista` | `importada` | admin confirma |
| `lista` | `cancelada` | admin cancela |

## Envío de encuesta · `envio_encuesta.estado`

Invitación personal a responder (RN-ENC-05..07).

Estados: `programado` (inicial), `enviado` (proceso), `abierto` (proceso), `respondido` (ok), `vencido` (bad)

```mermaid
stateDiagram-v2
    [*] --> programado
    programado --> enviado : se entrega correo/WhatsApp
    enviado --> abierto : abre el enlace
    abierto --> respondido : envía respuestas
    enviado --> vencido : 15 días
    abierto --> vencido : 15 días
```

| De | A | Cuándo |
| --- | --- | --- |
| `programado` | `enviado` | se entrega correo/WhatsApp |
| `enviado` | `abierto` | abre el enlace |
| `abierto` | `respondido` | envía respuestas |
| `enviado` | `vencido` | 15 días |
| `abierto` | `vencido` | 15 días |

## Lead · `lead.estado`

Solicitud del portal FeSeguros (RN-LEA-03, RN-LEA-04).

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

Ciclo de acceso de una persona (RN-USR-05, RN-USR-06, RN-SEG-03, RN-ACT-01, RN-ACT-08).

Estados: `pre_matriculado` (inicial), `invitado` (inicial), `activo` (ok), `bloqueado` (alerta), `inactivo` (bad)

```mermaid
stateDiagram-v2
    [*] --> pre_matriculado
    pre_matriculado --> activo : se autoactiva con DNI + apellido + correo + PIN (RN-ACT-08)
    pre_matriculado --> inactivo : baja en planilla Emifast
    invitado --> activo : activa su cuenta
    activo --> bloqueado : 5 intentos fallidos
    bloqueado --> activo : pasan 15 min
    activo --> inactivo : baja manual o Emifast
    inactivo --> activo : admin reactiva
```

| De | A | Cuándo |
| --- | --- | --- |
| `pre_matriculado` | `activo` | se autoactiva con DNI + apellido + correo + PIN (RN-ACT-08) |
| `pre_matriculado` | `inactivo` | baja en planilla Emifast |
| `invitado` | `activo` | activa su cuenta |
| `activo` | `bloqueado` | 5 intentos fallidos |
| `bloqueado` | `activo` | pasan 15 min |
| `activo` | `inactivo` | baja manual o Emifast |
| `inactivo` | `activo` | admin reactiva |

## Activación por DNI · `activacion.paso`

Pasos de la autoactivación del trabajador (RN-ACT-03..08).

Estados: `dni` (inicial), `identidad` (proceso), `correo` (proceso), `codigo` (proceso), `pin` (proceso), `completada` (ok), `bloqueada` (bad)

```mermaid
stateDiagram-v2
    [*] --> dni
    dni --> identidad : DNI encontrado en planilla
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
| `dni` | `identidad` | DNI encontrado en planilla |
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
    pendiente --> aprobada : admin aprueba → crea usuario e inclusión SCTR pendiente
    pendiente --> rechazada : admin rechaza
    pendiente --> vencida : 7 días sin respuesta
```

| De | A | Cuándo |
| --- | --- | --- |
| `pendiente` | `aprobada` | admin aprueba → crea usuario e inclusión SCTR pendiente |
| `pendiente` | `rechazada` | admin rechaza |
| `pendiente` | `vencida` | 7 días sin respuesta |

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

Sesión de capacitación grupal (RN-ACT-12).

Estados: `abierta` (inicial), `cerrada` (ok), `anulada` (bad)

```mermaid
stateDiagram-v2
    [*] --> abierta
    abierta --> cerrada : responsable cierra con ≥ 1 asistente
    abierta --> anulada : responsable anula
```

| De | A | Cuándo |
| --- | --- | --- |
| `abierta` | `cerrada` | responsable cierra con ≥ 1 asistente |
| `abierta` | `anulada` | responsable anula |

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

Lote de trabajadores recibido desde Emifast (RN-INT-17..20).

Estados: `recibido` (inicial), `procesando` (proceso), `procesado` (ok), `procesado_con_errores` (alerta), `rechazado` (bad)

```mermaid
stateDiagram-v2
    [*] --> recibido
    recibido --> procesando : entra a la cola
    procesando --> procesado : todas las filas OK
    procesando --> procesado_con_errores : alguna fila inválida
    recibido --> rechazado : empresa no existe o firma inválida
```

| De | A | Cuándo |
| --- | --- | --- |
| `recibido` | `procesando` | entra a la cola |
| `procesando` | `procesado` | todas las filas OK |
| `procesando` | `procesado_con_errores` | alguna fila inválida |
| `recibido` | `rechazado` | empresa no existe o firma inválida |
