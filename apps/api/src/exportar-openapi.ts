import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { crearAplicacion, crearDocumentoOpenApi } from './aplicacion.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';

// Escribe openapi.json sin levantar el servidor (para revisión y para la CI del #50).
const app = await crearAplicacion(
  cargarConfiguracion({
    ...process.env,
    VERCEL: '', // solo genera el contrato: no procesa trabajos
    APP_ENTORNO: 'local',
    COLAS_DRIVER: 'local',
    ARCHIVOS_DRIVER: 'local',
    CORREO_DRIVER: 'local',
  }),
);
await app.init();
await writeFile('openapi.json', JSON.stringify(crearDocumentoOpenApi(app), null, 2));
await app.close();
console.log('openapi.json generado.');
