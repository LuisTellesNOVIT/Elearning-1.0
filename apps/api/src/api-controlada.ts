import 'reflect-metadata';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { TransaccionPrisma } from '@novit/db';
import { configurarAplicacion, opcionesNest } from './aplicacion.js';
import { AppModule } from './app.module.js';
import { VencimientosService } from './certificacion/certificados/vencimientos.service.js';
import { cargarConfiguracion } from './configuracion/configuracion.js';
import { ColasControladas } from './controles-prueba/colas-controladas.js';
import { exigirControlesDePrueba } from './controles-prueba/controles-prueba.js';
import {
  type FallaProveedor,
  ProveedoresControlables,
} from './controles-prueba/proveedores-controlables.js';
import { RelojControlable } from './controles-prueba/reloj-controlable.js';
import { BaseDatos } from './base-datos/base-datos.js';
import { lectorConfigCorreo } from './infraestructura/correo/modo-pruebas.js';
import { crearServicioCorreo, crearServicioWhatsapp } from './infraestructura/fabricas.js';
import { SERVICIO_COLAS } from './infraestructura/colas/servicio-colas.js';
import { SERVICIO_CORREO } from './infraestructura/correo/servicio-correo.js';
import { SERVICIO_WHATSAPP } from './infraestructura/whatsapp/servicio-whatsapp.js';
import {
  Notificaciones,
  RELOJ_NOTIFICACIONES,
  type SolicitudEnvio,
} from './notificaciones/notificaciones.service.js';
import { EquipoService } from './usuarios/equipo.service.js';

/**
 * API de la e2e con reloj, cola y proveedores de mensajes controlables (T-55 #374). La arranca la
 * e2e con `child_process.fork` (e2e/casos/api-controlada.ts), sobre la misma base y las mismas
 * carpetas locales que la API de la e2e, en su propio puerto. Se controla solo por el canal IPC del
 * proceso padre: no agrega ninguna ruta HTTP. No arranca sin CONTROLES_PRUEBA=1 ni fuera de
 * APP_ENTORNO=local (la configuración lo rechaza) y Vercel no la empaqueta: solo traza dist/main.js.
 *
 * Órdenes (mensajes `{ id, orden, ... }`; responde `{ id, ok, resultado | error }` cuando la cola
 * ya entregó lo que vence a esa hora):
 * - `reloj { ahora }`: fija el reloj de las notificaciones y entrega lo que ya venció.
 * - `fallar { canal, falla }`: el correo o el WhatsApp fallan como el proveedor (o dejan de fallar).
 * - `pausar` / `reanudar`: la cola retiene los mensajes «en cola» o los entrega.
 * - `enviar { solicitud }`: Notificaciones.enviar, como lo pide un job o un servicio.
 * - `certificados { ahora, empresas }`: el job diario de certificados (genera los avisos de por vencer).
 * - `superadmins { ids }`: RN-USR-08 cuenta solo esos superadmin (CP-USR-24 en la base compartida).
 * - `esperar`, `intentos`, `pendientes`, `cerrar`.
 */

type Orden =
  | { orden: 'reloj'; ahora: string }
  | { orden: 'fallar'; canal: 'correo' | 'whatsapp'; falla: FallaProveedor | null }
  | { orden: 'pausar' }
  | { orden: 'reanudar' }
  | { orden: 'enviar'; solicitud: SolicitudEnvio }
  | { orden: 'certificados'; ahora: string; empresas: string[] }
  | { orden: 'superadmins'; ids: string[] | null }
  | { orden: 'esperar' }
  | { orden: 'intentos' }
  | { orden: 'pendientes'; tema?: string }
  | { orden: 'cerrar' };

type Mensaje = Orden & { id: number };

async function ejecutar(): Promise<void> {
  // Sin cargarEntornoLocal: la e2e pasa la base y las carpetas; nunca se lee el .env (Neon).
  const config = cargarConfiguracion();
  exigirControlesDePrueba(config, typeof process.send === 'function');
  if (process.env.DATABASE_URL === undefined) {
    throw new Error('La API controlada exige DATABASE_URL (la base de la e2e).');
  }

  const reloj = new RelojControlable();
  const colas = new ColasControladas(reloj);
  const proveedores = new ProveedoresControlables(reloj);
  const modulo = await Test.createTestingModule({ imports: [AppModule.registrar(config)] })
    .overrideProvider(RELOJ_NOTIFICACIONES)
    .useValue(reloj)
    .overrideProvider(SERVICIO_COLAS)
    .useValue(colas)
    .overrideProvider(SERVICIO_CORREO)
    .useFactory({
      factory: (bd: BaseDatos) =>
        proveedores.correo(crearServicioCorreo(config, lectorConfigCorreo(bd))),
      inject: [BaseDatos],
    })
    .overrideProvider(SERVICIO_WHATSAPP)
    .useValue(proveedores.whatsapp(crearServicioWhatsapp(config)))
    .compile();
  const app = modulo.createNestApplication<NestExpressApplication>(opcionesNest(config));
  configurarAplicacion(app, config);
  await app.listen(config.puerto);

  const equipo = app.get(EquipoService);
  const contarOriginal = equipo.otrosSuperadminsActivos.bind(equipo);

  async function atender(m: Orden): Promise<unknown> {
    switch (m.orden) {
      case 'reloj':
        reloj.fijar(new Date(m.ahora));
        break;
      case 'fallar':
        proveedores.fallar(m.canal, m.falla);
        break;
      case 'pausar':
        colas.pausar();
        break;
      case 'reanudar':
        colas.reanudar();
        break;
      case 'enviar': {
        const r = await app.get(Notificaciones).enviar(m.solicitud);
        await colas.esperarVacia();
        return r;
      }
      case 'certificados': {
        const r = await app
          .get(VencimientosService)
          .procesar(new Date(m.ahora), { empresa_ids: m.empresas });
        await colas.esperarVacia();
        return r;
      }
      case 'superadmins':
        equipo.otrosSuperadminsActivos =
          m.ids === null
            ? contarOriginal
            : (tx: TransaccionPrisma, excepto: string) =>
                tx.usuario.count({
                  where: {
                    id: { in: m.ids ?? [], not: excepto },
                    estado: 'activo',
                    eliminado_en: null,
                    roles: { some: { rol: { clave: 'superadmin' } } },
                  },
                });
        break;
      case 'esperar':
        break;
      case 'intentos':
        return proveedores.intentos;
      case 'pendientes':
        return colas.pendientes(m.tema);
      case 'cerrar':
        await app.close();
        process.exit(0);
    }
    await colas.esperarVacia();
    return null;
  }

  process.on('message', (m: Mensaje) => {
    atender(m).then(
      (resultado) => process.send?.({ id: m.id, ok: true, resultado }),
      (error: unknown) =>
        process.send?.({
          id: m.id,
          ok: false,
          error: error instanceof Error ? (error.stack ?? error.message) : String(error),
        }),
    );
  });
  // Si la e2e termina sin cerrarla, no queda un proceso suelto.
  process.on('disconnect', () => {
    void app.close().finally(() => process.exit(0));
  });
  process.send?.({ lista: true, puerto: config.puerto });
}

ejecutar().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exit(1);
});
