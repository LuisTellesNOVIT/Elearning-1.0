import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';
import { ProgramadosService } from './reportes/programados.service.js';

/**
 * Corre a mano el barrido de los envíos programados (HU-A10 #74, RN-REP-02):
 * `pnpm --filter @novit/api tarea:reportes`. El de todos los días lo dispara la programación de las
 * 08:00 de Lima; este sirve para reponer un día que la plataforma saltó y para las pruebas.
 * - `--ahora=2026-12-14T13:00:00Z` fija el momento de la corrida (CP-REP-01).
 * - `--empresa=<id>` (se puede repetir) limita la corrida a esas empresas.
 * Con la cola en memoria espera a que salgan los trabajos (PDF, Excel y correos) antes de terminar.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const argumento = process.argv.find((a) => a.startsWith('--ahora='));
  const ahora = argumento === undefined ? new Date() : new Date(argumento.slice('--ahora='.length));
  if (Number.isNaN(ahora.getTime())) throw new Error('--ahora debe ser una fecha ISO 8601.');
  const empresas = process.argv
    .filter((a) => a.startsWith('--empresa='))
    .map((a) => a.slice('--empresa='.length));
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    const resumen = await app
      .get(ProgramadosService)
      .barrer(ahora, empresas.length > 0 ? empresas : undefined);
    const colas = app.get<ServicioColas>(SERVICIO_COLAS);
    if (colas instanceof ColasMemoria) await colas.esperarVacia(120_000);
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
