import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { ActivacionTareas } from './activacion/empresa/activacion.tarea.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasMemoria } from './infraestructura/colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './infraestructura/colas/servicio-colas.js';

/**
 * Corre a mano los jobs de la activación (HU-A14 #78): `pnpm --filter @novit/api tarea:activacion`.
 * - `--tarea=diaria` (por defecto): % y sello, solicitudes vencidas y recordatorios (02:00 de Lima).
 * - `--tarea=seguimiento`: el correo de los lunes a los admins (RN-ACT-15).
 * - `--ahora=2026-12-14T07:00:00Z` fija el momento (pruebas de CP-ACT-31, CP-ACT-32 y CP-ACT-33).
 *   Se puede repetir: corre la tarea una vez por cada momento, en ese orden y con la aplicación ya
 *   levantada (CP-ACT-32 simula 6 días seguidos sin arrancar 6 procesos; T-68 #402). Escribe un
 *   resumen JSON por línea.
 * - `--empresa=<id>` (se puede repetir) limita la corrida a esas empresas.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const indicados = process.argv
    .filter((a) => a.startsWith('--ahora='))
    .map((a) => new Date(a.slice('--ahora='.length)));
  const momentos = indicados.length > 0 ? indicados : [new Date()];
  if (momentos.some((m) => Number.isNaN(m.getTime()))) {
    throw new Error('--ahora debe ser una fecha ISO 8601.');
  }
  const empresas = process.argv
    .filter((a) => a.startsWith('--empresa='))
    .map((a) => a.slice('--empresa='.length));
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    const tarea =
      process.argv.find((a) => a.startsWith('--tarea='))?.slice('--tarea='.length) ?? 'diaria';
    const opciones = empresas.length > 0 ? { empresa_ids: empresas } : {};
    if (tarea !== 'diaria' && tarea !== 'seguimiento') {
      throw new Error('--tarea debe ser diaria o seguimiento.');
    }
    const tareas = app.get(ActivacionTareas);
    const colas = app.get<ServicioColas>(SERVICIO_COLAS);
    for (const ahora of momentos) {
      const resumen =
        tarea === 'diaria'
          ? await tareas.diaria(ahora, opciones)
          : await tareas.seguimiento(ahora, opciones);
      // Cada momento termina sus envíos antes del siguiente, como en corridas separadas.
      if (colas instanceof ColasMemoria) await colas.esperarVacia(60_000);
      process.stdout.write(`${JSON.stringify(resumen)}\n`);
    }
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
