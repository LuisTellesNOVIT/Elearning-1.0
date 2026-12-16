import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { EnviosEncuestaService } from './encuestas/envios.service.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from './notificaciones/notificaciones.service.js';
import { relojDesde } from './notificaciones/reloj-corrida.js';

/**
 * Corre a mano el paso pendiente de los envíos de encuesta (HU-A11 #82):
 * `pnpm --filter @novit/api tarea:encuestas`. Envía los programados (desde las 07:00, RN-NOT-02),
 * el recordatorio a los N días (RN-ENC-07, uno solo) y vence los que pasaron su vigencia. En la
 * operación lo hace la cola `encuestas` con cada envío; esto sirve para retomar y para las pruebas.
 * - `--ahora=2026-12-05T15:00:00Z` fija el momento de la corrida (CP-ENC-06) y el reloj de las
 *   notificaciones, que avanza desde ese momento: a las 10:00 de Lima el mensaje sale enseguida
 *   aunque la tarea se corra de noche; a las 22:00 espera a las 07:00 (RN-NOT-02, #338).
 * - `--empresa=<id>` (se puede repetir) limita la corrida a esas empresas.
 * Con la cola en memoria espera a que salgan los correos encolados antes de terminar.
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
    relojDesde(app.get<RelojNotificaciones>(RELOJ_NOTIFICACIONES), ahora);
    const resumen = await app
      .get(EnviosEncuestaService)
      .barrer(ahora, empresas.length > 0 ? { empresa_ids: empresas } : {});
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
