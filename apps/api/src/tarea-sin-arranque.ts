import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ActivacionAseguradoraService } from './activacion/aseguradora/activacion-aseguradora.service.js';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from './notificaciones/notificaciones.service.js';

/**
 * Corre a mano la revisión de «sin arranque» (HU-S05 #79, RN-ACT-15):
 * `pnpm --filter @novit/api tarea:sin-arranque`. La de todos los días la dispara la programación de
 * las 02:00 de Lima; esta sirve para reponer un día saltado y para las pruebas (CP-ACT-15,
 * CP-ACT-24).
 * - `--ahora=2027-01-12T12:00:00Z` fija el momento de la corrida (y el reloj de las notificaciones:
 *   de noche los correos esperan a las 07:00, RN-NOT-02).
 * - `--empresa=<id>` (se puede repetir) limita la revisión a esas empresas.
 * Con la cola en memoria espera a que salgan los envíos del momento antes de terminar.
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
    const desfase = ahora.getTime() - Date.now();
    if (desfase !== 0) {
      const reloj = app.get<RelojNotificaciones>(RELOJ_NOTIFICACIONES);
      reloj.ahora = () => new Date(Date.now() + desfase);
    }
    const resumen = await app
      .get(ActivacionAseguradoraService)
      .revisarSinArranque(ahora, empresas.length > 0 ? empresas : undefined);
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
