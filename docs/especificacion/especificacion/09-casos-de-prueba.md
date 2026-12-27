# Casos de prueba

NOVIT Learning · Escuela de Prevención FeSeguros · versión 2.3 · 12 de diciembre de 2026

420 casos de aceptación con pasos, resultado esperado y Gherkin listo para Playwright / Jest.

Cada escenario lleva su código (`@CP-…`) y su prioridad. `@propuesto` marca un caso que NOVIT todavía no aprobó. `@reemplazado` marca un caso que otro reemplazó: conserva su código, pero la e2e no lo ejecuta ni lo cuenta, y su nota dice qué caso lo reemplaza (CP-INT-12, T-58 #377).


## Organización y empresas

### CP-ORG-01 · RUC inválido

**Actor:** Admin aseguradora · **Reglas:** RN-ORG-01 · **Prioridad:** Alta · **Datos:** 2051234567 · 15512345678 · 20512345678

**Dado** el formulario de alta manual de empresa

**Pasos**

1. Guarda una empresa con RUC 2051234567 (10 dígitos)
2. Repite con 15512345678 (no empieza con 10 ni 20)
3. Repite con 20512345678 (dígito verificador incorrecto)

**Resultado esperado**

- Las tres veces responde 422 «El RUC no es válido.»
- No se crea ninguna empresa

**Nota:** 20512345678 ya no se usa como RUC válido en los datos de prueba (#13).

```gherkin
  @CP-ORG-01 @alta
  Escenario: RUC inválido
    Dado el formulario de alta manual de empresa
    Cuando Guarda una empresa con RUC 2051234567 (10 dígitos)
    Y Repite con 15512345678 (no empieza con 10 ni 20)
    Y Repite con 20512345678 (dígito verificador incorrecto)
    Entonces Las tres veces responde 422 «El RUC no es válido.»
    Y No se crea ninguna empresa
```

### CP-ORG-02 · RUC repetido en la plataforma

**Actor:** Admin aseguradora · **Reglas:** RN-ORG-01 · **Prioridad:** Alta · **Datos:** 20512345671

**Dado** existe una empresa con RUC 20512345671 en otra aseguradora

**Pasos**

1. Crea una empresa con RUC 20512345671

**Resultado esperado**

- Responde 409 «Ya existe una empresa con ese RUC.»
- No se crea la empresa

**Nota:** 20512345671 es el RUC de prueba de Empresa Andina (#13).

```gherkin
  @CP-ORG-02 @alta
  Escenario: RUC repetido en la plataforma
    Dado existe una empresa con RUC 20512345671 en otra aseguradora
    Cuando Crea una empresa con RUC 20512345671
    Entonces Responde 409 «Ya existe una empresa con ese RUC.»
    Y No se crea la empresa
```

### CP-ORG-03 · Empresa suspendida no permite ingresar

**Actor:** Trabajador y superadmin · **Reglas:** RN-ORG-03 · **Prioridad:** Crítica · **Datos:** DNI 45392423

**Dado** Empresa Andina con empresa.estado = suspendida y un trabajador activo

**Pasos**

1. El trabajador ingresa con sus credenciales correctas
2. Un superadmin ingresa con sus credenciales y su 2FA
3. Se ejecuta un envío de mensajes para usuarios de Empresa Andina
4. Se reactiva la empresa y el trabajador vuelve a ingresar

**Resultado esperado**

- El trabajador recibe 403 «Tu empresa no tiene acceso activo. Contacta a tu administrador.»
- El superadmin ingresa
- No sale ningún mensaje a los usuarios de la empresa
- Al reactivarla, el trabajador ingresa y sus datos siguen completos

**Nota:** en la etapa 0 el estado se fija con datos de prueba; la pantalla para suspender es de HU-S01 (etapa 4, CP-ORG-11). Mientras no haya envíos masivos, el «envío de mensajes» se prueba pidiendo la recuperación para el trabajador y la admin de la empresa suspendida, sin que salga ningún correo; cuando existan las notificaciones, sus jobs excluyen a las empresas suspendidas (decisión #146).

```gherkin
  @CP-ORG-03 @crítica
  Escenario: Empresa suspendida no permite ingresar
    Dado Empresa Andina con empresa.estado = suspendida y un trabajador activo
    Cuando El trabajador ingresa con sus credenciales correctas
    Y Un superadmin ingresa con sus credenciales y su 2FA
    Y Se ejecuta un envío de mensajes para usuarios de Empresa Andina
    Y Se reactiva la empresa y el trabajador vuelve a ingresar
    Entonces El trabajador recibe 403 «Tu empresa no tiene acceso activo. Contacta a tu administrador.»
    Y El superadmin ingresa
    Y No sale ningún mensaje a los usuarios de la empresa
    Y Al reactivarla, el trabajador ingresa y sus datos siguen completos
```

### CP-ORG-04 · Nombre repetido de sede, área o puesto

**Actor:** Admin empresa · **Reglas:** RN-ORG-04 · **Prioridad:** Media · **Datos:** «Planta Lima» · «PLANTA LÍMA»

**Dado** Empresa Andina tiene la sede «Planta Lima», el área «Operaciones» y el puesto «Soldador»

**Pasos**

1. Crea la sede «PLANTA LÍMA»
2. Crea el área «operaciones»
3. Crea el puesto «SOLDADOR»
4. El admin de otra empresa crea la sede «Planta Lima»

**Resultado esperado**

- Las tres primeras responden 409 y no se guardan
- La sede de la otra empresa sí se crea

**Nota:** los textos de los mensajes los fija la decisión #136 (RN-ORG-04).

```gherkin
  @CP-ORG-04 @media
  Escenario: Nombre repetido de sede, área o puesto
    Dado Empresa Andina tiene la sede «Planta Lima», el área «Operaciones» y el puesto «Soldador»
    Cuando Crea la sede «PLANTA LÍMA»
    Y Crea el área «operaciones»
    Y Crea el puesto «SOLDADOR»
    Y El admin de otra empresa crea la sede «Planta Lima»
    Entonces Las tres primeras responden 409 y no se guardan
    Y La sede de la otra empresa sí se crea
```

### CP-ORG-05 · Largo del nombre de sede, área o puesto

**Actor:** Admin empresa · **Reglas:** RN-ORG-04 · **Prioridad:** Baja · **Datos:** 1, 2, 80 y 81 caracteres

**Dado** el formulario de una sede nueva

**Pasos**

1. Guarda nombres de 1 y de 81 caracteres
2. Guarda nombres de 2 y de 80 caracteres
3. Repite en áreas y en puestos

**Resultado esperado**

- Con 1 y 81 responde 422 VALIDACION y no guarda
- Con 2 y 80 guarda

**Nota:** RN-ORG-04 solo indica 409 (duplicado); el 422 sale de «Códigos de error» de la API.

```gherkin
  @CP-ORG-05 @baja
  Escenario: Largo del nombre de sede, área o puesto
    Dado el formulario de una sede nueva
    Cuando Guarda nombres de 1 y de 81 caracteres
    Y Guarda nombres de 2 y de 80 caracteres
    Y Repite en áreas y en puestos
    Entonces Con 1 y 81 responde 422 VALIDACION y no guarda
    Y Con 2 y 80 guarda
```

### CP-ORG-06 · Eliminar una sede con trabajadores asignados

**Actor:** Admin empresa · **Reglas:** RN-ORG-05 · **Prioridad:** Alta · **Datos:** activo, invitado, pre_matriculado, bloqueado e inactivo

**Dado** la sede «Planta Lima» con 5 trabajadores asignados: uno activo, uno invitado, uno pre_matriculado, uno bloqueado y uno inactivo

**Pasos**

1. Elimina la sede
2. Reasigna a los 4 trabajadores que no están inactivos
3. Vuelve a eliminar la sede
4. Repite con un área y con un puesto que tengan un trabajador invitado

**Resultado esperado**

- La primera vez responde 409 «Hay 4 trabajadores en esta sede. Reasígnalos antes de eliminarla.»
- Tras reasignarlos, la sede se elimina aunque siga el trabajador inactivo
- El área y el puesto también responden 409

**Nota:** cuentan todos los estados menos inactivo (#103). Los textos de área, puesto y singular los fija la decisión #136.

```gherkin
  @CP-ORG-06 @alta
  Escenario: Eliminar una sede con trabajadores asignados
    Dado la sede «Planta Lima» con 5 trabajadores asignados: uno activo, uno invitado, uno pre_matriculado, uno bloqueado y uno inactivo
    Cuando Elimina la sede
    Y Reasigna a los 4 trabajadores que no están inactivos
    Y Vuelve a eliminar la sede
    Y Repite con un área y con un puesto que tengan un trabajador invitado
    Entonces La primera vez responde 409 «Hay 4 trabajadores en esta sede. Reasígnalos antes de eliminarla.»
    Y Tras reasignarlos, la sede se elimina aunque siga el trabajador inactivo
    Y El área y el puesto también responden 409
```

### CP-ORG-07 · Parámetros de la empresa fuera de rango

**Actor:** Admin empresa · **Reglas:** RN-ORG-06 · **Prioridad:** Alta · **Datos:** nota 10.9/11.0/20.0/20.1 · vigencia 5/6/36/37 · alerta 6/7/90/91

**Dado** la pantalla Personalización de Empresa Andina

**Pasos**

1. Guarda una nota mínima de 10.9 y luego de 20.1
2. Guarda una vigencia de 5 y luego de 37 meses
3. Guarda una alerta de 6 y luego de 91 días
4. Guarda los límites: 11.0 y 20.0, 6 y 36, 7 y 90

**Resultado esperado**

- Los valores fuera de rango responden 422 y no cambian nada
- Los valores límite se guardan

**Nota:** el efecto de la nota mínima está en CP-EVA-13 (#21) y el de los días de alerta, en CP-CER-08 (#26).

```gherkin
  @CP-ORG-07 @alta
  Escenario: Parámetros de la empresa fuera de rango
    Dado la pantalla Personalización de Empresa Andina
    Cuando Guarda una nota mínima de 10.9 y luego de 20.1
    Y Guarda una vigencia de 5 y luego de 37 meses
    Y Guarda una alerta de 6 y luego de 91 días
    Y Guarda los límites: 11.0 y 20.0, 6 y 36, 7 y 90
    Entonces Los valores fuera de rango responden 422 y no cambian nada
    Y Los valores límite se guardan
```

### CP-ORG-08 · La empresa no cambia la marca del portal

**Actor:** Admin empresa · **Reglas:** RN-ORG-07 · **Prioridad:** Media

**Dado** Empresa Andina en el portal de FeSeguros

**Pasos**

1. Sube el logo de la empresa
2. Busca en Personalización dónde cambiar colores o el logo de FeSeguros
3. Envía a PATCH /v1/empresas/{id} un color distinto

**Resultado esperado**

- El logo de la empresa aparece junto al de FeSeguros
- La pantalla no ofrece esos cambios
- El color y el logo de FeSeguros no cambian

**Nota:** el nombre propio del portal de la empresa está en CP-ORG-09 (#42).

```gherkin
  @CP-ORG-08 @media
  Escenario: La empresa no cambia la marca del portal
    Dado Empresa Andina en el portal de FeSeguros
    Cuando Sube el logo de la empresa
    Y Busca en Personalización dónde cambiar colores o el logo de FeSeguros
    Y Envía a PATCH /v1/empresas/{id} un color distinto
    Entonces El logo de la empresa aparece junto al de FeSeguros
    Y La pantalla no ofrece esos cambios
    Y El color y el logo de FeSeguros no cambian
```

### CP-ORG-09 · Nombre del portal de la empresa

**Actor:** Admin empresa · **Reglas:** RN-ORG-07 · **Prioridad:** Media · **Datos:** 60 y 61 caracteres

**Dado** la pantalla Personalización de Empresa Andina, sin nombre de portal

**Pasos**

1. Abre el portal
2. Guarda un nombre de 60 caracteres
3. Intenta guardar uno de 61

**Resultado esperado**

- Sin nombre se ve la razón social
- El de 60 se muestra en negrita en la ficha del menú lateral, sobre «Escuela de Prevención»
- El de 61 responde 422

**Nota:** decisión #42. El 422 sale de «Códigos de error» de la API. Orden de la ficha del menú aprobado por NOVIT en P-187 (#491), 21/12/2026.

```gherkin
  @CP-ORG-09 @media
  Escenario: Nombre del portal de la empresa
    Dado la pantalla Personalización de Empresa Andina, sin nombre de portal
    Cuando Abre el portal
    Y Guarda un nombre de 60 caracteres
    Y Intenta guardar uno de 61
    Entonces Sin nombre se ve la razón social
    Y El de 60 se muestra en negrita en la ficha del menú lateral, sobre «Escuela de Prevención»
    Y El de 61 responde 422
```

### CP-ORG-10 · Alta manual de empresa con su admin

**Actor:** Admin aseguradora · **Reglas:** RN-ORG-01, RN-USR-05, RN-ORG-08 · **Prioridad:** Alta · **Datos:** 20512345671

**Dado** el formulario de alta manual de empresa

**Pasos**

1. Guarda sin los datos del admin inicial
2. Guarda con los datos completos

**Resultado esperado**

- Sin admin responde 422 VALIDACION y no se crea la empresa
- Con los datos se crea la empresa, con origen manual
- Su admin queda invitado y recibe el enlace por correo

**Nota:** decisión #101. El 422 sale de «Códigos de error» de la API.

```gherkin
  @CP-ORG-10 @alta
  Escenario: Alta manual de empresa con su admin
    Dado el formulario de alta manual de empresa
    Cuando Guarda sin los datos del admin inicial
    Y Guarda con los datos completos
    Entonces Sin admin responde 422 VALIDACION y no se crea la empresa
    Y Con los datos se crea la empresa, con origen manual
    Y Su admin queda invitado y recibe el enlace por correo
```

### CP-ORG-11 · Solo el superadmin suspende empresas

**Actor:** Superadmin y admin aseguradora · **Reglas:** RN-ORG-03 · **Prioridad:** Alta

**Dado** una empresa activa de FeSeguros

**Pasos**

1. El admin de aseguradora intenta suspenderla
2. El superadmin la suspende y luego la reactiva

**Resultado esperado**

- El admin de aseguradora recibe 403
- El superadmin puede suspenderla y reactivarla

**Nota:** decisión #58.

```gherkin
  @CP-ORG-11 @alta
  Escenario: Solo el superadmin suspende empresas
    Dado una empresa activa de FeSeguros
    Cuando El admin de aseguradora intenta suspenderla
    Y El superadmin la suspende y luego la reactiva
    Entonces El admin de aseguradora recibe 403
    Y El superadmin puede suspenderla y reactivarla
```

### CP-ORG-12 · Leer sedes, áreas y puestos según el alcance

**Actor:** Supervisor y admin aseguradora · **Reglas:** RN-SEG-08 · **Prioridad:** Media

**Dado** un supervisor de Planta Lima y un admin de FeSeguros con sesión iniciada

**Pasos**

1. Cada uno consulta /v1/sedes, /v1/areas y /v1/puestos
2. Cada uno intenta crear una sede

**Resultado esperado**

- El supervisor ve solo su sede, y todas las áreas y puestos de su empresa
- El admin de aseguradora ve las de sus empresas y ninguna de otra aseguradora
- Crear responde 403 a los dos

**Nota:** decisión #58: las áreas y los puestos no pertenecen a una sede, por eso el supervisor lee la lista completa de su empresa.

```gherkin
  @CP-ORG-12 @media
  Escenario: Leer sedes, áreas y puestos según el alcance
    Dado un supervisor de Planta Lima y un admin de FeSeguros con sesión iniciada
    Cuando Cada uno consulta /v1/sedes, /v1/areas y /v1/puestos
    Y Cada uno intenta crear una sede
    Entonces El supervisor ve solo su sede, y todas las áreas y puestos de su empresa
    Y El admin de aseguradora ve las de sus empresas y ninguna de otra aseguradora
    Y Crear responde 403 a los dos
```

### CP-ORG-13 · Formato y tamaño del logo de la empresa

**Actor:** Admin empresa · **Reglas:** RN-ORG-07 · **Prioridad:** Media

**Dado** la pantalla Personalización de Empresa Andina

**Pasos**

1. Sube un SVG, un PNG de 1.2 MB, un PNG de 40 × 40 px y un archivo .png que en realidad es un PDF
2. Sube un PNG de 300 × 120 px y 200 KB

**Resultado esperado**

- Los cuatro primeros responden 422 con su mensaje y no cambian el logo
- El último se guarda y aparece en la ficha del menú lateral, a la derecha del logo de FeSeguros en la barra superior del celular y en la activación por DNI de Andina
- La URL del logo es firmada y vence a los 15 minutos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Formato del logo, P-117 (#216). Orden de la ficha del menú aprobado por NOVIT en P-187 (#491), 21/12/2026.

```gherkin
  @CP-ORG-13 @media
  Escenario: Formato y tamaño del logo de la empresa
    Dado la pantalla Personalización de Empresa Andina
    Cuando Sube un SVG, un PNG de 1.2 MB, un PNG de 40 × 40 px y un archivo .png que en realidad es un PDF
    Y Sube un PNG de 300 × 120 px y 200 KB
    Entonces Los cuatro primeros responden 422 con su mensaje y no cambian el logo
    Y El último se guarda y aparece en la ficha del menú lateral, a la derecha del logo de FeSeguros en la barra superior del celular y en la activación por DNI de Andina
    Y La URL del logo es firmada y vence a los 15 minutos
```

### CP-ORG-14 · Quién personaliza la empresa

**Actor:** Supervisor, trabajador, admin empresa y admin aseguradora · **Reglas:** RN-SEG-08, RN-ORG-02, RN-SEG-12 · **Prioridad:** Alta

**Dado** Empresa Andina y otra empresa de FeSeguros

**Pasos**

1. Un supervisor y un trabajador de Andina envían PATCH /v1/empresas/{id} de Andina
2. María (admin de Andina) envía PATCH /v1/empresas/{id} de la otra empresa
3. Un admin de FeSeguros cambia la nota mínima de Andina a 15.0

**Resultado esperado**

- El supervisor y el trabajador reciben 403 SIN_PERMISO
- María recibe 404 NO_ENCONTRADO
- El cambio del admin de FeSeguros se guarda y queda en la auditoría

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-117 (#216).

```gherkin
  @CP-ORG-14 @alta
  Escenario: Quién personaliza la empresa
    Dado Empresa Andina y otra empresa de FeSeguros
    Cuando Un supervisor y un trabajador de Andina envían PATCH /v1/empresas/{id} de Andina
    Y María (admin de Andina) envía PATCH /v1/empresas/{id} de la otra empresa
    Y Un admin de FeSeguros cambia la nota mínima de Andina a 15.0
    Entonces El supervisor y el trabajador reciben 403 SIN_PERMISO
    Y María recibe 404 NO_ENCONTRADO
    Y El cambio del admin de FeSeguros se guarda y queda en la auditoría
```

### CP-ORG-15 · Cada aseguradora ve solo sus clientes

**Actor:** Admin aseguradora, admin empresa y superadmin · **Reglas:** RN-ORG-02, RN-SEG-08 · **Prioridad:** Crítica

**Dado** FeSeguros con Empresa Andina y otra aseguradora con una empresa

**Pasos**

1. Un admin de FeSeguros abre Clientes y pide el detalle de la empresa de la otra aseguradora por su id
2. Un admin_empresa de Andina pide GET /v1/empresas

**Resultado esperado**

- El admin de FeSeguros ve solo Andina y la otra empresa responde 404 NO_ENCONTRADO
- El admin_empresa recibe 403 SIN_PERMISO
- El superadmin ve las dos empresas

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-136 (#257). La segunda aseguradora se crea en la prueba, como en CP-EMI-21 y CP-ACT-35: la semilla tiene solo FeSeguros (supuesto 2 de P-140).

```gherkin
  @CP-ORG-15 @crítica
  Escenario: Cada aseguradora ve solo sus clientes
    Dado FeSeguros con Empresa Andina y otra aseguradora con una empresa
    Cuando Un admin de FeSeguros abre Clientes y pide el detalle de la empresa de la otra aseguradora por su id
    Y Un admin_empresa de Andina pide GET /v1/empresas
    Entonces El admin de FeSeguros ve solo Andina y la otra empresa responde 404 NO_ENCONTRADO
    Y El admin_empresa recibe 403 SIN_PERMISO
    Y El superadmin ve las dos empresas
```

### CP-ORG-16 · Indicadores de uso y cumplimiento de la consola

**Actor:** Superadmin · **Reglas:** RN-REP-04, RN-ORG-02 · **Prioridad:** Alta · **Datos:** 48 activos · 30 con ingreso en 30 días · 63 %

**Dado** Empresa Andina con 48 usuarios activos, de los cuales 30 ingresaron en los últimos 30 días

**Pasos**

1. El superadmin abre Clientes
2. Filtra por origen emifast y busca «andina» sin tilde ni mayúsculas

**Resultado esperado**

- La fila de Andina muestra 48 usuarios activos, 63 % de ingreso en 30 días y el mismo % de cumplimiento que GET /v1/tablero
- No aparecen planes, pagos, almacenamiento ni «Entrar como soporte»
- El filtro y la búsqueda traen solo las empresas que corresponden

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). Indicadores de P-136 (#257); usuarios activos de P-127 (#228); sin lo que quitó la decisión #45.

```gherkin
  @CP-ORG-16 @alta
  Escenario: Indicadores de uso y cumplimiento de la consola
    Dado Empresa Andina con 48 usuarios activos, de los cuales 30 ingresaron en los últimos 30 días
    Cuando El superadmin abre Clientes
    Y Filtra por origen emifast y busca «andina» sin tilde ni mayúsculas
    Entonces La fila de Andina muestra 48 usuarios activos, 63 % de ingreso en 30 días y el mismo % de cumplimiento que GET /v1/tablero
    Y No aparecen planes, pagos, almacenamiento ni «Entrar como soporte»
    Y El filtro y la búsqueda traen solo las empresas que corresponden
```

### CP-ORG-17 · Suspender con motivo y reactivar

**Actor:** Superadmin · **Reglas:** RN-ORG-03 · **Prioridad:** Alta · **Datos:** «Solicitud del cliente»

**Dado** Empresa Andina activa

**Pasos**

1. El superadmin la suspende sin motivo
2. La suspende con el motivo «Solicitud del cliente»
3. Intenta suspenderla otra vez
4. La reactiva

**Resultado esperado**

- Sin motivo responde 422 y la empresa sigue activa
- Con motivo queda suspendida y la auditoría guarda el motivo y quién lo hizo
- Suspenderla otra vez responde 409 TRANSICION_INVALIDA
- Al reactivarla sus usuarios vuelven a ingresar

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-136 (#257): máquina `empresa.estado` de 08-maquinas-de-estado.md. Solo el superadmin suspende (CP-ORG-11).

```gherkin
  @CP-ORG-17 @alta
  Escenario: Suspender con motivo y reactivar
    Dado Empresa Andina activa
    Cuando El superadmin la suspende sin motivo
    Y La suspende con el motivo «Solicitud del cliente»
    Y Intenta suspenderla otra vez
    Y La reactiva
    Entonces Sin motivo responde 422 y la empresa sigue activa
    Y Con motivo queda suspendida y la auditoría guarda el motivo y quién lo hizo
    Y Suspenderla otra vez responde 409 TRANSICION_INVALIDA
    Y Al reactivarla sus usuarios vuelven a ingresar
```

### CP-ORG-18 · Nombrar el admin de una empresa que llegó sin admin

**Actor:** Admin aseguradora · **Reglas:** RN-ORG-08, RN-USR-05, RN-ACT-16, RN-SEG-08 · **Prioridad:** Alta

**Dado** una empresa de FeSeguros que llegó de Emifast sin admin, y Empresa Andina, que tiene un admin activo

**Pasos**

1. Un admin de FeSeguros abre el detalle de la empresa sin admin y el de Empresa Andina
2. En la empresa sin admin usa «Nombrar admin» con el documento, los nombres, los apellidos y el correo de una persona nueva
3. La persona acepta la invitación
4. Envía POST /empresas/{id}/admin para Empresa Andina

**Resultado esperado**

- «Nombrar admin» aparece solo en el detalle de la empresa sin admin
- La persona queda invitada con el rol admin_empresa y recibe la invitación por correo
- Al aceptarla queda activa y se le envía el Kit de arranque
- Empresa Andina responde 409 CONFLICTO «La empresa ya tiene un admin.»
- El nombramiento queda en registro_auditoria con quién lo hizo

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-156 (#320). Una empresa de otra aseguradora responde 404 NO_ENCONTRADO (RN-SEG-08). El texto del 409 de «Reenviar kit» (P-149, #295) no cambia.

```gherkin
  @CP-ORG-18 @alta
  Escenario: Nombrar el admin de una empresa que llegó sin admin
    Dado una empresa de FeSeguros que llegó de Emifast sin admin, y Empresa Andina, que tiene un admin activo
    Cuando Un admin de FeSeguros abre el detalle de la empresa sin admin y el de Empresa Andina
    Y En la empresa sin admin usa «Nombrar admin» con el documento, los nombres, los apellidos y el correo de una persona nueva
    Y La persona acepta la invitación
    Y Envía POST /empresas/{id}/admin para Empresa Andina
    Entonces «Nombrar admin» aparece solo en el detalle de la empresa sin admin
    Y La persona queda invitada con el rol admin_empresa y recibe la invitación por correo
    Y Al aceptarla queda activa y se le envía el Kit de arranque
    Y Empresa Andina responde 409 CONFLICTO «La empresa ya tiene un admin.»
    Y El nombramiento queda en registro_auditoria con quién lo hizo
```

### CP-ORG-19 · Nombrar admin a una persona que ya tiene cuenta en la empresa

**Actor:** Admin aseguradora · **Reglas:** RN-ORG-08, RN-USR-05, RN-ACT-02, RN-SEG-08 · **Prioridad:** Alta

**Dado** tres empresas de FeSeguros sin admin: en una está Rosa, pre-matriculada; en otra, Juan, activo con PIN; y en la tercera, Carla, activa con contraseña

**Pasos**

1. Un admin de FeSeguros nombra admin a Rosa y Rosa acepta la invitación
2. Nombra admin a Juan y Juan acepta la invitación
3. Nombra admin a Carla

**Resultado esperado**

- Rosa y Juan reciben el rol admin_empresa en su misma cuenta, sin cuenta nueva, y el enlace de invitación de 7 días por correo
- Al definir su contraseña Rosa pasa de pre_matriculado a activo, Juan sigue activo y ya no ingresa con su PIN
- Carla recibe el rol admin_empresa y un aviso por correo, sin enlace, y sigue ingresando con su contraseña

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó PAX en HU-S01 (#90) a partir de la respuesta de NOVIT a P-160 (#330, opción 1). Una persona dada de baja en la empresa responde 409 CONFLICTO.

```gherkin
  @CP-ORG-19 @alta
  Escenario: Nombrar admin a una persona que ya tiene cuenta en la empresa
    Dado tres empresas de FeSeguros sin admin: en una está Rosa, pre-matriculada; en otra, Juan, activo con PIN; y en la tercera, Carla, activa con contraseña
    Cuando Un admin de FeSeguros nombra admin a Rosa y Rosa acepta la invitación
    Y Nombra admin a Juan y Juan acepta la invitación
    Y Nombra admin a Carla
    Entonces Rosa y Juan reciben el rol admin_empresa en su misma cuenta, sin cuenta nueva, y el enlace de invitación de 7 días por correo
    Y Al definir su contraseña Rosa pasa de pre_matriculado a activo, Juan sigue activo y ya no ingresa con su PIN
    Y Carla recibe el rol admin_empresa y un aviso por correo, sin enlace, y sigue ingresando con su contraseña
```

### CP-ORG-20 · Reenviar la invitación al admin activo que solo tiene PIN

**Actor:** Admin aseguradora · **Reglas:** RN-USR-05, RN-SEG-13, RN-SEG-12, RN-ORG-08 · **Prioridad:** Alta

**Dado** una empresa de FeSeguros cuyo admin, Juan, se autoactivó con el QR antes de aceptar la invitación y quedó activo con PIN, y Rosa, trabajadora activa con PIN

**Pasos**

1. Un admin de FeSeguros abre el detalle de la empresa en Clientes y usa «Reenviar invitación» para Juan
2. Juan acepta el enlace nuevo y define su contraseña
3. El superadmin intenta reenviar la invitación a Rosa

**Resultado esperado**

- El detalle muestra «Reenviar invitación» y «Copiar enlace» para Juan
- Juan recibe por correo un enlace nuevo de 7 días y el anterior queda anulado
- Juan sigue activo, ingresa con su contraseña y ya no con su PIN
- El reenvío a Rosa responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»
- El reenvío queda en registro_auditoria con quién lo hizo

**Nota:** Lo redactó PAX en T-59 (#378) a partir de la respuesta de NOVIT del 16/12/2026 a P-168 (#368). El admin de otra aseguradora recibe 404 NO_ENCONTRADO y un segundo reenvío en la misma hora, 429 LIMITE. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-ORG-20 @alta
  Escenario: Reenviar la invitación al admin activo que solo tiene PIN
    Dado una empresa de FeSeguros cuyo admin, Juan, se autoactivó con el QR antes de aceptar la invitación y quedó activo con PIN, y Rosa, trabajadora activa con PIN
    Cuando Un admin de FeSeguros abre el detalle de la empresa en Clientes y usa «Reenviar invitación» para Juan
    Y Juan acepta el enlace nuevo y define su contraseña
    Y El superadmin intenta reenviar la invitación a Rosa
    Entonces El detalle muestra «Reenviar invitación» y «Copiar enlace» para Juan
    Y Juan recibe por correo un enlace nuevo de 7 días y el anterior queda anulado
    Y Juan sigue activo, ingresa con su contraseña y ya no con su PIN
    Y El reenvío a Rosa responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»
    Y El reenvío queda en registro_auditoria con quién lo hizo
```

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

**Nota:** P-144 (#278): con 7 dígitos o menos sigue siendo un DNI mal escrito. La API acepta de 9 a 12 dígitos como CE o pasaporte; la pantalla de ingreso no cambia.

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

**Actor:** Cualquiera · **Reglas:** RN-SEG-01 · **Prioridad:** Alta · **Datos:** noexiste@andina.test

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

**Actor:** Admin empresa · **Reglas:** RN-SEG-04, RN-SEG-05 · **Prioridad:** Alta · **Datos:** maria.fuentes@andina.test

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

### CP-SEG-11 · Contraseña que no cumple la regla

**Actor:** Trabajador · **Reglas:** RN-SEG-02 · **Prioridad:** Alta · **Datos:** «Plan1» · «solamenteletras» · «1234567890» · «AB1234567» · «Planta2026»

**Dado** un trabajador con CE AB1234567 que define su contraseña

**Pasos**

1. Prueba «Plan1» (5 caracteres)
2. Prueba «solamenteletras» y «1234567890»
3. Prueba «AB1234567», igual a su documento
4. Prueba «Planta2026»

**Resultado esperado**

- Las cuatro primeras responden 422 «La contraseña debe tener al menos 8 caracteres, con letras y números.»
- «Planta2026» se acepta
- password_hash empieza con «$argon2id$» y la contraseña no aparece en claro en la base ni en los logs

**Nota:** la regla trae un único mensaje, también para la contraseña igual al documento.

```gherkin
  @CP-SEG-11 @alta
  Escenario: Contraseña que no cumple la regla
    Dado un trabajador con CE AB1234567 que define su contraseña
    Cuando Prueba «Plan1» (5 caracteres)
    Y Prueba «solamenteletras» y «1234567890»
    Y Prueba «AB1234567», igual a su documento
    Y Prueba «Planta2026»
    Entonces Las cuatro primeras responden 422 «La contraseña debe tener al menos 8 caracteres, con letras y números.»
    Y «Planta2026» se acepta
    Y password_hash empieza con «$argon2id$» y la contraseña no aparece en claro en la base ni en los logs
```

### CP-SEG-12 · Vencimiento y rotación de la sesión

**Actor:** Cualquiera · **Reglas:** RN-SEG-09 · **Prioridad:** Crítica · **Datos:** 15 min · 30 días

**Dado** un usuario con sesión iniciada

**Pasos**

1. Llama a GET /v1/me con un token de acceso emitido hace 16 minutos
2. Llama a POST /v1/auth/refresh
3. Vuelve a usar el refresh anterior
4. Usa un refresh emitido hace 31 días

**Resultado esperado**

- El token vencido responde 401
- El refresh entrega un token de acceso y un refresh nuevos
- El refresh anterior responde 401
- El refresh de 31 días responde 401

```gherkin
  @CP-SEG-12 @crítica
  Escenario: Vencimiento y rotación de la sesión
    Dado un usuario con sesión iniciada
    Cuando Llama a GET /v1/me con un token de acceso emitido hace 16 minutos
    Y Llama a POST /v1/auth/refresh
    Y Vuelve a usar el refresh anterior
    Y Usa un refresh emitido hace 31 días
    Entonces El token vencido responde 401
    Y El refresh entrega un token de acceso y un refresh nuevos
    Y El refresh anterior responde 401
    Y El refresh de 31 días responde 401
```

### CP-SEG-13 · Cerrar sesión revoca el refresh

**Actor:** Cualquiera · **Reglas:** RN-SEG-09 · **Prioridad:** Alta

**Dado** un usuario con sesión iniciada

**Pasos**

1. Cierra sesión
2. Usa el refresh de esa sesión en POST /v1/auth/refresh

**Resultado esperado**

- sesion_acceso.revocada_en queda con fecha
- El refresh responde 401

```gherkin
  @CP-SEG-13 @alta
  Escenario: Cerrar sesión revoca el refresh
    Dado un usuario con sesión iniciada
    Cuando Cierra sesión
    Y Usa el refresh de esa sesión en POST /v1/auth/refresh
    Entonces sesion_acceso.revocada_en queda con fecha
    Y El refresh responde 401
```

### CP-SEG-14 · SSO rechazado por dominio o usuario inexistente

**Actor:** Cualquiera · **Reglas:** RN-SEG-10 · **Prioridad:** Alta · **Datos:** andina.test

**Dado** Empresa Andina con conexión Microsoft activa y dominio_permitido = andina.test

**Pasos**

1. Ingresa con Microsoft usando una cuenta @otraempresa.pe
2. Ingresa con Microsoft usando nuevo@andina.test, que no existe en la empresa

**Resultado esperado**

- Las dos veces responde 403 «Tu cuenta no está registrada en esta empresa.»
- No se crea ningún usuario

```gherkin
  @CP-SEG-14 @alta
  Escenario: SSO rechazado por dominio o usuario inexistente
    Dado Empresa Andina con conexión Microsoft activa y dominio_permitido = andina.test
    Cuando Ingresa con Microsoft usando una cuenta @otraempresa.pe
    Y Ingresa con Microsoft usando nuevo@andina.test, que no existe en la empresa
    Entonces Las dos veces responde 403 «Tu cuenta no está registrada en esta empresa.»
    Y No se crea ningún usuario
```

### CP-SEG-15 · SSO con dominio permitido y usuario existente

**Actor:** Trabajador · **Reglas:** RN-SEG-10 · **Prioridad:** Alta · **Datos:** andina.test

**Dado** un trabajador activo con correo @andina.test y la conexión Google de su empresa activa para ese dominio

**Pasos**

1. Pulsa «Google» e inicia sesión con ese correo

**Resultado esperado**

- Entra a su Inicio con su cuenta existente
- No se crea otro usuario

**Nota:** el SSO de supervisores y administradores, que además pide el código, está en CP-SEG-18 (#99).

```gherkin
  @CP-SEG-15 @alta
  Escenario: SSO con dominio permitido y usuario existente
    Dado un trabajador activo con correo @andina.test y la conexión Google de su empresa activa para ese dominio
    Cuando Pulsa «Google» e inicia sesión con ese correo
    Entonces Entra a su Inicio con su cuenta existente
    Y No se crea otro usuario
```

### CP-SEG-16 · Auditoría de acciones sensibles

**Actor:** Admin empresa y superadmin · **Reglas:** RN-SEG-12 · **Prioridad:** Crítica

**Dado** un admin de empresa y un superadmin con sesión iniciada

**Pasos**

1. El admin inicia sesión, cambia el rol de un usuario, importa usuarios, exporta calificaciones y elimina una sede sin trabajadores
2. El superadmin cambia una integración

**Resultado esperado**

- Hay un registro_auditoria por cada acción, con usuario_id, accion, entidad, ip y fecha
- Los cambios guardan los valores antes y después

**Nota:** inicio de sesión, rol, importación de usuarios y eliminación se prueban en la etapa 0; exportación e integraciones, en la etapa 2.

```gherkin
  @CP-SEG-16 @crítica
  Escenario: Auditoría de acciones sensibles
    Dado un admin de empresa y un superadmin con sesión iniciada
    Cuando El admin inicia sesión, cambia el rol de un usuario, importa usuarios, exporta calificaciones y elimina una sede sin trabajadores
    Y El superadmin cambia una integración
    Entonces Hay un registro_auditoria por cada acción, con usuario_id, accion, entidad, ip y fecha
    Y Los cambios guardan los valores antes y después
```

### CP-SEG-17 · La auditoría no se altera y se conserva 2 años

**Actor:** Sistema · **Reglas:** RN-SEG-12 · **Prioridad:** Alta · **Datos:** registro de hace 23 meses

**Dado** un registro de auditoría creado hace 23 meses

**Pasos**

1. Intenta modificarlo y borrarlo en la base con el rol de la aplicación
2. Corren los procesos automáticos de limpieza

**Resultado esperado**

- La base rechaza la modificación y el borrado
- El registro sigue disponible

**Nota:** NOVIT confirmó el plazo de 2 años (#102): la depuración diaria de las 03:00 de Lima borra los registros al cumplir 2 años, así que el de 23 meses sigue disponible. El borrado a los 2 años lo prueban las pruebas de integración de la base (packages/db/src/auditoria.integracion.test.ts).

```gherkin
  @CP-SEG-17 @alta
  Escenario: La auditoría no se altera y se conserva 2 años
    Dado un registro de auditoría creado hace 23 meses
    Cuando Intenta modificarlo y borrarlo en la base con el rol de la aplicación
    Y Corren los procesos automáticos de limpieza
    Entonces La base rechaza la modificación y el borrado
    Y El registro sigue disponible
```

### CP-SEG-18 · SSO de un administrador también pide el código

**Actor:** Admin empresa · **Reglas:** RN-SEG-04, RN-SEG-07, RN-SEG-10 · **Prioridad:** Crítica · **Datos:** maria.fuentes@andina.test

**Dado** María Fuentes (admin_empresa) con la conexión Microsoft de su empresa activa y sin dispositivo recordado

**Pasos**

1. Ingresa con Microsoft
2. Escribe el código de 6 dígitos que recibe por correo y marca «Recordar dispositivo»
3. Cierra sesión e ingresa otra vez con Microsoft desde el mismo navegador

**Resultado esperado**

- Después de Microsoft no recibe tokens hasta escribir el código
- Con el código correcto entra al Tablero
- La segunda vez no pide código

**Nota:** decisión #99. Se repite con un supervisor.

```gherkin
  @CP-SEG-18 @crítica
  Escenario: SSO de un administrador también pide el código
    Dado María Fuentes (admin_empresa) con la conexión Microsoft de su empresa activa y sin dispositivo recordado
    Cuando Ingresa con Microsoft
    Y Escribe el código de 6 dígitos que recibe por correo y marca «Recordar dispositivo»
    Y Cierra sesión e ingresa otra vez con Microsoft desde el mismo navegador
    Entonces Después de Microsoft no recibe tokens hasta escribir el código
    Y Con el código correcto entra al Tablero
    Y La segunda vez no pide código
```

### CP-SEG-19 · Un DNI en dos empresas

**Actor:** Trabajador · **Reglas:** RN-SEG-01, RN-USR-01 · **Prioridad:** Crítica · **Datos:** DNI 45392423

**Dado** el DNI 45392423 con una cuenta activa en Empresa Andina y otra en otra empresa de FeSeguros, las dos con la misma contraseña

**Pasos**

1. Ingresa con el DNI y una contraseña incorrecta
2. Ingresa con el DNI y la contraseña correcta
3. Elige Empresa Andina

**Resultado esperado**

- Con la contraseña incorrecta ve «Usuario o contraseña incorrectos.» y ninguna empresa
- Con la correcta aparece el selector con las 2 empresas
- Entra a Empresa Andina y solo ve los datos de esa cuenta

**Nota:** decisión #4. Con PIN se prueba en la etapa 3.

```gherkin
  @CP-SEG-19 @crítica
  Escenario: Un DNI en dos empresas
    Dado el DNI 45392423 con una cuenta activa en Empresa Andina y otra en otra empresa de FeSeguros, las dos con la misma contraseña
    Cuando Ingresa con el DNI y una contraseña incorrecta
    Y Ingresa con el DNI y la contraseña correcta
    Y Elige Empresa Andina
    Entonces Con la contraseña incorrecta ve «Usuario o contraseña incorrectos.» y ninguna empresa
    Y Con la correcta aparece el selector con las 2 empresas
    Y Entra a Empresa Andina y solo ve los datos de esa cuenta
```

### CP-SEG-20 · Primer ingreso del superadmin con app autenticadora

**Actor:** Superadmin · **Reglas:** RN-SEG-04 · **Prioridad:** Crítica · **Datos:** 10 códigos de recuperación

**Dado** un superadmin recién creado que nunca ingresó

**Pasos**

1. Ingresa su correo y contraseña
2. Escanea el QR con su app y escribe el código
3. En otro ingreso usa un código de recuperación
4. Vuelve a usar ese mismo código de recuperación

**Resultado esperado**

- No recibe tokens hasta registrar la app
- Recibe 10 códigos de recuperación
- El código de recuperación funciona una vez
- La segunda vez se rechaza

**Nota:** decisión #7.

```gherkin
  @CP-SEG-20 @crítica
  Escenario: Primer ingreso del superadmin con app autenticadora
    Dado un superadmin recién creado que nunca ingresó
    Cuando Ingresa su correo y contraseña
    Y Escanea el QR con su app y escribe el código
    Y En otro ingreso usa un código de recuperación
    Y Vuelve a usar ese mismo código de recuperación
    Entonces No recibe tokens hasta registrar la app
    Y Recibe 10 códigos de recuperación
    Y El código de recuperación funciona una vez
    Y La segunda vez se rechaza
```

### CP-SEG-21 · Recuperar y cambiar la contraseña

**Actor:** Cualquiera · **Reglas:** RN-SEG-02, RN-SEG-07, RN-SEG-14 · **Prioridad:** Alta

**Dado** un usuario activo con correo, contraseña y un dispositivo recordado

**Pasos**

1. Pide recuperar su contraseña
2. Abre el enlace del correo y define una nueva con POST /v1/auth/restablecer
3. Ingresa con la nueva
4. La cambia con POST /v1/me/password

**Resultado esperado**

- El enlace llega por correo
- La contraseña anterior deja de funcionar
- El dispositivo recordado queda revocado con cada cambio

**Nota:** endpoints de #8. La vigencia del enlace de recuperación no está definida, así que no se prueba.

```gherkin
  @CP-SEG-21 @alta
  Escenario: Recuperar y cambiar la contraseña
    Dado un usuario activo con correo, contraseña y un dispositivo recordado
    Cuando Pide recuperar su contraseña
    Y Abre el enlace del correo y define una nueva con POST /v1/auth/restablecer
    Y Ingresa con la nueva
    Y La cambia con POST /v1/me/password
    Entonces El enlace llega por correo
    Y La contraseña anterior deja de funcionar
    Y El dispositivo recordado queda revocado con cada cambio
```

### CP-SEG-22 · Dos roles en una misma cuenta

**Actor:** Supervisor y trabajador · **Reglas:** RN-SEG-08 · **Prioridad:** Alta

**Dado** Rosa Díaz con los roles supervisor (Planta Lima) y trabajador

**Pasos**

1. Consulta los usuarios de su sede
2. Consulta GET /v1/me/matriculas
3. Un supervisor sin el rol trabajador consulta GET /v1/me/matriculas

**Resultado esperado**

- Rosa ve a los trabajadores de Planta Lima
- Rosa ve sus propios cursos
- El supervisor sin rol trabajador recibe 403

**Nota:** decisión #58: los permisos se suman.

```gherkin
  @CP-SEG-22 @alta
  Escenario: Dos roles en una misma cuenta
    Dado Rosa Díaz con los roles supervisor (Planta Lima) y trabajador
    Cuando Consulta los usuarios de su sede
    Y Consulta GET /v1/me/matriculas
    Y Un supervisor sin el rol trabajador consulta GET /v1/me/matriculas
    Entonces Rosa ve a los trabajadores de Planta Lima
    Y Rosa ve sus propios cursos
    Y El supervisor sin rol trabajador recibe 403
```

### CP-SEG-23 · Nivel de privacidad según el rol y la empresa

**Actor:** Admin empresa, supervisor · **Reglas:** RN-SEG-15, RN-ORG-10 · **Prioridad:** Alta

**Dado** una aseguradora de seguros y una IAFAS con un plan y una empresa cliente

**Pasos**

1. Consulta la API con cada rol

**Resultado esperado**

- En seguros todos ven el detalle
- En un plan, el admin y el supervisor ven solo cantidades de los cursos sensibles
- En una empresa cliente ven solo cantidades de todos los cursos

```gherkin
  @CP-SEG-23 @alta
  Escenario: Nivel de privacidad según el rol y la empresa
    Dado una aseguradora de seguros y una IAFAS con un plan y una empresa cliente
    Cuando Consulta la API con cada rol
    Entonces En seguros todos ven el detalle
    Y En un plan, el admin y el supervisor ven solo cantidades de los cursos sensibles
    Y En una empresa cliente ven solo cantidades de todos los cursos
```

### CP-SEG-24 · En un plan solo se reservan los cursos sensibles

**Actor:** Admin empresa · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un plan con un curso sensible y uno corriente

**Pasos**

1. Consulta los cursos del plan

**Resultado esperado**

- El corriente sale con su detalle
- Del sensible salen solo las cifras

```gherkin
  @CP-SEG-24 @alta
  Escenario: En un plan solo se reservan los cursos sensibles
    Dado un plan con un curso sensible y uno corriente
    Cuando Consulta los cursos del plan
    Entonces El corriente sale con su detalle
    Y Del sensible salen solo las cifras
```

### CP-SEG-25 · Con menos de 5 personas no hay número

**Actor:** Admin empresa, supervisor · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un grupo de 30 con un curso sensible de 4 personas y otro de 12, de las que faltan 3, y un grupo de 12 en que todos llevan el sensible

**Pasos**

1. Consulta sus cifras

**Resultado esperado**

- En el primero dice «Menos de 5 personas»
- En el segundo dice cuántas lo llevan y, en cuántas terminaron, «No se muestra por privacidad»; en el tercero no dice cuántas lo llevan

```gherkin
  @CP-SEG-25 @alta
  Escenario: Con menos de 5 personas no hay número
    Dado un grupo de 30 con un curso sensible de 4 personas y otro de 12, de las que faltan 3, y un grupo de 12 en que todos llevan el sensible
    Cuando Consulta sus cifras
    Entonces En el primero dice «Menos de 5 personas»
    Y En el segundo dice cuántas lo llevan y, en cuántas terminaron, «No se muestra por privacidad»; en el tercero no dice cuántas lo llevan
```

### CP-SEG-26 · Las cifras de una empresa cliente no se deducen

**Actor:** Admin empresa · **Reglas:** RN-SEG-15, RN-ORG-10 · **Prioridad:** Alta

**Dado** una empresa cliente con familiares y un curso con menos de 5 personas

**Pasos**

1. Suma y resta las cifras de sus cursos y sus totales

**Resultado esperado**

- Los familiares no entran a las cifras de los cursos
- El curso con menos de 5 no entra a ningún total
- Si un solo curso queda sin dato, también se reserva el siguiente más pequeño

```gherkin
  @CP-SEG-26 @alta
  Escenario: Las cifras de una empresa cliente no se deducen
    Dado una empresa cliente con familiares y un curso con menos de 5 personas
    Cuando Suma y resta las cifras de sus cursos y sus totales
    Entonces Los familiares no entran a las cifras de los cursos
    Y El curso con menos de 5 no entra a ningún total
    Y Si un solo curso queda sin dato, también se reserva el siguiente más pequeño
```

### CP-SEG-27 · El curso sensible no aparece en ninguna salida

**Actor:** Admin empresa, supervisor · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente

**Pasos**

1. Consulta calificaciones, certificados, perfil, tablero, reportes, rutas, encuestas, repasos, prácticas, reseñas, envíos y comunidades

**Resultado esperado**

- Ninguna respuesta nombra el curso sensible ni a quien lo lleva
- El curso corriente sale con sus 13 personas

```gherkin
  @CP-SEG-27 @alta
  Escenario: El curso sensible no aparece en ninguna salida
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta calificaciones, certificados, perfil, tablero, reportes, rutas, encuestas, repasos, prácticas, reseñas, envíos y comunidades
    Entonces Ninguna respuesta nombra el curso sensible ni a quien lo lleva
    Y El curso corriente sale con sus 13 personas
```

### CP-SEG-28 · Cantidades del curso sensible

**Actor:** Admin empresa, supervisor · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente

**Pasos**

1. Consulta GET /v1/reportes/cursos-privados

**Resultado esperado**

- Dice que 7 lo terminaron y no cuántas lo llevan, porque son todas las del plan
- El mensaje es «Por privacidad, este curso muestra solo cantidades.»

```gherkin
  @CP-SEG-28 @alta
  Escenario: Cantidades del curso sensible
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta GET /v1/reportes/cursos-privados
    Entonces Dice que 7 lo terminaron y no cuántas lo llevan, porque son todas las del plan
    Y El mensaje es «Por privacidad, este curso muestra solo cantidades.»
```

### CP-SEG-29 · Registros reservados de otra persona

**Actor:** Admin empresa · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente

**Pasos**

1. Pide el PDF y el reenvío de un certificado del curso sensible
2. Da un intento extra en una matrícula de ese curso
3. Abre la comunidad de ese curso

**Resultado esperado**

- Todo responde 404

```gherkin
  @CP-SEG-29 @alta
  Escenario: Registros reservados de otra persona
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Pide el PDF y el reenvío de un certificado del curso sensible
    Y Da un intento extra en una matrícula de ese curso
    Y Abre la comunidad de ese curso
    Entonces Todo responde 404
```

### CP-SEG-30 · El afiliado ve todo lo suyo

**Actor:** Trabajador · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente

**Pasos**

1. Consulta GET /v1/me/matriculas
2. Consulta GET /v1/me/certificados

**Resultado esperado**

- Ve el curso sensible, su avance y su certificado

```gherkin
  @CP-SEG-30 @alta
  Escenario: El afiliado ve todo lo suyo
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta GET /v1/me/matriculas
    Y Consulta GET /v1/me/certificados
    Entonces Ve el curso sensible, su avance y su certificado
```

### CP-SEG-31 · La administradora de la IAFAS y NOVIT conservan el detalle

**Actor:** Admin aseguradora, superadmin · **Reglas:** RN-SEG-15 · **Prioridad:** Alta

**Dado** un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente

**Pasos**

1. Consulta las calificaciones del curso sensible

**Resultado esperado**

- Ve a cada persona con su nota

```gherkin
  @CP-SEG-31 @alta
  Escenario: La administradora de la IAFAS y NOVIT conservan el detalle
    Dado un plan de salud con 13 afiliados en un curso sensible (7 lo terminaron) y en uno corriente
    Cuando Consulta las calificaciones del curso sensible
    Entonces Ve a cada persona con su nota
```

### CP-SEG-32 · La empresa cliente no ve cursos, notas ni familiares

**Actor:** Admin empresa, supervisor · **Reglas:** RN-SEG-15, RN-ORG-10 · **Prioridad:** Alta

**Dado** una empresa cliente con 12 titulares en dos cursos, 6 los terminaron, y un familiar

**Pasos**

1. Consulta las mismas salidas de CP-SEG-27
2. Abre la ficha del familiar

**Resultado esperado**

- Ninguna respuesta nombra un curso junto a una persona ni al familiar
- La ficha del familiar responde 404

```gherkin
  @CP-SEG-32 @alta
  Escenario: La empresa cliente no ve cursos, notas ni familiares
    Dado una empresa cliente con 12 titulares en dos cursos, 6 los terminaron, y un familiar
    Cuando Consulta las mismas salidas de CP-SEG-27
    Y Abre la ficha del familiar
    Entonces Ninguna respuesta nombra un curso junto a una persona ni al familiar
    Y La ficha del familiar responde 404
```

### CP-SEG-33 · La empresa cliente ve cantidades

**Actor:** Admin empresa · **Reglas:** RN-SEG-15, RN-ORG-10 · **Prioridad:** Alta

**Dado** una empresa cliente con 12 titulares en dos cursos, 6 los terminaron, y un familiar

**Pasos**

1. Abre la ficha de un titular
2. Consulta GET /v1/reportes/cursos-privados y los resultados de la encuesta
3. Matricula a una persona y pide el Excel de calificaciones

**Resultado esperado**

- Por persona ve cuántos cursos tiene y cuántos terminó
- En el curso corriente ve 12 personas y 6 que terminaron; en el sensible, solo las 6; y de los familiares «Menos de 5 personas»
- La encuesta no muestra comentarios
- Matricular y exportar responden 403

```gherkin
  @CP-SEG-33 @alta
  Escenario: La empresa cliente ve cantidades
    Dado una empresa cliente con 12 titulares en dos cursos, 6 los terminaron, y un familiar
    Cuando Abre la ficha de un titular
    Y Consulta GET /v1/reportes/cursos-privados y los resultados de la encuesta
    Y Matricula a una persona y pide el Excel de calificaciones
    Entonces Por persona ve cuántos cursos tiene y cuántos terminó
    Y En el curso corriente ve 12 personas y 6 que terminaron; en el sensible, solo las 6; y de los familiares «Menos de 5 personas»
    Y La encuesta no muestra comentarios
    Y Matricular y exportar responden 403
```

### CP-SEG-34 · En seguros no cambia nada

**Actor:** Admin empresa · **Reglas:** RN-SEG-15, RN-ORG-09 · **Prioridad:** Alta

**Dado** una empresa cliente de una aseguradora de seguros con 13 trabajadores en un curso

**Pasos**

1. Consulta calificaciones, perfil, avance, certificados y matriculados

**Resultado esperado**

- Ve a cada persona con su curso, su nota y su certificado

```gherkin
  @CP-SEG-34 @alta
  Escenario: En seguros no cambia nada
    Dado una empresa cliente de una aseguradora de seguros con 13 trabajadores en un curso
    Cuando Consulta calificaciones, perfil, avance, certificados y matriculados
    Entonces Ve a cada persona con su curso, su nota y su certificado
```

## Usuarios

### CP-USR-01 · Alta de operario sin correo

**Actor:** Admin empresa · **Reglas:** RN-USR-01, RN-USR-03, RN-USR-04, RN-USR-05, RN-NOT-05 · **Prioridad:** Alta · **Datos:** DNI 41671946 · 987001001

**Dado** el formulario «Nuevo usuario»

**Pasos**

1. Completa DNI 41671946, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»
2. Guarda

**Resultado esperado**

- Se crea en estado invitado, con acepta_whatsapp y whatsapp_registrado_por = el admin (decisión #12)
- Como no tiene correo, no se envía la invitación: el admin copia el enlace de activación, que vence en 7 días, y se lo entrega (decisión #12)

```gherkin
  @CP-USR-01 @alta
  Escenario: Alta de operario sin correo
    Dado el formulario «Nuevo usuario»
    Cuando Completa DNI 41671946, nombres, apellidos, puesto Soldador (operativo), celular 987001001, sin correo, y marca «El trabajador aceptó recibir WhatsApp»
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

### CP-USR-07 · Nombres y apellidos inválidos

**Actor:** Admin empresa · **Reglas:** RN-USR-02 · **Prioridad:** Media · **Datos:** «J» · «Juan2» · «Juan@» · «María-José» · «D'Angelo»

**Dado** el formulario «Nuevo usuario» con los demás datos correctos

**Pasos**

1. Guarda con nombres «J»
2. Guarda con «Juan2» y luego con «Juan@»
3. Guarda con un nombre de 81 letras
4. Guarda con nombres «María-José» y apellido paterno «D'Angelo»

**Resultado esperado**

- Los cuatro primeros valores responden 422 y no se guardan
- «María-José» «D'Angelo» se guarda

**Nota:** los apellidos admiten de 2 a 40 caracteres, el largo de `usuario.apellido_paterno` y `apellido_materno` (RN-USR-02, decisión #136).

```gherkin
  @CP-USR-07 @media
  Escenario: Nombres y apellidos inválidos
    Dado el formulario «Nuevo usuario» con los demás datos correctos
    Cuando Guarda con nombres «J»
    Y Guarda con «Juan2» y luego con «Juan@»
    Y Guarda con un nombre de 81 letras
    Y Guarda con nombres «María-José» y apellido paterno «D'Angelo»
    Entonces Los cuatro primeros valores responden 422 y no se guardan
    Y «María-José» «D'Angelo» se guarda
```

### CP-USR-08 · Enlace de activación vencido

**Actor:** Trabajador · **Reglas:** RN-USR-05 · **Prioridad:** Alta · **Datos:** invitación de hace 8 días

**Dado** un usuario creado a mano con correo, en estado invitado, con enlace emitido hace 8 días

**Pasos**

1. Abre el enlace e intenta definir su contraseña

**Resultado esperado**

- Responde 410 ENLACE_VENCIDO
- El usuario sigue invitado y no puede ingresar

**Nota:** en la etapa 0 la invitación sale solo por correo (#3). El caso de Emifast sin contacto ya está en CP-ACT-01. El enlace se acepta con POST /auth/activar en la página /activar/{token}; el vencido responde 410 ENLACE_VENCIDO «Este enlace venció. Pide a tu administrador que te lo reenvíe.» y no consume nada (P-152, #310).

```gherkin
  @CP-USR-08 @alta
  Escenario: Enlace de activación vencido
    Dado un usuario creado a mano con correo, en estado invitado, con enlace emitido hace 8 días
    Cuando Abre el enlace e intenta definir su contraseña
    Entonces Responde 410 ENLACE_VENCIDO
    Y El usuario sigue invitado y no puede ingresar
```

### CP-USR-09 · Reenvío de invitación una vez por hora

**Actor:** Admin empresa · **Reglas:** RN-USR-05 · **Prioridad:** Media

**Dado** un usuario invitado con correo, cuya invitación se reenvió hace 10 minutos

**Pasos**

1. Pulsa «Reenviar invitación»
2. Vuelve a pulsarlo cuando ya pasó una hora del último reenvío

**Resultado esperado**

- La primera vez responde 429 y no sale ningún correo
- La segunda vez sale el correo con un enlace que vence en 7 días

```gherkin
  @CP-USR-09 @media
  Escenario: Reenvío de invitación una vez por hora
    Dado un usuario invitado con correo, cuya invitación se reenvió hace 10 minutos
    Cuando Pulsa «Reenviar invitación»
    Y Vuelve a pulsarlo cuando ya pasó una hora del último reenvío
    Entonces La primera vez responde 429 y no sale ningún correo
    Y La segunda vez sale el correo con un enlace que vence en 7 días
```

### CP-USR-10 · No cambiar el propio acceso

**Actor:** Admin empresa · **Reglas:** RN-USR-08 · **Prioridad:** Alta · **Datos:** maria.fuentes@andina.test

**Dado** María Fuentes (admin_empresa) con sesión iniciada

**Pasos**

1. Intenta cambiar su propio rol
2. Intenta desactivarse a sí misma

**Resultado esperado**

- Las dos veces responde 403 «No puedes cambiar tu propio acceso.»
- Conserva su rol y su estado activo

```gherkin
  @CP-USR-10 @alta
  Escenario: No cambiar el propio acceso
    Dado María Fuentes (admin_empresa) con sesión iniciada
    Cuando Intenta cambiar su propio rol
    Y Intenta desactivarse a sí misma
    Entonces Las dos veces responde 403 «No puedes cambiar tu propio acceso.»
    Y Conserva su rol y su estado activo
```

### CP-USR-11 · Plantilla de importación de usuarios

**Actor:** Admin empresa · **Reglas:** RN-USR-07, RN-USR-03, RN-USR-04 · **Prioridad:** Alta · **Datos:** hojas Instrucciones, Usuarios y Ejemplo

**Dado** Empresa Andina con la sede «Planta Lima» y los puestos Soldador (operativo) y Gerente (gerencia)

**Pasos**

1. Sube un archivo CSV
2. Sube la plantilla .xlsx con 5 filas: una correcta, una con una sede que no existe, una con un puesto que no existe, una de Gerente sin correo y una de Soldador sin correo ni celular

**Resultado esperado**

- El CSV se rechaza
- Solo se crea el usuario de la fila correcta, con rol trabajador
- Las otras 4 filas van al Excel de errores con su motivo
- No se crean sedes ni puestos nuevos

**Nota:** plantilla definida en #11; la decisión no fija el código para el CSV.

```gherkin
  @CP-USR-11 @alta
  Escenario: Plantilla de importación de usuarios
    Dado Empresa Andina con la sede «Planta Lima» y los puestos Soldador (operativo) y Gerente (gerencia)
    Cuando Sube un archivo CSV
    Y Sube la plantilla .xlsx con 5 filas: una correcta, una con una sede que no existe, una con un puesto que no existe, una de Gerente sin correo y una de Soldador sin correo ni celular
    Entonces El CSV se rechaza
    Y Solo se crea el usuario de la fila correcta, con rol trabajador
    Y Las otras 4 filas van al Excel de errores con su motivo
    Y No se crean sedes ni puestos nuevos
```

### CP-USR-12 · Invitar a un trabajador sin correo

**Actor:** Admin empresa · **Reglas:** RN-USR-05, RN-USR-04 · **Prioridad:** Alta · **Datos:** 987001001

**Dado** el alta de un Soldador (operativo) con celular 987001001 y sin correo

**Pasos**

1. Guarda el usuario
2. Copia el enlace de activación
3. El trabajador abre el enlace y define su contraseña

**Resultado esperado**

- El usuario queda invitado
- No sale ningún WhatsApp
- El admin puede copiar el enlace para entregarlo
- El trabajador queda activo

**Nota:** en la etapa 0 no hay envíos por WhatsApp (#3 y #12).

```gherkin
  @CP-USR-12 @alta
  Escenario: Invitar a un trabajador sin correo
    Dado el alta de un Soldador (operativo) con celular 987001001 y sin correo
    Cuando Guarda el usuario
    Y Copia el enlace de activación
    Y El trabajador abre el enlace y define su contraseña
    Entonces El usuario queda invitado
    Y No sale ningún WhatsApp
    Y El admin puede copiar el enlace para entregarlo
    Y El trabajador queda activo
```

### CP-USR-13 · Roles que puede asignar un admin de empresa

**Actor:** Admin empresa · **Reglas:** RN-SEG-12, RN-SEG-08 · **Prioridad:** Crítica

**Dado** María y Pedro, admin de Empresa Andina, y un usuario con correo verificado

**Pasos**

1. María le asigna supervisor con sede Planta Lima y luego admin de empresa
2. María intenta asignarle admin_aseguradora y superadmin
3. María intenta cambiar el rol de un usuario de otra empresa
4. María y Pedro se quitan el rol de admin el uno al otro al mismo tiempo

**Resultado esperado**

- Los dos primeros cambios se guardan y quedan auditados
- Los roles de aseguradora y superadmin se rechazan
- El de la otra empresa responde 404 NO_ENCONTRADO
- Empresa Andina conserva al menos un admin activo

**Nota:** decisiones #100 y #9. La decisión no fija el código del rechazo. Como nadie cambia su propio rol (RN-USR-08), la empresa solo puede quedar sin admin por cambios simultáneos.

```gherkin
  @CP-USR-13 @crítica
  Escenario: Roles que puede asignar un admin de empresa
    Dado María y Pedro, admin de Empresa Andina, y un usuario con correo verificado
    Cuando María le asigna supervisor con sede Planta Lima y luego admin de empresa
    Y María intenta asignarle admin_aseguradora y superadmin
    Y María intenta cambiar el rol de un usuario de otra empresa
    Y María y Pedro se quitan el rol de admin el uno al otro al mismo tiempo
    Entonces Los dos primeros cambios se guardan y quedan auditados
    Y Los roles de aseguradora y superadmin se rechazan
    Y El de la otra empresa responde 404 NO_ENCONTRADO
    Y Empresa Andina conserva al menos un admin activo
```

### CP-USR-14 · El rol supervisor exige sede y correo verificado

**Actor:** Admin empresa · **Reglas:** RN-SEG-08, RN-USR-03 · **Prioridad:** Alta

**Dado** un trabajador activo sin correo

**Pasos**

1. Intenta asignarle el rol supervisor con una sede
2. El trabajador queda con un correo verificado
3. Asigna el rol supervisor sin elegir sede
4. Asigna el rol supervisor con la sede Planta Lima

**Resultado esperado**

- Sin correo verificado no se asigna
- Sin sede tampoco se asigna
- Con los dos datos queda como supervisor de Planta Lima

**Nota:** decisiones #38 y #58 (C8). Ninguna fija el código del rechazo.

```gherkin
  @CP-USR-14 @alta
  Escenario: El rol supervisor exige sede y correo verificado
    Dado un trabajador activo sin correo
    Cuando Intenta asignarle el rol supervisor con una sede
    Y El trabajador queda con un correo verificado
    Y Asigna el rol supervisor sin elegir sede
    Y Asigna el rol supervisor con la sede Planta Lima
    Entonces Sin correo verificado no se asigna
    Y Sin sede tampoco se asigna
    Y Con los dos datos queda como supervisor de Planta Lima
```

### CP-USR-15 · Correo único para quien ingresa con contraseña

**Actor:** Admin empresa · **Reglas:** RN-USR-03 · **Prioridad:** Alta · **Datos:** jose.ramos@andina.test

**Dado** un usuario con contraseña y correo jose.ramos@andina.test

**Pasos**

1. Crea otro usuario con el correo JOSE.RAMOS@andina.test

**Resultado esperado**

- Responde 409 y no se crea el usuario

**Nota:** decisión #5. Las 2 cuentas por correo solo valen para trabajadores autoactivados (CP-ACT-06).

```gherkin
  @CP-USR-15 @alta
  Escenario: Correo único para quien ingresa con contraseña
    Dado un usuario con contraseña y correo jose.ramos@andina.test
    Cuando Crea otro usuario con el correo JOSE.RAMOS@andina.test
    Entonces Responde 409 y no se crea el usuario
```

### CP-USR-16 · Selector de idioma oculto

**Actor:** Trabajador · **Reglas:** RN-NOT-05 · **Prioridad:** Baja

**Dado** un trabajador en su perfil

**Pasos**

1. Abre sus preferencias

**Resultado esperado**

- No aparece el selector de idioma
- Sí aparece el consentimiento de WhatsApp

**Nota:** decisión #47: se oculta mientras la interfaz tenga un solo idioma.

```gherkin
  @CP-USR-16 @baja
  Escenario: Selector de idioma oculto
    Dado un trabajador en su perfil
    Cuando Abre sus preferencias
    Entonces No aparece el selector de idioma
    Y Sí aparece el consentimiento de WhatsApp
```

### CP-USR-17 · El consentimiento se guarda sin enviar WhatsApp

**Actor:** Admin empresa · **Reglas:** RN-NOT-05, RN-USR-07 · **Prioridad:** Alta · **Datos:** acepta WhatsApp: Sí y No

**Dado** la plantilla de importación con dos trabajadores con correo y celular: uno con «acepta WhatsApp» en Sí y otro en No

**Pasos**

1. Importa el archivo
2. Revisa los dos usuarios y la bitácora de envíos

**Resultado esperado**

- El primero queda con acepta_whatsapp = true, la fecha y quién lo registró
- El segundo queda con acepta_whatsapp = false
- Los dos reciben la invitación por correo
- No sale ningún WhatsApp

**Nota:** decisiones #3, #11 y #12: el dato se guarda desde la etapa 0 y los envíos empiezan en la etapa 2.

```gherkin
  @CP-USR-17 @alta
  Escenario: El consentimiento se guarda sin enviar WhatsApp
    Dado la plantilla de importación con dos trabajadores con correo y celular: uno con «acepta WhatsApp» en Sí y otro en No
    Cuando Importa el archivo
    Y Revisa los dos usuarios y la bitácora de envíos
    Entonces El primero queda con acepta_whatsapp = true, la fecha y quién lo registró
    Y El segundo queda con acepta_whatsapp = false
    Y Los dos reciben la invitación por correo
    Y No sale ningún WhatsApp
```

### CP-USR-18 · Lo que la persona edita en su perfil

**Actor:** Trabajador · **Reglas:** RN-USR-04, RN-NOT-05 · **Prioridad:** Alta · **Datos:** +51987654321 · 912345678

**Dado** Norma, trabajadora activa de Planta Lima con contraseña, celular +51987654321 y WhatsApp aceptado

**Pasos**

1. Abre Perfil › Mis datos
2. Intenta cambiar sus apellidos, su documento y su sede con PATCH /v1/me
3. Cambia su celular a 912345678

**Resultado esperado**

- Ve nombres, apellidos, documento, empresa, sede, área y puesto sin editar
- El cambio de apellidos, documento y sede responde 422 y no cambia nada
- El celular queda +51912345678, acepta_whatsapp pasa a false y Perfil › Notificaciones pide aceptarlo de nuevo
- El cambio queda en la auditoría

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-135 (#256), punto 1.

```gherkin
  @CP-USR-18 @alta
  Escenario: Lo que la persona edita en su perfil
    Dado Norma, trabajadora activa de Planta Lima con contraseña, celular +51987654321 y WhatsApp aceptado
    Cuando Abre Perfil › Mis datos
    Y Intenta cambiar sus apellidos, su documento y su sede con PATCH /v1/me
    Y Cambia su celular a 912345678
    Entonces Ve nombres, apellidos, documento, empresa, sede, área y puesto sin editar
    Y El cambio de apellidos, documento y sede responde 422 y no cambia nada
    Y El celular queda +51912345678, acepta_whatsapp pasa a false y Perfil › Notificaciones pide aceptarlo de nuevo
    Y El cambio queda en la auditoría
```

### CP-USR-19 · Cambiar el correo con un código

**Actor:** Trabajador · **Reglas:** RN-USR-03, RN-ACT-05, RN-ACT-06, RN-ACT-07, RN-NOT-03 · **Prioridad:** Alta · **Datos:** norma@andina.test · norma.ruiz@andina.test

**Dado** Norma con el correo norma@andina.test y un correo no válido marcado (correo_invalido_en)

**Pasos**

1. Pide cambiarlo a norma.ruiz@andina.test
2. Escribe un código errado y luego el código correcto
3. Otra persona de Andina con contraseña intenta usar el correo que ya tiene otra cuenta con contraseña de Andina
4. Norma pide cambiar el correo tres veces más en la misma hora
5. Norma usa «Olvidé mi PIN»

**Resultado esperado**

- El código llega solo al correo nuevo y vence a los 10 minutos
- Con el código errado no cambia nada y con el correcto queda norma.ruiz@andina.test y se limpia correo_invalido_en
- El correo anterior recibe el aviso del cambio
- La otra persona recibe 409 CONFLICTO
- El cuarto pedido de la hora responde 429 LIMITE con Retry-After y no envía ningún código
- El código de «Olvidé mi PIN» llega a norma.ruiz@andina.test, porque la confirmación marcó correo_verificado_en

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-135 (#256), punto 1: código de 6 dígitos al correo nuevo, 10 minutos y 3 intentos, como RN-ACT-06. P-142 (#271): PATCH /me con email no cambia el correo, envía el código al correo nuevo y responde 202; POST /me/correo/confirmar con codigo aplica el cambio. Un código errado responde 422 en codigo. P-155 (#319), incorporada con T-47 (#326): el pedido se guarda en cambio_correo, máximo 3 pedidos por hora por usuario (el cuarto, 429 LIMITE con Retry-After) y la confirmación marca correo_verificado_en. Norma ingresa con DNI + PIN. P-165 (#348), opción a), incorporada con T-51 (#362): RN-USR-03 hace único el correo solo entre las cuentas con contraseña de la empresa, así que el paso 3 es entre dos cuentas con contraseña de Andina y no con el correo de Norma, que ingresa con PIN y podría compartirlo hasta el límite de RN-ACT-05.

```gherkin
  @CP-USR-19 @alta
  Escenario: Cambiar el correo con un código
    Dado Norma con el correo norma@andina.test y un correo no válido marcado (correo_invalido_en)
    Cuando Pide cambiarlo a norma.ruiz@andina.test
    Y Escribe un código errado y luego el código correcto
    Y Otra persona de Andina con contraseña intenta usar el correo que ya tiene otra cuenta con contraseña de Andina
    Y Norma pide cambiar el correo tres veces más en la misma hora
    Y Norma usa «Olvidé mi PIN»
    Entonces El código llega solo al correo nuevo y vence a los 10 minutos
    Y Con el código errado no cambia nada y con el correcto queda norma.ruiz@andina.test y se limpia correo_invalido_en
    Y El correo anterior recibe el aviso del cambio
    Y La otra persona recibe 409 CONFLICTO
    Y El cuarto pedido de la hora responde 429 LIMITE con Retry-After y no envía ningún código
    Y El código de «Olvidé mi PIN» llega a norma.ruiz@andina.test, porque la confirmación marcó correo_verificado_en
```

### CP-USR-20 · Cambiar el PIN desde el perfil

**Actor:** Trabajador · **Reglas:** RN-ACT-07, RN-SEG-03 · **Prioridad:** Alta · **Datos:** DNI 45781236 · 123456

**Dado** Juan Alberto Quispe Mamani, autoactivado con DNI 45781236 y PIN, con sesión en dos celulares

**Pasos**

1. Abre Perfil y busca «Cambiar contraseña»
2. Cambia el PIN con un PIN actual errado
3. Lo cambia a 123456
4. Lo cambia a un PIN válido con el PIN actual correcto

**Resultado esperado**

- No ve «Cambiar contraseña», solo «Cambiar PIN»
- El PIN actual errado responde 422 en pin_actual y no suma intentos de RN-SEG-03
- 123456 responde «Ese PIN es muy fácil de adivinar. Elige otro.»
- Con el PIN válido se guarda y se cierra la sesión del otro celular

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-135 (#256), punto 2: POST /me/pin.

```gherkin
  @CP-USR-20 @alta
  Escenario: Cambiar el PIN desde el perfil
    Dado Juan Alberto Quispe Mamani, autoactivado con DNI 45781236 y PIN, con sesión en dos celulares
    Cuando Abre Perfil y busca «Cambiar contraseña»
    Y Cambia el PIN con un PIN actual errado
    Y Lo cambia a 123456
    Y Lo cambia a un PIN válido con el PIN actual correcto
    Entonces No ve «Cambiar contraseña», solo «Cambiar PIN»
    Y El PIN actual errado responde 422 en pin_actual y no suma intentos de RN-SEG-03
    Y 123456 responde «Ese PIN es muy fácil de adivinar. Elige otro.»
    Y Con el PIN válido se guarda y se cierra la sesión del otro celular
```

### CP-USR-21 · Mi perfil en los portales del admin y de la consola

**Actor:** Supervisor, admin aseguradora y superadmin · **Reglas:** RN-SEG-02, RN-NOT-05 · **Prioridad:** Media

**Dado** un supervisor de Planta Lima y un admin de FeSeguros con celular

**Pasos**

1. El supervisor abre Mi perfil en el portal del admin y cambia su contraseña
2. El admin de FeSeguros abre Mi perfil en la consola y acepta recibir WhatsApp

**Resultado esperado**

- El supervisor ve Mis datos, Contraseña y Notificaciones, y su contraseña cambia
- El admin de FeSeguros queda con acepta_whatsapp = true, la fecha y quién lo registró
- El superadmin no ve Notificaciones en su perfil

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-135 (#256), puntos 4 y 5.

```gherkin
  @CP-USR-21 @media
  Escenario: Mi perfil en los portales del admin y de la consola
    Dado un supervisor de Planta Lima y un admin de FeSeguros con celular
    Cuando El supervisor abre Mi perfil en el portal del admin y cambia su contraseña
    Y El admin de FeSeguros abre Mi perfil en la consola y acepta recibir WhatsApp
    Entonces El supervisor ve Mis datos, Contraseña y Notificaciones, y su contraseña cambia
    Y El admin de FeSeguros queda con acepta_whatsapp = true, la fecha y quién lo registró
    Y El superadmin no ve Notificaciones en su perfil
```

### CP-USR-22 · Solo el superadmin gestiona el equipo de la consola

**Actor:** Admin aseguradora, admin empresa, supervisor, trabajador y superadmin · **Reglas:** RN-SEG-08, RN-USR-08 · **Prioridad:** Crítica

**Dado** un admin de FeSeguros, el admin de Empresa Andina, un supervisor de Planta Lima y un trabajador de Andina, cada uno con su sesión

**Pasos**

1. Cada uno busca el menú «Equipo» en su portal o en la consola
2. Cada uno llama a GET y POST /consola/usuarios, POST /consola/usuarios/{id}/desactivar y POST /consola/usuarios/{id}/reenviar-invitacion
3. El superadmin abre «Equipo»

**Resultado esperado**

- Ninguno de los cuatro ve «Equipo»
- Todas sus llamadas responden 403 SIN_PERMISO y no cambia nada
- El superadmin ve solo a los admin de aseguradora y a los superadmin, con su rol y su estado, sin trabajadores, supervisores ni admins de empresa

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-157 (#321). Lo construye HU-S06 (#325).

```gherkin
  @CP-USR-22 @crítica
  Escenario: Solo el superadmin gestiona el equipo de la consola
    Dado un admin de FeSeguros, el admin de Empresa Andina, un supervisor de Planta Lima y un trabajador de Andina, cada uno con su sesión
    Cuando Cada uno busca el menú «Equipo» en su portal o en la consola
    Y Cada uno llama a GET y POST /consola/usuarios, POST /consola/usuarios/{id}/desactivar y POST /consola/usuarios/{id}/reenviar-invitacion
    Y El superadmin abre «Equipo»
    Entonces Ninguno de los cuatro ve «Equipo»
    Y Todas sus llamadas responden 403 SIN_PERMISO y no cambia nada
    Y El superadmin ve solo a los admin de aseguradora y a los superadmin, con su rol y su estado, sin trabajadores, supervisores ni admins de empresa
```

### CP-USR-23 · Agregar un admin de aseguradora y un superadmin

**Actor:** Superadmin · **Reglas:** RN-USR-01, RN-USR-03, RN-USR-05, RN-USR-08, RN-SEG-04 · **Prioridad:** Alta · **Datos:** carla.rojas@example.com · diego.salas@example.com

**Dado** el superadmin en «Equipo» de la consola

**Pasos**

1. Agrega a Carla Rojas, con carla.rojas@example.com, como admin de aseguradora
2. Agrega a Diego Salas, con diego.salas@example.com, como superadmin
3. Intenta agregar a otra persona sin correo
4. Carla y Diego aceptan su invitación

**Resultado esperado**

- Las dos cuentas quedan invitadas, sin empresa, y reciben por correo un enlace de 7 días
- Carla queda con la aseguradora FeSeguros, sin selector
- Sin correo responde 422 VALIDACION en correo
- Carla entra con el código 2FA por correo y Diego registra la app autenticadora
- Cada alta queda en registro_auditoria con quién la hizo

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-157 (#321). Lo construye HU-S06 (#325). Por /usuarios sigue respondiendo 403 SIN_PERMISO asignar admin_aseguradora o superadmin (decisión #136).

```gherkin
  @CP-USR-23 @alta
  Escenario: Agregar un admin de aseguradora y un superadmin
    Dado el superadmin en «Equipo» de la consola
    Cuando Agrega a Carla Rojas, con carla.rojas@example.com, como admin de aseguradora
    Y Agrega a Diego Salas, con diego.salas@example.com, como superadmin
    Y Intenta agregar a otra persona sin correo
    Y Carla y Diego aceptan su invitación
    Entonces Las dos cuentas quedan invitadas, sin empresa, y reciben por correo un enlace de 7 días
    Y Carla queda con la aseguradora FeSeguros, sin selector
    Y Sin correo responde 422 VALIDACION en correo
    Y Carla entra con el código 2FA por correo y Diego registra la app autenticadora
    Y Cada alta queda en registro_auditoria con quién la hizo
```

### CP-USR-24 · No se desactiva a sí mismo ni al último superadmin activo

**Actor:** Superadmin · **Reglas:** RN-USR-06, RN-USR-08 · **Prioridad:** Alta

**Dado** dos superadmin activos y un admin de FeSeguros activo

**Pasos**

1. Un superadmin intenta desactivarse a sí mismo desde «Equipo»
2. Desactiva al admin de FeSeguros
3. Los dos superadmin se desactivan uno al otro al mismo tiempo

**Resultado esperado**

- Desactivarse a sí mismo responde 403 «No puedes cambiar tu propio acceso.»
- El admin de FeSeguros queda inactivo, no puede ingresar y su historial se conserva
- Solo una desactivación pasa; la otra responde 409 CONFLICTO «Debe quedar al menos un superadmin activo.» (401 si la cuenta ya quedó inactiva antes de autenticarse) y queda un superadmin activo

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-157 (#321). Lo construye HU-S06 (#325). NOVIT aprobó el texto del 409 en #97. La nota «401 si la cuenta ya quedó inactiva antes de autenticarse» la aprobó NOVIT el 21/12/2026 en #463.

```gherkin
  @CP-USR-24 @alta
  Escenario: No se desactiva a sí mismo ni al último superadmin activo
    Dado dos superadmin activos y un admin de FeSeguros activo
    Cuando Un superadmin intenta desactivarse a sí mismo desde «Equipo»
    Y Desactiva al admin de FeSeguros
    Y Los dos superadmin se desactivan uno al otro al mismo tiempo
    Entonces Desactivarse a sí mismo responde 403 «No puedes cambiar tu propio acceso.»
    Y El admin de FeSeguros queda inactivo, no puede ingresar y su historial se conserva
    Y Solo una desactivación pasa; la otra responde 409 CONFLICTO «Debe quedar al menos un superadmin activo.» (401 si la cuenta ya quedó inactiva antes de autenticarse) y queda un superadmin activo
```

### CP-USR-25 · Reenviar la invitación del equipo solo a un invitado y una vez por hora

**Actor:** Superadmin · **Reglas:** RN-USR-05 · **Prioridad:** Media

**Dado** Carla Rojas, admin de aseguradora invitada, un superadmin activo y un trabajador de Andina

**Pasos**

1. Reenvía la invitación a Carla desde «Equipo»
2. La reenvía otra vez en la misma hora
3. Reenvía la invitación al superadmin activo
4. Llama a POST /consola/usuarios/{id}/reenviar-invitacion con el id del trabajador de Andina

**Resultado esperado**

- Carla recibe un enlace nuevo de 7 días y el anterior queda anulado
- El segundo reenvío responde 429 LIMITE «Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.»
- Al superadmin activo responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»
- Con el trabajador responde 404 NO_ENCONTRADO

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-157 (#321). Lo construye HU-S06 (#325).

```gherkin
  @CP-USR-25 @media
  Escenario: Reenviar la invitación del equipo solo a un invitado y una vez por hora
    Dado Carla Rojas, admin de aseguradora invitada, un superadmin activo y un trabajador de Andina
    Cuando Reenvía la invitación a Carla desde «Equipo»
    Y La reenvía otra vez en la misma hora
    Y Reenvía la invitación al superadmin activo
    Y Llama a POST /consola/usuarios/{id}/reenviar-invitacion con el id del trabajador de Andina
    Entonces Carla recibe un enlace nuevo de 7 días y el anterior queda anulado
    Y El segundo reenvío responde 429 LIMITE «Ya reenviaste la invitación. Podrás hacerlo de nuevo en una hora.»
    Y Al superadmin activo responde 409 CONFLICTO «Solo se reenvía la invitación a un usuario invitado.»
    Y Con el trabajador responde 404 NO_ENCONTRADO
```

### CP-USR-26 · «Ver perfil» muestra los cursos y el avance de un trabajador

**Actor:** Admin empresa · **Reglas:** RN-CER-07, RN-PRO-03 · **Prioridad:** Media

**Dado** María, admin de Empresa Andina, con Rosa, que aprobó «SST» con nota 16.0 y va en 43 % de «Trabajos en altura», y Elena, sin cursos

**Pasos**

1. María abre Usuarios
2. Pulsa «Ver perfil» de Rosa

**Resultado esperado**

- La columna «Avance» muestra «72 %» para Rosa y «—» para Elena
- El perfil muestra el documento, la sede, el puesto y el avance de 72 % de Rosa
- Muestra «SST» Aprobado, con 100 % y nota 16.0, y «Trabajos en altura» En curso, con 43 %
- El perfil no tiene botones para editar
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-81 (#436) a partir de P-178 (#433, punto 5), aprobada por NOVIT el 17/12/2026, con los detalles de P-184 (#456), aprobada el 20/12/2026. Prototipo `is.adminUsuarios`. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-USR-26 @media
  Escenario: «Ver perfil» muestra los cursos y el avance de un trabajador
    Dado María, admin de Empresa Andina, con Rosa, que aprobó «SST» con nota 16.0 y va en 43 % de «Trabajos en altura», y Elena, sin cursos
    Cuando María abre Usuarios
    Y Pulsa «Ver perfil» de Rosa
    Entonces La columna «Avance» muestra «72 %» para Rosa y «—» para Elena
    Y El perfil muestra el documento, la sede, el puesto y el avance de 72 % de Rosa
    Y Muestra «SST» Aprobado, con 100 % y nota 16.0, y «Trabajos en altura» En curso, con 43 %
    Y El perfil no tiene botones para editar
    Y La pantalla funciona en 360 px de ancho
```

### CP-USR-27 · El perfil de un usuario respeta el alcance de cada rol

**Actor:** Supervisor · **Reglas:** RN-SEG-08 · **Prioridad:** Alta

**Dado** Jorge, supervisor de Planta Lima, con Rosa en su sede, Elena en Planta Callao y José en otra empresa

**Pasos**

1. Jorge abre el perfil de Rosa desde Usuarios
2. Abre la dirección del perfil de Elena
3. Pide GET /v1/usuarios/{id} con el id de José
4. Rosa pide GET /v1/usuarios/{id} con su propio id

**Resultado esperado**

- Ve el perfil de Rosa
- El perfil de Elena muestra «El recurso no existe.», sin sus datos
- La API responde 404 NO_ENCONTRADO con Elena, con José y con un id inexistente
- A Rosa le responde 403 SIN_PERMISO

**Nota:** Lo redactó PAX en T-81 (#436) a partir de P-178 (#433, punto 5), aprobada por NOVIT el 17/12/2026, con los detalles de P-184 (#456), aprobada el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-USR-27 @alta
  Escenario: El perfil de un usuario respeta el alcance de cada rol
    Dado Jorge, supervisor de Planta Lima, con Rosa en su sede, Elena en Planta Callao y José en otra empresa
    Cuando Jorge abre el perfil de Rosa desde Usuarios
    Y Abre la dirección del perfil de Elena
    Y Pide GET /v1/usuarios/{id} con el id de José
    Y Rosa pide GET /v1/usuarios/{id} con su propio id
    Entonces Ve el perfil de Rosa
    Y El perfil de Elena muestra «El recurso no existe.», sin sus datos
    Y La API responde 404 NO_ENCONTRADO con Elena, con José y con un id inexistente
    Y A Rosa le responde 403 SIN_PERMISO
```

### CP-USR-28 · Subir la foto de perfil y verla en la cabecera

**Actor:** Trabajador · **Reglas:** RN-SEG-08 · **Prioridad:** Media

**Dado** Rosa, trabajadora de Empresa Andina, sin foto de perfil

**Pasos**

1. Abre Mi perfil
2. Elige «Subir foto» con una foto JPG de 1200 × 800 px
3. Pulsa «Guardar foto»

**Resultado esperado**

- Antes de guardar ve la vista previa de la foto recortada en cuadrado
- Mi perfil y la cabecera del portal muestran su foto en lugar de las iniciales
- La foto guardada mide 512 × 512 px
- El cambio de foto queda en la auditoría

**Nota:** Lo redactó PAX en T-89 (#465) a partir de P-185 (#464), aprobada por NOVIT el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-USR-28 @media
  Escenario: Subir la foto de perfil y verla en la cabecera
    Dado Rosa, trabajadora de Empresa Andina, sin foto de perfil
    Cuando Abre Mi perfil
    Y Elige «Subir foto» con una foto JPG de 1200 × 800 px
    Y Pulsa «Guardar foto»
    Entonces Antes de guardar ve la vista previa de la foto recortada en cuadrado
    Y Mi perfil y la cabecera del portal muestran su foto en lugar de las iniciales
    Y La foto guardada mide 512 × 512 px
    Y El cambio de foto queda en la auditoría
```

### CP-USR-29 · Una foto de otro tipo o de más de 5 MB se rechaza

**Actor:** Trabajador · **Reglas:** RN-SEG-08 · **Prioridad:** Media

**Dado** Rosa, trabajadora de Empresa Andina, sin foto de perfil

**Pasos**

1. Abre Mi perfil y elige «Subir foto» con un archivo GIF
2. Pide POST /v1/me/foto con un PNG de 6 MB

**Resultado esperado**

- Ve «La foto debe ser JPG o PNG de hasta 5 MB.» y no se abre la vista previa
- La API responde 422 VALIDACION con el mismo mensaje
- Rosa sigue sin foto

**Nota:** Lo redactó PAX en T-89 (#465) a partir de P-185 (#464), aprobada por NOVIT el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-USR-29 @media
  Escenario: Una foto de otro tipo o de más de 5 MB se rechaza
    Dado Rosa, trabajadora de Empresa Andina, sin foto de perfil
    Cuando Abre Mi perfil y elige «Subir foto» con un archivo GIF
    Y Pide POST /v1/me/foto con un PNG de 6 MB
    Entonces Ve «La foto debe ser JPG o PNG de hasta 5 MB.» y no se abre la vista previa
    Y La API responde 422 VALIDACION con el mismo mensaje
    Y Rosa sigue sin foto
```

### CP-USR-30 · Quitar la foto y verla solo en la propia empresa

**Actor:** Admin empresa · **Reglas:** RN-SEG-08 · **Prioridad:** Alta

**Dado** Rosa, trabajadora de Empresa Andina con foto de perfil, María, admin de Empresa Andina, y José, admin de otra empresa

**Pasos**

1. María abre «Ver perfil» de Rosa
2. José pide GET /v1/usuarios/{id} con el id de Rosa
3. Rosa pulsa «Quitar foto» en Mi perfil

**Resultado esperado**

- María ve la foto de Rosa
- A José le responde 404 NO_ENCONTRADO
- Rosa ve sus iniciales en Mi perfil y en la cabecera
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-89 (#465) a partir de P-185 (#464), aprobada por NOVIT el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-USR-30 @alta
  Escenario: Quitar la foto y verla solo en la propia empresa
    Dado Rosa, trabajadora de Empresa Andina con foto de perfil, María, admin de Empresa Andina, y José, admin de otra empresa
    Cuando María abre «Ver perfil» de Rosa
    Y José pide GET /v1/usuarios/{id} con el id de Rosa
    Y Rosa pulsa «Quitar foto» en Mi perfil
    Entonces María ve la foto de Rosa
    Y A José le responde 404 NO_ENCONTRADO
    Y Rosa ve sus iniciales en Mi perfil y en la cabecera
    Y La pantalla funciona en 360 px de ancho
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

### CP-CUR-03 · Título de curso repetido o fuera de rango

**Actor:** Admin empresa · **Reglas:** RN-CUR-01 · **Prioridad:** Media · **Datos:** «Trabajos en altura»

**Dado** Empresa Andina tiene el curso «Trabajos en altura»

**Pasos**

1. Crea otro curso propio con el título «Trabajos en altura»
2. Crea cursos con títulos de 4 y de 121 caracteres
3. Crea cursos con títulos de 5 y de 120 caracteres
4. El admin de otra empresa crea «Trabajos en altura»

**Resultado esperado**

- El repetido responde 409 «Ya existe un curso con ese título.»
- Con 4 y 121 responde 422 VALIDACION
- Con 5 y 120 se crean
- La otra empresa sí puede crearlo

**Nota:** RN-CUR-01 solo indica 409; el 422 del largo sale de «Códigos de error» de la API.

```gherkin
  @CP-CUR-03 @media
  Escenario: Título de curso repetido o fuera de rango
    Dado Empresa Andina tiene el curso «Trabajos en altura»
    Cuando Crea otro curso propio con el título «Trabajos en altura»
    Y Crea cursos con títulos de 4 y de 121 caracteres
    Y Crea cursos con títulos de 5 y de 120 caracteres
    Y El admin de otra empresa crea «Trabajos en altura»
    Entonces El repetido responde 409 «Ya existe un curso con ese título.»
    Y Con 4 y 121 responde 422 VALIDACION
    Y Con 5 y 120 se crean
    Y La otra empresa sí puede crearlo
```

### CP-CUR-04 · Portada que no cumple los requisitos

**Actor:** Admin empresa · **Reglas:** RN-CUR-03 · **Prioridad:** Media · **Datos:** GIF · 1279×720 · 5.1 MB · WebP 1600×1200

**Dado** un curso en borrador

**Pasos**

1. Sube una portada GIF
2. Sube un JPG de 1279×720
3. Sube un PNG de 5.1 MB
4. Sube un WebP de 1600×1200 y 2 MB

**Resultado esperado**

- Las tres primeras responden 422 y el curso no cambia de portada
- La cuarta se acepta y queda recortada a 16:9

**Nota:** por tamaño, la API prevé 413 ARCHIVO_GRANDE, pero RN-CUR-03 indica 422 y manda la regla.

```gherkin
  @CP-CUR-04 @media
  Escenario: Portada que no cumple los requisitos
    Dado un curso en borrador
    Cuando Sube una portada GIF
    Y Sube un JPG de 1279×720
    Y Sube un PNG de 5.1 MB
    Y Sube un WebP de 1600×1200 y 2 MB
    Entonces Las tres primeras responden 422 y el curso no cambia de portada
    Y La cuarta se acepta y queda recortada a 16:9
```

### CP-CUR-05 · Curso publicado con matrículas activas

**Actor:** Admin empresa · **Reglas:** RN-CUR-04 · **Prioridad:** Alta

**Dado** un curso publicado con 2 matrículas en curso

**Pasos**

1. Intenta eliminarlo
2. Lo archiva
3. Intenta matricular a otro trabajador
4. Un trabajador ya matriculado continúa sus lecciones

**Resultado esperado**

- Eliminar responde 409 y el curso se conserva
- Archivar lo deja en estado archivado
- La matrícula nueva se rechaza con 409
- Las 2 matrículas siguen activas y guardan avance

**Nota:** eliminar es DELETE /cursos/{id}, que con matrículas activas responde 409 CONFLICTO «El curso tiene matrículas activas. Archívalo en lugar de eliminarlo.» (decisión #157).

```gherkin
  @CP-CUR-05 @alta
  Escenario: Curso publicado con matrículas activas
    Dado un curso publicado con 2 matrículas en curso
    Cuando Intenta eliminarlo
    Y Lo archiva
    Y Intenta matricular a otro trabajador
    Y Un trabajador ya matriculado continúa sus lecciones
    Entonces Eliminar responde 409 y el curso se conserva
    Y Archivar lo deja en estado archivado
    Y La matrícula nueva se rechaza con 409
    Y Las 2 matrículas siguen activas y guardan avance
```

### CP-CUR-06 · Nueva versión conserva el avance

**Actor:** Admin empresa y trabajador · **Reglas:** RN-CUR-05 · **Prioridad:** Alta · **Datos:** versión 1 → 2

**Dado** un curso publicado en versión 1 con 10 lecciones y un trabajador en_curso con las lecciones 1 a 4 completadas (40 %)

**Pasos**

1. El admin cambia el contenido de la lección 4 y publica el cambio
2. El trabajador abre el curso

**Resultado esperado**

- curso.version y matricula.version_curso pasan a 2
- Las lecciones 1 a 3 siguen completadas
- La lección 4 queda pendiente
- avance_pct se recalcula a 30

**Nota:** el cambio se detecta con leccion.hash_contenido (#23). Quien ya completó o aprobó está en CP-CUR-10. «Publica el cambio» es guardar la lección: cada guardado que cambia el contenido crea la versión (decisión #158).

```gherkin
  @CP-CUR-06 @alta
  Escenario: Nueva versión conserva el avance
    Dado un curso publicado en versión 1 con 10 lecciones y un trabajador en_curso con las lecciones 1 a 4 completadas (40 %)
    Cuando El admin cambia el contenido de la lección 4 y publica el cambio
    Y El trabajador abre el curso
    Entonces curso.version y matricula.version_curso pasan a 2
    Y Las lecciones 1 a 3 siguen completadas
    Y La lección 4 queda pendiente
    Y avance_pct se recalcula a 30
```

### CP-CUR-07 · Video en HLS para conexión lenta

**Actor:** Sistema · **Reglas:** RN-CUR-07 · **Prioridad:** Alta · **Datos:** MP4 1080p

**Dado** un admin confirmó la subida de un MP4 de 1080p en una lección

**Pasos**

1. Termina el proceso de transcodificación
2. Un trabajador matriculado llama a GET /v1/lecciones/{id}/reproducir
3. Reproduce con la red limitada a 3G

**Resultado esperado**

- Existen las versiones HLS de 360p y 720p
- La respuesta trae la URL firmada de la lista HLS
- El reproductor usa 360p con la red lenta

**Nota:** HLS queda para la migración a AWS (#98), con MediaConvert, S3 y CloudFront; hasta entonces se reproduce el MP4 original con la implementación de prueba de la interfaz Transcodificador y este caso queda pendiente de #98 (decisión de #161).

```gherkin
  @CP-CUR-07 @alta
  Escenario: Video en HLS para conexión lenta
    Dado un admin confirmó la subida de un MP4 de 1080p en una lección
    Cuando Termina el proceso de transcodificación
    Y Un trabajador matriculado llama a GET /v1/lecciones/{id}/reproducir
    Y Reproduce con la red limitada a 3G
    Entonces Existen las versiones HLS de 360p y 720p
    Y La respuesta trae la URL firmada de la lista HLS
    Y El reproductor usa 360p con la red lenta
```

### CP-CUR-08 · Código del curso

**Actor:** Admin empresa · **Reglas:** RN-CER-03, RN-CUR-08 · **Prioridad:** Alta · **Datos:** «S» · «SEGURID» · «SST» · «AND1»

**Dado** el catálogo general con el curso SST y Empresa Andina con el curso propio AND1

**Pasos**

1. Crea cursos con los códigos «S» y «SEGURID»
2. Crea un curso con el código «SST» y otro con «AND1»
3. Crea un curso con el código «AND2», lo cambia a «AND3» en borrador y lo publica
4. Intenta cambiar el código del curso publicado

**Resultado esperado**

- «S» y «SEGURID» responden 422 VALIDACION
- «SST» y «AND1» responden 409 CONFLICTO
- En borrador el código se puede cambiar
- Publicado, el código no cambia

**Nota:** decisión #15: de 2 a 6 caracteres A-Z0-9. Los códigos HTTP salen de «Códigos de error» de la API.

```gherkin
  @CP-CUR-08 @alta
  Escenario: Código del curso
    Dado el catálogo general con el curso SST y Empresa Andina con el curso propio AND1
    Cuando Crea cursos con los códigos «S» y «SEGURID»
    Y Crea un curso con el código «SST» y otro con «AND1»
    Y Crea un curso con el código «AND2», lo cambia a «AND3» en borrador y lo publica
    Y Intenta cambiar el código del curso publicado
    Entonces «S» y «SEGURID» responden 422 VALIDACION
    Y «SST» y «AND1» responden 409 CONFLICTO
    Y En borrador el código se puede cambiar
    Y Publicado, el código no cambia
```

### CP-CUR-09 · Lecciones de texto, de enlace y materiales

**Actor:** Admin empresa · **Reglas:** RN-PRO-02, RN-CUR-09 · **Prioridad:** Alta · **Datos:** 50,000 caracteres · http:// · https://

**Dado** el editor de un curso en borrador

**Pasos**

1. Guarda una lección de texto con un script incrustado
2. Guarda una lección de texto de 50,001 caracteres
3. Guarda una lección de enlace con una dirección http:// y otra con https://
4. Adjunta un PDF como material a una lección de video

**Resultado esperado**

- El texto se guarda sin el script
- La de 50,001 caracteres responde 422
- La de http:// responde 422 y la de https:// se guarda
- El PDF aparece en «Materiales» del reproductor y no cambia el avance

**Nota:** decisión #17. El 422 sale de «Códigos de error» de la API.

```gherkin
  @CP-CUR-09 @alta
  Escenario: Lecciones de texto, de enlace y materiales
    Dado el editor de un curso en borrador
    Cuando Guarda una lección de texto con un script incrustado
    Y Guarda una lección de texto de 50,001 caracteres
    Y Guarda una lección de enlace con una dirección http:// y otra con https://
    Y Adjunta un PDF como material a una lección de video
    Entonces El texto se guarda sin el script
    Y La de 50,001 caracteres responde 422
    Y La de http:// responde 422 y la de https:// se guarda
    Y El PDF aparece en «Materiales» del reproductor y no cambia el avance
```

### CP-CUR-10 · Una nueva versión no afecta a quien ya terminó

**Actor:** Admin empresa · **Reglas:** RN-CUR-05 · **Prioridad:** Alta

**Dado** un curso en versión 1 con una matrícula completado, una aprobado y una desaprobado

**Pasos**

1. Cambia una lección, agrega otra y publica la versión 2

**Resultado esperado**

- Las 3 matrículas conservan su estado, su avance y la versión 1
- La completada puede rendir su evaluación
- El certificado del aprobado no cambia

**Nota:** decisión #23.

```gherkin
  @CP-CUR-10 @alta
  Escenario: Una nueva versión no afecta a quien ya terminó
    Dado un curso en versión 1 con una matrícula completado, una aprobado y una desaprobado
    Cuando Cambia una lección, agrega otra y publica la versión 2
    Entonces Las 3 matrículas conservan su estado, su avance y la versión 1
    Y La completada puede rendir su evaluación
    Y El certificado del aprobado no cambia
```

### CP-CUR-11 · Catálogo con búsqueda y filtros

**Actor:** Trabajador · **Reglas:** RN-PRO-10, RN-SEG-08 · **Prioridad:** Media

**Dado** el catálogo general publicado (SST, EPP, ALT, LOTO, INC y RCP) y el curso propio publicado AND1 de Empresa Andina; Norma tiene SST en_curso

**Pasos**

1. Busca «ALTURA»
2. Busca «prevencion»
3. Filtra por la categoría de ALT
4. Quita los filtros

**Resultado esperado**

- «ALTURA» devuelve «Trabajos en altura»
- «prevencion» devuelve «Prevención y control de incendios»
- El filtro muestra solo los cursos de esa categoría
- Sin filtros ve los 7 cursos
- SST muestra «Continuar» y no «Inscribirme»
- Los cursos no obligatorios sin matrícula muestran «Inscribirme»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Supuesto 2 de #163: la búsqueda ignora mayúsculas y tildes, como RN-BAN-05, y busca en el título y el código.

```gherkin
  @CP-CUR-11 @media
  Escenario: Catálogo con búsqueda y filtros
    Dado el catálogo general publicado (SST, EPP, ALT, LOTO, INC y RCP) y el curso propio publicado AND1 de Empresa Andina
    Y Norma tiene SST en_curso
    Cuando Busca «ALTURA»
    Y Busca «prevencion»
    Y Filtra por la categoría de ALT
    Y Quita los filtros
    Entonces «ALTURA» devuelve «Trabajos en altura»
    Y «prevencion» devuelve «Prevención y control de incendios»
    Y El filtro muestra solo los cursos de esa categoría
    Y Sin filtros ve los 7 cursos
    Y SST muestra «Continuar» y no «Inscribirme»
    Y Los cursos no obligatorios sin matrícula muestran «Inscribirme»
```

### CP-CUR-12 · El catálogo muestra solo lo que el trabajador puede ver

**Actor:** Trabajador · **Reglas:** RN-CUR-04, RN-SEG-08 · **Prioridad:** Alta

**Dado** un curso general publicado, un curso propio de Empresa Andina publicado, uno en borrador, uno archivado en el que Juan tiene una matrícula en_curso, y un curso publicado de otra empresa

**Pasos**

1. Norma abre el catálogo (GET /v1/cursos)
2. Norma pide por id el borrador y el de la otra empresa (GET /v1/cursos/{id})
3. Juan abre el curso archivado desde «Mis cursos»

**Resultado esperado**

- Norma ve solo el curso general y el propio publicados
- Las dos consultas por id responden 404 NO_ENCONTRADO
- Juan abre el curso archivado y sigue con sus lecciones (RN-CUR-04)

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Visibilidad del catálogo y del archivado según #168.

```gherkin
  @CP-CUR-12 @alta
  Escenario: El catálogo muestra solo lo que el trabajador puede ver
    Dado un curso general publicado, un curso propio de Empresa Andina publicado, uno en borrador, uno archivado en el que Juan tiene una matrícula en_curso, y un curso publicado de otra empresa
    Cuando Norma abre el catálogo (GET /v1/cursos)
    Y Norma pide por id el borrador y el de la otra empresa (GET /v1/cursos/{id})
    Y Juan abre el curso archivado desde «Mis cursos»
    Entonces Norma ve solo el curso general y el propio publicados
    Y Las dos consultas por id responden 404 NO_ENCONTRADO
    Y Juan abre el curso archivado y sigue con sus lecciones (RN-CUR-04)
```

### CP-CUR-13 · Detalle del curso

**Actor:** Trabajador · **Reglas:** RN-PRO-03, RN-PRO-09 · **Prioridad:** Media

**Dado** Norma matriculada en SST, con 3 módulos y 10 lecciones, las lecciones 1 a 4 completadas, 2 reseñas publicadas de 4 y 5 estrellas y 1 reseña oculta

**Pasos**

1. Abre el detalle del curso (GET /v1/cursos/{id})
2. Pulsa «Continuar curso»

**Resultado esperado**

- Ve la portada, la descripción, la duración y los 3 módulos con sus lecciones en orden
- Las lecciones 1 a 4 tienen ✓
- Ve las 2 reseñas publicadas con nombre, cargo y estrellas, y el promedio 4.5
- No ve la reseña oculta
- «Continuar curso» abre la lección 5

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Supuesto 3 de #163: «Continuar curso» abre la primera lección no completada, en el orden del temario (#174).

```gherkin
  @CP-CUR-13 @media
  Escenario: Detalle del curso
    Dado Norma matriculada en SST, con 3 módulos y 10 lecciones, las lecciones 1 a 4 completadas, 2 reseñas publicadas de 4 y 5 estrellas y 1 reseña oculta
    Cuando Abre el detalle del curso (GET /v1/cursos/{id})
    Y Pulsa «Continuar curso»
    Entonces Ve la portada, la descripción, la duración y los 3 módulos con sus lecciones en orden
    Y Las lecciones 1 a 4 tienen ✓
    Y Ve las 2 reseñas publicadas con nombre, cargo y estrellas, y el promedio 4.5
    Y No ve la reseña oculta
    Y «Continuar curso» abre la lección 5
```

### CP-CUR-14 · Paquete SCORM inválido o demasiado grande

**Actor:** Admin empresa · **Reglas:** RN-CUR-06, RN-CUR-10 · **Prioridad:** Media

**Dado** el editor de una lección SCORM en un curso en borrador

**Pasos**

1. Sube un ZIP de 510 MB
2. Sube un ZIP sin imsmanifest.xml
3. Sube un paquete xAPI (tincan.xml, sin imsmanifest.xml)
4. Sube un ZIP SCORM 1.2 válido de 20 MB

**Resultado esperado**

- El de 510 MB se rechaza con «El archivo supera el máximo de 500 MB.»
- El ZIP sin manifiesto y el xAPI quedan en estado error, con el motivo visible en el editor, y no se pueden usar en la lección
- El SCORM 1.2 queda listo, con su versión y su punto de entrada

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Límites del ZIP SCORM de #171.

```gherkin
  @CP-CUR-14 @media
  Escenario: Paquete SCORM inválido o demasiado grande
    Dado el editor de una lección SCORM en un curso en borrador
    Cuando Sube un ZIP de 510 MB
    Y Sube un ZIP sin imsmanifest.xml
    Y Sube un paquete xAPI (tincan.xml, sin imsmanifest.xml)
    Y Sube un ZIP SCORM 1.2 válido de 20 MB
    Entonces El de 510 MB se rechaza con «El archivo supera el máximo de 500 MB.»
    Y El ZIP sin manifiesto y el xAPI quedan en estado error, con el motivo visible en el editor, y no se pueden usar en la lección
    Y El SCORM 1.2 queda listo, con su versión y su punto de entrada
```

### CP-CUR-15 · Un curso del catálogo global llega a todas las empresas

**Actor:** Superadmin, trabajador, admin empresa y admin aseguradora · **Reglas:** RN-PRO-10, RN-SEG-08 · **Prioridad:** Alta · **Datos:** OYL

**Dado** Empresa Andina y otra empresa de FeSeguros

**Pasos**

1. El superadmin crea en Catálogo global el curso «Orden y limpieza» con código OYL, su banco y su evaluación, y lo publica
2. Un trabajador de cada empresa abre el catálogo
3. Un admin de Andina abre la lista de cursos y el banco de OYL

**Resultado esperado**

- Los dos trabajadores ven OYL
- El admin de Andina lo ve solo de lectura y editar su banco responde 403 SIN_PERMISO
- Catálogo global no aparece en el menú del admin de aseguradora

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-139 (#260), puntos 1 y 2; decisiones #21 y #120.

```gherkin
  @CP-CUR-15 @alta
  Escenario: Un curso del catálogo global llega a todas las empresas
    Dado Empresa Andina y otra empresa de FeSeguros
    Cuando El superadmin crea en Catálogo global el curso «Orden y limpieza» con código OYL, su banco y su evaluación, y lo publica
    Y Un trabajador de cada empresa abre el catálogo
    Y Un admin de Andina abre la lista de cursos y el banco de OYL
    Entonces Los dos trabajadores ven OYL
    Y El admin de Andina lo ve solo de lectura y editar su banco responde 403 SIN_PERMISO
    Y Catálogo global no aparece en el menú del admin de aseguradora
```

### CP-CUR-16 · El curso base de la aseguradora no se archiva

**Actor:** Superadmin · **Reglas:** RN-CUR-04 · **Prioridad:** Alta · **Datos:** SST

**Dado** el curso SST, que es el curso base de FeSeguros

**Pasos**

1. El superadmin intenta archivarlo y eliminarlo

**Resultado esperado**

- Responde 409 «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.»
- SST sigue publicado

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-139 (#260), punto 3 (aseguradora.curso_base_id).

```gherkin
  @CP-CUR-16 @alta
  Escenario: El curso base de la aseguradora no se archiva
    Dado el curso SST, que es el curso base de FeSeguros
    Cuando El superadmin intenta archivarlo y eliminarlo
    Entonces Responde 409 «Es el curso base de FeSeguros. Elige otro curso base antes de archivarlo.»
    Y SST sigue publicado
```

### CP-CUR-17 · Lista del catálogo global con su uso

**Actor:** Superadmin · **Reglas:** RN-CUR-05, RN-SEG-08 · **Prioridad:** Media · **Datos:** 6 cursos generales · AND1

**Dado** los 6 cursos generales de la semilla y el curso propio AND1 de Empresa Andina

**Pasos**

1. El superadmin abre Catálogo global
2. Edita el banco de EPP

**Resultado esperado**

- Ve solo los 6 cursos generales con código, título, estado, versión, empresas con matrículas, matriculados y % aprobado
- Al guardar el banco ve «Este cambio aplica a todas las empresas. Quien ya está cursando conserva su versión.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-139 (#260), puntos 2 y 4.

```gherkin
  @CP-CUR-17 @media
  Escenario: Lista del catálogo global con su uso
    Dado los 6 cursos generales de la semilla y el curso propio AND1 de Empresa Andina
    Cuando El superadmin abre Catálogo global
    Y Edita el banco de EPP
    Entonces Ve solo los 6 cursos generales con código, título, estado, versión, empresas con matrículas, matriculados y % aprobado
    Y Al guardar el banco ve «Este cambio aplica a todas las empresas. Quien ya está cursando conserva su versión.»
```

### CP-CUR-18 · Contenido SCORM lista los paquetes de la empresa

**Actor:** Admin empresa · **Reglas:** RN-CUR-10, RN-SEG-08 · **Prioridad:** Media · **Datos:** SCORM 2004 listo · ZIP sin imsmanifest.xml

**Dado** el curso «Trabajos en altura» de Empresa Andina con un paquete SCORM 2004 listo y otro con error, y un curso de otra empresa con un paquete SCORM

**Pasos**

1. La admin de Andina abre «Contenido SCORM»
2. Filtra por el curso «Trabajos en altura»
3. Elige «Abrir en el editor» en el paquete listo

**Resultado esperado**

- Ve solo los paquetes de su empresa, con curso, lección, versión, tamaño, fecha de subida y estado
- El paquete con error muestra «Con error» y su motivo, sin versión
- Pedir los paquetes del curso de la otra empresa responde 404 NO_ENCONTRADO
- El editor del curso se abre en esa lección
- La pantalla no permite subir ni reemplazar paquetes y a 360 px no se desborda

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-49 (#340) a partir de la respuesta de NOVIT del 15/12/2026 a P-161 (#339). GET /gestion/scorm es de solo lectura; subir y reemplazar siguen en el editor (HU-A03). El estado y el motivo son los del procesamiento de T-19 (#184).

```gherkin
  @CP-CUR-18 @media
  Escenario: Contenido SCORM lista los paquetes de la empresa
    Dado el curso «Trabajos en altura» de Empresa Andina con un paquete SCORM 2004 listo y otro con error, y un curso de otra empresa con un paquete SCORM
    Cuando La admin de Andina abre «Contenido SCORM»
    Y Filtra por el curso «Trabajos en altura»
    Y Elige «Abrir en el editor» en el paquete listo
    Entonces Ve solo los paquetes de su empresa, con curso, lección, versión, tamaño, fecha de subida y estado
    Y El paquete con error muestra «Con error» y su motivo, sin versión
    Y Pedir los paquetes del curso de la otra empresa responde 404 NO_ENCONTRADO
    Y El editor del curso se abre en esa lección
    Y La pantalla no permite subir ni reemplazar paquetes y a 360 px no se desborda
```

### CP-CUR-19 · La ficha del curso se guarda en el editor y se muestra solo con dato

**Actor:** Admin empresa y trabajador · **Reglas:** RN-CUR-11, RN-SEG-08 · **Prioridad:** Media · **Datos:** 9 puntos · habilidad de 41 caracteres

**Dado** el curso publicado «Trabajos en altura» de Empresa Andina, con un trabajador matriculado, y «Espacios confinados», un curso sin ficha en el que también está matriculado

**Pasos**

1. La admin de Andina guarda en «Ficha del curso» el instructor «Ing. Lucía Paredes», su cargo, 2 puntos de «Lo que aprenderás» y 2 habilidades
2. Intenta guardar 9 puntos en «Lo que aprenderás» y una habilidad de 41 caracteres
3. Sube el video de presentación del curso
4. El trabajador abre el detalle de «Trabajos en altura» y pulsa «Ver presentación»
5. Abre el detalle de «Espacios confinados»

**Resultado esperado**

- La ficha se guarda y el curso sigue en la misma versión
- Los 9 puntos responden «Escribe hasta 8 puntos en «Lo que aprenderás».» y la habilidad larga «Cada habilidad admite hasta 40 caracteres.»
- El detalle muestra al instructor con sus iniciales y su cargo, «Lo que aprenderás» y «Habilidades que ganarás»
- El video de presentación se pide solo al pulsar «Ver presentación»
- «Espacios confinados» no muestra instructor, «Lo que aprenderás», habilidades ni video
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-80 (#435) a partir de la decisión de NOVIT del 17/12/2026 en P-178 (#433, punto 2; prototipo `is.curso` e `is.adminEditor`). Los campos son opcionales y no crean versión (decisión #158). El video de presentación usa el MP4 original hasta la migración a AWS (RN-CUR-07, #161). Un video de otra empresa responde 404 y el catálogo general solo lo edita el superadmin (decisión #21): lo cubren las pruebas de integración de la API. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-CUR-19 @media
  Escenario: La ficha del curso se guarda en el editor y se muestra solo con dato
    Dado el curso publicado «Trabajos en altura» de Empresa Andina, con un trabajador matriculado, y «Espacios confinados», un curso sin ficha en el que también está matriculado
    Cuando La admin de Andina guarda en «Ficha del curso» el instructor «Ing. Lucía Paredes», su cargo, 2 puntos de «Lo que aprenderás» y 2 habilidades
    Y Intenta guardar 9 puntos en «Lo que aprenderás» y una habilidad de 41 caracteres
    Y Sube el video de presentación del curso
    Y El trabajador abre el detalle de «Trabajos en altura» y pulsa «Ver presentación»
    Y Abre el detalle de «Espacios confinados»
    Entonces La ficha se guarda y el curso sigue en la misma versión
    Y Los 9 puntos responden «Escribe hasta 8 puntos en «Lo que aprenderás».» y la habilidad larga «Cada habilidad admite hasta 40 caracteres.»
    Y El detalle muestra al instructor con sus iniciales y su cargo, «Lo que aprenderás» y «Habilidades que ganarás»
    Y El video de presentación se pide solo al pulsar «Ver presentación»
    Y «Espacios confinados» no muestra instructor, «Lo que aprenderás», habilidades ni video
    Y La pantalla funciona en 360 px de ancho
```

### CP-CUR-20 · «Historial de versiones» muestra cada versión del curso con su fecha

**Actor:** Admin empresa · **Reglas:** RN-CUR-05, RN-SEG-08 · **Prioridad:** Media

**Dado** el curso publicado «Trabajos en altura» de Empresa Andina en la versión 1 y la admin de otra empresa

**Pasos**

1. La admin de Andina cambia la ficha del curso
2. Agrega una lección al curso publicado
3. Abre «Historial de versiones» en el editor
4. La admin de la otra empresa pide el historial de ese curso

**Resultado esperado**

- Cambiar la ficha no crea versión
- El historial lista la versión 2 como actual y la versión 1, cada una con su fecha y hora de Lima
- La lista es de solo lectura: no ofrece volver a una versión anterior
- La otra empresa recibe 404 NO_ENCONTRADO
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-80 (#435) a partir de la decisión de NOVIT del 17/12/2026 en P-178 (#433, punto 12). Las fechas salen de registro_auditoria: la versión 1, de la primera publicación; las demás, del registro curso.version que las creó (RN-CUR-05). Si un registro ya se depuró a los 2 años (RN-SEG-12), la versión se lista sin fecha. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-CUR-20 @media
  Escenario: «Historial de versiones» muestra cada versión del curso con su fecha
    Dado el curso publicado «Trabajos en altura» de Empresa Andina en la versión 1 y la admin de otra empresa
    Cuando La admin de Andina cambia la ficha del curso
    Y Agrega una lección al curso publicado
    Y Abre «Historial de versiones» en el editor
    Y La admin de la otra empresa pide el historial de ese curso
    Entonces Cambiar la ficha no crea versión
    Y El historial lista la versión 2 como actual y la versión 1, cada una con su fecha y hora de Lima
    Y La lista es de solo lectura: no ofrece volver a una versión anterior
    Y La otra empresa recibe 404 NO_ENCONTRADO
    Y La pantalla funciona en 360 px de ancho
```

### CP-CUR-21 · El catálogo recomienda los cursos de las rutas del puesto

**Actor:** Trabajador · **Reglas:** RN-RUT-05, RN-SEG-08 · **Prioridad:** Media

**Dado** Norma Quispe con el puesto Soldador de Empresa Andina, una ruta activa asignada a ese puesto con «Primeros auxilios» y «Trabajos en altura», en ese orden, y otra ruta activa asignada a otro puesto con «Riesgo eléctrico»

**Pasos**

1. Norma abre el catálogo
2. Escribe «altura» en la búsqueda del catálogo
3. Borra la búsqueda
4. Un trabajador sin rutas para su puesto abre el catálogo

**Resultado esperado**

- «Recomendados para tu puesto» muestra el puesto, «Primeros auxilios» y «Trabajos en altura», en el orden de la ruta, y no «Riesgo eléctrico»
- El catálogo completo sigue debajo con todos los cursos
- Con la búsqueda los recomendados no se muestran y vuelven al borrarla
- Quien no tiene rutas para su puesto no ve la sección
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-85 (#440) a partir de la decisión de NOVIT del 17/12/2026 en P-178 (#433, punto 8; prototipo `is.catalogo`). Las rutas asignadas a la sede, al área o a la persona, las que no están activas y las de otra empresa no recomiendan: lo cubren las pruebas de integración de la API. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-CUR-21 @media
  Escenario: El catálogo recomienda los cursos de las rutas del puesto
    Dado Norma Quispe con el puesto Soldador de Empresa Andina, una ruta activa asignada a ese puesto con «Primeros auxilios» y «Trabajos en altura», en ese orden, y otra ruta activa asignada a otro puesto con «Riesgo eléctrico»
    Cuando Norma abre el catálogo
    Y Escribe «altura» en la búsqueda del catálogo
    Y Borra la búsqueda
    Y Un trabajador sin rutas para su puesto abre el catálogo
    Entonces «Recomendados para tu puesto» muestra el puesto, «Primeros auxilios» y «Trabajos en altura», en el orden de la ruta, y no «Riesgo eléctrico»
    Y El catálogo completo sigue debajo con todos los cursos
    Y Con la búsqueda los recomendados no se muestran y vuelven al borrarla
    Y Quien no tiene rutas para su puesto no ve la sección
    Y La pantalla funciona en 360 px de ancho
```

### CP-CUR-22 · El buscador de la cabecera lleva al catálogo

**Actor:** Trabajador · **Reglas:** RN-PRO-10, RN-SEG-08 · **Prioridad:** Media

**Dado** Norma Quispe en Inicio y los cursos publicados «Trabajos en altura» y «Primeros auxilios» de Empresa Andina

**Pasos**

1. Busca «altura» en el buscador de la cabecera
2. Con el catálogo abierto, busca «auxilios» en la cabecera
3. En un celular de 360 px abre el buscador con la lupa y busca «altura»

**Resultado esperado**

- Se abre el catálogo con «altura» en la búsqueda y solo los cursos que coinciden
- La segunda búsqueda reemplaza la primera
- En 360 px el buscador se abre en su propia fila, sin desbordar la pantalla
- El admin de empresa no ve este buscador

**Nota:** Lo redactó PAX en T-85 (#440) a partir de la decisión de NOVIT del 17/12/2026 en P-178 (#433, punto 9). Busca solo cursos, no personas como el prototipo, con el parámetro q de GET /cursos. Sin conexión el buscador no se muestra. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-CUR-22 @media
  Escenario: El buscador de la cabecera lleva al catálogo
    Dado Norma Quispe en Inicio y los cursos publicados «Trabajos en altura» y «Primeros auxilios» de Empresa Andina
    Cuando Busca «altura» en el buscador de la cabecera
    Y Con el catálogo abierto, busca «auxilios» en la cabecera
    Y En un celular de 360 px abre el buscador con la lupa y busca «altura»
    Entonces Se abre el catálogo con «altura» en la búsqueda y solo los cursos que coinciden
    Y La segunda búsqueda reemplaza la primera
    Y En 360 px el buscador se abre en su propia fila, sin desbordar la pantalla
    Y El admin de empresa no ve este buscador
```

### CP-RUT-01 · Cantidad de cursos de una ruta

**Actor:** Admin empresa · **Reglas:** RN-RUT-01 · **Prioridad:** Media · **Datos:** 0 · 1 · 30 · 31

**Dado** el editor de rutas

**Pasos**

1. Guarda una ruta sin cursos
2. Guarda una ruta con 31 cursos
3. Guarda una ruta con el curso SST dos veces
4. Guarda una ruta con 1 curso y otra con 30

**Resultado esperado**

- Las tres primeras responden 422 y no se guardan
- Las dos últimas se guardan

**Nota:** Mensajes de P-143 (#276), 422 VALIDACION en cursos: «Agrega al menos un curso a la ruta.», «Una ruta tiene como máximo 30 cursos.» y «Un curso no puede repetirse en la ruta.».

```gherkin
  @CP-RUT-01 @media
  Escenario: Cantidad de cursos de una ruta
    Dado el editor de rutas
    Cuando Guarda una ruta sin cursos
    Y Guarda una ruta con 31 cursos
    Y Guarda una ruta con el curso SST dos veces
    Y Guarda una ruta con 1 curso y otra con 30
    Entonces Las tres primeras responden 422 y no se guardan
    Y Las dos últimas se guardan
```

### CP-RUT-02 · Asignar una ruta a un puesto matricula a su gente

**Actor:** Admin empresa · **Reglas:** RN-RUT-02 · **Prioridad:** Crítica · **Datos:** puesto Electricista

**Dado** el puesto Electricista con 3 trabajadores activos y 1 inactivo, y una ruta activa con 2 cursos que ninguno ha llevado

**Pasos**

1. Asigna la ruta al puesto Electricista
2. Termina el proceso en cola

**Resultado esperado**

- Los 3 activos quedan matriculados en los 2 cursos, con origen ruta
- El inactivo no se matricula

**Nota:** quiénes se matriculan y cuándo, P-110 (#209). Área, sede y persona en CP-RUT-05.

```gherkin
  @CP-RUT-02 @crítica
  Escenario: Asignar una ruta a un puesto matricula a su gente
    Dado el puesto Electricista con 3 trabajadores activos y 1 inactivo, y una ruta activa con 2 cursos que ninguno ha llevado
    Cuando Asigna la ruta al puesto Electricista
    Y Termina el proceso en cola
    Entonces Los 3 activos quedan matriculados en los 2 cursos, con origen ruta
    Y El inactivo no se matricula
```

### CP-RUT-03 · Quien llega después al puesto también se matricula

**Actor:** Admin empresa · **Reglas:** RN-RUT-02 · **Prioridad:** Alta

**Dado** la ruta ya asignada al puesto Electricista

**Pasos**

1. Cambia a un trabajador activo del puesto Soldador a Electricista
2. Crea un trabajador nuevo con el puesto Electricista y este activa su cuenta

**Resultado esperado**

- El evento usuario.puesto_cambiado matricula al primero en los cursos de la ruta
- El segundo también queda matriculado

**Nota:** P-110 (#209): también al crear el usuario o cambiarle el puesto, el área o la sede.

```gherkin
  @CP-RUT-03 @alta
  Escenario: Quien llega después al puesto también se matricula
    Dado la ruta ya asignada al puesto Electricista
    Cuando Cambia a un trabajador activo del puesto Soldador a Electricista
    Y Crea un trabajador nuevo con el puesto Electricista y este activa su cuenta
    Entonces El evento usuario.puesto_cambiado matricula al primero en los cursos de la ruta
    Y El segundo también queda matriculado
```

### CP-RUT-04 · Curso bloqueado por prerrequisito

**Actor:** Trabajador · **Reglas:** RN-RUT-04 · **Prioridad:** Alta · **Datos:** SST → ALT

**Dado** una ruta donde ALT exige aprobar SST, y un trabajador que no aprobó SST

**Pasos**

1. Abre Mis cursos
2. Intenta abrir ALT por enlace directo
3. Aprueba SST y vuelve a abrir ALT

**Resultado esperado**

- ALT aparece con candado y un texto con el formato «Primero aprueba X», donde X es el curso SST
- El acceso directo responde 409
- Después de aprobar SST, ALT se abre

**Nota:** por la decisión de #3 se prueba en la etapa 3, aunque HU-T03 sea de la etapa 1. A quién se aplica y qué bloquea, P-109 (#208); la validación al guardar está en CP-RUT-08.

```gherkin
  @CP-RUT-04 @alta
  Escenario: Curso bloqueado por prerrequisito
    Dado una ruta donde ALT exige aprobar SST, y un trabajador que no aprobó SST
    Cuando Abre Mis cursos
    Y Intenta abrir ALT por enlace directo
    Y Aprueba SST y vuelve a abrir ALT
    Entonces ALT aparece con candado y un texto con el formato «Primero aprueba X», donde X es el curso SST
    Y El acceso directo responde 409
    Y Después de aprobar SST, ALT se abre
```

### CP-RUT-05 · Asignar una ruta a un área, una sede y una persona

**Actor:** Admin empresa · **Reglas:** RN-RUT-02, RN-PRO-01 · **Prioridad:** Alta

**Dado** la ruta activa «Inducción operativa» con SST y ALT, y ninguna asignación

**Pasos**

1. María asigna la ruta al área Mantenimiento, a la sede Unidad Minera Sur y a Juan Quispe
2. Termina el proceso en cola

**Resultado esperado**

- Quedan matriculados en SST y ALT, con origen ruta, los trabajadores no inactivos de esa área, de esa sede y Juan
- Quien coincide con dos asignaciones tiene una sola matrícula por curso
- Los inactivos no se matriculan

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Quiénes se matriculan, P-110 (#209).

```gherkin
  @CP-RUT-05 @alta
  Escenario: Asignar una ruta a un área, una sede y una persona
    Dado la ruta activa «Inducción operativa» con SST y ALT, y ninguna asignación
    Cuando María asigna la ruta al área Mantenimiento, a la sede Unidad Minera Sur y a Juan Quispe
    Y Termina el proceso en cola
    Entonces Quedan matriculados en SST y ALT, con origen ruta, los trabajadores no inactivos de esa área, de esa sede y Juan
    Y Quien coincide con dos asignaciones tiene una sola matrícula por curso
    Y Los inactivos no se matriculan
```

### CP-RUT-06 · La ruta no matricula en un curso aprobado y vigente

**Actor:** Sistema · **Reglas:** RN-RUT-02, RN-RUT-03 · **Prioridad:** Alta

**Dado** un Electricista con SST aprobado y certificado vigente, y otro con SST vencido

**Pasos**

1. Se asigna al puesto Electricista una ruta activa con SST y ALT

**Resultado esperado**

- El primero queda matriculado solo en ALT
- El segundo queda matriculado en SST y en ALT
- La respuesta de la asignación informa cuántas matrículas creó y cuántas omitió, con el motivo

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-143 (#276): POST /rutas/{id}/asignaciones responde 201 con proceso: "en_cola"; el resultado (matriculas_creadas y las omitidas con su motivo) se lee en GET /rutas/{id}/asignaciones al terminar la cola.

```gherkin
  @CP-RUT-06 @alta
  Escenario: La ruta no matricula en un curso aprobado y vigente
    Dado un Electricista con SST aprobado y certificado vigente, y otro con SST vencido
    Cuando Se asigna al puesto Electricista una ruta activa con SST y ALT
    Entonces El primero queda matriculado solo en ALT
    Y El segundo queda matriculado en SST y en ALT
    Y La respuesta de la asignación informa cuántas matrículas creó y cuántas omitió, con el motivo
```

### CP-RUT-07 · El plazo de la asignación fija la fecha límite

**Actor:** Admin empresa · **Reglas:** RN-RUT-02 · **Prioridad:** Media

**Dado** la ruta «Inducción operativa» activa

**Pasos**

1. María la asigna al puesto Soldador con plazo de 30 días el 05/01/2027

**Resultado esperado**

- Las matrículas creadas ese día tienen fecha límite 04/02/2027
- Una asignación sin plazo crea matrículas sin fecha límite

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Fecha límite de P-110 (#209). El día de creación se cuenta en hora de Lima (P-143, #276).

```gherkin
  @CP-RUT-07 @media
  Escenario: El plazo de la asignación fija la fecha límite
    Dado la ruta «Inducción operativa» activa
    Cuando María la asigna al puesto Soldador con plazo de 30 días el 05/01/2027
    Entonces Las matrículas creadas ese día tienen fecha límite 04/02/2027
    Y Una asignación sin plazo crea matrículas sin fecha límite
```

### CP-RUT-08 · El prerrequisito debe ser un curso anterior de la misma ruta

**Actor:** Admin empresa · **Reglas:** RN-RUT-04 · **Prioridad:** Alta

**Dado** el editor de una ruta con SST (orden 1) y ALT (orden 2)

**Pasos**

1. Guarda SST con prerrequisito ALT
2. Guarda ALT con prerrequisito LOTO, que no está en la ruta
3. Guarda ALT con prerrequisito SST

**Resultado esperado**

- Las dos primeras responden 422 «El prerrequisito debe ser un curso anterior de la ruta.»
- La tercera se guarda

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Validación del prerrequisito, P-109 (#208).

```gherkin
  @CP-RUT-08 @alta
  Escenario: El prerrequisito debe ser un curso anterior de la misma ruta
    Dado el editor de una ruta con SST (orden 1) y ALT (orden 2)
    Cuando Guarda SST con prerrequisito ALT
    Y Guarda ALT con prerrequisito LOTO, que no está en la ruta
    Y Guarda ALT con prerrequisito SST
    Entonces Las dos primeras responden 422 «El prerrequisito debe ser un curso anterior de la ruta.»
    Y La tercera se guarda
```

### CP-RUT-09 · Archivar una ruta o quitar una asignación no cierra matrículas

**Actor:** Admin empresa · **Reglas:** RN-RUT-02 · **Prioridad:** Media

**Dado** la ruta asignada al puesto Electricista, con 3 matrículas en curso

**Pasos**

1. María quita la asignación del puesto
2. Llega un Electricista nuevo
3. María archiva la ruta e intenta asignarla de nuevo

**Resultado esperado**

- Las 3 matrículas siguen en curso
- El Electricista nuevo no se matricula por esa ruta
- Asignar la ruta archivada responde 409 «Activa la ruta antes de asignarla.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Archivar y quitar una asignación, P-111 (#210).

```gherkin
  @CP-RUT-09 @media
  Escenario: Archivar una ruta o quitar una asignación no cierra matrículas
    Dado la ruta asignada al puesto Electricista, con 3 matrículas en curso
    Cuando María quita la asignación del puesto
    Y Llega un Electricista nuevo
    Y María archiva la ruta e intenta asignarla de nuevo
    Entonces Las 3 matrículas siguen en curso
    Y El Electricista nuevo no se matricula por esa ruta
    Y Asignar la ruta archivada responde 409 «Activa la ruta antes de asignarla.»
```

### CP-RUT-10 · Pre-matriculados e invitados del puesto también se matriculan

**Actor:** Sistema · **Reglas:** RN-RUT-02, RN-ACT-01 · **Prioridad:** Alta

**Dado** el puesto Electricista con 1 trabajador activo, 1 pre_matriculado de Emifast y 1 invitado

**Pasos**

1. Se le asigna una ruta activa con 2 cursos

**Resultado esperado**

- Los 3 quedan matriculados en los 2 cursos al terminar la cola, sin esperar a que se activen

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-110 (#209).

```gherkin
  @CP-RUT-10 @alta
  Escenario: Pre-matriculados e invitados del puesto también se matriculan
    Dado el puesto Electricista con 1 trabajador activo, 1 pre_matriculado de Emifast y 1 invitado
    Cuando Se le asigna una ruta activa con 2 cursos
    Entonces Los 3 quedan matriculados en los 2 cursos al terminar la cola, sin esperar a que se activen
```

### CP-RUT-11 · Las rutas de otra empresa no se ven ni se asignan

**Actor:** Admin empresa, supervisor y trabajador · **Reglas:** RN-SEG-08 · **Prioridad:** Alta

**Dado** una ruta de otra empresa

**Pasos**

1. María pide GET /v1/rutas, la abre por su id y la asigna a un puesto de Andina
2. Un supervisor y un trabajador de Andina llaman a POST /v1/rutas

**Resultado esperado**

- La lista no la trae y las llamadas por id responden 404 NO_ENCONTRADO
- El supervisor y el trabajador reciben 403 SIN_PERMISO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-RUT-11 @alta
  Escenario: Las rutas de otra empresa no se ven ni se asignan
    Dado una ruta de otra empresa
    Cuando María pide GET /v1/rutas, la abre por su id y la asigna a un puesto de Andina
    Y Un supervisor y un trabajador de Andina llaman a POST /v1/rutas
    Entonces La lista no la trae y las llamadas por id responden 404 NO_ENCONTRADO
    Y El supervisor y el trabajador reciben 403 SIN_PERMISO
```

### CP-RUT-12 · Mis rutas con cursos en orden y avance

**Actor:** Trabajador · **Reglas:** RN-RUT-04, RN-SEG-08 · **Prioridad:** Media

**Dado** Juan Quispe con la ruta «Inducción operativa» (SST aprobado y ALT no iniciado, ALT con prerrequisito SST) y una ruta archivada

**Pasos**

1. Abre «Mis rutas» en un celular de 360 px

**Resultado esperado**

- Ve solo «Inducción operativa», con avance 50 % y los cursos en orden: SST «Aprobado» y ALT «No iniciado», sin candado
- No ve la ruta archivada
- GET /v1/me/rutas no trae rutas de otros trabajadores

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-109 (#208) y P-111 (#210). P-147 (#293): el avance cuenta los cursos en «Aprobado» o «Por vencer» ÷ cursos de la ruta, entero; un «Vencido» no cuenta hasta recertificarlo. Un curso sin matrícula visible se muestra «No iniciado», sin fecha límite; un curso eliminado no se muestra ni cuenta en el total.

```gherkin
  @CP-RUT-12 @media
  Escenario: Mis rutas con cursos en orden y avance
    Dado Juan Quispe con la ruta «Inducción operativa» (SST aprobado y ALT no iniciado, ALT con prerrequisito SST) y una ruta archivada
    Cuando Abre «Mis rutas» en un celular de 360 px
    Entonces Ve solo «Inducción operativa», con avance 50 % y los cursos en orden: SST «Aprobado» y ALT «No iniciado», sin candado
    Y No ve la ruta archivada
    Y GET /v1/me/rutas no trae rutas de otros trabajadores
```

### CP-RUT-13 · Mis rutas sin rutas asignadas

**Actor:** Trabajador · **Reglas:**  · **Prioridad:** Media

**Dado** un trabajador sin rutas asignadas

**Pasos**

1. Abre «Mis rutas»

**Resultado esperado**

- Ve el mensaje «Todavía no tienes rutas asignadas.» y el enlace a Mis cursos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-RUT-13 @media
  Escenario: Mis rutas sin rutas asignadas
    Dado un trabajador sin rutas asignadas
    Cuando Abre «Mis rutas»
    Entonces Ve el mensaje «Todavía no tienes rutas asignadas.» y el enlace a Mis cursos
```

### CP-RUT-14 · Avance promedio de cada ruta en la lista del admin

**Actor:** Admin de empresa · **Reglas:** RN-RUT-02, RN-SEG-08 · **Prioridad:** Media

**Dado** María, admin de Empresa Andina, con la ruta activa «Inducción operativa» (SST y ALT) asignada al puesto Electricista: Juan aprobó los dos cursos, Rosa solo SST, Norma está pre-matriculada y Luis está inactivo; y la ruta en borrador «Ruta nueva»

**Pasos**

1. María abre Rutas
2. El certificado de SST de Juan pasa a vencido y María vuelve a abrir Rutas

**Resultado esperado**

- La primera vez, «Inducción operativa» muestra «75 %» en la columna «Avance», el promedio de Juan (100 %) y Rosa (50 %)
- La segunda vez muestra «50 %», el promedio de lo que Juan y Rosa ven en «Mis rutas»
- «Ruta nueva» muestra «—»
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-82 (#437) a partir de P-178 (#433, punto 3), aprobada por NOVIT el 17/12/2026. El avance de cada trabajador es el de P-147 (#293). Quién cuenta como trabajador activo y el «—», según P-181 (#449), aprobada por NOVIT el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-RUT-14 @media
  Escenario: Avance promedio de cada ruta en la lista del admin
    Dado María, admin de Empresa Andina, con la ruta activa «Inducción operativa» (SST y ALT) asignada al puesto Electricista: Juan aprobó los dos cursos, Rosa solo SST, Norma está pre-matriculada y Luis está inactivo; y la ruta en borrador «Ruta nueva»
    Cuando María abre Rutas
    Y El certificado de SST de Juan pasa a vencido y María vuelve a abrir Rutas
    Entonces La primera vez, «Inducción operativa» muestra «75 %» en la columna «Avance», el promedio de Juan (100 %) y Rosa (50 %)
    Y La segunda vez muestra «50 %», el promedio de lo que Juan y Rosa ven en «Mis rutas»
    Y «Ruta nueva» muestra «—»
    Y La pantalla funciona en 360 px de ancho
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

**Nota:** es de HU-T13 (etapa 3): la descarga de lecciones no entra en HU-T05, que solo guarda el avance en el navegador si se corta la señal con la lección abierta (decisión #162).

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

### CP-PRO-07 · Una sola matrícula activa por curso

**Actor:** Admin empresa · **Reglas:** RN-PRO-01 · **Prioridad:** Alta

**Dado** un trabajador con matrícula en curso en SST

**Pasos**

1. Matricula otra vez al trabajador en SST
2. Otro trabajador con su matrícula de SST en estado cerrado es reactivado y se matricula en SST

**Resultado esperado**

- La primera responde 409 y sigue habiendo una sola matrícula
- La segunda crea una matrícula nueva y conserva la cerrada

**Nota:** el estado cerrado viene de #10. El 409 es para el envío de una sola persona; el lote está en CP-PRO-12 (#104). La convivencia con la recertificación está en CP-CER-07 (#25).

```gherkin
  @CP-PRO-07 @alta
  Escenario: Una sola matrícula activa por curso
    Dado un trabajador con matrícula en curso en SST
    Cuando Matricula otra vez al trabajador en SST
    Y Otro trabajador con su matrícula de SST en estado cerrado es reactivado y se matricula en SST
    Entonces La primera responde 409 y sigue habiendo una sola matrícula
    Y La segunda crea una matrícula nueva y conserva la cerrada
```

### CP-PRO-08 · Notas personales: largo y privacidad

**Actor:** Trabajador · **Reglas:** RN-PRO-08 · **Prioridad:** Alta · **Datos:** 1,000 y 1,001 caracteres

**Dado** Norma y Juan matriculados en el mismo curso

**Pasos**

1. Norma guarda una nota de 1,000 caracteres en la lección 1
2. Norma intenta guardar otra de 1,001
3. Juan pide las notas de la lección 1
4. Juan intenta borrar la nota de Norma
5. El admin de la empresa pide las notas de la lección 1

**Resultado esperado**

- La de 1,000 se guarda
- La de 1,001 responde 422
- Juan no ve la nota de Norma
- El borrado responde 404 NO_ENCONTRADO y la nota se conserva
- El admin recibe 403

**Nota:** 404 para un registro fuera de su alcance y 403 para un rol sin acceso a la función (#9).

```gherkin
  @CP-PRO-08 @alta
  Escenario: Notas personales: largo y privacidad
    Dado Norma y Juan matriculados en el mismo curso
    Cuando Norma guarda una nota de 1,000 caracteres en la lección 1
    Y Norma intenta guardar otra de 1,001
    Y Juan pide las notas de la lección 1
    Y Juan intenta borrar la nota de Norma
    Y El admin de la empresa pide las notas de la lección 1
    Entonces La de 1,000 se guarda
    Y La de 1,001 responde 422
    Y Juan no ve la nota de Norma
    Y El borrado responde 404 NO_ENCONTRADO y la nota se conserva
    Y El admin recibe 403
```

### CP-PRO-09 · Completar presentaciones y enlaces

**Actor:** Trabajador · **Reglas:** RN-PRO-02, RN-PRO-04, RN-CUR-09 · **Prioridad:** Media

**Dado** un curso con una lección de presentación, una de enlace y una de video

**Pasos**

1. Avanza la presentación hasta la penúltima diapositiva y luego hasta la última
2. Abre la lección de enlace sin abrir el enlace
3. Abre el enlace y pulsa «Marcar como completada»
4. Abre la lección de video

**Resultado esperado**

- La presentación se completa al mostrar la última diapositiva
- El botón está deshabilitado hasta abrir el enlace
- Al pulsarlo, la lección de enlace queda completada
- La lección de video no muestra ese botón

**Nota:** decisión #18. Las sesiones en vivo no están en esta versión.

```gherkin
  @CP-PRO-09 @media
  Escenario: Completar presentaciones y enlaces
    Dado un curso con una lección de presentación, una de enlace y una de video
    Cuando Avanza la presentación hasta la penúltima diapositiva y luego hasta la última
    Y Abre la lección de enlace sin abrir el enlace
    Y Abre el enlace y pulsa «Marcar como completada»
    Y Abre la lección de video
    Entonces La presentación se completa al mostrar la última diapositiva
    Y El botón está deshabilitado hasta abrir el enlace
    Y Al pulsarlo, la lección de enlace queda completada
    Y La lección de video no muestra ese botón
```

### CP-PRO-10 · Retomar un SCORM y no contar su puntaje

**Actor:** Trabajador · **Reglas:** RN-PRO-02, RN-EVA-08, RN-CUR-10 · **Prioridad:** Alta · **Datos:** SCORM 1.2 y 2004

**Dado** una lección con un paquete SCORM 1.2 y otra con uno 2004

**Pasos**

1. Avanza a la mitad del paquete y cierra
2. Lo abre otra vez
3. Lo termina con un puntaje interno de 100

**Resultado esperado**

- Continúa donde lo dejó
- La lección se completa según cmi.completion_status
- El puntaje queda guardado y no cambia la nota del curso

**Nota:** decisión #19. Se repite con los dos paquetes.

```gherkin
  @CP-PRO-10 @alta
  Escenario: Retomar un SCORM y no contar su puntaje
    Dado una lección con un paquete SCORM 1.2 y otra con uno 2004
    Cuando Avanza a la mitad del paquete y cierra
    Y Lo abre otra vez
    Y Lo termina con un puntaje interno de 100
    Entonces Continúa donde lo dejó
    Y La lección se completa según cmi.completion_status
    Y El puntaje queda guardado y no cambia la nota del curso
```

### CP-PRO-11 · Inscribirse solo en un curso

**Actor:** Trabajador · **Reglas:** RN-PRO-01, RN-RUT-03, RN-PRO-10 · **Prioridad:** Alta

**Dado** un trabajador, un curso general publicado no obligatorio, un curso en borrador y un curso publicado de otra empresa

**Pasos**

1. Se inscribe en el curso general con POST /v1/me/matriculas
2. Se inscribe otra vez en el mismo curso
3. Intenta inscribirse en el borrador y en el de la otra empresa

**Resultado esperado**

- La matrícula se crea en el momento, sin aprobación y con origen autoinscripcion
- La segunda responde 409
- Las dos últimas se rechazan y no crean matrícula

**Nota:** decisión #20. El curso con prerrequisito se prueba en la etapa 3 (#3).

```gherkin
  @CP-PRO-11 @alta
  Escenario: Inscribirse solo en un curso
    Dado un trabajador, un curso general publicado no obligatorio, un curso en borrador y un curso publicado de otra empresa
    Cuando Se inscribe en el curso general con POST /v1/me/matriculas
    Y Se inscribe otra vez en el mismo curso
    Y Intenta inscribirse en el borrador y en el de la otra empresa
    Entonces La matrícula se crea en el momento, sin aprobación y con origen autoinscripcion
    Y La segunda responde 409
    Y Las dos últimas se rechazan y no crean matrícula
```

### CP-PRO-12 · Lote de matrículas con repetidos

**Actor:** Admin empresa · **Reglas:** RN-PRO-01, RN-RUT-03 · **Prioridad:** Alta · **Datos:** 200 trabajadores

**Dado** 200 trabajadores, de los que 1 tiene matrícula en curso en EPP y 1 lo tiene aprobado y vigente

**Pasos**

1. Matricula a los 200 en EPP en un solo envío

**Resultado esperado**

- Se crean 198 matrículas
- La respuesta indica 198 creadas y 2 omitidas, con el nombre y el motivo de cada una
- Los 2 omitidos conservan su matrícula

**Nota:** decisión #104.

```gherkin
  @CP-PRO-12 @alta
  Escenario: Lote de matrículas con repetidos
    Dado 200 trabajadores, de los que 1 tiene matrícula en curso en EPP y 1 lo tiene aprobado y vigente
    Cuando Matricula a los 200 en EPP en un solo envío
    Entonces Se crean 198 matrículas
    Y La respuesta indica 198 creadas y 2 omitidas, con el nombre y el motivo de cada una
    Y Los 2 omitidos conservan su matrícula
```

### CP-PRO-13 · Subtítulos en quechua

**Actor:** Trabajador · **Reglas:**  · **Prioridad:** Baja · **Datos:** idioma qu

**Dado** una lección de video con subtítulos en español y quechua, y otra solo en español

**Pasos**

1. Abre el menú de subtítulos en las dos lecciones

**Resultado esperado**

- La primera ofrece español y quechua
- La segunda ofrece solo español
- Los textos de la pantalla siguen en español

**Nota:** decisión #47.

```gherkin
  @CP-PRO-13 @baja
  Escenario: Subtítulos en quechua
    Dado una lección de video con subtítulos en español y quechua, y otra solo en español
    Cuando Abre el menú de subtítulos en las dos lecciones
    Entonces La primera ofrece español y quechua
    Y La segunda ofrece solo español
    Y Los textos de la pantalla siguen en español
```

### CP-PRO-14 · Inicio del trabajador

**Actor:** Trabajador · **Reglas:** RN-PRO-03, RN-SEG-08 · **Prioridad:** Alta

**Dado** Norma Quispe con SST obligatorio en_curso al 40 % y fecha límite 31/01/2027, EPP obligatorio no_iniciado con fecha límite 15/01/2027, ALT obligatorio aprobado y RCP por autoinscripción en_curso al 20 %, que fue la última lección que abrió; Juan, de la misma empresa, con LOTO obligatorio no_iniciado

**Pasos**

1. Norma ingresa a Inicio
2. Pulsa «Reanudar»

**Resultado esperado**

- Ve «Hola, Norma»
- En «Cursos obligatorios pendientes» ve EPP y luego SST, cada uno con su fecha límite
- No ve ALT, RCP ni el curso LOTO de Juan
- «Continúa donde lo dejaste» muestra RCP y la lección que abrió
- «Reanudar» abre esa lección en el punto donde quedó

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Inicio según #155 y #180; obligatorio según #154.

```gherkin
  @CP-PRO-14 @alta
  Escenario: Inicio del trabajador
    Dado Norma Quispe con SST obligatorio en_curso al 40 % y fecha límite 31/01/2027, EPP obligatorio no_iniciado con fecha límite 15/01/2027, ALT obligatorio aprobado y RCP por autoinscripción en_curso al 20 %, que fue la última lección que abrió
    Y Juan, de la misma empresa, con LOTO obligatorio no_iniciado
    Cuando Norma ingresa a Inicio
    Y Pulsa «Reanudar»
    Entonces Ve «Hola, Norma»
    Y En «Cursos obligatorios pendientes» ve EPP y luego SST, cada uno con su fecha límite
    Y No ve ALT, RCP ni el curso LOTO de Juan
    Y «Continúa donde lo dejaste» muestra RCP y la lección que abrió
    Y «Reanudar» abre esa lección en el punto donde quedó
```

### CP-PRO-15 · Inicio sin pendientes ni cursos en progreso

**Actor:** Trabajador · **Reglas:** RN-PRO-03 · **Prioridad:** Media

**Dado** un trabajador de Empresa Andina sin matrículas

**Pasos**

1. Ingresa a Inicio

**Resultado esperado**

- Ve el saludo con su nombre
- Ve «No tienes cursos obligatorios pendientes.»
- Ve «Aún no empiezas ningún curso.» con el botón «Ver catálogo»
- La pantalla funciona en 360 px de ancho

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Textos de los vacíos de #180.

```gherkin
  @CP-PRO-15 @media
  Escenario: Inicio sin pendientes ni cursos en progreso
    Dado un trabajador de Empresa Andina sin matrículas
    Cuando Ingresa a Inicio
    Entonces Ve el saludo con su nombre
    Y Ve «No tienes cursos obligatorios pendientes.»
    Y Ve «Aún no empiezas ningún curso.» con el botón «Ver catálogo»
    Y La pantalla funciona en 360 px de ancho
```

### CP-INI-01 · Inicio con el próximo evento, las novedades de sus comunidades y sus logros

**Actor:** Trabajador · **Reglas:** RN-COM-05, RN-COM-07, RN-LOG-05, RN-LOG-08 · **Prioridad:** Alta

**Dado** Norma de Empresa Andina, miembro de «Seguridad y Salud» y «Trabajos en altura» con 4 publicaciones, un evento próximo con 20 cupos y 3 inscritos y otro ya pasado, 1,250 puntos y 4 insignias, y una comunidad de Minera del Sur con publicaciones

**Pasos**

1. Ingresa a Inicio
2. Pulsa «Asistiré» en el próximo evento y luego «Cancelar»

**Resultado esperado**

- Ve «Próximo evento» con el evento más cercano que no pasó, su día y hora de Lima, su lugar y «3 de 20 inscritos»
- «Asistiré» la inscribe y muestra «✓ Asistirás» con «4 de 20 inscritos»; «Cancelar» retira su asistencia
- Ve en «Novedades de tus comunidades» las 3 publicaciones más recientes de sus comunidades, con autor, comunidad y enlace a la publicación, sin las de Minera del Sur
- Ve en «Tus logros» «Nivel 4 · Prevencionista», «1,250 puntos · 350 pts para alcanzar el Nivel 5», sus 3 insignias más recientes y «Ver mis logros»
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-73 (#418) a partir de DF §4.2 y la decisión #155 (etapa 4 de Inicio). Cuántas novedades, qué evento y qué insignias siguen la propuesta de P-175 (#425). Sin endpoint nuevo: GET /comunidades, GET /comunidades/{id}/publicaciones, POST y DELETE /publicaciones/{id}/asistencia y GET /me/logros. Los bloques se piden después de lo principal de Inicio (§11, P-173). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-INI-01 @alta
  Escenario: Inicio con el próximo evento, las novedades de sus comunidades y sus logros
    Dado Norma de Empresa Andina, miembro de «Seguridad y Salud» y «Trabajos en altura» con 4 publicaciones, un evento próximo con 20 cupos y 3 inscritos y otro ya pasado, 1,250 puntos y 4 insignias, y una comunidad de Minera del Sur con publicaciones
    Cuando Ingresa a Inicio
    Y Pulsa «Asistiré» en el próximo evento y luego «Cancelar»
    Entonces Ve «Próximo evento» con el evento más cercano que no pasó, su día y hora de Lima, su lugar y «3 de 20 inscritos»
    Y «Asistiré» la inscribe y muestra «✓ Asistirás» con «4 de 20 inscritos»; «Cancelar» retira su asistencia
    Y Ve en «Novedades de tus comunidades» las 3 publicaciones más recientes de sus comunidades, con autor, comunidad y enlace a la publicación, sin las de Minera del Sur
    Y Ve en «Tus logros» «Nivel 4 · Prevencionista», «1,250 puntos · 350 pts para alcanzar el Nivel 5», sus 3 insignias más recientes y «Ver mis logros»
    Y La pantalla funciona en 360 px de ancho
```

### CP-INI-02 · Inicio sin comunidades ni insignias

**Actor:** Trabajador · **Reglas:** RN-LOG-05, RN-LOG-08 · **Prioridad:** Media

**Dado** un trabajador de Empresa Andina sin comunidades, sin puntos ni insignias

**Pasos**

1. Ingresa a Inicio

**Resultado esperado**

- No ve «Próximo evento», porque aparece solo si hay uno
- Ve «Aún no hay novedades en tus comunidades.» con el enlace «Ver comunidades»
- Ve «Nivel 1 · Aprendiz», «0 puntos · 300 pts para alcanzar el Nivel 2» y «Aún no tienes insignias.»
- No ve «avance general» ni «Meta semanal»
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-73 (#418). Textos de los vacíos de P-175 (#425). «avance general» y «Meta semanal» del prototipo no se muestran: dependen de «Mi plan», fuera de alcance (decisión #155). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-INI-02 @media
  Escenario: Inicio sin comunidades ni insignias
    Dado un trabajador de Empresa Andina sin comunidades, sin puntos ni insignias
    Cuando Ingresa a Inicio
    Entonces No ve «Próximo evento», porque aparece solo si hay uno
    Y Ve «Aún no hay novedades en tus comunidades.» con el enlace «Ver comunidades»
    Y Ve «Nivel 1 · Aprendiz», «0 puntos · 300 pts para alcanzar el Nivel 2» y «Aún no tienes insignias.»
    Y No ve «avance general» ni «Meta semanal»
    Y La pantalla funciona en 360 px de ancho
```

### CP-PRO-16 · Mis cursos con avance y estado

**Actor:** Trabajador · **Reglas:** RN-CER-07, RN-PRO-03 · **Prioridad:** Alta

**Dado** Norma con SST en_curso con 3 de 7 lecciones completadas, EPP no_iniciado, ALT aprobado con nota 16.0, LOTO completado sin intentos, INC completado con un intento de 12.0 enviado hace 2 horas y RCP cerrado

**Pasos**

1. Abre «Mis cursos» (GET /v1/me/matriculas)

**Resultado esperado**

- SST aparece «En curso» con avance 43 %
- EPP aparece «No iniciado» con 0 %
- ALT aparece «Aprobado» con nota 16.0
- LOTO aparece «En curso» con 100 %
- INC aparece «Desaprobado» con «Puede volver a rendir el {fecha}»
- RCP no aparece
- Los obligatorios llevan la marca «Obligatorio»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Supuesto 1 de #163: Mis cursos usa los estados visibles de RN-CER-07 (decisión #29) y no muestra las matrículas cerrado.

```gherkin
  @CP-PRO-16 @alta
  Escenario: Mis cursos con avance y estado
    Dado Norma con SST en_curso con 3 de 7 lecciones completadas, EPP no_iniciado, ALT aprobado con nota 16.0, LOTO completado sin intentos, INC completado con un intento de 12.0 enviado hace 2 horas y RCP cerrado
    Cuando Abre «Mis cursos» (GET /v1/me/matriculas)
    Entonces SST aparece «En curso» con avance 43 %
    Y EPP aparece «No iniciado» con 0 %
    Y ALT aparece «Aprobado» con nota 16.0
    Y LOTO aparece «En curso» con 100 %
    Y INC aparece «Desaprobado» con «Puede volver a rendir el {fecha}»
    Y RCP no aparece
    Y Los obligatorios llevan la marca «Obligatorio»
```

### CP-PRO-17 · Reseña sin avance o con comentario largo

**Actor:** Trabajador · **Reglas:** RN-PRO-09 · **Prioridad:** Media

**Dado** Norma con SST en avance 0 % y EPP en avance 30 %, y Juan sin matrícula en EPP

**Pasos**

1. Norma reseña SST con 5 estrellas (PUT /v1/cursos/{id}/resena)
2. Norma reseña EPP con 4 estrellas y un comentario de 601 caracteres
3. Lo repite con un comentario de 600 caracteres
4. Lo repite con 3 estrellas y sin comentario
5. Juan reseña EPP

**Resultado esperado**

- La reseña de SST responde 409 y no se guarda
- La de 601 caracteres responde 422
- La de 600 caracteres se guarda
- La última edita la misma reseña: EPP tiene una sola reseña de Norma, con 3 estrellas
- La de Juan responde 409 y no se guarda

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). Supuesto 4 de #163: quien no tiene matrícula en el curso no puede reseñarlo (409), como la reseña con avance 0 % (#174).

```gherkin
  @CP-PRO-17 @media
  Escenario: Reseña sin avance o con comentario largo
    Dado Norma con SST en avance 0 % y EPP en avance 30 %, y Juan sin matrícula en EPP
    Cuando Norma reseña SST con 5 estrellas (PUT /v1/cursos/{id}/resena)
    Y Norma reseña EPP con 4 estrellas y un comentario de 601 caracteres
    Y Lo repite con un comentario de 600 caracteres
    Y Lo repite con 3 estrellas y sin comentario
    Y Juan reseña EPP
    Entonces La reseña de SST responde 409 y no se guarda
    Y La de 601 caracteres responde 422
    Y La de 600 caracteres se guarda
    Y La última edita la misma reseña: EPP tiene una sola reseña de Norma, con 3 estrellas
    Y La de Juan responde 409 y no se guarda
```

### CP-PRO-18 · El avance guardado no retrocede

**Actor:** Trabajador · **Reglas:** RN-PRO-02, RN-PRO-04, RN-PRO-06 · **Prioridad:** Alta

**Dado** Norma en una lección de video de 10 minutos, en_curso, con el avance guardado en el segundo 300

**Pasos**

1. Mira hasta el segundo 360 y el reproductor guarda cada 10 segundos (PUT /v1/matriculas/{id}/lecciones/{leccionId}/progreso)
2. Llega tarde un guardado anterior con el segundo 120
3. Se repite el último guardado
4. Se corta la conexión, mira hasta el segundo 420 y vuelve la conexión
5. Vuelve al segundo 60, reproduce y cierra la lección
6. Abre otra vez la lección

**Resultado esperado**

- El guardado tardío no baja el avance
- El guardado repetido no cambia nada
- Al volver la conexión el avance llega al segundo 420
- Retroceder no baja el porcentaje visto
- La lección se reanuda en el segundo 420
- El selector de velocidad ofrece de 0.75× a 2× y nada fuera de ese rango

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163). El último valor mayor gana (#178).

```gherkin
  @CP-PRO-18 @alta
  Escenario: El avance guardado no retrocede
    Dado Norma en una lección de video de 10 minutos, en_curso, con el avance guardado en el segundo 300
    Cuando Mira hasta el segundo 360 y el reproductor guarda cada 10 segundos (PUT /v1/matriculas/{id}/lecciones/{leccionId}/progreso)
    Y Llega tarde un guardado anterior con el segundo 120
    Y Se repite el último guardado
    Y Se corta la conexión, mira hasta el segundo 420 y vuelve la conexión
    Y Vuelve al segundo 60, reproduce y cierra la lección
    Y Abre otra vez la lección
    Entonces El guardado tardío no baja el avance
    Y El guardado repetido no cambia nada
    Y Al volver la conexión el avance llega al segundo 420
    Y Retroceder no baja el porcentaje visto
    Y La lección se reanuda en el segundo 420
    Y El selector de velocidad ofrece de 0.75× a 2× y nada fuera de ese rango
```

### CP-PRO-19 · PDF y texto se completan al llegar al final

**Actor:** Trabajador · **Reglas:** RN-PRO-02, RN-PRO-03 · **Prioridad:** Media

**Dado** un curso de 10 lecciones con una lección PDF de 12 páginas y una lección de texto largo

**Pasos**

1. Abre el PDF y llega a la página 11
2. Llega a la página 12
3. Abre la lección de texto y se desplaza hasta el final

**Resultado esperado**

- En la página 11 la lección sigue pendiente
- En la página 12 queda completada y avance_pct sube 10 puntos
- La lección de texto queda completada al llegar al final
- Ninguna de las dos muestra «Marcar como completada»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163).

```gherkin
  @CP-PRO-19 @media
  Escenario: PDF y texto se completan al llegar al final
    Dado un curso de 10 lecciones con una lección PDF de 12 páginas y una lección de texto largo
    Cuando Abre el PDF y llega a la página 11
    Y Llega a la página 12
    Y Abre la lección de texto y se desplaza hasta el final
    Entonces En la página 11 la lección sigue pendiente
    Y En la página 12 queda completada y avance_pct sube 10 puntos
    Y La lección de texto queda completada al llegar al final
    Y Ninguna de las dos muestra «Marcar como completada»
```

### CP-PRO-20 · Solo quien está matriculado abre las lecciones

**Actor:** Trabajador · **Reglas:** RN-SEG-08, RN-PRO-06 · **Prioridad:** Alta

**Dado** Norma matriculada en SST y Juan, de la misma empresa, sin matrícula en SST

**Pasos**

1. Juan pide una lección de SST (GET /v1/lecciones/{id}/reproducir)
2. Juan guarda progreso en la matrícula de Norma
3. Norma pide la misma lección

**Resultado esperado**

- Las dos llamadas de Juan responden 404 NO_ENCONTRADO
- El avance de Norma no cambia
- Norma recibe la URL firmada, que vence a los 15 minutos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#163).

```gherkin
  @CP-PRO-20 @alta
  Escenario: Solo quien está matriculado abre las lecciones
    Dado Norma matriculada en SST y Juan, de la misma empresa, sin matrícula en SST
    Cuando Juan pide una lección de SST (GET /v1/lecciones/{id}/reproducir)
    Y Juan guarda progreso en la matrícula de Norma
    Y Norma pide la misma lección
    Entonces Las dos llamadas de Juan responden 404 NO_ENCONTRADO
    Y El avance de Norma no cambia
    Y Norma recibe la URL firmada, que vence a los 15 minutos
```

### CP-PRO-21 · Instalar la plataforma en el celular

**Actor:** Trabajador · **Reglas:** RN-PRO-07 · **Prioridad:** Media

**Dado** Juan Quispe en Chrome de Android con sesión iniciada

**Pasos**

1. Elige «Instalar» o «Agregar a la pantalla de inicio»

**Resultado esperado**

- Se instala con el nombre y el ícono de la Escuela de Prevención
- Al abrirla sin conexión ve sus cursos descargados y el aviso «Estás sin conexión»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-PRO-21 @media
  Escenario: Instalar la plataforma en el celular
    Dado Juan Quispe en Chrome de Android con sesión iniciada
    Cuando Elige «Instalar» o «Agregar a la pantalla de inicio»
    Entonces Se instala con el nombre y el ícono de la Escuela de Prevención
    Y Al abrirla sin conexión ve sus cursos descargados y el aviso «Estás sin conexión»
```

### CP-PRO-22 · Descargar un curso y estudiar sin conexión

**Actor:** Trabajador · **Reglas:** RN-PRO-07 · **Prioridad:** Media

**Dado** el curso EPP con 5 lecciones: 3 con permite_offline (video, PDF y texto), 1 SCORM y 1 enlace

**Pasos**

1. Juan pulsa «⬇ Descargar para ver offline» en el detalle del curso y ve el tamaño antes de confirmar
2. Corta la conexión y abre las lecciones

**Resultado esperado**

- La tarjeta dice «3 de 5 lecciones disponibles sin conexión»
- Las 3 descargadas se ven sin conexión; el SCORM, el enlace y la evaluación final dicen «Necesitas conexión»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Descarga por curso, P-118 (#217). El botón está en el detalle del curso, no en la tarjeta de Mis cursos (decisión de NOVIT del 20/12/2026, T-90 #466).

```gherkin
  @CP-PRO-22 @media
  Escenario: Descargar un curso y estudiar sin conexión
    Dado el curso EPP con 5 lecciones: 3 con permite_offline (video, PDF y texto), 1 SCORM y 1 enlace
    Cuando Juan pulsa «⬇ Descargar para ver offline» en el detalle del curso y ve el tamaño antes de confirmar
    Y Corta la conexión y abre las lecciones
    Entonces La tarjeta dice «3 de 5 lecciones disponibles sin conexión»
    Y Las 3 descargadas se ven sin conexión; el SCORM, el enlace y la evaluación final dicen «Necesitas conexión»
```

### CP-PRO-23 · La descarga vence

**Actor:** Trabajador · **Reglas:** RN-PRO-07 · **Prioridad:** Media

**Dado** EPP descargado por Juan

**Pasos**

1. Pasan 30 días desde la descarga y abre la app con conexión
2. Descarga SST y su matrícula pasa a cerrado por una baja

**Resultado esperado**

- EPP ya no está disponible sin conexión y se ofrece descargarlo otra vez
- SST se borra del celular

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-118 (#217).

```gherkin
  @CP-PRO-23 @media
  Escenario: La descarga vence
    Dado EPP descargado por Juan
    Cuando Pasan 30 días desde la descarga y abre la app con conexión
    Y Descarga SST y su matrícula pasa a cerrado por una baja
    Entonces EPP ya no está disponible sin conexión y se ofrece descargarlo otra vez
    Y SST se borra del celular
```

### CP-PRO-24 · Cerrar sesión borra las descargas

**Actor:** Trabajador · **Reglas:** RN-PRO-06, RN-PRO-07 · **Prioridad:** Alta

**Dado** Juan con EPP descargado en un celular compartido

**Pasos**

1. Cierra sesión y Rosa inicia sesión en el mismo celular

**Resultado esperado**

- Rosa no ve ni abre las lecciones descargadas por Juan
- El avance pendiente de Juan que no se sincronizó se envía antes de cerrar la sesión o se le avisa que se perderá

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Borrado al cerrar sesión, P-118 (#217).

```gherkin
  @CP-PRO-24 @alta
  Escenario: Cerrar sesión borra las descargas
    Dado Juan con EPP descargado en un celular compartido
    Cuando Cierra sesión y Rosa inicia sesión en el mismo celular
    Entonces Rosa no ve ni abre las lecciones descargadas por Juan
    Y El avance pendiente de Juan que no se sincronizó se envía antes de cerrar la sesión o se le avisa que se perderá
```

### CP-PRO-25 · Descargar los cursos obligatorios en secuencia

**Actor:** Trabajador · **Reglas:** RN-PRO-07, RN-RUT-04 · **Prioridad:** Media

**Dado** Juan Quispe con dos cursos obligatorios con lecciones descargables, uno obligatorio bloqueado por un prerrequisito y uno opcional descargable

**Pasos**

1. Juan pulsa «⬇ Descargar obligatorios» en Mis cursos
2. Confirma la descarga
3. Corta la conexión y abre Mis cursos

**Resultado esperado**

- Antes de descargar ve el tamaño total, el de cada curso y que el bloqueado no se incluye
- Los dos obligatorios se descargan uno por uno y quedan «✓ Disponible sin conexión»; el opcional y el bloqueado no se descargan
- Sin conexión ve los dos cursos descargados
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-85 (#440) a partir de la decisión de NOVIT del 17/12/2026 en P-178 (#433, punto 10; prototipo `is.cursos`). Usa la misma descarga por curso de P-118 (#217). Si un curso falla, la secuencia se detiene y conserva los que ya terminaron: lo cubren las pruebas de la web. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-PRO-25 @media
  Escenario: Descargar los cursos obligatorios en secuencia
    Dado Juan Quispe con dos cursos obligatorios con lecciones descargables, uno obligatorio bloqueado por un prerrequisito y uno opcional descargable
    Cuando Juan pulsa «⬇ Descargar obligatorios» en Mis cursos
    Y Confirma la descarga
    Y Corta la conexión y abre Mis cursos
    Entonces Antes de descargar ve el tamaño total, el de cada curso y que el bloqueado no se incluye
    Y Los dos obligatorios se descargan uno por uno y quedan «✓ Disponible sin conexión»; el opcional y el bloqueado no se descargan
    Y Sin conexión ve los dos cursos descargados
    Y La pantalla funciona en 360 px de ancho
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

### CP-BAN-10 · Un solo banco por curso y empresa

**Actor:** Admin empresa · **Reglas:** RN-BAN-01 · **Prioridad:** Alta

**Dado** Empresa Andina con el curso propio ALT y su banco, y el curso propio LOTO con el suyo

**Pasos**

1. Se intenta crear un segundo banco para ALT en la misma empresa
2. Configura la evaluación final de ALT con el banco de LOTO

**Resultado esperado**

- La base rechaza el segundo banco (conflicto, 409)
- La evaluación no se guarda: responde 409

**Nota:** no hay endpoint para crear bancos (el banco se crea con el curso), así que el primer paso se prueba en la base con su índice único (decisiones #159 y #176). Los bancos de cursos generales están en CP-BAN-14 (#21).

```gherkin
  @CP-BAN-10 @alta
  Escenario: Un solo banco por curso y empresa
    Dado Empresa Andina con el curso propio ALT y su banco, y el curso propio LOTO con el suyo
    Cuando Se intenta crear un segundo banco para ALT en la misma empresa
    Y Configura la evaluación final de ALT con el banco de LOTO
    Entonces La base rechaza el segundo banco (conflicto, 409)
    Y La evaluación no se guarda: responde 409
```

### CP-BAN-11 · Largo de enunciado, alternativas y retroalimentación

**Actor:** Admin empresa · **Reglas:** RN-BAN-02 · **Prioridad:** Media · **Datos:** enunciado 9/10/500/501 · alternativa 0/1/250/251 · retroalimentación 500/501

**Dado** el formulario «+ Nueva pregunta» con los demás datos correctos

**Pasos**

1. Guarda con un enunciado de 9 y luego de 501 caracteres
2. Guarda con una alternativa vacía y luego de 251 caracteres
3. Guarda con una retroalimentación de 501 caracteres
4. Guarda con los límites: enunciado de 10 y de 500, alternativas de 1 y de 250, y retroalimentación de 500

**Resultado esperado**

- Los valores fuera de rango responden 422 y no se guardan
- Los valores límite se guardan

```gherkin
  @CP-BAN-11 @media
  Escenario: Largo de enunciado, alternativas y retroalimentación
    Dado el formulario «+ Nueva pregunta» con los demás datos correctos
    Cuando Guarda con un enunciado de 9 y luego de 501 caracteres
    Y Guarda con una alternativa vacía y luego de 251 caracteres
    Y Guarda con una retroalimentación de 501 caracteres
    Y Guarda con los límites: enunciado de 10 y de 500, alternativas de 1 y de 250, y retroalimentación de 500
    Entonces Los valores fuera de rango responden 422 y no se guardan
    Y Los valores límite se guardan
```

### CP-BAN-12 · Dificultad obligatoria

**Actor:** Admin empresa · **Reglas:** RN-BAN-04 · **Prioridad:** Media · **Datos:** vacía · «extrema»

**Dado** el formulario «+ Nueva pregunta» con los demás datos correctos

**Pasos**

1. Guarda sin elegir dificultad
2. Envía a la API la dificultad «extrema»
3. Guarda con fácil, media y difícil

**Resultado esperado**

- Las dos primeras responden 422 y no se guardan
- Las tres últimas se guardan

```gherkin
  @CP-BAN-12 @media
  Escenario: Dificultad obligatoria
    Dado el formulario «+ Nueva pregunta» con los demás datos correctos
    Cuando Guarda sin elegir dificultad
    Y Envía a la API la dificultad «extrema»
    Y Guarda con fácil, media y difícil
    Entonces Las dos primeras responden 422 y no se guardan
    Y Las tres últimas se guardan
```

### CP-BAN-13 · Cambiar el banco no altera intentos rendidos

**Actor:** Admin empresa · **Reglas:** RN-BAN-06 · **Prioridad:** Crítica · **Datos:** nota 16.0

**Dado** un intento enviado con nota 16.0 que incluyó las preguntas P1 y P2

**Pasos**

1. Edita el enunciado y la respuesta correcta de P1
2. Elimina P2
3. Consulta el intento ya rendido

**Resultado esperado**

- El intento conserva la nota 16.0
- Conserva P1 y P2 con el texto, las alternativas y las correctas que tenían al rendirlo
- Los intentos nuevos usan P1 corregida y no sortean P2

**Nota:** `intento.preguntas_sorteadas` solo guarda «ids y orden». Para cumplir la regla debe guardar también los textos y las correctas.

```gherkin
  @CP-BAN-13 @crítica
  Escenario: Cambiar el banco no altera intentos rendidos
    Dado un intento enviado con nota 16.0 que incluyó las preguntas P1 y P2
    Cuando Edita el enunciado y la respuesta correcta de P1
    Y Elimina P2
    Y Consulta el intento ya rendido
    Entonces El intento conserva la nota 16.0
    Y Conserva P1 y P2 con el texto, las alternativas y las correctas que tenían al rendirlo
    Y Los intentos nuevos usan P1 corregida y no sortean P2
```

### CP-BAN-14 · La empresa no cambia el banco de un curso general

**Actor:** Admin empresa y superadmin · **Reglas:** RN-BAN-01 · **Prioridad:** Alta · **Datos:** SST

**Dado** el curso SST del catálogo general con su banco y su evaluación

**Pasos**

1. El admin de empresa intenta crear, editar y borrar preguntas de ese banco
2. El admin de empresa intenta cambiar su evaluación
3. El superadmin edita una pregunta

**Resultado esperado**

- Los intentos del admin responden 403 SIN_PERMISO y nada cambia
- El admin sigue viendo el curso
- El cambio del superadmin se guarda

**Nota:** decisiones #21 y #9: puede ver el curso, pero no tiene permiso para editar su banco. El 403 se aprobó para el banco; para la evaluación se aplica el mismo criterio de #9.

```gherkin
  @CP-BAN-14 @alta
  Escenario: La empresa no cambia el banco de un curso general
    Dado el curso SST del catálogo general con su banco y su evaluación
    Cuando El admin de empresa intenta crear, editar y borrar preguntas de ese banco
    Y El admin de empresa intenta cambiar su evaluación
    Y El superadmin edita una pregunta
    Entonces Los intentos del admin responden 403 SIN_PERMISO y nada cambia
    Y El admin sigue viendo el curso
    Y El cambio del superadmin se guarda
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

### CP-EVA-09 · Cantidad de preguntas a sortear

**Actor:** Admin empresa · **Reglas:** RN-EVA-01 · **Prioridad:** Alta · **Datos:** 4 · 5 · 50 · 51 · 33 de 32

**Dado** un curso con un banco de 60 preguntas y otro con un banco de 32

**Pasos**

1. En el de 60, configura el sorteo en 4 y luego en 51
2. En el de 60, configura 5 y luego 50
3. En el de 32, configura 33 y luego 32

**Resultado esperado**

- 4, 51 y 33 de 32 responden 422 y no se guardan
- 5, 50 y 32 de 32 se guardan

**Nota:** la regla no fija el texto del mensaje.

```gherkin
  @CP-EVA-09 @alta
  Escenario: Cantidad de preguntas a sortear
    Dado un curso con un banco de 60 preguntas y otro con un banco de 32
    Cuando En el de 60, configura el sorteo en 4 y luego en 51
    Y En el de 60, configura 5 y luego 50
    Y En el de 32, configura 33 y luego 32
    Entonces 4, 51 y 33 de 32 responden 422 y no se guardan
    Y 5, 50 y 32 de 32 se guardan
```

### CP-EVA-10 · Retomar el intento en otro dispositivo

**Actor:** Trabajador · **Reglas:** RN-EVA-07 · **Prioridad:** Alta · **Datos:** 4 de 10 respondidas

**Dado** un intento en_curso con 4 de 10 preguntas respondidas en el celular

**Pasos**

1. Abre la evaluación en una computadora
2. Llama a POST /v1/matriculas/{id}/intentos con ese intento todavía abierto

**Resultado esperado**

- Ve las mismas 10 preguntas, en el mismo orden y con sus 4 respuestas
- El segundo inicio responde 409 y no se crea otro intento

**Nota:** el intento abierto se lee con GET /matriculas/{id}/evaluacion y GET /intentos/{id} (decisión #159). El intento abandonado está en CP-EVA-15 (#22).

```gherkin
  @CP-EVA-10 @alta
  Escenario: Retomar el intento en otro dispositivo
    Dado un intento en_curso con 4 de 10 preguntas respondidas en el celular
    Cuando Abre la evaluación en una computadora
    Y Llama a POST /v1/matriculas/{id}/intentos con ese intento todavía abierto
    Entonces Ve las mismas 10 preguntas, en el mismo orden y con sus 4 respuestas
    Y El segundo inicio responde 409 y no se crea otro intento
```

### CP-EVA-11 · Respuestas ocultas al enviar

**Actor:** Trabajador · **Reglas:** RN-EVA-09 · **Prioridad:** Alta · **Datos:** mostrar_respuestas = false

**Dado** una evaluación con mostrar_respuestas = false

**Pasos**

1. Envía el intento

**Resultado esperado**

- Ve su nota y si aprobó
- Ni la pantalla ni la respuesta de la API traen las correctas o la retroalimentación

```gherkin
  @CP-EVA-11 @alta
  Escenario: Respuestas ocultas al enviar
    Dado una evaluación con mostrar_respuestas = false
    Cuando Envía el intento
    Entonces Ve su nota y si aprobó
    Y Ni la pantalla ni la respuesta de la API traen las correctas o la retroalimentación
```

### CP-EVA-12 · Respuestas visibles al enviar

**Actor:** Trabajador · **Reglas:** RN-EVA-09 · **Prioridad:** Media · **Datos:** mostrar_respuestas = true

**Dado** una evaluación con mostrar_respuestas = true

**Pasos**

1. Inicia el intento
2. Responde y lo envía

**Resultado esperado**

- Antes de enviar, la API no revela las correctas
- Al enviar ve las respuestas correctas y la retroalimentación de cada pregunta

```gherkin
  @CP-EVA-12 @media
  Escenario: Respuestas visibles al enviar
    Dado una evaluación con mostrar_respuestas = true
    Cuando Inicia el intento
    Y Responde y lo envía
    Entonces Antes de enviar, la API no revela las correctas
    Y Al enviar ve las respuestas correctas y la retroalimentación de cada pregunta
```

### CP-EVA-13 · Nota mínima de la empresa, fija en la matrícula

**Actor:** Trabajador · **Reglas:** RN-EVA-04, RN-ORG-06 · **Prioridad:** Crítica · **Datos:** nota mínima 14.0 → 16.0

**Dado** Empresa Andina con nota mínima 14.0 y Juan matriculado en el curso general SST

**Pasos**

1. La empresa cambia su nota mínima a 16.0
2. Norma se matricula en SST
3. Juan y Norma obtienen 15.0

**Resultado esperado**

- La matrícula de Juan guarda 14.0 y la de Norma 16.0
- Juan aprueba
- Norma no aprueba

**Nota:** decisión #21: matricula.nota_minima se copia al crearla. En cursos propios se copia evaluacion.nota_minima. En la etapa 1 la nota mínima de la empresa no tiene endpoint (PATCH /empresas/{id} llega con HU-A13): el paso 1 la cambia en los datos de prueba (decisión #176).

```gherkin
  @CP-EVA-13 @crítica
  Escenario: Nota mínima de la empresa, fija en la matrícula
    Dado Empresa Andina con nota mínima 14.0 y Juan matriculado en el curso general SST
    Cuando La empresa cambia su nota mínima a 16.0
    Y Norma se matricula en SST
    Y Juan y Norma obtienen 15.0
    Entonces La matrícula de Juan guarda 14.0 y la de Norma 16.0
    Y Juan aprueba
    Y Norma no aprueba
```

### CP-EVA-14 · Anular un intento y volver a rendir sin esperar

**Actor:** Admin empresa · **Reglas:** RN-EVA-05, RN-SEG-12, RN-EVA-10 · **Prioridad:** Alta

**Dado** un trabajador con el intento 1 desaprobado hace 25 horas y el intento 2 en_curso

**Pasos**

1. Llama a POST /v1/intentos/{id}/anular sin motivo
2. Lo llama con motivo
3. El trabajador inicia un intento

**Resultado esperado**

- Sin motivo no se anula
- Con motivo el intento queda anulado y auditado
- El trabajador inicia otro intento de inmediato, sin esperar 24 horas
- El anulado no cuenta: lleva usado 1 intento y el nuevo es el segundo

**Nota:** decisión #22. El código de respuesta sin motivo no está fijado.

```gherkin
  @CP-EVA-14 @alta
  Escenario: Anular un intento y volver a rendir sin esperar
    Dado un trabajador con el intento 1 desaprobado hace 25 horas y el intento 2 en_curso
    Cuando Llama a POST /v1/intentos/{id}/anular sin motivo
    Y Lo llama con motivo
    Y El trabajador inicia un intento
    Entonces Sin motivo no se anula
    Y Con motivo el intento queda anulado y auditado
    Y El trabajador inicia otro intento de inmediato, sin esperar 24 horas
    Y El anulado no cuenta: lleva usado 1 intento y el nuevo es el segundo
```

### CP-EVA-15 · Intento sin tiempo límite abandonado

**Actor:** Sistema · **Reglas:** RN-EVA-03, RN-EVA-06 · **Prioridad:** Alta · **Datos:** 24 horas · 6 de 10

**Dado** una evaluación sin tiempo límite y un intento en_curso iniciado hace 24 horas, con 6 de 10 respondidas, las 6 correctas

**Pasos**

1. Corre el proceso de cierre

**Resultado esperado**

- El intento pasa a expirado
- Se califica con 12.0
- Cuenta como uno de los 3 intentos

**Nota:** decisión #22.

```gherkin
  @CP-EVA-15 @alta
  Escenario: Intento sin tiempo límite abandonado
    Dado una evaluación sin tiempo límite y un intento en_curso iniciado hace 24 horas, con 6 de 10 respondidas, las 6 correctas
    Cuando Corre el proceso de cierre
    Entonces El intento pasa a expirado
    Y Se califica con 12.0
    Y Cuenta como uno de los 3 intentos
```

### CP-EVA-16 · El intento extra no espera 24 horas

**Actor:** Admin empresa y trabajador · **Reglas:** RN-EVA-05, RN-SEG-12 · **Prioridad:** Alta

**Dado** una matrícula desaprobada cuyo tercer intento se envió hace 1 hora

**Pasos**

1. El admin habilita un intento extra con motivo
2. El trabajador lo inicia de inmediato y desaprueba
3. El admin habilita otro

**Resultado esperado**

- El trabajador puede rendir sin esperar
- Se habilitan de uno en uno y sin tope
- Cada uno queda auditado con su motivo

**Nota:** decisión #22; amplía CP-EVA-06.

```gherkin
  @CP-EVA-16 @alta
  Escenario: El intento extra no espera 24 horas
    Dado una matrícula desaprobada cuyo tercer intento se envió hace 1 hora
    Cuando El admin habilita un intento extra con motivo
    Y El trabajador lo inicia de inmediato y desaprueba
    Y El admin habilita otro
    Entonces El trabajador puede rendir sin esperar
    Y Se habilitan de uno en uno y sin tope
    Y Cada uno queda auditado con su motivo
```

### CP-EVA-17 · Tres intentos sin repetir preguntas

**Actor:** Trabajador · **Reglas:** RN-EVA-02 · **Prioridad:** Alta · **Datos:** 60 preguntas · sorteo de 20

**Dado** un trabajador con avance 100 %, un banco de 60 preguntas y un sorteo de 20

**Pasos**

1. Rinde el intento 1 y desaprueba
2. Rinde el intento 2 después de 24 horas y desaprueba
3. Rinde el intento 3 después de 24 horas

**Resultado esperado**

- Cada uno de los 3 intentos tiene 20 preguntas
- Los 3 intentos no repiten ninguna pregunta
- Entre los 3 intentos salen las 60 preguntas del banco

**Nota:** Propuesto por PAX en T-103 (#497) a partir de P-188 (#496) y aprobado por NOVIT el 21/12/2026.

```gherkin
  @CP-EVA-17 @alta
  Escenario: Tres intentos sin repetir preguntas
    Dado un trabajador con avance 100 %, un banco de 60 preguntas y un sorteo de 20
    Cuando Rinde el intento 1 y desaprueba
    Y Rinde el intento 2 después de 24 horas y desaprueba
    Y Rinde el intento 3 después de 24 horas
    Entonces Cada uno de los 3 intentos tiene 20 preguntas
    Y Los 3 intentos no repiten ninguna pregunta
    Y Entre los 3 intentos salen las 60 preguntas del banco
```

### CP-EVA-18 · Con un banco chico, completa con las preguntas ya vistas

**Actor:** Trabajador · **Reglas:** RN-EVA-02 · **Prioridad:** Media · **Datos:** 25 preguntas · sorteo de 20

**Dado** un trabajador con avance 100 %, un banco de 25 preguntas, un sorteo de 20 y el intento 1 desaprobado hace 25 horas

**Pasos**

1. Inicia el intento 2

**Resultado esperado**

- El intento 2 trae las 5 preguntas que no salieron en el intento 1
- Lo completa con 15 preguntas del intento 1
- No repite ninguna pregunta dentro del intento

**Nota:** Propuesto por PAX en T-103 (#497) a partir de P-188 (#496) y aprobado por NOVIT el 21/12/2026.

```gherkin
  @CP-EVA-18 @media
  Escenario: Con un banco chico, completa con las preguntas ya vistas
    Dado un trabajador con avance 100 %, un banco de 25 preguntas, un sorteo de 20 y el intento 1 desaprobado hace 25 horas
    Cuando Inicia el intento 2
    Entonces El intento 2 trae las 5 preguntas que no salieron en el intento 1
    Y Lo completa con 15 preguntas del intento 1
    Y No repite ninguna pregunta dentro del intento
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

### CP-CER-04 · Formato y unicidad del código del certificado

**Actor:** Sistema · **Reglas:** RN-CER-03 · **Prioridad:** Alta · **Datos:** SST · 2026 · FS-SST-2026-7KQ2M9XA

**Dado** un trabajador aprueba SST en 2026

**Pasos**

1. Se emite su certificado
2. Otro trabajador aprueba SST y se emite el suyo
3. Se intenta guardar en la base un certificado con un código ya usado

**Resultado esperado**

- El código cumple FS-SST-2026-<8 caracteres aleatorios>, sin I, L, O ni U
- Los dos códigos son distintos y no son consecutivos
- La base rechaza el código repetido

**Nota:** formato de #27, que reemplaza los 4 dígitos de RN-CER-03. El código del curso tiene de 2 a 6 caracteres (#15) y certificado.codigo pasa a VARCHAR(32).

```gherkin
  @CP-CER-04 @alta
  Escenario: Formato y unicidad del código del certificado
    Dado un trabajador aprueba SST en 2026
    Cuando Se emite su certificado
    Y Otro trabajador aprueba SST y se emite el suyo
    Y Se intenta guardar en la base un certificado con un código ya usado
    Entonces El código cumple FS-SST-2026-<8 caracteres aleatorios>, sin I, L, O ni U
    Y Los dos códigos son distintos y no son consecutivos
    Y La base rechaza el código repetido
```

### CP-CER-05 · Recertificación al pasar a por vencer

**Actor:** Sistema · **Reglas:** RN-CER-05 · **Prioridad:** Crítica · **Datos:** faltan 30 días

**Dado** un certificado vigente de SST que vence en 30 días, en una empresa con la alerta en 30 días

**Pasos**

1. Corre el job diario de las 00:05
2. Corre otra vez al día siguiente

**Resultado esperado**

- El certificado pasa a por_vencer
- La matrícula anterior sigue en aprobado
- Se crea una matrícula de SST en no_iniciado, con origen recertificacion, y su registro en recertificacion
- El trabajador y el admin de la empresa reciben el aviso
- La segunda corrida no crea otra matrícula

**Nota:** amplía CP-CER-01 con el aviso al admin. Las dos matrículas conviven (#25). Otro valor de alerta está en CP-CER-08 (#26).

```gherkin
  @CP-CER-05 @crítica
  Escenario: Recertificación al pasar a por vencer
    Dado un certificado vigente de SST que vence en 30 días, en una empresa con la alerta en 30 días
    Cuando Corre el job diario de las 00:05
    Y Corre otra vez al día siguiente
    Entonces El certificado pasa a por_vencer
    Y La matrícula anterior sigue en aprobado
    Y Se crea una matrícula de SST en no_iniciado, con origen recertificacion, y su registro en recertificacion
    Y El trabajador y el admin de la empresa reciben el aviso
    Y La segunda corrida no crea otra matrícula
```

### CP-CER-06 · Revocar un certificado

**Actor:** Superadmin · **Reglas:** RN-CER-06 · **Prioridad:** Alta · **Datos:** FS-SST-2026-7KQ2M9XA

**Dado** un certificado vigente

**Pasos**

1. Un admin de empresa intenta revocarlo
2. El superadmin lo revoca sin escribir el motivo
3. El superadmin lo revoca con motivo
4. Se abre /verificar/FS-SST-2026-7KQ2M9XA

**Resultado esperado**

- El admin de empresa recibe 403 SIN_PERMISO
- Sin motivo no se revoca
- Con motivo queda revocado y auditado, con actor y motivo
- La verificación pública muestra «Revocado»

**Nota:** los efectos de revocar en la matrícula, Calificaciones, el cumplimiento y Mis certificados están en CP-CER-17 (P-97, #195). En la etapa 2 el superadmin revoca con la API (P-98, #196).

```gherkin
  @CP-CER-06 @alta
  Escenario: Revocar un certificado
    Dado un certificado vigente
    Cuando Un admin de empresa intenta revocarlo
    Y El superadmin lo revoca sin escribir el motivo
    Y El superadmin lo revoca con motivo
    Y Se abre /verificar/FS-SST-2026-7KQ2M9XA
    Entonces El admin de empresa recibe 403 SIN_PERMISO
    Y Sin motivo no se revoca
    Y Con motivo queda revocado y auditado, con actor y motivo
    Y La verificación pública muestra «Revocado»
```

### CP-CER-07 · Aprobar la recertificación

**Actor:** Trabajador · **Reglas:** RN-CER-02, RN-CER-05, RN-RUT-03 · **Prioridad:** Crítica · **Datos:** emitido 05/12/2025 · recertifica 20/11/2026

**Dado** un certificado de SST por vencer el 05/12/2026 y su matrícula de recertificación

**Pasos**

1. Aprueba la recertificación el 20/11/2026
2. Corre el job diario el 06/12/2026

**Resultado esperado**

- El certificado nuevo vence el 20/11/2027, 12 meses desde su emisión
- El anterior sigue hasta el 05/12/2026 y después queda vencido
- RN-RUT-03 no impide la matrícula de recertificación

**Nota:** decisión #25.

```gherkin
  @CP-CER-07 @crítica
  Escenario: Aprobar la recertificación
    Dado un certificado de SST por vencer el 05/12/2026 y su matrícula de recertificación
    Cuando Aprueba la recertificación el 20/11/2026
    Y Corre el job diario el 06/12/2026
    Entonces El certificado nuevo vence el 20/11/2027, 12 meses desde su emisión
    Y El anterior sigue hasta el 05/12/2026 y después queda vencido
    Y RN-RUT-03 no impide la matrícula de recertificación
```

### CP-CER-08 · Días de alerta propios de la empresa

**Actor:** Sistema · **Reglas:** RN-CER-04, RN-CER-05, RN-ORG-06 · **Prioridad:** Alta · **Datos:** 60 días

**Dado** una empresa con alerta_vencimiento_dias = 60 y otra con 30, cada una con un certificado que vence en 60 días

**Pasos**

1. Corre el job diario

**Resultado esperado**

- El de la primera pasa a por_vencer, se crea la recertificación y sale el aviso
- El de la segunda sigue vigente

**Nota:** decisión #26.

```gherkin
  @CP-CER-08 @alta
  Escenario: Días de alerta propios de la empresa
    Dado una empresa con alerta_vencimiento_dias = 60 y otra con 30, cada una con un certificado que vence en 60 días
    Cuando Corre el job diario
    Entonces El de la primera pasa a por_vencer, se crea la recertificación y sale el aviso
    Y El de la segunda sigue vigente
```

### CP-CER-09 · Límite de consultas de verificación

**Actor:** Público · **Reglas:** RN-CER-01 · **Prioridad:** Media · **Datos:** 30 por minuto

**Dado** un certificado vigente

**Pasos**

1. Consulta /verificar/{codigo} 31 veces en un minuto desde la misma IP
2. Consulta desde otra IP

**Resultado esperado**

- Las primeras 30 responden
- La 31 responde 429
- La otra IP recibe respuesta

**Nota:** decisión #27.

```gherkin
  @CP-CER-09 @media
  Escenario: Límite de consultas de verificación
    Dado un certificado vigente
    Cuando Consulta /verificar/{codigo} 31 veces en un minuto desde la misma IP
    Y Consulta desde otra IP
    Entonces Las primeras 30 responden
    Y La 31 responde 429
    Y La otra IP recibe respuesta
```

### CP-CER-10 · Contenido del certificado en PDF

**Actor:** Sistema · **Reglas:** RN-CER-01, RN-REP-03 · **Prioridad:** Alta

**Dado** un trabajador aprobado de Empresa Andina, que tiene logo propio

**Pasos**

1. Se emite el certificado
2. Se escanea su QR

**Resultado esperado**

- Es A4 horizontal, con la marca FeSeguros y el logo de la empresa
- Muestra nombre, documento parcialmente oculto, curso, horas, nota, emisión, vencimiento y código
- Al pie dice «Plataforma operada por NOVIT Learning»
- El QR abre /verificar/{codigo} en el dominio del portal

**Nota:** decisión #28. La firma, el cargo y los logos finales los entrega FeSeguros; se agregan al caso cuando lleguen.

```gherkin
  @CP-CER-10 @alta
  Escenario: Contenido del certificado en PDF
    Dado un trabajador aprobado de Empresa Andina, que tiene logo propio
    Cuando Se emite el certificado
    Y Se escanea su QR
    Entonces Es A4 horizontal, con la marca FeSeguros y el logo de la empresa
    Y Muestra nombre, documento parcialmente oculto, curso, horas, nota, emisión, vencimiento y código
    Y Al pie dice «Plataforma operada por NOVIT Learning»
    Y El QR abre /verificar/{codigo} en el dominio del portal
```

### CP-CER-11 · Mis certificados y descarga solo del propio

**Actor:** Trabajador · **Reglas:** RN-CER-01, RN-CER-04, RN-SEG-08 · **Prioridad:** Alta

**Dado** Norma Quispe con SST aprobado (certificado vigente) y ALT vencido, y David Pari con RCP por vencer

**Pasos**

1. Norma abre «Mis certificados» (GET /v1/me/certificados)
2. Descarga el PDF de su certificado de SST
3. Pide el PDF del certificado de RCP de David (GET /v1/certificados/{id}/pdf)

**Resultado esperado**

- Ve SST «Vigente» y ALT «Vencido», con código, emisión y vencimiento
- No ve el certificado de David
- El PDF de SST se descarga
- El de David responde 404 NO_ENCONTRADO
- «Copiar enlace de verificación» copia /verificar/{codigo}

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Mis certificados según P-103 (#201).

```gherkin
  @CP-CER-11 @alta
  Escenario: Mis certificados y descarga solo del propio
    Dado Norma Quispe con SST aprobado (certificado vigente) y ALT vencido, y David Pari con RCP por vencer
    Cuando Norma abre «Mis certificados» (GET /v1/me/certificados)
    Y Descarga el PDF de su certificado de SST
    Y Pide el PDF del certificado de RCP de David (GET /v1/certificados/{id}/pdf)
    Entonces Ve SST «Vigente» y ALT «Vencido», con código, emisión y vencimiento
    Y No ve el certificado de David
    Y El PDF de SST se descarga
    Y El de David responde 404 NO_ENCONTRADO
    Y «Copiar enlace de verificación» copia /verificar/{codigo}
```

### CP-CER-12 · El certificado se emite al aprobar

**Actor:** Sistema · **Reglas:** RN-CER-01, RN-CER-02, RN-CER-03 · **Prioridad:** Crítica

**Dado** un trabajador de Empresa Andina (vigencia 12 meses) con EPP completado y sin certificado

**Pasos**

1. Aprueba la evaluación final con 16.0 el 10/12/2026 a las 23:30, hora de Lima

**Resultado esperado**

- En la misma respuesta la matrícula queda aprobado y existe su certificado vigente
- emitido_en es 10/12/2026 y vence_en es 10/12/2027
- El código cumple FS-EPP-2026-<8 caracteres>
- La pantalla de resultado muestra «Ver mi certificado», que abre Mis certificados
- En la campana aparece «Ya tienes tu certificado de Uso correcto de EPP»
- El único correo que sale es «¡Aprobaste Uso correcto de EPP!» (RN-NOT-08)

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Emisión en la misma transacción que aprueba la matrícula, P-103 (#201); «Ver mi certificado» de #156. El último resultado decía «No se envía ningún correo»: lo cambió T-135 (#562), aprobada por NOVIT el 24/12/2026.

```gherkin
  @CP-CER-12 @crítica
  Escenario: El certificado se emite al aprobar
    Dado un trabajador de Empresa Andina (vigencia 12 meses) con EPP completado y sin certificado
    Cuando Aprueba la evaluación final con 16.0 el 10/12/2026 a las 23:30, hora de Lima
    Entonces En la misma respuesta la matrícula queda aprobado y existe su certificado vigente
    Y emitido_en es 10/12/2026 y vence_en es 10/12/2027
    Y El código cumple FS-EPP-2026-<8 caracteres>
    Y La pantalla de resultado muestra «Ver mi certificado», que abre Mis certificados
    Y En la campana aparece «Ya tienes tu certificado de Uso correcto de EPP»
    Y El único correo que sale es «¡Aprobaste Uso correcto de EPP!» (RN-NOT-08)
```

### CP-CER-13 · Certificados por vencer en Inicio

**Actor:** Trabajador · **Reglas:** RN-CER-04, RN-CER-05 · **Prioridad:** Media

**Dado** David Pari con RCP por vencer y su matrícula de recertificación no_iniciado, y Norma Quispe sin certificados por vencer

**Pasos**

1. Cada uno abre Inicio
2. David pulsa «Recertificar»

**Resultado esperado**

- David ve el bloque «Certificados por vencer» con RCP y su fecha de vencimiento
- Norma no ve el bloque
- «Recertificar» abre el curso de la matrícula de recertificación

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Bloque de Inicio de #155 y P-103 (#201).

```gherkin
  @CP-CER-13 @media
  Escenario: Certificados por vencer en Inicio
    Dado David Pari con RCP por vencer y su matrícula de recertificación no_iniciado, y Norma Quispe sin certificados por vencer
    Cuando Cada uno abre Inicio
    Y David pulsa «Recertificar»
    Entonces David ve el bloque «Certificados por vencer» con RCP y su fecha de vencimiento
    Y Norma no ve el bloque
    Y «Recertificar» abre el curso de la matrícula de recertificación
```

### CP-CER-14 · Certificados de lo aprobado antes de la etapa 2

**Actor:** Sistema · **Reglas:** RN-CER-01, RN-CER-04, RN-CER-05 · **Prioridad:** Alta

**Dado** una base con la etapa 1 en la que hay tres matrículas aprobadas sin certificado, aprobadas hace 2 meses, hace 11 meses y 10 días, y hace 13 meses

**Pasos**

1. Se despliega la etapa 2 y corre la tarea de certificados pendientes
2. La tarea corre otra vez

**Resultado esperado**

- Las tres tienen certificado, emitido en la fecha de su intento aprobado
- Quedan vigente, por vencer y vencido, en ese orden
- Las dos últimas tienen su matrícula de recertificación
- La matrícula de la vencida queda en vencido
- No sale ningún aviso
- La segunda corrida no crea nada

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Tarea única de P-103 (#201), punto 2.

```gherkin
  @CP-CER-14 @alta
  Escenario: Certificados de lo aprobado antes de la etapa 2
    Dado una base con la etapa 1 en la que hay tres matrículas aprobadas sin certificado, aprobadas hace 2 meses, hace 11 meses y 10 días, y hace 13 meses
    Cuando Se despliega la etapa 2 y corre la tarea de certificados pendientes
    Y La tarea corre otra vez
    Entonces Las tres tienen certificado, emitido en la fecha de su intento aprobado
    Y Quedan vigente, por vencer y vencido, en ese orden
    Y Las dos últimas tienen su matrícula de recertificación
    Y La matrícula de la vencida queda en vencido
    Y No sale ningún aviso
    Y La segunda corrida no crea nada
```

### CP-CER-15 · Lista de certificados del admin

**Actor:** Admin empresa · **Reglas:** RN-CER-04, RN-SEG-08 · **Prioridad:** Alta

**Dado** la admin de Empresa Andina, la supervisora de Planta Lima y el admin de otra empresa con sesión iniciada

**Pasos**

1. La admin abre Certificados y filtra «Por vencer»
2. Busca «FS-RCP» y luego «43097281»
3. La supervisora llama a GET /v1/certificados
4. El admin de la otra empresa pide un certificado de Empresa Andina

**Resultado esperado**

- La admin ve 14 certificados por vencer, ordenados por vencimiento
- Cada búsqueda trae los certificados que coinciden con el código o el documento
- La supervisora recibe 403 SIN_PERMISO
- El admin de la otra empresa recibe 404 NO_ENCONTRADO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Lista del admin de P-98 (#196).

```gherkin
  @CP-CER-15 @alta
  Escenario: Lista de certificados del admin
    Dado la admin de Empresa Andina, la supervisora de Planta Lima y el admin de otra empresa con sesión iniciada
    Cuando La admin abre Certificados y filtra «Por vencer»
    Y Busca «FS-RCP» y luego «43097281»
    Y La supervisora llama a GET /v1/certificados
    Y El admin de la otra empresa pide un certificado de Empresa Andina
    Entonces La admin ve 14 certificados por vencer, ordenados por vencimiento
    Y Cada búsqueda trae los certificados que coinciden con el código o el documento
    Y La supervisora recibe 403 SIN_PERMISO
    Y El admin de la otra empresa recibe 404 NO_ENCONTRADO
```

### CP-CER-16 · Reenviar un certificado

**Actor:** Admin empresa · **Reglas:** RN-CER-01, RN-NOT-01 · **Prioridad:** Media

**Dado** el certificado vigente de SST de Norma, que tiene correo, y uno de un trabajador sin correo ni WhatsApp

**Pasos**

1. La admin pulsa «Reenviar» en el de Norma
2. Lo reenvía tres veces más el mismo día
3. Reenvía el del trabajador sin correo

**Resultado esperado**

- Norma recibe «Tu certificado de Seguridad y Salud en el Trabajo (SST)» con el PDF adjunto y el enlace de verificación
- El envío queda en la bitácora
- El cuarto reenvío del día responde 429 LIMITE
- El del trabajador sin correo responde 409 «El trabajador no tiene correo ni WhatsApp registrado.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Reenvío de P-98 (#196).

```gherkin
  @CP-CER-16 @media
  Escenario: Reenviar un certificado
    Dado el certificado vigente de SST de Norma, que tiene correo, y uno de un trabajador sin correo ni WhatsApp
    Cuando La admin pulsa «Reenviar» en el de Norma
    Y Lo reenvía tres veces más el mismo día
    Y Reenvía el del trabajador sin correo
    Entonces Norma recibe «Tu certificado de Seguridad y Salud en el Trabajo (SST)» con el PDF adjunto y el enlace de verificación
    Y El envío queda en la bitácora
    Y El cuarto reenvío del día responde 429 LIMITE
    Y El del trabajador sin correo responde 409 «El trabajador no tiene correo ni WhatsApp registrado.»
```

### CP-CER-17 · Efectos de revocar un certificado

**Actor:** Superadmin · **Reglas:** RN-CER-06, RN-CER-07, RN-REP-04, RN-RUT-03 · **Prioridad:** Alta

**Dado** el certificado vigente de SST de Norma, su matrícula aprobado y el certificado vencido de ALT

**Pasos**

1. El superadmin revoca el de SST con el motivo «Emitido por error en la carga»
2. Intenta revocar el de ALT
3. La admin abre Calificaciones y el Tablero
4. Norma abre Mis certificados y pide el PDF de SST
5. La admin matricula otra vez a Norma en SST

**Resultado esperado**

- La matrícula de SST sigue en aprobado
- La revocación de ALT responde 409 TRANSICION_INVALIDA
- En Calificaciones, SST de Norma figura «Vencido», con «Revocado» en Certificado, y entra en «Requieren acción»
- El cumplimiento ya no cuenta SST de Norma
- Norma ve SST «Revocado» sin descarga, y el PDF responde 409
- La nueva matrícula se crea

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Efectos de revocar de P-97 (#195).

```gherkin
  @CP-CER-17 @alta
  Escenario: Efectos de revocar un certificado
    Dado el certificado vigente de SST de Norma, su matrícula aprobado y el certificado vencido de ALT
    Cuando El superadmin revoca el de SST con el motivo «Emitido por error en la carga»
    Y Intenta revocar el de ALT
    Y La admin abre Calificaciones y el Tablero
    Y Norma abre Mis certificados y pide el PDF de SST
    Y La admin matricula otra vez a Norma en SST
    Entonces La matrícula de SST sigue en aprobado
    Y La revocación de ALT responde 409 TRANSICION_INVALIDA
    Y En Calificaciones, SST de Norma figura «Vencido», con «Revocado» en Certificado, y entra en «Requieren acción»
    Y El cumplimiento ya no cuenta SST de Norma
    Y Norma ve SST «Revocado» sin descarga, y el PDF responde 409
    Y La nueva matrícula se crea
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

**Nota:** indicadores, distribución y vistas de P-107 (#205); una fila por trabajador y curso con recertificación, P-96 (#194) y CP-CAL-09.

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

**Nota:** columnas de la matrícula que obtuvo el certificado (P-96, #194); estado, certificado revocado y nombre del archivo de P-128 (#231).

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

**Nota:** CSV con las columnas del Excel, separador «;», UTF-8 con BOM y fechas dd/mm/aaaa (P-107, #205).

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

**Nota:** el admin de aseguradora exporta una empresa a la vez, con empresa_id (P-99, #197). Solo quien la pidió descarga la exportación y vence a las 24 horas (P-128, #231).

```gherkin
  @CP-CAL-06 @baja
  Escenario: Exportación grande en cola
    Dado más de 5,000 calificaciones
    Cuando Exporta
    Entonces Mensaje «Te enviaremos el archivo por correo»
    Y Correo con enlace que vence en 24 h
```

### CP-CAL-07 · «Desaprobado» con intentos disponibles

**Actor:** Admin empresa · **Reglas:** RN-CER-07, RN-CER-08 · **Prioridad:** Alta · **Datos:** nota 12.0

**Dado** un trabajador con avance 100 %, un intento con nota 12.0 y 2 intentos disponibles, y otro con avance 100 % sin intentos

**Pasos**

1. Abre Calificaciones y filtra «Requieren acción»
2. Exporta el Excel

**Resultado esperado**

- El primero aparece como Desaprobado, con «Puede volver a rendir el {fecha}»
- El segundo figura En curso y no está en «Requieren acción»
- El Excel muestra lo mismo
- La matrícula del primero sigue en completado

**Nota:** decisión #29.

```gherkin
  @CP-CAL-07 @alta
  Escenario: «Desaprobado» con intentos disponibles
    Dado un trabajador con avance 100 %, un intento con nota 12.0 y 2 intentos disponibles, y otro con avance 100 % sin intentos
    Cuando Abre Calificaciones y filtra «Requieren acción»
    Y Exporta el Excel
    Entonces El primero aparece como Desaprobado, con «Puede volver a rendir el {fecha}»
    Y El segundo figura En curso y no está en «Requieren acción»
    Y El Excel muestra lo mismo
    Y La matrícula del primero sigue en completado
```

### CP-CAL-08 · Calificaciones según el alcance

**Actor:** Admin empresa · **Reglas:** RN-SEG-08, RN-CER-09 · **Prioridad:** Alta

**Dado** la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros, un trabajador y el admin de otra empresa

**Pasos**

1. Cada uno llama a GET /v1/calificaciones y a GET /v1/calificaciones/resumen
2. La supervisora pide exportar (POST /v1/calificaciones/exportaciones)
3. El admin de FeSeguros exporta sin empresa_id y luego con la de Empresa Andina

**Resultado esperado**

- La admin ve las 247 filas de su empresa
- La supervisora ve solo las filas de Planta Lima, y su exportación responde 403
- El admin de FeSeguros ve sus empresas; sin empresa_id la exportación responde 422 «Elige la empresa.» y con ella se genera
- El trabajador recibe 403 SIN_PERMISO
- El admin de la otra empresa no ve ninguna fila de Empresa Andina

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Alcance de P-99 (#197) y P-107 (#205), punto 11.

```gherkin
  @CP-CAL-08 @alta
  Escenario: Calificaciones según el alcance
    Dado la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros, un trabajador y el admin de otra empresa
    Cuando Cada uno llama a GET /v1/calificaciones y a GET /v1/calificaciones/resumen
    Y La supervisora pide exportar (POST /v1/calificaciones/exportaciones)
    Y El admin de FeSeguros exporta sin empresa_id y luego con la de Empresa Andina
    Entonces La admin ve las 247 filas de su empresa
    Y La supervisora ve solo las filas de Planta Lima, y su exportación responde 403
    Y El admin de FeSeguros ve sus empresas; sin empresa_id la exportación responde 422 «Elige la empresa.» y con ella se genera
    Y El trabajador recibe 403 SIN_PERMISO
    Y El admin de la otra empresa no ve ninguna fila de Empresa Andina
```

### CP-CAL-09 · Una fila por trabajador y curso con recertificación

**Actor:** Admin empresa · **Reglas:** RN-CER-07, RN-CER-08, RN-REP-04 · **Prioridad:** Crítica

**Dado** David Pari con RCP por vencer (nota 15.0, 1 intento) y su matrícula de recertificación en_curso al 40 %

**Pasos**

1. La admin abre Calificaciones y exporta el Excel
2. David aprueba la recertificación con 18.0
3. La admin vuelve a abrir Calificaciones

**Resultado esperado**

- Hay una sola fila de David en RCP: «Por vencer», avance 100 %, nota 15.0, 1 intento y el certificado anterior
- La vista por trabajador muestra «Recertificación: En curso · 40 %»
- El Excel sigue con 247 filas
- Después de aprobar, la fila muestra «Aprobado», nota 18.0 y el certificado nuevo

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Una fila por trabajador y curso, P-96 (#194).

```gherkin
  @CP-CAL-09 @crítica
  Escenario: Una fila por trabajador y curso con recertificación
    Dado David Pari con RCP por vencer (nota 15.0, 1 intento) y su matrícula de recertificación en_curso al 40 %
    Cuando La admin abre Calificaciones y exporta el Excel
    Y David aprueba la recertificación con 18.0
    Y La admin vuelve a abrir Calificaciones
    Entonces Hay una sola fila de David en RCP: «Por vencer», avance 100 %, nota 15.0, 1 intento y el certificado anterior
    Y La vista por trabajador muestra «Recertificación: En curso · 40 %»
    Y El Excel sigue con 247 filas
    Y Después de aprobar, la fila muestra «Aprobado», nota 18.0 y el certificado nuevo
```

### CP-CAL-10 · Indicadores con notas decimales y nota mínima propia

**Actor:** Admin empresa · **Reglas:** RN-CER-07 · **Prioridad:** Media

**Dado** cuatro filas con nota 10.5, 13.9, 14.0 y 17.0, todas con nota mínima 14.0, y una quinta con nota 15.0 y nota mínima 16.0

**Pasos**

1. La admin abre Calificaciones filtrada por esas filas

**Resultado esperado**

- La distribución cuenta 1 en 0–10, 1 en 11–13, 2 en 14–16 y 1 en 17–20
- La aprobación es 40 % (2 de 5)
- El promedio general es 14.1

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Indicadores de P-107 (#205).

```gherkin
  @CP-CAL-10 @media
  Escenario: Indicadores con notas decimales y nota mínima propia
    Dado cuatro filas con nota 10.5, 13.9, 14.0 y 17.0, todas con nota mínima 14.0, y una quinta con nota 15.0 y nota mínima 16.0
    Cuando La admin abre Calificaciones filtrada por esas filas
    Entonces La distribución cuenta 1 en 0–10, 1 en 11–13, 2 en 14–16 y 1 en 17–20
    Y La aprobación es 40 % (2 de 5)
    Y El promedio general es 14.1
```

## Repasos

### CP-RPS-01 · Configuración general y de la empresa

**Actor:** Admin aseguradora y admin de empresa · **Reglas:** RN-RPS-01 · **Prioridad:** Alta

**Dado** la configuración inicial del repaso en una aseguradora con dos empresas

**Pasos**

1. El admin de aseguradora guarda la general con 10 y 45 días y 2 preguntas
2. María, admin de Andina, guarda la suya con 5 preguntas
3. María elige «Usar la general»

**Resultado esperado**

- Antes de guardar, las dos empresas ven 7, 30 y 90 días y 3 preguntas
- Con la suya, Andina ve 5 preguntas y la otra empresa sigue la general
- Al volver a la general, Andina ve 10 y 45 días y 2 preguntas
- El supervisor recibe 403 SIN_PERMISO al pedir la configuración

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-01 @alta @propuesto
  Escenario: Configuración general y de la empresa
    Dado la configuración inicial del repaso en una aseguradora con dos empresas
    Cuando El admin de aseguradora guarda la general con 10 y 45 días y 2 preguntas
    Y María, admin de Andina, guarda la suya con 5 preguntas
    Y María elige «Usar la general»
    Entonces Antes de guardar, las dos empresas ven 7, 30 y 90 días y 3 preguntas
    Y Con la suya, Andina ve 5 preguntas y la otra empresa sigue la general
    Y Al volver a la general, Andina ve 10 y 45 días y 2 preguntas
    Y El supervisor recibe 403 SIN_PERMISO al pedir la configuración
```

### CP-RPS-02 · Valores que no se aceptan

**Actor:** Admin de empresa · **Reglas:** RN-RPS-02 · **Prioridad:** Media

**Dado** la pantalla Repasos de María

**Pasos**

1. Agrega el día 366
2. Agrega el día 7, que ya está
3. Quita los días hasta dejar uno e intenta quitar ese
4. Elige «Los que elija» sin marcar ningún curso y guarda

**Resultado esperado**

- Muestra «Escribe un número de 1 a 365.»
- Muestra «Ese día ya está en la lista.»
- Muestra «Debe quedar al menos un repaso. Para no enviar ninguno, desactívalo arriba.»
- Muestra «Elige al menos un curso.» y no se guarda nada

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-02 @media @propuesto
  Escenario: Valores que no se aceptan
    Dado la pantalla Repasos de María
    Cuando Agrega el día 366
    Y Agrega el día 7, que ya está
    Y Quita los días hasta dejar uno e intenta quitar ese
    Y Elige «Los que elija» sin marcar ningún curso y guarda
    Entonces Muestra «Escribe un número de 1 a 365.»
    Y Muestra «Ese día ya está en la lista.»
    Y Muestra «Debe quedar al menos un repaso. Para no enviar ninguno, desactívalo arriba.»
    Y Muestra «Elige al menos un curso.» y no se guarda nada
```

### CP-RPS-03 · Responder el repaso

**Actor:** Trabajador · **Reglas:** RN-RPS-05, RN-RPS-06 · **Prioridad:** Crítica

**Dado** Norma con un repaso de 2 preguntas por responder

**Pasos**

1. Ingresa a Inicio y pulsa «Responder» en su repaso
2. Falla la primera pregunta
3. Acierta la segunda y termina

**Resultado esperado**

- Al fallar ve la respuesta correcta, la explicación y el enlace a la lectura
- Al terminar ve «Recordaste 1 de 2»
- Inicio ya no muestra el repaso
- Su nota, su certificado y sus puntos no cambian

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-03 @crítica @propuesto
  Escenario: Responder el repaso
    Dado Norma con un repaso de 2 preguntas por responder
    Cuando Ingresa a Inicio y pulsa «Responder» en su repaso
    Y Falla la primera pregunta
    Y Acierta la segunda y termina
    Entonces Al fallar ve la respuesta correcta, la explicación y el enlace a la lectura
    Y Al terminar ve «Recordaste 1 de 2»
    Y Inicio ya no muestra el repaso
    Y Su nota, su certificado y sus puntos no cambian
```

### CP-RPS-04 · Repaso vencido o de otra persona

**Actor:** Trabajador · **Reglas:** RN-RPS-04, RN-SEG-08 · **Prioridad:** Alta

**Dado** Norma con un repaso cuyo plazo terminó ayer

**Pasos**

1. Norma responde una pregunta de ese repaso
2. Carlos abre el repaso de Norma

**Resultado esperado**

- Responde 410 «El plazo para responder este repaso terminó.»
- Carlos recibe 404 NO_ENCONTRADO

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-04 @alta @propuesto
  Escenario: Repaso vencido o de otra persona
    Dado Norma con un repaso cuyo plazo terminó ayer
    Cuando Norma responde una pregunta de ese repaso
    Y Carlos abre el repaso de Norma
    Entonces Responde 410 «El plazo para responder este repaso terminó.»
    Y Carlos recibe 404 NO_ENCONTRADO
```

### CP-RPS-05 · El supervisor ve qué reforzar

**Actor:** Supervisor · **Reglas:** RN-RPS-07, RN-SEG-08 · **Prioridad:** Alta

**Dado** dos trabajadores de Lima y uno de Callao que respondieron su repaso

**Pasos**

1. El supervisor de Lima abre Repasos

**Resultado esperado**

- Ve «2 de 2» respondidos, sin contar el de Callao
- Ve primero la pregunta que más fallaron, con su explicación
- No ve la configuración ni nombres de trabajadores

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-05 @alta @propuesto
  Escenario: El supervisor ve qué reforzar
    Dado dos trabajadores de Lima y uno de Callao que respondieron su repaso
    Cuando El supervisor de Lima abre Repasos
    Entonces Ve «2 de 2» respondidos, sin contar el de Callao
    Y Ve primero la pregunta que más fallaron, con su explicación
    Y No ve la configuración ni nombres de trabajadores
```

### CP-RPS-06 · El repaso llega a los días configurados

**Actor:** Sistema · **Reglas:** RN-RPS-03, RN-NOT-02, RN-NOT-08 · **Prioridad:** Crítica

**Dado** Rosa aprobó hace 7 días y Elena hace 60

**Pasos**

1. La tarea corre a las 10:00
2. La tarea vuelve a correr ese día y el siguiente
3. La tarea corre a las 22:00 con otro repaso por crear

**Resultado esperado**

- Rosa recibe un repaso, un correo y un aviso en la campana, una sola vez
- Elena no recibe repasos atrasados
- A las 22:00 no se crea ni se avisa nada

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-06 @crítica @propuesto
  Escenario: El repaso llega a los días configurados
    Dado Rosa aprobó hace 7 días y Elena hace 60
    Cuando La tarea corre a las 10:00
    Y La tarea vuelve a correr ese día y el siguiente
    Y La tarea corre a las 22:00 con otro repaso por crear
    Entonces Rosa recibe un repaso, un correo y un aviso en la campana, una sola vez
    Y Elena no recibe repasos atrasados
    Y A las 22:00 no se crea ni se avisa nada
```

### CP-RPS-07 · Cuándo no hay repaso

**Actor:** Sistema · **Reglas:** RN-RPS-01, RN-RPS-02, RN-RPS-03 · **Prioridad:** Alta

**Dado** trabajadores que aprobaron hace 7 días

**Pasos**

1. El repaso está desactivado
2. El curso no está entre los elegidos
3. El certificado fue revocado
4. El trabajador volvió a aprobar hace 2 días

**Resultado esperado**

- En ninguno de los cuatro casos se crea un repaso
- El que volvió a aprobar lo recibe a los 7 días de la fecha más reciente

**Nota:** Lo redactó PAX en T-160 (#601), con las reglas aprobadas por NOVIT el 25/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-RPS-07 @alta @propuesto
  Escenario: Cuándo no hay repaso
    Dado trabajadores que aprobaron hace 7 días
    Cuando El repaso está desactivado
    Y El curso no está entre los elegidos
    Y El certificado fue revocado
    Y El trabajador volvió a aprobar hace 2 días
    Entonces En ninguno de los cuatro casos se crea un repaso
    Y El que volvió a aprobar lo recibe a los 7 días de la fecha más reciente
```

## Prácticas

### CP-PRA-01 · Registrar una práctica demostrada

**Actor:** Supervisor · **Reglas:** RN-PRA-03, RN-PRA-05, RN-PRA-06, RN-PRA-07, RN-PRA-10 · **Prioridad:** Crítica

**Dado** Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro

**Pasos**

1. Pedro abre Prácticas y elige a Rosa
2. Marca «Lo hizo bien» en los seis pasos y guarda

**Resultado esperado**

- Antes de marcar, el botón dice «Faltan 6 pasos» y no se puede pulsar
- Al guardar ve que Rosa demostró la tarea
- La nota, el certificado, la matrícula y los puntos de Rosa no cambian
- Rosa ve «Demostrada» en Inicio, con el aviso de que no la autoriza a operar equipos

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-01 @crítica @propuesto
  Escenario: Registrar una práctica demostrada
    Dado Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro
    Cuando Pedro abre Prácticas y elige a Rosa
    Y Marca «Lo hizo bien» en los seis pasos y guarda
    Entonces Antes de marcar, el botón dice «Faltan 6 pasos» y no se puede pulsar
    Y Al guardar ve que Rosa demostró la tarea
    Y La nota, el certificado, la matrícula y los puntos de Rosa no cambian
    Y Rosa ve «Demostrada» en Inicio, con el aviso de que no la autoriza a operar equipos
```

### CP-PRA-02 · Un paso crítico por reforzar

**Actor:** Supervisor y trabajador · **Reglas:** RN-PRA-06, RN-PRA-07, RN-PRA-09 · **Prioridad:** Crítica

**Dado** Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro

**Pasos**

1. Pedro marca «A reforzar» en Libera y «Lo hizo bien» en los demás
2. Escribe qué debe mejorar y guarda
3. Rosa abre Inicio y Mi perfil

**Resultado esperado**

- Al marcar Libera ve «Detén la tarea. Corrijan este paso antes de seguir.»
- Pedro ve que Rosa debe reforzar y que la próxima práctica es en 7 días
- Rosa ve en los dos lugares el paso por reforzar, la nota de Pedro, la próxima fecha y «Repasar la lección»

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-02 @crítica @propuesto
  Escenario: Un paso crítico por reforzar
    Dado Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro
    Cuando Pedro marca «A reforzar» en Libera y «Lo hizo bien» en los demás
    Y Escribe qué debe mejorar y guarda
    Y Rosa abre Inicio y Mi perfil
    Entonces Al marcar Libera ve «Detén la tarea. Corrijan este paso antes de seguir.»
    Y Pedro ve que Rosa debe reforzar y que la próxima práctica es en 7 días
    Y Rosa ve en los dos lugares el paso por reforzar, la nota de Pedro, la próxima fecha y «Repasar la lección»
```

### CP-PRA-03 · Guardar una sola vez

**Actor:** Supervisor · **Reglas:** RN-PRA-06, RN-PRA-08 · **Prioridad:** Alta

**Dado** Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro

**Pasos**

1. Pedro marca los seis pasos y se corta la conexión al guardar
2. Vuelve la conexión y guarda de nuevo
3. La misma práctica se envía otras dos veces a la vez
4. Se envía otra práctica sin un paso

**Resultado esperado**

- Sin conexión, la pantalla conserva los seis pasos marcados
- Queda una sola práctica registrada
- La práctica incompleta responde 422 «Marca todos los pasos antes de guardar.»

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-03 @alta @propuesto
  Escenario: Guardar una sola vez
    Dado Rosa, de Lima, que aprobó Bloqueo y etiquetado, y su supervisor Pedro
    Cuando Pedro marca los seis pasos y se corta la conexión al guardar
    Y Vuelve la conexión y guarda de nuevo
    Y La misma práctica se envía otras dos veces a la vez
    Y Se envía otra práctica sin un paso
    Entonces Sin conexión, la pantalla conserva los seis pasos marcados
    Y Queda una sola práctica registrada
    Y La práctica incompleta responde 422 «Marca todos los pasos antes de guardar.»
```

### CP-PRA-04 · Plazo para demostrar

**Actor:** Trabajador · **Reglas:** RN-PRA-04 · **Prioridad:** Alta

**Dado** trabajadores que aprobaron en distintas fechas un curso con práctica y un plazo de 30 días

**Pasos**

1. Rosa aprobó hace 5 días
2. Luego se mira a quien aprobó hace 31 días
3. Luego se mira a quien aprobó antes de que se activara la práctica

**Resultado esperado**

- Rosa tiene 25 días más
- Quien aprobó hace 31 días sigue pendiente, marcada «Fuera de plazo», y puede seguir usando la plataforma
- Quien aprobó antes cuenta 30 días desde la activación
- Quien ya no tiene el certificado vigente no tiene práctica

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-04 @alta @propuesto
  Escenario: Plazo para demostrar
    Dado trabajadores que aprobaron en distintas fechas un curso con práctica y un plazo de 30 días
    Cuando Rosa aprobó hace 5 días
    Y Luego se mira a quien aprobó hace 31 días
    Y Luego se mira a quien aprobó antes de que se activara la práctica
    Entonces Rosa tiene 25 días más
    Y Quien aprobó hace 31 días sigue pendiente, marcada «Fuera de plazo», y puede seguir usando la plataforma
    Y Quien aprobó antes cuenta 30 días desde la activación
    Y Quien ya no tiene el certificado vigente no tiene práctica
```

### CP-PRA-05 · Vencimiento de una práctica demostrada

**Actor:** Sistema · **Reglas:** RN-PRA-02, RN-PRA-04, RN-PRA-07 · **Prioridad:** Media

**Dado** prácticas demostradas con vigencia de 1 año y de 6 meses

**Pasos**

1. Llega el último día de vigencia
2. Pasa el último día
3. Se revoca el certificado

**Resultado esperado**

- El último día sigue demostrada
- Al día siguiente vuelve a pendiente, con un plazo nuevo
- Con el certificado revocado deja de contar
- Cambiar la vigencia no cambia lo ya registrado

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-05 @media @propuesto
  Escenario: Vencimiento de una práctica demostrada
    Dado prácticas demostradas con vigencia de 1 año y de 6 meses
    Cuando Llega el último día de vigencia
    Y Pasa el último día
    Y Se revoca el certificado
    Entonces El último día sigue demostrada
    Y Al día siguiente vuelve a pendiente, con un plazo nuevo
    Y Con el certificado revocado deja de contar
    Y Cambiar la vigencia no cambia lo ya registrado
```

### CP-PRA-06 · Nadie registra la suya

**Actor:** Supervisor y admin de empresa · **Reglas:** RN-PRA-05 · **Prioridad:** Crítica

**Dado** Pedro, supervisor de Lima, y María, admin de empresa, que aprobaron Bloqueo y etiquetado

**Pasos**

1. Pedro intenta registrar la suya
2. María intenta registrar la suya
3. María registra la de Pedro

**Resultado esperado**

- Pedro ve la suya sin poder abrirla y la API responde 403 «Nadie registra su propia práctica.»
- María recibe el mismo 403
- La de Pedro queda demostrada

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-06 @crítica @propuesto
  Escenario: Nadie registra la suya
    Dado Pedro, supervisor de Lima, y María, admin de empresa, que aprobaron Bloqueo y etiquetado
    Cuando Pedro intenta registrar la suya
    Y María intenta registrar la suya
    Y María registra la de Pedro
    Entonces Pedro ve la suya sin poder abrirla y la API responde 403 «Nadie registra su propia práctica.»
    Y María recibe el mismo 403
    Y La de Pedro queda demostrada
```

### CP-PRA-07 · Cada uno en su alcance

**Actor:** Todos los roles · **Reglas:** RN-PRA-05, RN-SEG-08 · **Prioridad:** Crítica

**Dado** trabajadores de Lima, de Callao y de otra empresa que aprobaron Bloqueo y etiquetado

**Pasos**

1. El supervisor de Lima abre Prácticas
2. Intenta registrar al de Callao y al de otra empresa
3. Lo intentan un trabajador, el admin de aseguradora y el superadmin

**Resultado esperado**

- Solo ve a los de Lima
- Recibe 404 en los dos casos y no se guarda nada
- Los tres reciben 403 SIN_PERMISO

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-07 @crítica @propuesto
  Escenario: Cada uno en su alcance
    Dado trabajadores de Lima, de Callao y de otra empresa que aprobaron Bloqueo y etiquetado
    Cuando El supervisor de Lima abre Prácticas
    Y Intenta registrar al de Callao y al de otra empresa
    Y Lo intentan un trabajador, el admin de aseguradora y el superadmin
    Entonces Solo ve a los de Lima
    Y Recibe 404 en los dos casos y no se guarda nada
    Y Los tres reciben 403 SIN_PERMISO
```

### CP-PRA-08 · Configuración general y de la empresa

**Actor:** Admin aseguradora y admin de empresa · **Reglas:** RN-PRA-01 · **Prioridad:** Alta

**Dado** la configuración inicial de la práctica en una aseguradora con dos empresas

**Pasos**

1. El admin de aseguradora guarda la general con 60 días de plazo
2. María, admin de Andina, desactiva la suya
3. María vuelve a la general

**Resultado esperado**

- Antes de guardar, las dos empresas ven 30 días y Bloqueo y etiquetado
- Con la suya, los trabajadores de Andina no tienen práctica y los de la otra empresa tienen 60 días
- Al volver a la general, Andina tiene 60 días
- El supervisor recibe 403 SIN_PERMISO al pedir la configuración de la práctica

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-08 @alta @propuesto
  Escenario: Configuración general y de la empresa
    Dado la configuración inicial de la práctica en una aseguradora con dos empresas
    Cuando El admin de aseguradora guarda la general con 60 días de plazo
    Y María, admin de Andina, desactiva la suya
    Y María vuelve a la general
    Entonces Antes de guardar, las dos empresas ven 30 días y Bloqueo y etiquetado
    Y Con la suya, los trabajadores de Andina no tienen práctica y los de la otra empresa tienen 60 días
    Y Al volver a la general, Andina tiene 60 días
    Y El supervisor recibe 403 SIN_PERMISO al pedir la configuración de la práctica
```

### CP-PRA-09 · Solo registra el supervisor

**Actor:** Admin de empresa · **Reglas:** RN-PRA-02, RN-PRA-05 · **Prioridad:** Media

**Dado** la configuración de Andina con «Solo supervisor»

**Pasos**

1. María intenta registrar a Rosa
2. María registra a Pedro, que es supervisor
3. María guarda la configuración sin cursos y con 20 días de plazo

**Resultado esperado**

- Recibe 403 «En tu empresa, la práctica la registra el supervisor de la sede.»
- La de Pedro se guarda
- Responde 422 con «Elige al menos un curso.» y «Elige un plazo de 7, 15, 30 o 60 días.»

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-09 @media @propuesto
  Escenario: Solo registra el supervisor
    Dado la configuración de Andina con «Solo supervisor»
    Cuando María intenta registrar a Rosa
    Y María registra a Pedro, que es supervisor
    Y María guarda la configuración sin cursos y con 20 días de plazo
    Entonces Recibe 403 «En tu empresa, la práctica la registra el supervisor de la sede.»
    Y La de Pedro se guarda
    Y Responde 422 con «Elige al menos un curso.» y «Elige un plazo de 7, 15, 30 o 60 días.»
```

### CP-PRA-10 · Dónde reforzar

**Actor:** Admin de empresa, supervisor y admin aseguradora · **Reglas:** RN-PRA-09, RN-SEG-08 · **Prioridad:** Alta

**Dado** prácticas registradas en Lima y en Callao, con Libera por reforzar en Callao

**Pasos**

1. María abre los resultados de Prácticas
2. El supervisor de Lima abre los suyos
3. El admin de aseguradora pide el reporte

**Resultado esperado**

- María ve las dos sedes, primero la que tiene menos demostradas, y que Libera es el paso que más se refuerza
- El supervisor ve solo Lima
- El admin de aseguradora ve también la empresa de cada sede y ningún nombre de trabajador

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-10 @alta @propuesto
  Escenario: Dónde reforzar
    Dado prácticas registradas en Lima y en Callao, con Libera por reforzar en Callao
    Cuando María abre los resultados de Prácticas
    Y El supervisor de Lima abre los suyos
    Y El admin de aseguradora pide el reporte
    Entonces María ve las dos sedes, primero la que tiene menos demostradas, y que Libera es el paso que más se refuerza
    Y El supervisor ve solo Lima
    Y El admin de aseguradora ve también la empresa de cada sede y ningún nombre de trabajador
```

### CP-PRA-11 · Aviso de los lunes

**Actor:** Sistema · **Reglas:** RN-PRA-09, RN-NOT-02, RN-NOT-08 · **Prioridad:** Alta

**Dado** prácticas pendientes en Lima, con supervisor, y en Callao, sin supervisor

**Pasos**

1. Es lunes a las 08:00
2. La tarea vuelve a correr el mismo lunes y el martes
3. La empresa elige solo campana y llega otro lunes
4. La empresa desactiva la práctica y llega otro lunes

**Resultado esperado**

- El supervisor recibe las de Lima, sin la suya
- El admin de empresa recibe las de Callao y la del supervisor
- Cada uno recibe un solo correo y un aviso en la campana, sin nombres
- Con solo campana no sale correo, y desactivada no sale nada

**Nota:** Lo redactó PAX en T-170 (#621), con las reglas aprobadas por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-PRA-11 @alta @propuesto
  Escenario: Aviso de los lunes
    Dado prácticas pendientes en Lima, con supervisor, y en Callao, sin supervisor
    Cuando Es lunes a las 08:00
    Y La tarea vuelve a correr el mismo lunes y el martes
    Y La empresa elige solo campana y llega otro lunes
    Y La empresa desactiva la práctica y llega otro lunes
    Entonces El supervisor recibe las de Lima, sin la suya
    Y El admin de empresa recibe las de Callao y la del supervisor
    Y Cada uno recibe un solo correo y un aviso en la campana, sin nombres
    Y Con solo campana no sale correo, y desactivada no sale nada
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

**Nota:** P-148 (#294): al reabrir el enlace responde 410 ENLACE_VENCIDO «Esta encuesta ya fue respondida.». Un token inexistente, inválido o ajeno responde 404 NO_ENCONTRADO. GET · POST /e/{token} admiten 30 peticiones por minuto por IP; desde la 31, 429 LIMITE con Retry-After.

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

**Nota:** P-148 (#294): 410 ENLACE_VENCIDO «Este enlace venció.», también en GET · POST /me/encuestas/{envio_id}.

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

**Nota:** P-146 (#284): no se crea un segundo token. El recordatorio lleva a la encuesta dentro de la plataforma (/encuestas/{envio_id}), decisión de NOVIT del 24/12/2026 (T-135 #562); antes llevaba a «Mis certificados».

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

**Nota:** P-146 (#284): el informe lleva 1 Indicadores clave, 2 Distribución NPS, 3 Promedio por categoría de evaluación, 4 Cursos mejor y peor evaluados y 5 Comentarios destacados; sin tendencia ni recomendaciones.

```gherkin
  @CP-ENC-09 @media
  Escenario: Abrir informe PDF
    Dado Encuestas → Dashboard
    Cuando Pulsa «⬇ Informe PDF»
    Entonces Abre el informe con marca FeSeguros y «Plataforma operada por NOVIT Learning»
    Y Sección 3 con promedio por categoría de evaluación
```

### CP-ENC-10 · Cantidad de preguntas de la encuesta

**Actor:** Admin empresa · **Reglas:** RN-ENC-03 · **Prioridad:** Media · **Datos:** 0 · 7 · 10 · 11

**Dado** Encuestas → Configuración → Preguntas

**Pasos**

1. Guarda la encuesta sin preguntas
2. Guarda la encuesta con 11 preguntas
3. Agrega la pregunta 7 y guarda
4. Guarda con 10 preguntas
5. Abre la vista previa

**Resultado esperado**

- Con 0 y 11 responde 422
- Con 7 la pantalla avisa que se recomiendan 6 como máximo y permite guardar
- Con 10 se guarda
- El comentario libre aparece siempre al final

```gherkin
  @CP-ENC-10 @media
  Escenario: Cantidad de preguntas de la encuesta
    Dado Encuestas → Configuración → Preguntas
    Cuando Guarda la encuesta sin preguntas
    Y Guarda la encuesta con 11 preguntas
    Y Agrega la pregunta 7 y guarda
    Y Guarda con 10 preguntas
    Y Abre la vista previa
    Entonces Con 0 y 11 responde 422
    Y Con 7 la pantalla avisa que se recomiendan 6 como máximo y permite guardar
    Y Con 10 se guarda
    Y El comentario libre aparece siempre al final
```

### CP-ENC-11 · Cada disparador crea el envío

**Actor:** Sistema · **Reglas:** RN-ENC-04 · **Prioridad:** Alta · **Datos:** al_terminar_curso · al_aprobar_examen · al_emitir_certificado

**Dado** tres empresas, cada una con un solo disparador activo y distinto

**Pasos**

1. En cada empresa, un trabajador llega al 100 % de avance
2. Aprueba el examen
3. Se emite su certificado

**Resultado esperado**

- En la primera, el envío se crea al llegar al 100 %
- En la segunda, al aprobar
- En la tercera, al emitirse el certificado
- envio_encuesta.disparador guarda el que corresponde

**Nota:** varios disparadores activos a la vez ya están en CP-ENC-03.

```gherkin
  @CP-ENC-11 @alta
  Escenario: Cada disparador crea el envío
    Dado tres empresas, cada una con un solo disparador activo y distinto
    Cuando En cada empresa, un trabajador llega al 100 % de avance
    Y Aprueba el examen
    Y Se emite su certificado
    Entonces En la primera, el envío se crea al llegar al 100 %
    Y En la segunda, al aprobar
    Y En la tercera, al emitirse el certificado
    Y envio_encuesta.disparador guarda el que corresponde
```

### CP-ENC-12 · Cálculo del NPS

**Actor:** Admin empresa · **Reglas:** RN-ENC-10 · **Prioridad:** Alta · **Datos:** 10, 10, 9, 9, 9, 8, 8, 7, 6, 0

**Dado** una pregunta NPS con 10 respuestas: 10, 10, 9, 9, 9, 8, 8, 7, 6 y 0

**Pasos**

1. Abre el dashboard de encuestas

**Resultado esperado**

- NPS = 50 % promotores − 20 % detractores = 30
- Las respuestas de estrellas y caritas no cambian el NPS

```gherkin
  @CP-ENC-12 @alta
  Escenario: Cálculo del NPS
    Dado una pregunta NPS con 10 respuestas: 10, 10, 9, 9, 9, 8, 8, 7, 6 y 0
    Cuando Abre el dashboard de encuestas
    Entonces NPS = 50 % promotores − 20 % detractores = 30
    Y Las respuestas de estrellas y caritas no cambian el NPS
```

### CP-ENC-13 · Privacidad de las respuestas

**Actor:** Trabajador, admin empresa y admin aseguradora · **Reglas:** RN-ENC-11 · **Prioridad:** Crítica · **Datos:** Juan Quispe

**Dado** Juan Quispe respondió una encuesta con un comentario

**Pasos**

1. Otro trabajador llama a GET /v1/encuestas/resultados
2. El admin de Empresa Andina abre los resultados
3. El admin de otra empresa abre los suyos
4. El admin de aseguradora abre los resultados y genera el informe

**Resultado esperado**

- El trabajador recibe 403
- El admin de Empresa Andina ve el comentario firmado «Juan Q.»
- El admin de la otra empresa no ve nada de Empresa Andina
- El admin de aseguradora ve promedios, NPS e informe, sin comentarios ni respuestas individuales, tampoco en la respuesta de la API

**Nota:** el alcance del admin de aseguradora se decidió en #58.

```gherkin
  @CP-ENC-13 @crítica
  Escenario: Privacidad de las respuestas
    Dado Juan Quispe respondió una encuesta con un comentario
    Cuando Otro trabajador llama a GET /v1/encuestas/resultados
    Y El admin de Empresa Andina abre los resultados
    Y El admin de otra empresa abre los suyos
    Y El admin de aseguradora abre los resultados y genera el informe
    Entonces El trabajador recibe 403
    Y El admin de Empresa Andina ve el comentario firmado «Juan Q.»
    Y El admin de la otra empresa no ve nada de Empresa Andina
    Y El admin de aseguradora ve promedios, NPS e informe, sin comentarios ni respuestas individuales, tampoco en la respuesta de la API
```

### CP-ENC-14 · No se elimina una categoría con preguntas

**Actor:** Admin empresa · **Reglas:** RN-ENC-02 · **Prioridad:** Media

**Dado** la categoría «Instructor» con 1 pregunta y la categoría «Seguridad» sin preguntas

**Pasos**

1. María elimina «Instructor» y luego «Seguridad»
2. Crea la categoría «instructor» en minúsculas

**Resultado esperado**

- Eliminar «Instructor» responde 409 y no cambia nada
- «Seguridad» se elimina
- Crear «instructor» responde 409 porque ya existe

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-115 (#214).

```gherkin
  @CP-ENC-14 @media
  Escenario: No se elimina una categoría con preguntas
    Dado la categoría «Instructor» con 1 pregunta y la categoría «Seguridad» sin preguntas
    Cuando María elimina «Instructor» y luego «Seguridad»
    Y Crea la categoría «instructor» en minúsculas
    Entonces Eliminar «Instructor» responde 409 y no cambia nada
    Y «Seguridad» se elimina
    Y Crear «instructor» responde 409 porque ya existe
```

### CP-ENC-15 · Editar la encuesta con respuestas conserva los resultados

**Actor:** Admin empresa · **Reglas:** RN-ENC-09, RN-ENC-10 · **Prioridad:** Alta

**Dado** la encuesta de Andina con 10 respuestas y satisfacción 4.5 sobre 5

**Pasos**

1. María cambia el texto de una pregunta y borra otra

**Resultado esperado**

- Se crea una versión nueva de la encuesta y la anterior queda inactiva
- El dashboard sigue mostrando 4.5 para las 10 respuestas anteriores
- Un envío creado antes del cambio se responde con las preguntas con que se creó

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Versiones de la encuesta, P-115 (#214).

```gherkin
  @CP-ENC-15 @alta
  Escenario: Editar la encuesta con respuestas conserva los resultados
    Dado la encuesta de Andina con 10 respuestas y satisfacción 4.5 sobre 5
    Cuando María cambia el texto de una pregunta y borra otra
    Entonces Se crea una versión nueva de la encuesta y la anterior queda inactiva
    Y El dashboard sigue mostrando 4.5 para las 10 respuestas anteriores
    Y Un envío creado antes del cambio se responde con las preguntas con que se creó
```

### CP-ENC-16 · Una encuesta inactiva no crea envíos

**Actor:** Sistema · **Reglas:** RN-ENC-04, RN-ENC-05 · **Prioridad:** Media

**Dado** una empresa nueva con su encuesta inicial inactiva

**Pasos**

1. Un trabajador aprueba un curso
2. El admin activa la encuesta y otro trabajador aprueba

**Resultado esperado**

- El primero no recibe encuesta
- El segundo sí

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Encuesta inicial inactiva, P-115 (#214).

```gherkin
  @CP-ENC-16 @media
  Escenario: Una encuesta inactiva no crea envíos
    Dado una empresa nueva con su encuesta inicial inactiva
    Cuando Un trabajador aprueba un curso
    Y El admin activa la encuesta y otro trabajador aprueba
    Entonces El primero no recibe encuesta
    Y El segundo sí
```

### CP-ENC-17 · Compartir el resumen por WhatsApp sin datos privados

**Actor:** Admin empresa · **Reglas:** RN-ENC-11 · **Prioridad:** Media

**Dado** el dashboard de Encuestas de Andina con comentarios de trabajadores

**Pasos**

1. María pulsa «💬 Enviar por WhatsApp»

**Resultado esperado**

- Se abre WhatsApp con el NPS, la satisfacción y la tasa de respuesta del periodo
- El texto no lleva comentarios, nombres ni enlaces públicos
- La plataforma no registra ningún envío de WhatsApp

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-116 (#215).

```gherkin
  @CP-ENC-17 @media
  Escenario: Compartir el resumen por WhatsApp sin datos privados
    Dado el dashboard de Encuestas de Andina con comentarios de trabajadores
    Cuando María pulsa «💬 Enviar por WhatsApp»
    Entonces Se abre WhatsApp con el NPS, la satisfacción y la tasa de respuesta del periodo
    Y El texto no lleva comentarios, nombres ni enlaces públicos
    Y La plataforma no registra ningún envío de WhatsApp
```

### CP-ENC-18 · Responder la encuesta dentro de la plataforma

**Actor:** Trabajador · **Reglas:** RN-ENC-05, RN-ENC-07, RN-ENC-11 · **Prioridad:** Alta

**Dado** Juan Quispe aprueba EPP a las 22:00 y su envío de encuesta queda programado para las 07:00

**Pasos**

1. Pulsa «Responder encuesta del curso (1 min)» y responde todas las preguntas

**Resultado esperado**

- La respuesta queda con canal plataforma y el envío pasa a respondido
- A las 07:00 no sale el correo ni, después, el recordatorio
- El aviso desaparece de Mis certificados
- GET /v1/me/encuestas/{envio_id} de otro trabajador responde 404

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Respuesta dentro de la plataforma, P-114 (#213).

```gherkin
  @CP-ENC-18 @alta
  Escenario: Responder la encuesta dentro de la plataforma
    Dado Juan Quispe aprueba EPP a las 22:00 y su envío de encuesta queda programado para las 07:00
    Cuando Pulsa «Responder encuesta del curso (1 min)» y responde todas las preguntas
    Entonces La respuesta queda con canal plataforma y el envío pasa a respondido
    Y A las 07:00 no sale el correo ni, después, el recordatorio
    Y El aviso desaparece de Mis certificados
    Y GET /v1/me/encuestas/{envio_id} de otro trabajador responde 404
```

### CP-ENC-19 · Respuestas incompletas o fuera de rango

**Actor:** Trabajador · **Reglas:** RN-ENC-08 · **Prioridad:** Alta

**Dado** un enlace de encuesta vigente con una pregunta de estrellas, una de caritas y una NPS

**Pasos**

1. Envía estrellas 6, caritas 0, NPS 11
2. Envía sin responder la pregunta NPS
3. Envía un comentario de 1,001 caracteres
4. Envía estrellas 5, caritas 3, NPS 10 y un comentario de 1,000 caracteres

**Resultado esperado**

- Los tres primeros responden 422 y el envío sigue sin responder
- El último se guarda y el envío queda respondido

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Mensajes de P-148 (#294), 422 VALIDACION con un error por campo: «Responde todas las preguntas.», «Elige de 1 a 5 estrellas.», «Elige una de las 3 caritas.», «Elige un número del 0 al 10.», «El comentario puede tener hasta 1,000 caracteres.» y «La pregunta no es de esta encuesta.».

```gherkin
  @CP-ENC-19 @alta
  Escenario: Respuestas incompletas o fuera de rango
    Dado un enlace de encuesta vigente con una pregunta de estrellas, una de caritas y una NPS
    Cuando Envía estrellas 6, caritas 0, NPS 11
    Y Envía sin responder la pregunta NPS
    Y Envía un comentario de 1,001 caracteres
    Y Envía estrellas 5, caritas 3, NPS 10 y un comentario de 1,000 caracteres
    Entonces Los tres primeros responden 422 y el envío sigue sin responder
    Y El último se guarda y el envío queda respondido
```

### CP-ENC-20 · Reseña pública opcional al terminar la encuesta

**Actor:** Trabajador · **Reglas:** RN-ENC-11, RN-PRO-09 · **Prioridad:** Media

**Dado** Juan respondió la encuesta de EPP desde la plataforma

**Pasos**

1. Ve la invitación a publicar una reseña y la omite
2. Vuelve otro día y publica una reseña de 4 estrellas desde el detalle del curso

**Resultado esperado**

- Omitirla no cambia la encuesta respondida
- La reseña aparece en las reseñas públicas del curso, y las respuestas de la encuesta no

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-148 (#294): «★ Publicar una reseña del curso» lleva a /cursos/{id}?resena=1; por enlace, la plataforma pide iniciar sesión antes. La encuesta y la reseña siguen independientes.

```gherkin
  @CP-ENC-20 @media
  Escenario: Reseña pública opcional al terminar la encuesta
    Dado Juan respondió la encuesta de EPP desde la plataforma
    Cuando Ve la invitación a publicar una reseña y la omite
    Y Vuelve otro día y publica una reseña de 4 estrellas desde el detalle del curso
    Entonces Omitirla no cambia la encuesta respondida
    Y La reseña aparece en las reseñas públicas del curso, y las respuestas de la encuesta no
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

### CP-COM-05 · Límites de una publicación

**Actor:** Trabajador · **Reglas:** RN-COM-01 · **Prioridad:** Media · **Datos:** 0 · 1 · 2,000 · 2,001 caracteres · 5 MB

**Dado** el compositor de una comunidad de la que es miembro

**Pasos**

1. Publica una práctica sin texto y otra con 2,001 caracteres
2. Publica con una imagen GIF y con un JPG de 5.1 MB
3. Publica con 1 carácter, y con 2,000 y un PNG de 5 MB

**Resultado esperado**

- Las cuatro primeras responden 422 y no se publican
- Las dos últimas se publican

**Nota:** por tamaño, la API prevé 413 ARCHIVO_GRANDE, pero RN-COM-01 indica 422 y manda la regla. La imagen se sube con POST /comunidades/{id}/imagenes y responde 422 VALIDACION «La imagen debe ser JPG o PNG de hasta 5 MB.» (P-132, #253); ver CP-COM-16.

```gherkin
  @CP-COM-05 @media
  Escenario: Límites de una publicación
    Dado el compositor de una comunidad de la que es miembro
    Cuando Publica una práctica sin texto y otra con 2,001 caracteres
    Y Publica con una imagen GIF y con un JPG de 5.1 MB
    Y Publica con 1 carácter, y con 2,000 y un PNG de 5 MB
    Entonces Las cuatro primeras responden 422 y no se publican
    Y Las dos últimas se publican
```

### CP-COM-06 · Encuesta rápida: opciones y voto

**Actor:** Trabajador · **Reglas:** RN-COM-04 · **Prioridad:** Media · **Datos:** 1, 2, 4 y 5 opciones · 60 y 61 caracteres

**Dado** el compositor con el tipo «Encuesta»

**Pasos**

1. Publica con 1 opción, con 5 opciones y con una opción de 61 caracteres
2. Publica con 4 opciones de hasta 60 caracteres, sin cambiar el plazo
3. Otro miembro vota la opción 1 y luego cambia a la 3
4. Pasan 7 días y el miembro intenta cambiar a la opción 2
5. Intenta publicar encuestas con plazo de 0 y de 31 días

**Resultado esperado**

- Las tres primeras responden 422
- La de 4 opciones se publica y cierra a los 7 días
- El miembro tiene un solo voto, en la opción 3
- Después del cierre responde 409 CONFLICTO y su voto sigue en la 3
- Los plazos de 0 y 31 días responden 422

**Nota:** plazo de 1 a 30 días, 7 por defecto (#44). Los códigos 409 del cierre y 422 del plazo salen de «Códigos de error» de la API.

```gherkin
  @CP-COM-06 @media
  Escenario: Encuesta rápida: opciones y voto
    Dado el compositor con el tipo «Encuesta»
    Cuando Publica con 1 opción, con 5 opciones y con una opción de 61 caracteres
    Y Publica con 4 opciones de hasta 60 caracteres, sin cambiar el plazo
    Y Otro miembro vota la opción 1 y luego cambia a la 3
    Y Pasan 7 días y el miembro intenta cambiar a la opción 2
    Y Intenta publicar encuestas con plazo de 0 y de 31 días
    Entonces Las tres primeras responden 422
    Y La de 4 opciones se publica y cierra a los 7 días
    Y El miembro tiene un solo voto, en la opción 3
    Y Después del cierre responde 409 CONFLICTO y su voto sigue en la 3
    Y Los plazos de 0 y 31 días responden 422
```

### CP-COM-07 · Porcentaje de lectura de un anuncio

**Actor:** Admin empresa · **Reglas:** RN-COM-06 · **Prioridad:** Media · **Datos:** 4 de 10

**Dado** un anuncio con confirmación en una comunidad de 10 miembros

**Pasos**

1. 4 miembros pulsan «Leído»
2. Uno de ellos lo pulsa otra vez
3. El admin abre el anuncio

**Resultado esperado**

- Se guardan 4 lecturas, con su fecha
- El admin ve 40 % de lectura

**Nota:** el autor no cuenta en el total: lecturas ÷ miembros actuales sin contar al autor, redondeado a entero; lo ven el admin_empresa, el autor y los moderadores (P-132, #253). En este caso el autor no es miembro.

```gherkin
  @CP-COM-07 @media
  Escenario: Porcentaje de lectura de un anuncio
    Dado un anuncio con confirmación en una comunidad de 10 miembros
    Cuando 4 miembros pulsan «Leído»
    Y Uno de ellos lo pulsa otra vez
    Y El admin abre el anuncio
    Entonces Se guardan 4 lecturas, con su fecha
    Y El admin ve 40 % de lectura
```

### CP-COM-08 · Límites y niveles de los comentarios

**Actor:** Trabajador · **Reglas:** RN-COM-08 · **Prioridad:** Media · **Datos:** 0 · 1 · 1,000 · 1,001 caracteres

**Dado** una publicación con un comentario y una respuesta a ese comentario

**Pasos**

1. Comenta sin texto y con 1,001 caracteres
2. Comenta con 1 y con 1,000 caracteres
3. Responde al comentario
4. Intenta responder a la respuesta

**Resultado esperado**

- Sin texto y con 1,001 responde 422
- Con 1 y 1,000 se publica
- La respuesta al comentario se publica
- La respuesta de segundo nivel responde 422

```gherkin
  @CP-COM-08 @media
  Escenario: Límites y niveles de los comentarios
    Dado una publicación con un comentario y una respuesta a ese comentario
    Cuando Comenta sin texto y con 1,001 caracteres
    Y Comenta con 1 y con 1,000 caracteres
    Y Responde al comentario
    Y Intenta responder a la respuesta
    Entonces Sin texto y con 1,001 responde 422
    Y Con 1 y 1,000 se publica
    Y La respuesta al comentario se publica
    Y La respuesta de segundo nivel responde 422
```

### CP-COM-09 · Crear comunidades y nombrar moderadores

**Actor:** Admin empresa · **Reglas:** RN-COM-09 · **Prioridad:** Alta

**Dado** Empresa Andina sin comunidades

**Pasos**

1. Crea una comunidad de tema
2. Nombra moderador a un miembro
3. El moderador publica un anuncio
4. Un trabajador intenta crear una comunidad
5. El admin la archiva

**Resultado esperado**

- La comunidad se crea
- El moderador puede publicar el anuncio
- El trabajador recibe 403
- La comunidad queda archivada

**Nota:** decisión #44. Archivar y reactivar una comunidad (comunidad.estado, decisión #112) está en CP-COM-14 (#128).

```gherkin
  @CP-COM-09 @alta
  Escenario: Crear comunidades y nombrar moderadores
    Dado Empresa Andina sin comunidades
    Cuando Crea una comunidad de tema
    Y Nombra moderador a un miembro
    Y El moderador publica un anuncio
    Y Un trabajador intenta crear una comunidad
    Y El admin la archiva
    Entonces La comunidad se crea
    Y El moderador puede publicar el anuncio
    Y El trabajador recibe 403
    Y La comunidad queda archivada
```

### CP-COM-10 · Quién pertenece a cada comunidad

**Actor:** Sistema · **Reglas:** RN-COM-09 · **Prioridad:** Alta

**Dado** una comunidad abierta, una de la sede Planta Lima, una del curso ALT y una cerrada de tema

**Pasos**

1. Un trabajador pasa de Planta Lima a otra sede
2. Otro se matricula en ALT
3. El admin agrega a un tercero a la cerrada

**Resultado esperado**

- La abierta incluye a todos los usuarios activos de la empresa
- El primero sale de la comunidad de Planta Lima
- El segundo entra a la de ALT
- La cerrada solo tiene a quien agregó el admin

**Nota:** decisión #44.

```gherkin
  @CP-COM-10 @alta
  Escenario: Quién pertenece a cada comunidad
    Dado una comunidad abierta, una de la sede Planta Lima, una del curso ALT y una cerrada de tema
    Cuando Un trabajador pasa de Planta Lima a otra sede
    Y Otro se matricula en ALT
    Y El admin agrega a un tercero a la cerrada
    Entonces La abierta incluye a todos los usuarios activos de la empresa
    Y El primero sale de la comunidad de Planta Lima
    Y El segundo entra a la de ALT
    Y La cerrada solo tiene a quien agregó el admin
```

### CP-COM-11 · Revisar contenido reportado

**Actor:** Admin empresa · **Reglas:** RN-COM-07 · **Prioridad:** Media

**Dado** dos publicaciones ocultas, cada una por 3 reportes

**Pasos**

1. Abre la lista de contenido reportado
2. Descarta los reportes de la primera
3. Un trabajador que no es moderador intenta abrir esa lista

**Resultado esperado**

- Ve las dos publicaciones y sus motivos
- Los reportes de la primera quedan descartados y la publicación vuelve a mostrarse
- La segunda sigue oculta
- El trabajador recibe 403

**Nota:** decisión #44. La moderación del supervisor está en CP-COM-13.

```gherkin
  @CP-COM-11 @media
  Escenario: Revisar contenido reportado
    Dado dos publicaciones ocultas, cada una por 3 reportes
    Cuando Abre la lista de contenido reportado
    Y Descarta los reportes de la primera
    Y Un trabajador que no es moderador intenta abrir esa lista
    Entonces Ve las dos publicaciones y sus motivos
    Y Los reportes de la primera quedan descartados y la publicación vuelve a mostrarse
    Y La segunda sigue oculta
    Y El trabajador recibe 403
```

### CP-COM-12 · Ranking de colaboradores

**Actor:** Trabajador · **Reglas:** RN-COM-10 · **Prioridad:** Baja · **Datos:** 30 días

**Dado** Norma con 45 puntos de comunidad de hace 10 días y 100 de hace 40, y Juan con 60 de hace 5 días y 200 por cursos

**Pasos**

1. Abre el ranking

**Resultado esperado**

- Juan va primero con 60 y Norma después con 45
- No cuentan los puntos de hace más de 30 días ni los de otros motivos

**Nota:** decisión #44.

```gherkin
  @CP-COM-12 @baja
  Escenario: Ranking de colaboradores
    Dado Norma con 45 puntos de comunidad de hace 10 días y 100 de hace 40, y Juan con 60 de hace 5 días y 200 por cursos
    Cuando Abre el ranking
    Entonces Juan va primero con 60 y Norma después con 45
    Y No cuentan los puntos de hace más de 30 días ni los de otros motivos
```

### CP-COM-13 · El supervisor modera solo en su sede

**Actor:** Supervisor · **Reglas:** RN-COM-07, RN-SEG-08 · **Prioridad:** Alta

**Dado** un supervisor de Planta Lima, y una publicación oculta por 3 reportes en la comunidad de Planta Lima y otra en la de Unidad Minera Sur

**Pasos**

1. Abre la lista de contenido reportado
2. Descarta los reportes de la de Planta Lima
3. Intenta descartar los de la de Unidad Minera Sur por su id

**Resultado esperado**

- Solo ve la de Planta Lima
- Esa publicación vuelve a mostrarse
- La otra responde 404 NO_ENCONTRADO y sigue oculta

**Nota:** decisiones #44, #58 y #9. El supervisor modera solo las comunidades de tipo sede de su sede; en las de tema y de curso es un miembro más, salvo que el admin lo nombre moderador (P-132, #253).

```gherkin
  @CP-COM-13 @alta
  Escenario: El supervisor modera solo en su sede
    Dado un supervisor de Planta Lima, y una publicación oculta por 3 reportes en la comunidad de Planta Lima y otra en la de Unidad Minera Sur
    Cuando Abre la lista de contenido reportado
    Y Descarta los reportes de la de Planta Lima
    Y Intenta descartar los de la de Unidad Minera Sur por su id
    Entonces Solo ve la de Planta Lima
    Y Esa publicación vuelve a mostrarse
    Y La otra responde 404 NO_ENCONTRADO y sigue oculta
```

### CP-COM-14 · Archivar y reactivar una comunidad

**Actor:** Admin empresa · **Reglas:** RN-COM-09 · **Prioridad:** Media · **Datos:** Planta Lima

**Dado** la comunidad de la sede Planta Lima, activa y con publicaciones, y un trabajador de Planta Lima con puntos de comunidad

**Pasos**

1. Un supervisor de Planta Lima intenta archivarla
2. El admin la archiva
3. El trabajador y el supervisor listan sus comunidades
4. El admin lista las comunidades con el filtro estado = archivada
5. El trabajador intenta publicar, comentar y reportar en ella
6. Llega un trabajador nuevo a Planta Lima
7. El admin la reactiva

**Resultado esperado**

- El supervisor recibe 403 SIN_PERMISO
- La comunidad queda con estado archivada y archivada_en
- No aparece para el trabajador ni para el supervisor
- El admin la ve con su contenido, solo de lectura
- Publicar, comentar y reportar responden 409 CONFLICTO «Esta comunidad está archivada.»
- El trabajador nuevo no se agrega mientras está archivada
- El trabajador conserva sus puntos
- Al reactivarla vuelve a aparecer para el trabajador y puede publicar

**Nota:** propuesto por PAX y aprobado por NOVIT (#128). Decisiones #44 y #112.

```gherkin
  @CP-COM-14 @media
  Escenario: Archivar y reactivar una comunidad
    Dado la comunidad de la sede Planta Lima, activa y con publicaciones, y un trabajador de Planta Lima con puntos de comunidad
    Cuando Un supervisor de Planta Lima intenta archivarla
    Y El admin la archiva
    Y El trabajador y el supervisor listan sus comunidades
    Y El admin lista las comunidades con el filtro estado = archivada
    Y El trabajador intenta publicar, comentar y reportar en ella
    Y Llega un trabajador nuevo a Planta Lima
    Y El admin la reactiva
    Entonces El supervisor recibe 403 SIN_PERMISO
    Y La comunidad queda con estado archivada y archivada_en
    Y No aparece para el trabajador ni para el supervisor
    Y El admin la ve con su contenido, solo de lectura
    Y Publicar, comentar y reportar responden 409 CONFLICTO «Esta comunidad está archivada.»
    Y El trabajador nuevo no se agrega mientras está archivada
    Y El trabajador conserva sus puntos
    Y Al reactivarla vuelve a aparecer para el trabajador y puede publicar
```

### CP-COM-15 · El trabajador moderador revisa reportes solo donde modera

**Actor:** Trabajador · **Reglas:** RN-COM-07, RN-COM-09 · **Prioridad:** Alta · **Datos:** 3 reportes

**Dado** Norma, trabajadora nombrada moderadora de una comunidad de tema; en ella, una publicación de otro trabajador y una de Norma, ocultas por 3 reportes cada una; y una publicación oculta por 3 reportes en otra comunidad que Norma no modera

**Pasos**

1. Norma abre la lista de contenido reportado
2. Descarta los reportes de la publicación del otro trabajador
3. Intenta descartar los de la otra comunidad por su id
4. Intenta descartar los reportes de su propia publicación

**Resultado esperado**

- No ve la publicación de la comunidad que no modera
- La publicación del otro trabajador vuelve a mostrarse
- La de la otra comunidad responde 404 NO_ENCONTRADO y sigue oculta
- Su propia publicación responde 403 SIN_PERMISO y sigue oculta

**Nota:** propuesto por PAX y aprobado por NOVIT (#128). Decisiones #9, #44 y #113. La moderación del supervisor está en CP-COM-13.

```gherkin
  @CP-COM-15 @alta
  Escenario: El trabajador moderador revisa reportes solo donde modera
    Dado Norma, trabajadora nombrada moderadora de una comunidad de tema; en ella, una publicación de otro trabajador y una de Norma, ocultas por 3 reportes cada una; y una publicación oculta por 3 reportes en otra comunidad que Norma no modera
    Cuando Norma abre la lista de contenido reportado
    Y Descarta los reportes de la publicación del otro trabajador
    Y Intenta descartar los de la otra comunidad por su id
    Y Intenta descartar los reportes de su propia publicación
    Entonces No ve la publicación de la comunidad que no modera
    Y La publicación del otro trabajador vuelve a mostrarse
    Y La de la otra comunidad responde 404 NO_ENCONTRADO y sigue oculta
    Y Su propia publicación responde 403 SIN_PERMISO y sigue oculta
```

### CP-COM-16 · Foto de una práctica subida por el trabajador

**Actor:** Trabajador · **Reglas:** RN-COM-01, RN-COM-09 · **Prioridad:** Media · **Datos:** 2 MB · 5.1 MB · GIF renombrado a .jpg

**Dado** Norma, miembro de la comunidad de Planta Lima

**Pasos**

1. Sube una foto JPG de 2 MB con POST /v1/comunidades/{id}/imagenes y publica una práctica con ella
2. Sube un PNG de 5.1 MB y un archivo GIF renombrado a .jpg
3. Un trabajador que no es miembro intenta subir una foto a esa comunidad

**Resultado esperado**

- La práctica se publica con su foto, que se entrega con URL firmada
- El PNG grande y el GIF responden 422 «La imagen debe ser JPG o PNG de hasta 5 MB.»
- El que no es miembro recibe 404 NO_ENCONTRADO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-132 (#253), punto 1.

```gherkin
  @CP-COM-16 @media
  Escenario: Foto de una práctica subida por el trabajador
    Dado Norma, miembro de la comunidad de Planta Lima
    Cuando Sube una foto JPG de 2 MB con POST /v1/comunidades/{id}/imagenes y publica una práctica con ella
    Y Sube un PNG de 5.1 MB y un archivo GIF renombrado a .jpg
    Y Un trabajador que no es miembro intenta subir una foto a esa comunidad
    Entonces La práctica se publica con su foto, que se entrega con URL firmada
    Y El PNG grande y el GIF responden 422 «La imagen debe ser JPG o PNG de hasta 5 MB.»
    Y El que no es miembro recibe 404 NO_ENCONTRADO
```

### CP-COM-17 · Eliminar contenido propio

**Actor:** Trabajador · **Reglas:** RN-COM-09, RN-LOG-03 · **Prioridad:** Media · **Datos:** 15 puntos

**Dado** una pregunta de Norma con un comentario de Juan, y 15 puntos de comunidad de cada uno por ese contenido

**Pasos**

1. Juan intenta eliminar la pregunta de Norma
2. Juan elimina su comentario
3. Norma elimina su pregunta

**Resultado esperado**

- Juan recibe 403 SIN_PERMISO
- El comentario y la pregunta quedan con eliminado_en y la pregunta con estado eliminada
- Ya no aparecen en el feed
- Norma y Juan conservan sus 15 puntos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-132 (#253), punto 2; los puntos no se descuentan (RN-LOG-03, P-133 #254). Máquina de publicacion.estado en 08 (P-142, #271): eliminar lo ya eliminado responde 409 TRANSICION_INVALIDA.

```gherkin
  @CP-COM-17 @media
  Escenario: Eliminar contenido propio
    Dado una pregunta de Norma con un comentario de Juan, y 15 puntos de comunidad de cada uno por ese contenido
    Cuando Juan intenta eliminar la pregunta de Norma
    Y Juan elimina su comentario
    Y Norma elimina su pregunta
    Entonces Juan recibe 403 SIN_PERMISO
    Y El comentario y la pregunta quedan con eliminado_en y la pregunta con estado eliminada
    Y Ya no aparecen en el feed
    Y Norma y Juan conservan sus 15 puntos
```

### CP-COM-18 · Un comentario se oculta con 3 reportes

**Actor:** Trabajador · **Reglas:** RN-COM-07 · **Prioridad:** Media · **Datos:** 3 reportes

**Dado** un comentario de Juan con 2 reportes abiertos

**Pasos**

1. Un tercer miembro lo reporta
2. El segundo que lo reportó intenta reportarlo de nuevo
3. Juan intenta reportar su propio comentario

**Resultado esperado**

- El comentario queda con estado oculta y sale del feed, salvo para Juan, que ve «Oculto por moderación»
- El reporte repetido responde 409 «Ya reportaste este contenido.»
- Juan recibe 403 SIN_PERMISO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-132 (#253), puntos 3 y 4. Máquina de publicacion.estado en 08, que vale para comentario.estado (P-142, #271): publicada → oculta con 3 reportes abiertos.

```gherkin
  @CP-COM-18 @media
  Escenario: Un comentario se oculta con 3 reportes
    Dado un comentario de Juan con 2 reportes abiertos
    Cuando Un tercer miembro lo reporta
    Y El segundo que lo reportó intenta reportarlo de nuevo
    Y Juan intenta reportar su propio comentario
    Entonces El comentario queda con estado oculta y sale del feed, salvo para Juan, que ve «Oculto por moderación»
    Y El reporte repetido responde 409 «Ya reportaste este contenido.»
    Y Juan recibe 403 SIN_PERMISO
```

### CP-COM-19 · Fecha del evento y retiro de la asistencia

**Actor:** Admin empresa y trabajador · **Reglas:** RN-COM-05 · **Prioridad:** Baja

**Dado** el admin de Empresa Andina en el compositor de la comunidad de Planta Lima

**Pasos**

1. Publica un evento con fecha de ayer
2. Publica un evento para mañana sin cupos
3. Norma marca «Asistiré» y luego lo retira
4. Pasa la fecha del evento y Norma intenta marcar «Asistiré»

**Resultado esperado**

- El evento de ayer responde 422 «La fecha del evento debe ser futura.»
- El de mañana se publica sin límite de cupos
- Al retirarlo, Norma deja de contar en la asistencia
- Después de la fecha responde 409 «El evento ya pasó.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-132 (#253), punto 7.

```gherkin
  @CP-COM-19 @baja
  Escenario: Fecha del evento y retiro de la asistencia
    Dado el admin de Empresa Andina en el compositor de la comunidad de Planta Lima
    Cuando Publica un evento con fecha de ayer
    Y Publica un evento para mañana sin cupos
    Y Norma marca «Asistiré» y luego lo retira
    Y Pasa la fecha del evento y Norma intenta marcar «Asistiré»
    Entonces El evento de ayer responde 422 «La fecha del evento debe ser futura.»
    Y El de mañana se publica sin límite de cupos
    Y Al retirarlo, Norma deja de contar en la asistencia
    Y Después de la fecha responde 409 «El evento ya pasó.»
```

### CP-COM-20 · Las comunidades de otra empresa no existen para mí

**Actor:** Trabajador y admin empresa · **Reglas:** RN-SEG-08, RN-COM-09, RN-COM-10 · **Prioridad:** Crítica

**Dado** Empresa Andina y otra empresa de FeSeguros, cada una con una comunidad abierta y una publicación

**Pasos**

1. Un trabajador de Andina pide la comunidad, la publicación y el ranking de la otra empresa por su id
2. Un admin de Andina intenta nombrar moderador en la comunidad de la otra empresa

**Resultado esperado**

- Todas las peticiones responden 404 NO_ENCONTRADO
- GET /v1/comunidades y GET /v1/comunidades/ranking solo traen datos de Andina

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). Decisión #9; ranking por empresa de P-132 (#253), punto 9.

```gherkin
  @CP-COM-20 @crítica
  Escenario: Las comunidades de otra empresa no existen para mí
    Dado Empresa Andina y otra empresa de FeSeguros, cada una con una comunidad abierta y una publicación
    Cuando Un trabajador de Andina pide la comunidad, la publicación y el ranking de la otra empresa por su id
    Y Un admin de Andina intenta nombrar moderador en la comunidad de la otra empresa
    Entonces Todas las peticiones responden 404 NO_ENCONTRADO
    Y GET /v1/comunidades y GET /v1/comunidades/ranking solo traen datos de Andina
```

### CP-COM-21 · El supervisor modera la comunidad de la sede que supervisa aunque no sea miembro

**Actor:** Supervisor · **Reglas:** RN-COM-02, RN-COM-03, RN-COM-07, RN-COM-09, RN-SEG-08 · **Prioridad:** Alta

**Dado** una supervisora de Andina que trabaja en Planta Lima (usuario.sede_id) y supervisa Unidad Minera Sur (usuario_rol.sede_id), y una publicación oculta por 3 reportes en la comunidad de Unidad Minera Sur

**Pasos**

1. Abre Comunidades
2. En la comunidad de Unidad Minera Sur publica un anuncio y elige la mejor respuesta de una pregunta
3. Abre la lista de contenido reportado y descarta los reportes de la publicación oculta
4. En la comunidad de Planta Lima intenta publicar un anuncio

**Resultado esperado**

- Ve la comunidad de Unidad Minera Sur aunque no es miembro, y la de Planta Lima como miembro
- El anuncio se publica y la pregunta queda resuelta
- Ve el reporte de Unidad Minera Sur y la publicación vuelve a mostrarse
- En Planta Lima es un miembro más: el anuncio responde 403 SIN_PERMISO
- No aparece como miembro de la comunidad de Unidad Minera Sur

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-158 (#322). CP-COM-13 no cambia: en la semilla las dos sedes del supervisor coinciden.

```gherkin
  @CP-COM-21 @alta
  Escenario: El supervisor modera la comunidad de la sede que supervisa aunque no sea miembro
    Dado una supervisora de Andina que trabaja en Planta Lima (usuario.sede_id) y supervisa Unidad Minera Sur (usuario_rol.sede_id), y una publicación oculta por 3 reportes en la comunidad de Unidad Minera Sur
    Cuando Abre Comunidades
    Y En la comunidad de Unidad Minera Sur publica un anuncio y elige la mejor respuesta de una pregunta
    Y Abre la lista de contenido reportado y descarta los reportes de la publicación oculta
    Y En la comunidad de Planta Lima intenta publicar un anuncio
    Entonces Ve la comunidad de Unidad Minera Sur aunque no es miembro, y la de Planta Lima como miembro
    Y El anuncio se publica y la pregunta queda resuelta
    Y Ve el reporte de Unidad Minera Sur y la publicación vuelve a mostrarse
    Y En Planta Lima es un miembro más: el anuncio responde 403 SIN_PERMISO
    Y No aparece como miembro de la comunidad de Unidad Minera Sur
```

### CP-COM-22 · El curso y el reproductor llevan a la comunidad del curso y a la evaluación final

**Actor:** Trabajador · **Reglas:** RN-COM-09, RN-PRO-05 · **Prioridad:** Media

**Dado** un trabajador de Empresa Andina matriculado en «Trabajos en altura» (2 lecciones, la primera completada: avance 50 %), la comunidad de tipo curso de ese curso y «Espacios confinados», un curso sin comunidad en el que también está matriculado

**Pasos**

1. Abre el detalle de «Trabajos en altura» y pulsa «Ir a la comunidad»
2. Abre la primera lección del curso
3. Abre la última lección y la lee hasta el final
4. Pulsa «💬 Preguntar en la comunidad»
5. Vuelve a la última lección y pulsa «Rendir evaluación →»
6. Abre el detalle de «Espacios confinados» y una de sus lecciones

**Resultado esperado**

- El detalle muestra la tarjeta «Comunidad del curso» con el nombre de la comunidad y sus miembros
- «Ir a la comunidad» abre Comunidades con la comunidad del curso elegida
- Con avance 50 % la lección no ofrece «Rendir evaluación →»
- Al completar la última lección (avance 100 %) aparece «Rendir evaluación →»
- «Preguntar en la comunidad» abre Comunidades con la comunidad del curso elegida
- «Rendir evaluación →» lleva a la evaluación final del curso
- «Espacios confinados» no muestra la tarjeta «Comunidad del curso» ni «Preguntar en la comunidad»
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-74 (#419) a partir del pedido de NOVIT del 16/12/2026 de completar el portal frente al prototipo (`is.curso`, `is.player`). La comunidad del curso es la de tipo curso con `curso_id` de ese curso entre las que trae GET /comunidades; sin ella no se muestran la tarjeta ni el enlace. Sin ranking de participantes, sesiones en vivo ni prerrequisito del curso (excluidos). La evaluación misma la cubren CP-PRO-03 y CP-EVA-01. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-COM-22 @media
  Escenario: El curso y el reproductor llevan a la comunidad del curso y a la evaluación final
    Dado un trabajador de Empresa Andina matriculado en «Trabajos en altura» (2 lecciones, la primera completada: avance 50 %), la comunidad de tipo curso de ese curso y «Espacios confinados», un curso sin comunidad en el que también está matriculado
    Cuando Abre el detalle de «Trabajos en altura» y pulsa «Ir a la comunidad»
    Y Abre la primera lección del curso
    Y Abre la última lección y la lee hasta el final
    Y Pulsa «💬 Preguntar en la comunidad»
    Y Vuelve a la última lección y pulsa «Rendir evaluación →»
    Y Abre el detalle de «Espacios confinados» y una de sus lecciones
    Entonces El detalle muestra la tarjeta «Comunidad del curso» con el nombre de la comunidad y sus miembros
    Y «Ir a la comunidad» abre Comunidades con la comunidad del curso elegida
    Y Con avance 50 % la lección no ofrece «Rendir evaluación →»
    Y Al completar la última lección (avance 100 %) aparece «Rendir evaluación →»
    Y «Preguntar en la comunidad» abre Comunidades con la comunidad del curso elegida
    Y «Rendir evaluación →» lleva a la evaluación final del curso
    Y «Espacios confinados» no muestra la tarjeta «Comunidad del curso» ni «Preguntar en la comunidad»
    Y La pantalla funciona en 360 px de ancho
```

### CP-COM-23 · El reproductor muestra el historial de mis preguntas del curso

**Actor:** Trabajador · **Reglas:** RN-COM-09, RN-SEG-08 · **Prioridad:** Media

**Dado** Carlos y Rosa, trabajadores de Empresa Andina matriculados en «Trabajos en altura», que preguntaron en la comunidad de ese curso, y Carlos también en la comunidad «Seguridad en planta», una vez con ese curso relacionado y otra sin curso

**Pasos**

1. Carlos abre una lección de «Trabajos en altura»
2. Pulsa la pestaña «📋 Historial»
3. Pulsa su pregunta de «Seguridad en planta»
4. Pide GET /v1/comunidades/{id}/publicaciones con autor igual al id de Rosa

**Resultado esperado**

- La lección abre en «📝 Mis notas» y no pide el historial hasta abrir su pestaña
- El historial muestra sus 2 preguntas del curso, la más reciente primero, con su comunidad y «1 respuesta» en la que respondió Rosa
- No muestra la pregunta de Rosa ni la suya sin curso relacionado
- La pregunta abre Comunidades en «Seguridad en planta»
- La API responde 422 VALIDACION «El filtro autor solo admite «yo».»
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-84 (#439) a partir de P-178 (#433, punto 6), aprobada por NOVIT el 17/12/2026, con los detalles de P-182 (#450), aprobada el 20/12/2026. Prototipo `is.player`. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-COM-23 @media
  Escenario: El reproductor muestra el historial de mis preguntas del curso
    Dado Carlos y Rosa, trabajadores de Empresa Andina matriculados en «Trabajos en altura», que preguntaron en la comunidad de ese curso, y Carlos también en la comunidad «Seguridad en planta», una vez con ese curso relacionado y otra sin curso
    Cuando Carlos abre una lección de «Trabajos en altura»
    Y Pulsa la pestaña «📋 Historial»
    Y Pulsa su pregunta de «Seguridad en planta»
    Y Pide GET /v1/comunidades/{id}/publicaciones con autor igual al id de Rosa
    Entonces La lección abre en «📝 Mis notas» y no pide el historial hasta abrir su pestaña
    Y El historial muestra sus 2 preguntas del curso, la más reciente primero, con su comunidad y «1 respuesta» en la que respondió Rosa
    Y No muestra la pregunta de Rosa ni la suya sin curso relacionado
    Y La pregunta abre Comunidades en «Seguridad en planta»
    Y La API responde 422 VALIDACION «El filtro autor solo admite «yo».»
    Y La pantalla funciona en 360 px de ancho
```

### CP-COM-24 · El resumen de la comunidad dice quiénes moderan

**Actor:** Trabajador · **Reglas:** RN-COM-09 · **Prioridad:** Baja

**Dado** Carlos, trabajador de Empresa Andina, miembro de «Seguridad en planta», donde el admin nombró moderadores a Rosa Delgado y Juan Pérez, y de «Planta Lima», sin moderadores nombrados

**Pasos**

1. Carlos abre Comunidades y elige «Seguridad en planta»
2. Elige «Planta Lima»

**Resultado esperado**

- El resumen de «Seguridad en planta» muestra «Moderan: Juan Pérez, Rosa Delgado»
- El resumen de «Planta Lima» no muestra «Moderan:»
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-84 (#439) a partir de P-178 (#433, punto 7), aprobada por NOVIT el 17/12/2026, con los detalles de P-182 (#450), aprobada el 20/12/2026. Solo nombra a los moderadores que nombró el admin (miembro_comunidad.rol = moderador). Prototipo `is.comunidades`. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-COM-24 @baja
  Escenario: El resumen de la comunidad dice quiénes moderan
    Dado Carlos, trabajador de Empresa Andina, miembro de «Seguridad en planta», donde el admin nombró moderadores a Rosa Delgado y Juan Pérez, y de «Planta Lima», sin moderadores nombrados
    Cuando Carlos abre Comunidades y elige «Seguridad en planta»
    Y Elige «Planta Lima»
    Entonces El resumen de «Seguridad en planta» muestra «Moderan: Juan Pérez, Rosa Delgado»
    Y El resumen de «Planta Lima» no muestra «Moderan:»
    Y La pantalla funciona en 360 px de ancho
```

## Logros

### CP-LOG-01 · Puntos por lección, una vez por lección y matrícula

**Actor:** Trabajador y admin empresa · **Reglas:** RN-LOG-01 · **Prioridad:** Alta · **Datos:** +50

**Dado** Norma con SST en_curso y 0 puntos

**Pasos**

1. Completa la lección 1
2. Vuelve a abrirla y el reproductor la marca completada otra vez
3. Un admin abre la misma lección en vista previa

**Resultado esperado**

- Norma tiene 50 puntos con un solo movimiento «leccion»
- El admin no recibe puntos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254).

```gherkin
  @CP-LOG-01 @alta
  Escenario: Puntos por lección, una vez por lección y matrícula
    Dado Norma con SST en_curso y 0 puntos
    Cuando Completa la lección 1
    Y Vuelve a abrirla y el reproductor la marca completada otra vez
    Y Un admin abre la misma lección en vista previa
    Entonces Norma tiene 50 puntos con un solo movimiento «leccion»
    Y El admin no recibe puntos
```

### CP-LOG-02 · Puntos por curso aprobado

**Actor:** Trabajador · **Reglas:** RN-LOG-02, RN-LOG-05, RN-LOG-08 · **Prioridad:** Alta · **Datos:** 1,150 → 1,350 puntos

**Dado** Norma con 1,150 puntos en N3 «Practicante» y la evaluación final de SST pendiente

**Pasos**

1. Aprueba la evaluación final con 16
2. Después un admin revoca su certificado

**Resultado esperado**

- Recibe 200 puntos y queda con 1,350 en N4 «Prevencionista», con 250 para el N5
- Recibe en la campana el aviso de su nuevo nivel
- Al revocar el certificado conserva sus puntos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254).

```gherkin
  @CP-LOG-02 @alta
  Escenario: Puntos por curso aprobado
    Dado Norma con 1,150 puntos en N3 «Practicante» y la evaluación final de SST pendiente
    Cuando Aprueba la evaluación final con 16
    Y Después un admin revoca su certificado
    Entonces Recibe 200 puntos y queda con 1,350 en N4 «Prevencionista», con 250 para el N5
    Y Recibe en la campana el aviso de su nuevo nivel
    Y Al revocar el certificado conserva sus puntos
```

### CP-LOG-03 · Tope diario de puntos de comunidad

**Actor:** Trabajador · **Reglas:** RN-LOG-03 · **Prioridad:** Media · **Datos:** 5 × 15 = 75 puntos

**Dado** Juan sin puntos de comunidad hoy

**Pasos**

1. Publica 2 preguntas y escribe 4 comentarios antes de las 23:59 de Lima
2. Reacciona «útil» a 3 publicaciones y vota en una encuesta
3. Escribe un comentario a las 00:05 del día siguiente

**Resultado esperado**

- Recibe 75 puntos ese día, por los primeros 5 aportes
- Las reacciones y el voto no suman
- El comentario del día siguiente suma 15

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254). Los puntos los otorga HU-T09.

```gherkin
  @CP-LOG-03 @media
  Escenario: Tope diario de puntos de comunidad
    Dado Juan sin puntos de comunidad hoy
    Cuando Publica 2 preguntas y escribe 4 comentarios antes de las 23:59 de Lima
    Y Reacciona «útil» a 3 publicaciones y vota en una encuesta
    Y Escribe un comentario a las 00:05 del día siguiente
    Entonces Recibe 75 puntos ese día, por los primeros 5 aportes
    Y Las reacciones y el voto no suman
    Y El comentario del día siguiente suma 15
```

### CP-LOG-04 · Racha semanal

**Actor:** Sistema · **Reglas:** RN-LOG-04 · **Prioridad:** Media · **Datos:** 3 semanas · +100

**Dado** Juan con lecciones completadas 3 semanas seguidas, de lunes a domingo en hora de Lima

**Pasos**

1. Corre el job del lunes a las 00:15 al cerrar cada semana
2. Juan no completa ninguna lección la cuarta semana

**Resultado esperado**

- La primera semana no paga y la segunda y la tercera suman 100 puntos cada una
- Al cerrar la cuarta semana su racha vuelve a 0
- Correr de nuevo el job de la misma semana no duplica los puntos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254): único (usuario_id, semana) de registro_puntos.

```gherkin
  @CP-LOG-04 @media
  Escenario: Racha semanal
    Dado Juan con lecciones completadas 3 semanas seguidas, de lunes a domingo en hora de Lima
    Cuando Corre el job del lunes a las 00:15 al cerrar cada semana
    Y Juan no completa ninguna lección la cuarta semana
    Entonces La primera semana no paga y la segunda y la tercera suman 100 puntos cada una
    Y Al cerrar la cuarta semana su racha vuelve a 0
    Y Correr de nuevo el job de la misma semana no duplica los puntos
```

### CP-LOG-05 · Insignias que se otorgan una sola vez

**Actor:** Trabajador · **Reglas:** RN-LOG-06, RN-LOG-08 · **Prioridad:** Media · **Datos:** 3 de 9 insignias

**Dado** Norma sin insignias y con un curso obligatorio pendiente

**Pasos**

1. Aprueba su primer curso en el primer intento con 20
2. Aprueba otro curso a la primera

**Resultado esperado**

- Recibe «Primer certificado», «A la primera» y «Puntaje perfecto», cada una una sola vez y con su fecha
- Recibe un aviso en la campana por cada una, sin correo ni WhatsApp
- Logros muestra 3 de 9 insignias

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254). Con P-159 (#323) «Al día» se revisa también al emitirse un certificado: el curso obligatorio pendiente evita que Norma la reciba y el caso siga en 3 de 9 (T-47, #326).

```gherkin
  @CP-LOG-05 @media
  Escenario: Insignias que se otorgan una sola vez
    Dado Norma sin insignias y con un curso obligatorio pendiente
    Cuando Aprueba su primer curso en el primer intento con 20
    Y Aprueba otro curso a la primera
    Entonces Recibe «Primer certificado», «A la primera» y «Puntaje perfecto», cada una una sola vez y con su fecha
    Y Recibe un aviso en la campana por cada una, sin correo ni WhatsApp
    Y Logros muestra 3 de 9 insignias
```

### CP-LOG-06 · Puntos de lo hecho antes de la etapa 4

**Actor:** Sistema · **Reglas:** RN-LOG-07 · **Prioridad:** Media · **Datos:** 12 × 50 + 2 × 200 = 1,000

**Dado** Juan con 12 lecciones completadas y 2 cursos aprobados antes del despliegue de la etapa 4

**Pasos**

1. Corre el proceso único de RN-LOG-07
2. Corre otra vez por error

**Resultado esperado**

- Juan tiene 1,000 puntos (12 × 50 + 2 × 200) y las insignias que le corresponden
- No recibe avisos por ese proceso
- La segunda corrida no cambia nada

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254).

```gherkin
  @CP-LOG-06 @media
  Escenario: Puntos de lo hecho antes de la etapa 4
    Dado Juan con 12 lecciones completadas y 2 cursos aprobados antes del despliegue de la etapa 4
    Cuando Corre el proceso único de RN-LOG-07
    Y Corre otra vez por error
    Entonces Juan tiene 1,000 puntos (12 × 50 + 2 × 200) y las insignias que le corresponden
    Y No recibe avisos por ese proceso
    Y La segunda corrida no cambia nada
```

### CP-LOG-07 · Logros y rendimiento son solo propios

**Actor:** Trabajador y admin empresa · **Reglas:** RN-LOG-08, RN-SEG-08 · **Prioridad:** Alta

**Dado** Norma y Juan de Empresa Andina con puntos e insignias

**Pasos**

1. Norma abre Logros y Mi rendimiento
2. Pide GET /v1/me/logros?usuario_id= con el id de Juan
3. Un admin de Andina pide GET /v1/me/logros

**Resultado esperado**

- Norma ve solo sus puntos, nivel, racha, insignias, notas y horas
- Esa petición ignora el parámetro y devuelve solo los datos de Norma
- El admin sin rol trabajador recibe 403 SIN_PERMISO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-133 (#254) y P-134 (#255).

```gherkin
  @CP-LOG-07 @alta
  Escenario: Logros y rendimiento son solo propios
    Dado Norma y Juan de Empresa Andina con puntos e insignias
    Cuando Norma abre Logros y Mi rendimiento
    Y Pide GET /v1/me/logros?usuario_id= con el id de Juan
    Y Un admin de Andina pide GET /v1/me/logros
    Entonces Norma ve solo sus puntos, nivel, racha, insignias, notas y horas
    Y Esa petición ignora el parámetro y devuelve solo los datos de Norma
    Y El admin sin rol trabajador recibe 403 SIN_PERMISO
```

### CP-LOG-08 · Insignias «Al día» y «Colaborador destacado»

**Actor:** Trabajador · **Reglas:** RN-LOG-06, RN-LOG-07, RN-LOG-08, RN-COM-10, RN-REP-04 · **Prioridad:** Media

**Dado** en Andina, un trabajador que cumple todos sus cursos obligatorios (certificado vigente o por vencer), otro recién activado sin cursos obligatorios, uno en el top 10 del ranking con puntos de comunidad y otro sin puntos de comunidad

**Pasos**

1. Corre el job diario de las 00:30, hora de Lima
2. El recién activado recibe un curso obligatorio y lo aprueba
3. Corre otra vez el job
4. Corre el proceso retroactivo de RN-LOG-07 con los mismos datos

**Resultado esperado**

- El que cumple recibe «Al día» y el del top 10, «Colaborador destacado», cada uno con su aviso en la campana
- El recién activado no recibe «Al día» sin cursos obligatorios; la recibe al emitirse su certificado
- Quien no tiene puntos de comunidad no recibe «Colaborador destacado» aunque la empresa tenga menos de 10 personas con puntos
- Correr otra vez el job no duplica insignias ni avisos
- El proceso retroactivo otorga «Al día» sin avisos y no otorga «Colaborador destacado»

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-159 (#323). CP-LOG-05 sigue valiendo: Norma tiene un curso obligatorio pendiente.

```gherkin
  @CP-LOG-08 @media
  Escenario: Insignias «Al día» y «Colaborador destacado»
    Dado en Andina, un trabajador que cumple todos sus cursos obligatorios (certificado vigente o por vencer), otro recién activado sin cursos obligatorios, uno en el top 10 del ranking con puntos de comunidad y otro sin puntos de comunidad
    Cuando Corre el job diario de las 00:30, hora de Lima
    Y El recién activado recibe un curso obligatorio y lo aprueba
    Y Corre otra vez el job
    Y Corre el proceso retroactivo de RN-LOG-07 con los mismos datos
    Entonces El que cumple recibe «Al día» y el del top 10, «Colaborador destacado», cada uno con su aviso en la campana
    Y El recién activado no recibe «Al día» sin cursos obligatorios; la recibe al emitirse su certificado
    Y Quien no tiene puntos de comunidad no recibe «Colaborador destacado» aunque la empresa tenga menos de 10 personas con puntos
    Y Correr otra vez el job no duplica insignias ni avisos
    Y El proceso retroactivo otorga «Al día» sin avisos y no otorga «Colaborador destacado»
```

## Notificaciones

### CP-NOT-01 · Qué mensajes salen de noche

**Actor:** Sistema · **Reglas:** RN-NOT-02 · **Prioridad:** Alta · **Datos:** 20:59 · 21:00 · 22:30 · 06:59 (hora de Lima)

**Dado** el servicio de mensajes activo

**Pasos**

1. Se genera un recordatorio de curso a las 20:59
2. Se generan recordatorios a las 21:00, 22:30 y 06:59
3. A las 22:30, distintas personas piden su código 2FA, su código de activación, recuperar su PIN, recuperar su contraseña, verificar su correo y el reenvío de su enlace de activación

**Resultado esperado**

- El recordatorio de las 20:59 sale
- Los otros tres recordatorios no salen de noche y salen a las 07:00
- Los seis códigos y enlaces que pidió la propia persona salen a las 22:30

**Nota:** excepciones de #32. Activación y PIN se prueban en la etapa 3.

```gherkin
  @CP-NOT-01 @alta
  Escenario: Qué mensajes salen de noche
    Dado el servicio de mensajes activo
    Cuando Se genera un recordatorio de curso a las 20:59
    Y Se generan recordatorios a las 21:00, 22:30 y 06:59
    Y A las 22:30, distintas personas piden su código 2FA, su código de activación, recuperar su PIN, recuperar su contraseña, verificar su correo y el reenvío de su enlace de activación
    Entonces El recordatorio de las 20:59 sale
    Y Los otros tres recordatorios no salen de noche y salen a las 07:00
    Y Los seis códigos y enlaces que pidió la propia persona salen a las 22:30
```

### CP-NOT-02 · Reintentos ante fallo del proveedor

**Actor:** Sistema · **Reglas:** RN-NOT-03 · **Prioridad:** Alta · **Datos:** 1, 5 y 30 min

**Dado** un correo en cola y el proveedor respondiendo con error temporal

**Pasos**

1. El primer envío falla
2. Fallan también los reintentos

**Resultado esperado**

- Se reintenta 3 veces: al minuto, a los 5 y a los 30
- No hay un cuarto reintento
- El envío queda fallido, con el error guardado, y se ve en la bitácora

```gherkin
  @CP-NOT-02 @alta
  Escenario: Reintentos ante fallo del proveedor
    Dado un correo en cola y el proveedor respondiendo con error temporal
    Cuando El primer envío falla
    Y Fallan también los reintentos
    Entonces Se reintenta 3 veces: al minuto, a los 5 y a los 30
    Y No hay un cuarto reintento
    Y El envío queda fallido, con el error guardado, y se ve en la bitácora
```
**Nota:** usuario.correo_invalido_en (P-104, #202): bloquea todos los correos, también el 2FA y la recuperación (P-126, #227).
### CP-NOT-03 · Rebote permanente del correo

**Actor:** Sistema · **Reglas:** RN-NOT-03 · **Prioridad:** Media

**Dado** un correo enviado a una dirección que no existe

**Pasos**

1. El proveedor informa un rebote permanente

**Resultado esperado**

- El envío queda rebotado
- El correo del usuario queda marcado como no válido

**Nota:** el modelo no tiene un campo para marcar el correo como no válido; hay que agregarlo.

```gherkin
  @CP-NOT-03 @media
  Escenario: Rebote permanente del correo
    Dado un correo enviado a una dirección que no existe
    Cuando El proveedor informa un rebote permanente
    Entonces El envío queda rebotado
    Y El correo del usuario queda marcado como no válido
```

### CP-NOT-04 · WhatsApp solo con plantilla aprobada

**Actor:** Sistema · **Reglas:** RN-NOT-04 · **Prioridad:** Alta

**Dado** un trabajador con acepta_whatsapp = true y sin conversación en las últimas 24 horas

**Pasos**

1. Se genera un WhatsApp con una plantilla sin aprobar en Meta
2. Se genera un WhatsApp con una plantilla aprobada

**Resultado esperado**

- El primero no se envía
- El segundo se envía con la plantilla aprobada

**Nota:** el aviso sale por correo si la persona tiene un correo válido y, si no, queda solo en la app (P-105, #203). Ver CP-NOT-09.

```gherkin
  @CP-NOT-04 @alta
  Escenario: WhatsApp solo con plantilla aprobada
    Dado un trabajador con acepta_whatsapp = true y sin conversación en las últimas 24 horas
    Cuando Se genera un WhatsApp con una plantilla sin aprobar en Meta
    Y Se genera un WhatsApp con una plantilla aprobada
    Entonces El primero no se envía
    Y El segundo se envía con la plantilla aprobada
```

### CP-NOT-05 · Dar y retirar el consentimiento desde el perfil

**Actor:** Trabajador · **Reglas:** RN-NOT-05 · **Prioridad:** Alta

**Dado** un trabajador con celular, correo y acepta_whatsapp = false

**Pasos**

1. Acepta WhatsApp en su perfil
2. Se genera una notificación
3. Retira el consentimiento en su perfil
4. Se genera otra notificación

**Resultado esperado**

- Al aceptar, acepta_whatsapp = true y fecha_aceptacion_whatsapp guarda la fecha
- La primera sale por WhatsApp
- Al retirarlo, acepta_whatsapp = false
- La segunda sale por correo

**Nota:** #3 adelantó el consentimiento a la etapa 2. El que declara el admin en el alta está en CP-NOT-07 (#12).

```gherkin
  @CP-NOT-05 @alta
  Escenario: Dar y retirar el consentimiento desde el perfil
    Dado un trabajador con celular, correo y acepta_whatsapp = false
    Cuando Acepta WhatsApp en su perfil
    Y Se genera una notificación
    Y Retira el consentimiento en su perfil
    Y Se genera otra notificación
    Entonces Al aceptar, acepta_whatsapp = true y fecha_aceptacion_whatsapp guarda la fecha
    Y La primera sale por WhatsApp
    Y Al retirarlo, acepta_whatsapp = false
    Y La segunda sale por correo
```

### CP-NOT-06 · Respuesta «BAJA» por WhatsApp

**Actor:** Trabajador · **Reglas:** RN-NOT-05, RN-INT-06 · **Prioridad:** Alta · **Datos:** «BAJA»

**Dado** un trabajador con acepta_whatsapp = true

**Pasos**

1. Responde «BAJA» a un mensaje
2. El webhook de Meta entrega la respuesta
3. Se genera una notificación

**Resultado esperado**

- acepta_whatsapp = false
- La notificación no sale por WhatsApp

```gherkin
  @CP-NOT-06 @alta
  Escenario: Respuesta «BAJA» por WhatsApp
    Dado un trabajador con acepta_whatsapp = true
    Cuando Responde «BAJA» a un mensaje
    Y El webhook de Meta entrega la respuesta
    Y Se genera una notificación
    Entonces acepta_whatsapp = false
    Y La notificación no sale por WhatsApp
```

### CP-NOT-07 · Consentimiento declarado por el admin

**Actor:** Admin empresa · **Reglas:** RN-NOT-05 · **Prioridad:** Alta

**Dado** el alta de un trabajador con celular

**Pasos**

1. Marca «El trabajador aceptó recibir WhatsApp» y guarda
2. Importa otro trabajador con «acepta WhatsApp» en Sí
3. El trabajador retira el consentimiento en su perfil

**Resultado esperado**

- En los dos casos se guardan acepta_whatsapp, la fecha y quién lo registró
- Al retirarlo, acepta_whatsapp = false

**Nota:** decisión #12.

```gherkin
  @CP-NOT-07 @alta
  Escenario: Consentimiento declarado por el admin
    Dado el alta de un trabajador con celular
    Cuando Marca «El trabajador aceptó recibir WhatsApp» y guarda
    Y Importa otro trabajador con «acepta WhatsApp» en Sí
    Y El trabajador retira el consentimiento en su perfil
    Entonces En los dos casos se guardan acepta_whatsapp, la fecha y quién lo registró
    Y Al retirarlo, acepta_whatsapp = false
```

### CP-NOT-08 · Sin correo ni WhatsApp, solo la notificación en la app

**Actor:** Sistema · **Reglas:** RN-NOT-01 · **Prioridad:** Media

**Dado** un trabajador activo sin correo y sin WhatsApp aceptado, con un certificado que pasa a por vencer

**Pasos**

1. Corre el job diario y llegan las 07:00

**Resultado esperado**

- No se crea ningún envío de correo ni de WhatsApp
- El trabajador ve el aviso en la campana al ingresar

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). El «Dado» dice «activo» (antes, pre_matriculado): un trabajador pre-matriculado no ingresa ni puede tener un certificado (RN-ACT-01); ingresa con DNI y PIN y no registró correo (P-131, #248).

```gherkin
  @CP-NOT-08 @media
  Escenario: Sin correo ni WhatsApp, solo la notificación en la app
    Dado un trabajador activo sin correo y sin WhatsApp aceptado, con un certificado que pasa a por vencer
    Cuando Corre el job diario y llegan las 07:00
    Entonces No se crea ningún envío de correo ni de WhatsApp
    Y El trabajador ve el aviso en la campana al ingresar
```

### CP-NOT-09 · Un WhatsApp que no puede salir va por correo

**Actor:** Sistema · **Reglas:** RN-NOT-01, RN-NOT-03, RN-NOT-04 · **Prioridad:** Media

**Dado** Norma con correo y acepta_whatsapp = true, y la plantilla de WhatsApp del aviso de por vencer sin aprobar en Meta

**Pasos**

1. Se genera su aviso de por vencer
2. Se aprueba la plantilla y se genera otro aviso
3. Meta rechaza ese WhatsApp con un error del proveedor tres veces

**Resultado esperado**

- El primer aviso sale por correo y la actividad de WhatsApp registra la plantilla sin aprobar
- El segundo se intenta por WhatsApp
- Tras 3 reintentos queda fallido y no se reenvía por correo

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). P-105 (#203).

```gherkin
  @CP-NOT-09 @media
  Escenario: Un WhatsApp que no puede salir va por correo
    Dado Norma con correo y acepta_whatsapp = true, y la plantilla de WhatsApp del aviso de por vencer sin aprobar en Meta
    Cuando Se genera su aviso de por vencer
    Y Se aprueba la plantilla y se genera otro aviso
    Y Meta rechaza ese WhatsApp con un error del proveedor tres veces
    Entonces El primer aviso sale por correo y la actividad de WhatsApp registra la plantilla sin aprobar
    Y El segundo se intenta por WhatsApp
    Y Tras 3 reintentos queda fallido y no se reenvía por correo
```

### CP-NOT-10 · Matrícula creada dispara su automatización una sola vez

**Actor:** Sistema · **Reglas:** RN-NOT-01 · **Prioridad:** Alta

**Dado** la automatización activa «Bienvenida al curso» de Andina, evento matricula_creada con 0 días

**Pasos**

1. María matricula a Juan Quispe (activo, con correo y sin WhatsApp) en EPP a las 10:00
2. La cola entrega el evento dos veces

**Resultado esperado**

- Juan recibe un solo correo con la plantilla de ese evento
- La bitácora de envíos muestra un envío «enviado» por correo
- Una matrícula de un trabajador pre_matriculado no genera envío

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Eventos y una sola vez por matrícula, P-112 (#211).

```gherkin
  @CP-NOT-10 @alta
  Escenario: Matrícula creada dispara su automatización una sola vez
    Dado la automatización activa «Bienvenida al curso» de Andina, evento matricula_creada con 0 días
    Cuando María matricula a Juan Quispe (activo, con correo y sin WhatsApp) en EPP a las 10:00
    Y La cola entrega el evento dos veces
    Entonces Juan recibe un solo correo con la plantilla de ese evento
    Y La bitácora de envíos muestra un envío «enviado» por correo
    Y Una matrícula de un trabajador pre_matriculado no genera envío
```

### CP-NOT-11 · Inactividad después de N días

**Actor:** Sistema · **Reglas:** RN-NOT-01 · **Prioridad:** Alta

**Dado** la automatización activa «Te extrañamos», evento inactividad con 7 días; Juan con EPP en curso y su último avance hace 7 días, y Rosa con su último avance hace 6 días

**Pasos**

1. Corre el job de las 07:00
2. Vuelve a correr al día siguiente sin que Juan avance

**Resultado esperado**

- Juan recibe un solo mensaje y Rosa ninguno

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-112 (#211).

```gherkin
  @CP-NOT-11 @alta
  Escenario: Inactividad después de N días
    Dado la automatización activa «Te extrañamos», evento inactividad con 7 días
    Y Juan con EPP en curso y su último avance hace 7 días, y Rosa con su último avance hace 6 días
    Cuando Corre el job de las 07:00
    Y Vuelve a correr al día siguiente sin que Juan avance
    Entonces Juan recibe un solo mensaje y Rosa ninguno
```

### CP-NOT-12 · Curso por vencer según la fecha límite

**Actor:** Sistema · **Reglas:** RN-NOT-01 · **Prioridad:** Media

**Dado** la automatización activa evento curso_por_vencer con 3 días; Juan con SST en curso y fecha límite 15/01/2027, y Rosa con SST aprobado y la misma fecha límite

**Pasos**

1. Corre el job del 12/01/2027 a las 07:00

**Resultado esperado**

- Juan recibe el recordatorio y Rosa no

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-112 (#211).

```gherkin
  @CP-NOT-12 @media
  Escenario: Curso por vencer según la fecha límite
    Dado la automatización activa evento curso_por_vencer con 3 días
    Y Juan con SST en curso y fecha límite 15/01/2027, y Rosa con SST aprobado y la misma fecha límite
    Cuando Corre el job del 12/01/2027 a las 07:00
    Entonces Juan recibe el recordatorio y Rosa no
```

### CP-NOT-13 · Validaciones y desactivación de una automatización

**Actor:** Admin empresa · **Reglas:**  · **Prioridad:** Media

**Dado** el editor de automatizaciones de Andina

**Pasos**

1. Guarda una automatización de inactividad sin días y otra con 91 días
2. Desactiva «Te extrañamos» y corre el job

**Resultado esperado**

- Las dos primeras responden 422
- La automatización desactivada no envía nada

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Rango de días de P-112 (#211).

```gherkin
  @CP-NOT-13 @media
  Escenario: Validaciones y desactivación de una automatización
    Dado el editor de automatizaciones de Andina
    Cuando Guarda una automatización de inactividad sin días y otra con 91 días
    Y Desactiva «Te extrañamos» y corre el job
    Entonces Las dos primeras responden 422
    Y La automatización desactivada no envía nada
```

### CP-NOT-14 · Automatizaciones y bitácora solo de la propia empresa

**Actor:** Admin empresa y supervisor · **Reglas:** RN-SEG-08 · **Prioridad:** Alta

**Dado** una automatización y envíos de otra empresa

**Pasos**

1. María pide GET /v1/automatizaciones, GET /v1/envios y PATCH /v1/automatizaciones/{id} de la otra empresa
2. Un supervisor de Andina pide GET /v1/automatizaciones

**Resultado esperado**

- María no ve nada de la otra empresa y el PATCH responde 404 NO_ENCONTRADO
- El supervisor recibe 403 SIN_PERMISO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-NOT-14 @alta
  Escenario: Automatizaciones y bitácora solo de la propia empresa
    Dado una automatización y envíos de otra empresa
    Cuando María pide GET /v1/automatizaciones, GET /v1/envios y PATCH /v1/automatizaciones/{id} de la otra empresa
    Y Un supervisor de Andina pide GET /v1/automatizaciones
    Entonces María no ve nada de la otra empresa y el PATCH responde 404 NO_ENCONTRADO
    Y El supervisor recibe 403 SIN_PERMISO
```

### CP-NOT-15 · El canal de la automatización sale del consentimiento

**Actor:** Sistema · **Reglas:** RN-NOT-01, RN-NOT-02, RN-NOT-04 · **Prioridad:** Alta

**Dado** la automatización activa evento curso_desaprobado con 0 días, con su plantilla de WhatsApp aprobada y activa; Juan aceptó WhatsApp, Rosa solo tiene correo y Pedro no tiene correo ni WhatsApp

**Pasos**

1. Los tres quedan desaprobados a las 22:30

**Resultado esperado**

- A las 07:00 Juan recibe un WhatsApp, Rosa un correo y Pedro solo la notificación en la app

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Canal por envío, P-113 (#212) y P-105 (#203).

```gherkin
  @CP-NOT-15 @alta
  Escenario: El canal de la automatización sale del consentimiento
    Dado la automatización activa evento curso_desaprobado con 0 días, con su plantilla de WhatsApp aprobada y activa
    Y Juan aceptó WhatsApp, Rosa solo tiene correo y Pedro no tiene correo ni WhatsApp
    Cuando Los tres quedan desaprobados a las 22:30
    Entonces A las 07:00 Juan recibe un WhatsApp, Rosa un correo y Pedro solo la notificación en la app
```

### CP-NOT-16 · Recordatorio manual desde Usuarios, por el canal de RN-NOT-01 y uno al día

**Actor:** Admin de empresa · **Reglas:** RN-NOT-07, RN-NOT-01, RN-NOT-02, RN-ACT-06 · **Prioridad:** Alta

**Dado** María, admin de Empresa Andina, con WhatsApp conectado y la plantilla recordatorio_manual aprobada; Juan aceptó WhatsApp y tiene un curso en curso, Rosa solo tiene correo y un curso sin iniciar, Norma está pre-matriculada con WhatsApp aceptado y un curso sin iniciar, y Carlos tiene todos sus cursos aprobados

**Pasos**

1. En Usuarios elige a Juan, Rosa, Norma y Carlos, pulsa «Enviar recordatorio» y confirma
2. Elige otra vez a Juan y pulsa «Enviar recordatorio» el mismo día

**Resultado esperado**

- Ve «Enviamos el recordatorio a 2 trabajadores.» y, en «No se envió a:», «Norma Quispe: Aún no activa su cuenta.» y «Carlos Quispe: No tiene cursos pendientes.»
- A Juan le sale el recordatorio por WhatsApp y a Rosa por correo, con el mensaje fijo recordatorio_manual, y los dos ven «Tu empresa te recuerda completar tus cursos pendientes.» en la campana
- Norma no recibe ningún WhatsApp, correo ni aviso en la campana
- El segundo envío muestra «No se envió ningún recordatorio.» con «Juan Quispe: Ya recibió un recordatorio hoy.» y no sale otro mensaje
- Cada recordatorio enviado queda en registro_auditoria como usuario.recordatorio

**Nota:** Lo redactó PAX en T-79 (#434) a partir de P-178 (#433, punto 1), aprobada por NOVIT el 17/12/2026. Destinatarios, motivos, textos y permiso según la propuesta de P-180 (#443). Nunca a quien no activó su cuenta: la activación va solo por correo (RN-ACT-06, CP-ACT-16). De 21:00 a 07:00 el mensaje espera a las 07:00 (RN-NOT-02). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-NOT-16 @alta
  Escenario: Recordatorio manual desde Usuarios, por el canal de RN-NOT-01 y uno al día
    Dado María, admin de Empresa Andina, con WhatsApp conectado y la plantilla recordatorio_manual aprobada; Juan aceptó WhatsApp y tiene un curso en curso, Rosa solo tiene correo y un curso sin iniciar, Norma está pre-matriculada con WhatsApp aceptado y un curso sin iniciar, y Carlos tiene todos sus cursos aprobados
    Cuando En Usuarios elige a Juan, Rosa, Norma y Carlos, pulsa «Enviar recordatorio» y confirma
    Y Elige otra vez a Juan y pulsa «Enviar recordatorio» el mismo día
    Entonces Ve «Enviamos el recordatorio a 2 trabajadores.» y, en «No se envió a:», «Norma Quispe: Aún no activa su cuenta.» y «Carlos Quispe: No tiene cursos pendientes.»
    Y A Juan le sale el recordatorio por WhatsApp y a Rosa por correo, con el mensaje fijo recordatorio_manual, y los dos ven «Tu empresa te recuerda completar tus cursos pendientes.» en la campana
    Y Norma no recibe ningún WhatsApp, correo ni aviso en la campana
    Y El segundo envío muestra «No se envió ningún recordatorio.» con «Juan Quispe: Ya recibió un recordatorio hoy.» y no sale otro mensaje
    Y Cada recordatorio enviado queda en registro_auditoria como usuario.recordatorio
```

### CP-NOT-17 · Recordatorios solo de la propia empresa y de quien puede enviarlos

**Actor:** Admin de empresa · **Reglas:** RN-NOT-07, RN-SEG-08 · **Prioridad:** Alta

**Dado** Rosa de Empresa Andina con un curso pendiente, José de otra empresa con un curso pendiente y un supervisor de Andina

**Pasos**

1. María pide POST /v1/recordatorios con Rosa y José
2. María pide POST /v1/recordatorios con una lista vacía
3. El supervisor pide POST /v1/recordatorios con Rosa

**Resultado esperado**

- El primer pedido responde 404 NO_ENCONTRADO y no se envía a nadie, tampoco a Rosa
- El segundo responde 422 VALIDACION «Elige al menos un trabajador.»
- El supervisor recibe 403 SIN_PERMISO

**Nota:** Lo redactó PAX en T-79 (#434). Envían el admin de empresa (su empresa) y el superadmin, con automatizacion.gestionar (P-180 #443, punto 2). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-NOT-17 @alta
  Escenario: Recordatorios solo de la propia empresa y de quien puede enviarlos
    Dado Rosa de Empresa Andina con un curso pendiente, José de otra empresa con un curso pendiente y un supervisor de Andina
    Cuando María pide POST /v1/recordatorios con Rosa y José
    Y María pide POST /v1/recordatorios con una lista vacía
    Y El supervisor pide POST /v1/recordatorios con Rosa
    Entonces El primer pedido responde 404 NO_ENCONTRADO y no se envía a nadie, tampoco a Rosa
    Y El segundo responde 422 VALIDACION «Elige al menos un trabajador.»
    Y El supervisor recibe 403 SIN_PERMISO
```

### CP-NOT-18 · Recordar desde Reportes y Certificados

**Actor:** Admin de empresa · **Reglas:** RN-NOT-07, RN-REP-04 · **Prioridad:** Media

**Dado** Empresa Andina con el curso obligatorio «Uso correcto de EPP»: Juan lo tiene desaprobado, Rosa en curso con la fecha límite vencida, Pedro aprobado con su certificado vigente y Elena con su certificado por vencer y su recertificación sin iniciar

**Pasos**

1. María abre Reportes, pulsa «Recordar a todos» y confirma
2. Pulsa 💬 en la fila de Pedro y confirma
3. Abre Certificados, pulsa «Recordar a los pendientes» y confirma

**Resultado esperado**

- «Recordar a todos» pregunta por 2 trabajadores atrasados o vencidos y envía el recordatorio a Juan y Rosa
- 💬 en la fila de Pedro muestra «Pedro Quispe: No tiene cursos pendientes.»
- «Recordar a los pendientes» envía el recordatorio solo a Elena
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-79 (#434). «Recordar a todos» va a los atrasados o vencidos de la lista filtrada (RN-REP-04) y «Recordar a los pendientes», a los trabajadores con certificados por vencer o vencidos que cumplen los filtros (P-180 #443, punto 6). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-NOT-18 @media
  Escenario: Recordar desde Reportes y Certificados
    Dado Empresa Andina con el curso obligatorio «Uso correcto de EPP»: Juan lo tiene desaprobado, Rosa en curso con la fecha límite vencida, Pedro aprobado con su certificado vigente y Elena con su certificado por vencer y su recertificación sin iniciar
    Cuando María abre Reportes, pulsa «Recordar a todos» y confirma
    Y Pulsa 💬 en la fila de Pedro y confirma
    Y Abre Certificados, pulsa «Recordar a los pendientes» y confirma
    Entonces «Recordar a todos» pregunta por 2 trabajadores atrasados o vencidos y envía el recordatorio a Juan y Rosa
    Y 💬 en la fila de Pedro muestra «Pedro Quispe: No tiene cursos pendientes.»
    Y «Recordar a los pendientes» envía el recordatorio solo a Elena
    Y La pantalla funciona en 360 px de ancho
```

### CP-NOT-19 · Cada rol gestiona sus plantillas de correo

**Actor:** Superadmin, admin de aseguradora y admin de empresa · **Reglas:** RN-NOT-08, RN-SEG-08 · **Prioridad:** Alta

**Dado** Empresa Andina y otra empresa de FeSeguros, con las plantillas del catálogo

**Pasos**

1. El superadmin, el admin de aseguradora, María (admin de Andina) y un supervisor piden GET /v1/plantillas-correo
2. María desactiva «Restablecer contraseña», que es fija
3. María cambia el asunto de «Curso desaprobado»
4. María desactiva «Curso desaprobado»

**Resultado esperado**

- El superadmin recibe 60 plantillas, el admin de aseguradora solo las suyas y las de todos, y María, las del trabajador, el supervisor, las suyas y las de todos
- El supervisor recibe 403 SIN_PERMISO
- Desactivar la fija responde 409 «Este correo es de seguridad y acceso: no se puede desactivar.»
- Cambiar el asunto responde 403 SIN_PERMISO
- «Curso desaprobado» queda inactiva solo en Andina: en la otra empresa sigue activa

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-19 @alta @propuesto
  Escenario: Cada rol gestiona sus plantillas de correo
    Dado Empresa Andina y otra empresa de FeSeguros, con las plantillas del catálogo
    Cuando El superadmin, el admin de aseguradora, María (admin de Andina) y un supervisor piden GET /v1/plantillas-correo
    Y María desactiva «Restablecer contraseña», que es fija
    Y María cambia el asunto de «Curso desaprobado»
    Y María desactiva «Curso desaprobado»
    Entonces El superadmin recibe 60 plantillas, el admin de aseguradora solo las suyas y las de todos, y María, las del trabajador, el supervisor, las suyas y las de todos
    Y El supervisor recibe 403 SIN_PERMISO
    Y Desactivar la fija responde 409 «Este correo es de seguridad y acceso: no se puede desactivar.»
    Y Cambiar el asunto responde 403 SIN_PERMISO
    Y «Curso desaprobado» queda inactiva solo en Andina: en la otra empresa sigue activa
```

### CP-NOT-20 · Correo desactivado: queda la campana

**Actor:** Sistema · **Reglas:** RN-NOT-08 · **Prioridad:** Alta

**Dado** María, admin de Empresa Andina, desactivó el correo «Recordatorio de la empresa» y Juan, con correo, tiene un curso pendiente

**Pasos**

1. María envía un recordatorio a Juan

**Resultado esperado**

- No sale ningún correo a Juan
- Juan ve «Tu empresa te recuerda completar tus cursos pendientes.» en la campana

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-20 @alta @propuesto
  Escenario: Correo desactivado: queda la campana
    Dado María, admin de Empresa Andina, desactivó el correo «Recordatorio de la empresa» y Juan, con correo, tiene un curso pendiente
    Cuando María envía un recordatorio a Juan
    Entonces No sale ningún correo a Juan
    Y Juan ve «Tu empresa te recuerda completar tus cursos pendientes.» en la campana
```

### CP-NOT-21 · NOVIT edita el texto de un correo

**Actor:** Superadmin · **Reglas:** RN-NOT-08 · **Prioridad:** Alta

**Dado** la plantilla «Recordatorio de la empresa» con su texto original y Juan, de Empresa Andina, con un curso pendiente

**Pasos**

1. Guarda un mensaje con {{documento}}, que ese correo no tiene
2. Guarda el asunto «Retoma tus cursos»
3. María envía un recordatorio a Juan
4. Restablece la plantilla y abre el historial

**Resultado esperado**

- El mensaje con {{documento}} responde 422 «{{documento}} no existe en este correo.»
- El correo de Juan sale con el asunto «Retoma tus cursos»
- La plantilla vuelve a su texto original
- El historial muestra la edición y el restablecimiento, con quién los hizo

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-21 @alta @propuesto
  Escenario: NOVIT edita el texto de un correo
    Dado la plantilla «Recordatorio de la empresa» con su texto original y Juan, de Empresa Andina, con un curso pendiente
    Cuando Guarda un mensaje con {{documento}}, que ese correo no tiene
    Y Guarda el asunto «Retoma tus cursos»
    Y María envía un recordatorio a Juan
    Y Restablece la plantilla y abre el historial
    Entonces El mensaje con {{documento}} responde 422 «{{documento}} no existe en este correo.»
    Y El correo de Juan sale con el asunto «Retoma tus cursos»
    Y La plantilla vuelve a su texto original
    Y El historial muestra la edición y el restablecimiento, con quién los hizo
```

### CP-NOT-22 · Momento de envío configurable

**Actor:** Admin de empresa · **Reglas:** RN-NOT-09 · **Prioridad:** Media · **Datos:** 91 · 5 · 06:30

**Dado** Empresa Andina con sus correos del catálogo

**Pasos**

1. María pone 91 días en «Curso por vencer»
2. María pone 5 días en «Curso por vencer»
3. María pone las 06:30 como hora de su resumen semanal

**Resultado esperado**

- 91 días responde 422 «Los días van de 1 a 90.»
- Con 5 días se guarda, y su automatización de curso por vencer queda en 5 días
- Las 06:30 responde 422 «La hora va de 07:00 a 20:00.»

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-22 @media @propuesto
  Escenario: Momento de envío configurable
    Dado Empresa Andina con sus correos del catálogo
    Cuando María pone 91 días en «Curso por vencer»
    Y María pone 5 días en «Curso por vencer»
    Y María pone las 06:30 como hora de su resumen semanal
    Entonces 91 días responde 422 «Los días van de 1 a 90.»
    Y Con 5 días se guarda, y su automatización de curso por vencer queda en 5 días
    Y Las 06:30 responde 422 «La hora va de 07:00 a 20:00.»
```

### CP-NOT-23 · Una empresa empieza con sus automatizaciones y sin avisos atrasados

**Actor:** Sistema · **Reglas:** RN-NOT-09, RN-NOT-02 · **Prioridad:** Alta

**Dado** una empresa sin automatizaciones, con una matrícula de hace 30 días sin avanzar

**Pasos**

1. Corre la evaluación diaria de las 07:00
2. Se matricula a otro trabajador
3. Corre otra vez la evaluación diaria

**Resultado esperado**

- La empresa queda con una automatización por cada uno de los 5 eventos
- No sale ningún mensaje por la matrícula de hace 30 días
- El trabajador nuevo recibe su correo de curso asignado una sola vez

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-23 @alta @propuesto
  Escenario: Una empresa empieza con sus automatizaciones y sin avisos atrasados
    Dado una empresa sin automatizaciones, con una matrícula de hace 30 días sin avanzar
    Cuando Corre la evaluación diaria de las 07:00
    Y Se matricula a otro trabajador
    Y Corre otra vez la evaluación diaria
    Entonces La empresa queda con una automatización por cada uno de los 5 eventos
    Y No sale ningún mensaje por la matrícula de hace 30 días
    Y El trabajador nuevo recibe su correo de curso asignado una sola vez
```

### CP-NOT-24 · Modo de pruebas del correo

**Actor:** Superadmin · **Reglas:** RN-NOT-10 · **Prioridad:** Crítica

**Dado** la plataforma con el modo de pruebas encendido, pruebas@novit.test como buzón y el dominio de correo sin verificar, y Juan con un curso pendiente

**Pasos**

1. María envía un recordatorio a Juan
2. El superadmin intenta apagar el modo de pruebas

**Resultado esperado**

- El correo del recordatorio llega solo a pruebas@novit.test, con su asunto de siempre y la nota «Correo de prueba. En producción le llega a j***@dominio.» al final
- Ningún correo sale a Juan
- Apagarlo responde 409 «El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.» y sigue encendido

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-24 @crítica @propuesto
  Escenario: Modo de pruebas del correo
    Dado la plataforma con el modo de pruebas encendido, pruebas@novit.test como buzón y el dominio de correo sin verificar, y Juan con un curso pendiente
    Cuando María envía un recordatorio a Juan
    Y El superadmin intenta apagar el modo de pruebas
    Entonces El correo del recordatorio llega solo a pruebas@novit.test, con su asunto de siempre y la nota «Correo de prueba. En producción le llega a j***@dominio.» al final
    Y Ningún correo sale a Juan
    Y Apagarlo responde 409 «El modo de pruebas no se puede apagar: el dominio de correo aún no está verificado.» y sigue encendido
```

### CP-NOT-25 · El botón del correo lleva a la página de su asunto

**Actor:** Superadmin · **Reglas:** RN-NOT-08 · **Prioridad:** Media

**Dado** la plantilla «Curso por vencer», cuyo botón abre un curso, y la de la encuesta, con enlace personal

**Pasos**

1. Se envía una prueba de «Curso por vencer»
2. Se envía una prueba de la encuesta

**Resultado esperado**

- El botón de la primera lleva a /mis-cursos, sin inventar un curso
- La segunda dice que es una muestra y no trae ningún enlace de encuesta

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-25 @media @propuesto
  Escenario: El botón del correo lleva a la página de su asunto
    Dado la plantilla «Curso por vencer», cuyo botón abre un curso, y la de la encuesta, con enlace personal
    Cuando Se envía una prueba de «Curso por vencer»
    Y Se envía una prueba de la encuesta
    Entonces El botón de la primera lleva a /mis-cursos, sin inventar un curso
    Y La segunda dice que es una muestra y no trae ningún enlace de encuesta
```

### CP-NOT-26 · Bienvenida al activar la cuenta

**Actor:** Trabajador · **Reglas:** RN-NOT-08, RN-ACT-06 · **Prioridad:** Media

**Dado** Juan, pre-matriculado en Empresa Andina, con 2 cursos pendientes

**Pasos**

1. Juan activa su cuenta con el código de su correo y su PIN

**Resultado esperado**

- Juan recibe un solo correo «¡Bienvenido a la Escuela de Prevención, Juan!», con sus 2 cursos y el enlace a /mis-cursos
- El mismo aviso queda en su campana

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-26 @media @propuesto
  Escenario: Bienvenida al activar la cuenta
    Dado Juan, pre-matriculado en Empresa Andina, con 2 cursos pendientes
    Cuando Juan activa su cuenta con el código de su correo y su PIN
    Entonces Juan recibe un solo correo «¡Bienvenido a la Escuela de Prevención, Juan!», con sus 2 cursos y el enlace a /mis-cursos
    Y El mismo aviso queda en su campana
```

### CP-NOT-27 · Una ruta asignada, un solo correo

**Actor:** Admin empresa · **Reglas:** RN-NOT-08, RN-RUT-02 · **Prioridad:** Media

**Dado** Juan, activo en Empresa Andina, y una ruta activa con 2 cursos que él no tiene

**Pasos**

1. María asigna la ruta al puesto de Juan
2. Corre la evaluación diaria después de la asignación

**Resultado esperado**

- Juan queda matriculado en los 2 cursos y recibe un solo correo, «Tienes una ruta nueva», con el enlace a la ruta
- No recibe ningún correo de curso asignado por esos cursos

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-27 @media @propuesto
  Escenario: Una ruta asignada, un solo correo
    Dado Juan, activo en Empresa Andina, y una ruta activa con 2 cursos que él no tiene
    Cuando María asigna la ruta al puesto de Juan
    Y Corre la evaluación diaria después de la asignación
    Entonces Juan queda matriculado en los 2 cursos y recibe un solo correo, «Tienes una ruta nueva», con el enlace a la ruta
    Y No recibe ningún correo de curso asignado por esos cursos
```

### CP-NOT-28 · Curso aprobado, con su certificado

**Actor:** Trabajador · **Reglas:** RN-NOT-08, RN-CER-01 · **Prioridad:** Media

**Dado** Juan, de Empresa Andina, con la evaluación final de un curso por rendir

**Pasos**

1. Juan aprueba la evaluación

**Resultado esperado**

- Juan recibe un solo correo «¡Aprobaste …!», con su nota, el vencimiento del certificado y el enlace a /certificados
- En la campana hay un solo aviso de ese curso: «Ya tienes tu certificado de …»

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-28 @media @propuesto
  Escenario: Curso aprobado, con su certificado
    Dado Juan, de Empresa Andina, con la evaluación final de un curso por rendir
    Cuando Juan aprueba la evaluación
    Entonces Juan recibe un solo correo «¡Aprobaste …!», con su nota, el vencimiento del certificado y el enlace a /certificados
    Y En la campana hay un solo aviso de ese curso: «Ya tienes tu certificado de …»
```

### CP-NOT-29 · Ruta completada al aprobar el último curso

**Actor:** Trabajador · **Reglas:** RN-NOT-08, RN-RUT-02 · **Prioridad:** Media

**Dado** Juan, de Empresa Andina, con una ruta de 2 cursos y solo el primero aprobado

**Pasos**

1. Juan aprueba la evaluación

**Resultado esperado**

- Juan recibe un solo correo «¡Completaste la ruta …!», con el enlace a /logros

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-29 @media @propuesto
  Escenario: Ruta completada al aprobar el último curso
    Dado Juan, de Empresa Andina, con una ruta de 2 cursos y solo el primero aprobado
    Cuando Juan aprueba la evaluación
    Entonces Juan recibe un solo correo «¡Completaste la ruta …!», con el enlace a /logros
```

### CP-NOT-30 · Sin más intentos: avisa a su supervisor y a su empresa

**Actor:** Supervisor · Admin empresa · **Reglas:** RN-NOT-08, RN-EVA-05, RN-SEG-08 · **Prioridad:** Media

**Dado** Juan, de Planta Lima, con 2 intentos desaprobados, y un supervisor en Planta Lima y otro en Planta Callao

**Pasos**

1. Juan desaprueba su tercer intento

**Resultado esperado**

- El supervisor de Planta Lima recibe un solo correo, con el enlace a la ficha de Juan
- María, admin de la empresa, recibe un solo correo, con el enlace a los matriculados del curso
- El supervisor de Planta Callao no recibe nada

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-30 @media @propuesto
  Escenario: Sin más intentos: avisa a su supervisor y a su empresa
    Dado Juan, de Planta Lima, con 2 intentos desaprobados, y un supervisor en Planta Lima y otro en Planta Callao
    Cuando Juan desaprueba su tercer intento
    Entonces El supervisor de Planta Lima recibe un solo correo, con el enlace a la ficha de Juan
    Y María, admin de la empresa, recibe un solo correo, con el enlace a los matriculados del curso
    Y El supervisor de Planta Callao no recibe nada
```

### CP-NOT-31 · Importación terminada

**Actor:** Admin empresa · **Reglas:** RN-NOT-08, RN-USR-07 · **Prioridad:** Media

**Dado** María con un Excel de 3 trabajadores, uno de ellos con una sede que no existe

**Pasos**

1. María importa el Excel

**Resultado esperado**

- María recibe un solo correo «Tu importación terminó: 2 trabajadores cargados», que dice que 1 fila tiene errores, con el enlace a /admin/usuarios
- Otro admin de la empresa no recibe ese correo

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-31 @media @propuesto
  Escenario: Importación terminada
    Dado María con un Excel de 3 trabajadores, uno de ellos con una sede que no existe
    Cuando María importa el Excel
    Entonces María recibe un solo correo «Tu importación terminó: 2 trabajadores cargados», que dice que 1 fila tiene errores, con el enlace a /admin/usuarios
    Y Otro admin de la empresa no recibe ese correo
```

### CP-NOT-32 · El interruptor de Integraciones no detiene los correos fijos

**Actor:** Superadmin · **Reglas:** RN-NOT-08, RN-INT-04 · **Prioridad:** Media

**Dado** la integración de correo de la plataforma, con su interruptor por mensaje

**Pasos**

1. El superadmin abre los mensajes de la integración de correo
2. Intenta apagar ahí «Restablecer contraseña»

**Resultado esperado**

- Los 12 correos fijos figuran siempre activos y sin interruptor
- Apagarlo responde 422 VALIDACION y sigue activo

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-32 @media @propuesto
  Escenario: El interruptor de Integraciones no detiene los correos fijos
    Dado la integración de correo de la plataforma, con su interruptor por mensaje
    Cuando El superadmin abre los mensajes de la integración de correo
    Y Intenta apagar ahí «Restablecer contraseña»
    Entonces Los 12 correos fijos figuran siempre activos y sin interruptor
    Y Apagarlo responde 422 VALIDACION y sigue activo
```

### CP-NOT-33 · Una automatización sin cambios sigue a NOVIT

**Actor:** Superadmin · Admin empresa · **Reglas:** RN-NOT-09 · **Prioridad:** Media

**Dado** Empresa Andina y otra empresa, con sus automatizaciones de base sin cambios

**Pasos**

1. María, admin de Andina, pone 5 días en «Certificado por vencer (segundo aviso)»
2. El superadmin pone 12 días en ese mismo correo

**Resultado esperado**

- La otra empresa ve 12 días en Plantillas y en Automatizaciones
- Andina sigue con los 5 días que eligió

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-33 @media @propuesto
  Escenario: Una automatización sin cambios sigue a NOVIT
    Dado Empresa Andina y otra empresa, con sus automatizaciones de base sin cambios
    Cuando María, admin de Andina, pone 5 días en «Certificado por vencer (segundo aviso)»
    Y El superadmin pone 12 días en ese mismo correo
    Entonces La otra empresa ve 12 días en Plantillas y en Automatizaciones
    Y Andina sigue con los 5 días que eligió
```

### CP-NOT-36 · Resumen semanal del supervisor y del admin de empresa

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-NOT-09, RN-REP-04 · **Prioridad:** Alta

**Dado** la empresa Andina con 2 trabajadores activos con cursos obligatorios: Rosa, de Planta Lima, atrasada, y Elena, de Planta Callao, al día; y los dos resúmenes en su momento original, los lunes a las 08:00

**Pasos**

1. Llega el lunes a las 08:00
2. La tarea vuelve a correr a las 08:15

**Resultado esperado**

- El admin de Andina recibe un correo con el % de cumplimiento, los trabajadores al día y los atrasados de su Tablero
- El supervisor de Planta Lima recibe un correo con «0 % al día» y 1 trabajador atrasado: no cuenta a Elena
- Nadie recibe un segundo correo esa semana
- Una empresa sin trabajadores con cursos obligatorios no recibe ninguno

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-36 @alta @propuesto
  Escenario: Resumen semanal del supervisor y del admin de empresa
    Dado la empresa Andina con 2 trabajadores activos con cursos obligatorios: Rosa, de Planta Lima, atrasada, y Elena, de Planta Callao, al día; y los dos resúmenes en su momento original, los lunes a las 08:00
    Cuando Llega el lunes a las 08:00
    Y La tarea vuelve a correr a las 08:15
    Entonces El admin de Andina recibe un correo con el % de cumplimiento, los trabajadores al día y los atrasados de su Tablero
    Y El supervisor de Planta Lima recibe un correo con «0 % al día» y 1 trabajador atrasado: no cuenta a Elena
    Y Nadie recibe un segundo correo esa semana
    Y Una empresa sin trabajadores con cursos obligatorios no recibe ninguno
```

### CP-NOT-37 · Atrasados: solo cuando hay casos nuevos

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-SEG-08 · **Prioridad:** Alta

**Dado** Rosa, de Planta Lima, con un curso obligatorio que vence el 04/03

**Pasos**

1. Llegan las 08:00 del 05/03
2. Llegan las 08:00 del 06/03 sin nuevos atrasos

**Resultado esperado**

- El 05/03 el supervisor de Planta Lima y el admin de la empresa reciben el aviso con el total de atrasados de su Tablero
- El 06/03 no sale ninguno
- El supervisor de otra sede no recibe nada

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-37 @alta @propuesto
  Escenario: Atrasados: solo cuando hay casos nuevos
    Dado Rosa, de Planta Lima, con un curso obligatorio que vence el 04/03
    Cuando Llegan las 08:00 del 05/03
    Y Llegan las 08:00 del 06/03 sin nuevos atrasos
    Entonces El 05/03 el supervisor de Planta Lima y el admin de la empresa reciben el aviso con el total de atrasados de su Tablero
    Y El 06/03 no sale ninguno
    Y El supervisor de otra sede no recibe nada
```

### CP-NOT-38 · Certificados vencidos y del equipo por vencer

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-CER-04 · **Prioridad:** Alta

**Dado** Rosa, de Planta Lima, con un certificado que vence el 04/03 y otro que vence el 05/04, y la empresa con 30 días de alerta de vencimiento

**Pasos**

1. Llegan las 08:00 del 05/03
2. Llegan las 08:00 del 06/03

**Resultado esperado**

- El 05/03 Rosa recibe «Tu certificado de {{curso}} venció», con la fecha 04/03 y el botón al curso
- El 06/03 el supervisor recibe «1 certificado de tu equipo vence pronto»
- Ninguno se repite al día siguiente
- Si Rosa ya se recertificó, no recibe el aviso

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-38 @alta @propuesto
  Escenario: Certificados vencidos y del equipo por vencer
    Dado Rosa, de Planta Lima, con un certificado que vence el 04/03 y otro que vence el 05/04, y la empresa con 30 días de alerta de vencimiento
    Cuando Llegan las 08:00 del 05/03
    Y Llegan las 08:00 del 06/03
    Entonces El 05/03 Rosa recibe «Tu certificado de {{curso}} venció», con la fecha 04/03 y el botón al curso
    Y El 06/03 el supervisor recibe «1 certificado de tu equipo vence pronto»
    Y Ninguno se repite al día siguiente
    Y Si Rosa ya se recertificó, no recibe el aviso
```

### CP-NOT-39 · Pólizas SCTR por vencer

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-NOT-09, RN-ACT-02 · **Prioridad:** Alta

**Dado** la póliza de Andina, que vence el 05/04, sin renovar, y el aviso con 30 días

**Pasos**

1. Llegan las 08:00 del 06/03
2. Llegan las 08:00 del 07/03

**Resultado esperado**

- El 06/03 el admin de Andina recibe el aviso con el número y la fecha de la póliza
- El admin de la aseguradora recibe un solo correo con la cantidad de sus empresas
- El 07/03 no sale ninguno
- Una póliza renovada sin cortes no se avisa

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-39 @alta @propuesto
  Escenario: Pólizas SCTR por vencer
    Dado la póliza de Andina, que vence el 05/04, sin renovar, y el aviso con 30 días
    Cuando Llegan las 08:00 del 06/03
    Y Llegan las 08:00 del 07/03
    Entonces El 06/03 el admin de Andina recibe el aviso con el número y la fecha de la póliza
    Y El admin de la aseguradora recibe un solo correo con la cantidad de sus empresas
    Y El 07/03 no sale ninguno
    Y Una póliza renovada sin cortes no se avisa
```

### CP-NOT-40 · Avisos del admin de aseguradora

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-REP-04 · **Prioridad:** Alta

**Dado** la aseguradora FeSeguros con dos empresas activas y el umbral de bajo cumplimiento en 60 %

**Pasos**

1. Llega el día 1 del mes a las 08:00
2. Andina baja de 100 % a 0 % de cumplimiento y llegan las 08:00
3. Llegan las 08:00 del día siguiente

**Resultado esperado**

- El día 1 recibe el resumen del mes anterior, con el cumplimiento de su Tablero y las empresas que necesitan seguimiento
- Al bajar Andina recibe un aviso con su nombre, su % y el botón a sus reportes
- Al día siguiente no se repite; vuelve a salir solo si Andina sube del umbral y baja otra vez
- El admin de otra aseguradora no recibe nada de estas empresas

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-40 @alta @propuesto
  Escenario: Avisos del admin de aseguradora
    Dado la aseguradora FeSeguros con dos empresas activas y el umbral de bajo cumplimiento en 60 %
    Cuando Llega el día 1 del mes a las 08:00
    Y Andina baja de 100 % a 0 % de cumplimiento y llegan las 08:00
    Y Llegan las 08:00 del día siguiente
    Entonces El día 1 recibe el resumen del mes anterior, con el cumplimiento de su Tablero y las empresas que necesitan seguimiento
    Y Al bajar Andina recibe un aviso con su nombre, su % y el botón a sus reportes
    Y Al día siguiente no se repite; vuelve a salir solo si Andina sube del umbral y baja otra vez
    Y El admin de otra aseguradora no recibe nada de estas empresas
```

### CP-NOT-41 · Integración caída: un aviso por caída

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-INT-04 · **Prioridad:** Alta

**Dado** la integración de Emifast en «Conectada»

**Pasos**

1. La integración pasa a «Requiere revisión»
2. La tarea corre otras dos veces
3. La integración vuelve a «Conectada» y cae otra vez

**Resultado esperado**

- El superadmin recibe un aviso con la integración, la fecha y el motivo
- Las corridas siguientes no lo repiten
- La segunda caída genera otro aviso
- Si la que cae es la de correo, el aviso queda solo en la campana

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-41 @alta @propuesto
  Escenario: Integración caída: un aviso por caída
    Dado la integración de Emifast en «Conectada»
    Cuando La integración pasa a «Requiere revisión»
    Y La tarea corre otras dos veces
    Y La integración vuelve a «Conectada» y cae otra vez
    Entonces El superadmin recibe un aviso con la integración, la fecha y el motivo
    Y Las corridas siguientes no lo repiten
    Y La segunda caída genera otro aviso
    Y Si la que cae es la de correo, el aviso queda solo en la campana
```

### CP-NOT-42 · Correos fallidos y resumen de la plataforma

**Actor:** Sistema · **Reglas:** RN-NOT-12 · **Prioridad:** Media

**Dado** 2 correos de ayer que no llegaron y un aviso de correos fallidos que también falló

**Pasos**

1. Llegan las 08:00
2. Llega el lunes a las 08:00

**Resultado esperado**

- El superadmin recibe «2 correos no llegaron ayer»: el propio aviso no cuenta
- Un día sin fallos no sale ninguno
- El lunes recibe el resumen con empresas activas, trabajadores activos, cursos aprobados y correos enviados

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-42 @media @propuesto
  Escenario: Correos fallidos y resumen de la plataforma
    Dado 2 correos de ayer que no llegaron y un aviso de correos fallidos que también falló
    Cuando Llegan las 08:00
    Y Llega el lunes a las 08:00
    Entonces El superadmin recibe «2 correos no llegaron ayer»: el propio aviso no cuenta
    Y Un día sin fallos no sale ninguno
    Y El lunes recibe el resumen con empresas activas, trabajadores activos, cursos aprobados y correos enviados
```

### CP-NOT-43 · La tarea corre tarde, dos veces o falla

**Actor:** Sistema · **Reglas:** RN-NOT-12, RN-NOT-02, RN-NOT-08 · **Prioridad:** Alta

**Dado** la plataforma recién desplegada, con trabajadores atrasados desde antes

**Pasos**

1. La tarea corre por primera vez
2. El lunes la tarea no corre a las 08:00 y vuelve a las 22:00
3. Llegan las 07:00 del martes
4. Dos corridas coinciden

**Resultado esperado**

- La primera corrida no envía nada
- A las 22:00 no sale ningún correo
- A las 07:00 salen los resúmenes del lunes, uno por persona
- Dos corridas a la vez no envían dos veces
- Un aviso desactivado no sale por correo y queda en la campana

**Nota:** Lo redactó PAX en T-135 (#562), aprobada por NOVIT el 24/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-NOT-43 @alta @propuesto
  Escenario: La tarea corre tarde, dos veces o falla
    Dado la plataforma recién desplegada, con trabajadores atrasados desde antes
    Cuando La tarea corre por primera vez
    Y El lunes la tarea no corre a las 08:00 y vuelve a las 22:00
    Y Llegan las 07:00 del martes
    Y Dos corridas coinciden
    Entonces La primera corrida no envía nada
    Y A las 22:00 no sale ningún correo
    Y A las 07:00 salen los resúmenes del lunes, uno por persona
    Y Dos corridas a la vez no envían dos veces
    Y Un aviso desactivado no sale por correo y queda en la campana
```

## Reportes

### CP-REP-01 · Programación semanal y mensual

**Actor:** Admin empresa · **Reglas:** RN-REP-02 · **Prioridad:** Alta · **Datos:** sábado 12/12/2026

**Dado** hoy es sábado 12/12/2026

**Pasos**

1. Programa el reporte de avance semanal a 1 destinatario
2. Programa otro mensual a 10 destinatarios

**Resultado esperado**

- El semanal queda para el lunes 14/12/2026 a las 08:00, hora de Lima
- El mensual queda para el 01/01/2027 a las 08:00, hora de Lima
- Al llegar la hora se genera y se envía a todos los destinatarios

**Nota:** tipos, canales y primera ejecución de P-102 (#200); el WhatsApp está en CP-REP-10.

```gherkin
  @CP-REP-01 @alta
  Escenario: Programación semanal y mensual
    Dado hoy es sábado 12/12/2026
    Cuando Programa el reporte de avance semanal a 1 destinatario
    Y Programa otro mensual a 10 destinatarios
    Entonces El semanal queda para el lunes 14/12/2026 a las 08:00, hora de Lima
    Y El mensual queda para el 01/01/2027 a las 08:00, hora de Lima
    Y Al llegar la hora se genera y se envía a todos los destinatarios
```

### CP-REP-02 · Destinatarios inválidos

**Actor:** Admin empresa · **Reglas:** RN-REP-02 · **Prioridad:** Media · **Datos:** 0 · 11 · «maria@»

**Dado** el formulario «Programar envío» por correo

**Pasos**

1. Guarda sin destinatarios
2. Guarda con 11 destinatarios
3. Guarda con el destinatario «maria@»

**Resultado esperado**

- Las tres veces responde 422 y no se programa nada

**Nota:** mensajes de P-102 (#200).

```gherkin
  @CP-REP-02 @media
  Escenario: Destinatarios inválidos
    Dado el formulario «Programar envío» por correo
    Cuando Guarda sin destinatarios
    Y Guarda con 11 destinatarios
    Y Guarda con el destinatario «maria@»
    Entonces Las tres veces responde 422 y no se programa nada
```

### CP-REP-03 · Cálculo del cumplimiento

**Actor:** Admin empresa · **Reglas:** RN-CER-07, RN-REP-04 · **Prioridad:** Crítica · **Datos:** 7 de 10 = 70 %

**Dado** 10 pares de trabajador activo y curso obligatorio (6 Aprobado, 1 Por vencer, 1 Vencido, 1 En curso y 1 No iniciado); y además 1 matrícula cerrada, 1 de un usuario inactivo y 1 de un curso no obligatorio

**Pasos**

1. Abre el Tablero y el reporte de avance
2. Revisa el avance por sede

**Resultado esperado**

- Los dos muestran 70 %
- Las 3 últimas matrículas no cuentan
- Cada sede usa la misma fórmula con sus trabajadores

**Nota:** decisión #30: se cuenta una vez por trabajador y curso obligatorio. Con recertificación en curso, ver CP-REP-05.

```gherkin
  @CP-REP-03 @crítica
  Escenario: Cálculo del cumplimiento
    Dado 10 pares de trabajador activo y curso obligatorio (6 Aprobado, 1 Por vencer, 1 Vencido, 1 En curso y 1 No iniciado); y además 1 matrícula cerrada, 1 de un usuario inactivo y 1 de un curso no obligatorio
    Cuando Abre el Tablero y el reporte de avance
    Y Revisa el avance por sede
    Entonces Los dos muestran 70 %
    Y Las 3 últimas matrículas no cuentan
    Y Cada sede usa la misma fórmula con sus trabajadores
```

### CP-REP-04 · Trabajadores al día y cursos críticos

**Actor:** Admin empresa · **Reglas:** RN-CER-07, RN-REP-04 · **Prioridad:** Alta

**Dado** 4 trabajadores con un curso obligatorio: uno aprobado, uno vencido, uno sin aprobar con fecha límite de ayer y uno en curso con fecha límite de mañana; y 7 cursos obligatorios con distinto cumplimiento

**Pasos**

1. Abre el Tablero

**Resultado esperado**

- Hay 2 al día: el aprobado y el que aún está en plazo
- Muestra los 5 cursos con menor cumplimiento
- Si dos empatan, primero va el de alto riesgo

**Nota:** decisión #30. Cuentan como activos los usuarios no dados de baja (P-127, #228).

```gherkin
  @CP-REP-04 @alta
  Escenario: Trabajadores al día y cursos críticos
    Dado 4 trabajadores con un curso obligatorio: uno aprobado, uno vencido, uno sin aprobar con fecha límite de ayer y uno en curso con fecha límite de mañana; y 7 cursos obligatorios con distinto cumplimiento
    Cuando Abre el Tablero
    Entonces Hay 2 al día: el aprobado y el que aún está en plazo
    Y Muestra los 5 cursos con menor cumplimiento
    Y Si dos empatan, primero va el de alto riesgo
```

### CP-REP-05 · Cumplimiento con dos matrículas del mismo curso

**Actor:** Admin empresa · **Reglas:** RN-CER-05, RN-CER-07, RN-REP-04 · **Prioridad:** Crítica · **Datos:** 2 de 2 = 100 % · 1 de 2 = 50 %

**Dado** dos trabajadores con el curso obligatorio SST: Norma con el certificado vigente, y Juan con el certificado por vencer y su matrícula de recertificación en no_iniciado

**Pasos**

1. Abre el Tablero y el reporte de avance
2. Juan empieza la recertificación, sin aprobarla
3. El certificado de Juan vence sin que haya aprobado
4. Juan aprueba la recertificación

**Resultado esperado**

- Al inicio los dos muestran 100 %: Juan cuenta una sola vez y cumple
- Mientras cursa, sigue en 100 %
- Al vencer baja a 50 %, sobre 2 y no sobre 3
- Al aprobar vuelve a 100 %

**Nota:** decisiones #25 y #30. El retorno a Emifast usa el mismo valor (CP-EMI-09).

```gherkin
  @CP-REP-05 @crítica
  Escenario: Cumplimiento con dos matrículas del mismo curso
    Dado dos trabajadores con el curso obligatorio SST: Norma con el certificado vigente, y Juan con el certificado por vencer y su matrícula de recertificación en no_iniciado
    Cuando Abre el Tablero y el reporte de avance
    Y Juan empieza la recertificación, sin aprobarla
    Y El certificado de Juan vence sin que haya aprobado
    Y Juan aprueba la recertificación
    Entonces Al inicio los dos muestran 100 %: Juan cuenta una sola vez y cumple
    Y Mientras cursa, sigue en 100 %
    Y Al vencer baja a 50 %, sobre 2 y no sobre 3
    Y Al aprobar vuelve a 100 %
```

### CP-REP-06 · Tablero según el alcance

**Actor:** Admin empresa · **Reglas:** RN-REP-04, RN-SEG-08 · **Prioridad:** Alta

**Dado** la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros y un trabajador

**Pasos**

1. Cada uno llama a GET /v1/tablero
2. El admin de FeSeguros lo pide con el empresa_id de una empresa de otra aseguradora

**Resultado esperado**

- La admin ve los indicadores de toda su empresa y el avance de sus 4 sedes
- La supervisora ve los de Planta Lima
- El admin de FeSeguros ve el consolidado de sus empresas
- El trabajador recibe 403 SIN_PERMISO
- La empresa de otra aseguradora responde 404 NO_ENCONTRADO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Alcance de P-99 (#197). El Tablero lleva solo los indicadores de RN-REP-04 (DF §5.1, supuesto 2 de #206).

```gherkin
  @CP-REP-06 @alta
  Escenario: Tablero según el alcance
    Dado la admin de Empresa Andina, la supervisora de Planta Lima, el admin de FeSeguros y un trabajador
    Cuando Cada uno llama a GET /v1/tablero
    Y El admin de FeSeguros lo pide con el empresa_id de una empresa de otra aseguradora
    Entonces La admin ve los indicadores de toda su empresa y el avance de sus 4 sedes
    Y La supervisora ve los de Planta Lima
    Y El admin de FeSeguros ve el consolidado de sus empresas
    Y El trabajador recibe 403 SIN_PERMISO
    Y La empresa de otra aseguradora responde 404 NO_ENCONTRADO
```

### CP-REP-07 · «⬇ PDF» del Tablero abre el reporte de avance

**Actor:** Admin empresa · **Reglas:** RN-REP-03, RN-REP-04 · **Prioridad:** Media

**Dado** la admin de Empresa Andina en el Tablero

**Pasos**

1. Pulsa «⬇ PDF»

**Resultado esperado**

- Se abre el reporte de avance de Empresa Andina con la marca FeSeguros
- Su cumplimiento coincide con el del Tablero
- Se puede guardar con Imprimir → Guardar como PDF
- La pantalla funciona en 360 px de ancho

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Vista imprimible de P-101 (#199).

```gherkin
  @CP-REP-07 @media
  Escenario: «⬇ PDF» del Tablero abre el reporte de avance
    Dado la admin de Empresa Andina en el Tablero
    Cuando Pulsa «⬇ PDF»
    Entonces Se abre el reporte de avance de Empresa Andina con la marca FeSeguros
    Y Su cumplimiento coincide con el del Tablero
    Y Se puede guardar con Imprimir → Guardar como PDF
    Y La pantalla funciona en 360 px de ancho
```

### CP-REP-08 · Contenido del reporte de avance

**Actor:** Admin empresa · **Reglas:** RN-REP-03, RN-REP-04 · **Prioridad:** Alta

**Dado** la semilla de Empresa Andina

**Pasos**

1. La admin abre el reporte de avance

**Resultado esperado**

- Muestra la razón social, el RUC 20512345671, el periodo y la fecha de emisión
- Muestra cumplimiento general, trabajadores al día «X de N», con cursos vencidos, certificados por vencer, horas de capacitación, nota promedio, cursos activos y certificados vigentes
- No muestra «vs mes anterior»
- Trae cumplimiento por área, ranking de las 4 sedes, los cursos críticos (hasta 5, los obligatorios con menor cumplimiento) y los 10 trabajadores con menor cumplimiento
- El pie dice «Plataforma operada por NOVIT Learning»
- Cada cifra de cumplimiento coincide con GET /v1/tablero

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Indicadores de P-100 (#198). Los cursos críticos son hasta 5 (RN-REP-04): la semilla de Empresa Andina tiene 3 obligatorios y el reporte trae 3 (P-131, #248).

```gherkin
  @CP-REP-08 @alta
  Escenario: Contenido del reporte de avance
    Dado la semilla de Empresa Andina
    Cuando La admin abre el reporte de avance
    Entonces Muestra la razón social, el RUC 20512345671, el periodo y la fecha de emisión
    Y Muestra cumplimiento general, trabajadores al día «X de N», con cursos vencidos, certificados por vencer, horas de capacitación, nota promedio, cursos activos y certificados vigentes
    Y No muestra «vs mes anterior»
    Y Trae cumplimiento por área, ranking de las 4 sedes, los cursos críticos (hasta 5, los obligatorios con menor cumplimiento) y los 10 trabajadores con menor cumplimiento
    Y El pie dice «Plataforma operada por NOVIT Learning»
    Y Cada cifra de cumplimiento coincide con GET /v1/tablero
```

### CP-REP-09 · Excel del reporte de avance

**Actor:** Admin empresa · **Reglas:** RN-REP-01, RN-REP-04 · **Prioridad:** Media

**Dado** la semilla de Empresa Andina

**Pasos**

1. La admin pulsa «⬇ Excel» en Reportes (POST /v1/reportes/avance/excel)
2. Consulta la exportación hasta que esté lista

**Resultado esperado**

- El archivo tiene las hojas «Indicadores» y «Trabajadores»
- «Trabajadores» trae los 48 trabajadores, con su avance, por vencer, nota promedio y estado (Al día, Atrasado o Vencido)
- El enlace de descarga vence a las 24 horas

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Excel del reporte de P-101 (#199) y detalle de P-100 (#198).

```gherkin
  @CP-REP-09 @media
  Escenario: Excel del reporte de avance
    Dado la semilla de Empresa Andina
    Cuando La admin pulsa «⬇ Excel» en Reportes (POST /v1/reportes/avance/excel)
    Y Consulta la exportación hasta que esté lista
    Entonces El archivo tiene las hojas «Indicadores» y «Trabajadores»
    Y «Trabajadores» trae los 48 trabajadores, con su avance, por vencer, nota promedio y estado (Al día, Atrasado o Vencido)
    Y El enlace de descarga vence a las 24 horas
```

### CP-REP-10 · Reporte programado por WhatsApp solo a quien aceptó

**Actor:** Admin empresa · **Reglas:** RN-REP-02, RN-NOT-04, RN-NOT-05 · **Prioridad:** Media

**Dado** la integración de WhatsApp conectada, Norma con acepta_whatsapp = true y otro trabajador con acepta_whatsapp = false

**Pasos**

1. La admin programa el reporte semanal por WhatsApp al celular de Norma
2. Programa otro al celular del otro trabajador
3. Programa uno de tipo calificaciones por correo
4. Desactivan la integración de WhatsApp y programa otro por WhatsApp

**Resultado esperado**

- El primero se guarda para el próximo lunes a las 08:00, hora de Lima
- El segundo responde 422 con «{celular} no aceptó recibir WhatsApp de la plataforma.»
- El de calificaciones responde 422 «Por ahora solo se programa el reporte de avance.»
- Con la integración desactivada responde 409 «WhatsApp no está activo en la plataforma.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Tipos, canales y destinatarios de P-102 (#200).

```gherkin
  @CP-REP-10 @media
  Escenario: Reporte programado por WhatsApp solo a quien aceptó
    Dado la integración de WhatsApp conectada, Norma con acepta_whatsapp = true y otro trabajador con acepta_whatsapp = false
    Cuando La admin programa el reporte semanal por WhatsApp al celular de Norma
    Y Programa otro al celular del otro trabajador
    Y Programa uno de tipo calificaciones por correo
    Y Desactivan la integración de WhatsApp y programa otro por WhatsApp
    Entonces El primero se guarda para el próximo lunes a las 08:00, hora de Lima
    Y El segundo responde 422 con «{celular} no aceptó recibir WhatsApp de la plataforma.»
    Y El de calificaciones responde 422 «Por ahora solo se programa el reporte de avance.»
    Y Con la integración desactivada responde 409 «WhatsApp no está activo en la plataforma.»
```

### CP-REP-11 · Quién ve y quién exporta el reporte de avance

**Actor:** Trabajador, supervisor, admin empresa y admin aseguradora · **Reglas:** RN-REP-01, RN-SEG-08 · **Prioridad:** Alta

**Dado** un trabajador, la supervisora de Planta Lima, la admin de Empresa Andina y el admin de FeSeguros

**Pasos**

1. Cada uno llama a GET /v1/reportes/avance
2. Cada uno pide el Excel (POST /v1/reportes/avance/excel)
3. La supervisora pide programar un envío

**Resultado esperado**

- El trabajador recibe 403 en todo
- La supervisora ve el reporte de Planta Lima, y el Excel y la programación le responden 403
- La admin y el admin de FeSeguros (con empresa_id) ven el reporte y generan el Excel

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). P-99 (#197) y P-101 (#199).

```gherkin
  @CP-REP-11 @alta
  Escenario: Quién ve y quién exporta el reporte de avance
    Dado un trabajador, la supervisora de Planta Lima, la admin de Empresa Andina y el admin de FeSeguros
    Cuando Cada uno llama a GET /v1/reportes/avance
    Y Cada uno pide el Excel (POST /v1/reportes/avance/excel)
    Y La supervisora pide programar un envío
    Entonces El trabajador recibe 403 en todo
    Y La supervisora ve el reporte de Planta Lima, y el Excel y la programación le responden 403
    Y La admin y el admin de FeSeguros (con empresa_id) ven el reporte y generan el Excel
```

### CP-REP-12 · El superadmin y el admin de aseguradora entran al Tablero consolidado después del login

**Actor:** Superadmin y admin aseguradora · **Reglas:** RN-REP-01, RN-REP-04, RN-SEG-08 · **Prioridad:** Alta

**Dado** el admin de FeSeguros, el superadmin, Empresa Andina y Constructora Arequipa de FeSeguros con cursos obligatorios asignados, y Minera del Sur de otra aseguradora

**Pasos**

1. El admin de FeSeguros ingresa con su correo, su contraseña y el código 2FA
2. Abre Empresa Andina desde la tabla «Cumplimiento por empresa» y vuelve al Tablero
3. Pulsa «⬇ PDF»
4. El superadmin ingresa con su correo, su contraseña y el código de su app autenticadora

**Resultado esperado**

- El admin de FeSeguros llega a «Tablero», la primera opción del menú de la consola, y no a una pantalla de bienvenida
- Ve el consolidado de sus empresas y el cumplimiento de Empresa Andina y Constructora Arequipa, sin Minera del Sur
- Empresa Andina abre su detalle en Clientes
- «⬇ PDF» abre la vista imprimible «Consolidado» con el mismo cumplimiento del Tablero
- El superadmin también llega al Tablero, con el consolidado de todas las empresas
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-69 (#410) a partir de la decisión de NOVIT del 16/12/2026 en #45 (opción A). La tabla «Cumplimiento por empresa» sale de `por_empresa` de GET /tablero sin empresa_id. Cubre también la parte de UI de CP-REP-06. Sin Excel ni programación en el consolidado (RN-REP-01). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-REP-12 @alta
  Escenario: El superadmin y el admin de aseguradora entran al Tablero consolidado después del login
    Dado el admin de FeSeguros, el superadmin, Empresa Andina y Constructora Arequipa de FeSeguros con cursos obligatorios asignados, y Minera del Sur de otra aseguradora
    Cuando El admin de FeSeguros ingresa con su correo, su contraseña y el código 2FA
    Y Abre Empresa Andina desde la tabla «Cumplimiento por empresa» y vuelve al Tablero
    Y Pulsa «⬇ PDF»
    Y El superadmin ingresa con su correo, su contraseña y el código de su app autenticadora
    Entonces El admin de FeSeguros llega a «Tablero», la primera opción del menú de la consola, y no a una pantalla de bienvenida
    Y Ve el consolidado de sus empresas y el cumplimiento de Empresa Andina y Constructora Arequipa, sin Minera del Sur
    Y Empresa Andina abre su detalle en Clientes
    Y «⬇ PDF» abre la vista imprimible «Consolidado» con el mismo cumplimiento del Tablero
    Y El superadmin también llega al Tablero, con el consolidado de todas las empresas
    Y La pantalla funciona en 360 px de ancho
```

### CP-REP-13 · Avance y aprobación por curso en Reportes

**Actor:** Admin de empresa · **Reglas:** RN-REP-04, RN-CER-07 · **Prioridad:** Media · **Datos:** 2 de 4 = 50 % · 2 de 3 = 67 %

**Dado** María, admin de Empresa Andina, con el curso obligatorio «Uso correcto de EPP»: Juan y Rosa lo aprobaron con 16 y 18 y tienen su certificado vigente, Pedro lo desaprobó con 10 y Elena no lo inició; y el curso opcional «Primeros auxilios», que Juan tiene en curso

**Pasos**

1. María abre Reportes y elige la pestaña «Por curso»

**Resultado esperado**

- «Uso correcto de EPP» va primero, con 4 inscritos, avance «2/4 · 50 %», aprobación «67 %» y nota promedio «14.7/20»
- «Primeros auxilios» lleva la etiqueta «Opcional», con 1 inscrito y «—» en avance, aprobación y nota promedio
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-83 (#438) a partir de P-178 (#433, punto 4), aprobada por NOVIT el 17/12/2026. El avance es el cumplimiento de RN-REP-04 y la aprobación, la de Calificaciones (P-107 #205). Qué cursos se listan y el «—», según P-183 (#454), aprobada por NOVIT el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-REP-13 @media
  Escenario: Avance y aprobación por curso en Reportes
    Dado María, admin de Empresa Andina, con el curso obligatorio «Uso correcto de EPP»: Juan y Rosa lo aprobaron con 16 y 18 y tienen su certificado vigente, Pedro lo desaprobó con 10 y Elena no lo inició; y el curso opcional «Primeros auxilios», que Juan tiene en curso
    Cuando María abre Reportes y elige la pestaña «Por curso»
    Entonces «Uso correcto de EPP» va primero, con 4 inscritos, avance «2/4 · 50 %», aprobación «67 %» y nota promedio «14.7/20»
    Y «Primeros auxilios» lleva la etiqueta «Opcional», con 1 inscrito y «—» en avance, aprobación y nota promedio
    Y La pantalla funciona en 360 px de ancho
```

### CP-REP-14 · Certificados vigentes, por vencer y vencimientos por mes

**Actor:** Admin de empresa · **Reglas:** RN-CER-04, RN-CER-07, RN-REP-04 · **Prioridad:** Media

**Dado** María, admin de Empresa Andina, con el certificado de Juan por vencer dentro de 10 días, el de Rosa vigente por unos 6 meses más, el de Elena vigente hasta el mismo mes del próximo año y el de Pedro vencido

**Pasos**

1. María abre Reportes y elige la pestaña «Certificados y vencimientos»

**Resultado esperado**

- Ve 3 vigentes, que incluyen el que está por vencer, 1 por vencer y 1 vencido, igual que los indicadores de «Cumplimiento»
- El gráfico trae 12 meses desde el mes en curso, con 1 certificado en el mes de Juan, 1 en el de Rosa y 0 en los demás
- El de Elena se cuenta aparte, como «1 certificado vence después» del último mes
- La pantalla funciona en 360 px de ancho

**Nota:** Lo redactó PAX en T-83 (#438) a partir de P-178 (#433, punto 4), aprobada por NOVIT el 17/12/2026. Que «Vigentes» incluya los por vencer, el primer mes y los que vencen después, según P-183 (#454), aprobada por NOVIT el 20/12/2026. Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-REP-14 @media
  Escenario: Certificados vigentes, por vencer y vencimientos por mes
    Dado María, admin de Empresa Andina, con el certificado de Juan por vencer dentro de 10 días, el de Rosa vigente por unos 6 meses más, el de Elena vigente hasta el mismo mes del próximo año y el de Pedro vencido
    Cuando María abre Reportes y elige la pestaña «Certificados y vencimientos»
    Entonces Ve 3 vigentes, que incluyen el que está por vencer, 1 por vencer y 1 vencido, igual que los indicadores de «Cumplimiento»
    Y El gráfico trae 12 meses desde el mes en curso, con 1 certificado en el mes de Juan, 1 en el de Rosa y 0 en los demás
    Y El de Elena se cuenta aparte, como «1 certificado vence después» del último mes
    Y La pantalla funciona en 360 px de ancho
```

### CP-REP-15 · Alcance de «Por curso» y «Certificados y vencimientos»

**Actor:** Supervisor, superadmin, trabajador y admin de otra empresa · **Reglas:** RN-REP-01, RN-SEG-08 · **Prioridad:** Alta

**Dado** Empresa Andina con «Uso correcto de EPP» asignado a Juan, de Planta Lima, que tiene su certificado vigente, y a Rosa, de Planta Callao, que lo tiene en curso; la supervisora de Planta Lima, el superadmin, un trabajador de Andina y el admin de otra empresa

**Pasos**

1. La supervisora abre las dos pestañas de Reportes
2. El superadmin abre las dos pestañas de los Reportes de Empresa Andina en la consola
3. El trabajador y el admin de la otra empresa piden GET /v1/reportes/cursos y GET /v1/reportes/certificados de Empresa Andina

**Resultado esperado**

- La supervisora ve solo Planta Lima: 1 inscrito con avance «1/1 · 100 %» y 1 certificado vigente
- El superadmin ve toda Empresa Andina: 2 inscritos con avance «1/2 · 50 %» y 1 certificado vigente
- El trabajador recibe 403 SIN_PERMISO y el admin de la otra empresa, 404 NO_ENCONTRADO

**Nota:** Lo redactó PAX en T-83 (#438) a partir de P-178 (#433, punto 4), aprobada por NOVIT el 17/12/2026. El alcance es el del reporte de avance (P-99 #197). Aprobado por NOVIT el 22/12/2026 (#386).

```gherkin
  @CP-REP-15 @alta
  Escenario: Alcance de «Por curso» y «Certificados y vencimientos»
    Dado Empresa Andina con «Uso correcto de EPP» asignado a Juan, de Planta Lima, que tiene su certificado vigente, y a Rosa, de Planta Callao, que lo tiene en curso; la supervisora de Planta Lima, el superadmin, un trabajador de Andina y el admin de otra empresa
    Cuando La supervisora abre las dos pestañas de Reportes
    Y El superadmin abre las dos pestañas de los Reportes de Empresa Andina en la consola
    Y El trabajador y el admin de la otra empresa piden GET /v1/reportes/cursos y GET /v1/reportes/certificados de Empresa Andina
    Entonces La supervisora ve solo Planta Lima: 1 inscrito con avance «1/1 · 100 %» y 1 certificado vigente
    Y El superadmin ve toda Empresa Andina: 2 inscritos con avance «1/2 · 50 %» y 1 certificado vigente
    Y El trabajador recibe 403 SIN_PERMISO y el admin de la otra empresa, 404 NO_ENCONTRADO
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

**Actor:** Trabajador · **Reglas:** RN-ACT-03..08 · **Prioridad:** Crítica · **Datos:** DNI 45781236 · Mamani · juan.quispe@example.com · código 482913 · PIN 274915

**Dado** Juan pre_matriculado y el enlace /a/ANDINA?o=qr_constancia

**Pasos**

1. Abre el enlace y escribe su DNI
2. Confirma «Sí, soy yo»
3. Escribe «mámani» como segundo apellido
4. Registra el correo juan.quispe@example.com y recibe el código por correo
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
    Y Registra el correo juan.quispe@example.com y recibe el código por correo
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

**Nota:** «No soy yo» no exige la cookie de la activación; tiene el límite de RN-ACT-03 y, con la activación ya bloqueada, responde 409 sin repetir la alerta (P-153, #312).

```gherkin
  @CP-ACT-05 @alta
  Escenario: «No soy yo»
    Dado el paso «¿Eres tú?»
    Cuando Pulsa «No soy yo»
    Entonces Se detiene la activación y se alerta al admin de la empresa
```

### CP-ACT-06 · Correo usado en 2 cuentas

**Actor:** Trabajador · **Reglas:** RN-ACT-05 · **Prioridad:** Crítica · **Datos:** cuadrilla.andina@example.com

**Dado** el correo cuadrilla.andina@example.com ya verificado en 2 cuentas

**Pasos**

1. Intenta registrarlo en una tercera

**Resultado esperado**

- 409 CORREO_LIMITE con el mensaje de modo charla
- El admin de la empresa recibe la alerta

```gherkin
  @CP-ACT-06 @crítica
  Escenario: Correo usado en 2 cuentas
    Dado el correo cuadrilla.andina@example.com ya verificado en 2 cuentas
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

**Nota:** P-144 (#278): el primer código no es un reenvío; salen hasta 4 códigos por hora (1 + 3 reenvíos) y el 4.º reenvío responde 429.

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

**Actor:** Trabajador · **Reglas:** RN-ACT-03 · **Prioridad:** Media · **Datos:** DNI 49242600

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

**Nota:** verificación del correo con verificacion_correo y CORREO_LIMITE al aprobar, P-124 (#224).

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

**Nota:** envío a Emifast con Excel mientras no haya API y descarte, P-120 (#219); ver CP-ACT-36 y CP-ACT-37. P-150 (#303): el correo de aprobación es un enlace de activación, como la invitación, y sale también de noche (RN-NOT-02).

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

**Nota:** la conciliación funciona desde pendiente, enviada_emifast o descartado (P-120, #219).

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

**Nota:** P-150 (#303): la charla se consulta con GET /charlas y GET /charlas/{id}; quitar un asistente responde 204; una charla cerrada no se edita (409 TRANSICION_INVALIDA).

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

**Nota:** P-149 (#295): la fila muestra «Sin arranque» desde los 7 días con menos de 15 %; antes, «En curso». El aviso sale una sola vez por póliza y el correo sigue RN-NOT-02 (07:00).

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

**Nota:** P-150 (#303): el correo de aprobación sale también de noche; el recordatorio de 48 h al admin espera a las 07:00.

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

### CP-ACT-17 · Curso base de la aseguradora

**Actor:** Emifast · **Reglas:** RN-ACT-01, RN-INT-19, RN-PRO-01 · **Prioridad:** Crítica · **Datos:** SST

**Dado** aseguradora.curso_base_id apunta a SST

**Pasos**

1. Emifast envía un trabajador sin correo ni celular y sin cursos, con un puesto sin ruta
2. Emifast envía otro con cursos [SST, ALT]

**Resultado esperado**

- El primero queda matriculado en SST
- El segundo queda en SST y ALT, con una sola matrícula de SST

**Nota:** decisión #16. Reemplaza a «Inducción SST» como curso aparte mientras NOVIT no entregue uno.

```gherkin
  @CP-ACT-17 @crítica
  Escenario: Curso base de la aseguradora
    Dado aseguradora.curso_base_id apunta a SST
    Cuando Emifast envía un trabajador sin correo ni celular y sin cursos, con un puesto sin ruta
    Y Emifast envía otro con cursos [SST, ALT]
    Entonces El primero queda matriculado en SST
    Y El segundo queda en SST y ALT, con una sola matrícula de SST
```

### CP-ACT-18 · Renovación continua de la póliza

**Actor:** Emifast · **Reglas:** RN-ACT-02, RN-ACT-14 · **Prioridad:** Crítica · **Datos:** vence 31/12/2026 · renueva 01/01/2027

**Dado** Empresa Andina con el código ANDINA, sello otorgado y póliza hasta el 31/12/2026

**Pasos**

1. Emifast envía la póliza nueva desde el 01/01/2027
2. El 02/01/2027 un trabajador de la planilla abre el QR impreso

**Resultado esperado**

- El código y el QR son los mismos
- Las activaciones y el sello se conservan con la póliza nueva
- El trabajador puede activarse

**Nota:** decisión #35.

```gherkin
  @CP-ACT-18 @crítica
  Escenario: Renovación continua de la póliza
    Dado Empresa Andina con el código ANDINA, sello otorgado y póliza hasta el 31/12/2026
    Cuando Emifast envía la póliza nueva desde el 01/01/2027
    Y El 02/01/2027 un trabajador de la planilla abre el QR impreso
    Entonces El código y el QR son los mismos
    Y Las activaciones y el sello se conservan con la póliza nueva
    Y El trabajador puede activarse
```

### CP-ACT-19 · Hueco entre pólizas y dos vigentes

**Actor:** Emifast · **Reglas:** RN-ACT-02, RN-ACT-14 · **Prioridad:** Alta · **Datos:** hueco del 01 al 09/01/2027

**Dado** Empresa Andina con póliza hasta el 31/12/2026 y la siguiente desde el 10/01/2027

**Pasos**

1. Un trabajador sin activar abre el QR el 05/01/2027
2. Lo abre el 10/01/2027
3. Emifast envía otra póliza vigente desde el 01/02/2027 y se abre el QR ese día

**Resultado esperado**

- El 05/01 responde 410 «La póliza de tu empresa no está vigente. Consulta con tu empresa.»
- El 10/01 puede activarse con el mismo código y el sello se recalcula
- El 01/02 cuenta la póliza que empezó más tarde

**Nota:** decisión #35. El mismo 410 vale para la búsqueda y el PIN, y también con la empresa suspendida (P-151, #307).

```gherkin
  @CP-ACT-19 @alta
  Escenario: Hueco entre pólizas y dos vigentes
    Dado Empresa Andina con póliza hasta el 31/12/2026 y la siguiente desde el 10/01/2027
    Cuando Un trabajador sin activar abre el QR el 05/01/2027
    Y Lo abre el 10/01/2027
    Y Emifast envía otra póliza vigente desde el 01/02/2027 y se abre el QR ese día
    Entonces El 05/01 responde 410 «La póliza de tu empresa no está vigente. Consulta con tu empresa.»
    Y El 10/01 puede activarse con el mismo código y el sello se recalcula
    Y El 01/02 cuenta la póliza que empezó más tarde
```

### CP-ACT-20 · Activarse después de una solicitud aprobada

**Actor:** Trabajador · **Reglas:** RN-ACT-03, RN-ACT-08, RN-ACT-10 · **Prioridad:** Crítica · **Datos:** DNI 70123456 · 7 días

**Dado** la solicitud del DNI 70123456 recién aprobada, con su correo ya verificado

**Pasos**

1. Revisa su estado
2. Escribe su DNI en el QR de la empresa y pide «Reenviar enlace a mi correo» 4 veces en una hora
3. Abre el último enlace y crea su PIN
4. Vuelve a abrir ese enlace

**Resultado esperado**

- Está pre_matriculado, con origen solicitud
- La cuarta vez responde 429
- El enlace lleva directo a crear el PIN, sin repetir los otros pasos
- La cuenta pasa a activo
- El enlace usado ya no sirve

**Nota:** decisión #36. También se prueba un enlace de 8 días, que no debe servir.

```gherkin
  @CP-ACT-20 @crítica
  Escenario: Activarse después de una solicitud aprobada
    Dado la solicitud del DNI 70123456 recién aprobada, con su correo ya verificado
    Cuando Revisa su estado
    Y Escribe su DNI en el QR de la empresa y pide «Reenviar enlace a mi correo» 4 veces en una hora
    Y Abre el último enlace y crea su PIN
    Y Vuelve a abrir ese enlace
    Entonces Está pre_matriculado, con origen solicitud
    Y La cuarta vez responde 429
    Y El enlace lleva directo a crear el PIN, sin repetir los otros pasos
    Y La cuenta pasa a activo
    Y El enlace usado ya no sirve
```

### CP-ACT-21 · Activarse con CE o pasaporte

**Actor:** Trabajador · **Reglas:** RN-USR-01, RN-ACT-03 · **Prioridad:** Alta · **Datos:** CE 001234567

**Dado** un trabajador de la planilla con CE 001234567

**Pasos**

1. Abre el QR y elige CE en el tipo de documento
2. Escribe un CE de 8 caracteres y luego el correcto
3. Completa la activación
4. Ingresa con su CE y su PIN

**Resultado esperado**

- DNI viene elegido por defecto
- El CE de 8 caracteres se rechaza
- La cuenta pasa a activo
- Puede ingresar

**Nota:** decisión #39. Se repite con pasaporte, y en la solicitud de acceso y el modo charla. P-144 (#278): la API acepta de 9 a 12 dígitos como CE o pasaporte. El paso 4 se prueba contra la API, porque la pantalla de ingreso no cambia en HU-T14 (CP-SEG-02).

```gherkin
  @CP-ACT-21 @alta
  Escenario: Activarse con CE o pasaporte
    Dado un trabajador de la planilla con CE 001234567
    Cuando Abre el QR y elige CE en el tipo de documento
    Y Escribe un CE de 8 caracteres y luego el correcto
    Y Completa la activación
    Y Ingresa con su CE y su PIN
    Entonces DNI viene elegido por defecto
    Y El CE de 8 caracteres se rechaza
    Y La cuenta pasa a activo
    Y Puede ingresar
```

### CP-ACT-22 · Supervisor habilitado para aprobar solicitudes

**Actor:** Supervisor · **Reglas:** RN-ACT-10, RN-SEG-12 · **Prioridad:** Crítica

**Dado** dos supervisores de Planta Lima y solicitudes pendientes de Planta Lima y de Unidad Minera Sur

**Pasos**

1. Un supervisor sin habilitar intenta aprobar la de Planta Lima
2. El admin habilita solo a ese supervisor
3. Aprueba la de Planta Lima e intenta aprobar la de Unidad Minera Sur
4. El otro supervisor intenta aprobar una de Planta Lima

**Resultado esperado**

- Sin habilitar responde 403
- La habilitación queda auditada
- La de Planta Lima se aprueba
- La de la otra sede responde 404 NO_ENCONTRADO
- El otro supervisor recibe 403

**Nota:** decisiones #6, #9 y #58.

```gherkin
  @CP-ACT-22 @crítica
  Escenario: Supervisor habilitado para aprobar solicitudes
    Dado dos supervisores de Planta Lima y solicitudes pendientes de Planta Lima y de Unidad Minera Sur
    Cuando Un supervisor sin habilitar intenta aprobar la de Planta Lima
    Y El admin habilita solo a ese supervisor
    Y Aprueba la de Planta Lima e intenta aprobar la de Unidad Minera Sur
    Y El otro supervisor intenta aprobar una de Planta Lima
    Entonces Sin habilitar responde 403
    Y La habilitación queda auditada
    Y La de Planta Lima se aprueba
    Y La de la otra sede responde 404 NO_ENCONTRADO
    Y El otro supervisor recibe 403
```

### CP-ACT-23 · La solicitud de acceso pide la sede

**Actor:** Trabajador (público) · **Reglas:** RN-ACT-09 · **Prioridad:** Alta · **Datos:** DNI 70123456

**Dado** el DNI 70123456 fuera de la planilla y el correo ya verificado

**Pasos**

1. Envía la solicitud sin elegir sede
2. La envía con la sede Planta Lima

**Resultado esperado**

- Sin sede responde 422 VALIDACION
- Con sede se crea pendiente y guarda Planta Lima

**Nota:** decisión #58. El 422 sale de «Códigos de error» de la API.

```gherkin
  @CP-ACT-23 @alta
  Escenario: La solicitud de acceso pide la sede
    Dado el DNI 70123456 fuera de la planilla y el correo ya verificado
    Cuando Envía la solicitud sin elegir sede
    Y La envía con la sede Planta Lima
    Entonces Sin sede responde 422 VALIDACION
    Y Con sede se crea pendiente y guarda Planta Lima
```

### CP-ACT-24 · Aviso de empresa sin arranque

**Actor:** Sistema · **Reglas:** RN-ACT-15 · **Prioridad:** Alta · **Datos:** 7 días · menos de 15 %

**Dado** FeSeguros con 2 admin de aseguradora y dos empresas con 10 % de activación: una con poliza_sctr.emitida_en de hace 7 días y otra sin ese dato, con vigencia_desde de hace 7 días

**Pasos**

1. Corre el job diario

**Resultado esperado**

- Las dos aparecen en el filtro «Sin arranque»
- Los 2 admin de aseguradora reciben un aviso en la app y un correo por cada empresa
- No se crea ninguna tarea

**Nota:** decisión #41, que reemplaza la tarea para el ejecutivo de CP-ACT-15. P-149 (#295): un aviso por empresa, una sola vez por póliza: si el job vuelve a correr, o la empresa sube y vuelve a bajar, no se repite.

```gherkin
  @CP-ACT-24 @alta
  Escenario: Aviso de empresa sin arranque
    Dado FeSeguros con 2 admin de aseguradora y dos empresas con 10 % de activación: una con poliza_sctr.emitida_en de hace 7 días y otra sin ese dato, con vigencia_desde de hace 7 días
    Cuando Corre el job diario
    Entonces Las dos aparecen en el filtro «Sin arranque»
    Y Los 2 admin de aseguradora reciben un aviso en la app y un correo por cada empresa
    Y No se crea ninguna tarea
```

### CP-ACT-25 · Enlace personal del aprobado por solicitud

**Actor:** Trabajador · **Reglas:** RN-ACT-03, RN-ACT-10, RN-SEG-13 · **Prioridad:** Alta · **Datos:** DNI 70123456 · 7 días

**Dado** la solicitud del DNI 70123456 aprobada, con su correo ya verificado y el enlace del correo de aprobación sin usar

**Pasos**

1. Escribe su DNI en el QR de la empresa
2. Pide «Reenviar enlace a mi correo»
3. Pide el reenvío con un DNI que no está en la planilla ni fue aprobado
4. Abre el enlace del correo de aprobación
5. Abre el enlace reenviado

**Resultado esperado**

- La búsqueda responde aprobado_por_solicitud, con el nombre enmascarado y sin desafio_id
- Los dos reenvíos responden 202 «Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.», en tiempo constante
- Solo el DNI aprobado recibe un correo, con un enlace nuevo de 7 días
- El enlace de la aprobación quedó anulado: responde 410 ENLACE_VENCIDO «Este enlace venció. Pide uno nuevo desde el QR de tu empresa.»
- El enlace reenviado devuelve desafio_id y el nombre enmascarado, y lleva al paso del PIN

**Nota:** propuesto por PAX y aprobado por NOVIT (#128). Decisiones #36, #111 y #115. El cuarto reenvío en una hora y el enlace ya usado están en CP-ACT-20.

```gherkin
  @CP-ACT-25 @alta
  Escenario: Enlace personal del aprobado por solicitud
    Dado la solicitud del DNI 70123456 aprobada, con su correo ya verificado y el enlace del correo de aprobación sin usar
    Cuando Escribe su DNI en el QR de la empresa
    Y Pide «Reenviar enlace a mi correo»
    Y Pide el reenvío con un DNI que no está en la planilla ni fue aprobado
    Y Abre el enlace del correo de aprobación
    Y Abre el enlace reenviado
    Entonces La búsqueda responde aprobado_por_solicitud, con el nombre enmascarado y sin desafio_id
    Y Los dos reenvíos responden 202 «Si tus datos son correctos, te enviamos el enlace a tu correo. Revisa también Spam.», en tiempo constante
    Y Solo el DNI aprobado recibe un correo, con un enlace nuevo de 7 días
    Y El enlace de la aprobación quedó anulado: responde 410 ENLACE_VENCIDO «Este enlace venció. Pide uno nuevo desde el QR de tu empresa.»
    Y El enlace reenviado devuelve desafio_id y el nombre enmascarado, y lleva al paso del PIN
```

### CP-ACT-26 · La búsqueda no revela datos y tiene límite

**Actor:** Trabajador (público) · **Reglas:** RN-ACT-03 · **Prioridad:** Crítica

**Dado** el enlace ANDINA

**Pasos**

1. Busca un DNI de la planilla, uno activo, uno fuera de la planilla y uno de otra empresa de FeSeguros
2. Hace 11 búsquedas en 10 minutos desde el mismo celular

**Resultado esperado**

- Las respuestas tardan lo mismo y solo la primera trae el nombre enmascarado «JUAN A. Q. M.»
- El DNI de otra empresa responde igual que uno fuera de la planilla
- Ninguna respuesta trae el apellido materno ni el nombre completo
- La búsqueda 11 responde 429 «Demasiados intentos. Espera unos minutos.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). El mismo límite vale para el código de la solicitud de acceso (P-151, #307) y para «No soy yo» (P-153, #312).

```gherkin
  @CP-ACT-26 @crítica
  Escenario: La búsqueda no revela datos y tiene límite
    Dado el enlace ANDINA
    Cuando Busca un DNI de la planilla, uno activo, uno fuera de la planilla y uno de otra empresa de FeSeguros
    Y Hace 11 búsquedas en 10 minutos desde el mismo celular
    Entonces Las respuestas tardan lo mismo y solo la primera trae el nombre enmascarado «JUAN A. Q. M.»
    Y El DNI de otra empresa responde igual que uno fuera de la planilla
    Y Ninguna respuesta trae el apellido materno ni el nombre completo
    Y La búsqueda 11 responde 429 «Demasiados intentos. Espera unos minutos.»
```

### CP-ACT-27 · Olvidé mi PIN

**Actor:** Trabajador (público) · **Reglas:** RN-ACT-06, RN-ACT-07, RN-SEG-03 · **Prioridad:** Alta

**Dado** Juan Quispe activado con PIN y correo verificado, bloqueado por 5 PIN incorrectos

**Pasos**

1. Pide «Olvidé mi PIN» con su DNI y con un DNI que no existe
2. Escribe el código que llegó a su correo y crea el PIN 583920
3. Pide un cuarto código en la misma hora

**Resultado esperado**

- Las dos primeras respuestas son 202 e iguales
- Solo Juan recibe un correo, y ningún WhatsApp
- Con el PIN nuevo ingresa, aunque estaba bloqueado, y sus otras sesiones se cierran
- El cuarto pedido responde 429

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). «Olvidé mi PIN», P-123 (#222). P-144 (#278): cada pedido es un código y el cuarto pedido en la hora responde 429. El código se guarda en la fila activacion ya completada de la cuenta.

```gherkin
  @CP-ACT-27 @alta
  Escenario: Olvidé mi PIN
    Dado Juan Quispe activado con PIN y correo verificado, bloqueado por 5 PIN incorrectos
    Cuando Pide «Olvidé mi PIN» con su DNI y con un DNI que no existe
    Y Escribe el código que llegó a su correo y crea el PIN 583920
    Y Pide un cuarto código en la misma hora
    Entonces Las dos primeras respuestas son 202 e iguales
    Y Solo Juan recibe un correo, y ningún WhatsApp
    Y Con el PIN nuevo ingresa, aunque estaba bloqueado, y sus otras sesiones se cierran
    Y El cuarto pedido responde 429
```

### CP-ACT-28 · Canal de origen y aceptación de privacidad

**Actor:** Trabajador (público) · **Reglas:** RN-ACT-08 · **Prioridad:** Media

**Dado** tres trabajadores pre_matriculados de Andina

**Pasos**

1. El primero se activa desde /a/ANDINA?o=qr_constancia, el segundo desde /a/ANDINA?o=afiche y el tercero desde /a/ANDINA sin o=
2. Un cuarto intenta crear el PIN sin aceptar la política de privacidad

**Resultado esperado**

- Los canales de origen quedan qr_constancia, afiche y directo
- Los tres tienen la fecha y la versión de la política aceptada, y la activación queda en la auditoría
- El cuarto recibe 422 «Debes aceptar la política de privacidad para continuar.»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Canal de origen y privacidad, P-123 (#222).

```gherkin
  @CP-ACT-28 @media
  Escenario: Canal de origen y aceptación de privacidad
    Dado tres trabajadores pre_matriculados de Andina
    Cuando El primero se activa desde /a/ANDINA?o=qr_constancia, el segundo desde /a/ANDINA?o=afiche y el tercero desde /a/ANDINA sin o=
    Y Un cuarto intenta crear el PIN sin aceptar la política de privacidad
    Entonces Los canales de origen quedan qr_constancia, afiche y directo
    Y Los tres tienen la fecha y la versión de la política aceptada, y la activación queda en la auditoría
    Y El cuarto recibe 422 «Debes aceptar la política de privacidad para continuar.»
```

### CP-ACT-29 · El supervisor ve solo su sede en Activación

**Actor:** Supervisor · **Reglas:** RN-SEG-08, RN-ACT-10 · **Prioridad:** Crítica

**Dado** Rosa Díaz, supervisora de Planta Lima, y trabajadores y solicitudes de Planta Lima y de Unidad Minera Sur

**Pasos**

1. Abre Activación
2. Pide GET /v1/activacion/trabajadores?sede={Unidad Minera Sur}
3. Intenta desbloquear a un trabajador de su sede y registrar en una charla a uno de la otra sede

**Resultado esperado**

- El resumen, la planilla y las solicitudes muestran solo Planta Lima
- La consulta por la otra sede no trae a nadie
- Desbloquear responde 403 SIN_PERMISO y el asistente de la otra sede responde 404

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-ACT-29 @crítica
  Escenario: El supervisor ve solo su sede en Activación
    Dado Rosa Díaz, supervisora de Planta Lima, y trabajadores y solicitudes de Planta Lima y de Unidad Minera Sur
    Cuando Abre Activación
    Y Pide GET /v1/activacion/trabajadores?sede={Unidad Minera Sur}
    Y Intenta desbloquear a un trabajador de su sede y registrar en una charla a uno de la otra sede
    Entonces El resumen, la planilla y las solicitudes muestran solo Planta Lima
    Y La consulta por la otra sede no trae a nadie
    Y Desbloquear responde 403 SIN_PERMISO y el asistente de la otra sede responde 404
```

### CP-ACT-30 · Desbloquear la activación de un trabajador

**Actor:** Admin empresa · **Reglas:** RN-ACT-04, RN-SEG-12 · **Prioridad:** Media

**Dado** Juan Quispe con la activación bloqueada por 3 apellidos incorrectos hace 5 minutos

**Pasos**

1. María pulsa «Desbloquear» en la pestaña Trabajadores

**Resultado esperado**

- Juan puede volver a escribir su segundo apellido con 3 intentos nuevos
- El desbloqueo queda en la auditoría

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-ACT-30 @media
  Escenario: Desbloquear la activación de un trabajador
    Dado Juan Quispe con la activación bloqueada por 3 apellidos incorrectos hace 5 minutos
    Cuando María pulsa «Desbloquear» en la pestaña Trabajadores
    Entonces Juan puede volver a escribir su segundo apellido con 3 intentos nuevos
    Y El desbloqueo queda en la auditoría
```

### CP-ACT-31 · Recordatorio y vencimiento de una solicitud

**Actor:** Sistema · **Reglas:** RN-ACT-09, RN-ACT-10 · **Prioridad:** Media

**Dado** una solicitud pendiente creada el lunes a las 10:00

**Pasos**

1. Pasan 48 horas sin respuesta
2. Pasan 7 días sin respuesta

**Resultado esperado**

- A las 48 horas el admin recibe un solo recordatorio por correo
- A los 7 días la solicitud pasa a vencida y ya no se puede aprobar (409 TRANSICION_INVALIDA)
- La persona puede enviar una solicitud nueva

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-150 (#303): el recordatorio lo envía el job diario de las 02:00 de Lima, que también vence las solicitudes de 7 días; el correo sale a las 07:00 (RN-NOT-02). Uno solo por solicitud y por admin.

```gherkin
  @CP-ACT-31 @media
  Escenario: Recordatorio y vencimiento de una solicitud
    Dado una solicitud pendiente creada el lunes a las 10:00
    Cuando Pasan 48 horas sin respuesta
    Y Pasan 7 días sin respuesta
    Entonces A las 48 horas el admin recibe un solo recordatorio por correo
    Y A los 7 días la solicitud pasa a vencida y ya no se puede aprobar (409 TRANSICION_INVALIDA)
    Y La persona puede enviar una solicitud nueva
```

### CP-ACT-32 · El sello se pierde después de 7 días por debajo del 80 %

**Actor:** Sistema · **Reglas:** RN-ACT-13, RN-ACT-14 · **Prioridad:** Alta

**Dado** Andina con el sello otorgado y 32 de 40 (80 %)

**Pasos**

1. Emifast envía 2 trabajadores nuevos sin activar (32 de 42, 76 %)
2. Corre el job de las 02:00 durante 6 días y luego un séptimo

**Resultado esperado**

- Durante 6 días el sello sigue otorgado
- El séptimo día pasa a perdido y el reporte de cumplimiento deja de mostrarlo
- Al volver al 80 % el sello vuelve a otorgado

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-ACT-32 @alta
  Escenario: El sello se pierde después de 7 días por debajo del 80 %
    Dado Andina con el sello otorgado y 32 de 40 (80 %)
    Cuando Emifast envía 2 trabajadores nuevos sin activar (32 de 42, 76 %)
    Y Corre el job de las 02:00 durante 6 días y luego un séptimo
    Entonces Durante 6 días el sello sigue otorgado
    Y El séptimo día pasa a perdido y el reporte de cumplimiento deja de mostrarlo
    Y Al volver al 80 % el sello vuelve a otorgado
```

### CP-ACT-33 · Seguimiento del lunes

**Actor:** Sistema · **Reglas:** RN-ACT-15, RN-NOT-06 · **Prioridad:** Media

**Dado** Andina con 31 de 40 activados y 9 pendientes

**Pasos**

1. Corre el job del lunes a las 08:00

**Resultado esperado**

- María recibe un correo desde notificaciones@novitlearning.pe con 31 de 40 (78 %) y el mensaje listo para reenviar a su equipo
- No se registra ningún WhatsApp

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). P-150 (#303): sale a todas las empresas con planilla vigente; al 100 %, en lugar del mensaje para reenviar dice «¡Todo tu equipo está activado!».

```gherkin
  @CP-ACT-33 @media
  Escenario: Seguimiento del lunes
    Dado Andina con 31 de 40 activados y 9 pendientes
    Cuando Corre el job del lunes a las 08:00
    Entonces María recibe un correo desde notificaciones@novitlearning.pe con 31 de 40 (78 %) y el mensaje listo para reenviar a su equipo
    Y No se registra ningún WhatsApp
```

### CP-ACT-34 · Registro de la charla en el reporte de cumplimiento

**Actor:** Admin empresa · **Reglas:** RN-ACT-12, RN-ACT-14 · **Prioridad:** Alta

**Dado** una charla de capacitación «Uso de arnés», con capacitador, 2 asistentes y su lista firmada adjunta, y otra charla sin lista

**Pasos**

1. María descarga el reporte SUNAFIL en PDF y en Excel

**Resultado esperado**

- Cada charla aparece con tipo, tema, fecha, horas, capacitador, responsable y asistentes con su documento
- La charla sin lista firmada aparece marcada «Sin lista firmada»
- El reporte dice que el sello es un reconocimiento de FeSeguros y no una certificación de SUNAFIL

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Registro de la charla, P-119 (#218). P-150 (#303): la lista para firmar se descarga con GET /charlas/{id}/lista-asistencia y la firmada se sube y se baja con POST · GET /charlas/{id}/lista-firmada (PDF o imagen, 10 MB como máximo; en Vercel, 413 por encima de 4,5 MB hasta #98).

```gherkin
  @CP-ACT-34 @alta
  Escenario: Registro de la charla en el reporte de cumplimiento
    Dado una charla de capacitación «Uso de arnés», con capacitador, 2 asistentes y su lista firmada adjunta, y otra charla sin lista
    Cuando María descarga el reporte SUNAFIL en PDF y en Excel
    Entonces Cada charla aparece con tipo, tema, fecha, horas, capacitador, responsable y asistentes con su documento
    Y La charla sin lista firmada aparece marcada «Sin lista firmada»
    Y El reporte dice que el sello es un reconocimiento de FeSeguros y no una certificación de SUNAFIL
```

### CP-ACT-35 · Cada aseguradora ve solo sus empresas

**Actor:** Admin aseguradora · **Reglas:** RN-ORG-02, RN-SEG-08 · **Prioridad:** Crítica

**Dado** FeSeguros con Empresa Andina y otra aseguradora con una empresa y una inclusión pendiente

**Pasos**

1. Un admin de FeSeguros abre Activación por empresa y pide GET /v1/aseguradora/activacion
2. Intenta enviar a Emifast la inclusión de la otra aseguradora
3. Un admin_empresa de Andina pide GET /v1/aseguradora/activacion

**Resultado esperado**

- El admin de FeSeguros ve solo Andina y su inclusión de la otra aseguradora responde 404
- El admin_empresa recibe 403 SIN_PERMISO
- El superadmin ve las dos aseguradoras

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Supuesto 3 de #225: la prueba crea una segunda aseguradora.

```gherkin
  @CP-ACT-35 @crítica
  Escenario: Cada aseguradora ve solo sus empresas
    Dado FeSeguros con Empresa Andina y otra aseguradora con una empresa y una inclusión pendiente
    Cuando Un admin de FeSeguros abre Activación por empresa y pide GET /v1/aseguradora/activacion
    Y Intenta enviar a Emifast la inclusión de la otra aseguradora
    Y Un admin_empresa de Andina pide GET /v1/aseguradora/activacion
    Entonces El admin de FeSeguros ve solo Andina y su inclusión de la otra aseguradora responde 404
    Y El admin_empresa recibe 403 SIN_PERMISO
    Y El superadmin ve las dos aseguradoras
```

### CP-ACT-36 · Enviar inclusiones a Emifast sin su API

**Actor:** Admin aseguradora · **Reglas:** RN-ACT-11, RN-ACT-13 · **Prioridad:** Media

**Dado** 2 inclusiones pendientes de Andina y la cotización de Emifast sin conectar

**Pasos**

1. Un admin de FeSeguros las selecciona y pulsa «Enviar a Emifast para cotizar inclusión»

**Resultado esperado**

- Descarga un Excel con RUC, póliza, documento, nombres, apellidos, cargo, sede y fecha de aprobación
- Las 2 pasan a enviada_emifast con fecha y quién las envió, en la auditoría
- Siguen sin contar en el % de activación hasta que lleguen en una planilla

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Envío sin la API de Emifast, P-120 (#219). P-149 (#295): recibe { ids: [...] } (1 a 500); si alguna ya no está pendiente, 409 TRANSICION_INVALIDA sin marcar ninguna; fuera del alcance, 404. El Excel inclusiones-emifast-AAAA-MM-DD.xlsx lleva RUC, razón social, póliza vigente, tipo y número de documento, nombres, apellido paterno, apellido materno, cargo, sede y fecha de aprobación.

```gherkin
  @CP-ACT-36 @media
  Escenario: Enviar inclusiones a Emifast sin su API
    Dado 2 inclusiones pendientes de Andina y la cotización de Emifast sin conectar
    Cuando Un admin de FeSeguros las selecciona y pulsa «Enviar a Emifast para cotizar inclusión»
    Entonces Descarga un Excel con RUC, póliza, documento, nombres, apellidos, cargo, sede y fecha de aprobación
    Y Las 2 pasan a enviada_emifast con fecha y quién las envió, en la auditoría
    Y Siguen sin contar en el % de activación hasta que lleguen en una planilla
```

### CP-ACT-37 · Descartar una inclusión

**Actor:** Admin aseguradora · **Reglas:** RN-ACT-11 · **Prioridad:** Media

**Dado** una inclusión enviada_emifast

**Pasos**

1. Un admin de FeSeguros la descarta con el motivo «No renovará con FeSeguros»
2. Después Emifast envía una planilla con ese documento

**Resultado esperado**

- La inclusión queda descartado con el motivo y sale de la alerta
- Con la planilla pasa a incluido y el trabajador entra al %

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Descartar, P-120 (#219). P-149 (#295): motivo obligatorio de 3 a 200 caracteres; si falta o es inválido, 422 VALIDACION «Escribe el motivo del descarte (3 a 200 caracteres).». Queda en la auditoría (inclusion.descartar) con el estado anterior.

```gherkin
  @CP-ACT-37 @media
  Escenario: Descartar una inclusión
    Dado una inclusión enviada_emifast
    Cuando Un admin de FeSeguros la descarta con el motivo «No renovará con FeSeguros»
    Y Después Emifast envía una planilla con ese documento
    Entonces La inclusión queda descartado con el motivo y sale de la alerta
    Y Con la planilla pasa a incluido y el trabajador entra al %
```

### CP-ACT-38 · Supervisor con dos sedes elige la sede de la charla

**Actor:** Supervisor · **Reglas:** RN-ACT-12, RN-SEG-08 · **Prioridad:** Media

**Dado** un supervisor de Andina con roles de supervisor en Planta Lima y en Unidad Minera Sur, y otro supervisor solo de Planta Lima

**Pasos**

1. El supervisor de dos sedes abre «Modo charla»
2. Crea la charla sin elegir la sede
3. La crea con una sede de Andina que no supervisa
4. La crea con Unidad Minera Sur
5. El supervisor de una sola sede abre «Modo charla» y crea su charla

**Resultado esperado**

- Ve el campo obligatorio «Sede» solo con Planta Lima y Unidad Minera Sur
- Sin sede responde 422 VALIDACION «Elige la sede de la charla.»
- Con la sede que no supervisa responde 404 NO_ENCONTRADO
- La charla queda en Unidad Minera Sur
- El supervisor de una sola sede no ve el campo «Sede» y su charla queda en Planta Lima

**Nota:** Aprobado por NOVIT en #97 (16/12/2026). Lo redactó T-47 (#326) a partir de la respuesta de NOVIT del 15/12/2026 a P-154 (#316). Lo construye T-48 (#324).

```gherkin
  @CP-ACT-38 @media
  Escenario: Supervisor con dos sedes elige la sede de la charla
    Dado un supervisor de Andina con roles de supervisor en Planta Lima y en Unidad Minera Sur, y otro supervisor solo de Planta Lima
    Cuando El supervisor de dos sedes abre «Modo charla»
    Y Crea la charla sin elegir la sede
    Y La crea con una sede de Andina que no supervisa
    Y La crea con Unidad Minera Sur
    Y El supervisor de una sola sede abre «Modo charla» y crea su charla
    Entonces Ve el campo obligatorio «Sede» solo con Planta Lima y Unidad Minera Sur
    Y Sin sede responde 422 VALIDACION «Elige la sede de la charla.»
    Y Con la sede que no supervisa responde 404 NO_ENCONTRADO
    Y La charla queda en Unidad Minera Sur
    Y El supervisor de una sola sede no ve el campo «Sede» y su charla queda en Planta Lima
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

### CP-LEA-03 · Lead con RUC inválido

**Actor:** Público · **Reglas:** RN-LEA-02, RN-ORG-01 · **Prioridad:** Media · **Datos:** 20512345678

**Dado** el formulario del portal FeSeguros completo y con la privacidad aceptada

**Pasos**

1. Envía con RUC 20512345678
2. Envía sin RUC

**Resultado esperado**

- Con el RUC inválido responde 422 «El RUC no es válido.»
- Sin RUC, el lead se crea en estado nuevo

```gherkin
  @CP-LEA-03 @media
  Escenario: Lead con RUC inválido
    Dado el formulario del portal FeSeguros completo y con la privacidad aceptada
    Cuando Envía con RUC 20512345678
    Y Envía sin RUC
    Entonces Con el RUC inválido responde 422 «El RUC no es válido.»
    Y Sin RUC, el lead se crea en estado nuevo
```

### CP-LEA-04 · Lead de una empresa que ya es cliente

**Actor:** Público · **Reglas:** RN-LEA-02 · **Prioridad:** Media · **Datos:** 20512345671

**Dado** existe la empresa cliente con RUC 20512345671

**Pasos**

1. Envía el formulario con ese RUC

**Resultado esperado**

- El lead se crea y queda marcado como empresa cliente
- Todos los admin de aseguradora reciben el aviso de que ya es cliente

**Nota:** la marca es lead.empresa_existente_id; la bandeja muestra «Ya es cliente» con enlace a la empresa (P-137, #258). El aviso va a todos los admin de aseguradora (#46).

```gherkin
  @CP-LEA-04 @media
  Escenario: Lead de una empresa que ya es cliente
    Dado existe la empresa cliente con RUC 20512345671
    Cuando Envía el formulario con ese RUC
    Entonces El lead se crea y queda marcado como empresa cliente
    Y Todos los admin de aseguradora reciben el aviso de que ya es cliente
```

### CP-LEA-05 · Transiciones del lead

**Actor:** Admin aseguradora · **Reglas:** RN-LEA-03 · **Prioridad:** Alta

**Dado** un lead en estado nuevo

**Pasos**

1. Intenta pasarlo directo a convertido
2. Lo pasa a en_seguimiento
3. Intenta descartarlo sin motivo
4. Lo descarta con motivo
5. Intenta devolverlo a nuevo

**Resultado esperado**

- El salto a convertido responde 409 TRANSICION_INVALIDA
- Pasa a en_seguimiento
- Sin motivo se rechaza y sigue en_seguimiento
- Con motivo queda descartado
- Volver a nuevo responde 409 TRANSICION_INVALIDA

**Nota:** sin motivo responde 422 VALIDACION «Indica el motivo del descarte.» y el lead no cambia; el motivo queda en lead.motivo_descarte y como nota (P-137, #258).

```gherkin
  @CP-LEA-05 @alta
  Escenario: Transiciones del lead
    Dado un lead en estado nuevo
    Cuando Intenta pasarlo directo a convertido
    Y Lo pasa a en_seguimiento
    Y Intenta descartarlo sin motivo
    Y Lo descarta con motivo
    Y Intenta devolverlo a nuevo
    Entonces El salto a convertido responde 409 TRANSICION_INVALIDA
    Y Pasa a en_seguimiento
    Y Sin motivo se rechaza y sigue en_seguimiento
    Y Con motivo queda descartado
    Y Volver a nuevo responde 409 TRANSICION_INVALIDA
```

### CP-LEA-06 · Aviso de lead nuevo y contacto por WhatsApp

**Actor:** Admin aseguradora · **Reglas:** RN-LEA-05 · **Prioridad:** Alta · **Datos:** 987654321

**Dado** FeSeguros con 2 admin de aseguradora, los dos con correo y WhatsApp aceptado, a las 10:00

**Pasos**

1. Llega un lead nuevo con celular 987654321
2. Uno de ellos abre el lead y pulsa el botón WhatsApp

**Resultado esperado**

- Los 2 reciben el aviso por correo y por WhatsApp
- Se abre wa.me/51987654321

**Nota:** destinatarios de #46. El admin de aseguradora acepta WhatsApp en Mi perfil › Notificaciones (`/me/preferencias`, P-135 #256); sin WhatsApp aceptado el aviso sale solo por correo (P-105, #203). La asignación del asesor está en CP-LEA-07.

```gherkin
  @CP-LEA-06 @alta
  Escenario: Aviso de lead nuevo y contacto por WhatsApp
    Dado FeSeguros con 2 admin de aseguradora, los dos con correo y WhatsApp aceptado, a las 10:00
    Cuando Llega un lead nuevo con celular 987654321
    Y Uno de ellos abre el lead y pulsa el botón WhatsApp
    Entonces Los 2 reciben el aviso por correo y por WhatsApp
    Y Se abre wa.me/51987654321
```

### CP-LEA-07 · Asignación del asesor

**Actor:** Admin aseguradora · **Reglas:** RN-LEA-03 · **Prioridad:** Alta

**Dado** un lead nuevo y dos admin de aseguradora, Ana y Carlos

**Pasos**

1. Ana lo pasa a en_seguimiento
2. Carlos lo reasigna a su nombre con PATCH /v1/leads/{id}

**Resultado esperado**

- lead.asesor_id queda con Ana
- Después de reasignarlo queda con Carlos

**Nota:** decisión #46. Ana y Carlos son los dos admin de aseguradora de la semilla: T-33 (#262) agrega el segundo (supuesto 3 de P-140, #261).

```gherkin
  @CP-LEA-07 @alta
  Escenario: Asignación del asesor
    Dado un lead nuevo y dos admin de aseguradora, Ana y Carlos
    Cuando Ana lo pasa a en_seguimiento
    Y Carlos lo reasigna a su nombre con PATCH /v1/leads/{id}
    Entonces lead.asesor_id queda con Ana
    Y Después de reasignarlo queda con Carlos
```

### CP-LEA-08 · Captcha y límite de envíos por IP

**Actor:** Público · **Reglas:** RN-LEA-01 · **Prioridad:** Alta · **Datos:** 5 envíos por IP por hora

**Dado** el formulario de leads insertado en el sitio de FeSeguros

**Pasos**

1. Envía un lead con el captcha inválido
2. Desde la misma IP envía 5 leads válidos en una hora y luego un sexto

**Resultado esperado**

- El del captcha inválido responde 422 y no crea el lead
- Los 5 se crean en estado nuevo con sus utm
- El sexto responde 429 LIMITE «Ya enviaste varias solicitudes. Inténtalo en una hora.» con Retry-After

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-137 (#258), punto 5. En local y en CI se usa el captcha de prueba.

```gherkin
  @CP-LEA-08 @alta
  Escenario: Captcha y límite de envíos por IP
    Dado el formulario de leads insertado en el sitio de FeSeguros
    Cuando Envía un lead con el captcha inválido
    Y Desde la misma IP envía 5 leads válidos en una hora y luego un sexto
    Entonces El del captcha inválido responde 422 y no crea el lead
    Y Los 5 se crean en estado nuevo con sus utm
    Y El sexto responde 429 LIMITE «Ya enviaste varias solicitudes. Inténtalo en una hora.» con Retry-After
```

### CP-LEA-09 · Convertir completa los datos que faltan

**Actor:** Admin aseguradora · **Reglas:** RN-LEA-04, RN-ORG-01, RN-ORG-08 · **Prioridad:** Alta · **Datos:** 20512345671

**Dado** un lead en seguimiento sin RUC, con el contacto «Rosa Vega» y el correo rosa@example.com

**Pasos**

1. El asesor pulsa «Convertir» y guarda sin RUC ni documento del admin
2. Completa con el RUC de Empresa Andina
3. Completa con un RUC válido nuevo, el rubro y el DNI y los apellidos de Rosa

**Resultado esperado**

- Sin datos responde 422 con los campos que faltan
- Con el RUC de Andina responde 409 «Ya existe una empresa con ese RUC.» y el lead sigue en seguimiento
- Con los datos completos se crea la empresa (origen = lead), Rosa queda invitada y el lead pasa a convertido con su empresa_id y la nota «Convertido en empresa»

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-137 (#258), punto 1; usa el alta manual de P-136 (#257).

```gherkin
  @CP-LEA-09 @alta
  Escenario: Convertir completa los datos que faltan
    Dado un lead en seguimiento sin RUC, con el contacto «Rosa Vega» y el correo rosa@example.com
    Cuando El asesor pulsa «Convertir» y guarda sin RUC ni documento del admin
    Y Completa con el RUC de Empresa Andina
    Y Completa con un RUC válido nuevo, el rubro y el DNI y los apellidos de Rosa
    Entonces Sin datos responde 422 con los campos que faltan
    Y Con el RUC de Andina responde 409 «Ya existe una empresa con ese RUC.» y el lead sigue en seguimiento
    Y Con los datos completos se crea la empresa (origen = lead), Rosa queda invitada y el lead pasa a convertido con su empresa_id y la nota «Convertido en empresa»
```

### CP-LEA-10 · Notas, indicadores y CSV de la bandeja

**Actor:** Admin aseguradora · **Reglas:** RN-LEA-05 · **Prioridad:** Media · **Datos:** 7 leads

**Dado** 3 leads nuevos, 2 en seguimiento, 1 convertido y 1 descartado de FeSeguros

**Pasos**

1. Un admin de FeSeguros abre Leads
2. Agrega la nota «Llamar el lunes» a un lead y filtra «Sin atender»
3. Exporta el CSV con ese filtro

**Resultado esperado**

- Ve 7 recibidos, 3 sin atender, 2 en seguimiento y 1 convertido
- La nota queda con su autor y su fecha, sin opción de editarla
- El CSV trae solo los 3 leads nuevos con las columnas acordadas y sin fórmulas

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-137 (#258), puntos 4 y 6.

```gherkin
  @CP-LEA-10 @media
  Escenario: Notas, indicadores y CSV de la bandeja
    Dado 3 leads nuevos, 2 en seguimiento, 1 convertido y 1 descartado de FeSeguros
    Cuando Un admin de FeSeguros abre Leads
    Y Agrega la nota «Llamar el lunes» a un lead y filtra «Sin atender»
    Y Exporta el CSV con ese filtro
    Entonces Ve 7 recibidos, 3 sin atender, 2 en seguimiento y 1 convertido
    Y La nota queda con su autor y su fecha, sin opción de editarla
    Y El CSV trae solo los 3 leads nuevos con las columnas acordadas y sin fórmulas
```

### CP-LEA-11 · Cada aseguradora ve solo sus leads

**Actor:** Admin aseguradora y admin empresa · **Reglas:** RN-ORG-02, RN-LEA-05, RN-SEG-08 · **Prioridad:** Crítica

**Dado** un lead de FeSeguros y otro de una segunda aseguradora

**Pasos**

1. Un admin de FeSeguros abre Leads y pide el lead de la otra aseguradora por su id
2. Intenta reasignar su lead a un admin de la otra aseguradora
3. Un admin_empresa de Andina pide GET /v1/leads

**Resultado esperado**

- Solo ve el lead de FeSeguros y el otro responde 404 NO_ENCONTRADO
- La reasignación responde 422 y el asesor no cambia
- El admin_empresa recibe 403 SIN_PERMISO

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (P-140, #261). P-137 (#258), punto 6. La segunda aseguradora se crea en la prueba, como en CP-EMI-21 y CP-ACT-35: la semilla tiene solo FeSeguros (supuesto 2 de P-140).

```gherkin
  @CP-LEA-11 @crítica
  Escenario: Cada aseguradora ve solo sus leads
    Dado un lead de FeSeguros y otro de una segunda aseguradora
    Cuando Un admin de FeSeguros abre Leads y pide el lead de la otra aseguradora por su id
    Y Intenta reasignar su lead a un admin de la otra aseguradora
    Y Un admin_empresa de Andina pide GET /v1/leads
    Entonces Solo ve el lead de FeSeguros y el otro responde 404 NO_ENCONTRADO
    Y La reasignación responde 422 y el asesor no cambia
    Y El admin_empresa recibe 403 SIN_PERMISO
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

### CP-INT-03 · Solo el superadmin configura integraciones

**Actor:** Superadmin · **Reglas:** RN-INT-01 · **Prioridad:** Crítica

**Dado** un admin de empresa, un admin de aseguradora y un superadmin con sesión iniciada

**Pasos**

1. El admin de empresa y el de aseguradora llaman a PATCH /v1/integraciones/correo
2. El superadmin cambia el remitente del correo

**Resultado esperado**

- Los dos primeros reciben 403 y nada cambia
- El cambio del superadmin se guarda y queda auditado, con antes y después

```gherkin
  @CP-INT-03 @crítica
  Escenario: Solo el superadmin configura integraciones
    Dado un admin de empresa, un admin de aseguradora y un superadmin con sesión iniciada
    Cuando El admin de empresa y el de aseguradora llaman a PATCH /v1/integraciones/correo
    Y El superadmin cambia el remitente del correo
    Entonces Los dos primeros reciben 403 y nada cambia
    Y El cambio del superadmin se guarda y queda auditado, con antes y después
```

### CP-INT-04 · Rotar un secreto

**Actor:** Superadmin · **Reglas:** RN-INT-02 · **Prioridad:** Crítica · **Datos:** 24 horas

**Dado** la integración Emifast con un secreto en uso

**Pasos**

1. Revisa en la base cómo está guardado el secreto
2. Pulsa «Rotar»
3. Usa el secreto anterior a las 23 horas y luego a las 25 horas
4. Usa el secreto nuevo

**Resultado esperado**

- El secreto está cifrado y nunca en claro
- «Rotar» genera un secreto nuevo
- El anterior funciona a las 23 horas y deja de funcionar a las 25
- El nuevo funciona desde el inicio

**Nota:** el cifrado se prueba en la etapa 2; el uso con Emifast, en la etapa 3. La rotación de correo y WhatsApp está en CP-INT-11 (#105).

```gherkin
  @CP-INT-04 @crítica
  Escenario: Rotar un secreto
    Dado la integración Emifast con un secreto en uso
    Cuando Revisa en la base cómo está guardado el secreto
    Y Pulsa «Rotar»
    Y Usa el secreto anterior a las 23 horas y luego a las 25 horas
    Y Usa el secreto nuevo
    Entonces El secreto está cifrado y nunca en claro
    Y «Rotar» genera un secreto nuevo
    Y El anterior funciona a las 23 horas y deja de funcionar a las 25
    Y El nuevo funciona desde el inicio
```

### CP-INT-05 · Desactivar una integración

**Actor:** Superadmin · **Reglas:** RN-INT-04 · **Prioridad:** Alta · **Datos:** 5 mensajes en cola

**Dado** la integración de WhatsApp conectada y 5 mensajes de WhatsApp en cola

**Pasos**

1. Desactiva la integración
2. Se genera un nuevo WhatsApp

**Resultado esperado**

- La integración queda desactivada
- Los 5 mensajes quedan cancelados y no salen
- No sale ningún WhatsApp nuevo

**Nota:** los envíos en cola pasan a cancelado (envio_estado, P-104 #202). La parada de sincronizaciones se prueba con Emifast en la etapa 3.

```gherkin
  @CP-INT-05 @alta
  Escenario: Desactivar una integración
    Dado la integración de WhatsApp conectada y 5 mensajes de WhatsApp en cola
    Cuando Desactiva la integración
    Y Se genera un nuevo WhatsApp
    Entonces La integración queda desactivada
    Y Los 5 mensajes quedan cancelados y no salen
    Y No sale ningún WhatsApp nuevo
```

### CP-INT-06 · Activar correo sin SPF, DKIM y DMARC

**Actor:** Superadmin · **Reglas:** RN-INT-05 · **Prioridad:** Alta · **Datos:** notificaciones@novitlearning.pe

**Dado** la integración de correo desactivada y un dominio con SPF y DKIM correctos, sin DMARC

**Pasos**

1. Activa la integración
2. Se publica DMARC y la activa de nuevo, con la prueba de conexión correcta

**Resultado esperado**

- La primera vez responde 422 y sigue desactivada
- La segunda vez queda conectada

**Nota:** se repite quitando SPF y quitando DKIM. Los remitentes de #31 están en CP-INT-10.

```gherkin
  @CP-INT-06 @alta
  Escenario: Activar correo sin SPF, DKIM y DMARC
    Dado la integración de correo desactivada y un dominio con SPF y DKIM correctos, sin DMARC
    Cuando Activa la integración
    Y Se publica DMARC y la activa de nuevo, con la prueba de conexión correcta
    Entonces La primera vez responde 422 y sigue desactivada
    Y La segunda vez queda conectada
```

### CP-INT-07 · Estados de entrega de WhatsApp

**Actor:** Sistema · **Reglas:** RN-INT-06 · **Prioridad:** Media

**Dado** un WhatsApp enviado desde el número verificado en Meta

**Pasos**

1. El webhook informa entregado
2. El webhook informa leído
3. Se intenta activar la integración con un número sin verificar

**Resultado esperado**

- envio_mensaje.estado pasa a entregado y luego a leido
- La bitácora de envíos muestra cada estado
- Con el número sin verificar, la integración no queda conectada

**Nota:** los webhooks son GET · POST /webhooks/whatsapp, con X-Hub-Signature-256; una firma inválida responde 401 y no cambia nada (P-106, #204). La respuesta «BAJA» está en CP-NOT-06.

```gherkin
  @CP-INT-07 @media
  Escenario: Estados de entrega de WhatsApp
    Dado un WhatsApp enviado desde el número verificado en Meta
    Cuando El webhook informa entregado
    Y El webhook informa leído
    Y Se intenta activar la integración con un número sin verificar
    Entonces envio_mensaje.estado pasa a entregado y luego a leido
    Y La bitácora de envíos muestra cada estado
    Y Con el número sin verificar, la integración no queda conectada
```

### CP-INT-08 · Parámetros del token de seguridad

**Actor:** Superadmin · **Reglas:** RN-INT-07 · **Prioridad:** Alta · **Datos:** 2, 3, 10 y 11 min · 5, 6, 8 y 9 dígitos

**Dado** la integración token_2fa con 5 min, 6 dígitos, 3 intentos y 30 días

**Pasos**

1. Guarda una vigencia de 2 y luego de 11 minutos
2. Guarda códigos de 5 y luego de 9 dígitos
3. Guarda 3 y 10 minutos, y 6 y 8 dígitos

**Resultado esperado**

- Fuera de rango responde 422 y no cambia nada
- Los valores límite se guardan

**Nota:** manda RN-INT-07: vigencia de 3 a 10 minutos y de 6 a 8 dígitos, con 6 dígitos y 5 minutos por defecto (RN-SEG-05, P-106 #204). Ver CP-INT-13.

```gherkin
  @CP-INT-08 @alta
  Escenario: Parámetros del token de seguridad
    Dado la integración token_2fa con 5 min, 6 dígitos, 3 intentos y 30 días
    Cuando Guarda una vigencia de 2 y luego de 11 minutos
    Y Guarda códigos de 5 y luego de 9 dígitos
    Y Guarda 3 y 10 minutos, y 6 y 8 dígitos
    Entonces Fuera de rango responde 422 y no cambia nada
    Y Los valores límite se guardan
```

### CP-INT-09 · Cotización SCTR por lead, desactivada por defecto

**Actor:** Sistema · **Reglas:** RN-INT-16 · **Prioridad:** Media

**Dado** la integración Emifast recién configurada

**Pasos**

1. Revisa el interruptor «Leads → cotización SCTR»
2. Llega un lead nuevo
3. El superadmin activa el interruptor y llega otro lead

**Resultado esperado**

- El interruptor está desactivado
- Con el primer lead no se crea cotización
- Con el segundo se crea una cotización en Emifast

**Nota:** el interruptor se prueba en la etapa 2; los leads llegan en la etapa 4. Según #33, la cotización queda detrás de una interfaz: se prueba contra ella hasta que NOVIT entregue la documentación de Emifast. La interfaz es `CotizacionEmifast`; el caso usa una implementación falsa que registra las cotizaciones «creadas». Solo se encola un lead nuevo con RUC válido que no es cliente (P-138, #259).

```gherkin
  @CP-INT-09 @media
  Escenario: Cotización SCTR por lead, desactivada por defecto
    Dado la integración Emifast recién configurada
    Cuando Revisa el interruptor «Leads → cotización SCTR»
    Y Llega un lead nuevo
    Y El superadmin activa el interruptor y llega otro lead
    Entonces El interruptor está desactivado
    Y Con el primer lead no se crea cotización
    Y Con el segundo se crea una cotización en Emifast
```

### CP-INT-10 · Remitente según quién recibe

**Actor:** Sistema · **Reglas:** RN-ACT-06, RN-NOT-06 · **Prioridad:** Media · **Datos:** no-responder@ · notificaciones@novitlearning.pe

**Dado** la integración de correo conectada en producción

**Pasos**

1. Sale un recordatorio a un trabajador
2. Sale un aviso a un admin de empresa

**Resultado esperado**

- El del trabajador sale desde no-responder@ del dominio del portal
- El del admin sale desde notificaciones@novitlearning.pe

**Nota:** decisión #31. El remitente lo decide el mensaje, no los roles de la persona (P-126, #227).

```gherkin
  @CP-INT-10 @media
  Escenario: Remitente según quién recibe
    Dado la integración de correo conectada en producción
    Cuando Sale un recordatorio a un trabajador
    Y Sale un aviso a un admin de empresa
    Entonces El del trabajador sale desde no-responder@ del dominio del portal
    Y El del admin sale desde notificaciones@novitlearning.pe
```

### CP-INT-11 · Rotar la clave de correo o WhatsApp

**Actor:** Superadmin · **Reglas:** RN-INT-02, RN-INT-01 · **Prioridad:** Alta

**Dado** la integración de correo conectada

**Pasos**

1. Pulsa «Rotar» y pega una clave que el proveedor rechaza
2. Pulsa «Rotar» y pega una clave válida

**Resultado esperado**

- La primera falla la prueba y la clave anterior sigue en uso
- La segunda pasa la prueba y reemplaza a la anterior en el momento
- Los cambios quedan auditados, sin mostrar las claves

**Nota:** decisión #105. Se repite con WhatsApp.

```gherkin
  @CP-INT-11 @alta
  Escenario: Rotar la clave de correo o WhatsApp
    Dado la integración de correo conectada
    Cuando Pulsa «Rotar» y pega una clave que el proveedor rechaza
    Y Pulsa «Rotar» y pega una clave válida
    Entonces La primera falla la prueba y la clave anterior sigue en uso
    Y La segunda pasa la prueba y reemplaza a la anterior en el momento
    Y Los cambios quedan auditados, sin mostrar las claves
```

### CP-INT-12 · Emifast en la etapa 2: configurar sin sincronizar

**Actor:** Superadmin · **Reglas:** RN-INT-01, RN-INT-02, RN-INT-14 · **Prioridad:** Media

**Dado** el superadmin en Integraciones → Emifast

**Pasos**

1. Guarda la URL y el client_id
2. Pulsa «Rotar» en el secreto
3. Llama a POST /v1/integraciones/emifast/sincronizar

**Resultado esperado**

- La configuración se guarda y queda auditada
- El secreto nuevo queda cifrado y el anterior vence en 24 horas
- «Probar conexión» y «Sincronizar ahora» se ven deshabilitados con «Disponible cuando se conecte la API de Emifast»
- La llamada responde 409 CONFLICTO

**Nota:** Reemplazado por CP-EMI-10 (HU-E01 #76). Lleva la etiqueta @reemplazado: no se ejecuta ni cuenta en la e2e. Describía Emifast en la etapa 2 (P-106, #204; aprobado por NOVIT en #206), con «Probar conexión» y «Sincronizar ahora» deshabilitados y el 409; desde HU-E01, RN-INT-14 permite probar la conexión y sincronizar. Rotar el secreto sigue probado en CP-INT-04, y guardar la configuración, en la prueba de integración de la API (apps/api/test/integraciones.integracion.test.ts). NOVIT lo confirma en la puerta de la etapa 5 (#386).

```gherkin
  @CP-INT-12 @media @reemplazado
  Escenario: Emifast en la etapa 2: configurar sin sincronizar
    Dado el superadmin en Integraciones → Emifast
    Cuando Guarda la URL y el client_id
    Y Pulsa «Rotar» en el secreto
    Y Llama a POST /v1/integraciones/emifast/sincronizar
    Entonces La configuración se guarda y queda auditada
    Y El secreto nuevo queda cifrado y el anterior vence en 24 horas
    Y «Probar conexión» y «Sincronizar ahora» se ven deshabilitados con «Disponible cuando se conecte la API de Emifast»
    Y La llamada responde 409 CONFLICTO
```

### CP-INT-13 · Los parámetros del token cambian el 2FA

**Actor:** Superadmin y admin empresa · **Reglas:** RN-INT-07, RN-SEG-05 · **Prioridad:** Alta

**Dado** el token de seguridad con 5 minutos y 6 dígitos, y la admin de Empresa Andina sin dispositivo recordado

**Pasos**

1. El superadmin guarda 3 minutos y 8 dígitos
2. La admin ingresa y recibe su código
3. Ingresa el código a los 3 minutos y 10 segundos

**Resultado esperado**

- El código tiene 8 dígitos
- Responde «El código venció. Te enviamos uno nuevo.»
- El código anterior al cambio, si estaba pendiente, sigue con sus 5 minutos y 6 dígitos

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#206). Token de seguridad, P-106 (#204).

```gherkin
  @CP-INT-13 @alta
  Escenario: Los parámetros del token cambian el 2FA
    Dado el token de seguridad con 5 minutos y 6 dígitos, y la admin de Empresa Andina sin dispositivo recordado
    Cuando El superadmin guarda 3 minutos y 8 dígitos
    Y La admin ingresa y recibe su código
    Y Ingresa el código a los 3 minutos y 10 segundos
    Entonces El código tiene 8 dígitos
    Y Responde «El código venció. Te enviamos uno nuevo.»
    Y El código anterior al cambio, si estaba pendiente, sigue con sus 5 minutos y 6 dígitos
```

### CP-EMI-01 · Emifast crea el cliente

**Actor:** Emifast · **Reglas:** RN-INT-10, RN-INT-18 · **Prioridad:** Crítica · **Datos:** RUC 20512345671 (decisión #13)

**Dado** token client_credentials válido

**Pasos**

1. PUT /v1/emifast/empresas/20512345671 con razón social, póliza y admin

**Resultado esperado**

- 200 con empresa_id y creada = true
- Empresa origen = emifast; admin invitado

**Nota:** admin inicial, empresa existente y Kit de arranque de P-122 (#221); ver CP-EMI-20.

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

**Nota:** P-145 (#281): «lote rechazado» se lee como «el envío se rechaza»: 401 NO_AUTENTICADO «La firma X-Firma no corresponde al cuerpo enviado.» y no se guarda nada, ni lote ni payload.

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

### CP-EMI-09 · Retorno diario a Emifast

**Actor:** Sistema · **Reglas:** RN-INT-13 · **Prioridad:** Alta · **Datos:** 23:59 (hora de Lima)

**Dado** hoy se emitieron 2 certificados en Empresa Andina, la integración Emifast está conectada y hay 10 pares de trabajador activo y curso obligatorio: 6 en Aprobado, 1 en Por vencer con su recertificación ya creada y 3 en No iniciado

**Pasos**

1. Corre el envío de las 23:59

**Resultado esperado**

- Emifast recibe los 2 certificados con código, nota, fecha y vencimiento
- Recibe 70 % de cumplimiento SST, el mismo valor que muestra el tablero
- El envío va firmado con HMAC

**Nota:** fórmula de #30: una vez por trabajador y curso, sin contar aparte la recertificación (#25). Según #33 se prueba contra la interfaz propia hasta que NOVIT entregue la documentación de Emifast. Lo enviado se marca en certificado.emifast_enviado_en (P-121, #220). En Vercel el envío de las 23:59 no tiene programación hasta que se agregue en vercel.json: corre a mano con pnpm --filter @novit/api tarea:emifast --retorno o con «Sincronizar ahora» (P-145, #281).

```gherkin
  @CP-EMI-09 @alta
  Escenario: Retorno diario a Emifast
    Dado hoy se emitieron 2 certificados en Empresa Andina, la integración Emifast está conectada y hay 10 pares de trabajador activo y curso obligatorio: 6 en Aprobado, 1 en Por vencer con su recertificación ya creada y 3 en No iniciado
    Cuando Corre el envío de las 23:59
    Entonces Emifast recibe los 2 certificados con código, nota, fecha y vencimiento
    Y Recibe 70 % de cumplimiento SST, el mismo valor que muestra el tablero
    Y El envío va firmado con HMAC
```

### CP-EMI-10 · «Sincronizar ahora» una vez cada 10 minutos

**Actor:** Superadmin · **Reglas:** RN-INT-14 · **Prioridad:** Media

**Dado** la integración Emifast conectada, sin sincronizaciones en los últimos 10 minutos, con un registro corregido en sincronizacion_error y un retorno de certificado pendiente

**Pasos**

1. Pulsa «Sincronizar ahora»
2. Lo pulsa otra vez a los 9 minutos
3. Lo pulsa otra vez a los 11 minutos del primero

**Resultado esperado**

- La primera crea una sincronización de origen manual, reprocesa el registro con error y reenvía el certificado pendiente
- La segunda responde 429 y no crea otra
- La tercera crea una nueva

**Nota:** «Sincronizar ahora» no consulta planillas a Emifast: reprocesa errores y reenvía retornos (#33). Reprocesar vuelve a aplicar la fila desde el cuerpo original del lote (P-121, #220).

```gherkin
  @CP-EMI-10 @media
  Escenario: «Sincronizar ahora» una vez cada 10 minutos
    Dado la integración Emifast conectada, sin sincronizaciones en los últimos 10 minutos, con un registro corregido en sincronizacion_error y un retorno de certificado pendiente
    Cuando Pulsa «Sincronizar ahora»
    Y Lo pulsa otra vez a los 9 minutos
    Y Lo pulsa otra vez a los 11 minutos del primero
    Entonces La primera crea una sincronización de origen manual, reprocesa el registro con error y reenvía el certificado pendiente
    Y La segunda responde 429 y no crea otra
    Y La tercera crea una nueva
```

### CP-EMI-11 · Sincronización programada cada 6 horas

**Actor:** Sistema · **Reglas:** RN-INT-14 · **Prioridad:** Media · **Datos:** 6 horas

**Dado** la integración Emifast conectada, con un registro corregido en sincronizacion_error y un retorno pendiente

**Pasos**

1. Pasan 12 horas

**Resultado esperado**

- Hay 2 sincronizaciones de origen programada, con 6 horas entre ellas
- La primera reprocesa el registro con error y reenvía el retorno pendiente

**Nota:** alcance de #33. El webhook de Emifast no se prueba todavía: se implementa cuando NOVIT entregue su documentación. En Vercel la tarea de cada 6 horas no tiene programación hasta que se agregue en vercel.json: corre a mano con pnpm --filter @novit/api tarea:emifast --sincronizar o con «Sincronizar ahora»; en local la cola en memoria la programa sola (P-145, #281).

```gherkin
  @CP-EMI-11 @media
  Escenario: Sincronización programada cada 6 horas
    Dado la integración Emifast conectada, con un registro corregido en sincronizacion_error y un retorno pendiente
    Cuando Pasan 12 horas
    Entonces Hay 2 sincronizaciones de origen programada, con 6 horas entre ellas
    Y La primera reprocesa el registro con error y reenvía el retorno pendiente
```

### CP-EMI-12 · La póliza del lote es obligatoria

**Actor:** Emifast · **Reglas:** RN-INT-18 · **Prioridad:** Crítica · **Datos:** poliza_numero

**Dado** Empresa Andina con la póliza SCTR-2026-004512

**Pasos**

1. Envía un lote sin poliza_numero
2. Envía un lote con una póliza que no existe
3. Envía un lote con SCTR-2026-004512

**Resultado esperado**

- El primero responde 422 VALIDACION
- El segundo responde 404 POLIZA_NO_EXISTE
- El tercero responde 202 y sus trabajadores quedan en esa planilla

**Nota:** decisión #34. El 422 sale de «Códigos de error» de la API. Falta que Emifast confirme que enviará el campo.

```gherkin
  @CP-EMI-12 @crítica
  Escenario: La póliza del lote es obligatoria
    Dado Empresa Andina con la póliza SCTR-2026-004512
    Cuando Envía un lote sin poliza_numero
    Y Envía un lote con una póliza que no existe
    Y Envía un lote con SCTR-2026-004512
    Entonces El primero responde 422 VALIDACION
    Y El segundo responde 404 POLIZA_NO_EXISTE
    Y El tercero responde 202 y sus trabajadores quedan en esa planilla
```

### CP-EMI-13 · Un lote nunca da de baja por ausencia

**Actor:** Emifast · **Reglas:** RN-INT-12, RN-INT-18, RN-ACT-13 · **Prioridad:** Crítica · **Datos:** 40 → 41 → 40

**Dado** una planilla vigente con 40 trabajadores

**Pasos**

1. Envía un lote con 10 de ellos y 1 nuevo
2. Envía la baja de 1 trabajador por su endpoint

**Resultado esperado**

- Los 30 que no vinieron siguen en la planilla
- trabajadores_planilla pasa a 41
- Tras la baja pasa a 40

**Nota:** decisión #34.

```gherkin
  @CP-EMI-13 @crítica
  Escenario: Un lote nunca da de baja por ausencia
    Dado una planilla vigente con 40 trabajadores
    Cuando Envía un lote con 10 de ellos y 1 nuevo
    Y Envía la baja de 1 trabajador por su endpoint
    Entonces Los 30 que no vinieron siguen en la planilla
    Y trabajadores_planilla pasa a 41
    Y Tras la baja pasa a 40
```

### CP-EMI-14 · Trabajador de Emifast con correo o solo con celular

**Actor:** Emifast · **Reglas:** RN-INT-19, RN-ACT-16 · **Prioridad:** Crítica

**Dado** una planilla con dos trabajadores con correo y uno solo con celular

**Pasos**

1. Se procesa el lote
2. El primero con correo se activa por el QR y luego abre su invitación
3. El segundo con correo se activa por la invitación
4. El que solo tiene celular abre el QR

**Resultado esperado**

- Los que tienen correo quedan invitado y reciben la invitación por correo
- El de solo celular queda pre_matriculado y no se le envía nada
- Vale el primer camino que cada uno completa y el otro queda invalidado
- El de solo celular puede activarse con el QR

**Nota:** decisión #37. Abrir la invitación después de activarse por el QR responde 410 ENLACE_VENCIDO en POST /auth/activar, y quien se activó por la invitación recibe «ya_activo» al buscarse en el QR (P-152, #310).

```gherkin
  @CP-EMI-14 @crítica
  Escenario: Trabajador de Emifast con correo o solo con celular
    Dado una planilla con dos trabajadores con correo y uno solo con celular
    Cuando Se procesa el lote
    Y El primero con correo se activa por el QR y luego abre su invitación
    Y El segundo con correo se activa por la invitación
    Y El que solo tiene celular abre el QR
    Entonces Los que tienen correo quedan invitado y reciben la invitación por correo
    Y El de solo celular queda pre_matriculado y no se le envía nada
    Y Vale el primer camino que cada uno completa y el otro queda invalidado
    Y El de solo celular puede activarse con el QR
```

### CP-EMI-15 · Supervisor de Emifast sin correo

**Actor:** Emifast · **Reglas:** RN-INT-18, RN-USR-04 · **Prioridad:** Alta · **Datos:** nivel supervision y sin nivel

**Dado** dos puestos que no existen en la empresa

**Pasos**

1. Envía a una persona con puesto «Supervisor SST», nivel supervision y sin correo
2. Envía a otra con puesto «Ayudante» y sin nivel

**Resultado esperado**

- Las dos se aceptan y quedan con rol trabajador
- «Supervisor SST» se crea con nivel supervision
- «Ayudante» se crea con nivel operativo

**Nota:** decisión #38. Asignar después el rol supervisor está en CP-USR-14.

```gherkin
  @CP-EMI-15 @alta
  Escenario: Supervisor de Emifast sin correo
    Dado dos puestos que no existen en la empresa
    Cuando Envía a una persona con puesto «Supervisor SST», nivel supervision y sin correo
    Y Envía a otra con puesto «Ayudante» y sin nivel
    Entonces Las dos se aceptan y quedan con rol trabajador
    Y «Supervisor SST» se crea con nivel supervision
    Y «Ayudante» se crea con nivel operativo
```

### CP-EMI-16 · Lote de más de 1,000 trabajadores

**Actor:** Emifast · **Reglas:** RN-INT-18 · **Prioridad:** Alta

**Dado** un token válido de Emifast y Empresa Andina con la póliza SCTR-2026-004512

**Pasos**

1. Envía un lote de 1,001 trabajadores
2. Envía un lote de 1,000

**Resultado esperado**

- El primero responde 413 y no crea ningún lote ni usuario
- El segundo responde 202 con lote_id

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-EMI-16 @alta
  Escenario: Lote de más de 1,000 trabajadores
    Dado un token válido de Emifast y Empresa Andina con la póliza SCTR-2026-004512
    Cuando Envía un lote de 1,001 trabajadores
    Y Envía un lote de 1,000
    Entonces El primero responde 413 y no crea ningún lote ni usuario
    Y El segundo responde 202 con lote_id
```

### CP-EMI-17 · Fila sin apellido paterno

**Actor:** Emifast · **Reglas:** RN-INT-11, RN-INT-15 · **Prioridad:** Alta

**Dado** un lote con 3 trabajadores, uno sin apellido_paterno

**Pasos**

1. Se procesa el lote

**Resultado esperado**

- Los otros 2 quedan pre_matriculado y matriculados
- GET /v1/emifast/lotes/{lote_id} muestra estado procesado_con_errores y la fila con APELLIDO_REQUERIDO
- La integración Emifast queda requiere_revision

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-EMI-17 @alta
  Escenario: Fila sin apellido paterno
    Dado un lote con 3 trabajadores, uno sin apellido_paterno
    Cuando Se procesa el lote
    Entonces Los otros 2 quedan pre_matriculado y matriculados
    Y GET /v1/emifast/lotes/{lote_id} muestra estado procesado_con_errores y la fila con APELLIDO_REQUERIDO
    Y La integración Emifast queda requiere_revision
```

### CP-EMI-18 · Credenciales y token de Emifast

**Actor:** Emifast · **Reglas:** RN-INT-17 · **Prioridad:** Crítica

**Dado** el client_id de Emifast de FeSeguros

**Pasos**

1. Pide POST /v1/oauth/token con un client_secret incorrecto
2. Pide un token válido y llama a PUT /v1/emifast/empresas/{ruc} 61 minutos después
3. Llama a una ruta de Emifast con el token de acceso de un superadmin

**Resultado esperado**

- Las tres responden 401 y no cambian nada
- Ninguna respuesta revela si el client_id existe

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225).

```gherkin
  @CP-EMI-18 @crítica
  Escenario: Credenciales y token de Emifast
    Dado el client_id de Emifast de FeSeguros
    Cuando Pide POST /v1/oauth/token con un client_secret incorrecto
    Y Pide un token válido y llama a PUT /v1/emifast/empresas/{ruc} 61 minutos después
    Y Llama a una ruta de Emifast con el token de acceso de un superadmin
    Entonces Las tres responden 401 y no cambian nada
    Y Ninguna respuesta revela si el client_id existe
```

### CP-EMI-19 · Baja de Emifast que deja a la empresa sin admin

**Actor:** Emifast · **Reglas:** RN-INT-12, RN-USR-06, RN-USR-09 · **Prioridad:** Alta

**Dado** Empresa Andina con un solo admin_empresa activo, María Fuentes, que también está en la planilla

**Pasos**

1. Emifast envía la baja del documento de María

**Resultado esperado**

- La baja se aplica: María queda inactivo y sus matrículas abiertas pasan a cerrado
- Emifast recibe la respuesta normal, sin error
- Los admin de FeSeguros y NOVIT reciben un correo para nombrar un admin nuevo
- Los trabajadores de Andina siguen ingresando

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Primer caso de RN-USR-09.

```gherkin
  @CP-EMI-19 @alta
  Escenario: Baja de Emifast que deja a la empresa sin admin
    Dado Empresa Andina con un solo admin_empresa activo, María Fuentes, que también está en la planilla
    Cuando Emifast envía la baja del documento de María
    Entonces La baja se aplica: María queda inactivo y sus matrículas abiertas pasan a cerrado
    Y Emifast recibe la respuesta normal, sin error
    Y Los admin de FeSeguros y NOVIT reciben un correo para nombrar un admin nuevo
    Y Los trabajadores de Andina siguen ingresando
```

### CP-EMI-20 · Admin inicial y Kit de arranque

**Actor:** Emifast · **Reglas:** RN-INT-10, RN-ORG-08, RN-ACT-16 · **Prioridad:** Alta

**Dado** una empresa que no existe y otra que ya tiene admin activo

**Pasos**

1. Emifast envía PUT con la empresa nueva, su póliza y su admin
2. Envía PUT de la empresa existente con un admin distinto
3. Renueva la póliza de la empresa nueva sin hueco

**Resultado esperado**

- La empresa nueva queda con su admin invitado, que recibe la invitación y el Kit de arranque por correo, sin WhatsApp
- La empresa existente conserva su admin y no se crea otro
- La renovación sin hueco no reenvía el Kit y el enlace no cambia

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Admin inicial y Kit de arranque, P-122 (#221).

```gherkin
  @CP-EMI-20 @alta
  Escenario: Admin inicial y Kit de arranque
    Dado una empresa que no existe y otra que ya tiene admin activo
    Cuando Emifast envía PUT con la empresa nueva, su póliza y su admin
    Y Envía PUT de la empresa existente con un admin distinto
    Y Renueva la póliza de la empresa nueva sin hueco
    Entonces La empresa nueva queda con su admin invitado, que recibe la invitación y el Kit de arranque por correo, sin WhatsApp
    Y La empresa existente conserva su admin y no se crea otro
    Y La renovación sin hueco no reenvía el Kit y el enlace no cambia
```

### CP-EMI-21 · Emifast de una aseguradora no toca empresas de otra

**Actor:** Emifast · **Reglas:** RN-ORG-02, RN-SEG-08 · **Prioridad:** Crítica

**Dado** dos aseguradoras con su propia integración Emifast y una empresa de cada una

**Pasos**

1. Emifast de la primera envía trabajadores, bajas y pide el QR de la empresa de la segunda

**Resultado esperado**

- Las tres responden 404 y no cambian nada en la empresa de la segunda

**Nota:** propuesto por Luis (analista funcional) y aprobado por NOVIT (#225). Supuesto 3 de #225: la prueba crea una segunda aseguradora.

```gherkin
  @CP-EMI-21 @crítica
  Escenario: Emifast de una aseguradora no toca empresas de otra
    Dado dos aseguradoras con su propia integración Emifast y una empresa de cada una
    Cuando Emifast de la primera envía trabajadores, bajas y pide el QR de la empresa de la segunda
    Entonces Las tres responden 404 y no cambian nada en la empresa de la segunda
```

### CP-EMI-22 · Cliente y usuarios por Excel cuando Emifast no funciona

**Actor:** Admin aseguradora · **Reglas:** RN-INT-21, RN-INT-18, RN-INT-19 · **Prioridad:** Crítica

**Dado** un cliente que no existe y la aseguradora sin conexión con Emifast

**Pasos**

1. El admin de aseguradora revisa en «Cargar por Excel» un archivo con el cliente, su admin y 3 usuarios, uno con el DNI mal escrito
2. Confirma la carga

**Resultado esperado**

- Antes de confirmar ve el cliente nuevo, 2 usuarios nuevos y la fila con error, y no se guarda ni se envía nada
- El cliente queda con su póliza, su enlace de activación y su admin invitado
- El usuario sin correo queda pre_matriculado y el que tiene correo queda invitado
- El Excel de errores trae solo la fila del DNI mal escrito

**Nota:** Lo redactó PAX en T-167 (#614), con lo aprobado por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-EMI-22 @crítica @propuesto
  Escenario: Cliente y usuarios por Excel cuando Emifast no funciona
    Dado un cliente que no existe y la aseguradora sin conexión con Emifast
    Cuando El admin de aseguradora revisa en «Cargar por Excel» un archivo con el cliente, su admin y 3 usuarios, uno con el DNI mal escrito
    Y Confirma la carga
    Entonces Antes de confirmar ve el cliente nuevo, 2 usuarios nuevos y la fila con error, y no se guarda ni se envía nada
    Y El cliente queda con su póliza, su enlace de activación y su admin invitado
    Y El usuario sin correo queda pre_matriculado y el que tiene correo queda invitado
    Y El Excel de errores trae solo la fila del DNI mal escrito
```

### CP-EMI-23 · El Excel no duplica ni da de baja

**Actor:** Admin aseguradora y Emifast · **Reglas:** RN-INT-21, RN-INT-17 · **Prioridad:** Crítica

**Dado** un cliente cargado por Excel con dos trabajadores y su admin

**Pasos**

1. El admin de aseguradora confirma dos veces la misma revisión
2. Carga otro archivo del cliente con uno solo de los trabajadores y otro admin
3. Emifast vuelve a funcionar y envía al mismo trabajador

**Resultado esperado**

- La carga repetida se hace una sola vez
- El trabajador que no vino en el segundo archivo sigue en la planilla y el admin no cambia
- El trabajador que envía Emifast sigue siendo uno solo, con una matrícula por curso

**Nota:** Lo redactó PAX en T-167 (#614), con lo aprobado por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-EMI-23 @crítica @propuesto
  Escenario: El Excel no duplica ni da de baja
    Dado un cliente cargado por Excel con dos trabajadores y su admin
    Cuando El admin de aseguradora confirma dos veces la misma revisión
    Y Carga otro archivo del cliente con uno solo de los trabajadores y otro admin
    Y Emifast vuelve a funcionar y envía al mismo trabajador
    Entonces La carga repetida se hace una sola vez
    Y El trabajador que no vino en el segundo archivo sigue en la planilla y el admin no cambia
    Y El trabajador que envía Emifast sigue siendo uno solo, con una matrícula por curso
```

### CP-EMI-24 · Quién puede cargar por Excel

**Actor:** Admin aseguradora, admin de empresa, supervisor y trabajador · **Reglas:** RN-INT-21, RN-SEG-08 · **Prioridad:** Crítica

**Dado** dos aseguradoras y un cliente de la primera cargado por Excel

**Pasos**

1. El admin de empresa, el supervisor y el trabajador intentan revisar un archivo
2. El admin de la segunda aseguradora revisa el archivo del cliente de la primera y pide el resultado de su carga

**Resultado esperado**

- Los tres reciben 403 SIN_PERMISO
- El admin de la segunda aseguradora recibe 409 al revisar y 404 al pedir el resultado

**Nota:** Lo redactó PAX en T-167 (#614), con lo aprobado por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-EMI-24 @crítica @propuesto
  Escenario: Quién puede cargar por Excel
    Dado dos aseguradoras y un cliente de la primera cargado por Excel
    Cuando El admin de empresa, el supervisor y el trabajador intentan revisar un archivo
    Y El admin de la segunda aseguradora revisa el archivo del cliente de la primera y pide el resultado de su carga
    Entonces Los tres reciben 403 SIN_PERMISO
    Y El admin de la segunda aseguradora recibe 409 al revisar y 404 al pedir el resultado
```

### CP-EMI-25 · Plantilla vacía, ejemplo y archivo que no corresponde

**Actor:** Admin aseguradora · **Reglas:** RN-INT-21 · **Prioridad:** Alta

**Dado** la plantilla y el ejemplo descargados de «Cargar por Excel»

**Pasos**

1. El admin de aseguradora revisa la plantilla vacía
2. Revisa un Excel que no es la plantilla
3. Revisa el ejemplo lleno

**Resultado esperado**

- La plantilla vacía y el otro Excel responden un mensaje claro
- El ejemplo se revisa sin errores, con 5 usuarios, y no se puede confirmar
- No se guarda ningún cliente

**Nota:** Lo redactó PAX en T-167 (#614), con lo aprobado por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-EMI-25 @alta @propuesto
  Escenario: Plantilla vacía, ejemplo y archivo que no corresponde
    Dado la plantilla y el ejemplo descargados de «Cargar por Excel»
    Cuando El admin de aseguradora revisa la plantilla vacía
    Y Revisa un Excel que no es la plantilla
    Y Revisa el ejemplo lleno
    Entonces La plantilla vacía y el otro Excel responden un mensaje claro
    Y El ejemplo se revisa sin errores, con 5 usuarios, y no se puede confirmar
    Y No se guarda ningún cliente
```

### CP-EMI-26 · Quien se cargó por Excel solo con DNI se activa con el QR

**Actor:** Trabajador · **Reglas:** RN-INT-21, RN-ACT-01, RN-ACT-13 · **Prioridad:** Crítica

**Dado** un cliente cargado por Excel con dos trabajadores que solo tienen DNI y nombres

**Pasos**

1. Uno de ellos se activa con el QR de su empresa

**Resultado esperado**

- Queda activo con su correo y su PIN
- La empresa pasa de 0 % a 50 % en Activación

**Nota:** Lo redactó PAX en T-167 (#614), con lo aprobado por NOVIT el 26/12/2026. Propuesto: falta que NOVIT apruebe el texto del caso.

```gherkin
  @CP-EMI-26 @crítica @propuesto
  Escenario: Quien se cargó por Excel solo con DNI se activa con el QR
    Dado un cliente cargado por Excel con dos trabajadores que solo tienen DNI y nombres
    Cuando Uno de ellos se activa con el QR de su empresa
    Entonces Queda activo con su correo y su PIN
    Y La empresa pasa de 0 % a 50 % en Activación
```

## Cobertura de reglas

171 reglas; las 171 aparecen en al menos un caso (campo «Reglas»). RN-USR-09 tiene su primer caso en CP-EMI-19 (#225), y RN-LOG-01 a RN-LOG-08 (P-133, #254), en CP-LOG-01 a CP-LOG-07.

CP-COM-14, CP-COM-15 y CP-ACT-25 están aprobados por NOVIT, y los casos que ya ejercían las reglas de la versión 2.3 citan su código (#128).

NOVIT aprobó el 13/12/2026 los 77 casos que propuso Luis (analista funcional): 11 de la etapa 1 (#163: CP-PRO-14 a 20 y CP-CUR-11 a 14), 20 de la etapa 2 (#206: CP-CER-11 a 17, CP-CAL-08 a 10, CP-REP-06 a 11, CP-NOT-08 y 09, CP-INT-12 y 13) y 46 de la etapa 3 (#225: CP-RUT-05 a 13, CP-NOT-10 a 15, CP-ENC-14 a 20, CP-ORG-13 y 14, CP-PRO-21 a 24, CP-EMI-16 a 21 y CP-ACT-26 a 37). Se incorporaron con #234 junto con sus supuestos; cada uno lo cita en su nota.

NOVIT aprobó el 14/12/2026 los 26 casos de la etapa 4 que propuso Luis (analista funcional) en P-140 (#261): CP-COM-16 a 20 (HU-T09), CP-LOG-01 a 07 (HU-T10, prefijo nuevo para RN-LOG), CP-USR-18 a 21 (HU-T12), CP-ORG-15 a 17 (HU-S01), CP-CUR-15 a 17 (HU-S02) y CP-LEA-08 a 11 (HU-S03). Usan las propuestas aprobadas de P-132 a P-139 (#253 a #260) y se incorporaron con #265; cada uno lo cita en su nota.

T-47 (#326) agrega 8 casos con la etiqueta `@propuesto`, redactados a partir de las respuestas de NOVIT del 15/12/2026 a P-154 a P-159 (#316, #319 a #323): CP-ACT-38 (supervisor con dos sedes en la charla, T-48 #324), CP-ORG-18 (nombrar admin desde Clientes, HU-S01), CP-USR-22 a CP-USR-25 (equipo de la consola, HU-S06 #325), CP-COM-21 (supervisor en las comunidades de las sedes que supervisa, HU-T09) y CP-LOG-08 («Al día» y «Colaborador destacado», HU-T10). Completa CP-USR-19 con el cuarto pedido de la hora y «Olvidé mi PIN» al correo nuevo (P-155, #319) y precisa el Dado de CP-LOG-05 para que siga en 3 de 9 (P-159, #323). Ninguno está activo en `e2e/casos/activos.ts`: los activa la historia que los construye.

T-51 (#362) corrige el paso 3 de CP-USR-19 según P-165 (#348), opción a): la otra persona con contraseña intenta usar el correo de otra cuenta con contraseña de Andina y recibe 409 CONFLICTO. Lo activa en `e2e/casos/activos.ts`.

T-49 (#340) agrega CP-CUR-18 con la etiqueta `@propuesto` («Contenido SCORM» del admin, P-161 #339) y lo activa en `e2e/casos/activos.ts`.

T-59 (#378) agrega CP-ORG-20 con la etiqueta `@propuesto` (reenviar la invitación al admin activo que solo tiene PIN, P-168 #368, aprobada por NOVIT el 16/12/2026) y lo activa en `e2e/casos/activos.ts`.

NOVIT aprobó el 16/12/2026, en la puerta de la etapa 4 (#97), los 10 casos que tenían `@propuesto` antes de T-59: CP-ACT-38, CP-CUR-18, CP-ORG-18, CP-ORG-19, CP-USR-22 a CP-USR-25, CP-COM-21 y CP-LOG-08, y los textos «Debe quedar al menos un superadmin activo.» (CP-USR-24) y «Ya pediste 3 códigos. Espera una hora.» (cambio de correo, CP-USR-19). T-58 (#377) les quita la etiqueta; CP-ORG-20 la conserva hasta la puerta de la etapa 5 (#386). También marca CP-INT-12 con `@reemplazado`: lo reemplaza CP-EMI-10 (HU-E01 #76), y NOVIT lo confirma en la puerta de la etapa 5 (#386). Siguen 337 códigos CP; la e2e cuenta 336.

T-69 (#410) agrega CP-REP-12 con la etiqueta `@propuesto` (el superadmin y el admin de aseguradora entran al Tablero consolidado, decisión de NOVIT del 16/12/2026 en #45, opción A) y lo activa en `e2e/casos/activos.ts`: 338 códigos CP; la e2e cuenta 337.

T-73 (#418) agrega CP-INI-01 y CP-INI-02 con la etiqueta `@propuesto` (Inicio con el próximo evento, las novedades de sus comunidades y sus logros, DF §4.2 y decisión #155; textos de P-175, #425) y los activa en `e2e/casos/activos.ts`: 340 códigos CP; la e2e cuenta 339.

T-74 (#419) agrega CP-COM-22 con la etiqueta `@propuesto` (el curso y el reproductor llevan a la comunidad del curso y a la evaluación final, pedido de NOVIT del 16/12/2026) y lo activa en `e2e/casos/activos.ts`: 341 códigos CP; la e2e cuenta 340.

T-79 (#434) agrega RN-NOT-07 (recordatorio manual, P-178 #433 punto 1, con la propuesta de P-180 #443) y CP-NOT-16 a CP-NOT-18 con la etiqueta `@propuesto`, y los activa en `e2e/casos/activos.ts`: 344 códigos CP; la e2e cuenta 343.

T-82 (#437) agrega CP-RUT-14 con la etiqueta `@propuesto` (avance promedio de cada ruta en la lista del admin, P-178 #433 punto 3, con P-181 #449, aprobada el 20/12/2026) y lo activa en `e2e/casos/activos.ts`: 345 códigos CP; la e2e cuenta 344.

T-84 (#439) agrega CP-COM-23 y CP-COM-24 con la etiqueta `@propuesto` (historial de mis preguntas en el reproductor y «Moderan:», P-178 #433 puntos 6 y 7, con P-182 #450, aprobada el 20/12/2026) y los activa en `e2e/casos/activos.ts`: 347 códigos CP; la e2e cuenta 346.

T-80 (#435) agrega CP-CUR-19 y CP-CUR-20 con la etiqueta `@propuesto` (la ficha del curso, RN-CUR-11, y el «Historial de versiones», decisión de NOVIT en P-178 #433, puntos 2 y 12) y los activa en `e2e/casos/activos.ts`: 349 códigos CP; la e2e cuenta 348.

T-83 (#438) agrega CP-REP-13 a CP-REP-15 con la etiqueta `@propuesto` (pestañas «Por curso» y «Certificados y vencimientos» de Reportes, P-178 #433 punto 4, con P-183 #454, aprobada el 20/12/2026) y los activa en `e2e/casos/activos.ts`: 352 códigos CP; la e2e cuenta 351.

T-81 (#436) agrega CP-USR-26 y CP-USR-27 con la etiqueta `@propuesto` («Ver perfil» y «Avance» en Usuarios, P-178 #433 punto 5, con P-184 #456, aprobada el 20/12/2026) y los activa en `e2e/casos/activos.ts`: 354 códigos CP; la e2e cuenta 353.

T-85 (#440) agrega RN-RUT-05 («Recomendados para tu puesto») y CP-CUR-21, CP-CUR-22 y CP-PRO-25 con la etiqueta `@propuesto` (recomendados por puesto, buscador de cursos de la cabecera y «⬇ Descargar obligatorios», decisión de NOVIT en P-178 #433, puntos 8 a 10) y los activa en `e2e/casos/activos.ts`: 357 códigos CP; la e2e cuenta 356.

T-89 (#465) agrega CP-USR-28 a CP-USR-30 con la etiqueta `@propuesto` (foto de perfil: subirla, rechazar otro tipo o más de 5 MB, quitarla y verla solo en la propia empresa; P-185 #464, aprobada el 20/12/2026) y los activa en `e2e/casos/activos.ts`: 360 códigos CP; la e2e cuenta 359.

T-103 (#497) agrega CP-EVA-17 y CP-EVA-18 con la etiqueta `@propuesto` (el sorteo no repite las preguntas que la matrícula ya vio y, con un banco chico, completa con las vistas hace más tiempo; RN-EVA-02 ajustada por P-188 #496, aprobada el 21/12/2026) y los activa en `e2e/casos/activos.ts`: 362 códigos CP; la e2e cuenta 361. NOVIT aprobó el texto de los dos casos el 21/12/2026 y dejan `@propuesto`.

NOVIT aprobó el 22/12/2026, para la puerta de la etapa 5 (#386), los 24 casos que seguían con `@propuesto`: CP-COM-22, CP-COM-23, CP-COM-24, CP-CUR-19, CP-CUR-20, CP-CUR-21, CP-CUR-22, CP-INI-01, CP-INI-02, CP-NOT-16, CP-NOT-17, CP-NOT-18, CP-ORG-20, CP-PRO-25, CP-REP-12, CP-REP-13, CP-REP-14, CP-REP-15, CP-RUT-14, CP-USR-26, CP-USR-27, CP-USR-28, CP-USR-29, CP-USR-30. Dejan la etiqueta; los totales no cambian.

T-135 (#562) agrega RN-NOT-08 a RN-NOT-10 (plantillas de correo por rol, momento de envío y modo de pruebas, aprobado por NOVIT el 24/12/2026) y CP-NOT-19 a CP-NOT-33 con la etiqueta `@propuesto`, y los activa en `e2e/casos/activos.ts`: 377 códigos CP; la e2e cuenta 376. Cambia el último resultado de CP-CER-12 (ya sale el correo de curso aprobado). Ajusta RN-CER-01, RN-ENC-07, RN-NOT-06, RN-RUT-02 y RN-USR-07. Agrega también RN-NOT-12 (avisos programados) y CP-NOT-36 a CP-NOT-43 con `@propuesto`, que se prueban en la integración de la API y no se activan en la e2e: en total, 385 códigos CP; la e2e cuenta 384 y ejecuta 376.

T-160 (#601) agrega RN-RPS-01 a RN-RPS-07 (repaso después de aprobar, aprobado por NOVIT el 25/12/2026) y CP-RPS-01 a CP-RPS-07 con la etiqueta `@propuesto`. Activa CP-RPS-01 a CP-RPS-05 en `e2e/casos/activos.ts`; CP-RPS-06 y CP-RPS-07 se prueban en la integración de la API: en total, 392 códigos CP; la e2e cuenta 391. CP-NOT-19 pasa a 58 plantillas.

T-170 (#621) agrega RN-PRA-01 a RN-PRA-10 (práctica en el puesto, aprobada por NOVIT el 26/12/2026) y CP-PRA-01 a CP-PRA-11 con la etiqueta `@propuesto`. Activa CP-PRA-01 a CP-PRA-03 y CP-PRA-06 a CP-PRA-10 en `e2e/casos/activos.ts`; CP-PRA-04, CP-PRA-05 y CP-PRA-11 se prueban en la integración de la API: en total, 408 códigos CP. CP-NOT-19 pasa a 60 plantillas.

T-167 (#614) agrega RN-INT-21 (cliente y usuarios por Excel cuando Emifast no funcione, aprobado por NOVIT el 26/12/2026) y CP-EMI-22 a CP-EMI-26 con la etiqueta `@propuesto`. Activa CP-EMI-22, CP-EMI-24 y CP-EMI-25 en `e2e/casos/activos.ts`; CP-EMI-23 y CP-EMI-26 se prueban en la integración de la API: en total, 397 códigos CP.

| Módulo | Reglas | Con caso | Sin caso |
| --- | --- | --- | --- |
| ORG · Organización y empresas | 10 | 10 | — |
| USR · Usuarios | 9 | 9 | — |
| SEG · Acceso y seguridad | 15 | 15 | — |
| CUR · Cursos y contenido | 11 | 11 | — |
| RUT · Rutas de aprendizaje | 5 | 5 | — |
| PRO · Matrícula y progreso | 10 | 10 | — |
| BAN · Banco de preguntas | 11 | 11 | — |
| EVA · Evaluación final | 10 | 10 | — |
| CER · Calificaciones y certificación | 9 | 9 | — |
| RPS · Repaso después de aprobar | 7 | 7 | — |
| PRA · Práctica en el puesto | 10 | 10 | — |
| ENC · Encuestas de satisfacción | 12 | 12 | — |
| COM · Comunidades | 10 | 10 | — |
| LOG · Logros | 8 | 8 | — |
| NOT · Notificaciones | 11 | 11 | — |
| REP · Reportes | 4 | 4 | — |
| LEA · Leads FeSeguros | 5 | 5 | — |
| ACT · Activación de trabajadores (autoservicio por DNI) | 16 | 16 | — |
| INT · Integraciones | 19 | 19 | — |
| **Total** | **192** | **192** | **0** |
