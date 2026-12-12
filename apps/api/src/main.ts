import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { crearAplicacion, PREFIJO_API } from './aplicacion.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';

// Punto de entrada. Vercel detecta NestJS por src/main.ts (documentación de Vercel, «NestJS on Vercel»).
async function bootstrap(): Promise<void> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const app = await crearAplicacion(config);
  await app.listen(config.puerto);
  new Logger('API').log(
    `API lista en http://localhost:${config.puerto}/${PREFIJO_API} · OpenAPI en /${PREFIJO_API}/openapi`,
  );
}

void bootstrap();
