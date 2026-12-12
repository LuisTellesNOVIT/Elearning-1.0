# CLAUDE.md — NOVIT Learning

Instrucciones para PAX al trabajar en este repositorio. La especificación completa está en `docs/especificacion/`.

## Producto

Plataforma de capacitación SST «Escuela de Prevención» de FeSeguros, operada por NOVIT. Jerarquía: aseguradora (FeSeguros) → empresa cliente → sede. Usuarios: trabajadores (operarios, jefes y gerentes), supervisores, admin de empresa, admin de aseguradora y superadmin NOVIT. Se dice «trabajadores», nunca «obreros». Toda la interfaz, los mensajes y los datos de prueba están en español de Perú.

## Stack

Node.js 24; Next.js 16.5.1 (App Router) + React 19.3.1 + TypeScript en el frontend y NestJS 12.6.3 + TypeScript en el backend, la última versión estable de cada uno; PostgreSQL 18 con Prisma 7; JWT con refresh, 2FA y RLS por empresa; Meta WhatsApp Cloud API para las notificaciones que lo permiten (nunca en la activación). Las versiones exactas se fijan en los `package.json` del monorepo (#49).

Se aloja primero en Vercel y luego migra a AWS (decisiones #1, #2 y #98). Colas, archivos y correo van detrás de interfaces propias:

| Pieza | Local | CI | Vercel | AWS |
| --- | --- | --- | --- | --- |
| Base de datos | Neon (rama `desarrollo`) | PostgreSQL 18 en contenedor de GitHub | Neon (rama por PR) | RDS |
| Colas | En memoria | En memoria | Vercel Queues | BullMQ + Redis 7 |
| Archivos | Disco | Disco | Vercel Blob privado | S3 |
| Correo | JSON local, sin envío | JSON local | Resend | Amazon SES |

**Sin Docker en local.** No agregues docker-compose ni servicios locales. El detalle está en `docs/especificacion/especificacion/03-modelo-de-datos.md`, sección 1.

## Cómo trabajar

- Construye por fases (documento funcional, sección del plan). No empieces una fase hasta que NOVIT apruebe la anterior.
- Cada módulo de NestJS corresponde a un módulo del modelo de datos. Respeta los nombres de tablas, campos y enums tal como están.
- Implementa cada regla RN-xxx en la capa que indica (UI, API, BD, JOB) con el mensaje y el código HTTP indicados.
- Cada endpoint sigue `07-api-rest.md`: ruta, roles y reglas. Errores con el formato y los códigos de la sección «Códigos de error».
- Cada transición de estado sigue `08-maquinas-de-estado.md`; cualquier otra responde 409 `TRANSICION_INVALIDA`.
- Una historia de usuario está terminada cuando pasan sus casos CP-xxx (archivos `.feature`) y sus criterios de aceptación.
- Cita los códigos RN-xxx, CP-xxx y HU-xxx en commits, PR y nombres de pruebas.

## Decisiones que no se cambian

- **Activación por DNI:** la planilla SCTR que envía Emifast es la lista de matrícula. Los trabajadores llegan solo con DNI y nombres, quedan pre-matriculados y se activan solos con el QR o enlace de su empresa: DNI, segundo apellido, correo con código de 6 dígitos y PIN (RN-ACT-01 a RN-ACT-16).
- **Sin WhatsApp en la activación:** los códigos y avisos de la activación salen solo por correo (RN-ACT-06, CP-ACT-16).
- **Evaluación:** solo cuenta la evaluación final; los certificados duran 1 año.
- **Fuera de alcance:** IA, licencias y pagos, «Mi plan», evaluación entre pares, integración con Odoo.

## Dudas

Si la especificación no responde algo, abre un issue con la etiqueta `pregunta-funcional` y sigue con otra tarea. No inventes comportamiento.
