# Casos de prueba

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.2 · 10 de diciembre de 2026

91 casos de aceptación con pasos, resultado esperado y Gherkin listo para Playwright / Jest.


## Acceso y seguridad

### CP-SEG-01 · Ingreso con DNI y contraseña

**Actor:** Trabajador · **Reglas:** RN-SEG-01 · **Prioridad:** Alta · **Datos:** DNI 45392423 · Planta2026

**Dado** un trabajador activo con DNI 45392423 y contraseña «Planta2026»

**Pasos**

1. Abre el login del portal FeSeguros
2. Escribe 45392423 en «Correo o DNI»
3. Escribe la contraseña y pulsa «Ingresar»

**Resultado esperado**

- Entra a su Inicio
- Se registra ultimo_acceso y un registro de auditoría «login»

```gherkin
  @CP-SEG-01 @alta
  Escenario: Ingreso con DNI y contraseña
    Dado un trabajador activo con DNI 45392423 y contraseña «Planta2026»
    Cuando Abre el login del portal FeSeguros
    Y Escribe 45392423 en «Correo o DNI»
    Y Escribe la contraseña y pulsa «Ingresar»
    Entonces Entra a su Inicio
    Y Se registra ultimo_acceso y un registro de auditoría «login»
```

### CP-SEG-02 · DNI con menos de 8 dígitos

**Actor:** Trabajador · **Reglas:** RN-USR-01 · **Prioridad:** Media · **Datos:** 4539242

**Dado** el login abierto

**Pasos**

1. Escribe 4539242 y una contraseña
2. Pulsa «Ingresar»

**Resultado esperado**

- Muestra «Ingresa un correo válido o tu DNI de 8 dígitos.»
- No se llama a la API

```gherkin
  @CP-SEG-02 @media
  Escenario: DNI con menos de 8 dígitos
    Dado el login abierto
    Cuando Escribe 4539242 y una contraseña
    Y Pulsa «Ingresar»
    Entonces Muestra «Ingresa un correo válido o tu DNI de 8 dígitos.»
    Y No se llama a la API
```

### CP-SEG-03 · Bloqueo tras 5 intentos fallidos

**Actor:** Trabajador · **Reglas:** RN-SEG-03 · **Prioridad:** Alta

**Dado** un usuario activo

**Pasos**

1. Ingresa 5 veces una contraseña incorrecta

**Resultado esperado**

- El 5.º intento responde 423 «Demasiados intentos. Vuelve a intentar en 15 minutos.»
- usuario.estado = bloqueado y bloqueado_hasta = ahora + 15 min
- Con la contraseña correcta antes de 15 min sigue bloqueado

```gherkin
  @CP-SEG-03 @alta
  Escenario: Bloqueo tras 5 intentos fallidos
    Dado un usuario activo
    Cuando Ingresa 5 veces una contraseña incorrecta
    Entonces El 5.º intento responde 423 «Demasiados intentos. Vuelve a intentar en 15 minutos.»
    Y usuario.estado = bloqueado y bloqueado_hasta = ahora + 15 min
    Y Con la contraseña correcta antes de 15 min sigue bloqueado
```

### CP-SEG-04 · Mensaje genérico ante credenciales erradas

**Actor:** Cualquiera · **Reglas:** RN-SEG-01 · **Prioridad:** Alta · **Datos:** noexiste@andina.pe

**Dado** un correo que no existe

**Pasos**

1. Intenta ingresar con ese correo

**Resultado esperado**

- Muestra «Usuario o contraseña incorrectos.» igual que con contraseña errada
- El tiempo de respuesta es similar en ambos casos

```gherkin
  @CP-SEG-04 @alta
  Escenario: Mensaje genérico ante credenciales erradas
    Dado un correo que no existe
    Cuando Intenta ingresar con ese correo
    Entonces Muestra «Usuario o contraseña incorrectos.» igual que con contraseña errada
    Y El tiempo de respuesta es similar en ambos casos
```

### CP-SEG-05 · 2FA obligatorio para admin

**Actor:** Admin empresa · **Reglas:** RN-SEG-04, RN-SEG-05 · **Prioridad:** Alta · **Datos:** maria.fuentes@andina.pe

**Dado** María Fuentes (admin_empresa) sin dispositivo recordado

**Pasos**

1. Ingresa correo y contraseña
2. Recibe el código por correo
3. Escribe el código

**Resultado esperado**

- Antes del código no recibe tokens (requiere_2fa = true)
- Con el código correcto entra al Tablero
- En la etapa 0 el código llega solo por correo; la variante por WhatsApp se prueba desde la etapa 2 (decisión #3)

```gherkin
  @CP-SEG-05 @alta
  Escenario: 2FA obligatorio para admin
    Dado María Fuentes (admin_empresa) sin dispositivo recordado
    Cuando Ingresa correo y contraseña
    Y Recibe el código por correo
    Y Escribe el código
    Entonces Antes del código no recibe tokens (requiere_2fa = true)
    Y Con el código correcto entra al Tablero
    Y En la etapa 0 el código llega solo por correo; la variante por WhatsApp se prueba desde la etapa 2 (decisión #3)
```

### CP-SEG-06 · Código 2FA vencido

**Actor:** Admin empresa · **Reglas:** RN-SEG-05 · **Prioridad:** Alta

**Dado** un código emitido hace 6 minutos

**Pasos**

1. Escribe ese código

**Resultado esperado**

- Responde 401 «El código venció. Te enviamos uno nuevo.»
- Se emite un código nuevo y el anterior queda inválido

```gherkin
  @CP-SEG-06 @alta
  Escenario: Código 2FA vencido
    Dado un código emitido hace 6 minutos
    Cuando Escribe ese código
    Entonces Responde 401 «El código venció. Te enviamos uno nuevo.»
    Y Se emite un código nuevo y el anterior queda inválido
```

### CP-SEG-07 · Tres códigos incorrectos

**Actor:** Admin empresa · **Reglas:** RN-SEG-06 · **Prioridad:** Media

**Dado** un desafío 2FA activo

**Pasos**

1. Escribe 3 códigos incorrectos

**Resultado esperado**

- Tras el 3.º, bloqueo de 15 minutos
- El contador muestra «Te quedan N intentos» en los dos primeros

```gherkin
  @CP-SEG-07 @media
  Escenario: Tres códigos incorrectos
    Dado un desafío 2FA activo
    Cuando Escribe 3 códigos incorrectos
    Entonces Tras el 3.º, bloqueo de 15 minutos
    Y El contador muestra «Te quedan N intentos» en los dos primeros
```

### CP-SEG-08 · Recordar dispositivo 30 días

**Actor:** Admin empresa · **Reglas:** RN-SEG-07 · **Prioridad:** Media

**Dado** un ingreso con «Recordar dispositivo» marcado

**Pasos**

1. Cierra sesión y vuelve a ingresar desde el mismo navegador

**Resultado esperado**

- No pide código
- Tras cambiar la contraseña vuelve a pedir código

```gherkin
  @CP-SEG-08 @media
  Escenario: Recordar dispositivo 30 días
    Dado un ingreso con «Recordar dispositivo» marcado
    Cuando Cierra sesión y vuelve a ingresar desde el mismo navegador
    Entonces No pide código
    Y Tras cambiar la contraseña vuelve a pedir código
```

### CP-SEG-09 · Aislamiento entre empresas

**Actor:** Admin empresa · **Reglas:** RN-SEG-08, RN-ORG-02 · **Prioridad:** Crítica

**Dado** admin de Empresa Andina con token válido

**Pasos**

1. Llama GET /v1/usuarios/{id} con el id de un usuario de otra empresa

**Resultado esperado**

- Responde 404 (no revela que existe)
- La consulta directa en BD con el rol de la app tampoco lo devuelve (RLS)

```gherkin
  @CP-SEG-09 @crítica
  Escenario: Aislamiento entre empresas
    Dado admin de Empresa Andina con token válido
    Cuando Llama GET /v1/usuarios/{id} con el id de un usuario de otra empresa
    Entonces Responde 404 (no revela que existe)
    Y La consulta directa en BD con el rol de la app tampoco lo devuelve (RLS)
```

### CP-SEG-10 · Supervisor solo ve su sede

**Actor:** Supervisor · **Reglas:** RN-SEG-08 · **Prioridad:** Alta

**Dado** un supervisor con alcance Planta Lima

**Pasos**

1. Abre Calificaciones

**Resultado esperado**

- Solo aparecen trabajadores de Planta Lima
- El filtro de sede muestra solo su sede

```gherkin
  @CP-SEG-10 @alta
  Escenario: Supervisor solo ve su sede
    Dado un supervisor con alcance Planta Lima
    Cuando Abre Calificaciones
    Entonces Solo aparecen trabajadores de Planta Lima
    Y El filtro de sede muestra solo su sede
```

## Usuarios

### CP-USR-01 · Alta de operario sin correo

**Actor:** Admin empresa · **Reglas:** RN-USR-01, RN-USR-03, RN-USR-04, RN-USR-05, RN-NOT-05 · **Prioridad:** Alta · **Datos:** DNI 41671945 · 987001001

**Dado** el formulario «Nuevo usuario»

**Pasos**

1. Completa DNI 41671945, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»
2. Guarda

**Resultado esperado**

- Se crea en estado invitado, con acepta_whatsapp y whatsapp_registrado_por = el admin (decisión #12)
- Como no tiene correo, no se envía la invitación: el admin copia el enlace de activación, que vence en 7 días, y se lo entrega (decisión #12)

```gherkin
  @CP-USR-01 @alta
  Escenario: Alta de operario sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Completa DNI 41671945, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»
    Y Guarda
    Entonces Se crea en estado invitado, con acepta_whatsapp y whatsapp_registrado_por = el admin (decisión #12)
    Y Como no tiene correo, no se envía la invitación: el admin copia el enlace de activación, que vence en 7 días, y se lo entrega (decisión #12)
```

### CP-USR-02 · Gerente sin correo

**Actor:** Admin empresa · **Reglas:** RN-USR-03 · **Prioridad:** Media

**Dado** el formulario «Nuevo usuario»

**Pasos**

1. Elige un puesto de nivel gerencia
2. Deja el correo vacío y guarda

**Resultado esperado**

- Muestra «Ingresa un correo válido.» y no guarda

```gherkin
  @CP-USR-02 @media
  Escenario: Gerente sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Elige un puesto de nivel gerencia
    Y Deja el correo vacío y guarda
    Entonces Muestra «Ingresa un correo válido.» y no guarda
```

### CP-USR-03 · Documento duplicado en la empresa

**Actor:** Admin empresa · **Reglas:** RN-USR-01 · **Prioridad:** Alta · **Datos:** 45392423

**Dado** existe el DNI 45392423 en la empresa

**Pasos**

1. Crea otro usuario con el mismo DNI

**Resultado esperado**

- Responde 409 «Ya existe un trabajador con ese documento.»

```gherkin
  @CP-USR-03 @alta
  Escenario: Documento duplicado en la empresa
    Dado existe el DNI 45392423 en la empresa
    Cuando Crea otro usuario con el mismo DNI
    Entonces Responde 409 «Ya existe un trabajador con ese documento.»
```

### CP-USR-04 · Celular inválido

**Actor:** Admin empresa · **Reglas:** RN-USR-04 · **Prioridad:** Media · **Datos:** 887001001

**Dado** el formulario «Nuevo usuario»

**Pasos**

1. Escribe celular 887001001 y guarda

**Resultado esperado**

- Muestra «Ingresa un celular de 9 dígitos que empiece con 9.»

```gherkin
  @CP-USR-04 @media
  Escenario: Celular inválido
    Dado el formulario «Nuevo usuario»
    Cuando Escribe celular 887001001 y guarda
    Entonces Muestra «Ingresa un celular de 9 dígitos que empiece con 9.»
```

### CP-USR-05 · Baja de trabajador conserva certificados

**Actor:** Admin empresa · **Reglas:** RN-USR-06 · **Prioridad:** Alta

**Dado** un trabajador con 2 certificados y 1 curso en curso

**Pasos**

1. Pulsa «Desactivar»

**Resultado esperado**

- Estado inactivo; ya no puede ingresar
- La matrícula en curso se cierra sin nota
- Los 2 certificados siguen verificables

```gherkin
  @CP-USR-05 @alta
  Escenario: Baja de trabajador conserva certificados
    Dado un trabajador con 2 certificados y 1 curso en curso
    Cuando Pulsa «Desactivar»
    Entonces Estado inactivo; ya no puede ingresar
    Y La matrícula en curso se cierra sin nota
    Y Los 2 certificados siguen verificables
```

### CP-USR-06 · Importación masiva con errores

**Actor:** Admin empresa · **Reglas:** RN-USR-07 · **Prioridad:** Media

**Dado** un .xlsx con la plantilla oficial, 100 filas y 3 con DNI inválido (decisión #11)

**Pasos**

1. Sube el archivo
2. Revisa el resultado

**Resultado esperado**

- 97 usuarios creados
- Descarga Excel con las 3 filas y el motivo de cada error

```gherkin
  @CP-USR-06 @media
  Escenario: Importación masiva con errores
    Dado un .xlsx con la plantilla oficial, 100 filas y 3 con DNI inválido (decisión #11)
    Cuando Sube el archivo
    Y Revisa el resultado
    Entonces 97 usuarios creados
    Y Descarga Excel con las 3 filas y el motivo de cada error
```

## Cursos y progreso

### CP-CUR-01 · Publicar curso incompleto

**Actor:** Admin empresa · **Reglas:** RN-CUR-02 · **Prioridad:** Alta

**Dado** un curso sin portada ni evaluación final

**Pasos**

1. Pulsa «Publicar»

**Resultado esperado**

- Responde 422 «Para publicar falta: portada, evaluación final.»
- El curso sigue en borrador

```gherkin
  @CP-CUR-01 @alta
  Escenario: Publicar curso incompleto
    Dado un curso sin portada ni evaluación final
    Cuando Pulsa «Publicar»
    Entonces Responde 422 «Para publicar falta: portada, evaluación final.»
    Y El curso sigue en borrador
```

### CP-CUR-02 · Archivo de video demasiado grande

**Actor:** Admin empresa · **Reglas:** RN-CUR-06 · **Prioridad:** Media

**Dado** el editor de lección de video

**Pasos**

1. Sube un MP4 de 2.5 GB

**Resultado esperado**

- Rechaza con «El archivo supera el máximo de 2048 MB.»

```gherkin
  @CP-CUR-02 @media
  Escenario: Archivo de video demasiado grande
    Dado el editor de lección de video
    Cuando Sube un MP4 de 2.5 GB
    Entonces Rechaza con «El archivo supera el máximo de 2048 MB.»
```

### CP-PRO-01 · Lección de video se completa al 90 %

**Actor:** Trabajador · **Reglas:** RN-PRO-02, RN-PRO-03 · **Prioridad:** Alta

**Dado** un curso de 10 lecciones sin avance

**Pasos**

1. Reproduce el video de la lección 1 hasta el 90 %

**Resultado esperado**

- La lección queda completada con ✓
- avance_pct = 10

```gherkin
  @CP-PRO-01 @alta
  Escenario: Lección de video se completa al 90 %
    Dado un curso de 10 lecciones sin avance
    Cuando Reproduce el video de la lección 1 hasta el 90 %
    Entonces La lección queda completada con ✓
    Y avance_pct = 10
```

### CP-PRO-02 · No adelantar el video la primera vez

**Actor:** Trabajador · **Reglas:** RN-PRO-04 · **Prioridad:** Media

**Dado** una lección de video no vista

**Pasos**

1. Intenta arrastrar la barra al final

**Resultado esperado**

- El video no avanza más allá del punto máximo visto
- Sí permite retroceder

```gherkin
  @CP-PRO-02 @media
  Escenario: No adelantar el video la primera vez
    Dado una lección de video no vista
    Cuando Intenta arrastrar la barra al final
    Entonces El video no avanza más allá del punto máximo visto
    Y Sí permite retroceder
```

### CP-PRO-03 · Evaluación bloqueada sin 100 %

**Actor:** Trabajador · **Reglas:** RN-PRO-05 · **Prioridad:** Alta

**Dado** un curso con avance 80 %

**Pasos**

1. Pulsa «Rendir evaluación»

**Resultado esperado**

- Muestra «Completa todas las lecciones para rendir la evaluación.»

```gherkin
  @CP-PRO-03 @alta
  Escenario: Evaluación bloqueada sin 100 %
    Dado un curso con avance 80 %
    Cuando Pulsa «Rendir evaluación»
    Entonces Muestra «Completa todas las lecciones para rendir la evaluación.»
```

### CP-PRO-04 · Progreso offline

**Actor:** Trabajador · **Reglas:** RN-PRO-06, RN-PRO-07 · **Prioridad:** Media

**Dado** una lección descargada en la PWA

**Pasos**

1. Sin conexión, mira el video hasta el final
2. Recupera la conexión

**Resultado esperado**

- Al reconectar, la lección queda completada en el servidor

```gherkin
  @CP-PRO-04 @media
  Escenario: Progreso offline
    Dado una lección descargada en la PWA
    Cuando Sin conexión, mira el video hasta el final
    Y Recupera la conexión
    Entonces Al reconectar, la lección queda completada en el servidor
```

### CP-PRO-05 · Reseña desde el detalle del curso

**Actor:** Trabajador · **Reglas:** RN-PRO-09 · **Prioridad:** Media

**Dado** un curso con avance 40 %

**Pasos**

1. Pulsa «Dejar reseña»
2. Elige 4 estrellas, escribe un comentario y publica

**Resultado esperado**

- Se abre la ventana de reseña
- La reseña aparece en el curso con nombre y cargo
- Un segundo intento edita la misma reseña

```gherkin
  @CP-PRO-05 @media
  Escenario: Reseña desde el detalle del curso
    Dado un curso con avance 40 %
    Cuando Pulsa «Dejar reseña»
    Y Elige 4 estrellas, escribe un comentario y publica
    Entonces Se abre la ventana de reseña
    Y La reseña aparece en el curso con nombre y cargo
    Y Un segundo intento edita la misma reseña
```

### CP-PRO-06 · Reseña sin estrellas

**Actor:** Trabajador · **Reglas:** RN-PRO-09 · **Prioridad:** Baja

**Dado** la ventana de reseña abierta

**Pasos**

1. Pulsa «Publicar reseña» sin elegir estrellas

**Resultado esperado**

- Muestra «Elige de 1 a 5 estrellas.»

```gherkin
  @CP-PRO-06 @baja
  Escenario: Reseña sin estrellas
    Dado la ventana de reseña abierta
    Cuando Pulsa «Publicar reseña» sin elegir estrellas
    Entonces Muestra «Elige de 1 a 5 estrellas.»
```

## Banco de preguntas

### CP-BAN-01 · Pregunta de opción múltiple con una sola correcta

**Actor:** Admin empresa · **Reglas:** RN-BAN-03 · **Prioridad:** Alta

**Dado** el banco «Riesgo eléctrico y bloqueo LOTO»

**Pasos**

1. Pulsa «+ Nueva pregunta»
2. Elige Opción múltiple, completa 4 alternativas, marca solo 1 correcta y guarda

**Resultado esperado**

- Muestra «Marca al menos 2 respuestas correctas.» y no guarda

```gherkin
  @CP-BAN-01 @alta
  Escenario: Pregunta de opción múltiple con una sola correcta
    Dado el banco «Riesgo eléctrico y bloqueo LOTO»
    Cuando Pulsa «+ Nueva pregunta»
    Y Elige Opción múltiple, completa 4 alternativas, marca solo 1 correcta y guarda
    Entonces Muestra «Marca al menos 2 respuestas correctas.» y no guarda
```

### CP-BAN-02 · Pregunta duplicada

**Actor:** Admin empresa · **Reglas:** RN-BAN-05 · **Prioridad:** Media

**Dado** existe «¿Qué significa LOTO?» en el banco

**Pasos**

1. Crea «¿que significa  loto?»

**Resultado esperado**

- Responde 409 «Esta pregunta ya existe en el banco.»

```gherkin
  @CP-BAN-02 @media
  Escenario: Pregunta duplicada
    Dado existe «¿Qué significa LOTO?» en el banco
    Cuando Crea «¿que significa  loto?»
    Entonces Responde 409 «Esta pregunta ya existe en el banco.»
```

### CP-BAN-03 · Alerta de banco insuficiente

**Actor:** Admin empresa · **Reglas:** RN-BAN-07 · **Prioridad:** Alta

**Dado** evaluación de Trabajos en altura sortea 10 y el banco tiene 7

**Pasos**

1. Abre el banco

**Resultado esperado**

- Aviso «La evaluación sortea 10 preguntas, pero el banco solo tiene 7.»
- El curso no se puede publicar

```gherkin
  @CP-BAN-03 @alta
  Escenario: Alerta de banco insuficiente
    Dado evaluación de Trabajos en altura sortea 10 y el banco tiene 7
    Cuando Abre el banco
    Entonces Aviso «La evaluación sortea 10 preguntas, pero el banco solo tiene 7.»
    Y El curso no se puede publicar
```

### CP-BAN-04 · Descargar plantilla

**Actor:** Admin empresa · **Reglas:** RN-BAN-08 · **Prioridad:** Media

**Dado** el banco abierto

**Pasos**

1. Pulsa «Importar desde Excel» → «plantilla-banco-preguntas.xlsx»

**Resultado esperado**

- Descarga el .xlsx con hojas Instrucciones, Preguntas (encabezados A–I y listas desplegables) y Ejemplo

```gherkin
  @CP-BAN-04 @media
  Escenario: Descargar plantilla
    Dado el banco abierto
    Cuando Pulsa «Importar desde Excel» → «plantilla-banco-preguntas.xlsx»
    Entonces Descarga el .xlsx con hojas Instrucciones, Preguntas (encabezados A–I y listas desplegables) y Ejemplo
```

### CP-BAN-05 · Importación con filas válidas, repetida y con error

**Actor:** Admin empresa · **Reglas:** RN-BAN-09, RN-BAN-10 · **Prioridad:** Crítica · **Datos:** plantilla con 6 filas

**Dado** un Excel con 6 filas: 3 válidas, 1 repetida, 1 sin respuesta correcta, 1 con tipo «Abierta»

**Pasos**

1. Sube el archivo
2. Revisa la vista previa
3. Elige «Omitir» repetidas y pulsa «Importar»

**Resultado esperado**

- Vista previa: 3 listas · 1 repetida · 2 con error, con motivo por fila
- Fila 5: «falta la respuesta correcta (columna H)»
- Se agregan solo 3 preguntas (origen = importacion)

```gherkin
  @CP-BAN-05 @crítica
  Escenario: Importación con filas válidas, repetida y con error
    Dado un Excel con 6 filas: 3 válidas, 1 repetida, 1 sin respuesta correcta, 1 con tipo «Abierta»
    Cuando Sube el archivo
    Y Revisa la vista previa
    Y Elige «Omitir» repetidas y pulsa «Importar»
    Entonces Vista previa: 3 listas · 1 repetida · 2 con error, con motivo por fila
    Y Fila 5: «falta la respuesta correcta (columna H)»
    Y Se agregan solo 3 preguntas (origen = importacion)
```

### CP-BAN-06 · Reemplazar repetidas

**Actor:** Admin empresa · **Reglas:** RN-BAN-09 · **Prioridad:** Media

**Dado** la vista previa con 1 repetida

**Pasos**

1. Elige «Reemplazar» e importa

**Resultado esperado**

- Se importan 4 preguntas; la repetida sustituye a la original
- Los intentos ya rendidos no cambian

```gherkin
  @CP-BAN-06 @media
  Escenario: Reemplazar repetidas
    Dado la vista previa con 1 repetida
    Cuando Elige «Reemplazar» e importa
    Entonces Se importan 4 preguntas; la repetida sustituye a la original
    Y Los intentos ya rendidos no cambian
```

### CP-BAN-07 · Archivo que no es la plantilla

**Actor:** Admin empresa · **Reglas:** RN-BAN-08 · **Prioridad:** Alta

**Dado** un Excel cualquiera

**Pasos**

1. Lo sube

**Resultado esperado**

- Responde «El archivo no usa la plantilla oficial. Descárgala de nuevo.»
- Importación en estado fallida

```gherkin
  @CP-BAN-07 @alta
  Escenario: Archivo que no es la plantilla
    Dado un Excel cualquiera
    Cuando Lo sube
    Entonces Responde «El archivo no usa la plantilla oficial. Descárgala de nuevo.»
    Y Importación en estado fallida
```

### CP-BAN-08 · Descargar filas con error

**Actor:** Admin empresa · **Reglas:** RN-BAN-11 · **Prioridad:** Baja

**Dado** una importación con 2 errores

**Pasos**

1. Pulsa «Descargar filas con error»

**Resultado esperado**

- Excel con las 2 filas y la columna «Error»

```gherkin
  @CP-BAN-08 @baja
  Escenario: Descargar filas con error
    Dado una importación con 2 errores
    Cuando Pulsa «Descargar filas con error»
    Entonces Excel con las 2 filas y la columna «Error»
```

### CP-BAN-09 · Hoja Ejemplo no se importa

**Actor:** Admin empresa · **Reglas:** RN-BAN-08 · **Prioridad:** Media

**Dado** la plantilla sin tocar la hoja Ejemplo y 2 filas en Preguntas

**Pasos**

1. Importa

**Resultado esperado**

- Se leen 2 filas, no 5

```gherkin
  @CP-BAN-09 @media
  Escenario: Hoja Ejemplo no se importa
    Dado la plantilla sin tocar la hoja Ejemplo y 2 filas en Preguntas
    Cuando Importa
    Entonces Se leen 2 filas, no 5
```

## Evaluación final

### CP-EVA-01 · Sorteo distinto por intento

**Actor:** Trabajador · **Reglas:** RN-EVA-02 · **Prioridad:** Alta

**Dado** banco de 32 preguntas, sorteo de 10

**Pasos**

1. Inicia el intento 1 y anota las preguntas
2. Inicia el intento 2 (después de 24 h)

**Resultado esperado**

- Cada intento tiene 10 preguntas
- El conjunto u orden difiere entre intentos

```gherkin
  @CP-EVA-01 @alta
  Escenario: Sorteo distinto por intento
    Dado banco de 32 preguntas, sorteo de 10
    Cuando Inicia el intento 1 y anota las preguntas
    Y Inicia el intento 2 (después de 24 h)
    Entonces Cada intento tiene 10 preguntas
    Y El conjunto u orden difiere entre intentos
```

### CP-EVA-02 · Cálculo de nota

**Actor:** Trabajador · **Reglas:** RN-EVA-03, RN-EVA-04 · **Prioridad:** Crítica · **Datos:** 7/10

**Dado** un intento de 10 preguntas

**Pasos**

1. Responde 7 correctas y envía

**Resultado esperado**

- Nota 14.0 → Aprobado
- Se emite certificado

```gherkin
  @CP-EVA-02 @crítica
  Escenario: Cálculo de nota
    Dado un intento de 10 preguntas
    Cuando Responde 7 correctas y envía
    Entonces Nota 14.0 → Aprobado
    Y Se emite certificado
```

### CP-EVA-03 · Múltiple sin puntaje parcial

**Actor:** Trabajador · **Reglas:** RN-EVA-03 · **Prioridad:** Alta

**Dado** una pregunta múltiple con correctas A, B, D

**Pasos**

1. Marca A y B

**Resultado esperado**

- La pregunta cuenta como incorrecta

```gherkin
  @CP-EVA-03 @alta
  Escenario: Múltiple sin puntaje parcial
    Dado una pregunta múltiple con correctas A, B, D
    Cuando Marca A y B
    Entonces La pregunta cuenta como incorrecta
```

### CP-EVA-04 · Espera de 24 horas entre intentos

**Actor:** Trabajador · **Reglas:** RN-EVA-05 · **Prioridad:** Alta

**Dado** intento 1 desaprobado hace 2 horas

**Pasos**

1. Pulsa «Rendir evaluación»

**Resultado esperado**

- Muestra «Podrás volver a intentarlo el {fecha} a las {hora}.»

```gherkin
  @CP-EVA-04 @alta
  Escenario: Espera de 24 horas entre intentos
    Dado intento 1 desaprobado hace 2 horas
    Cuando Pulsa «Rendir evaluación»
    Entonces Muestra «Podrás volver a intentarlo el {fecha} a las {hora}.»
```

### CP-EVA-05 · Tres intentos desaprobados

**Actor:** Trabajador · **Reglas:** RN-EVA-05 · **Prioridad:** Alta

**Dado** intentos 1 y 2 con nota < 14

**Pasos**

1. Rinde el intento 3 con nota 12

**Resultado esperado**

- Matrícula en estado desaprobado
- El botón de evaluación desaparece
- El admin ve al trabajador en «Requieren acción»

```gherkin
  @CP-EVA-05 @alta
  Escenario: Tres intentos desaprobados
    Dado intentos 1 y 2 con nota < 14
    Cuando Rinde el intento 3 con nota 12
    Entonces Matrícula en estado desaprobado
    Y El botón de evaluación desaparece
    Y El admin ve al trabajador en «Requieren acción»
```

### CP-EVA-06 · Intento extra por admin

**Actor:** Admin empresa · **Reglas:** RN-EVA-05 · **Prioridad:** Media

**Dado** una matrícula desaprobada

**Pasos**

1. Pulsa «Habilitar intento extra»

**Resultado esperado**

- El trabajador puede rendir 1 vez más de inmediato, sin esperar 24 horas (decisión #22)
- Queda registro de auditoría con el motivo

```gherkin
  @CP-EVA-06 @media
  Escenario: Intento extra por admin
    Dado una matrícula desaprobada
    Cuando Pulsa «Habilitar intento extra»
    Entonces El trabajador puede rendir 1 vez más de inmediato, sin esperar 24 horas (decisión #22)
    Y Queda registro de auditoría con el motivo
```

### CP-EVA-07 · Tiempo límite vence

**Actor:** Trabajador · **Reglas:** RN-EVA-06 · **Prioridad:** Media

**Dado** evaluación con 15 min, 6 respondidas de 10

**Pasos**

1. Deja pasar el tiempo

**Resultado esperado**

- Se envía sola y califica 4 sin responder como incorrectas

```gherkin
  @CP-EVA-07 @media
  Escenario: Tiempo límite vence
    Dado evaluación con 15 min, 6 respondidas de 10
    Cuando Deja pasar el tiempo
    Entonces Se envía sola y califica 4 sin responder como incorrectas
```

### CP-EVA-08 · Mejor nota cuenta

**Actor:** Trabajador · **Reglas:** RN-EVA-08 · **Prioridad:** Media

**Dado** intento 1 = 15, intento 2 no aplica (ya aprobado)

**Pasos**

1. Revisa Calificaciones

**Resultado esperado**

- Nota final 15

```gherkin
  @CP-EVA-08 @media
  Escenario: Mejor nota cuenta
    Dado intento 1 = 15, intento 2 no aplica (ya aprobado)
    Cuando Revisa Calificaciones
    Entonces Nota final 15
```

## Calificaciones y certificados

### CP-CER-01 · Vigencia de 1 año

**Actor:** Sistema · **Reglas:** RN-CER-02, RN-CER-04 · **Prioridad:** Alta

**Dado** certificado emitido el 05/12/2025

**Pasos**

1. Corre el job diario el 05/11/2026

**Resultado esperado**

- Pasa a por_vencer (faltan ≤ alerta_vencimiento_dias de la empresa: 30 por defecto, decisión #26)
- Se crea la matrícula de recertificación y se avisa al trabajador

```gherkin
  @CP-CER-01 @alta
  Escenario: Vigencia de 1 año
    Dado certificado emitido el 05/12/2025
    Cuando Corre el job diario el 05/11/2026
    Entonces Pasa a por_vencer (faltan ≤ alerta_vencimiento_dias de la empresa: 30 por defecto, decisión #26)
    Y Se crea la matrícula de recertificación y se avisa al trabajador
```

### CP-CER-02 · Certificado vencido

**Actor:** Sistema · **Reglas:** RN-CER-04 · **Prioridad:** Alta

**Dado** vence_en = 04/12/2026

**Pasos**

1. Corre el job el 05/12/2026 00:05

**Resultado esperado**

- Estado vencido
- Aparece en «Requieren acción»

```gherkin
  @CP-CER-02 @alta
  Escenario: Certificado vencido
    Dado vence_en = 04/12/2026
    Cuando Corre el job el 05/12/2026 00:05
    Entonces Estado vencido
    Y Aparece en «Requieren acción»
```

### CP-CER-03 · Verificación pública por QR

**Actor:** Público · **Reglas:** RN-CER-01 · **Prioridad:** Media

**Dado** un código FS-SST-2026-7KQ2M9XA (decisión #27)

**Pasos**

1. Abre /verificar/FS-SST-2026-7KQ2M9XA

**Resultado esperado**

- Muestra nombre, curso, fecha y vigencia
- No muestra el DNI completo

```gherkin
  @CP-CER-03 @media
  Escenario: Verificación pública por QR
    Dado un código FS-SST-2026-7KQ2M9XA (decisión #27)
    Cuando Abre /verificar/FS-SST-2026-7KQ2M9XA
    Entonces Muestra nombre, curso, fecha y vigencia
    Y No muestra el DNI completo
```

### CP-CAL-01 · Dashboard de calificaciones

**Actor:** Admin empresa · **Reglas:** RN-CER-07 · **Prioridad:** Alta

**Dado** 48 trabajadores y 247 calificaciones (datos de prueba)

**Pasos**

1. Abre Calificaciones

**Resultado esperado**

- KPIs: promedio general, % aprobación, desaprobados, recertificación, pendientes
- Gráficos de distribución y aprobación por curso y sede
- Lista por trabajador ordenada: primero los que requieren acción

```gherkin
  @CP-CAL-01 @alta
  Escenario: Dashboard de calificaciones
    Dado 48 trabajadores y 247 calificaciones (datos de prueba)
    Cuando Abre Calificaciones
    Entonces KPIs: promedio general, % aprobación, desaprobados, recertificación, pendientes
    Y Gráficos de distribución y aprobación por curso y sede
    Y Lista por trabajador ordenada: primero los que requieren acción
```

### CP-CAL-02 · Filtro por gráfico

**Actor:** Admin empresa · **Reglas:** RN-CER-07 · **Prioridad:** Media

**Dado** el dashboard abierto

**Pasos**

1. Pulsa «Trabajos en altura» en el gráfico por curso

**Resultado esperado**

- Toda la pantalla se filtra por ese curso
- El gráfico por curso sigue mostrando todos los cursos

```gherkin
  @CP-CAL-02 @media
  Escenario: Filtro por gráfico
    Dado el dashboard abierto
    Cuando Pulsa «Trabajos en altura» en el gráfico por curso
    Entonces Toda la pantalla se filtra por ese curso
    Y El gráfico por curso sigue mostrando todos los cursos
```

### CP-CAL-03 · Buscar por DNI

**Actor:** Admin empresa · **Reglas:**  · **Prioridad:** Media · **Datos:** 47706962

**Dado** el dashboard abierto

**Pasos**

1. Escribe 47706962 en el buscador

**Resultado esperado**

- Aparece solo Silvia Ponce

```gherkin
  @CP-CAL-03 @media
  Escenario: Buscar por DNI
    Dado el dashboard abierto
    Cuando Escribe 47706962 en el buscador
    Entonces Aparece solo Silvia Ponce
```

### CP-CAL-04 · Exportar Excel completo

**Actor:** Admin empresa · **Reglas:** RN-CER-08 · **Prioridad:** Crítica

**Dado** filtros activos (curso = Trabajos en altura)

**Pasos**

1. Pulsa «Exportar Excel · todas las calificaciones»

**Resultado esperado**

- El Excel trae todas las filas (247), no solo las filtradas
- Columnas en el orden de RN-CER-08
- Notas < 14 en rojo; encabezado fijo; filtros en encabezado
- «Días para vencer» calculado con la fecha de corte

```gherkin
  @CP-CAL-04 @crítica
  Escenario: Exportar Excel completo
    Dado filtros activos (curso = Trabajos en altura)
    Cuando Pulsa «Exportar Excel · todas las calificaciones»
    Entonces El Excel trae todas las filas (247), no solo las filtradas
    Y Columnas en el orden de RN-CER-08
    Y Notas < 14 en rojo; encabezado fijo; filtros en encabezado
    Y «Días para vencer» calculado con la fecha de corte
```

### CP-CAL-05 · Exportar solo lo filtrado

**Actor:** Admin empresa · **Reglas:** RN-CER-08 · **Prioridad:** Media

**Dado** filtro «Requieren acción» activo

**Pasos**

1. Pulsa «Exportar solo lo filtrado»

**Resultado esperado**

- Descarga CSV con separador ; y tildes correctas (UTF-8 con BOM)
- Mismo número de filas que la vista

```gherkin
  @CP-CAL-05 @media
  Escenario: Exportar solo lo filtrado
    Dado filtro «Requieren acción» activo
    Cuando Pulsa «Exportar solo lo filtrado»
    Entonces Descarga CSV con separador ; y tildes correctas (UTF-8 con BOM)
    Y Mismo número de filas que la vista
```

### CP-CAL-06 · Exportación grande en cola

**Actor:** Admin aseguradora · **Reglas:** RN-CER-09 · **Prioridad:** Baja

**Dado** más de 5,000 calificaciones

**Pasos**

1. Exporta

**Resultado esperado**

- Mensaje «Te enviaremos el archivo por correo»
- Correo con enlace que vence en 24 h

```gherkin
  @CP-CAL-06 @baja
  Escenario: Exportación grande en cola
    Dado más de 5,000 calificaciones
    Cuando Exporta
    Entonces Mensaje «Te enviaremos el archivo por correo»
    Y Correo con enlace que vence en 24 h
```

## Encuestas

### CP-ENC-01 · Pregunta sin categoría

**Actor:** Admin empresa · **Reglas:** RN-ENC-01 · **Prioridad:** Alta

**Dado** Encuestas → Configuración → Preguntas

**Pasos**

1. Pulsa «+ Agregar pregunta»
2. Escribe el texto, elige Estrellas y pulsa «Guardar» sin categoría

**Resultado esperado**

- Muestra «Elige la categoría de evaluación de la pregunta.»

```gherkin
  @CP-ENC-01 @alta
  Escenario: Pregunta sin categoría
    Dado Encuestas → Configuración → Preguntas
    Cuando Pulsa «+ Agregar pregunta»
    Y Escribe el texto, elige Estrellas y pulsa «Guardar» sin categoría
    Entonces Muestra «Elige la categoría de evaluación de la pregunta.»
```

### CP-ENC-02 · Crear categoría nueva

**Actor:** Admin empresa · **Reglas:** RN-ENC-02 · **Prioridad:** Media

**Dado** una pregunta en edición

**Pasos**

1. Escribe «Seguridad» y pulsa «+ Crear categoría»
2. Guarda

**Resultado esperado**

- La categoría se crea y queda elegida
- Aparece en el resumen de categorías y en el promedio del dashboard

```gherkin
  @CP-ENC-02 @media
  Escenario: Crear categoría nueva
    Dado una pregunta en edición
    Cuando Escribe «Seguridad» y pulsa «+ Crear categoría»
    Y Guarda
    Entonces La categoría se crea y queda elegida
    Y Aparece en el resumen de categorías y en el promedio del dashboard
```

### CP-ENC-03 · Un solo envío por trabajador y curso

**Actor:** Sistema · **Reglas:** RN-ENC-05 · **Prioridad:** Alta

**Dado** disparadores «al aprobar» y «al emitir certificado» activos

**Pasos**

1. El trabajador aprueba y se emite el certificado

**Resultado esperado**

- Se crea un único envio_encuesta

```gherkin
  @CP-ENC-03 @alta
  Escenario: Un solo envío por trabajador y curso
    Dado disparadores «al aprobar» y «al emitir certificado» activos
    Cuando El trabajador aprueba y se emite el certificado
    Entonces Se crea un único envio_encuesta
```

### CP-ENC-04 · Responder por enlace sin contraseña

**Actor:** Trabajador · **Reglas:** RN-ENC-06, RN-ENC-08 · **Prioridad:** Crítica

**Dado** un envío por WhatsApp

**Pasos**

1. Abre el enlace en el celular
2. Responde todas las preguntas y envía

**Resultado esperado**

- Ve la encuesta sin iniciar sesión
- Estado respondido
- Al reabrir el enlace: «Esta encuesta ya fue respondida»

```gherkin
  @CP-ENC-04 @crítica
  Escenario: Responder por enlace sin contraseña
    Dado un envío por WhatsApp
    Cuando Abre el enlace en el celular
    Y Responde todas las preguntas y envía
    Entonces Ve la encuesta sin iniciar sesión
    Y Estado respondido
    Y Al reabrir el enlace: «Esta encuesta ya fue respondida»
```

### CP-ENC-05 · Enlace vencido

**Actor:** Trabajador · **Reglas:** RN-ENC-06 · **Prioridad:** Media

**Dado** un envío de hace 16 días

**Pasos**

1. Abre el enlace

**Resultado esperado**

- Pantalla «Este enlace venció» (410)

```gherkin
  @CP-ENC-05 @media
  Escenario: Enlace vencido
    Dado un envío de hace 16 días
    Cuando Abre el enlace
    Entonces Pantalla «Este enlace venció» (410)
```

### CP-ENC-06 · Recordatorio único

**Actor:** Sistema · **Reglas:** RN-ENC-07 · **Prioridad:** Media

**Dado** recordatorio a 3 días y sin respuesta

**Pasos**

1. Pasan 3 y luego 6 días

**Resultado esperado**

- Se envía 1 recordatorio a los 3 días y ninguno más

```gherkin
  @CP-ENC-06 @media
  Escenario: Recordatorio único
    Dado recordatorio a 3 días y sin respuesta
    Cuando Pasan 3 y luego 6 días
    Entonces Se envía 1 recordatorio a los 3 días y ninguno más
```

### CP-ENC-07 · Promedio por categoría

**Actor:** Admin empresa · **Reglas:** RN-ENC-09 · **Prioridad:** Alta

**Dado** Contenido con 2 preguntas: estrellas 4 y NPS 8

**Pasos**

1. Abre el dashboard de encuestas

**Resultado esperado**

- Contenido = ((4/5 + 8/10)/2) × 5 = 4.0 / 5 y se indica «(2 preguntas)»

```gherkin
  @CP-ENC-07 @alta
  Escenario: Promedio por categoría
    Dado Contenido con 2 preguntas: estrellas 4 y NPS 8
    Cuando Abre el dashboard de encuestas
    Entonces Contenido = ((4/5 + 8/10)/2) × 5 = 4.0 / 5 y se indica «(2 preguntas)»
```

### CP-ENC-08 · WhatsApp sin consentimiento

**Actor:** Sistema · **Reglas:** RN-ENC-12, RN-NOT-01 · **Prioridad:** Alta

**Dado** trabajador con acepta_whatsapp = false y con correo

**Pasos**

1. Se dispara la encuesta

**Resultado esperado**

- Se envía solo por correo

```gherkin
  @CP-ENC-08 @alta
  Escenario: WhatsApp sin consentimiento
    Dado trabajador con acepta_whatsapp = false y con correo
    Cuando Se dispara la encuesta
    Entonces Se envía solo por correo
```

### CP-ENC-09 · Abrir informe PDF

**Actor:** Admin empresa · **Reglas:** RN-REP-01, RN-REP-03 · **Prioridad:** Media

**Dado** Encuestas → Dashboard

**Pasos**

1. Pulsa «⬇ Informe PDF»

**Resultado esperado**

- Abre el informe con marca FeSeguros y «Plataforma operada por NOVIT Learning»
- Sección 3 con promedio por categoría de evaluación

```gherkin
  @CP-ENC-09 @media
  Escenario: Abrir informe PDF
    Dado Encuestas → Dashboard
    Cuando Pulsa «⬇ Informe PDF»
    Entonces Abre el informe con marca FeSeguros y «Plataforma operada por NOVIT Learning»
    Y Sección 3 con promedio por categoría de evaluación
```

## Comunidades

### CP-COM-01 · Trabajador no publica anuncios

**Actor:** Trabajador · **Reglas:** RN-COM-02 · **Prioridad:** Media

**Dado** el compositor de la comunidad SST

**Pasos**

1. Busca el tipo «Anuncio»

**Resultado esperado**

- No aparece la opción; la API responde 403 si se fuerza

```gherkin
  @CP-COM-01 @media
  Escenario: Trabajador no publica anuncios
    Dado el compositor de la comunidad SST
    Cuando Busca el tipo «Anuncio»
    Entonces No aparece la opción; la API responde 403 si se fuerza
```

### CP-COM-02 · Mejor respuesta

**Actor:** Trabajador · **Reglas:** RN-COM-03 · **Prioridad:** Media

**Dado** una pregunta propia con 2 respuestas

**Pasos**

1. Marca una como mejor respuesta

**Resultado esperado**

- La pregunta queda «Resuelta» y sale de «Sin responder»

```gherkin
  @CP-COM-02 @media
  Escenario: Mejor respuesta
    Dado una pregunta propia con 2 respuestas
    Cuando Marca una como mejor respuesta
    Entonces La pregunta queda «Resuelta» y sale de «Sin responder»
```

### CP-COM-03 · Evento sin cupos

**Actor:** Trabajador · **Reglas:** RN-COM-05 · **Prioridad:** Baja

**Dado** evento con 0 cupos libres

**Pasos**

1. Pulsa «Asistiré»

**Resultado esperado**

- Muestra «No quedan cupos.»

```gherkin
  @CP-COM-03 @baja
  Escenario: Evento sin cupos
    Dado evento con 0 cupos libres
    Cuando Pulsa «Asistiré»
    Entonces Muestra «No quedan cupos.»
```

### CP-COM-04 · Ocultar por 3 reportes

**Actor:** Sistema · **Reglas:** RN-COM-07 · **Prioridad:** Media

**Dado** una publicación con 2 reportes

**Pasos**

1. Un tercer usuario la reporta

**Resultado esperado**

- La publicación se oculta hasta revisión

```gherkin
  @CP-COM-04 @media
  Escenario: Ocultar por 3 reportes
    Dado una publicación con 2 reportes
    Cuando Un tercer usuario la reporta
    Entonces La publicación se oculta hasta revisión
```

## Activación por DNI

### CP-ACT-01 · Pre-matrícula sin contacto desde Emifast

**Actor:** Emifast · **Reglas:** RN-ACT-01, RN-INT-19 · **Prioridad:** Crítica · **Datos:** DNI 45781236

**Dado** la póliza SCTR-2026-004512 de Empresa Andina vigente

**Pasos**

1. Emifast envía la planilla con DNI 45781236, Juan Alberto, Quispe, Mamani, sin correo ni celular

**Resultado esperado**

- El usuario queda pre_matriculado (origen emifast) y en planilla_trabajador
- Tiene matrícula en el curso base de la aseguradora (SST en el piloto, decisión #16)
- No se envía correo ni WhatsApp

```gherkin
  @CP-ACT-01 @crítica
  Escenario: Pre-matrícula sin contacto desde Emifast
    Dado la póliza SCTR-2026-004512 de Empresa Andina vigente
    Cuando Emifast envía la planilla con DNI 45781236, Juan Alberto, Quispe, Mamani, sin correo ni celular
    Entonces El usuario queda pre_matriculado (origen emifast) y en planilla_trabajador
    Y Tiene matrícula en el curso base de la aseguradora (SST en el piloto, decisión #16)
    Y No se envía correo ni WhatsApp
```

### CP-ACT-02 · Emifast obtiene el QR para la constancia

**Actor:** Emifast · **Reglas:** RN-ACT-02 · **Prioridad:** Crítica

**Dado** la póliza creada

**Pasos**

1. POST /emifast/polizas/SCTR-2026-004512/activacion dos veces

**Resultado esperado**

- 200 con codigo ANDINA, url y QR
- La segunda llamada devuelve el mismo enlace

```gherkin
  @CP-ACT-02 @crítica
  Escenario: Emifast obtiene el QR para la constancia
    Dado la póliza creada
    Cuando POST /emifast/polizas/SCTR-2026-004512/activacion dos veces
    Entonces 200 con codigo ANDINA, url y QR
    Y La segunda llamada devuelve el mismo enlace
```

### CP-ACT-03 · Activación completa del trabajador

**Actor:** Trabajador · **Reglas:** RN-ACT-03..08 · **Prioridad:** Crítica · **Datos:** DNI 45781236 · Mamani · juan.quispe@gmail.com · código 482913 · PIN 274915

**Dado** Juan pre_matriculado y el enlace /a/ANDINA?o=qr_constancia

**Pasos**

1. Abre el enlace y escribe su DNI
2. Confirma «Sí, soy yo»
3. Escribe «mámani» como segundo apellido
4. Registra el correo juan.quispe@gmail.com y recibe el código por correo
5. Escribe el código
6. Crea el PIN 274915

**Resultado esperado**

- Antes de verificar solo ve «JUAN A. Q. M.»
- Acepta el apellido sin importar tildes ni mayúsculas
- La cuenta pasa a activo con correo_verificado_en y canal_origen qr_constancia
- Entra al curso base (SST en el piloto, decisión #16)
- Puede volver a ingresar con DNI + PIN

```gherkin
  @CP-ACT-03 @crítica
  Escenario: Activación completa del trabajador
    Dado Juan pre_matriculado y el enlace /a/ANDINA?o=qr_constancia
    Cuando Abre el enlace y escribe su DNI
    Y Confirma «Sí, soy yo»
    Y Escribe «mámani» como segundo apellido
    Y Registra el correo juan.quispe@gmail.com y recibe el código por correo
    Y Escribe el código
    Y Crea el PIN 274915
    Entonces Antes de verificar solo ve «JUAN A. Q. M.»
    Y Acepta el apellido sin importar tildes ni mayúsculas
    Y La cuenta pasa a activo con correo_verificado_en y canal_origen qr_constancia
    Y Entra al curso base (SST en el piloto, decisión #16)
    Y Puede volver a ingresar con DNI + PIN
```

### CP-ACT-04 · Segundo apellido incorrecto 3 veces

**Actor:** Trabajador · **Reglas:** RN-ACT-04 · **Prioridad:** Crítica

**Dado** Juan en el paso de identidad

**Pasos**

1. Escribe «Mendoza» tres veces

**Resultado esperado**

- Los dos primeros muestran «Te quedan N intentos»
- Al 3.º la activación queda bloqueada 30 min
- El admin de la empresa recibe la alerta

```gherkin
  @CP-ACT-04 @crítica
  Escenario: Segundo apellido incorrecto 3 veces
    Dado Juan en el paso de identidad
    Cuando Escribe «Mendoza» tres veces
    Entonces Los dos primeros muestran «Te quedan N intentos»
    Y Al 3.º la activación queda bloqueada 30 min
    Y El admin de la empresa recibe la alerta
```

### CP-ACT-05 · «No soy yo»

**Actor:** Trabajador · **Reglas:** RN-ACT-04 · **Prioridad:** Alta

**Dado** el paso «¿Eres tú?»

**Pasos**

1. Pulsa «No soy yo»

**Resultado esperado**

- Se detiene la activación y se alerta al admin de la empresa

```gherkin
  @CP-ACT-05 @alta
  Escenario: «No soy yo»
    Dado el paso «¿Eres tú?»
    Cuando Pulsa «No soy yo»
    Entonces Se detiene la activación y se alerta al admin de la empresa
```

### CP-ACT-06 · Correo usado en 2 cuentas

**Actor:** Trabajador · **Reglas:** RN-ACT-05 · **Prioridad:** Crítica · **Datos:** cuadrilla.andina@gmail.com

**Dado** el correo cuadrilla.andina@gmail.com ya verificado en 2 cuentas

**Pasos**

1. Intenta registrarlo en una tercera

**Resultado esperado**

- 409 CORREO_LIMITE con el mensaje de modo charla
- El admin de la empresa recibe la alerta

```gherkin
  @CP-ACT-06 @crítica
  Escenario: Correo usado en 2 cuentas
    Dado el correo cuadrilla.andina@gmail.com ya verificado en 2 cuentas
    Cuando Intenta registrarlo en una tercera
    Entonces 409 CORREO_LIMITE con el mensaje de modo charla
    Y El admin de la empresa recibe la alerta
```

### CP-ACT-07 · Código vencido y límite de reenvíos

**Actor:** Trabajador · **Reglas:** RN-ACT-06 · **Prioridad:** Alta

**Dado** un código emitido hace 11 min

**Pasos**

1. Escribe ese código
2. Pide 4 reenvíos en la misma hora

**Resultado esperado**

- El código vencido se rechaza
- El 4.º reenvío responde 429

```gherkin
  @CP-ACT-07 @alta
  Escenario: Código vencido y límite de reenvíos
    Dado un código emitido hace 11 min
    Cuando Escribe ese código
    Y Pide 4 reenvíos en la misma hora
    Entonces El código vencido se rechaza
    Y El 4.º reenvío responde 429
```

### CP-ACT-08 · PIN trivial

**Actor:** Trabajador · **Reglas:** RN-ACT-07 · **Prioridad:** Alta

**Dado** el paso PIN

**Pasos**

1. Prueba 123456, 111111 y 578123 (contiene 4 dígitos seguidos del DNI 45781236)

**Resultado esperado**

- Los tres se rechazan con el mensaje correspondiente

```gherkin
  @CP-ACT-08 @alta
  Escenario: PIN trivial
    Dado el paso PIN
    Cuando Prueba 123456, 111111 y 578123 (contiene 4 dígitos seguidos del DNI 45781236)
    Entonces Los tres se rechazan con el mensaje correspondiente
```

### CP-ACT-09 · DNI ya activo

**Actor:** Trabajador · **Reglas:** RN-ACT-03 · **Prioridad:** Media · **Datos:** DNI 41234567

**Dado** Rosa Díaz ya activada

**Pasos**

1. Escribe su DNI en el enlace

**Resultado esperado**

- Indica que ingrese con DNI + PIN y ofrece «Olvidé mi PIN»

```gherkin
  @CP-ACT-09 @media
  Escenario: DNI ya activo
    Dado Rosa Díaz ya activada
    Cuando Escribe su DNI en el enlace
    Entonces Indica que ingrese con DNI + PIN y ofrece «Olvidé mi PIN»
```

### CP-ACT-10 · Solicitud de acceso fuera de planilla

**Actor:** Trabajador · **Reglas:** RN-ACT-09 · **Prioridad:** Crítica · **Datos:** DNI 70123456

**Dado** el DNI 70123456 no está en la planilla

**Pasos**

1. Escribe su DNI
2. Completa nombres, cargo, sede y correo y verifica el código (decisión #58)
3. Envía la solicitud
4. Intenta enviar otra

**Resultado esperado**

- Se crea una solicitud pendiente y el admin recibe un correo con aprobar/rechazar
- La segunda responde 409 «Ya tienes una solicitud en revisión.»

```gherkin
  @CP-ACT-10 @crítica
  Escenario: Solicitud de acceso fuera de planilla
    Dado el DNI 70123456 no está en la planilla
    Cuando Escribe su DNI
    Y Completa nombres, cargo, sede y correo y verifica el código (decisión #58)
    Y Envía la solicitud
    Y Intenta enviar otra
    Entonces Se crea una solicitud pendiente y el admin recibe un correo con aprobar/rechazar
    Y La segunda responde 409 «Ya tienes una solicitud en revisión.»
```

### CP-ACT-11 · Aprobación y alerta de inclusión SCTR

**Actor:** Admin empresa · **Reglas:** RN-ACT-10, RN-ACT-11 · **Prioridad:** Crítica

**Dado** una solicitud pendiente

**Pasos**

1. María Fuentes aprueba en Activación → Solicitudes

**Resultado esperado**

- Se crea el usuario pre_matriculado (origen solicitud) con matrícula en el curso base (decisiones #16 y #36)
- El trabajador recibe un correo con un enlace personal de un solo uso, que vence en 7 días, para crear su PIN (decisión #36)
- inclusion_sctr = pendiente y aparece en la bandeja de la aseguradora
- No suma al % de activación hasta ser incluido

```gherkin
  @CP-ACT-11 @crítica
  Escenario: Aprobación y alerta de inclusión SCTR
    Dado una solicitud pendiente
    Cuando María Fuentes aprueba en Activación → Solicitudes
    Entonces Se crea el usuario pre_matriculado (origen solicitud) con matrícula en el curso base (decisiones #16 y #36)
    Y El trabajador recibe un correo con un enlace personal de un solo uso, que vence en 7 días, para crear su PIN (decisión #36)
    Y inclusion_sctr = pendiente y aparece en la bandeja de la aseguradora
    Y No suma al % de activación hasta ser incluido
```

### CP-ACT-12 · Conciliación automática de la inclusión

**Actor:** Emifast · **Reglas:** RN-ACT-11 · **Prioridad:** Alta

**Dado** una solicitud aprobada con inclusion_sctr = enviada_emifast

**Pasos**

1. Emifast envía una planilla que incluye ese DNI

**Resultado esperado**

- inclusion_sctr = incluido
- El trabajador entra al denominador y numerador del %

```gherkin
  @CP-ACT-12 @alta
  Escenario: Conciliación automática de la inclusión
    Dado una solicitud aprobada con inclusion_sctr = enviada_emifast
    Cuando Emifast envía una planilla que incluye ese DNI
    Entonces inclusion_sctr = incluido
    Y El trabajador entra al denominador y numerador del %
```

### CP-ACT-13 · Modo charla

**Actor:** Supervisor · **Reglas:** RN-ACT-12, RN-ACT-13 · **Prioridad:** Alta

**Dado** Juan pre_matriculado sin correo ni celular

**Pasos**

1. Rosa Díaz crea una charla del curso base (SST en el piloto, decisión #16)
2. Agrega el DNI 45781236 y el DNI 11111111
3. Cierra la charla

**Resultado esperado**

- 11111111 se rechaza: no está en la planilla
- Juan queda registrado en charla y cuenta en el % de activación
- No se emite certificado

```gherkin
  @CP-ACT-13 @alta
  Escenario: Modo charla
    Dado Juan pre_matriculado sin correo ni celular
    Cuando Rosa Díaz crea una charla del curso base (SST en el piloto, decisión #16)
    Y Agrega el DNI 45781236 y el DNI 11111111
    Y Cierra la charla
    Entonces 11111111 se rechaza: no está en la planilla
    Y Juan queda registrado en charla y cuenta en el % de activación
    Y No se emite certificado
```

### CP-ACT-14 · Sello al 80 %

**Actor:** Admin empresa · **Reglas:** RN-ACT-13, RN-ACT-14 · **Prioridad:** Alta

**Dado** 40 en planilla y 31 activados o en charla (78 %)

**Pasos**

1. Registra a un trabajador más en una charla

**Resultado esperado**

- El panel muestra 32 de 40 (80 %) y el sello otorgado
- El reporte de cumplimiento muestra el sello y el registro de la Ley 29783

```gherkin
  @CP-ACT-14 @alta
  Escenario: Sello al 80 %
    Dado 40 en planilla y 31 activados o en charla (78 %)
    Cuando Registra a un trabajador más en una charla
    Entonces El panel muestra 32 de 40 (80 %) y el sello otorgado
    Y El reporte de cumplimiento muestra el sello y el registro de la Ley 29783
```

### CP-ACT-15 · Empresa sin arranque

**Actor:** Aseguradora · **Reglas:** RN-ACT-15 · **Prioridad:** Media

**Dado** póliza con emitida_en hace 7 días y 6 % de activación (decisión #41)

**Pasos**

1. Corre el job diario

**Resultado esperado**

- La empresa aparece «Sin arranque» en Activación por empresa
- Todos los admin_aseguradora de la aseguradora reciben un aviso en la app y un correo; no se crea una tarea (decisión #41)

```gherkin
  @CP-ACT-15 @media
  Escenario: Empresa sin arranque
    Dado póliza con emitida_en hace 7 días y 6 % de activación (decisión #41)
    Cuando Corre el job diario
    Entonces La empresa aparece «Sin arranque» en Activación por empresa
    Y Todos los admin_aseguradora de la aseguradora reciben un aviso en la app y un correo; no se crea una tarea (decisión #41)
```

### CP-ACT-16 · La activación no usa WhatsApp

**Actor:** Trabajador · **Reglas:** RN-ACT-06, RN-ACT-16 · **Prioridad:** Alta

**Dado** integración de WhatsApp activa en la plataforma

**Pasos**

1. Juan completa la activación
2. María aprueba una solicitud
3. Corre el job de recordatorios del lunes

**Resultado esperado**

- Todos los códigos y avisos de la activación salen por correo
- No se registra ningún envío de WhatsApp para activación en el log de notificaciones

```gherkin
  @CP-ACT-16 @alta
  Escenario: La activación no usa WhatsApp
    Dado integración de WhatsApp activa en la plataforma
    Cuando Juan completa la activación
    Y María aprueba una solicitud
    Y Corre el job de recordatorios del lunes
    Entonces Todos los códigos y avisos de la activación salen por correo
    Y No se registra ningún envío de WhatsApp para activación en el log de notificaciones
```

## Leads e integraciones

### CP-LEA-01 · Lead sin aceptar privacidad

**Actor:** Público · **Reglas:** RN-LEA-01 · **Prioridad:** Alta

**Dado** el formulario del portal FeSeguros

**Pasos**

1. Completa todo sin marcar la casilla de privacidad y envía

**Resultado esperado**

- Muestra «Acepta la política de privacidad para continuar.»

```gherkin
  @CP-LEA-01 @alta
  Escenario: Lead sin aceptar privacidad
    Dado el formulario del portal FeSeguros
    Cuando Completa todo sin marcar la casilla de privacidad y envía
    Entonces Muestra «Acepta la política de privacidad para continuar.»
```

### CP-LEA-02 · Convertir lead

**Actor:** Admin aseguradora · **Reglas:** RN-LEA-04 · **Prioridad:** Alta

**Dado** un lead en seguimiento

**Pasos**

1. Pulsa «Convertir»

**Resultado esperado**

- Se crea la empresa (origen = lead) y su admin invitado
- Lead en estado convertido

```gherkin
  @CP-LEA-02 @alta
  Escenario: Convertir lead
    Dado un lead en seguimiento
    Cuando Pulsa «Convertir»
    Entonces Se crea la empresa (origen = lead) y su admin invitado
    Y Lead en estado convertido
```

### CP-INT-01 · Ver secreto exige 2FA reciente

**Actor:** Superadmin · **Reglas:** RN-SEG-11 · **Prioridad:** Alta

**Dado** último 2FA hace 30 minutos

**Pasos**

1. En Integraciones → WhatsApp pulsa «Mostrar»

**Resultado esperado**

- Pide código 2FA antes de mostrar
- Queda auditado

```gherkin
  @CP-INT-01 @alta
  Escenario: Ver secreto exige 2FA reciente
    Dado último 2FA hace 30 minutos
    Cuando En Integraciones → WhatsApp pulsa «Mostrar»
    Entonces Pide código 2FA antes de mostrar
    Y Queda auditado
```

### CP-INT-02 · Probar conexión

**Actor:** Superadmin · **Reglas:** RN-INT-03 · **Prioridad:** Media

**Dado** integración de correo activa

**Pasos**

1. Pulsa «Probar conexión»

**Resultado esperado**

- Envía correo de prueba y guarda resultado y hora

```gherkin
  @CP-INT-02 @media
  Escenario: Probar conexión
    Dado integración de correo activa
    Cuando Pulsa «Probar conexión»
    Entonces Envía correo de prueba y guarda resultado y hora
```

### CP-EMI-01 · Emifast crea el cliente

**Actor:** Emifast · **Reglas:** RN-INT-10, RN-INT-18 · **Prioridad:** Crítica · **Datos:** RUC 20512345671 (decisión #13)

**Dado** token client_credentials válido

**Pasos**

1. PUT /v1/emifast/empresas/20512345671 con razón social, póliza y admin

**Resultado esperado**

- 200 con empresa_id y creada = true
- Empresa origen = emifast; admin invitado

```gherkin
  @CP-EMI-01 @crítica
  Escenario: Emifast crea el cliente
    Dado token client_credentials válido
    Cuando PUT /v1/emifast/empresas/20512345671 con razón social, póliza y admin
    Entonces 200 con empresa_id y creada = true
    Y Empresa origen = emifast; admin invitado
```

### CP-EMI-02 · Emifast envía trabajadores y se matriculan

**Actor:** Emifast · **Reglas:** RN-INT-11, RN-INT-19 · **Prioridad:** Crítica

**Dado** la empresa ya existe y el puesto Electricista tiene ruta asignada

**Pasos**

1. POST /trabajadores con poliza_numero SCTR-2026-004512 (decisión #34) y 2 trabajadores sin correo ni celular: uno con cursos [SST, ALT] y otro sin cursos

**Resultado esperado**

- 202 con lote_id
- Ambos quedan pre_matriculado y en planilla_trabajador
- El 1.º queda matriculado en SST y ALT; el 2.º en la ruta de su puesto, ambos además en el curso base
- No se envía ninguna invitación

```gherkin
  @CP-EMI-02 @crítica
  Escenario: Emifast envía trabajadores y se matriculan
    Dado la empresa ya existe y el puesto Electricista tiene ruta asignada
    Cuando POST /trabajadores con poliza_numero SCTR-2026-004512 (decisión #34) y 2 trabajadores sin correo ni celular: uno con cursos [SST, ALT] y otro sin cursos
    Entonces 202 con lote_id
    Y Ambos quedan pre_matriculado y en planilla_trabajador
    Y El 1.º queda matriculado en SST y ALT; el 2.º en la ruta de su puesto, ambos además en el curso base
    Y No se envía ninguna invitación
```

### CP-EMI-03 · Lote con DNI inválido

**Actor:** Emifast · **Reglas:** RN-INT-15, RN-USR-01 · **Prioridad:** Alta

**Dado** un lote con 1 DNI «4282888A»

**Pasos**

1. Consulta GET /emifast/lotes/{id}

**Resultado esperado**

- Estado procesado_con_errores
- Error DOCUMENTO_INVALIDO en la fila 2; las demás filas se procesan

```gherkin
  @CP-EMI-03 @alta
  Escenario: Lote con DNI inválido
    Dado un lote con 1 DNI «4282888A»
    Cuando Consulta GET /emifast/lotes/{id}
    Entonces Estado procesado_con_errores
    Y Error DOCUMENTO_INVALIDO en la fila 2; las demás filas se procesan
```

### CP-EMI-04 · Reenvío idempotente

**Actor:** Emifast · **Reglas:** RN-INT-17 · **Prioridad:** Alta

**Dado** un lote ya procesado

**Pasos**

1. Reenvía el mismo cuerpo con la misma Idempotency-Key

**Resultado esperado**

- Devuelve el mismo lote_id y no duplica usuarios ni matrículas

```gherkin
  @CP-EMI-04 @alta
  Escenario: Reenvío idempotente
    Dado un lote ya procesado
    Cuando Reenvía el mismo cuerpo con la misma Idempotency-Key
    Entonces Devuelve el mismo lote_id y no duplica usuarios ni matrículas
```

### CP-EMI-05 · Firma HMAC inválida

**Actor:** Emifast · **Reglas:** RN-INT-17 · **Prioridad:** Crítica

**Dado** un cuerpo alterado después de firmar

**Pasos**

1. Envía el lote

**Resultado esperado**

- 401 y lote rechazado

```gherkin
  @CP-EMI-05 @crítica
  Escenario: Firma HMAC inválida
    Dado un cuerpo alterado después de firmar
    Cuando Envía el lote
    Entonces 401 y lote rechazado
```

### CP-EMI-06 · Trabajadores de empresa inexistente

**Actor:** Emifast · **Reglas:** RN-INT-20 · **Prioridad:** Alta

**Dado** RUC 20999999990, válido pero no registrado (decisión #13)

**Pasos**

1. POST /emifast/empresas/20999999990/trabajadores

**Resultado esperado**

- 404 EMPRESA_NO_EXISTE; no se crea nada

```gherkin
  @CP-EMI-06 @alta
  Escenario: Trabajadores de empresa inexistente
    Dado RUC 20999999990, válido pero no registrado (decisión #13)
    Cuando POST /emifast/empresas/20999999990/trabajadores
    Entonces 404 EMPRESA_NO_EXISTE; no se crea nada
```

### CP-EMI-07 · No duplica matrícula aprobada

**Actor:** Emifast · **Reglas:** RN-INT-19, RN-RUT-03 · **Prioridad:** Alta

**Dado** trabajador con SST aprobado y vigente

**Pasos**

1. Emifast lo reenvía con cursos [SST]

**Resultado esperado**

- No se crea una nueva matrícula de SST

```gherkin
  @CP-EMI-07 @alta
  Escenario: No duplica matrícula aprobada
    Dado trabajador con SST aprobado y vigente
    Cuando Emifast lo reenvía con cursos [SST]
    Entonces No se crea una nueva matrícula de SST
```

### CP-EMI-08 · Baja desde Emifast

**Actor:** Emifast · **Reglas:** RN-INT-12, RN-USR-06 · **Prioridad:** Alta

**Dado** trabajador activo

**Pasos**

1. POST /bajas con su DNI

**Resultado esperado**

- Usuario inactivo; certificados conservados

```gherkin
  @CP-EMI-08 @alta
  Escenario: Baja desde Emifast
    Dado trabajador activo
    Cuando POST /bajas con su DNI
    Entonces Usuario inactivo; certificados conservados
```
