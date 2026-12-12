import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generado/client.js';

/**
 * Valida la URL de PostgreSQL antes de crear el cliente, para fallar con un mensaje
 * claro en español en lugar de un error de conexión genérico.
 */
export function validarUrlBaseDatos(url: string | undefined): string {
  if (url === undefined || url.trim() === '') {
    throw new Error(
      'Falta la variable DATABASE_URL. Cópiala de .env.example a .env (PostgreSQL local del docker-compose en el puerto 55432).',
    );
  }
  let analizada: URL;
  try {
    analizada = new URL(url);
  } catch {
    throw new Error(
      'DATABASE_URL no es una URL válida. Formato: postgresql://usuario:clave@host:puerto/base',
    );
  }
  if (analizada.protocol !== 'postgresql:' && analizada.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL debe usar el protocolo postgresql://');
  }
  return url;
}

/**
 * Crea el cliente de Prisma con el adaptador de PostgreSQL (`pg`).
 * No abre la conexión: se conecta en la primera consulta.
 */
export function crearClientePrisma(
  url: string | undefined = process.env.DATABASE_URL,
): PrismaClient {
  const connectionString = validarUrlBaseDatos(url);
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}
