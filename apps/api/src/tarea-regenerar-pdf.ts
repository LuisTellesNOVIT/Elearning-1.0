import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { cargarEntornoLocal } from './cargar-entorno.js';
import { CertificadosService } from './certificacion/certificados/certificados.service.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';

/**
 * Regenera los PDF de los certificados (#95 B12): `pnpm --filter @novit/api tarea:regenerar-pdf`.
 * Los PDF guardados llevan la firma «[MUESTRA]» hasta que FeSeguros entregue la firma y el cargo
 * del firmante (#28), y el QR apunta a `WEB_ORIGEN`/verificar/{codigo}. Después de cambiar la firma
 * en `pdf-certificado.ts`, o `WEB_ORIGEN` al dominio del portal (RN-CER-01), esta tarea los vuelve a
 * generar en su misma pdf_key. Sin los revocados.
 * - `--empresa=<id>` (se puede repetir) limita la tarea a esas empresas.
 * - `--codigo=<FS-…>` (se puede repetir) limita la tarea a esos certificados.
 * Escribe al final una línea JSON: `{"regenerados": n, "fallidos": [códigos]}`; sale con 1 si algún
 * certificado falló.
 */
async function ejecutar(): Promise<number> {
  cargarEntornoLocal();
  const config = cargarConfiguracion();
  const valores = (prefijo: string) =>
    process.argv.filter((a) => a.startsWith(prefijo)).map((a) => a.slice(prefijo.length));
  const app = await NestFactory.createApplicationContext(
    AppModule.registrar(config),
    opcionesNest(config),
  );
  try {
    const resumen = await app
      .get(CertificadosService)
      .regenerarPdfs({ empresa_ids: valores('--empresa='), codigos: valores('--codigo=') });
    process.stdout.write(`${JSON.stringify(resumen)}\n`);
    return resumen.fallidos.length === 0 ? 0 : 1;
  } finally {
    await app.close();
  }
}

ejecutar().then(
  (codigo) => process.exit(codigo),
  (error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
    );
    process.exit(1);
  },
);
