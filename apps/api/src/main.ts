import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configurarAplicacion, opcionesNest, PREFIJO_API } from './aplicacion.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';

/**
 * Punto de entrada. En Vercel la API corre como una función (preset NestJS): Vercel toma
 * `main.js` de `salida-vercel/` (outputDirectory del servicio «api» en vercel.json, armado por
 * scripts/empaquetar-vercel.mjs) y solo lo acepta si importa `@nestjs/core`. Por eso NestFactory se usa aquí y no detrás de `crearAplicacion`
 * (lo comprueba test/despliegue-vercel.test.ts).
 */
async function bootstrap(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  configurarAplicacion(app, config);
  await app.listen(config.puerto);
  new Logger('API').log(
    `API lista en http://localhost:${config.puerto}/${PREFIJO_API} · OpenAPI en /${PREFIJO_API}/openapi`,
  );
}

void bootstrap();
