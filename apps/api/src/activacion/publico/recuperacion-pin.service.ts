import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { CONTEXTO_SISTEMA, registrarAuditoria, type TransaccionPrisma } from '@novit/db';
import {
  LIMITES_ACTIVACION,
  MENSAJES_ACTIVACION,
  normalizarDocumento,
  type TipoDocumento,
  validarPin,
} from '@novit/reglas';
import { AccesoService, cuentasDeMarca } from '../../acceso/acceso.service.js';
import {
  codigoSeisDigitos,
  hashArgon2,
  hashCodigo,
  igualesEnTiempoConstante,
} from '../../acceso/criptografia.js';
import { SECRETOS_ACCESO, type SecretosAcceso } from '../../acceso/secretos.js';
import { BaseDatos } from '../../base-datos/base-datos.js';
import { ErrorApi } from '../../comun/error-api.js';
import { Notificaciones } from '../../notificaciones/notificaciones.service.js';
import { completarDuracion, LimiteVentana } from './limite-ventana.js';

/** RN-ACT-07 (P-123 #222): «Olvidé mi PIN» responde siempre en este tiempo. */
export const DURACION_RECUPERAR_PIN_MS = 1_000;

const VIGENCIA_MS = LIMITES_ACTIVACION.vigenciaCodigoMin * 60_000;

/**
 * «Olvidé mi PIN» (RN-ACT-07, P-123 #222; 07 §1 /auth/pin/*). El modelo de datos no tiene una tabla
 * para este código: se guarda en los campos otp_* de la fila de activación ya completada de la
 * cuenta, que solo usa la activación (propuesta de HU-T14, en la pregunta funcional del issue #77).
 * Como la recuperación de contraseña (RN-SEG-14), corre con el contexto del sistema porque aún no
 * hay sesión, y solo toca las filas de las cuentas del documento.
 */
@Injectable()
export class RecuperacionPinService {
  private readonly logger = new Logger('RecuperacionPin');
  /** Cuarto pedido en una hora: 429, exista o no la cuenta (RN-ACT-07). */
  readonly pedidos = new LimiteVentana(
    LIMITES_ACTIVACION.codigosPorHora,
    LIMITES_ACTIVACION.ventanaHoraMs,
  );

  constructor(
    private readonly bd: BaseDatos,
    private readonly notificaciones: Notificaciones,
    private readonly acceso: AccesoService,
    @Inject(SECRETOS_ACCESO) private readonly secretos: SecretosAcceso,
  ) {}

  private documento(tipo: TipoDocumento, numero: string): string {
    const r = normalizarDocumento(tipo, numero);
    if (!r.ok) {
      throw new ErrorApi('VALIDACION', r.error.mensaje, HttpStatus.UNPROCESSABLE_ENTITY, [
        { campo: 'nro_documento', codigo: 'RN-USR-01', mensaje: r.error.mensaje },
      ]);
    }
    return r.valor;
  }

  /** Cuentas con PIN y correo verificado del documento, en cualquier empresa (decisión #130). */
  private cuentas(tx: TransaccionPrisma, tipo: TipoDocumento, documento: string, marca?: string) {
    return tx.usuario.findMany({
      where: {
        tipo_documento: tipo,
        nro_documento: documento,
        pin_hash: { not: null },
        email: { not: null },
        correo_verificado_en: { not: null },
        estado: { in: ['activo', 'bloqueado'] },
        eliminado_en: null,
        activacion: { is: { paso: 'completada' } },
        ...cuentasDeMarca(marca),
      },
      select: {
        id: true,
        empresa_id: true,
        email: true,
        nombres: true,
        estado: true,
        activacion: {
          select: {
            id: true,
            otp_hash: true,
            otp_expira_en: true,
            otp_intentos: true,
            otp_reenvios: true,
          },
        },
      },
    });
  }

  /** POST /auth/pin/recuperar: siempre 202 en tiempo constante; el cuarto pedido en una hora, 429. */
  async recuperar(tipo: TipoDocumento, numero: string, marca?: string): Promise<void> {
    const documento = this.documento(tipo, numero);
    const inicio = Date.now();
    try {
      const memoria = this.pedidos.registrar(`${tipo}|${documento}`);
      const espera = await this.emitir(tipo, documento, marca);
      if (espera !== null || !memoria.admitido) {
        const segundos = espera ?? (memoria.admitido ? 1 : memoria.esperaSegundos);
        throw new ErrorApi(
          'LIMITE',
          MENSAJES_ACTIVACION.limiteCodigos,
          HttpStatus.TOO_MANY_REQUESTS,
          undefined,
          { 'Retry-After': String(segundos) },
        );
      }
    } catch (e) {
      if (e instanceof ErrorApi) throw e;
      this.logger.error(
        'No se pudo enviar el código del PIN.',
        e instanceof Error ? e.stack : String(e),
      );
    } finally {
      await completarDuracion(inicio, DURACION_RECUPERAR_PIN_MS);
    }
  }

  private async emitir(
    tipo: TipoDocumento,
    documento: string,
    marca: string | undefined,
  ): Promise<number | null> {
    const ahora = new Date();
    const envios = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const cuentas = await this.cuentas(tx, tipo, documento, marca);
      const salida: {
        usuarioId: string;
        empresaId: string | null;
        nombre: string;
        codigo: string;
      }[] = [];
      for (const c of cuentas) {
        const a = c.activacion;
        if (a === null) continue;
        const ultimo = a.otp_expira_en === null ? null : a.otp_expira_en.getTime() - VIGENCIA_MS;
        const enLaHora =
          ultimo === null || ahora.getTime() - ultimo >= LIMITES_ACTIVACION.ventanaHoraMs
            ? 0
            : a.otp_reenvios;
        if (enLaHora >= LIMITES_ACTIVACION.codigosPorHora) {
          const libre = (ultimo ?? ahora.getTime()) + LIMITES_ACTIVACION.ventanaHoraMs;
          return { espera: Math.max(1, Math.ceil((libre - ahora.getTime()) / 1000)) };
        }
        const codigo = codigoSeisDigitos();
        await tx.activacion.update({
          where: { id: a.id },
          data: {
            otp_hash: hashCodigo(this.secretos.codigos, `pin:${a.id}`, codigo),
            otp_expira_en: new Date(ahora.getTime() + VIGENCIA_MS),
            otp_intentos: 0,
            otp_reenvios: enLaHora + 1,
          },
        });
        salida.push({
          usuarioId: c.id,
          empresaId: c.empresa_id,
          nombre: c.nombres.split(/\s+/)[0] ?? '',
          codigo,
        });
      }
      return { salida };
    });
    if (envios.espera !== undefined) return envios.espera;
    for (const e of envios.salida) {
      // RN-ACT-06: solo por correo, desde no-responder@, también de noche. Nunca WhatsApp.
      await this.notificaciones.enviar({
        plantilla: 'pin_recuperacion',
        usuario_id: e.usuarioId,
        empresa_id: e.empresaId,
        origen: 'solicitud',
        audiencia: 'trabajador',
        variables: {
          nombre: e.nombre,
          codigo: e.codigo,
          minutos: String(LIMITES_ACTIVACION.vigenciaCodigoMin),
        },
      });
    }
    return null;
  }

  /**
   * POST /auth/pin/restablecer: valida el PIN nuevo (RN-ACT-07) y el código, desbloquea la cuenta
   * bloqueada por RN-SEG-03 y cierra las sesiones y los dispositivos recordados (como RN-SEG-14).
   */
  async restablecer(
    tipo: TipoDocumento,
    numero: string,
    codigo: string,
    pin: string,
  ): Promise<void> {
    const documento = this.documento(tipo, numero);
    const valido = validarPin(pin, documento);
    if (!valido.ok) {
      throw new ErrorApi('VALIDACION', valido.error.mensaje, HttpStatus.UNPROCESSABLE_ENTITY, [
        { campo: 'pin', codigo: 'RN-ACT-07', mensaje: valido.error.mensaje },
      ]);
    }
    const hash = await hashArgon2(pin);
    const ahora = new Date();
    const ok = await this.bd.conContexto(CONTEXTO_SISTEMA, async (tx) => {
      const cuentas = await this.cuentas(tx, tipo, documento);
      for (const c of cuentas) {
        const a = c.activacion;
        if (
          a === null ||
          a.otp_hash === null ||
          a.otp_expira_en === null ||
          a.otp_expira_en <= ahora ||
          a.otp_intentos >= LIMITES_ACTIVACION.intentosCodigo
        ) {
          continue;
        }
        if (
          !igualesEnTiempoConstante(
            a.otp_hash,
            hashCodigo(this.secretos.codigos, `pin:${a.id}`, codigo),
          )
        ) {
          await tx.activacion.update({
            where: { id: a.id },
            data: { otp_intentos: a.otp_intentos + 1 },
          });
          continue;
        }
        await tx.activacion.update({
          where: { id: a.id },
          data: { otp_hash: null, otp_intentos: 0 },
        });
        await tx.usuario.update({
          where: { id: c.id },
          data: {
            pin_hash: hash,
            intentos_fallidos: 0,
            bloqueado_hasta: null,
            ...(c.estado === 'bloqueado' ? { estado: 'activo' as const } : {}),
          },
        });
        await this.acceso.revocarAccesos(tx, c.id, ahora, null);
        await registrarAuditoria(tx, {
          empresa_id: c.empresa_id,
          usuario_id: c.id,
          accion: 'pin.restablecer',
          entidad: 'usuario',
          entidad_id: c.id,
          antes: { estado: c.estado },
          despues: { estado: 'activo' },
        });
        return true;
      }
      return false;
    });
    if (!ok) {
      throw new ErrorApi(
        'NO_AUTENTICADO',
        MENSAJES_ACTIVACION.codigoIncorrecto,
        HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
