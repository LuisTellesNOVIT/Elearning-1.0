import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { VencimientosService } from './certificacion/certificados/vencimientos.service.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from './notificaciones/notificaciones.service.js';
import { momentoDeArgumento, relojDesde } from './notificaciones/reloj-corrida.js';

/**
 * Corre a mano el job de certificados (HU-T08 #70): `pnpm --filter @novit/api tarea:certificados`.
 * - Al desplegar la etapa 2 emite los certificados de lo aprobado antes (la «tarea única» de P-103
 *   #201, punto 2), sin esperar a las 00:05; el job diario también lo hace y es idempotente.
 * - `--ahora=2026-12-05T05:05:00Z` fija el momento de la corrida (pruebas de CP-CER-01 a 08 y 14).
 * - `--envios=2026-12-05T12:00:00Z` fija el reloj de las notificaciones de la corrida (por defecto,
 *   el real): el job corre a las 00:05 y sus avisos salen a las 07:00 de Lima (RN-NOT-02). Con la
 *   cola en memoria, un aviso que espera a las 07:00 no sale en esta corrida (#338).
 * - `--empresa=<id>` (se puede repetir) limita la corrida a esas empresas.
 * Con la cola en memoria espera a que salgan los trabajos encolados (PDF y avisos) antes de terminar.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const argumento = process.argv.find((a) => a.startsWith('--ahora='));
  const ahora = argumento === undefined ? new Date() : new Date(argumento.slice('--ahora='.length));
  if (Number.isNaN(ahora.getTime())) throw new Error('--ahora debe ser una fecha ISO 8601.');
  const envios = momentoDeArgumento(process.argv, 'envios');
  const empresas = process.argv
    .filter((a) => a.startsWith('--empresa='))
    .map((a) => a.slice('--empresa='.length));
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    if (envios !== undefined)
      relojDesde(app.get<RelojNotificaciones>(RELOJ_NOTIFICACIONES), envios);
    const resumen = await app
      .get(VencimientosService)
      .procesar(ahora, empresas.length > 0 ? { empresa_ids: empresas } : {});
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
