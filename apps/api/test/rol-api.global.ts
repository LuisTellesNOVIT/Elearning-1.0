import { randomBytes } from 'node:crypto';
import { crearClientePrisma, ROL_API } from '@novit/db';

// #142: las pruebas de integración de la API corren con la API conectada como `novit_api` (el rol
// de producción), no como dueña de las tablas. Los datos de prueba los sigue creando el dueño
// (DATABASE_URL_PRUEBAS). Este archivo le asigna a novit_api una contraseña al azar solo para esta
// ejecución, publica la URL en DATABASE_URL_API_PRUEBAS (la usa configuracionDePrueba) y al final
// se la quita. DATABASE_URL_PRUEBAS nunca debe apuntar a una base donde la API ya use ese rol.

export async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL_PRUEBAS ?? '';
  if (url === '') return;
  const dueno = crearClientePrisma(url);
  const clave = randomBytes(24).toString('hex');
  try {
    await dueno.$executeRawUnsafe(`ALTER ROLE ${ROL_API} PASSWORD '${clave}'`);
  } finally {
    await dueno.$disconnect();
  }
  const urlApi = new URL(url);
  urlApi.username = ROL_API;
  urlApi.password = clave;

  // Falla pronto si el rol no puede iniciar sesión (migración sin aplicar, pg_hba, etc.).
  const api = crearClientePrisma(urlApi.toString());
  try {
    const [fila] = await api.$queryRaw<{ usuario: string }[]>`SELECT current_user::text AS usuario`;
    if (fila?.usuario !== ROL_API) throw new Error(`Se esperaba ${ROL_API}.`);
  } finally {
    await api.$disconnect();
  }
  process.env.DATABASE_URL_API_PRUEBAS = urlApi.toString();
}

export async function teardown(): Promise<void> {
  const url = process.env.DATABASE_URL_PRUEBAS ?? '';
  if (url === '') return;
  const dueno = crearClientePrisma(url);
  try {
    await dueno.$executeRawUnsafe(`ALTER ROLE ${ROL_API} PASSWORD NULL`);
  } finally {
    await dueno.$disconnect();
  }
}
