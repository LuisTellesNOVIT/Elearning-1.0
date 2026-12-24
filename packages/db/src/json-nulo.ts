import { Prisma } from './generado/client.js';

/** Deja en NULL una columna JSONB opcional: Prisma no acepta `null` en esos campos. */
export const JSON_NULO = Prisma.DbNull;
