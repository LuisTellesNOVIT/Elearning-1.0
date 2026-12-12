import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Desde Prisma 7 la CLI no carga .env por sí sola: se carga el .env de la raíz del monorepo
// si existe (en Vercel y en la CI las variables ya vienen del entorno).
const envRaiz = resolve(import.meta.dirname, '../../.env');
if (existsSync(envRaiz)) process.loadEnvFile(envRaiz);

// `prisma generate` no necesita conexión, por eso la URL puede quedar vacía aquí.
// Los comandos que sí se conectan (migrate, studio) fallan con «Connection url is empty».
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
