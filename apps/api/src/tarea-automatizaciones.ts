import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';
import type { EventoInmediato } from './notificaciones/automatizaciones/automatizaciones.tarea.js';
import { EjecucionAutomatizacionesService } from './notificaciones/automatizaciones/ejecucion-automatizaciones.service.js';
import {
  RELOJ_NOTIFICACIONES,
  type RelojNotificaciones,
} from './notificaciones/notificaciones.service.js';

const EVENTOS: readonly EventoInmediato[] = ['matricula_creada', 'curso_desaprobado'];

/**
 * Corre a mano las automatizaciones (HU-A08 #81): `pnpm --filter @novit/api tarea:automatizaciones`.
 * La evaluación de todos los días la dispara la programación de las 07:00 de Lima; esta sirve para
 * reponer un día que la plataforma saltó y para las pruebas (CP-NOT-10 a CP-NOT-15).
 * - `--ahora=2027-01-12T12:00:00Z` fija el momento de la corrida. El reloj del servicio de
 *   notificaciones avanza desde ese momento: lo que se pide de noche espera a las 07:00 (RN-NOT-02).
 * - `--empresa=<id>` (se puede repetir) limita la evaluación diaria a esas empresas.
 * - `--evento=matricula_creada:<id>[,<id>…]` o `--evento=curso_desaprobado:<id>…` entrega un evento
 *   en vez de la evaluación diaria (como lo entregaría la cola, también por segunda vez).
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
  const evento = process.argv.find((a) => a.startsWith('--evento='))?.slice('--evento='.length);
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
    const ejecucion = app.get(EjecucionAutomatizacionesService);
    let resumen;
    if (evento === undefined) {
      resumen = await ejecucion.barrer(ahora, empresas.length > 0 ? empresas : undefined);
    } else {
      const [nombre, ids = ''] = evento.split(':');
      if (!EVENTOS.includes(nombre as EventoInmediato)) {
        throw new Error('--evento debe ser matricula_creada:<ids> o curso_desaprobado:<ids>.');
      }
      resumen = await ejecucion.alEvento(
        nombre as EventoInmediato,
        ids.split(',').filter((x) => x !== ''),
        ahora,
      );
    }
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
