import { Inject, Injectable, Logger, type OnModuleInit, Optional } from '@nestjs/common';
import { MonitorProgramaciones, vigilar } from '../observabilidad/monitor-programaciones.js';
import { depurarRegistroAuditoria, PLAZO_CONSERVACION_AUDITORIA_ANOS } from '@novit/db';
import { SERVICIO_COLAS, type ServicioColas } from '../infraestructura/colas/servicio-colas.js';
import { BaseDatos } from '../base-datos/base-datos.js';
import { depurarCambiosCorreo } from '../acceso/cambio-correo.js';
import { depurarVerificacionesCorreo } from '../activacion/publico/verificacion-correo.js';
import type { BaseAuditoria } from './auditoria.service.js';

/** Tema de la cola del job diario de depuración de la auditoría (RN-SEG-12, #102). */
export const TEMA_DEPURACION_AUDITORIA = 'auditoria-depuracion';

/**
 * Hora de Lima a la que corre la depuración. Perú no tiene horario de verano: siempre UTC-5.
 * La especificación no fija la hora; se elige una de poco uso.
 */
export const HORA_DEPURACION_LIMA = 3;
const DESFASE_LIMA_HORAS = -5;

export interface CargaDepuracionAuditoria {
  /**
   * Momento programado, en ISO 8601 (UTC), cuando la tarea se reprograma sola (cola en memoria).
   * En Vercel el mensaje lo publica la programación de vercel.json y trae otros campos.
   */
  programada_para?: string;
}

/** Siguiente ejecución a las HORA_DEPURACION_LIMA de Lima estrictamente después de `desde`. */
export function siguienteDepuracion(desde: Date): Date {
  const horaUtc = HORA_DEPURACION_LIMA - DESFASE_LIMA_HORAS;
  const candidata = new Date(
    Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate(), horaUtc),
  );
  if (candidata.getTime() <= desde.getTime()) candidata.setUTCDate(candidata.getUTCDate() + 1);
  return candidata;
}

/**
 * Job diario que borra los registros de auditoría con más de 2 años (RN-SEG-12, plazo confirmado
 * por NOVIT en #102), los pedidos de cambio de correo con más de 7 días (P-155 #319) y las
 * verificaciones del correo de la solicitud de acceso con más de 7 días (RN-ACT-09, T-57 #376), a
 * las 03:00 de Lima. Va detrás de la interfaz de colas propia:
 * - En Vercel lo dispara la plataforma: `schedules` de vercel.json publica a esa hora en el tema y
 *   el servicio `cola-auditoria-depuracion` lo procesa (#141). La tarea no se reprograma.
 * - En la cola en memoria cada ejecución programa la del día siguiente con retraso y clave de
 *   idempotencia (la fecha), así un reintento o un reinicio no la duplica. Si la depuración falla,
 *   la cola la reintenta y la del día siguiente igual se programa.
 * Corre con CONTEXTO_SISTEMA (RLS de #52).
 */
@Injectable()
export class DepuracionAuditoriaTarea implements OnModuleInit {
  private readonly logger = new Logger('DepuracionAuditoria');

  constructor(
    @Inject(SERVICIO_COLAS) private readonly colas: ServicioColas,
    @Inject(BaseDatos) private readonly bd: BaseAuditoria,
    // T-61 (#380): alerta si el schedule falla o deja de correr.
    @Optional() private readonly monitor?: MonitorProgramaciones,
  ) {}

  async onModuleInit(): Promise<void> {
    this.colas.registrarProcesador<CargaDepuracionAuditoria>(
      TEMA_DEPURACION_AUDITORIA,
      async (carga) => {
        await this.procesar(carga);
      },
    );
    if (!this.colas.tareasPeriodicasEnPlataforma) await this.programarSiguiente(new Date());
  }

  /** Depura y, si la tarea se reprograma sola, programa la ejecución del día siguiente. */
  async procesar(carga: CargaDepuracionAuditoria): Promise<number> {
    if (this.colas.tareasPeriodicasEnPlataforma)
      return vigilar(this.monitor, 'auditoria-depuracion', () => this.depurar());
    const programada = new Date(carga.programada_para ?? Date.now());
    const ahora = new Date();
    try {
      return await vigilar(this.monitor, 'auditoria-depuracion', () => this.depurar());
    } finally {
      await this.programarSiguiente(programada > ahora ? programada : ahora);
    }
  }

  private async depurar(): Promise<number> {
    // Contexto de sistema (#52): novit_app no puede borrar en registro_auditoria; la función
    // depurar_registro_auditoria() lo hace con los permisos del dueño y solo en este contexto.
    // P-155 (#319): en la misma corrida diaria se borran los pedidos de cambio de correo con más
    // de 7 días (P-159 #323: sin sumar programaciones diarias), y también las verificaciones del
    // correo de la solicitud de acceso con más de 7 días (RN-ACT-09, T-57 #376).
    const ahora = new Date();
    const [eliminados, pedidos, verificaciones] = await this.bd.conSistema(async (tx) => [
      await depurarRegistroAuditoria(tx),
      await depurarCambiosCorreo(tx, ahora),
      await depurarVerificacionesCorreo(tx, ahora),
    ]);
    this.logger.log(
      `Depuración de auditoría: ${eliminados} registros con más de ${PLAZO_CONSERVACION_AUDITORIA_ANOS} años eliminados.`,
    );
    this.logger.log(
      `Depuración de cambios de correo: ${pedidos} pedidos con más de 7 días eliminados.`,
    );
    this.logger.log(
      `Depuración de verificaciones de correo: ${verificaciones} verificaciones con más de 7 días eliminadas.`,
    );
    return eliminados;
  }

  private async programarSiguiente(desde: Date): Promise<void> {
    const cuando = siguienteDepuracion(desde);
    const programada_para = cuando.toISOString();
    await this.colas.encolar(
      TEMA_DEPURACION_AUDITORIA,
      { programada_para } satisfies CargaDepuracionAuditoria,
      {
        claveIdempotencia: programada_para,
        retrasoSegundos: Math.max(0, Math.ceil((cuando.getTime() - Date.now()) / 1000)),
      },
    );
  }
}
