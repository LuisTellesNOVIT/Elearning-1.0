# NOVIT Learning · Escuela de Prevención

Plataforma de capacitación en seguridad y salud en el trabajo de FeSeguros, operada por NOVIT.
Monorepo TypeScript con pnpm y Turborepo.

## Estructura

```
apps/
  web/        Next.js (App Router): portales del trabajador, admin y superadmin
  api/        NestJS: API REST /v1 con OpenAPI
packages/
  db/         Prisma: esquema, migraciones por etapa y conexión a PostgreSQL 18
  reglas/     Reglas de negocio RN-… como funciones puras, con sus pruebas
  ui/         Marca FeSeguros (#287DA1, Roboto, logos) y componentes de los tres portales
e2e/          Casos CP-… en Playwright
```

La especificación funcional está en `docs/especificacion/`.

### Componentes y marca (`packages/ui`)

- La web importa `@novit/ui/estilos.css` en `app/layout.tsx` e inyecta `variablesCss()` en `:root`.
  Roboto se sirve desde el sitio (`@fontsource/roboto`); los logos están en `apps/web/public/marca/`.
- Los menús de cada portal están en `menus.ts`; `filtrarMenu(portal, permisos)` oculta lo que el
  rol no puede usar (matriz de «Enums y catálogos» §4). La API sigue siendo la que controla el acceso.
- `/vitrina/trabajador`, `/vitrina/admin` y `/vitrina/consola` muestran los componentes con el marco
  de cada portal para revisar la marca, el teclado y los 360 px. Responden 404 si el servidor corre
  con `APP_ENTORNO=produccion` (se decide en cada petición, no al compilar).

## Requisitos

- Node.js 24, desde la 24.7 (`.nvmrc`), y pnpm 11.4 o superior.
- Una rama de desarrollo en [Neon](https://neon.tech) (PostgreSQL 18), solo para lo que use la base
  de datos. No se usa Docker.
- Google Chrome instalado para las pruebas e2e (Playwright usa el Chrome del sistema).

## Primeros pasos

```bash
pnpm install
cp .env.example .env      # revisa y ajusta los valores
pnpm dev                  # levanta la web (http://localhost:3000) y la API (http://localhost:4000/v1)
```

La API no necesita servicios locales: por defecto usa colas en memoria, archivos en disco y correo
local (que no envía nada). Su estado está en `GET /v1/salud` y el contrato OpenAPI en
`/v1/openapi` (interfaz) y `/v1/openapi.json`, salvo en producción, donde no se publica.

## Sin Docker: dónde corre cada pieza

En la máquina solo corre Node. Decisión de NOVIT del 12/12/2026 (#2, #49).

| Pieza         | Local                    | CI (GitHub Actions)         | Vercel (pruebas y producción) | AWS (#98)        |
| ------------- | ------------------------ | --------------------------- | ----------------------------- | ---------------- |
| Base de datos | Neon, rama de desarrollo | PostgreSQL 18 en contenedor | Neon, una rama por PR         | RDS PostgreSQL   |
| Colas         | En memoria               | En memoria                  | Vercel Queues                 | BullMQ + Redis 7 |
| Archivos      | Disco, URL firmadas      | Disco                       | Vercel Blob privado           | Amazon S3        |
| Correo        | JSON local, sin envío    | JSON local                  | Resend                        | Amazon SES       |

Para la base de datos, crea una rama de desarrollo en Neon y pon su URL directa (sin `-pooler`)
en `DATABASE_URL`. `pnpm test` no la necesita.

## Comandos

| Comando                             | Qué hace                                               |
| ----------------------------------- | ------------------------------------------------------ |
| `pnpm dev`                          | Web y API en modo desarrollo                           |
| `pnpm build`                        | Compila todos los paquetes                             |
| `pnpm lint`                         | ESLint compartido (`eslint.config.mjs`)                |
| `pnpm typecheck`                    | TypeScript estricto (`tsconfig.base.json`)             |
| `pnpm test`                         | Pruebas unitarias, sin servicios externos (Vitest)     |
| `pnpm e2e`                          | Compila web y API y corre las pruebas e2e (Playwright) |
| `pnpm test:integracion`             | Pruebas contra PostgreSQL real (ver «CI»)              |
| `pnpm format` / `pnpm format:check` | Prettier                                               |

## Base de datos

El esquema está en `packages/db/prisma/schema.prisma` y sigue los nombres exactos de
`03-modelo-de-datos.md` y `05-enums-y-catalogos.md`. Cada etapa agrega sus tablas en su propia
migración (`packages/db/prisma/migrations/`); la primera crea las de la etapa 0 y carga los roles del
sistema y el catálogo de permisos (decisión #58).

```bash
pnpm --filter @novit/db migrate:dev --name etapa_1_aprender   # crea una migración nueva contra tu rama de Neon
pnpm --filter @novit/db migrate:deploy                        # aplica las migraciones pendientes
pnpm --filter @novit/db migrate:verificar                     # falla si el esquema no coincide con la base
```

Lo que Prisma no expresa (índices sobre expresiones, `NULLS NOT DISTINCT`, `CHECK`) se escribe a mano
en la migración y lo cubre `packages/db/src/esquema.integracion.test.ts`. `src/esquema.test.ts`
compara el esquema con la especificación sin base de datos.

### Datos semilla (Empresa Andina)

`pnpm --filter @novit/db semilla` carga los datos de prueba de la etapa 0 (#54): FeSeguros, Empresa
Andina con sus 4 sedes y 14 puestos, los 48 trabajadores del Excel de ejemplo de calificaciones y
una cuenta por rol de gestión (admin de empresa, supervisor de Planta Lima, admin de aseguradora y
superadmin). Los cursos, bancos y calificaciones los agregan las etapas 1 y 2.

La etapa 2 (#192) agrega los 168 certificados del Excel (140 vigentes, 14 por vencer y 14 vencidos),
con códigos fijos en el formato de #27, las 28 matrículas de recertificación sin iniciar, las
plantillas de mensajes y las filas de integración (desactivadas y sin secretos). Los estados son los
del Excel a la fecha de corte 04/12/2026; si después corre el job diario de certificados en un
ambiente, avanzan con la fecha real (RN-CER-04); una nueva carga de la semilla los vuelve a los del
Excel.

La etapa 3 (#223) agrega la póliza `SCTR-2026-004512` (2026), el enlace `ANDINA` y una planilla de 40
trabajadores operativos con 31 activados o en charla (78 %, CP-ACT-14): los 27 de Planta Lima y Unidad
Minera Sur más 13 nuevos que llegan de Emifast `pre_matriculado`, entre ellos Juan Alberto Quispe
Mamani (DNI 45781236, sin correo). Dos de los nuevos ya activaron su cuenta con el correo
`cuadrilla.andina@example.com` y el PIN de prueba de `datos-etapa-3.ts` (CP-ACT-06), y dos fueron a
una charla cerrada. Suma el sello en progreso, una solicitud pendiente y una aprobada con inclusión
pendiente, la ruta «Inducción operativa» (SST y ALT) para el puesto Electricista, la encuesta de
satisfacción con 34 envíos y 25 respuestas (NPS 72, 4.5/5), las plantillas de la etapa 3 y un
`client_id` de prueba en Emifast. Los trabajadores nuevos no tienen matrículas: las cifras de las
etapas 1 y 2 no cambian. La semilla guarda la clave del QR (`activacion/ANDINA/qr.png`), pero no
genera el archivo; lo genera HU-A14.

Al terminar, el comando corre el proceso retroactivo de logros de la API (RN-LOG-07, #354:
`pnpm --filter @novit/api semilla:logros`): puntos e insignias de lo ya hecho, sin avisos, con la
misma marca en `registro_auditoria` que deja el job de las 00:30, que así no lo repite. Norma
(45392423) entra a Logros con sus insignias en vez de «0 de 9».

- Se puede correr las veces que quieras: busca cada fila por su clave natural y no duplica nada.
- Solo corre con `APP_ENTORNO=local` o `pruebas`, y nunca en el despliegue de producción de Vercel.
- Las contraseñas se guardan solo como hash argon2id. La clave de prueba está en `.env.example`.
- Los datos están en `packages/db/src/semilla/datos-etapa-0.ts`. Lo que la especificación no
  trae sigue las decisiones #122 y #123.
- Corre como dueño de las tablas (el usuario de `DATABASE_URL`), que no está sujeto a la RLS.

### Catálogo del prototipo: 18 cursos y seis rutas (#458, #497)

`pnpm --filter @novit/db semilla:catalogo` agrega, sobre la semilla ya cargada, los 12 cursos generales
que faltan para los 18 del prototipo (con lecciones, banco de 20 preguntas y evaluación, todo
«[MUESTRA]») y seis rutas de Empresa Andina (las tres del prototipo y una por cargo: operario, jefe y
gerente, T-103 #497), activas y **sin asignar**: asignarlas matricula y avisa a
los trabajadores (RN-RUT-02). No forma parte de la semilla ni de la CI, que esperan 6 cursos.

```bash
APP_ENTORNO=pruebas DATABASE_URL='<URL directa del dueño>' pnpm --filter @novit/db semilla:catalogo --simular  # no guarda nada
APP_ENTORNO=pruebas DATABASE_URL='<URL directa del dueño>' pnpm --filter @novit/db semilla:catalogo            # carga
```

- Todo va en una transacción: o se carga completo o no cambia nada. `--simular` hace la carga, la
  deshace y muestra qué crearía. Contra Neon puede tardar varios minutos (límite: 15).
- Aborta si no existe Empresa Andina o alguno de los 6 cursos de la semilla, o si otro curso ya usa uno
  de los códigos o títulos. Igual que la semilla, nunca corre en producción.
- Se puede repetir: no borra ni duplica filas. Reconoce sus cursos por un id fijo; si alguien editó el
  curso, sus lecciones, su banco o su evaluación después de la carga, no lo vuelve a tocar. Una ruta
  que ya existe tampoco se toca, ni sus asignaciones.
- Los datos están en `datos-catalogo.ts` y `datos-catalogo-preguntas.ts`; las portadas, ilustraciones
  propias en SVG, en `apps/web/public/muestra/cursos/`.

### Cursos nuevos (#593, #609, #613)

`pnpm --filter @novit/db semilla:nuevos` (con `-- --simular` no guarda nada) agrega a una base ya cargada los
doce cursos que no están en el prototipo (MANOS, ORDEN, SOL, INCID, IPERC, ESTRES, HOSTIG, COMITE, LIDER, IZAJE,
EXCAV y MONTAC), con sus 2 partes, sus ejercicios, su banco de 60 preguntas y su evaluación, y las cuatro rutas de
`rutas-nuevas.ts` en Empresa Andina, sin asignar a nadie. Se puede repetir y respeta lo que se edite en la consola:
una ruta que ya existe no se toca. Los datos están en `datos-nuevos.ts`, `nuevos/`, `bancos/`, `videos-nuevos.ts`,
`videos-gestion.ts` y `videos-campo.ts`.

### Segunda marca para demostraciones (#625)

`pnpm --filter @novit/db semilla:demo-marcas` (con `-- --simular` no guarda nada) agrega a una base ya cargada una
segunda aseguradora, de tipo IAFAS, para mostrar dos marcas en la misma plataforma (RN-ORG-09): 3 planes con 100
afiliados ficticios en 42 familias, 2 empresas cliente con 40 titulares y 9 familiares (RN-ORG-10) y 9 cuentas de
gestión; los cursos y rutas de salud; avances, evaluaciones, certificados (también por vencer y vencidos), reseñas y
encuestas respondidas; puntos, insignias y rachas; y comunidades. Unas pocas cuentas quedan por activar, inactivas o
bloqueadas. Va todo en una transacción, solo agrega, se puede repetir y no genera ningún
envío: deja apagados los correos de esa marca. De la marca predeterminada solo cambia una cosa: sus cursos generales
quedan reservados a ella.

- Pide dos variables de entorno, que no van en el repositorio: `DEMO_MARCAS_CLAVE` (contraseña del equipo) y
  `DEMO_MARCAS_PIN` (PIN de 6 dígitos de los afiliados). Solo hacen falta la primera vez.
- `semilla:salud` carga solo los cursos y las rutas, en una base que ya tiene la aseguradora de salud y sus planes.
- Los datos están en `datos-demo-marcas.ts`. En producción cada base tiene una sola aseguradora.

### Videos de muestra de los cursos (#519, #532)

`pnpm --filter @novit/db semilla:videos` (con `--simular` no guarda nada) pone el video corto de cada curso
en su lección de una base ya cargada, sin correr la semilla base. Se puede repetir y no toca una lección
que ya tiene otro recurso. La guía de evacuación (`EVAC`) no trae lección de video: la agrega y sube la
versión del curso (RN-CUR-05), solo si nadie tiene avance. Los videos
están en `apps/web/public/videos-muestra/`; los subtítulos y el PDF de muestra, en `packages/db/muestras/`,
y la lista, en `datos-videos.ts`. La API entrega el video desde la web (`WEB_ORIGEN`) y sube
los demás al almacenamiento la primera vez que se abren; nunca en producción
(`APP_ENTORNO=produccion`). Un especialista debe validar el contenido antes de usarlo en una capacitación real.

### Aislamiento por empresa (RLS, #52)

La migración `20261213010000_rls_alcance` activa Row Level Security en todas las tablas y crea el rol
`novit_app` (sin login ni clave). La API se conecta con `novit_api`, que es miembro de `novit_app`
(ver «Rol de conexión de la API»).

- Toda consulta hecha en nombre de un usuario va dentro de `ejecutarConAlcance(cliente, contexto, …)`
  de `@novit/db`: la transacción hace `SET LOCAL ROLE novit_app` y fija `app.nivel`,
  `app.empresa_id`, `app.aseguradora_id` y `app.usuario_id`. Sin contexto, no se ve ninguna fila.
- La base aísla por empresa y por aseguradora. La sede del supervisor y «lo propio» del trabajador
  los filtra la API con el guard de alcance (`apps/api/src/seguridad`).
- Desde la etapa 3 (#223) el contexto lleva además `app.sedes` (supervisor), `app.propio`
  (trabajador), `app.integracion_id` (API de Emifast, acotada a su aseguradora) y `app.camino`
  (pasos públicos de la activación). Solo los leen las políticas de las tablas de la etapa 3: en
  Activación el supervisor ve solo su sede, el trabajador solo sus envíos de encuesta, y solo Emifast,
  el superadmin y el sistema ven los lotes. Los caminos públicos (`/public/activacion/…`, `/e/{token}`)
  leen con funciones `SECURITY DEFINER` que devuelven solo lo que necesita cada paso.
- Una tabla nueva necesita su `ENABLE ROW LEVEL SECURITY` y su política en la misma migración;
  `rls.integracion.test.ts` falla si alguna tabla queda sin RLS.
- El dueño de las tablas no está sujeto a la RLS: las migraciones y las semillas corren como dueño.
- En la API, el cliente de Prisma es privado de `BaseDatos` (`apps/api/src/base-datos`) y se consulta
  solo con `conAlcance`, `conContexto` o `conSistema`. Fuera de esa carpeta, el lint (y
  `uso-del-cliente.test.ts`) rechaza `.cliente`, `crearClientePrisma`, `$queryRawUnsafe` y
  `$executeRawUnsafe`: el SQL a mano se escribe con `tx.$queryRaw` y parámetros (#142).

### Rol de conexión de la API (#142)

La API **no** se conecta como dueña de las tablas. La migración `20261214010000_rol_api` crea el rol
`novit_api`:

- con LOGIN, pero **sin contraseña** (no hay claves en el repositorio): cada ambiente se la asigna;
- miembro de `novit_app` con INHERIT y SET, y de ningún otro rol;
- sin SUPERUSER, BYPASSRLS, CREATEROLE ni CREATEDB, y dueño de nada.

Así, aunque una consulta no hiciera el `SET ROLE novit_app`, la RLS le aplica igual: sin contexto no
ve ninguna fila, y no puede desactivar la RLS ni cambiar el esquema
(`packages/db/src/rol-api.integracion.test.ts`). La migración es idempotente; si encuentra un
`novit_api` con atributos que saltan la RLS o con otras membresías, falla en lugar de cambiarlo.

| Quién                                            | Rol              | Variable                                      |
| ------------------------------------------------ | ---------------- | --------------------------------------------- |
| La API en ejecución                              | `novit_api`      | `DATABASE_URL` (con pooler en Neon)           |
| Migraciones del despliegue                       | Dueño de la rama | `DATABASE_URL_UNPOOLED` (directa, sin pooler) |
| Semilla, `migrate:dev` y `migrate:deploy` a mano | Dueño de la rama | `DATABASE_URL` de tu `.env`                   |

`migrate:despliegue` se niega a migrar con `novit_api` (si falta `DATABASE_URL_UNPOOLED` y
`DATABASE_URL` ya es la de la API, el build falla con un mensaje que lo dice).

Al arrancar, la API comprueba con qué usuario conecta (#149). Con `APP_ENTORNO=produccion`, si es
dueño de las tablas, superusuario o tiene BYPASSRLS (él o un rol al que pertenece), o si no puede
comprobarlo, **no arranca** y lo dice en el log, nombrando al usuario y nunca la URL. Con `pruebas`
solo deja un aviso en el log (las vistas previas conectan como dueño); en `local` no se comprueba.

**Asignar la contraseña (pasos para NOVIT).** Primero se fusiona y despliega la migración; después:

1. En la consola de Neon, **SQL Editor**, rama principal, con el dueño de la base
   (`neondb_owner`): `ALTER ROLE novit_api PASSWORD '<clave>';`. Genera la clave con un gestor de
   contraseñas o `openssl rand -hex 24` (Neon exige claves largas) y guárdala solo en el gestor de
   NOVIT. **No crees `novit_api` desde la pantalla «Roles» de Neon**: esos roles entran a
   `neon_superuser` y la migración los rechaza.
2. En Vercel, **Settings → Environment Variables**, ambiente **Production**: cambia `DATABASE_URL`
   por la URL **con pooler** de la rama principal con ese rol:
   `postgresql://novit_api:<clave>@<host-pooler>/<base>?sslmode=require` (el mismo host y la misma
   base que la URL actual; solo cambian el usuario y la clave). Deja `DATABASE_URL_UNPOOLED` como
   está: es la del dueño y la usan las migraciones. Si Vercel no deja editar `DATABASE_URL` porque
   la administra la integración de Neon, no la borres ni desconectes la integración: avisa en #142.
3. **Redeploy** de `main`. En el log del build debe seguir apareciendo
   `[migraciones] … (DATABASE_URL_UNPOOLED)`. Luego `/v1/salud` responde 200 e iniciar sesión con
   una cuenta de la semilla funciona.
4. Para comprobar el rol, en el SQL Editor:
   `SELECT usename FROM pg_stat_activity WHERE datname = current_database();` muestra conexiones
   de `novit_api` después de usar la web.
5. **Cambiar la clave** (rotación o fuga): repite los pasos 1 a 3 con una clave nueva.

Las vistas previas de cada PR siguen con la URL que pone la integración de Neon en su rama (el dueño):
ahí la RLS depende del `SET ROLE`, como antes. En local, `DATABASE_URL` sigue siendo el dueño de tu
rama de desarrollo, porque con ella corren la semilla y las migraciones. En AWS (#98) se repite el
esquema: las migraciones con el usuario maestro de RDS y la API con `novit_api`, con la clave en
Secrets Manager.

## Colas, archivos y correo

La lógica de negocio usa interfaces propias (`apps/api/src/infraestructura`) y la
implementación se elige con variables de entorno:

| Interfaz                     | Local (probada)                                    | Otras                         |
| ---------------------------- | -------------------------------------------------- | ----------------------------- |
| Colas (`COLAS_DRIVER`)       | `local`: en memoria, con reintentos e idempotencia | `vercel`: Vercel Queues       |
| Archivos (`ARCHIVOS_DRIVER`) | `local`: disco, con URLs firmadas de 15 min        | `s3`, `vercel` (Blob privado) |
| Correo (`CORREO_DRIVER`)     | `local`: guarda cada correo como JSON, sin enviar  | `resend`                      |

Si a una implementación le falta configuración, la API no arranca y dice qué variable falta.

- **Vercel Queues todavía no acepta trabajos.** Cada tema necesita una ruta de entrega y su
  disparador en `vercel.json`; mientras no existan, encolar o registrar un procesador falla.
- En Vercel ningún servicio puede ser `local`, y `APP_ENTORNO` debe ser `pruebas` o `produccion`:
  si falta o no es válido, la API no arranca. Fuera de Vercel, por defecto es `local`.
- Con el modo de pruebas encendido (RN-NOT-10), en cualquier ambiente, todo correo real se redirige al
  buzón de `CORREO_PRUEBAS` o al que NOVIT fije en la plataforma. Solo se apaga con
  `CORREO_DOMINIO_VERIFICADO=1`.

## Despliegue en Vercel

El ambiente de pruebas (#55) es **un solo proyecto de Vercel con
[Services](https://vercel.com/docs/services)** (beta, disponible en el plan Hobby), configurado en
`vercel.json` de la raíz. Se publica con el dominio por defecto `https://<proyecto>.vercel.app`.

| Servicio | Raíz        | Framework | Rutas públicas      | Build                                                                   |
| -------- | ----------- | --------- | ------------------- | ----------------------------------------------------------------------- |
| `api`    | `apps/api/` | `nestjs`  | `/v1/*`             | `turbo build` de `@novit/api` y `@novit/db`, luego `migrate:despliegue` |
| `web`    | `apps/web/` | `nextjs`  | todo lo demás (`/`) | `turbo build` de `@novit/web`                                           |

- **Un mismo dominio.** El navegador llama a la API con rutas relativas `/v1/...`: no hay CORS y
  las cookies del refresh quedan en el mismo sitio. La API conserva su prefijo `/v1`
  (`07-api-rest.md`, «Base `/v1`», el mismo que usa Emifast), por eso la regla es `/v1/(.*)` y no
  `/api/(.*)`: Vercel entrega la ruta original al servicio, sin quitarle el prefijo.
- **Código de servidor de la web.** Usa `process.env.API_URL`, que Vercel inyecta con el
  _binding_ del servicio `web` solo en ejecución (no en el build ni en el middleware). En local,
  `apps/web/next.config.ts` reenvía `/v1/*` a `http://localhost:4000`.
- **NestJS como función.** Vercel corre la API como una sola función con el builder de NestJS
  (`@vercel/nestjs`). `framework: "nestjs"` es obligatorio: sin él Vercel detecta `apps/api` como
  «Vite» (por Vitest). El builder ejecuta el `buildCommand` y busca el punto de entrada en
  `outputDirectory` (`dist/main.js`, compilado por `nest build` con los metadatos de los
  decoradores); solo lo acepta si importa `@nestjs/core`, y por eso `main.ts` usa `NestFactory`
  directamente (`apps/api/test/despliegue-vercel.test.ts`). La documentación de Vercel no dice qué
  versiones de NestJS admite y su ejemplo oficial usa NestJS 11: NestJS 12.6.3 corre en el
  ambiente de calidad desde el primer despliegue.
- **Migraciones.** El build del servicio `api` termina con `pnpm --filter @novit/db run
migrate:despliegue` (`packages/db/src/despliegue/`), que:
  - solo corre en un build de Vercel (`VERCEL_ENV` = `production` o `preview`);
  - aplica `prisma migrate deploy` con la URL directa de la rama de Neon del despliegue
    (`DATABASE_URL_UNPOOLED`, o `DATABASE_URL` si no hay otra), y rechaza una URL con `-pooler` o
    con el rol de la API (`novit_api`, #142);
  - en una vista previa se niega a migrar la rama principal (`BASE_DATOS_HOST_PRINCIPAL`), y en
    producción solo migra esa rama;
  - **nunca carga la semilla**. Los datos de Empresa Andina del ambiente de pruebas se cargan
    aparte (#54), nunca con `APP_ENTORNO=produccion`.
- **Ambientes.** El despliegue «Production» de Vercel (rama `main`) **es el ambiente de pruebas de
  NOVIT**: lleva `APP_ENTORNO=pruebas`. Cada PR tiene una vista previa («Preview») con su propia
  rama de Neon (`preview/<rama>`), también con `APP_ENTORNO=pruebas`. La producción real llega con
  AWS (#98).
- **Antes del lanzamiento real** (#366): el despliegue que atienda a usuarios reales lleva
  `APP_ENTORNO=produccion` y no lleva `CODIGOS_FIJOS` ni `CORREO_DRIVER=local`; con eso la API
  rechaza los códigos fijos y el correo sin envío. Mientras el despliegue «Production» de Vercel
  siga siendo el ambiente de calidad (`VERCEL_ENV=production` con `APP_ENTORNO=pruebas`), la API
  arranca, pero en cada arranque registra la advertencia «Ambiente de pruebas en el despliegue de
  producción de Vercel: códigos fijos activos (000000)…» en **Logs**.
- **Registros.** Cada respuesta de la API lleva `X-Request-Id` (el `x-vercel-id` de Vercel si
  existe; si no, el `X-Request-Id` del cliente o un UUID nuevo). Fuera de local cada registro es
  una línea JSON con `request_id`, que se filtra en **Logs** del proyecto. Cada solicitud deja una
  línea `MÉTODO /ruta estado ms` sin la consulta (`?…`). Un 500 devuelve el mismo `request_id`.
  Dónde verlos y qué alertas llegan: [Logs y alertas](#logs-y-alertas-t-61-380).

### Variables de entorno

Se cargan en **Settings → Environment Variables** del proyecto, que las comparte con los dos
servicios. «Ambos» significa Production y Preview. Nunca pongas valores reales en el repositorio.

| Variable                          | Quién la pone                | Ambiente   | Valor                                                                                        |
| --------------------------------- | ---------------------------- | ---------- | -------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                    | Integración de Neon / A mano | Ambos      | URL con pooler; en Production, la de `novit_api` (#142); en cada vista previa, la de su rama |
| `DATABASE_URL_UNPOOLED`           | Integración de Neon          | Ambos      | URL directa del dueño; la usan las migraciones                                               |
| `PGHOST`, `PGUSER`, `POSTGRES_*`… | Integración de Neon          | Ambos      | Sin uso en el código                                                                         |
| `BLOB_READ_WRITE_TOKEN`           | Blob store (al conectarlo)   | Ambos      | Token del store privado                                                                      |
| `VERCEL_OIDC_TOKEN`               | Vercel                       | Ambos      | Autentica Vercel Queues; no se define                                                        |
| `VERCEL`, `VERCEL_ENV`, `PORT`    | Vercel                       | Ambos      | No se definen                                                                                |
| `API_URL`                         | Vercel (binding)             | Ambos      | URL interna de la API para la web; no se define                                              |
| `ENABLE_EXPERIMENTAL_COREPACK`    | A mano                       | Ambos      | `1` (usa pnpm 11.4.0 de `packageManager`; sin esto Vercel usa pnpm 9 o 10)                   |
| `APP_ENTORNO`                     | A mano                       | Ambos      | `pruebas`                                                                                    |
| `BASE_DATOS_HOST_PRINCIPAL`       | A mano                       | Ambos      | Host directo de la rama principal de Neon, p. ej. `ep-xxx.us-east-1.aws.neon.tech`           |
| `API_URL_PUBLICA`                 | A mano                       | Ambos      | `https://<proyecto>.vercel.app`                                                              |
| `WEB_ORIGEN`                      | A mano                       | Ambos      | `https://<proyecto>.vercel.app`; es también el dominio del QR del certificado (ver abajo)    |
| `COLAS_DRIVER`                    | A mano                       | Ambos      | `vercel`                                                                                     |
| `ARCHIVOS_DRIVER`                 | A mano                       | Ambos      | `vercel`                                                                                     |
| `CORREO_DRIVER`                   | A mano                       | Ambos      | `resend`                                                                                     |
| `RESEND_API_KEY`                  | A mano (secreto)             | Ambos      | API key de Resend con permiso solo de envío                                                  |
| `CORREO_REMITENTE`                | A mano                       | Ambos      | Remitente de un dominio verificado en Resend (ver abajo)                                     |
| `CORREO_PRUEBAS`                  | A mano                       | Ambos      | Buzón de NOVIT: todo correo se redirige ahí                                                  |
| `CORREO_DOMINIO_VERIFICADO`       | A mano                       | Ambos      | `1` con los dominios verificados (#382); sin ella el modo de pruebas no se apaga             |
| `CORREO_WEBHOOK_SECRETO`          | A mano (secreto)             | Ambos      | Secreto `whsec_…` del webhook de Resend a `/v1/webhooks/correo`; sin él responde 401 siempre |
| `ALERTAS_CORREO`                  | A mano                       | Production | `ltelles@novit.pe` (decisión de NOVIT, #380): alertas al equipo NOVIT; varios, con comas     |
| `SECRETOS_CLAVE_CIFRADO`          | A mano (secreto)             | Ambos      | 32 bytes en base64 (`openssl rand -base64 32`); sin ella no se guardan secretos ni SSO       |

No se usan en Vercel: `API_PUERTO`, `ARCHIVOS_LOCAL_*`, `CORREO_LOCAL_DIRECTORIO` ni `S3_*`. Los
secretos de JWT, 2FA y WhatsApp llegan con las historias que los usan (login, #98 para AWS) y se
agregan entonces a esta tabla y a `.env.example`.

`SECRETOS_CLAVE_CIFRADO` cifra los secretos de las integraciones (RN-INT-02) y el estado del SSO:
si se cambia, los secretos ya guardados no se pueden leer y hay que volver a cargarlos en la
consola. Usa una clave distinta en Production y en Preview.

**`WEB_ORIGEN` y el QR del certificado.** El PDF del certificado lleva un QR a
`{WEB_ORIGEN}/verificar/{codigo}` (`certificados.service.ts`). RN-CER-01 pide el dominio del portal:
hoy la web y la API comparten dominio, así que coinciden. Si el portal pasa a otro dominio (p. ej.
el de FeSeguros, #98), cambia `WEB_ORIGEN` y regenera los PDF guardados (abajo).

**Regenerar los PDF de los certificados.** Los PDF se guardan una vez en `pdf_key`, con la firma y
el cargo de muestra marcados «[MUESTRA]» hasta que FeSeguros los entregue (#28). Después de cambiar
la firma en `apps/api/src/certificacion/certificados/pdf-certificado.ts`, o `WEB_ORIGEN`, corre con
las variables del ambiente (base, almacenamiento y `WEB_ORIGEN`):

```bash
pnpm --filter @novit/api build
pnpm --filter @novit/api tarea:regenerar-pdf                      # todos, sin los revocados
pnpm --filter @novit/api tarea:regenerar-pdf --empresa=<id>       # solo una empresa (se repite)
pnpm --filter @novit/api tarea:regenerar-pdf --codigo=FS-SST-2026-7KQ2M9XA
```

Escribe `{"regenerados": n, "fallidos": [códigos]}` y sale con 1 si alguno falló; se puede repetir.

### Consumo de los schedules (plan Hobby)

Los `schedules` de `vercel.json` encolan un trabajo en su tema a la hora indicada (America/Lima).
El plan Hobby da unas 5,000 ejecuciones programadas al mes; hoy hay 12 y usan unas 3,250:

| Schedule                    | Cuándo               | Ejecuciones al mes | Qué hace                                                                                       |
| --------------------------- | -------------------- | ------------------ | ---------------------------------------------------------------------------------------------- |
| `evaluacion-cierre`         | Cada 15 minutos      | ~2,880             | Cierra los intentos vencidos (RN-EVA-06) y encola los avisos programados (RN-NOT-12)           |
| `emifast-sincronizacion`    | Cada 6 horas         | ~120               | Sincronización con Emifast (RN-INT-14)                                                         |
| `logros-diaria`             | 00:30 todos los días | ~30                | Miembros de las comunidades (RN-COM-09) e insignias diarias (P-159)                            |
| `certificados-vencimientos` | 00:05 todos los días | ~30                | Por vencer, vencidos, recertificación y avisos (HU-T08)                                        |
| `activacion-diaria`         | 02:00 todos los días | ~30                | % de activación y sello (RN-ACT-13), solicitudes a 48 h y vencidas (HU-A14)                    |
| `activacion-sin-arranque`   | 02:00 todos los días | ~30                | Pólizas «sin arranque» para la aseguradora (RN-ACT-15, HU-S05)                                 |
| `auditoria-depuracion`      | 03:00 todos los días | ~30                | Borra la auditoría de más de 2 años (RN-SEG-12, #102) y los pedidos de correo de más de 7 días |
| `automatizaciones-diarias`  | 07:00 todos los días | ~30                | Evaluación diaria de las automatizaciones (P-112, HU-A08)                                      |
| `reportes-programados`      | 08:00 todos los días | ~30                | Envía los reportes programados vencidos (RN-REP-02)                                            |
| `emifast-retorno`           | 23:59 todos los días | ~30                | Retorno de certificados a Emifast (RN-INT-13)                                                  |
| `activacion-seguimiento`    | Lunes 08:00          | ~4                 | Seguimiento semanal al admin (RN-ACT-15)                                                       |
| `logros-racha`              | Lunes 00:15          | ~4                 | Puntos por racha semanal (RN-LOG-04)                                                           |
| **Total**                   |                      | **~3,250**         |                                                                                                |

Un schedule nuevo debe sumarse a esta tabla. Si el total se acerca al límite, conviene espaciar
`evaluacion-cierre` (cada 30 minutos son ~1,440) o pasar al plan Pro. Los reintentos de cada cola
(`maxDeliveries`) no cuentan como ejecuciones programadas. Las tareas de la etapa 3 que propuso
T-25 (#223) ya están en esta tabla o dentro de otra tarea: el recordatorio a 48 h y el vencimiento
de las solicitudes van en `activacion-diaria`, y los de las encuestas (RN-ENC-06/07) se encolan
como pasos de cada envío en el tema `encuestas`, sin schedule. Los 13 avisos programados
(RN-NOT-12, T-135 #562) tampoco tienen schedule propio: `evaluacion-cierre` los encola en el tema
`avisos-programados` en cada corrida, de 07:00 a 21:00; si se espacia, esos correos salen más tarde.

**Remitente.** Resend no envía desde `*.vercel.app` (no se pueden publicar SPF ni DKIM ahí). Para
pruebas usa el dominio de prueba de Resend o un dominio de NOVIT verificado en Resend. Mientras el
modo de pruebas esté encendido (RN-NOT-10, T-135 #562), en cualquier ambiente todo correo se redirige
a `CORREO_PRUEBAS` o al buzón que guarde NOVIT, no sale a trabajadores reales, y sale siempre desde
`CORREO_REMITENTE`, aunque el mensaje pida otro remitente. Se apaga con
`PATCH /plantillas-correo/modo-pruebas`, y solo con `CORREO_DOMINIO_VERIFICADO=1`: entonces cada correo
llega a su destinatario desde los remitentes de la integración de correo (`no-responder@novit.pe` cuando
`novit.pe` esté verificado en Resend, RN-NOT-06). RN-ACT-06 y RN-NOT-06
(«no-responder@ del dominio del portal», SPF, DKIM y DMARC) se cumplen recién cuando FeSeguros
publique esos registros (#31, #98); hasta entonces «no caer en spam» no está probado.

### Conectar el repositorio (pasos para NOVIT)

1. **Importar.** En Vercel, **Add New → Project**, elige `LuisTellesNOVIT/Elearning-1.0` y el
   preset **Services** («Import multi-service project»). Deja la raíz del repositorio como _Root
   Directory_: Vercel lee `vercel.json` y crea los servicios `web` y `api`. No cambies el framework
   ni los comandos en el panel: los define `vercel.json`.
2. **Variables manuales.** Antes del primer despliegue (o justo después, y luego **Redeploy**),
   carga en Production y Preview `ENABLE_EXPERIMENTAL_COREPACK=1`, `APP_ENTORNO=pruebas`,
   `COLAS_DRIVER=vercel`, `ARCHIVOS_DRIVER=vercel`, `CORREO_DRIVER=resend`, `RESEND_API_KEY`,
   `CORREO_REMITENTE`, `CORREO_PRUEBAS`, `CORREO_WEBHOOK_SECRETO` y `SECRETOS_CLAVE_CIFRADO`.
   `API_URL_PUBLICA` y `WEB_ORIGEN` se cargan con el dominio
   que Vercel asigna al proyecto.
3. **Neon.** En **Integrations → Neon** (Marketplace), conecta el proyecto de Neon existente
   (PostgreSQL 18) a este proyecto de Vercel, para Production y Preview, y activa **Preview
   branching** («crear una rama por cada vista previa»). Copia el host directo de la rama principal
   (sin `-pooler`) en `BASE_DATOS_HOST_PRINCIPAL`. Las ramas `preview/<rama>` se borran cuando se
   borra su despliegue (Vercel los guarda 6 meses): conviene acortar la retención o borrarlas al
   cerrar el PR.
4. **Blob.** En **Storage → Create → Blob**, crea un store con acceso **privado** y conéctalo al
   proyecto en Production y Preview. Vercel agrega `BLOB_READ_WRITE_TOKEN`.
5. **Queues.** No hay que crear nada: Vercel Queues se autentica con `VERCEL_OIDC_TOKEN`. Cada tema
   necesitará su disparador en el `functions` del servicio `api` cuando exista el primer trabajo.
6. **Desplegar.** Haz **Redeploy** de `main`. En el log del build del servicio `api` debe aparecer
   `[migraciones] Vercel production: prisma migrate deploy en ep-…` y luego «No pending
   migrations» o las migraciones aplicadas.
7. **Comprobar** en `https://<proyecto>.vercel.app`:
   - `/` muestra la web y `/v1/salud` responde 200 con su cabecera `X-Request-Id`;
   - en **Logs**, filtrando por ese `request_id`, aparece la línea `GET /v1/salud 200`;
   - abre un PR de prueba: su vista previa crea la rama `preview/<rama>` en Neon y migra esa rama.

### Primer superadmin en producción (pasos para NOVIT, T-46 #313)

La base de producción empieza vacía: la semilla está bloqueada en producción porque sus claves
son públicas. El primer superadmin se da de alta con un comando que NOVIT ejecuta desde su
terminal; los siguientes se crean desde la aplicación. Necesitas Node.js 24 y pnpm, el
repositorio clonado y, en Vercel, `TOTP_CLAVE_CIFRADO` y `WEB_ORIGEN` ya cargados.

1. **Prepara el repositorio** (una sola vez): `pnpm install`.
2. **Pon la URL de producción solo en esta terminal**, sin guardarla en ningún archivo ni en el
   historial. Copia de Neon la URL **directa** (sin `-pooler`) del dueño de la rama principal y,
   en la terminal de macOS (zsh), pégala cuando te la pida:

   ```sh
   read -s "DATABASE_URL?Pega la URL de producción y presiona Enter: " && export DATABASE_URL
   ```

   El comando no lee el `.env`: siempre usa la `DATABASE_URL` de la terminal.

3. **Ejecuta el comando** con los datos de la persona (el apellido materno es opcional;
   `--tipo-documento` es `dni`, `ce` o `pasaporte`; `--web-origen` es el dominio de la web):

   ```sh
   pnpm --filter @novit/db run crear-superadmin -- \
     --tipo-documento dni --documento 40123456 \
     --nombres "Carla" --apellido-paterno "Medina" --apellido-materno "Soto" \
     --correo carla.medina@novit.pe --web-origen https://novit-learning.vercel.app
   ```

   Muestra el host de la base (nunca la URL completa) y el enlace
   `https://…/activar/{token}`. Valida el documento y el correo como el alta de usuarios, hace
   todo en una transacción y deja el alta en `registro_auditoria` (`usuario.crear`, método
   `comando`). Se niega si ya hay un superadmin activo o invitado.

4. **Cierra la sesión de la URL**: `unset DATABASE_URL` (o cierra la terminal).
5. **Abre el enlace** (vence a los 7 días y sirve una sola vez; no lo compartas): la persona define
   su contraseña y, en su primer ingreso, registra su app autenticadora (RN-SEG-04). El correo no
   hace falta: el enlace sale en la consola.

**Si el enlace venció sin usarse** (P-171, #371). Mientras no haya ningún superadmin activo, nadie
puede reenviarlo desde «Equipo». Repite los pasos 2 y 4 y, en el 3, ejecuta el comando con
`--reemitir` y solo el dominio de la web:

```sh
pnpm --filter @novit/db run crear-superadmin -- --reemitir \
  --web-origen https://novit-learning.vercel.app
```

Solo funciona si no hay ningún superadmin activo, hay exactamente un superadmin invitado y su
enlace ya no está vigente; en cualquier otro caso se niega sin escribir nada. Anula los enlaces
anteriores, emite uno nuevo de 7 días y lo muestra en la consola, sin cambiar los datos de la
persona. Queda en `registro_auditoria` como reenvío (`usuario.reenviar_invitacion`, método
`comando`).

### Almacenamiento de funciones (plan Hobby, T-65 #384)

El plan Hobby admite **10 GB de «Functions Storage» por proyecto**: la suma de las funciones de
**todos los despliegues que siguen guardados**, no solo del que está en línea. Si se llena, los
despliegues nuevos fallan, incluido el del ambiente de pruebas. Cada despliegue de `main` guarda
la web y cuatro funciones de NestJS, armadas por `apps/api/scripts/empaquetar-vercel.mjs`:

| Función           | Carpeta             | Antes de #384             | Después de #384           |
| ----------------- | ------------------- | ------------------------- | ------------------------- |
| `api`             | `salida-vercel`     | 38,7 MB                   | 28,5 MB                   |
| `cola-r60`        | `salida-colas/r60`  | 26,3 MB                   | 26,3 MB                   |
| `cola-r120`       | `salida-colas/r120` | 26,3 MB                   | 26,3 MB                   |
| `cola-r300`       | `salida-colas/r300` | 26,3 MB                   | 26,3 MB                   |
| Total (sin `web`) |                     | 117,6 MB (39,6 MB en zip) | 107,3 MB (36,8 MB en zip) |

- **Swagger UI.** La API solo lleva los archivos de `swagger-ui-dist` que usa `/v1/openapi`
  (`ARCHIVOS_SWAGGER_UI`); el resto del paquete eran mapas de fuentes y variantes que nadie carga.
- **Control en la CI.** `node scripts/verificar-tamano-funciones-vercel.mjs` (paso «Tamaño de las
  funciones de Vercel», después de armar las salidas) falla si una función supera **32 MB** o trae
  mapas de fuentes. Si una dependencia nueva lo hace fallar, revisa primero qué traza
  `empaquetar-vercel.mjs`; subir el límite se acuerda en un issue.
- **Lo que más pesa son los despliegues antiguos.** Reducir el paquete no basta: con unos 120 MB
  por despliegue, 9,4 GB equivalen a varias decenas de despliegues guardados. Vercel no los borra
  solo mientras no haya una política de retención.

**Borrar despliegues antiguos (pasos para NOVIT).** Lo hace una persona de NOVIT con acceso al
proyecto en Vercel; PAX no tiene acceso.

1. En el proyecto, abre **Deployments** y filtra por el ambiente **Production**.
2. Deja el despliegue en línea (el que tiene la etiqueta **Current**) y los **5 más recientes**, para
   poder volver atrás con _Instant Rollback_.
3. Selecciona los demás, más todos los que terminaron en **Error** o **Canceled**, y bórralos
   (**Delete**). El borrado no se puede deshacer.
4. Revisa **Usage → Functions Storage** al día siguiente: la meta es quedar por debajo de 6 GB.

**Política de retención.** En **Settings** del proyecto, en la retención de despliegues
(_Deployment Retention_), deja: despliegues con error o cancelados, 1 semana; vistas previas,
1 semana; producción, 1 mes. Con un despliegue por fusión a `main`, eso mantiene el almacenamiento
muy por debajo del límite. El despliegue en línea nunca se borra por retención.

## Logs y alertas (T-61 #380)

§11 pide «logs estructurados con request_id, métricas de errores y alertas al equipo NOVIT». El
piloto está en Vercel Hobby, que no envía logs a servicios externos (P-169 #369): la API manda las
alertas por correo con su propio proveedor (Resend en Vercel; en local y en la CI, JSON en
`CORREO_LOCAL_DIRECTORIO`, sin envío).

**Dónde ver los logs.** Panel de Vercel → proyecto → **Logs** (_Runtime Logs_). Cada línea es un
JSON con `level`, `context`, `message` y `request_id`:

- en la API, el `request_id` es el `X-Request-Id` de la respuesta (el `x-vercel-id` de Vercel);
- en las colas (servicios `cola-r60`, `cola-r120` y `cola-r300`), es `trabajo-<id del mensaje>`.

Filtra por el `request_id` que trae la alerta o el error 500. Ningún registro lleva correos,
celulares, documentos, tokens ni claves: `apps/api/src/comun/depurar-registro.ts` los reemplaza
(`[correo]`, `[celular]`, `[documento]`, `[token]`, `[oculto]`) y lo comprueba
`apps/api/test/observabilidad.e2e.test.ts`. El plan Hobby guarda los logs poco tiempo: por eso cada
alerta trae lo necesario para empezar (request_id, ruta, error).

**A quién llega cada alerta.** A los correos de `ALERTAS_CORREO` (hoy `ltelles@novit.pe`, decisión
de NOVIT del 16/12/2026). No pasan por `CORREO_PRUEBAS` y no llevan datos personales (P-174 #406).
Sin la variable, la alerta solo queda en **Logs** (nivel `warn`, contexto `Alertas`).

| Alerta                                  | Cuándo                                                                                                           | Qué trae                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Error 5xx                               | Cada respuesta 5xx de la API (no hay umbral, P-174)                                                              | `request_id`, método, ruta, estado y error  |
| Un schedule falló                       | Uno de los 12 schedules de vercel.json lanza un error                                                            | Schedule, cron y error                      |
| Un schedule no corrió                   | Sin corrida correcta en su periodo (15 min, 6 h, 1 día o 1 semana) más 60 minutos                                | Schedule, cron y última corrida correcta    |
| Un mensaje de cola agotó sus reintentos | Falla en su última entrega (perfil r60: 5, r120: 3, r300: 5; en memoria, 3)                                      | Tema, id del trabajo (`request_id`) y error |
| Emifast requiere revisión               | La integración pasa a `requiere_revision` (RN-INT-15): planilla o bajas con errores, o sincronización con fallos | Integración, origen, lote o sincronización  |

**Para no saturar.** La misma alerta (mismo tipo y ruta, schedule, tema o integración) no se repite
en 30 minutos; las omitidas se cuentan en el siguiente correo de esa alerta. Como máximo salen 20
correos de alerta por hora. La cuenta vive en `registro_auditoria` (acción `alerta.enviar`), así vale
para todas las instancias; si la base no responde, cada instancia decide con su memoria.

**Cómo se sabe que un schedule no corrió.** Con `ALERTAS_CORREO`, cada corrida correcta deja
`programacion.ejecutar` en `registro_auditoria`. La revisión la hacen las corridas de los schedules y,
de respaldo, las solicitudes a la API (una vez cada 30 minutos por instancia), así se nota aunque
dejen de correr todos. Un schedule nuevo en `PROGRAMACIONES_VERCEL` necesita un cron que
`periodoMaximoMs` entienda (lo exige su prueba) y correr su trabajo con `vigilar(...)`.

## Copia de seguridad (T-62 #381)

§11 pide «copia diaria, retención de 30 días y prueba de restauración mensual». Con los planes
gratuitos del piloto (Vercel Hobby y Neon Free, P-169 #369) el historial de Neon dura horas, no 30
días, así que la copia sale de Neon todos los días con `.github/workflows/respaldo.yml`. Lo que la
especificación no cubre (pérdida máxima de 24 h, archivos de Blob y artefactos en un repositorio
público) está en P-172 (#392); mientras NOVIT responde se aplica su propuesta conservadora.

| Qué                       | Cuándo                           | Cómo                                                                                                                                    |
| ------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Copia diaria              | 03:00 de Lima (08:00 UTC)        | `pg_dump` en una instantánea consistente, cifrado con AES-256-GCM, restaurado y verificado en un PostgreSQL 18 temporal de GitHub       |
| Retención                 | 30 días                          | Artefacto `respaldo-novit-respaldo-AAAAMMDDTHHMMSSZ` de la ejecución, con `retention-days: 30`; GitHub lo borra solo                    |
| Simulacro de restauración | Día 1 de cada mes, 05:00 de Lima | Descarga la última copia guardada, la restaura, verifica datos, auditoría y RLS, corre `migrate:verificar` y arranca la API contra ella |
| Alerta                    | Si cualquiera de los dos falla   | Abre el issue «Alerta · Falló la copia de seguridad de la base (T-62)», o lo comenta si ya está abierto, con el enlace a la ejecución   |

Los dos se pueden correr a mano en **Actions → Respaldo → Run workflow** (`respaldo` o `simulacro`;
el simulacro acepta el nombre de un artefacto para restaurar una copia concreta). El resumen de cada
ejecución muestra las tablas, las filas, el tamaño y la duración de cada paso.

**Qué verifica cada restauración** (`scripts/respaldo/verificar.sh`):

- **Datos:** por cada tabla, la misma cantidad de filas y el mismo md5 de las filas que en la
  instantánea copiada. La firma se calcula en la misma transacción de `pg_dump`, así coincide
  aunque la aplicación siga escribiendo.
- **Seguridad:** la RLS de cada tabla, las políticas, los triggers, las funciones y los permisos de
  `novit_app` y `novit_api` coinciden con el origen.
- **Comprobaciones activas:** `registro_auditoria` rechaza `TRUNCATE` y `UPDATE` (solo inserción,
  #53) y `novit_app` sin contexto no ve empresas ni usuarios (RLS, #52). Todo se deshace.

La CI repite todo en cada PR con la semilla (paso «Copia de seguridad y restauración (T-62)» y
«Simulacro de restauración con la API (T-62)»): también comprueba que la verificación falla si se
altera una fila, se quita un trigger de la auditoría o se apaga la RLS de una tabla.

### Secrets (pasos para NOVIT)

En GitHub, **Settings → Secrets and variables → Actions → New repository secret**. Sin ellos el
workflow falla con «Faltan secrets del respaldo» y abre la alerta.

| Secret                  | Valor                                                                                                                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RESPALDO_DATABASE_URL` | URL **directa** (host sin `-pooler`) del **dueño** de la base de producción, la misma que `DATABASE_URL_UNPOOLED` en Vercel: `postgresql://neondb_owner:<clave>@<host>/<base>?sslmode=require`. No uses la de `novit_api`: la RLS le ocultaría las filas. |
| `RESPALDO_CLAVE`        | Clave de cifrado de al menos 32 caracteres. Genérala con `openssl rand -base64 48` y guárdala **también** en el gestor de contraseñas de NOVIT: sin ella ninguna copia se puede abrir.                                                                    |

No hace falta ningún token: el workflow guarda y descarga los artefactos con el token propio de la
ejecución. **Cambiar la clave:** actualiza el secret; las copias anteriores siguen necesitando la
clave anterior hasta que venzan (30 días), así que consérvala ese tiempo.

Avisos de GitHub que conviene conocer:

- Los workflows programados solo corren desde `main`: la copia empieza después de fusionar este PR.
- En un repositorio público, GitHub desactiva los workflows programados tras 60 días sin actividad
  en el repositorio y avisa por correo. Si pasa, actívalo de nuevo en **Actions → Respaldo**.
- GitHub también avisa por correo de las ejecuciones programadas que fallan a quien editó el cron
  por última vez; la alerta por issue llega a todos los que siguen el repositorio.

### Restaurar la base (pasos para NOVIT)

Antes de restaurar, decide el momento: si el problema ocurrió dentro del historial de Neon Free
(horas), la opción 1 pierde menos datos; si no, la opción 2 recupera el estado de la última copia
diaria (hasta 24 h de pérdida, P-172).

**Opción 1. Historial de Neon (minutos).** En la consola de Neon, **Branches → main → Restore**,
elige la fecha y hora y restaura en una rama nueva (no sobre `main`). Sigue en el paso 4.

**Opción 2. Copia diaria.**

1. Descarga la copia: en **Actions → Respaldo**, abre la ejecución del día elegido y descarga el
   artefacto `respaldo-…` (un zip con el `.tar.enc`), o usa
   `gh run download <id de la ejecución> -R LuisTellesNOVIT/Elearning-1.0`.
2. En Neon, crea una rama nueva desde `main` (por ejemplo, `restauracion-20261216`) y, en su
   **SQL Editor**, una base vacía: `CREATE DATABASE restaurada;`. Los roles `novit_app` y
   `novit_api` ya existen en la rama.
3. En una Mac con Node.js 24 y el cliente de PostgreSQL 18 (`brew install libpq`, y
   `export PATH="$(brew --prefix libpq)/bin:$PATH"`), desde la raíz del repositorio:

   ```bash
   export RESPALDO_CLAVE='<la clave del gestor de contraseñas>'
   export RESTAURAR_DATABASE_URL='postgresql://neondb_owner:<clave>@<host directo de la rama nueva>/restaurada?sslmode=require'
   scripts/respaldo/restaurar.sh ~/Downloads/novit-respaldo-AAAAMMDDTHHMMSSZ.tar.enc
   ```

   El script descifra, restaura en una sola transacción y verifica datos, auditoría y RLS. Se niega
   a escribir en una base con tablas. Si termina con «Restauración completa y verificada», sigue.

4. Comprueba el esquema: `DATABASE_URL="$RESTAURAR_DATABASE_URL" pnpm --filter @novit/db migrate:verificar`
   responde «No difference detected». Opcional, con la API compilada:
   `RESTAURAR_DATABASE_URL=… scripts/respaldo/simulacro.sh <copia>` en una base vacía hace los pasos
   3 y 4 y arranca la API contra ella.
5. **Cambia la conexión.** En Vercel, **Settings → Environment Variables → Production**, apunta
   `DATABASE_URL` (con pooler, usuario `novit_api`) y `DATABASE_URL_UNPOOLED` (directa, dueño) al
   host de la rama nueva y a la base restaurada; si `novit_api` no inicia sesión, asígnale la clave
   como en «Rol de conexión de la API». Haz **Redeploy** de `main`, comprueba `/v1/salud` e inicia
   sesión. Actualiza también el secret `RESPALDO_DATABASE_URL` para que la copia siga a la base nueva.
6. Deja constancia en un issue: fecha, copia usada, duración de cada paso y lo que se perdió.

**Tiempos medidos** el 16/12/2026 con la semilla de Empresa Andina (85 tablas, copia cifrada de
unos 2 MB):

| Dónde                               | Filas  | Copia | Restaurar y verificar | Simulacro completo (con esquema y API) |
| ----------------------------------- | ------ | ----- | --------------------- | -------------------------------------- |
| CI, PostgreSQL 18.7 (PR #394)       | 34 145 | 1 s   | 1 s                   | 4 s                                    |
| PostgreSQL local de una Mac (16.14) | 16 560 | 1-3 s | 3 s                   | 11 s                                   |

Con la base real el tiempo crece con el tamaño y con la red hasta Neon; el primer simulacro
contra la copia de producción lo mide y se anota en #381.

### Archivos de Vercel Blob

No se copian a diario (P-172): el plan Hobby limita almacenamiento y transferencia, y los videos de
los cursos lo agotarían. Cómo se recupera cada tipo:

| Archivos                                            | Recuperación                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| PDF de certificados                                 | Se regeneran desde la base: `pnpm --filter @novit/api tarea:regenerar-pdf`                                          |
| QR y afiches de activación de cada empresa          | La API los vuelve a generar sola cuando faltan (HU-E01)                                                             |
| Listas firmadas de charlas (RN-ACT-12)              | **No se pueden regenerar.** La empresa conserva el original en papel y lo vuelve a subir; ver P-172                 |
| Imágenes de comunidades                             | **No se pueden regenerar.** Se vuelven a subir; ver P-172                                                           |
| Material de cursos (videos, PDF, SCORM, subtítulos) | Se vuelven a subir desde los originales que guarda NOVIT; la base conserva la estructura y la clave de cada archivo |
| Excel de cargas, errores y reportes                 | Temporales: se vuelven a generar o a subir                                                                          |

Con la migración a AWS (#98) los archivos pasan a S3 con versionado y entran en la copia.

## CI

`.github/workflows/ci.yml` corre en cada pull request y en cada push a `main`, sin secretos y con
permiso de solo lectura. Tiene un trabajo:

- **Verificar:** instalación con el archivo de bloqueo, formato, lint, tipos, pruebas, migraciones,
  conexión y esquema en PostgreSQL 18 (un contenedor que corre en GitHub, no en tu máquina), build,
  copia de seguridad y restauración (T-62), e2e y casos CP.

`.github/workflows/respaldo.yml` es aparte: la copia diaria y el simulacro mensual de producción
(«Copia de seguridad»).

Para repetirla en local:

```bash
pnpm install --frozen-lockfile
pnpm format:check && pnpm lint && pnpm typecheck && pnpm test
CI=1 pnpm e2e        # compila antes; necesita libres los puertos 3000 y 4000
DATABASE_URL_PRUEBAS=<URL de una rama de pruebas en Neon> pnpm test:integracion  # packages/db y apps/api, con las migraciones aplicadas
node --test 'scripts/**/*.test.mjs'   # cifrado de las copias (T-62)
RESPALDO_PRUEBAS_URL=<URL de una base de pruebas con la semilla> node --test scripts/respaldo/restauracion.integracion.test.mjs
```

La prueba de restauración crea y borra bases `t62_*` en el servidor de `RESPALDO_PRUEBAS_URL` y
necesita `pg_dump` de la versión del servidor o mayor.

`DATABASE_URL_PRUEBAS` es la URL del **dueño** de una base de pruebas. Las pruebas de integración le
ponen a `novit_api` una clave al azar, conectan la API con ese rol y al terminar se la quitan
(`PASSWORD NULL`): nunca la apuntes a una base donde la API ya use `novit_api` (#142).

Los casos de acceso (CP-SEG-01 a 08, 11 a 13 y 19 a 21, #59) crean sus datos en la base de
`DATABASE_URL`, leen los correos que la API guarda en `e2e/.local/correos` y revisan su salida en
`e2e/.local/api.log`. Usa una base de pruebas con las migraciones y la semilla cargadas
(`APP_ENTORNO=pruebas pnpm --filter @novit/db semilla`), nunca la de desarrollo compartida.

Con `CI=1` la e2e exige todos los casos, como en GitHub. La diferencia es el navegador: en local se
usa el Chrome instalado, y en la CI, el Chromium que trae la versión de Playwright. Si los puertos
están ocupados, define `E2E_URL_WEB` y `E2E_URL_API` (por ejemplo, `http://localhost:3100` y
`http://localhost:4100`).

Las acciones están fijadas por SHA. Al actualizar una, cambia el SHA y la versión del comentario.

### Casos CP

Los `.feature` de `docs/especificacion/especificacion/gherkin/` se ejecutan con Playwright
(playwright-bdd) sin copiarlos ni editarlos. Un caso sin pasos figura como **pendiente**, nunca como
aprobado. El resumen sale en la consola y en la página de la ejecución.

Para activar un caso, en la rama de su historia:

1. Escribe sus pasos en `e2e/casos/pasos/`, en un archivo con el nombre del `.feature`, e importa
   `Dado`, `Cuando` y `Entonces` desde `./bdd.js`. Si el texto del paso es genérico, limítalo a su
   caso con `{ tags: '@CP-EVA-03' }`. Los textos con `{}`, `()` o `/` necesitan una expresión regular.
2. Agrega su código a `e2e/casos/activos.ts`.

Un caso con la etiqueta `@reemplazado` (hoy CP-INT-12, reemplazado por CP-EMI-10) sigue en la
especificación, pero no se ejecuta ni se cuenta (`casos/evaluar.ts` y `playwright.config.ts`).

La CI falla si un caso activo no pasa o le falta un paso, si un caso con todos sus pasos no se
agregó a la lista, o si algún caso no llega a ejecutarse. Un caso que depende de otra etapa, como el
certificado de CP-EVA-02, sigue pendiente hasta que todos sus pasos existan.

## Versiones

NOVIT pidió la última versión estable de todo (#1), sin rc, beta ni canary. Las versiones
exactas están en cada `package.json`. Al 12/12/2026:

| Componente                   | Versión                   |
| ---------------------------- | ------------------------- |
| Next.js / React              | 16.5.1 / 19.3.1           |
| NestJS / Swagger / CLI       | 12.6.3 / 12.1.3 / 12.0.15 |
| Prisma                       | 7.10.1                    |
| TypeScript                   | 6.0.3                     |
| Node.js / @types/node        | 24 / 24.19.5              |
| ESLint / typescript-eslint   | 10.17.0 / 8.75.0          |
| Turborepo / Prettier         | 2.11.14 / 3.10.2          |
| Vitest / Playwright          | 5.1.2 / 1.66.0            |
| @vercel/queue / @vercel/blob | 0.12.0 / 2.9.0            |
| PostgreSQL                   | 18 (Neon) / 18.7 (CI)     |

Excepciones y decisiones:

- **TypeScript 6.0.3, no 7.0.2.** typescript-eslint 8.75 se detiene con «typescript-eslint does
  not support TS 7.0», el plugin de `@nestjs/swagger` no carga y `eslint-config-next` pide una
  versión menor a 6.1.
- **Prisma 7.10.1, no 8.** La 8 solo existe como rc, aunque npm la marque como `latest`.
- **Node.js 24 y `@types/node` 24.** Es la versión del entorno de desarrollo; los tipos siguen a
  esa versión y no a la última (26), para no usar funciones que Node 24 no tiene.
- **ESLint 10 con aviso.** `eslint-plugin-react`, `eslint-plugin-import` y `eslint-plugin-jsx-a11y`,
  que trae `eslint-config-next`, declaran soporte solo hasta ESLint 9. Se probaron reglas de react
  y jsx-a11y y funcionan; si alguna falla, la alternativa es ESLint 9.39.5.
- **Redis 7 y BullMQ, solo en AWS.** Mientras estemos en Vercel no se usan (#98). Al migrar se usará
  Redis 7, como dice la especificación, no la 8 (decisión de NOVIT en #49).
- **PostgreSQL 18, no 16.** La especificación dice 16; NOVIT eligió la 18 al crear el proyecto en Neon (#1).

**NestJS en Vercel.** La [documentación de Vercel](https://vercel.com/docs/frameworks/backend/nestjs)
(consultada el 12/12/2026) admite NestJS sin configuración como una sola función, pero no dice qué
versiones admite y su ejemplo usa NestJS 11. NestJS 12 se confirma en el primer despliegue (#55);
ver «Despliegue en Vercel».

## Sin probar

Vercel y Neon ya están conectados: `main` se despliega solo en el ambiente de calidad (#55), con
NestJS 12 como función y las migraciones del build. Falta:

- Resend contra el servicio real: el ambiente de calidad guarda los correos sin enviarlos
  (`CORREO_DRIVER=local`, #365), y «no caer en spam» espera el dominio propio (#31, #98).
- Una prueba automática de Vercel Queues y Vercel Blob contra el servicio real: la CI usa la cola
  en memoria y el disco.
- Amazon S3, SES, RDS y BullMQ, que llegan con la migración a AWS (#98).
- La copia diaria contra Neon (T-62 #381): probada en la CI contra PostgreSQL 18 con la semilla; la
  primera copia real y el simulacro con evidencia en #381 corren cuando NOVIT configure los secrets.

`AlmacenS3` se probó el 12/12/2026 contra un S3 compatible (SeaweedFS) antes de quitar Docker.

## Riesgos conocidos

`pnpm audit` no informa vulnerabilidades. Cuatro dependencias transitivas se corrigieron con
`overrides` en `pnpm-workspace.yaml` (12/12/2026, #49), porque sus paquetes padre fijan una versión
vulnerable:

| Paquete   | Ruta                                                            | Versión          | Aviso                                                |
| --------- | --------------------------------------------------------------- | ---------------- | ---------------------------------------------------- |
| zod       | @vercel/blob, @vercel/queue → @vercel/oidc → @vercel/cli-config | 4.1.11 → 4.6.7   | GHSA-mrhx-c7xc-m3w5 (alta)                           |
| effect    | prisma → @prisma/config                                         | 3.20.0 → 3.22.6  | GHSA-7589-6fvf-x4pw (alta)                           |
| minimatch | @vercel/queue                                                   | 10.2.6 → 11.0.12 | GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 (moderadas) |
| minimatch | @nestjs/cli                                                     | 11.0.9 → 11.0.12 | GHSA-3924-r96c-gp9w (baja)                           |

minimatch sube de versión mayor en `@vercel/queue`, que solo usa `minimatch(ruta, patrón)`; esa
función no cambia en la 11. Cuando los paquetes padre publiquen versiones corregidas, quita el
override correspondiente.

## Forma de trabajo

Una rama por issue (`hu/A04-banco-preguntas`, `tarea/<número>-<nombre>`), commits
convencionales que citan el issue y los códigos RN, CP y HU, y pruebas junto con el código.
Nunca subas el `.env` ni secretos.
