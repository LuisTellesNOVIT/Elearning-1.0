import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { DepuracionAuditoriaTarea } from './auditoria/depuracion-auditoria.tarea.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';

/**
 * Corre a mano la depuración diaria de las 03:00 de Lima (RN-SEG-12, #102):
 * `pnpm --filter @novit/api tarea:depuracion`. Borra los registros de auditoría con más de 2 años
 * y, en la misma corrida, los pedidos de cambio de correo y las verificaciones de correo con más de
 * 7 días. La de todos los días la dispara la programación; esta sirve para reponer un día saltado y
 * para las pruebas (CP-SEG-17). Escribe en la salida cuántos registros de auditoría borró.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    const eliminados = await app.get(DepuracionAuditoriaTarea).procesar({});
    process.stdout.write(`${JSON.stringify({ eliminados })}\n`);
  } finally {
    await app.close();
  }
}

ejecutar().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
    );
    process.exit(1);
  },
);
