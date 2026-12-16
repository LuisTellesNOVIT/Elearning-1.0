import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { LogrosService } from './logros/logros.service.js';
import { LogrosTareas } from './logros/logros.tarea.js';

/**
 * Corre a mano los procesos de logros (HU-T10 #88): `pnpm --filter @novit/api tarea:logros -- <modo>`.
 * Los de todos los días los dispara el programador común (lunes 00:15 y diario 00:30 de Lima); esta
 * sirve para reponer una corrida saltada y para las pruebas (CP-LOG-04, CP-LOG-06, CP-LOG-08).
 * - `--modo=racha`: la racha del lunes (RN-LOG-04).
 * - `--modo=diaria`: el job de las 00:30 (miembros de comunidades e insignias «Al día» y
 *   «Colaborador destacado», P-159 #323).
 * - `--modo=retroactivo`: el proceso de RN-LOG-07, sin avisos. Correrlo otra vez no cambia nada.
 * - `--ahora=2027-01-11T05:15:00Z` fija el momento de la corrida.
 * - `--empresa=<id>` (se puede repetir) limita la corrida a esas empresas.
 */
async function ejecutar(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const valor = (nombre: string) =>
    process.argv.find((a) => a.startsWith(`--${nombre}=`))?.slice(nombre.length + 3);
  const modo = valor('modo');
  if (modo !== 'racha' && modo !== 'diaria' && modo !== 'retroactivo') {
    throw new Error('--modo debe ser racha, diaria o retroactivo.');
  }
  const textoAhora = valor('ahora');
  const ahora = textoAhora === undefined ? new Date() : new Date(textoAhora);
  if (Number.isNaN(ahora.getTime())) throw new Error('--ahora debe ser una fecha ISO 8601.');
  const lista = process.argv
    .filter((a) => a.startsWith('--empresa='))
    .map((a) => a.slice('--empresa='.length));
  const empresas = lista.length > 0 ? lista : undefined;
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    const tareas = app.get(LogrosTareas);
    const resumen =
      modo === 'racha'
        ? await tareas.racha(ahora, empresas)
        : modo === 'diaria'
          ? await tareas.diaria(ahora, empresas)
          : await app.get(LogrosService).retroactivo(ahora, empresas);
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
