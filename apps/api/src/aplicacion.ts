import { type INestApplication, Logger, type NestApplicationOptions } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { CABECERA_REQUEST_ID, middlewareRequestId } from './comun/contexto-solicitud.js';
import { FiltroErrores } from './comun/filtro-errores.js';
import { cuerpoEmifast } from './integraciones/emifast/cuerpo-emifast.js';
import { crearRegistro } from './comun/registro.js';
import { crearValidacionGlobal } from './comun/validacion.js';
import { ServicioAlertas } from './observabilidad/alertas.service.js';
import { MonitorProgramaciones } from './observabilidad/monitor-programaciones.js';
import {
  advertenciasConfiguracion,
  cargarConfiguracion,
  type Configuracion,
} from './configuracion/configuracion.js';
import { VERSION_API } from './salud/salud.controller.js';

export const PREFIJO_API = 'v1';

export function crearDocumentoOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('NOVIT Learning · API REST v1')
    .setDescription(
      'Escuela de Prevención FeSeguros. Contrato en docs: 07-api-rest.md. Cabecera X-Marca (solo superadmin): clave de la compañía con la que trabaja; con varias activas, los listados y totales la exigen (422).',
    )
    .setVersion(VERSION_API)
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}

/**
 * Opciones de NestFactory: registro con request_id (JSON fuera de local) y el cuerpo crudo de cada
 * solicitud, con el que se valida la firma de los webhooks (POST /webhooks/correo, T-24 #193).
 */
export function opcionesNest(config: Configuracion): NestApplicationOptions {
  return { logger: crearRegistro(config.APP_ENTORNO), rawBody: true };
}

/**
 * Crea y configura la aplicación Nest (sin escuchar en un puerto).
 * `main.ts` repite estos pasos con NestFactory a la vista porque Vercel solo reconoce el punto
 * de entrada de NestJS si ese archivo importa `@nestjs/core`.
 */
export async function crearAplicacion(
  config: Configuracion = cargarConfiguracion(),
): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  configurarAplicacion(app, config);
  return app;
}

/** Proveedor de la aplicación, o undefined si el módulo que lo trae no está cargado. */
function obtenerOpcional<T>(
  app: INestApplication,
  tipo: new (...args: never[]) => T,
): T | undefined {
  try {
    return app.get(tipo, { strict: false });
  } catch {
    return undefined;
  }
}

/** Configuración HTTP global: request_id, prefijo, errores, validación, CORS y OpenAPI. */
export function configurarAplicacion(app: NestExpressApplication, config: Configuracion): void {
  // T-52 (#366): el despliegue de producción de Vercel con APP_ENTORNO=pruebas arranca, pero avisa.
  const registro = new Logger('Configuración');
  for (const advertencia of advertenciasConfiguracion(config)) registro.warn(advertencia);
  app.disable('x-powered-by');
  // Vercel reemplaza X-Forwarded-For por la IP del cliente: se confía en ese único salto para que
  // req.ip sea la IP real que guarda la auditoría (RN-SEG-12). Sin proxy delante, el encabezado se
  // ignora para que nadie pueda falsear su IP.
  if (config.VERCEL !== undefined) app.set('trust proxy', 1);
  // Primero: todo lo que siga (validación, errores, registros) ya conoce el request_id.
  app.use(middlewareRequestId);
  // Una planilla de Emifast trae hasta 1,000 trabajadores (RN-INT-18): sus rutas leen hasta 2 MB;
  // el resto de la API conserva el límite de 100 KB (HU-E01 #76).
  app.use(`/${PREFIJO_API}/emifast`, cuerpoEmifast);
  // T-61 (#380): de respaldo, las solicitudes revisan si los schedules corrieron (una vez cada 30
  // minutos por instancia, después de responder): así se nota aunque dejen de correr todos.
  const monitor = obtenerOpcional(app, MonitorProgramaciones);
  if (monitor !== undefined) {
    app.use(
      (_req: unknown, res: { on(evento: 'finish', fn: () => void): void }, next: () => void) => {
        res.on('finish', () => {
          void monitor.revisarSiCorresponde();
        });
        next();
      },
    );
  }
  // T-173 (#626): la respuesta cambia con la compañía elegida; ningún caché guarda la de otra.
  app.use((_req: unknown, res: { vary(campo: string): void }, next: () => void) => {
    res.vary('X-Marca');
    next();
  });
  app.setGlobalPrefix(PREFIJO_API);
  // T-61 (#380): cada 5xx avisa por correo al equipo NOVIT con su request_id.
  app.useGlobalFilters(new FiltroErrores(obtenerOpcional(app, ServicioAlertas)));
  app.useGlobalPipes(crearValidacionGlobal());
  app.enableCors({
    origin: config.WEB_ORIGEN,
    credentials: true,
    exposedHeaders: [CABECERA_REQUEST_ID],
  });
  app.enableShutdownHooks();

  // El contrato describe toda la API: en producción no se publica.
  if (config.APP_ENTORNO === 'produccion') return;
  // Se arma recién cuando alguien lo abre: hacerlo en cada arranque frío alargaba el primer ingreso.
  SwaggerModule.setup(`${PREFIJO_API}/openapi`, app, () => crearDocumentoOpenApi(app), {
    jsonDocumentUrl: `${PREFIJO_API}/openapi.json`,
  });
}
