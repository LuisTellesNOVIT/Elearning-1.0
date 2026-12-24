import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@novit/db';
import type { RolSistema } from '@novit/reglas';
import type { NextFunction, Request, Response } from 'express';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { firmarJwt, type ReclamosAcceso } from '../src/acceso/criptografia.js';
import type { VigenciaSesion } from '../src/acceso/middleware-sesion.js';
import { cargarConfiguracion, type Configuracion } from '../src/configuracion/configuracion.js';
import type { CorreoLocal } from '../src/infraestructura/correo/correo-local.js';
import { CorreoConModoPruebas } from '../src/infraestructura/correo/modo-pruebas.js';
import { SERVICIO_CORREO } from '../src/infraestructura/correo/servicio-correo.js';
import type { SesionUsuario } from '../src/seguridad/sesion.js';

export function directorioTemporal(prefijo: string): string {
  return mkdtempSync(join(tmpdir(), `novit-${prefijo}-`));
}

/** Secreto de los JWT en las pruebas: los tokens se firman igual que en el login real (#59). */
export const JWT_SECRETO_PRUEBAS = 'secreto-jwt-de-prueba-con-32-caracteres-o-mas';

/**
 * La API bajo prueba conecta como novit_api (#142): si la prueba le pasa la URL del dueño
 * (DATABASE_URL_PRUEBAS), se cambia por la de novit_api que publica test/rol-api.global.ts.
 */
function urlDeLaApi(url: string | undefined): Record<string, string> {
  const delApi = process.env.DATABASE_URL_API_PRUEBAS;
  if (url === undefined) return {};
  return { DATABASE_URL: delApi && url === process.env.DATABASE_URL_PRUEBAS ? delApi : url };
}

/** Configuración local aislada: solo lo que se pasa, sin leer el .env de la máquina. */
export function configuracionDePrueba(extra: Record<string, string> = {}): Configuracion {
  return cargarConfiguracion({
    APP_ENTORNO: 'local',
    ARCHIVOS_LOCAL_DIRECTORIO: directorioTemporal('archivos'),
    ARCHIVOS_LOCAL_SECRETO: 'secreto-de-prueba',
    CORREO_LOCAL_DIRECTORIO: directorioTemporal('correos'),
    JWT_SECRETO: JWT_SECRETO_PRUEBAS,
    TOTP_CLAVE_CIFRADO: 'clave-totp-de-prueba-con-32-caracteres-o-mas',
    ...extra,
    ...urlDeLaApi(extra.DATABASE_URL),
  });
}

/**
 * Encabezado Authorization con un token de acceso firmado como lo firma el login (#59). Lo lee el
 * middleware de sesión real: sin cabeceras de prueba (#139).
 */
export function autorizacion(sesion: SesionUsuario, ahora = Date.now()): { authorization: string } {
  const iat = Math.floor(ahora / 1000);
  const token = firmarJwt(JWT_SECRETO_PRUEBAS, {
    sub: sesion.usuario_id,
    sid: sesion.sesion_id ?? randomUUID(),
    empresa_id: sesion.empresa_id,
    aseguradora_id: sesion.aseguradora_id,
    roles: sesion.roles,
    debe_cambiar_password: sesion.debe_cambiar_password ?? false,
    iat,
    exp: iat + 15 * 60,
  });
  return { authorization: `Bearer ${token}` };
}

/** Cabecera de las pruebas de integración con el id del usuario que hace la solicitud. */
export const CABECERA_USUARIO_PRUEBA = 'x-usuario-prueba';

/**
 * Solo en las pruebas de integración (#139): convierte la cabecera `x-usuario-prueba: <id>` en el
 * token de acceso que el login (#59) emitiría en ese momento para ese usuario activo (empresa y
 * roles leídos de la base), con su fila en sesion_acceso (#143). La sesión la deja el middleware real
 * al verificar el token. Así cada
 * solicitud ve los roles y la empresa vigentes sin repetir el 2FA. La API no tiene esta cabecera.
 */
export function tokenDesdeBase(app: INestApplication, bd: PrismaClient): void {
  app.use(async (req: Request, _res: Response, siguiente: NextFunction) => {
    const id = req.headers[CABECERA_USUARIO_PRUEBA];
    if (typeof id === 'string') {
      const usuario = await bd.usuario.findFirst({
        // Como sesionVigente: un bloqueo temporal no cierra las sesiones abiertas (#143, B1).
        where: { id, estado: { in: ['activo', 'bloqueado'] }, eliminado_en: null },
        include: { roles: { include: { rol: { select: { clave: true } } } } },
      });
      if (usuario !== null) {
        // Sesión real (#143, B1): el middleware exige que la familia del token siga abierta.
        const familia = randomUUID();
        await bd.sesionAcceso.create({
          data: {
            id: familia,
            familia_id: familia,
            usuario_id: usuario.id,
            refresh_hash: `prueba-${familia}`,
            expira_en: new Date(Date.now() + 15 * 60_000),
          },
        });
        req.headers.authorization = autorizacion({
          sesion_id: familia,
          usuario_id: usuario.id,
          empresa_id: usuario.empresa_id,
          aseguradora_id: usuario.aseguradora_id,
          roles: usuario.roles.map((r) => ({
            clave: r.rol.clave as RolSistema,
            sede_id: r.sede_id,
            aprueba_activacion: r.aprueba_activacion,
          })),
          debe_cambiar_password: usuario.debe_cambiar_password,
        }).authorization;
      }
    }
    siguiente();
  });
}

/**
 * Vigencia de las pruebas SIN base de datos (#143): da por vigente todo token bien firmado y toma la
 * sesión de sus reclamos. Las pruebas de integración usan la vigencia real (AccesoService).
 */
export const vigenciaDelToken: VigenciaSesion = {
  sesionVigente: (r: ReclamosAcceso) =>
    Promise.resolve({
      usuario_id: r.sub,
      empresa_id: r.empresa_id,
      aseguradora_id: r.aseguradora_id,
      roles: r.roles,
      sesion_id: r.sid,
      debe_cambiar_password: r.debe_cambiar_password,
    }),
};

/**
 * Candado entre archivos de prueba sobre las integraciones de la plataforma (HU-S04 #75): correo,
 * WhatsApp y token son filas únicas que cambian lo que hacen el 2FA y los envíos. Los archivos que
 * dependen de su estado por defecto toman el candado compartido; el que las cambia, el exclusivo, y
 * corre cuando los otros terminan. Lo sostiene una transacción abierta en la conexión de `bd`, un
 * cliente propio que se cierra al soltarlo.
 */
export async function candadoIntegraciones(
  bd: PrismaClient,
  modo: 'compartido' | 'exclusivo',
): Promise<() => Promise<void>> {
  let soltar: () => void = () => undefined;
  const liberado = new Promise<void>((r) => {
    soltar = r;
  });
  let tomado: () => void = () => undefined;
  const listo = new Promise<void>((r) => {
    tomado = r;
  });
  const transaccion = bd.$transaction(
    async (tx) => {
      await (modo === 'exclusivo'
        ? tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('pruebas:integraciones', 0))`
        : tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended('pruebas:integraciones', 0))`);
      tomado();
      await liberado;
    },
    { maxWait: 60_000, timeout: 30 * 60_000 },
  );
  await Promise.race([listo, transaccion]);
  return async () => {
    soltar();
    await transaccion;
    await bd.$disconnect();
  };
}

/** El CorreoLocal que está debajo del modo de pruebas (RN-NOT-10): sus `enviados` son los correos. */
export function correoLocalDe(app: Pick<INestApplication, 'get'>): CorreoLocal {
  const correo: unknown = app.get(SERVICIO_CORREO);
  return (correo instanceof CorreoConModoPruebas ? correo.interno : correo) as CorreoLocal;
}
