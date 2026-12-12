# NOVIT Learning · Escuela de Prevención

Plataforma de capacitación en seguridad y salud en el trabajo de FeSeguros, operada por NOVIT.
Monorepo TypeScript con pnpm y Turborepo.

## Estructura

```
apps/
  web/        Next.js (App Router): portales del trabajador, admin y superadmin
  api/        NestJS: API REST /v1 con OpenAPI
packages/
  db/         Prisma: conexión a PostgreSQL 18 (las tablas llegan con el issue #51)
  reglas/     Reglas de negocio RN-… como funciones puras, con sus pruebas
  ui/         Marca FeSeguros y componentes compartidos (componentes: issue #56)
e2e/          Casos CP-… en Playwright
```

La especificación funcional está en `docs/especificacion/`.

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
| `pnpm test`                         | Pruebas unitarias y de integración (Vitest)            |
| `pnpm e2e`                          | Compila web y API y corre las pruebas e2e (Playwright) |
| `pnpm format` / `pnpm format:check` | Prettier                                               |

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
- Fuera de producción, todo correo real se redirige al buzón de `CORREO_PRUEBAS`.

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
(consultada el 12/12/2026) confirma que admite NestJS sin configuración, que detecta `src/main.ts`
y que la API se ejecuta como una sola función. No dice qué versiones de NestJS admite, ni menciona
módulos ESM o monorepos: NestJS 12 queda por confirmar en el primer despliegue, que se prueba en #55.

## Sin probar

- Vercel Queues, Vercel Blob, Amazon S3 y Resend contra el servicio real.
- El despliegue en Vercel: pasa al issue #55 (decisión de NOVIT en #49).
- La conexión a Neon, hasta que NOVIT cree la cuenta.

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
