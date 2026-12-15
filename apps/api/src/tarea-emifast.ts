import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';
import { SincronizacionEmifastService } from './integraciones/emifast/sincronizacion-emifast.service.js';

/**
 * Corre a mano las tareas de Emifast (HU-E01 #76): `pnpm --filter @novit/api tarea:emifast`.
 * - `--sincronizar` (por defecto): la sincronización programada de cada 6 horas (RN-INT-14).
 * - `--retorno`: el retorno diario de las 23:59 (RN-INT-13): certificados y cumplimiento.
 * - `--ahora=2026-12-14T23:59:00-05:00` fija el momento de la corrida (CP-EMI-09 y CP-EMI-11).
 * - `--integracion=<id>` (se puede repetir) limita la corrida a esas integraciones.
 * Escribe en la salida el resumen de cada sincronización, en JSON.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const argumento = process.argv.find((a) => a.startsWith('--ahora='));
  const ahora = argumento === undefined ? new Date() : new Date(argumento.slice('--ahora='.length));
  if (Number.isNaN(ahora.getTime())) throw new Error('--ahora debe ser una fecha ISO 8601.');
  const ids = process.argv
    .filter((a) => a.startsWith('--integracion='))
    .map((a) => a.slice('--integracion='.length));
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    const servicio = app.get(SincronizacionEmifastService);
    const resumen = process.argv.includes('--retorno')
      ? await servicio.retornoDiario(ahora, ids)
      : await servicio.sincronizacionProgramada(ahora, ids);
    const colas = app.get<ServicioColas>(SERVICIO_COLAS);
    if (colas instanceof ColasMemoria) await colas.esperarVacia(60_000);
    process.stdout.write(`${JSON.stringify(resumen)}\n`);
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
