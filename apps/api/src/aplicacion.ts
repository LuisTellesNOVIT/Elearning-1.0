import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { FiltroErrores } from './comun/filtro-errores.js';
import { crearValidacionGlobal } from './comun/validacion.js';
import { cargarConfiguracion, type Configuracion } from './configuracion/configuracion.js';
import { VERSION_API } from './salud/salud.controller.js';

export const PREFIJO_API = 'v1';

export function crearDocumentoOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('NOVIT Learning · API REST v1')
    .setDescription('Escuela de Prevención FeSeguros. Contrato en docs: 07-api-rest.md.')
    .setVersion(VERSION_API)
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Crea y configura la aplicación Nest (sin escuchar en un puerto). */
export async function crearAplicacion(
  config: Configuracion = cargarConfiguracion(),
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.registrar(config), {
    logger: config.APP_ENTORNO === 'produccion' ? ['error', 'warn', 'log'] : undefined,
  });
  configurarAplicacion(app, config);
  return app;
}

/** Configuración HTTP global: prefijo, errores, validación, CORS y OpenAPI. */
export function configurarAplicacion(app: NestExpressApplication, config: Configuracion): void {
  app.disable('x-powered-by');
  // Vercel reemplaza X-Forwarded-For por la IP del cliente: se confía en ese único salto para que
  // req.ip sea la IP real que guarda la auditoría (RN-SEG-12). Sin proxy delante, el encabezado se
  // ignora para que nadie pueda falsear su IP.
  if (config.VERCEL !== undefined) app.set('trust proxy', 1);
  app.setGlobalPrefix(PREFIJO_API);
  app.useGlobalFilters(new FiltroErrores());
  app.useGlobalPipes(crearValidacionGlobal());
  app.enableCors({ origin: config.WEB_ORIGEN, credentials: true });
  app.enableShutdownHooks();

  // El contrato describe toda la API: en producción no se publica.
  if (config.APP_ENTORNO === 'produccion') return;
  SwaggerModule.setup(`${PREFIJO_API}/openapi`, app, crearDocumentoOpenApi(app), {
    jsonDocumentUrl: `${PREFIJO_API}/openapi.json`,
  });
}
