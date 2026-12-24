import {
  type DynamicModule,
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { BaseDatos } from '../base-datos/base-datos.js';
import type { Configuracion } from '../configuracion/configuracion.js';
import { ALMACEN_ARCHIVOS } from './archivos/almacen-archivos.js';
import { ArchivosLocalesController } from './archivos/archivos-locales.controller.js';
import { ColasMemoria } from './colas/colas-memoria.js';
import { SERVICIO_COLAS, type ServicioColas } from './colas/servicio-colas.js';
import { lectorConfigCorreo } from './correo/modo-pruebas.js';
import { SERVICIO_CORREO, SERVICIO_CORREO_ALERTAS } from './correo/servicio-correo.js';
import { VERIFICADOR_DNS } from './dns/verificador-dns.js';
import {
  crearAlmacenArchivos,
  crearServicioColas,
  crearServicioCorreo,
  crearServicioCorreoAlertas,
  crearServicioWhatsapp,
  crearVerificadorDns,
} from './fabricas.js';
import { SERVICIO_WHATSAPP } from './whatsapp/servicio-whatsapp.js';

/**
 * Colas, archivos, correo, WhatsApp y DNS detrás de interfaces propias (decisión de NOVIT en el issue #2).
 * Los demás módulos inyectan SERVICIO_COLAS, ALMACEN_ARCHIVOS y SERVICIO_CORREO,
 * nunca una implementación concreta.
 */
@Global()
@Module({})
export class InfraestructuraModule implements OnApplicationShutdown {
  constructor(@Inject(SERVICIO_COLAS) private readonly colas: ServicioColas) {}

  static registrar(config: Configuracion): DynamicModule {
    return {
      module: InfraestructuraModule,
      controllers: config.ARCHIVOS_DRIVER === 'local' ? [ArchivosLocalesController] : [],
      providers: [
        { provide: SERVICIO_COLAS, useFactory: () => crearServicioColas(config) },
        { provide: ALMACEN_ARCHIVOS, useFactory: () => crearAlmacenArchivos(config) },
        {
          provide: SERVICIO_CORREO,
          // RN-NOT-10 (T-135 #562): el modo de pruebas se lee de la integración en cada envío.
          useFactory: (bd: BaseDatos) => crearServicioCorreo(config, lectorConfigCorreo(bd)),
          inject: [BaseDatos],
        },
        // T-61 (#380): alertas al equipo NOVIT, sin la redirección a CORREO_PRUEBAS.
        { provide: SERVICIO_CORREO_ALERTAS, useFactory: () => crearServicioCorreoAlertas(config) },
        // HU-S04 (#75): WhatsApp (Meta) y la verificación DNS del correo.
        { provide: SERVICIO_WHATSAPP, useFactory: () => crearServicioWhatsapp(config) },
        { provide: VERIFICADOR_DNS, useFactory: () => crearVerificadorDns(config) },
      ],
      exports: [
        SERVICIO_COLAS,
        ALMACEN_ARCHIVOS,
        SERVICIO_CORREO,
        SERVICIO_CORREO_ALERTAS,
        SERVICIO_WHATSAPP,
        VERIFICADOR_DNS,
      ],
    };
  }

  onApplicationShutdown(): void {
    if (this.colas instanceof ColasMemoria) this.colas.detener();
  }
}
